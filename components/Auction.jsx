'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { REGION_GROUPS, ALL_REGIONS, uniqueRegionLabel } from '../lib/regions';
import { fmtEok, fmtMan } from '../lib/region-brief';
import { copyText } from '../lib/copy-text';
import { AUCTION_KEY, MAX_AUCTIONS, KINDS, CUTS, cleanAuction, cleanAuctions, putAuction, parseAuctionText, caseNo, daysLeft, sortAuctions, nextMins, withCarry, asComp } from '../lib/auction';
import { lotOf } from '../lib/building';
import OnbidComps from './OnbidComps';
import BuildingCheck from './BuildingCheck';
import CalendarButtons from './CalendarButtons';
import RegionSearch from './RegionSearch';

// v382: 경·공매 → 법원 경매. 법원 사이트에서 본 물건을 직접(또는 복사한 글로) 담아 관리한다. 서버로 보내지 않는다.
const SITE = 'https://www.courtauction.go.kr/';
const CODES = new Set(ALL_REGIONS.map((r) => r.code));
const won = (v) => (v < 10000 ? `${fmtMan(v)}원` : fmtEok(v));
const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
const dash = (d) => (d ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : '');
const day = (d) => `${Number(d.slice(4, 6))}월 ${Number(d.slice(6))}일`;
const EMPTY = { no: '', item: '1', court: '', code: '', dong: '', jibun: '', kind: '다세대(빌라)', area: '', eval: '', min: '', date: '', fails: '', carry: '', cut: 30, share: false, memo: '' };
const NAMES = { no: '사건번호', court: '법원', item: '물건번호', code: '지역', dong: '동', jibun: '지번', kind: '종류', area: '면적', eval: '감정가', min: '최저가', date: '매각기일', fails: '유찰 횟수', share: '지분 물건' };
const read = () => { try { return cleanAuctions(JSON.parse(localStorage.getItem(AUCTION_KEY) || '[]'), CODES); } catch { return []; } };

// 달력에 넣을 일정. 메모는 넣지 않는다
const calOf = (h) => ({ uid: h.id, day: h.date, title: `경매 매각기일: ${[uniqueRegionLabel(h.code), h.dong, h.jibun].filter(Boolean).join(' ')}`,
  note: [[h.court, h.no, h.item !== '1' && `물건 ${h.item}`].filter(Boolean).join(' '), h.min && `최저가 ${won(h.min)}`, h.eval && `감정가 ${won(h.eval)}`, '입찰 시각과 장소, 날짜가 바뀌었는지는 법원경매정보에서 확인하세요.'].filter(Boolean).join('\n') });

export default function Auction({ styles }) {
  const [list, setList] = useState([]);
  const [form, setForm] = useState(null); // null이면 닫힘. oldId = 고치는 물건
  const [paste, setPaste] = useState('');
  const [got, setGot] = useState('');
  const [msg, setMsg] = useState('');
  const [open, setOpen] = useState('');
  const [lot, setLot] = useState(null);
  const today = kst();
  useEffect(() => { setList(read()); }, []);
  const save = (next) => { setList(next); try { localStorage.setItem(AUCTION_KEY, JSON.stringify(next)); setMsg(''); } catch { setMsg('이 브라우저가 저장을 막고 있어서, 창을 닫으면 담은 물건이 사라져요.'); } };
  const up = (k, v) => setForm((p) => ({ ...p, [k]: v }));
  const readPaste = () => {
    const r = parseAuctionText(paste, REGION_GROUPS, today); const keys = Object.keys(r);
    setForm((p) => ({ ...p, ...Object.fromEntries(keys.map((k) => [k, k === 'date' ? dash(r[k]) : typeof r[k] === 'number' ? String(r[k]) : r[k]])) }));
    setGot(keys.length ? `찾은 것: ${keys.map((k) => NAMES[k]).join(', ')}. 아래 칸이 맞는지 꼭 확인하고 고쳐 주세요.` : '읽을 수 있는 내용을 못 찾았어요. 아래 칸에 직접 적어 주세요.');
  };
  const submit = () => {
    if (!caseNo(form.no)) { setMsg('사건번호를 「2026타경1234」처럼 적어 주세요.'); return; }
    if (!form.code) { setMsg('지역을 골라 주세요.'); return; }
    if (form.jibun.trim() && !lotOf(form.jibun.trim())) { setMsg('지번을 「1234-5」처럼 적어 주세요.'); return; }
    const h = cleanAuction({ ...form, cut: Number(form.cut) }, CODES);
    const r = putAuction(read(), h, form.oldId || '');
    if (r.dup) { setMsg('이미 담은 사건번호예요. 그 물건의 「고치기」를 눌러 주세요.'); return; }
    if (r.full) { setMsg(`${MAX_AUCTIONS}개까지 담을 수 있어요. 안 보는 물건을 먼저 빼 주세요.`); return; }
    save(r.list); setForm(null); setPaste(''); setGot('');
  };
  const edit = (h) => { setMsg(''); setGot(''); setPaste(''); setForm({ ...EMPTY, ...Object.fromEntries(Object.entries(h).map(([k, v]) => [k, v == null ? '' : typeof v === 'number' && k !== 'cut' ? String(v) : v])), date: dash(h.date), oldId: h.id }); };
  const rows = useMemo(() => sortAuctions(list, today), [list, today]);
  const chip = (on) => ({ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accentSoft : PALETTE.panel, color: on ? PALETTE.accentDark : PALETTE.textPrimary, borderRadius: 999, padding: '7px 13px', fontSize: 12.5, fontWeight: on ? 700 : 500, cursor: 'pointer' });
  const small = { fontSize: 12, color: PALETTE.textSecondary, lineHeight: 1.6 };
  const inp = { ...styles.select, width: '100%', fontSize: 13, boxSizing: 'border-box' };
  const row = { display: 'flex', gap: 6, flexWrap: 'wrap' };
  const field = (k, label, more = {}, hint = '') => <label style={{ ...small, display: 'block', minWidth: 0 }}>{label}<input data-auction-in={k} value={form[k]} onChange={(e) => up(k, e.target.value)} style={inp} {...more} />{hint && <span style={{ color: PALETTE.accentDark }}>{hint}</span>}</label>;
  const eok = (v) => { const n = Number(String(v).replace(/,/g, '')); return n > 0 ? `= ${won(n)}` : ''; };
  const money = { inputMode: 'numeric', placeholder: '만원' };
  const msgBox = msg && <p data-auction-msg="1" role="alert" style={{ ...small, color: '#B23A2E', margin: '8px 0' }}>{msg}</p>;
  const formBox = form && (
    <div data-auction-form="1" style={{ border: `1px solid ${PALETTE.accent}`, borderRadius: 12, padding: 14, marginBottom: 14 }}>
      <b style={{ fontSize: 14 }}>{form.oldId ? '담은 물건 고치기' : '경매 물건 담기'}</b>
      <p style={{ ...small, margin: '6px 0' }}>법원경매정보의 물건 화면에서 글을 복사해 붙이면 칸을 채워 줘요. 아래에 직접 적어도 돼요.</p>
      <textarea data-auction-paste="1" aria-label="복사한 글 붙이기" value={paste} onChange={(e) => setPaste(e.target.value)} rows={3} placeholder="여기에 붙여 넣기" style={{ ...inp, resize: 'vertical', fontFamily: 'inherit' }} />
      <button type="button" data-auction-read="1" disabled={!paste.trim()} onClick={readPaste} style={{ ...chip(Boolean(paste.trim())), marginTop: 6 }}>붙인 글에서 칸 채우기</button>
      {got && <p data-auction-got="1" style={{ ...small, color: PALETTE.textPrimary, margin: '6px 0 0' }}>{got}</p>}
      <div style={{ ...small, margin: '12px 0 8px' }}>지역 {form.code ? <b data-auction-code={form.code} style={{ color: PALETTE.textPrimary }}>{uniqueRegionLabel(form.code)} <button type="button" onClick={() => up('code', '')} style={{ ...chip(false), padding: '2px 8px', fontSize: 11 }}>바꾸기</button></b> : <RegionSearch styles={styles} filter={(h) => CODES.has(h.code)} onPick={(h) => up('code', h.code)} placeholder="구·시·군 찾기 (예: 성남 수정)" />}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 8 }}>
        {field('no', '사건번호 (꼭)', { placeholder: '2026타경1234' })}
        {field('court', '법원', { placeholder: '예: 수원지방법원 성남지원' })}
        {field('item', '물건번호', { inputMode: 'numeric' })}
        {field('dong', '동', { placeholder: '예: 수진동' })}
        {field('jibun', '지번', { placeholder: '예: 1234-5' })}
        <label style={{ ...small, display: 'block', minWidth: 0 }}>종류<select data-auction-in="kind" value={form.kind} onChange={(e) => up('kind', e.target.value)} style={inp}>{KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
        {field('area', '전용면적 (㎡)', { inputMode: 'decimal' })}
        {field('eval', '감정가 (만원)', money, eok(form.eval))}
        {field('min', '최저 매각가 (만원)', money, eok(form.min))}
        {field('date', '매각기일', { type: 'date' })}
        {field('fails', '유찰 횟수', { inputMode: 'numeric' })}
        {field('carry', '떠안을 보증금 (만원)', { ...money, placeholder: '없으면 0, 모르면 빈칸' }, eok(form.carry))}
        <label style={{ ...small, display: 'block', minWidth: 0 }}>유찰되면 내려가는 폭<select data-auction-in="cut" value={form.cut} onChange={(e) => up('cut', Number(e.target.value))} style={inp}>{CUTS.map((c) => <option key={c} value={c}>{c}%</option>)}</select></label>
      </div>
      <label style={{ ...small, display: 'flex', gap: 6, alignItems: 'center', margin: '8px 0' }}><input type="checkbox" checked={form.share} onChange={(e) => up('share', e.target.checked)} /> 집 전체가 아니라 지분만 파는 물건이에요</label>
      {field('memo', '메모', { maxLength: 300 })}
      {msgBox}
      <div style={{ ...row, marginTop: 10 }}>
        <button type="button" data-auction-save="1" onClick={submit} style={chip(true)}>{form.oldId ? '고친 내용 저장' : '담기'}</button>
        <button type="button" onClick={() => { setForm(null); setMsg(''); }} style={chip(false)}>취소</button>
      </div>
    </div>
  );
  return (
    <>
      <div style={styles.card} className="ui-card" data-auction="1">
        <h2 style={styles.sectionTitle}>⚖️ 법원 경매</h2>
        <p style={{ ...small, margin: '0 0 10px' }}>빚을 못 갚은 집을 법원이 파는 경매예요. 법원은 물건 목록을 다른 사이트가 쓸 수 있게 내주지 않아서, 물건은 법원경매정보에서 찾고 마음에 드는 것만 여기에 담아 관리해요.</p>
        <div style={{ ...row, marginBottom: 12 }}>
          <a href={SITE} target="_blank" rel="noreferrer" style={{ ...chip(false), textDecoration: 'none' }}>법원경매정보에서 물건 찾기 ↗</a>
          {!form && <button type="button" data-auction-new="1" onClick={() => { setMsg(''); setGot(''); setForm({ ...EMPTY }); }} style={chip(true)}>＋ 물건 담기</button>}
        </div>
        {!form && msgBox}
        {formBox}
        {!rows.length && !form && <p style={small}>아직 담은 경매 물건이 없어요.</p>}
        {rows.map((h) => {
          const left = daysLeft(h, today); const on = open === h.id; const diff = h.min && h.min0 ? h.min - h.min0 : 0; const sum = withCarry(h);
          return (
            <div key={h.id} data-auction-item={h.no} style={{ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, borderRadius: 12, padding: '12px 14px', marginBottom: 8, background: PALETTE.panel }}>
              <div role="button" tabIndex={0} onClick={() => setOpen(on ? '' : h.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(on ? '' : h.id); }} style={{ cursor: 'pointer' }}>
                <div style={{ fontSize: 13.5, fontWeight: 700, overflowWrap: 'anywhere' }}>{[uniqueRegionLabel(h.code), h.dong, h.jibun].filter(Boolean).join(' ')}</div>
                <div style={small}>{[h.court, `${h.no}${h.item !== '1' ? ` (물건 ${h.item})` : ''}`, h.kind, h.area && `전용 ${h.area}㎡`].filter(Boolean).join(' · ')}</div>
                <div style={{ display: 'flex', gap: '2px 10px', flexWrap: 'wrap', alignItems: 'baseline', marginTop: 4 }}>
                  <b style={{ fontSize: 17, color: PALETTE.accentDark }}>{h.min ? won(h.min) : '최저가 안 적음'}</b>
                  {h.eval && <span style={{ fontSize: 12.5 }}>감정가 {won(h.eval)}{h.min && <>의 <b>{Math.round((h.min / h.eval) * 1000) / 10}%</b></>}</span>}
                </div>
                <div data-auction-left={left ?? ''} style={{ ...small, color: PALETTE.textPrimary }}>
                  {left == null ? '매각기일을 안 적었어요' : left < 0 ? <span style={{ color: '#B23A2E' }}>매각기일({day(h.date)})이 지났어요. 결과를 보고 새 날짜와 값으로 고쳐 주세요.</span> : <b style={{ color: left <= 3 ? '#B23A2E' : PALETTE.accentDark }}>매각기일 {day(h.date)} · {left ? `${left}일 전` : '오늘'}</b>}
                  {h.fails != null && ` · ${h.fails ? `유찰 ${h.fails}번` : '유찰 없음'}`}{h.share && <b style={{ color: '#B23A2E' }}> · 지분만 팔아요</b>}
                </div>
                {diff !== 0 && <div data-auction-diff={diff} style={small}>처음 담을 때보다 <b style={{ color: diff < 0 ? PALETTE.down : PALETTE.up }}>{won(Math.abs(diff))} {diff < 0 ? '내려갔어요' : '올랐어요'}</b></div>}
                {h.carry > 0 && sum && <div data-auction-sum={sum} style={small}>떠안을 보증금 {won(h.carry)}까지 더하면 <b style={{ color: PALETTE.textPrimary }}>{won(sum)}</b></div>}
              </div>
              {on && (
                <div data-auction-detail="1" style={{ borderTop: `1px solid ${PALETTE.border}`, marginTop: 10, paddingTop: 10 }}>
                  <OnbidComps x={asComp(h)} />
                  {h.min && <p data-auction-next="1" style={{ ...small, margin: '0 0 6px' }}><b>유찰되면 어림값</b> {nextMins(h.min, h.cut).map(won).join(' → ')} ({h.cut}%씩 내려간다고 봤을 때)</p>}
                  {h.min && <p style={{ ...small, margin: '0 0 6px' }}>입찰할 때 낼 보증금은 보통 최저가의 10%인 {won(Math.round(h.min / 10))}이에요. 다시 파는 물건은 더 높을 수 있어요.</p>}
                  {h.carry == null && <p style={{ ...small, color: '#B23A2E', margin: '0 0 6px' }}>떠안을 보증금을 아직 안 적었어요. 매각물건명세서를 보고 적어 주세요.</p>}
                  {h.memo && <p style={{ ...small, margin: '0 0 6px', color: PALETTE.textPrimary, overflowWrap: 'anywhere' }}>📝 {h.memo}</p>}
                  {left != null && left >= 0 && <CalendarButtons event={calOf(h)} chip={chip} what="매각기일" />}
                  <div style={row}>
                    <button type="button" data-auction-edit="1" onClick={() => edit(h)} style={chip(true)}>고치기</button>
                    <button type="button" onClick={async () => { setMsg((await copyText(h.no)) ? '' : '복사하지 못했어요.'); }} style={chip(false)}>사건번호 복사</button>
                    {h.dong && h.jibun && <button type="button" data-auction-lot="1" onClick={() => setLot({ code: h.code, pick: { dong: h.dong, jibun: h.jibun, n: h.id } })} style={chip(false)}>🏗️ 정비구역·건물 확인</button>}
                    <button type="button" data-auction-del="1" onClick={() => { if (window.confirm(`${h.no}을(를) 목록에서 뺄까요?`)) save(read().filter((x) => x.id !== h.id)); }} style={chip(false)}>빼기</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {rows.length > 0 && <p style={{ ...small, fontSize: 11 }}>매각기일 가까운 순이에요. 이 브라우저에만 저장돼요. 값과 날짜는 저절로 바뀌지 않으니, 입찰 전에 법원경매정보에서 다시 확인하세요.</p>}
        <div style={{ ...small, background: PALETTE.accentSoft, borderRadius: 10, padding: '10px 12px', marginTop: 12 }}>
          <b>입찰 전에 꼭 볼 것</b><br />
          · <b>매각물건명세서</b>: 세입자 보증금이나 등기에 남는 권리를 떠안는지 나와요. 떠안는 돈은 낙찰가와 따로 내요.<br />
          · <b>현황조사서·감정평가서</b>: 누가 살고 있는지, 감정한 날이 언제인지 보세요. 감정가는 시세가 아니에요.<br />
          · <b>잔금</b>: 낙찰받으면 한 달 남짓 안에 내야 해요. 못 내면 입찰 보증금을 돌려받지 못해요.<br />
          · <b>집 비우기</b>: 공매와 달리 법원에 인도명령을 신청할 수 있어요. 떠안아야 하는 세입자에게는 쓰지 못해요.<br />
          · <b>재개발 구역</b>이면 새 집을 받을 수 있는지 조합이나 구청에 먼저 물어보세요.
        </div>
      </div>
      {lot && <BuildingCheck code={lot.code} label={uniqueRegionLabel(lot.code)} pick={lot.pick} styles={styles} />}
    </>
  );
}
