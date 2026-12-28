'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PALETTE, labelFor } from '../lib/ui-helpers';
import { fmtEok, fmtMan } from '../lib/region-brief';
import { REGION_GROUPS } from '../lib/regions';
import { newHome, cleanHomes, evalHome, lowest, MAX_HOMES, HOMES_KEY } from '../lib/my-homes';

// v336: 재개발 vs 아파트 → "📝 내 매물 비교". 매물은 이 브라우저(localStorage)에만 저장한다.
// main = 위에서 고른 지역의 { code, d, loading }. 매물이 다른 지역이면 그 지역 자료를 하나씩 차례로 받는다(브이월드를 몰아서 부르지 않게).
const input = { width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '8px 10px', fontSize: 14, border: `1px solid ${PALETTE.border}`, borderRadius: 8, background: PALETTE.panel, color: PALETTE.textPrimary };
const pill = (on) => ({ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.textPrimary, borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' });
const REGIONS = REGION_GROUPS.map((g) => ({ sido: g.sido, items: g.items.filter((it) => !String(it.code).endsWith('000')) })).filter((g) => g.items.length);

const FIELDS = {
  villa: [
    ['buy', '매수가', '억', '예: 6'], ['landAr', '대지지분', '㎡', '등기부 대지권'], ['right', '권리가액', '억', '안내문 금액'],
    ['unit', '조합원 분양가', '억', '안내문 금액'], ['years', '입주까지', '년', ''],
  ],
  apt: [['buy', '매수가', '억', '예: 9'], ['area', '전용면적', '㎡', '예: 59']],
  both: [['deposit', '이어받을 전세 보증금', '억', '없으면 빈칸'], ['loan', '대출', '억', '없으면 빈칸'], ['fee', '취득세·중개비 등', '억', '예: 0.1']],
};

function Num({ label, unit, hint, value, onChange, k }) {
  return (
    <label style={{ fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 }}>
      {label}
      <span style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 3 }}>
        <input type="number" inputMode="decimal" min="0" step="any" value={value} onChange={onChange} placeholder={hint} data-myhome-input={k} style={input} />
        <span>{unit}</span>
      </span>
    </label>
  );
}

function Editor({ h, region, onChange, onRemove, onClose }) {
  const set = (k) => (e) => onChange({ ...h, [k]: e.target.value });
  const num = ([k, label, unit, hint]) => <Num key={k} k={k} label={label} unit={unit} hint={hint} value={h[k]} onChange={set(k)} />;
  const land = Number(h.landAr);
  return (
    <div data-myhome-editor={h.kind} style={{ border: `1px solid ${PALETTE.accent}`, borderRadius: 10, padding: 12, margin: '10px 0' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
        <label style={{ fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 }}>이름(메모)
          <input value={h.name} maxLength={30} onChange={set('name')} placeholder={h.kind === 'villa' ? '예: 신흥 3층 빌라' : '예: 산성역 59'} data-myhome-input="name" style={{ ...input, marginTop: 3 }} />
        </label>
        <label style={{ fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 }}>지역
          <select value={h.code} onChange={set('code')} data-myhome-input="code" style={{ ...input, marginTop: 3 }}>
            <option value="">고르기</option>
            {REGIONS.map((g) => <optgroup key={g.sido} label={g.sido}>{g.items.map((it) => <option key={it.code} value={it.code}>{it.name}</option>)}</optgroup>)}
          </select>
        </label>
        {h.kind === 'villa' && (
          <label style={{ fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 }}>동
            <input value={h.dong} maxLength={20} onChange={set('dong')} placeholder="예: 신흥동" list={`myhome-dongs-${h.id}`} data-myhome-input="dong" style={{ ...input, marginTop: 3 }} />
            <datalist id={`myhome-dongs-${h.id}`}>{(region?.dongs || []).map((g) => <option key={g.dong} value={g.dong} />)}</datalist>
          </label>
        )}
        {FIELDS[h.kind].map(num)}
        {FIELDS.both.map(num)}
      </div>
      {h.kind === 'villa' && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 10, fontSize: 12, color: PALETTE.textSecondary }}>
          받을 새 아파트
          {[['a59', '59㎡'], ['a84', '84㎡']].map(([k, l]) => <button key={k} type="button" data-myhome-size={k} onClick={() => onChange({ ...h, size: k })} style={pill(h.size === k)}>{l}</button>)}
          {land > 0 && <span>· 대지지분 {(land / 3.305785).toFixed(1)}평</span>}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" data-myhome-close="1" onClick={onClose} style={pill(true)}>입력 끝</button>
        <button type="button" data-myhome-remove="1" onClick={onRemove} style={{ ...pill(false), color: '#B23A2E' }}>이 매물 지우기</button>
      </div>
    </div>
  );
}

export default function MyHomes({ main, styles }) {
  const [st, setSt] = useState({ rate: '5', items: [] });
  const [openId, setOpenId] = useState(null);
  const [regions, setRegions] = useState({}); // 지역코드 → 응답 | { err: true }
  const [saveFail, setSaveFail] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    try { setSt(cleanHomes(JSON.parse(localStorage.getItem(HOMES_KEY) || 'null'))); } catch (e) { /* 저장분 없이 시작 */ }
  }, []);
  // 사용자가 바꿀 때만 저장한다(첫 렌더의 빈 목록이 저장분을 덮어쓰지 않게).
  const save = (next) => {
    setSt(next);
    try { localStorage.setItem(HOMES_KEY, JSON.stringify(next)); setSaveFail(false); } catch (e) { setSaveFail(true); }
  };
  const patch = (h) => save({ ...st, items: st.items.map((x) => (x.id === h.id ? h : x)) });
  const add = (kind) => {
    const h = newHome(kind, main.code, `${Date.now()}`);
    save({ ...st, items: [...st.items, h] });
    setOpenId(h.id);
  };
  const remove = (h) => {
    if (!window.confirm('이 매물을 지울까요?')) return;
    save({ ...st, items: st.items.filter((x) => x.id !== h.id) });
    setOpenId(null);
  };

  useEffect(() => { if (main.d) setRegions((r) => ({ ...r, [main.d.code]: main.d })); }, [main.d]);
  const codes = [...new Set(st.items.map((h) => h.code).filter(Boolean))].join(',');
  useEffect(() => {
    if (main.loading || busy.current) return;
    const c = codes.split(',').find((x) => x && !regions[x]);
    if (!c) return;
    busy.current = true;
    fetch(`/api/redev-compare?code=${c}`).then((r) => r.json()).catch(() => null)
      .then((d) => { busy.current = false; setRegions((r) => ({ ...r, [c]: d?.ok ? d : { err: true } })); });
  }, [codes, regions, main.loading]);

  const homes = st.items.map((h, i) => {
    const region = regions[h.code];
    return { h, region, r: evalHome(h, { rate: st.rate, region }), title: h.name.trim() || `${h.kind === 'villa' ? '빌라' : '아파트'} ${i + 1}` };
  });
  const open = homes.find((x) => x.h.id === openId);
  const minCash = lowest(homes.map((x) => x.r.cash));
  const minPy = lowest(homes.map((x) => x.r.perPy));
  const wait = (x) => (!x.h.code ? '지역 고르기' : !x.region ? '불러오는 중…' : x.region.err ? '자료 못 받음' : null);
  const pct = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(0)}%`;
  const muted = (t) => <span style={{ color: PALETTE.textMuted, fontWeight: 500 }}>{t}</span>;
  const best = (t, on) => (on ? <strong data-myhome-best="1" style={{ color: PALETTE.accentDark }}>{t}</strong> : t);
  const villas = homes.some((x) => x.h.kind === 'villa');
  const onlyVilla = (f) => (x) => (x.h.kind === 'villa' ? f(x) : muted('해당 없음'));
  const ROWS = [
    ['cash', '처음 필요한 현금', (x) => best(fmtEok(x.r.cash), minCash != null && x.r.cash === minCash)],
    villas && ['premium', '프리미엄', onlyVilla((x) => fmtEok(x.r.premium))],
    villas && ['extra', '나중에 낼 분담금', onlyVilla((x) => (x.r.extra < 0 ? `${fmtEok(-x.r.extra)} 돌려받음` : fmtEok(x.r.extra ?? NaN)))],
    villas && ['interest', '기다리는 동안 이자', onlyVilla((x) => fmtEok(x.r.interest))],
    ['total', '다 합친 돈', (x) => <strong>{fmtEok(x.r.total)}</strong>],
    ['perPy', '새 집·아파트 평당', (x) => (x.r.perPy == null ? '-' : <>{best(fmtMan(x.r.perPy), minPy != null && x.r.perPy === minPy)} {muted(`(${x.r.pyeong}평)`)}</>)],
    ['diff', '지금 신축 시세와 비교', (x) => {
      if (wait(x)) return muted(wait(x));
      if (x.r.target == null) return muted(x.h.kind === 'apt' && !x.r.targetN ? '59·84㎡만 비교' : '신축 거래 5건 미만');
      if (x.r.diff == null) return muted(`신축 ${fmtEok(x.r.target)}`);
      return <>{fmtEok(Math.abs(x.r.diff))} {x.r.diff >= 0 ? '덜 듦' : '더 듦'} {muted(`(신축 ${fmtEok(x.r.target)})`)}</>;
    }],
    villas && ['land', '대지지분 평당', onlyVilla((x) => fmtMan(x.r.landPy))],
    villas && ['dong', '같은 동 구역 안 시세', onlyVilla((x) => {
      if (wait(x)) return muted(wait(x));
      if (!x.h.dong.trim()) return muted('동 넣기');
      if (x.r.dongMed == null) return muted(`거래 부족(${x.r.dongN || 0}건)`);
      return <>{fmtMan(x.r.dongMed)} {muted(`(${x.r.dongN}건)`)}{x.r.landDiff != null && <div style={{ fontWeight: 800 }}>{Math.abs(x.r.landDiff) < 0.005 ? '시세와 같음' : `시세보다 ${pct(x.r.landDiff)}`}</div>}</>;
    })],
    homes.some((x) => x.r.deposit > 0) && ['deposit', '돌려줄 전세 보증금', (x) => (x.r.deposit > 0 ? fmtEok(x.r.deposit) : muted('없음'))],
  ].filter(Boolean);
  const side = { position: 'sticky', left: 0, zIndex: 1, background: PALETTE.panel, textAlign: 'left', width: 92, minWidth: 92, whiteSpace: 'normal', wordBreak: 'keep-all', padding: '9px 8px 9px 0', fontSize: 12, fontWeight: 600, color: PALETTE.textSecondary, borderBottom: `1px solid ${PALETTE.border}`, verticalAlign: 'top' };
  const cell = { minWidth: 118, padding: '9px 8px', fontSize: 13, lineHeight: 1.5, textAlign: 'left', whiteSpace: 'normal', borderBottom: `1px solid ${PALETTE.border}`, verticalAlign: 'top', color: PALETTE.textPrimary };
  const small = { fontSize: 10.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 };
  const full = st.items.length >= MAX_HOMES;

  return (
    <div style={styles.card} className="ui-card" data-myhomes="1">
      <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>📝 내 매물 비교 ({st.items.length}/{MAX_HOMES})</h3>
      <p style={{ fontSize: 12, color: PALETTE.textSecondary, margin: '0 0 10px', lineHeight: 1.6 }}>
        보고 있는 빌라와 아파트를 넣으면 드는 돈을 같은 기준으로 나란히 보여 줘요. 넣은 내용은 이 기기의 브라우저에만 저장돼요.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" data-myhome-add="villa" disabled={full} onClick={() => add('villa')} style={{ ...pill(!full), opacity: full ? 0.5 : 1 }}>+ 빌라</button>
        <button type="button" data-myhome-add="apt" disabled={full} onClick={() => add('apt')} style={{ ...pill(!full), opacity: full ? 0.5 : 1 }}>+ 아파트</button>
        {villas && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: PALETTE.textSecondary }}>
            이자율(연)
            <input type="number" inputMode="decimal" min="0" step="any" value={st.rate} onChange={(e) => save({ ...st, rate: e.target.value })} data-myhome-input="rate" style={{ ...input, width: 64, padding: '6px 8px' }} />%
          </label>
        )}
      </div>
      {saveFail && <p style={{ ...small, color: '#B23A2E' }}>이 브라우저에 저장하지 못했어요. 화면을 닫으면 넣은 내용이 사라져요.</p>}
      {open && <Editor key={open.h.id} h={open.h} region={open.region} onChange={patch} onRemove={() => remove(open.h)} onClose={() => setOpenId(null)} />}
      {homes.length > 0 && (
        <>
          <div style={{ overflowX: 'auto', marginTop: 10 }}>
            <table data-myhome-table="1" style={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%' }}>
              <thead>
                <tr>
                  <th style={side} aria-label="항목" />
                  {homes.map((x) => (
                    <th key={x.h.id} style={{ ...cell, overflowWrap: 'anywhere' }}>
                      <div style={{ fontWeight: 800 }}>{x.h.kind === 'villa' ? '🏚️' : '🏢'} {x.title}</div>
                      <div style={{ fontSize: 11, fontWeight: 500, color: PALETTE.textMuted }}>
                        {x.h.code ? labelFor(x.h.code) : '지역 없음'}{x.h.kind === 'villa' && x.h.dong ? ` ${x.h.dong}` : ''}{x.h.kind === 'villa' ? ` → ${x.h.size === 'a59' ? 59 : 84}㎡` : x.h.area ? ` ${x.h.area}㎡` : ''}
                      </div>
                      <button type="button" data-myhome-edit={x.h.id} onClick={() => setOpenId(openId === x.h.id ? null : x.h.id)} style={{ ...pill(openId === x.h.id), padding: '3px 10px', fontSize: 11, marginTop: 4 }}>고치기</button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map(([k, label, f]) => (
                  <tr key={k} data-myhome-row={k}>
                    <th scope="row" style={side}>{label}</th>
                    {homes.map((x) => <td key={x.h.id} style={cell}>{f(x)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {homes.filter((x) => x.r.missing.length > 0).map((x) => (
            <p key={x.h.id} data-myhome-missing={x.h.id} style={{ fontSize: 12, color: PALETTE.textSecondary, margin: '8px 0 0' }}>{x.title}: {x.r.missing.join('·')} 칸이 비어 있어요. 넣으면 나머지도 계산돼요.</p>
          ))}
          <p style={small}>
            처음 필요한 현금 = 매수가 − 이어받을 보증금 − 대출 + 취득세·중개비 등. 다 합친 돈 = 매수가 + 취득세·중개비 등{villas ? ' + 분담금 + 이자(빌라만, 매수가 전액에 단순 이자)' : ''}. 파란 글씨는 가장 낮은 값이에요.
            평당은 공급면적으로 환산한 추정이고, 아파트의 나이·위치 차이는 반영하지 않아요. 신축 시세는 그 구에서 준공 10년 이내 아파트의 최근 거래 중간값이에요.
            {villas && ' 양도세, 이주비, 기다리는 동안 살 집 비용은 빠져 있어요. 같은 동 구역 안 시세는 대지지분 평당 중간값이고 5건 이상일 때만 비교해요.'}
          </p>
        </>
      )}
    </div>
  );
}
