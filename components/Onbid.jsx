'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { REGION_GROUPS, regionLabel } from '../lib/regions';
import { withNewName } from '../lib/region-rename';
import { sidoShort } from '../lib/region-search';
import { fmtEok, fmtMan } from '../lib/region-brief';
import { USES, pickOnbid, codesOf, OPEN_KEY } from '../lib/onbid';
import { STAR_KEY, MAX_STARS, cleanStars, toggleStar, starStatus, sortStars } from '../lib/onbid-stars';
import OnbidComps from './OnbidComps';
import BuildingCheck from './BuildingCheck';
import CalendarButtons from './CalendarButtons';

// v370: 시장분석 → 공매 물건. 자료는 /api/onbid(온비드, 지금 입찰 중·예정인 매각 물건).
const LAST = 'apt-dashboard-onbid-sido';
const CAPS = [[0, '전체'], [20000, '2억 이하'], [30000, '3억 이하'], [50000, '5억 이하'], [90000, '9억 이하']];
const ERR = {
  NOT_APPLIED: '온비드 자료를 쓰겠다는 신청이 아직 안 돼 있어요. 공공데이터포털에서 「한국자산관리공사_차세대 온비드 부동산 물건목록 조회서비스」를 활용신청하면 여기에 바로 나와요.',
  LIMIT: '오늘 온비드에 물어볼 수 있는 횟수를 다 썼어요. 내일 다시 열어 주세요.',
};
const time = (s) => (s ? `${Number(s.slice(4, 6))}/${Number(s.slice(6, 8))} ${s.slice(8, 10)}:${s.slice(10, 12)}` : '');
const won = (v) => (v < 10000 ? `${fmtMan(v)}원` : fmtEok(v)); // 1억 아래는 만원으로
const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString().replace(/\D/g, '').slice(0, 12);
const SIDOS = REGION_GROUPS.map((g) => g.sido);
const readStars = () => { try { return cleanStars(JSON.parse(localStorage.getItem(STAR_KEY) || '[]'), SIDOS); } catch { return []; } };
const leftText = (n) => (n === 0 ? '오늘 마감' : `마감 ${n}일 전`);
const STATE = { wait: '지금 값 확인 중…', error: '지금 값을 받지 못했어요. 아래는 저장할 때 본 내용이에요.', gone: '온비드 목록에서 빠졌어요. 팔렸거나 취소됐거나 새 공고로 바뀌었을 수 있어요. 아래는 저장할 때 본 내용이에요.', ended: '알려진 입찰이 모두 끝났어요. 결과는 온비드에서 확인하세요.', direct: '지금 바로 계약할 수 있어요(수의계약)', tbd: '다음 입찰 일정이 아직 없어요' };
const m2 = (v) => (v ? `${Math.round(v * 10) / 10}㎡` : '');

const calOf = (x) => ({ uid: `${x.id}-${x.to}`, end: x.to, title: `공매 입찰 마감: ${(x.name || [x.sgg, x.dong, x.jibun].join(' ')).slice(0, 80)}`,
  note: [`물건번호 ${x.id}`, x.min != null && `최저가 ${won(x.min)}`, x.eval != null && `감정가 ${won(x.eval)}`, '날짜와 값이 바뀌었는지는 온비드에서 확인하세요.', x.url].filter(Boolean).join('\n') });

export default function Onbid({ styles }) {
  const [sido, setSido] = useState('');
  const [all, setAll] = useState({});
  const [f, setF] = useState({ use: '10200', code: '', max: 0, noShare: true, onlyFailed: false, direct: false, sort: 'end' });
  const key = `${sido}|${f.use}`;
  const [n, setN] = useState(20);
  const [open, setOpen] = useState('');
  const [lot, setLot] = useState(null);
  const asked = useRef({});
  const [stars, setStars] = useState([]);
  const [starMsg, setStarMsg] = useState('');
  const [starOpen, setStarOpen] = useState(true);
  // 한 시·도·용도를 한 번만 받는다(실패하면 다시 물을 수 있게)
  const load = (sd, use) => {
    const k = `${sd}|${use}`;
    if (asked.current[k]) return asked.current[k];
    setAll((p) => ({ ...p, [k]: undefined }));
    asked.current[k] = fetch(`/api/onbid?sido=${encodeURIComponent(sd)}&use=${use}`).then((r) => r.json()).catch(() => null)
      .then((d) => { if (!d?.ok) asked.current[k] = null; setAll((p) => ({ ...p, [k]: d || { code: 'FETCH' } })); });
    return asked.current[k];
  };
  useEffect(() => {
    let v = ''; try { v = localStorage.getItem(LAST) || ''; } catch { /* 저장 막힘 */ }
    let go = null; try { go = JSON.parse(sessionStorage.getItem(OPEN_KEY) || 'null'); sessionStorage.removeItem(OPEN_KEY); } catch { /* 없음 */ } // v381: 매수 추천에서 고른 지역
    if (go && REGION_GROUPS.find((g) => g.sido === go.sido)?.items.some((i) => i.code === go.code)) { v = go.sido; setF((p) => ({ ...p, code: go.code, direct: Boolean(go.direct) })); }
    setSido(SIDOS.includes(v) ? v : '경기도');
    const mine = readStars(); setStars(mine);
    let off = false; // 관심 물건의 지금 값: 온비드가 몰아 물으면 끊어서 하나씩 차례로
    (async () => { for (const k of new Set(mine.map((s) => `${s.sido}|${s.x.use}`))) { if (off) return; await load(...k.split('|')); } })(); // eslint-disable-line no-await-in-loop
    return () => { off = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (sido) load(sido, f.use);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k, v) => { setF((p) => ({ ...p, [k]: v })); setN(20); setOpen(''); setLot(null); };
  const star = (sd, x) => {
    const r = toggleStar(readStars(), sd, x, kst()); // 다른 탭에서 바꾼 것도 반영되게 저장본에서 시작
    if (r.full) { setStarMsg(`관심 물건은 ${MAX_STARS}개까지 담을 수 있어요. 안 보는 물건을 먼저 빼 주세요.`); return; }
    try { localStorage.setItem(STAR_KEY, JSON.stringify(r.stars)); setStarMsg(''); } catch { setStarMsg('이 브라우저가 저장을 막고 있어서, 창을 닫으면 관심 물건이 사라져요.'); }
    setStars(r.stars);
  };
  const starRows = useMemo(() => { const now = kst(); return sortStars(stars.map((s) => ({ ...starStatus(s, all[`${s.sido}|${s.x.use}`], now), star: s }))); }, [stars, all]);
  const starred = new Set(stars.map((s) => s.x.id));
  const pickSido = (v) => { setSido(v); set('code', ''); try { localStorage.setItem(LAST, v); } catch { /* 저장 막힘 */ } };
  const d = all[key];
  const regions = REGION_GROUPS.find((g) => g.sido === sido)?.items || [];
  const list = useMemo(() => pickOnbid(d?.items, { ...f, codes: codesOf(regions, f.code) }), [d, f, regions]);
  const count = useMemo(() => { const by = {}; pickOnbid(d?.items, f).forEach((x) => { by[x.code] = (by[x.code] || 0) + 1; }); return Object.fromEntries(regions.map((r) => [r.code, codesOf(regions, r.code).reduce((s, k) => s + (by[k] || 0), 0)])); }, [d, f, regions]);
  const chip = (on) => ({ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accentSoft : PALETTE.panel, color: on ? PALETTE.accentDark : PALETTE.textPrimary, borderRadius: 999, padding: '6px 12px', fontSize: 12.5, fontWeight: on ? 700 : 500, cursor: 'pointer' });
  const sel = { ...styles.select, width: 'auto', maxWidth: '100%', fontSize: 13 };
  const row = { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 };
  const small = { fontSize: 12, color: PALETTE.textSecondary, lineHeight: 1.6 };
  // 관심 물건에만 붙는 줄: 남은 날과 저장한 뒤 값 변화
  const starLine = ({ state, diff, left, star: st }) => (
    <div data-star-line="1" style={{ ...small, color: PALETTE.textPrimary }}>
      {STATE[state] ? <span style={{ color: state === 'gone' || state === 'ended' || state === 'error' ? '#B23A2E' : undefined }}>{STATE[state]}</span> : <b style={{ color: left <= 3 ? '#B23A2E' : PALETTE.accentDark }}>{state === 'soon' ? '입찰 전' : state === 'open' ? '입찰 중' : '다음 회차'} · {leftText(left)}</b>}
      {diff != null && diff !== 0 && <> · 저장할 때보다 <b style={{ color: diff < 0 ? PALETTE.down : PALETTE.up }}>{won(Math.abs(diff))} {diff < 0 ? '내려갔어요' : '올랐어요'}</b> ({won(st.x.min)} → {won(st.x.min + diff)})</>}
      {diff === 0 && ' · 저장할 때와 같은 값'}
    </div>
  );
  // 물건 한 칸. info가 있으면 관심 목록에서 그리는 것
  const card = (x, info) => {
    const ok = info ? `s:${x.id}` : x.id; const on = open === ok;
    return (
      <div key={x.id} {...(info ? { 'data-onbid-star-item': x.id, 'data-star-state': info.state } : { 'data-onbid-item': x.id })} style={{ position: 'relative', border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, borderRadius: 12, padding: '12px 14px', marginBottom: 8, background: PALETTE.panel }}>
        <button type="button" data-onbid-star={starred.has(x.id) ? 1 : 0} aria-pressed={starred.has(x.id)} aria-label={starred.has(x.id) ? '관심 물건에서 빼기' : '관심 물건에 담기'} title={starred.has(x.id) ? '관심 물건에서 빼기' : '관심 물건에 담기'} onClick={() => star(info ? info.star.sido : sido, x)} style={{ position: 'absolute', top: 4, right: 4, width: 40, height: 40, border: 'none', background: 'none', fontSize: 20, lineHeight: 1, color: starred.has(x.id) ? '#F59E0B' : PALETTE.textMuted, cursor: 'pointer' }}>{starred.has(x.id) ? '★' : '☆'}</button>
        <div role="button" tabIndex={0} onClick={() => setOpen(on ? '' : ok)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(on ? '' : ok); }} style={{ cursor: 'pointer' }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.5, paddingRight: 34, overflowWrap: 'anywhere' }}>{x.name || [x.sgg, x.dong, x.jibun].join(' ')}</div>
          <div style={small}>{[x.kind, x.bld && `건물 ${m2(x.bld)}`, x.land && `땅 ${m2(x.land)}`, x.prpt].filter(Boolean).join(' · ')}</div>
          <div style={{ display: 'flex', gap: '2px 10px', flexWrap: 'wrap', alignItems: 'baseline', marginTop: 4 }}>
            <b style={{ fontSize: 17, color: PALETTE.accentDark }}>{x.min == null ? '최저가 비공개' : won(x.min)}</b>
            {x.eval != null && <span style={{ fontSize: 12.5 }}>감정가 {won(x.eval)}{x.rate != null && <>의 <b>{x.rate}%</b></>}</span>}
          </div>
          {info && starLine(info)}
          <div style={small}>{x.direct ? '바로 계약 가능(수의계약)' : x.to ? `입찰 ${x.from ? time(x.from) : ''} ~ ${time(x.to)}` : '입찰 일정 미정'} · {x.fails ? `유찰 ${x.fails}번` : '유찰 없음'}{x.share && <b style={{ color: '#B23A2E' }}> · 지분만 팔아요</b>}</div>
          {x.rate != null && x.rate < 50 && <div data-onbid-low="1" style={{ ...small, color: '#B23A2E' }}>⚠️ 감정가의 절반도 안 돼요. 세입자 보증금을 떠안아야 하는 집일 수 있으니 꼭 확인하세요.</div>}
        </div>
        {on && (
          <div data-onbid-detail="1" style={{ borderTop: `1px solid ${PALETTE.border}`, marginTop: 10, paddingTop: 10 }}>
            <OnbidComps x={x} />
            {x.later.length > 0 && !x.direct && <p style={{ ...small, margin: '0 0 8px' }}><b>이번에 안 팔리면</b> {x.later.map((l) => `${time(l.to).split(' ')[0]} ${won(l.min)}`).join(' → ')}</p>}
            <p style={{ ...small, margin: '0 0 8px' }}>{[x.org && `맡은 곳 ${x.org}`, x.due && `배분요구 마감 ${x.due}`].filter(Boolean).join(' · ')}</p>
            {!x.direct && x.to > kst() && !['gone', 'error', 'ended'].includes(info?.state) && <CalendarButtons event={calOf(x)} chip={chip} what="입찰 마감" />}
            <div style={row}>
              {x.url && <a href={x.url} target="_blank" rel="noreferrer" style={{ ...chip(true), textDecoration: 'none' }}>온비드에서 보기 ↗</a>}
              {x.code && x.dong && x.jibun && <button type="button" data-onbid-lot="1" onClick={() => setLot({ code: x.code, pick: { dong: x.dong, jibun: x.jibun, n: x.id } })} style={chip(false)}>🏗️ 정비구역·건물 확인</button>}
            </div>
          </div>
        )}
      </div>
    );
  };
  return (
    <>
      <div style={styles.card} className="ui-card" data-onbid="1">
        <h2 style={styles.sectionTitle}>🔨 공매 물건</h2>
        <p style={{ ...small, margin: '0 0 12px' }}>세금을 못 내 압류된 집이나 공공기관이 파는 부동산이에요. 캠코 온비드에서 지금 입찰 중이거나 곧 입찰하는 매각 물건만 보여 줘요.</p>
        {starMsg && <p data-onbid-star-msg="1" style={{ ...small, color: '#B23A2E', margin: '0 0 8px' }}>{starMsg}</p>}
        {stars.length > 0 && (
          <div data-onbid-stars={stars.length} style={{ background: PALETTE.bg, borderRadius: 12, padding: '10px 10px 4px', marginBottom: 14 }}>
            <button type="button" aria-expanded={starOpen} onClick={() => setStarOpen(!starOpen)} style={{ border: 'none', background: 'none', padding: '2px 4px 8px', fontSize: 14, fontWeight: 700, color: PALETTE.textPrimary, cursor: 'pointer', width: '100%', textAlign: 'left' }}>⭐ 관심 물건 {stars.length}개 <span style={{ fontWeight: 500, fontSize: 12, color: PALETTE.textSecondary }}>{starOpen ? '접기 ▴' : '펼치기 ▾'}</span></button>
            {starOpen && <div style={{ background: 'transparent' }}>{starRows.map((r) => card(r.x, r))}</div>}
            {starOpen && <p style={{ ...small, fontSize: 11, margin: '0 4px 6px' }}>마감 가까운 순이에요. 이 브라우저에만 저장돼서 다른 기기에서는 안 보여요.</p>}
          </div>
        )}
        <div style={row}>
          <select aria-label="시·도" data-onbid-sido="1" value={sido} onChange={(e) => pickSido(e.target.value)} style={sel}>{REGION_GROUPS.map((g) => <option key={g.sido} value={g.sido}>{g.sido}</option>)}</select>
          <select aria-label="시·군·구" data-onbid-region="1" value={f.code} onChange={(e) => set('code', e.target.value)} style={sel}>
            <option value="">{sidoShort(sido)} 전체</option>
            {regions.map((r) => <option key={r.code} value={r.code}>{withNewName(r.code, r.name)}{d?.ok ? ` (${count[r.code] || 0})` : ''}</option>)}
          </select>
          <select aria-label="최저 입찰가" data-onbid-max="1" value={f.max} onChange={(e) => set('max', Number(e.target.value))} style={sel}>{CAPS.map(([v, l]) => <option key={v} value={v}>{v ? `최저가 ${l}` : '가격 전체'}</option>)}</select>
          <select aria-label="정렬" data-onbid-sort="1" value={f.sort} onChange={(e) => set('sort', e.target.value)} style={sel}>
            <option value="end">마감 빠른 순</option><option value="price">최저가 낮은 순</option><option value="rate">감정가 대비 낮은 순</option>
          </select>
        </div>
        <div style={row}>{USES.map(([k, l]) => <button key={k} type="button" data-onbid-use={k} onClick={() => set('use', k)} style={chip(f.use === k)}>{l}</button>)}</div>
        <div style={row}>{[[false, '입찰로 사기'], [true, '바로 계약(수의계약)']].map(([k, l]) => <button key={l} type="button" data-onbid-direct={k ? 1 : 0} onClick={() => set('direct', k)} style={chip(f.direct === k)}>{l}</button>)}</div>
        {f.direct && <p style={{ ...small, margin: '0 0 8px' }}>입찰에서 여러 번 안 팔려서, 먼저 신청한 사람이 정해진 값에 살 수 있는 물건이에요. 안 팔린 까닭이 있는지 꼭 살펴보세요.</p>}
        <div style={row}>
          <button type="button" data-onbid-share="1" onClick={() => set('noShare', !f.noShare)} style={chip(f.noShare)}>{f.noShare ? '✓ ' : ''}지분만 파는 물건 빼기</button>
          <button type="button" data-onbid-failed="1" onClick={() => set('onlyFailed', !f.onlyFailed)} style={chip(f.onlyFailed)}>{f.onlyFailed ? '✓ ' : ''}한 번 이상 유찰</button>
        </div>
        {!d && <p style={small}>온비드에서 받는 중… 물건이 많은 곳은 시간이 걸려요.</p>}
        {d && !d.ok && <p data-onbid-error={d.code} style={{ ...small, color: '#B23A2E' }}>{ERR[d.code] || '공매 물건을 받지 못했어요. 잠시 뒤 시·도를 다시 골라 주세요.'}</p>}
        {d?.ok && (
          <>
            <div data-onbid-count="1" style={{ fontSize: 13, margin: '4px 0 8px' }}><b>{list.length.toLocaleString('ko-KR')}건</b> <span style={{ color: PALETTE.textMuted, fontSize: 12 }}>· {time(d.at)} 기준{d.cut ? ' · 물건이 너무 많아 일부만 받았어요' : ''}</span></div>
            {list.length === 0 && <p style={small}>이 조건에 맞는 물건이 없어요. 조건을 넓혀 보세요.</p>}
            {list.slice(0, n).map((x) => card(x))}
            {list.length > n && <button type="button" onClick={() => setN(n + 20)} style={{ ...chip(false), width: '100%', borderRadius: 8, padding: 10 }}>{(list.length - n).toLocaleString('ko-KR')}건 더 · 20개 더 보기</button>}
          </>
        )}
        <div style={{ ...small, background: PALETTE.accentSoft, borderRadius: 10, padding: '10px 12px', marginTop: 12 }}>
          <b>싸 보여도 먼저 확인하세요</b><br />
          · <b>세입자 보증금</b>: 먼저 들어온 세입자가 있으면 낙찰가와 따로 보증금을 물어줘야 할 수 있어요. 온비드의 재산명세서와 등기부를 꼭 보세요.<br />
          · <b>집 비우기</b>: 살던 사람이 안 나가면 보통 산 사람이 직접 소송까지 해야 해요.<br />
          · <b>감정가는 시세가 아니에요.</b> 평가한 날이 오래됐을 수 있으니 최근 실거래와 비교하세요.<br />
          · <b>재개발 구역</b>이면 새 집을 받을 수 있는지 조합이나 구청에 먼저 물어보세요.
        </div>
        <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '10px 0 0' }}>자료: 한국자산관리공사 온비드(공공데이터포털). 최대 세 시간쯤 늦을 수 있어요. 입찰 전에는 온비드 원문을 확인하세요.</p>
      </div>
      {lot && <BuildingCheck code={lot.code} label={regionLabel(lot.code)} pick={lot.pick} styles={styles} />}
    </>
  );
}
