'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fmtEok, fmtMan } from '../lib/region-brief';
import { REGION_GROUPS } from '../lib/regions';
import { searchRegions } from '../lib/region-search';
import { lastCompleteYm } from '../lib/market-change';
import { ymAdd } from '../lib/period';
import { copyText } from '../lib/copy-text';
import { nearestStation } from '../lib/subway';
import { nearestOf } from '../lib/place-info';
import { indexHouseholds, findHouseholds } from '../lib/household-match';
import { newHome, cleanHomes, HOMES_KEY, MAX_HOMES } from '../lib/my-homes';
import VillaPicks from './VillaPicks';
import { countHere, OPEN_KEY } from '../lib/onbid';
import { AUCTION_KEY, SALE_TAB_KEY } from '../lib/auction';
import { LOAN_AS_OF } from '../lib/loan-limit';
import { TAX_AS_OF } from '../lib/acq-tax';
import {
  NEEDS, needsOf, applyNeeds, SIZES, PREFS, OWNS, RULES, SIDOS, MONTHS, MAX_REGIONS, shortlist, pickInRegion, rankPicks, regionReasons, complexNotes, maxPrice,
} from '../lib/buy-pick';

// v360: 무료 「매수 추천」. AI를 부르지 않고 사이트 자료(부동산원 주간·월간, 국토부 실거래)와 정해 둔 점수로만 계산한다.
// 조건은 이 브라우저에만 저장하고 서버로 보내지 않는다.
const KEY = 'apt-dashboard-buy-pick';
const BASE = { cash: '', income: '', debt: '', own: 'none', live: 'y', size: 'any', pref: 'even', sidos: ['서울', '경기'], codes: [], rate: '', hh: 'all', st: 'all', sc: 'all' };
const box = { width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '9px 10px', fontSize: 15, border: `1px solid ${PALETTE.border}`, borderRadius: 8, background: PALETTE.panel, color: PALETTE.textPrimary };
const pill = (on) => ({ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.textPrimary, borderRadius: 999, padding: '7px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer' });
const small = { fontSize: 12.5, color: PALETTE.textMuted, lineHeight: 1.6 };
const won = (v) => (v >= 10000 ? fmtEok(v) : fmtMan(v));
const pt = (v) => `${v.toFixed(1)}점`;
const nameOf = (code) => { for (const g of REGION_GROUPS) { const it = g.items.find((x) => x.code === code); if (it) return it.name; } return code; };
const day = (n) => `${String(n).slice(2, 4)}.${String(n).slice(4, 6)}.${String(n).slice(6, 8)}`;
const LIMIT = { ltv: '집값 비율', cap: '금액 상한', dsr: '소득', owned: '집이 있어 대출 안 됨', live: '직접 살지 않아 대출 안 됨' };

function clean(v) {
  const o = { ...BASE };
  ['cash', 'income', 'debt', 'rate'].forEach((k) => { if (typeof v?.[k] === 'string' && /^\d*\.?\d*$/.test(v[k])) o[k] = v[k]; });
  if (OWNS[v?.own]) o.own = v.own; if (SIZES[v?.size]) o.size = v.size; if (PREFS[v?.pref]) o.pref = v.pref; if (v?.live === 'n') o.live = 'n';
  Object.entries(NEEDS).forEach(([k, [, m]]) => { if (m[v?.[k]]) o[k] = v[k]; });
  if (Array.isArray(v?.sidos)) o.sidos = v.sidos.filter((x) => SIDOS.includes(x));
  if (Array.isArray(v?.codes)) o.codes = v.codes.filter((x) => typeof x === 'string' && nameOf(x) !== x).slice(0, MAX_REGIONS);
  return o;
}
const getJson = async (url, signal) => { try { const r = await fetch(url, { signal }); return r.ok ? await r.json() : null; } catch (e) { return null; } };

// v361: 세대수·역·초등학교. 세대수와 학교는 한 번 받으면 이 화면이 열려 있는 동안 다시 쓴다.
const hhStore = {}; const schoolStore = {}; const spotStore = {};
async function loadHouseholds(code, signal) {
  if (!hhStore[code]) { const j = await getJson(`/api/households?code=${code}`, signal); if (j?.rows?.length) hhStore[code] = indexHouseholds(j.rows); }
}
async function loadSchools(sido, signal) {
  if (!schoolStore[sido]) { const j = await getJson(`/api/school-locations?sido=${encodeURIComponent(sido)}`, signal); const l = (j?.schools || []).filter((x) => x.kind === '초등학교'); if (l.length) schoolStore[sido] = l; }
}
async function loadSpots(list, signal) {
  const todo = list.filter((x) => !spotStore[x.key]);
  for (let i = 0; i < todo.length; i += 100) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const r = await fetch('/api/complex-spots', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: todo.slice(i, i + 100).map((x) => ({ k: x.key, j: x.jibun })) }), signal });
      // eslint-disable-next-line no-await-in-loop
      if (r.ok) Object.assign(spotStore, (await r.json()).data);
    } catch (e) { if (signal.aborted) return; }
  }
}
const hhOf = (x) => (hhStore[x.code] ? findHouseholds(hhStore[x.code], x.dong, x.apt) : null);
function infoOf(x, sido) {
  const c = spotStore[x.key]; const st = c && nearestStation(c.lat, c.lng);
  return { hh: hhOf(x), st: st ? { name: st.name, m: st.distanceM } : null, sc: c ? nearestOf(schoolStore[sido], c) : null };
}

function Row({ label, children }) {
  return <div style={{ marginTop: 14 }}><div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{label}</div><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>{children}</div></div>;
}
const Pills = ({ name, items, value, onPick }) => items.map(([k, l]) => <button key={k} type="button" data-pick={`${name}-${k}`} aria-pressed={value === k} style={pill(value === k)} onClick={() => onPick(k)}>{l}</button>);

export default function BuyPick({ styles, onOpenOnbid = null }) {
  const [court, setCourt] = useState({}); // v383: 지역코드 → 내가 담아 둔 법원 경매 수
  useEffect(() => { try { const n = {}; JSON.parse(window.localStorage.getItem(AUCTION_KEY) || '[]').forEach((h) => { if (h?.code) n[h.code] = (n[h.code] || 0) + 1; }); setCourt(n); } catch (e) { /* 저장 막힘 */ } }, []);
  const openCourt = () => { try { window.sessionStorage.removeItem(OPEN_KEY); window.localStorage.setItem(SALE_TAB_KEY, 'court'); } catch (e) { /* 공매 탭으로 열린다 */ } onOpenOnbid(); };
  const [onbid, setOnbid] = useState({}); // v381: 지역코드 → { bid, direct } 공매로 나온 집 수
  const [f, setF] = useState(BASE);
  const [mort, setMort] = useState(null); // 한국은행 주담대 금리
  const [find, setFind] = useState('');
  const [msg, setMsg] = useState('');
  const [step, setStep] = useState('');
  const [res, setRes] = useState(null);
  const [copied, setCopied] = useState('');
  const [added, setAdded] = useState({}); // 단지 키 → 「내 매물 비교」 담기 결과
  const ctl = useRef(null);
  const resultRef = useRef(null);
  useEffect(() => {
    try { const v = JSON.parse(window.localStorage.getItem(KEY) || 'null'); if (v) setF(clean(v)); } catch (e) { /* 무시 */ }
    getJson('/api/rates').then((d) => { const m = d?.series?.find((s) => s.id === 'mortgage' && s.ok); if (m) setMort({ v: m.v, t: m.t }); });
    return () => ctl.current?.abort();
  }, []);
  const set = (p) => { const n = { ...f, ...p }; setF(n); try { window.localStorage.setItem(KEY, JSON.stringify(n)); } catch (e) { /* 저장 못 해도 괜찮다 */ } };
  const num = (k) => (e) => { const v = e.target.value; if (/^\d*\.?\d*$/.test(v)) set({ [k]: v }); };
  const rate = f.rate !== '' ? Number(f.rate) : mort?.v ?? 5;
  const q = useMemo(() => ({
    cash: Number(f.cash) * 10000, income: Number(f.income) || 0, debt: Number(f.debt) || 0, rate, own: f.own, live: f.live === 'y', size: f.size, pref: f.pref, sidos: f.sidos, codes: f.codes, needs: { hh: f.hh, st: f.st, sc: f.sc },
  }), [f, rate]);
  const hits = find.trim().length >= 2 ? searchRegions(REGION_GROUPS, [], find, 6).filter((x) => x.kind === 'sgg' && !f.codes.includes(x.code)) : [];
  const area = { s: 59, m: 84, l: 114 }[f.size] || 59;
  const budget = q.cash > 0 ? { reg: maxPrice(area, q, { metro: true, adjusted: true }), free: maxPrice(area, q, { metro: true, adjusted: false }) } : null;

  const run = async () => {
    if (!(q.cash >= 1000)) { setMsg('가진 현금을 억 단위로 넣어 주세요. 예: 4'); return; }
    ctl.current?.abort(); const c = new AbortController(); ctl.current = c;
    setMsg(''); setRes(null); setCopied(''); setStep('부동산원 시세로 지역을 고르는 중이에요…');
    const [weekly, prices] = await Promise.all([getJson('/api/weekly-report', c.signal), getJson('/api/region-prices', c.signal)]);
    if (c.signal.aborted) return;
    if (!weekly?.report?.all && !q.codes.length) { setStep(''); setMsg('부동산원 자료를 받지 못했어요. 잠시 뒤 다시 눌러 주세요.'); return; }
    const { regions, matched, permitSkipped } = shortlist(q, weekly, prices);
    if (!regions.length) {
      setStep(''); setMsg(permitSkipped ? '고른 지역은 토지거래허가구역이라, 직접 살 때만 살 수 있어요. 「직접 살 거예요」로 바꾸거나 다른 지역을 골라 주세요.' : '이 예산에 맞는 지역이 없어요. 지역을 넓히거나 평형을 줄여 보세요.'); return;
    }
    const d = new Date(); const now = d.getFullYear() * 100 + d.getMonth() + 1; const start = ymAdd(String(now), -(MONTHS - 1));
    const rows = []; const failed = [];
    for (let i = 0; i < regions.length; i += 2) {
      setStep(`${regions.length}곳의 실거래를 보는 중이에요… ${i}/${regions.length}`);
      const pair = regions.slice(i, i + 2);
      // eslint-disable-next-line no-await-in-loop
      const j = await getJson(`/api/trades?codes=${pair.map((r) => r.code).join(',')}&start=${start}&end=${now}`, c.signal);
      if (c.signal.aborted) return;
      pair.forEach((r) => {
        const miss = !j?.data || (j.failed || []).some((k) => k.startsWith(`${r.code}_`));
        if (miss) failed.push(r.label);
        if (j?.data) rows.push(pickInRegion(r, Object.entries(j.data).filter(([k]) => k.startsWith(`${r.code}_`)).flatMap(([, v]) => v), q, { now, completeYm: lastCompleteYm(d) }));
      });
    }
    // 세대수로 먼저 거르고, 남은 단지만 위치를 묻는다. 조건이 없으면 화면에 보일 단지만.
    setStep('세대수와 역·초등학교 거리를 확인하는 중이에요…');
    const needs = needsOf(q.needs); const sidos = [...new Set(rows.map((r) => r.sido))];
    await Promise.all([...rows.map((r) => loadHouseholds(r.code, c.signal)), ...sidos.map((s) => loadSchools(s, c.signal))]);
    const byHh = rows.map((r) => (needs.includes('hh') ? applyNeeds(r, { hh: q.needs.hh }, (x) => ({ hh: hhOf(x) })) : { ...r, unknown: 0 }));
    const far = needs.includes('st') || needs.includes('sc');
    await loadSpots(byHh.flatMap((r) => (far ? r.cands : r.top.slice(0, 3))), c.signal);
    if (c.signal.aborted) return;
    const done = byHh.map((r) => {
      const n = applyNeeds(r, { ...q.needs, hh: 'all' }, (x) => infoOf(x, r.sido));
      return { ...n, unknown: n.unknown + r.unknown, info: Object.fromEntries(n.top.map((x) => [x.key, infoOf(x, r.sido)])) };
    });
    setAdded({});
    setStep('');
    setRes({ now, rows: rankPicks(done), matched, permitSkipped, failed, q, week: weekly?.weekDesc, ym: prices?.ym, weight: PREFS[q.pref][1] });
    setTimeout(() => resultRef.current?.scrollIntoView({ block: 'start' }), 60);
    // v381: 추천에는 섞지 않고, 그 지역에 공매 물건이 있는지만 알린다. 온비드가 몰아 물으면 끊어서 시·도 하나씩. 못 받으면 아무 말도 안 한다.
    const shown = done.filter((r) => r.top.length); setOnbid({});
    for (const sd of new Set(shown.map((r) => r.sido))) { // eslint-disable-line no-restricted-syntax
      const o = await getJson(`/api/onbid?sido=${encodeURIComponent(sd)}&use=10200`, c.signal); // eslint-disable-line no-await-in-loop
      if (c.signal.aborted) return;
      if (o?.ok) { const items = REGION_GROUPS.find((g) => g.sido === sd)?.items || []; setOnbid((p) => ({ ...p, ...Object.fromEntries(shown.filter((r) => r.sido === sd).map((r) => [r.code, countHere(o.items, items, r.code)])) })); }
    }
  };

  const openOnbid = (r) => {
    try { window.sessionStorage.setItem(OPEN_KEY, JSON.stringify({ sido: r.sido, code: r.code, direct: !onbid[r.code].bid })); } catch (e) { /* 저장 못 하면 공매 화면만 연다 */ }
    onOpenOnbid();
  };
  const put = (x) => {
    let t = '담지 못했어요';
    try {
      const st = cleanHomes(JSON.parse(window.localStorage.getItem(HOMES_KEY) || 'null'));
      const area = String(Math.round(x.area * 100) / 100);
      if (st.items.some((h) => h.kind === 'apt' && h.code === x.code && h.dong === x.dong && h.name === x.apt && h.area === area)) t = '이미 담겨 있어요';
      else if (st.items.length >= MAX_HOMES) t = `매물이 ${MAX_HOMES}개라 더 담을 수 없어요`;
      else {
        const h = { ...newHome('apt', x.code, Date.now()), name: x.apt, dong: x.dong, jibun: x.jibun, area, buy: String(Math.round(x.price) / 10000) };
        window.localStorage.setItem(HOMES_KEY, JSON.stringify({ ...st, items: [...st.items, h] })); t = '✓ 담았어요';
      }
    } catch (e) { /* 저장 못 하는 브라우저 */ }
    setAdded((a) => ({ ...a, [x.key]: t }));
  };
  const place = (i, k) => (i?.[k] ? `${k === 'st' ? '🚇' : '🏫'} ${i[k].name} ${i[k].m.toLocaleString()}m` : null);
  const needText = res ? needsOf(res.q.needs).map((k) => `${NEEDS[k][0]} ${NEEDS[k][1][res.q.needs[k]]}`).join(', ') : '';
  const unknown = res ? res.rows.reduce((s, r) => s + r.unknown, 0) : 0;
  const ok = res ? res.rows.filter((r) => r.top.length) : [];
  const none = res ? res.rows.filter((r) => !r.top.length) : [];
  const copy = async () => {
    const lines = [
      '아래는 부동산 사이트 「도갱노노」가 공개 자료로 계산한 매수 후보예요. 조건에 맞는 순서가 타당한지, 놓친 위험과 더 확인할 것을 알려 주세요.',
      `내 조건: 현금 ${fmtEok(res.q.cash)}, 연소득 ${res.q.income ? fmtMan(res.q.income) : '모름'}, 가진 집 ${OWNS[res.q.own]}, ${res.q.live ? '직접 거주' : '직접 살지 않음'}, ${SIZES[res.q.size][0]}, 중요한 것 ${PREFS[res.q.pref][0]}${needText ? `, 꼭 필요한 조건 ${needText}` : ''}`,
      `자료: 부동산원 주간 ${res.week || '?'}, 국토부 실거래 최근 6개월`,
      ...ok.map((r, i) => `${i + 1}. ${r.label} ${r.score}점 — ${[...regionReasons(r).good, ...regionReasons(r).bad].join(', ')}\n${r.top.slice(0, 3).map((x) => `   - ${x.apt}(${x.dong}) 전용 ${Math.round(x.area)}㎡ ${fmtEok(x.price)}, ${x.built || '?'}년, 6개월 ${x.n}건, ${[r.info[x.key]?.hh ? `${r.info[x.key].hh.toLocaleString()}세대` : null, place(r.info[x.key], 'st'), place(r.info[x.key], 'sc')].filter(Boolean).map((t) => `${t}, `).join('')}필요한 현금 ${fmtEok(x.cost.need)}`).join('\n')}`),
    ];
    setCopied((await copyText(lines.join('\n'))) === 'ok' ? '복사했어요. Claude 앱에 붙여 넣으세요.' : '복사하지 못했어요.');
  };

  return (
    <div data-buy-pick="1" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 12 }}>
      <div style={styles.card} className="ui-card">
        <h2 style={styles.sectionTitle}>내 조건 넣기</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: 10 }}>
          {[['cash', '가진 현금(억)', '예: 4'], ['income', '연소득(만원)', '예: 6000'], ['debt', '다른 대출 1년 상환액(만원)', '없으면 빈칸'], ['rate', '대출 금리(%)', mort ? `${mort.v} (${String(mort.t).slice(0, 4)}.${String(mort.t).slice(4)} 평균)` : '5']].map(([k, l, h]) => (
            <label key={k} style={{ fontSize: 13, color: PALETTE.textSecondary, minWidth: 0 }}>{l}
              <input inputMode="decimal" value={f[k]} onChange={num(k)} placeholder={h} data-pick-input={k} style={{ ...box, marginTop: 4 }} />
            </label>
          ))}
        </div>
        <Row label="지금 우리 세대가 가진 집"><Pills name="own" items={Object.entries(OWNS)} value={f.own} onPick={(v) => set({ own: v })} /></Row>
        <Row label="직접 살 집인가요?"><Pills name="live" items={[['y', '직접 살 거예요'], ['n', '살지 않아요']]} value={f.live} onPick={(v) => set({ live: v })} /></Row>
        <Row label="집 크기"><Pills name="size" items={Object.entries(SIZES).map(([k, v]) => [k, v[0]])} value={f.size} onPick={(v) => set({ size: v })} /></Row>
        <Row label="무엇이 가장 중요한가요?"><Pills name="pref" items={Object.entries(PREFS).map(([k, v]) => [k, v[0]])} value={f.pref} onPick={(v) => set({ pref: v })} /></Row>
        <details data-pick-needs="1" open={needsOf(f).length > 0 || undefined} style={{ marginTop: 14 }}>
          <summary style={{ fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>꼭 필요한 조건 (세대수·지하철역·초등학교)</summary>
          {Object.entries(NEEDS).map(([k, [l, m]]) => <Row key={k} label={l}><Pills name={k} items={[['all', m.all], ...Object.entries(m).filter(([v]) => v !== 'all')]} value={f[k]} onPick={(v) => set({ [k]: v })} /></Row>)}
          <p style={{ ...small, margin: '6px 0 0' }}>거리는 직선거리예요. 초등학교는 가장 가까운 곳이고 실제 배정 학교와 다를 수 있어요.</p>
        </details>
        <Row label={f.codes.length ? '고른 구·시만 봐요' : '어디를 볼까요?'}>
          {!f.codes.length && <button type="button" data-pick="sido-all" style={pill(!f.sidos.length)} onClick={() => set({ sidos: [] })}>전국</button>}
          {!f.codes.length && SIDOS.map((s) => <button key={s} type="button" data-pick={`sido-${s}`} aria-pressed={f.sidos.includes(s)} style={pill(f.sidos.includes(s))} onClick={() => set({ sidos: f.sidos.includes(s) ? f.sidos.filter((x) => x !== s) : [...f.sidos, s] })}>{s}</button>)}
          {f.codes.map((c) => <button key={c} type="button" data-pick-code={c} style={pill(true)} onClick={() => set({ codes: f.codes.filter((x) => x !== c) })}>{nameOf(c)} ✕</button>)}
        </Row>
        <div style={{ marginTop: 8, maxWidth: 360 }}>
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={`구·시를 직접 고르기 (${MAX_REGIONS}곳까지) 예: 수정구`} data-pick-input="find" style={box} />
          {hits.length > 0 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>{hits.map((h) => <button key={h.code} type="button" data-pick-hit={h.code} style={pill(false)} disabled={f.codes.length >= MAX_REGIONS} onClick={() => { set({ codes: [...f.codes, h.code] }); setFind(''); }}>+ {h.label}</button>)}</div>}
        </div>
        {budget && (
          <p data-pick-budget="1" style={{ fontSize: 13.5, lineHeight: 1.7, margin: '14px 0 0' }}>
            대출·취득세·중개비까지 따지면 {budget.reg === budget.free ? <>수도권에서 <b>{fmtEok(budget.reg)}</b>까지</> : <>서울·성남 같은 규제지역은 <b>{fmtEok(budget.reg)}</b>, 규제가 없는 수도권은 <b>{fmtEok(budget.free)}</b>까지</>} 살 수 있어요.
            {!(q.income > 0) && <span style={{ color: '#B23A2E' }}> 연소득을 넣지 않아 실제보다 많이 나올 수 있어요.</span>}
          </p>
        )}
        <button type="button" data-pick-run="1" onClick={run} disabled={!!step} style={{ ...pill(true), marginTop: 14, padding: '12px 22px', fontSize: 15, opacity: step ? 0.6 : 1 }}>추천 보기</button>
        {step && <p data-pick-step="1" style={{ ...small, color: PALETTE.accentDark, fontWeight: 700 }}>{step}</p>}
        {msg && <p data-pick-msg="1" style={{ ...small, color: '#B23A2E' }}>{msg}</p>}
        <p style={{ ...small, margin: '10px 0 0' }}>요금이 들지 않아요. 넣은 조건은 이 기기에만 저장돼요.</p>
      </div>

      {res && (
        <div ref={resultRef} data-pick-result="1" style={{ ...styles.card, scrollMarginTop: 70 }} className="ui-card">
          <h2 style={styles.sectionTitle}>{ok.length ? `조건에 맞는 순서 — 지역 ${ok.length}곳` : '맞는 단지를 찾지 못했어요'}</h2>
          <p style={{ ...small, margin: '-4px 0 12px' }}>
            {ok.length ? `「${PREFS[res.q.pref][0]}」 기준 100점 만점이에요. 지난 자료로 매긴 점수이고, 앞으로 오를 곳을 맞히는 것은 아니에요.` : '예산을 바꾸거나 평형·지역을 넓혀 보세요.'}
            {!res.q.codes.length && res.matched > res.rows.length && ` 예산에 맞을 만한 ${res.matched}곳 중 가격 흐름 점수가 높은 ${res.rows.length}곳을 자세히 봤어요.`}
            {res.permitSkipped > 0 && ` 직접 살지 않으면 살 수 없는 토지거래허가구역 ${res.permitSkipped}곳은 뺐어요.`}
            {needText && ` 「${needText}」에 맞는 단지만 골랐어요.`}
            {unknown > 0 && ` 자료가 없어 확인하지 못한 단지 ${unknown}곳은 뺐어요.`}
          </p>
          {res.failed.length > 0 && <p style={{ ...small, color: '#B23A2E' }}>{res.failed.join(', ')}은 실거래 일부를 못 받아 점수가 달라질 수 있어요. 잠시 뒤 다시 눌러 주세요.</p>}
          {ok.map((r, i) => {
            const why = regionReasons(r);
            return (
              <section key={r.code} data-pick-region={r.code} style={{ borderTop: `1px solid ${PALETTE.border}`, padding: '14px 0' }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 17 }}>{i + 1}. {r.label}</b><b style={{ color: PALETTE.accentDark }}>{pt(r.score)}</b>
                  <span style={small}>{fmtEok(r.top[0].max)}까지 가능 · 맞는 단지 {r.matched}곳</span>
                </div>
                {why.good.length > 0 && <div style={{ fontSize: 13.5, lineHeight: 1.7 }}>👍 {why.good.join(' · ')}</div>}
                {why.bad.length > 0 && <div style={{ fontSize: 13.5, lineHeight: 1.7 }}>⚠️ {why.bad.join(' · ')}</div>}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))', gap: 8, marginTop: 8 }}>
                  {r.top.slice(0, 3).map((x) => (
                    <div key={`${x.dong}${x.apt}`} data-pick-apt={x.apt} style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: 12, minWidth: 0, overflowWrap: 'anywhere' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ fontSize: 14.5 }}>{x.apt}</b><b style={{ color: PALETTE.accentDark, flexShrink: 0 }}>{pt(x.score)}</b></div>
                      <div style={small}>{x.dong} · 전용 {Math.round(x.area)}㎡ · {x.built ? `${x.built}년` : '준공 모름'} · 6개월 {x.n}건</div>
                      <div data-pick-spot="1" style={small}>{[r.info[x.key]?.hh ? `🏢 ${r.info[x.key].hh.toLocaleString()}세대` : null, place(r.info[x.key], 'st'), place(r.info[x.key], 'sc')].filter(Boolean).join(' · ') || '세대수·위치 자료가 없어요'}</div>
                      <div style={{ fontSize: 18, fontWeight: 800, margin: '4px 0' }}>{fmtEok(x.price)}</div>
                      <div style={{ fontSize: 13, lineHeight: 1.65 }}>
                        대출 {x.cost.loan > 0 ? fmtEok(x.cost.loan) : '0원'} <span style={small}>({LIMIT[x.cost.by]})</span> · 세금·중개비 {fmtMan(x.cost.tax + x.cost.fee)}<br />
                        필요한 현금 <b>{fmtEok(x.cost.need)}</b> → <b>{won(x.left)}</b> 남아요
                        {x.cost.monthly > 0 && <><br />매달 갚을 돈 {fmtMan(x.cost.monthly)}</>}
                      </div>
                      {complexNotes(x).map((t) => <div key={t} style={{ ...small, color: '#B23A2E' }}>⚠️ {t}</div>)}
                      <a href={`/?c=${x.code}&d=${encodeURIComponent(x.dong)}&a=${encodeURIComponent(x.apt)}`} target="_blank" rel="noreferrer" style={{ fontSize: 13, fontWeight: 700, color: PALETTE.accentDark }}>지도에서 자세히 ›</a>
                      <button type="button" data-pick-put={x.key} onClick={() => put(x)} disabled={!!added[x.key]} style={{ border: 'none', background: 'none', padding: '6px 0 0 12px', fontSize: 13, fontWeight: 700, color: PALETTE.accentDark, cursor: 'pointer' }}>{added[x.key] || '📝 내 매물 비교에 담기'}</button>
                    </div>
                  ))}
                </div>
                {onOpenOnbid && court[r.code] > 0 && (
                  <button type="button" data-pick-court={r.code} onClick={openCourt} style={{ display: 'block', border: 'none', background: 'none', padding: '10px 0 0', fontSize: 13, fontWeight: 600, color: PALETTE.textSecondary, cursor: 'pointer', textAlign: 'left' }}>
                    ⚖️ 이 지역에 담아 둔 경매 물건 {court[r.code]}건 <b style={{ color: PALETTE.accentDark }}>따로 보기 ›</b>
                  </button>
                )}
                {onOpenOnbid && onbid[r.code] && onbid[r.code].bid + onbid[r.code].direct > 0 && (
                  <button type="button" data-pick-onbid={r.code} onClick={() => openOnbid(r)} style={{ display: 'block', border: 'none', background: 'none', padding: '10px 0 0', fontSize: 13, fontWeight: 600, color: PALETTE.textSecondary, cursor: 'pointer', textAlign: 'left' }}>
                    🔨 이 지역에 공매로 나온 집도 있어요: {[onbid[r.code].bid && `입찰 ${onbid[r.code].bid}건`, onbid[r.code].direct && `바로 계약 ${onbid[r.code].direct}건`].filter(Boolean).join(' · ')} <b style={{ color: PALETTE.accentDark }}>따로 보기 ›</b>
                  </button>
                )}
              </section>
            );
          })}
          {none.length > 0 && <p style={small}>살펴봤지만 맞는 집이 없던 곳: {none.map((r) => r.label).join(', ')}</p>}
          {ok.length > 0 && (
            <>
              <button type="button" data-pick-copy="1" onClick={copy} style={pill(false)}>📋 Claude에게 물어볼 내용 복사</button> <span style={small}>{copied || '넣은 현금·소득도 함께 복사돼요.'}</span>
              <details style={{ marginTop: 12 }}>
                <summary style={{ fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>점수는 이렇게 매겨요</summary>
                <ul style={{ ...small, paddingLeft: 18 }}>
                  {Object.entries(RULES).map(([k, [l, , , t]]) => <li key={k}><b>{l} {res.weight[k]}%</b> — {t}</li>)}
                  <li>지역 점수는 그 지역 상위 단지 3곳의 평균이에요. 모르는 항목은 빼고 계산해요.</li>
                </ul>
              </details>
            </>
          )}
          <VillaPicks q={res.q} now={res.now} />
          <p style={{ ...small, marginTop: 12 }}>
            점수는 아파트에만 매겨요. 아파트 집값은 같은 면적의 마지막 거래 3건 중간값이고, 거래가 1건뿐인 집과 예산의 절반이 안 되는 집은 뺐어요. 전세를 끼고 사는 경우와 정책대출은 계산에 없어요. 세대수·역·학교는 조건으로 거르기만 하고 점수에는 넣지 않아요. 학군·층·향은 보지 않아요.
            대출 한도({LOAN_AS_OF} 기준)와 세금({TAX_AS_OF} 기준)은 어림값이니 계약 전에 은행과 구청에 확인하세요. 자료: 부동산원 주간({res.week || '-'})·월간({res.ym || '-'}), 국토부 실거래.
          </p>
        </div>
      )}
    </div>
  );
}
