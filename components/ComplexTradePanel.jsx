'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer, ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { BLUE, fmtArea } from '../lib/ui-helpers';
import {
  dealTs, dealDateNum, floorOf, priceOfDeal, rowsOfMode, pyeongOptions, topPyeong, aptDongOptions, floorOptions,
  inPyeong, inUnit, monthlyAverage, complexRowsFromApi, fmtEok, dealPriceText, ymRange, monthTicks,
} from '../lib/complex-trades';
import { supplyPyeong } from '../lib/pyeong';
import { FIRST_YM, planBack, ymAdd, ymCount } from '../lib/period';
import RangeBar from './RangeBar';

// v241: 지도 탭 단지 상세의 실거래가 — 아실처럼 매매/전월세 · 평형 · 동 · 층을 고르면
// 그래프(거래 하나하나 점 + 월 평균 선)와 아래 실거래 내역(5개씩 더 보기)이 같이 바뀐다.
// 지도에서 보고 있는 거래 유형(매매 또는 전월세)은 page.jsx가 이미 받은 aptHistory를 쓰고,
// 다른 유형은 그 탭을 누를 때 여기서 받는다(최근 3년).
// v386: 3년보다 앞은 막대로 고른 만큼만 여기서 3년씩 나눠 받는다(older). 2006년(전월세 2011년)까지.
// v242: 푸른 톤으로 다시 꾸밈(BLUE 토큰, lib/ui-helpers.js).
const FIRST = 5;
const MORE = 10;

const pill = (on) => ({
  flexShrink: 0, border: 'none', borderRadius: 999, padding: '6px 12px', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap',
  background: on ? BLUE.primary : BLUE.softer, color: on ? '#fff' : BLUE.sub, fontWeight: on ? 700 : 600,
  boxShadow: on ? '0 2px 8px rgba(37,99,235,0.28)' : `inset 0 0 0 1px ${BLUE.line}`,
});
const ARROW = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%2355657F' stroke-width='1.5'/%3E%3C/svg%3E\")";
const selectStyle = (on) => ({
  flex: 1, minWidth: 0, appearance: 'none', WebkitAppearance: 'none', padding: '9px 28px 9px 12px', borderRadius: 10,
  border: `1px solid ${on ? BLUE.primary : BLUE.line}`, background: `${on ? BLUE.soft : '#fff'} ${ARROW} no-repeat right 11px center`,
  fontSize: 12.5, fontWeight: 600, color: on ? BLUE.dark : BLUE.ink, cursor: 'pointer',
});
const tag = { display: 'inline-block', background: BLUE.tag, color: BLUE.sub, borderRadius: 6, padding: '1px 6px', fontSize: 10.5, fontWeight: 600, marginRight: 4 };
const label = { fontSize: 10.5, color: BLUE.muted, fontWeight: 600, letterSpacing: '0.02em' };
const ymd = (t) => `${t.year}.${String(t.month).padStart(2, '0')}.${String(t.day).padStart(2, '0')}`;
const fmtTick = (ts) => {
  const d = new Date(ts);
  return `${String(d.getUTCFullYear()).slice(2)}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const noDot = () => <g />;
// v292: 평형별 한눈에 표
const sumGrid = { display: 'grid', gridTemplateColumns: '58px 1fr 1fr 34px', gap: 8, alignItems: 'center' };
const ymdShort = (t) => `${String(t.year).slice(2)}.${String(t.month).padStart(2, '0')}.${String(t.day).padStart(2, '0')}`;
const shortPrice = (t, mode) => (mode === 'wolse'
  ? `${fmtEok(t.deposit, 2)}/${Math.round(t.monthlyRent || 0).toLocaleString()}`
  : fmtEok(priceOfDeal(t, mode), 2));
// v298: 최근 일일 신고의 새 거래를 내역에서 찾는 열쇠(날짜·면적·층·가격)
const newSig = (y, m, d, ar, f, p) => `${Number(y)}.${Number(m)}.${Number(d)}|${Math.round(Number(ar) * 100)}|${f == null || f === '' ? '' : Number(f)}|${Math.round(Number(p))}`;
const newBadge = (high) => ({ display: 'inline-block', marginLeft: 6, fontSize: 9.5, fontWeight: 800, color: '#fff', background: high ? '#EF4444' : BLUE.primary, borderRadius: 4, padding: '1px 4px', verticalAlign: 1 });
const unitText = (t) => `${t.aptDong ? `${t.aptDong}동 ` : ''}${floorOf(t) != null ? `${floorOf(t)}층` : ''}`.trim();

function TipBox({ active, payload }) {
  const p = active && payload && payload[0] && payload[0].payload;
  if (!p || !p.tip) return null;
  return (
    <div style={{ background: BLUE.ink, color: '#fff', borderRadius: 10, padding: '7px 10px', fontSize: 11.5, boxShadow: '0 6px 18px rgba(15,27,51,0.25)' }}>
      <b style={{ fontSize: 13 }}>{p.price}</b>
      <div style={{ opacity: 0.75, marginTop: 2 }}>{p.tip}</div>
    </div>
  );
}

export default function ComplexTradePanel({
  selectedApt, aptHistory, aptHistoryLoading, aptHistoryFullRange,
  isRent, tradeEndpoint, rentEndpoint, dailyNews = null,
}) {
  const currentType = isRent ? 'rent' : 'trade';
  const aptKey = `${selectedApt.regionCode}|${selectedApt.dong}|${selectedApt.apt}`;
  const [deal, setDeal] = useState(currentType);
  const [rentKind, setRentKind] = useState('jeonse');
  const [pyeongSel, setPyeongSel] = useState(null); // null = 거래 가장 많은 평형
  const [aptDongSel, setAptDongSel] = useState('all');
  const [floorSel, setFloorSel] = useState('all');
  const [limit, setLimit] = useState(FIRST);
  const [other, setOther] = useState({ key: '', rows: [], loading: false, error: false });
  // v386: 기간(연.월). 단지를 바꿔도 고른 기간은 그대로 둔다.
  const now = ymRange(0).end;
  const [range, setRange] = useState(() => ({ start: ymAdd(now, -35), end: now }));
  const [older, setOlder] = useState({}); // `${단지}|${유형}` → { from, rows, miss }
  const [olderRun, setOlderRun] = useState(null); // { k, done, total } | { k, error }
  const [olderTry, setOlderTry] = useState(0);

  // 단지가 바뀌면 처음 상태로
  useEffect(() => {
    setDeal(currentType); setRentKind('jeonse'); setPyeongSel(null); setAptDongSel('all'); setFloorSel('all'); setLimit(FIRST);
    setOther({ key: '', rows: [], loading: false, error: false });
    setOlder({}); setOlderRun(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aptKey]);

  const fetchOther = (monthsBack) => {
    const ep = deal === 'rent' ? rentEndpoint : tradeEndpoint;
    if (!ep) return;
    const { start, end } = ymRange(monthsBack);
    // 받는 사이 단지·탭이 바뀌면 결과를 버린다(key가 다르면 그대로 둔다)
    const k = `${aptKey}|${deal}`;
    const { regionCode, apt, dong } = selectedApt;
    setOther((o) => ({ ...(o.key === k ? o : { rows: [] }), key: k, loading: true, error: false }));
    // v245: 단지 하나만 받는다(서버가 apt·dong으로 걸러 줌) — 송파 전월세 3년치 14.5MB → 수십 KB
    fetch(`${ep}?codes=${regionCode}&start=${start}&end=${end}&apt=${encodeURIComponent(apt)}&dong=${encodeURIComponent(dong)}`)
      .then((r) => r.json())
      .then((json) => {
        const got = complexRowsFromApi(json, regionCode, apt, dong);
        setOther((o) => (o.key === k ? { key: k, rows: got, loading: false, error: false } : o));
      })
      .catch(() => setOther((o) => (o.key === k ? { ...o, loading: false, error: true } : o)));
  };

  // 지도에서 보고 있지 않은 유형 탭을 누르면 그때 받는다(최근 3년)
  const otherKey = `${aptKey}|${deal}`;
  useEffect(() => {
    if (deal === currentType || other.key === otherKey) return;
    fetchOther(35);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deal, currentType, otherKey]);

  const isOwn = deal === currentType;
  const baseRows = isOwn ? aptHistory : (other.key === otherKey ? other.rows : []);
  const loading = isOwn ? aptHistoryLoading : other.loading || other.key !== otherKey;
  const mode = deal === 'trade' ? 'trade' : rentKind;

  const first = deal === 'rent' ? '201101' : FIRST_YM;
  const from = range.start < first ? first : range.start;
  const to = range.end < first ? first : range.end;
  // 처음 받은 것(최근 3년) 앞의 기록은 고른 시작 달까지만 나눠 받는다. 받은 것은 단지를 바꿀 때까지 둔다
  const baseFrom = ymAdd(now, isOwn && aptHistoryFullRange ? -239 : -35);
  const more = older[otherKey];
  const haveFrom = more ? more.from : baseFrom;
  const ready = !loading && !(!isOwn && other.error);
  useEffect(() => {
    const ep = deal === 'rent' ? rentEndpoint : tradeEndpoint;
    const parts = ready && ep ? planBack(haveFrom, from) : [];
    if (!parts.length) { setOlderRun(null); return undefined; }
    const ctl = new AbortController(); const k = otherKey;
    const { regionCode, apt, dong } = selectedApt;
    const get = async (r) => {
      const res = await fetch(`${ep}?codes=${regionCode}&start=${r.start}&end=${r.end}&apt=${encodeURIComponent(apt)}&dong=${encodeURIComponent(dong)}`, { signal: ctl.signal });
      const json = await res.json();
      if (!res.ok || !json?.data) throw new Error('http');
      return json;
    };
    (async () => {
      for (let i = 0; i < parts.length; i += 1) {
        setOlderRun({ k, done: i, total: parts.length });
        try {
          // 국토부 초당 한도로 빠진 달이 있으면 2초 쉬고 그 구간만 한 번 더(이미 받은 달은 서버 저장분이라 빠르다)
          // eslint-disable-next-line no-await-in-loop
          let json = await get(parts[i]);
          // eslint-disable-next-line no-await-in-loop
          if (json.failed?.length) { await new Promise((r) => { setTimeout(r, 2000); }); if (ctl.signal.aborted) return; const again = await get(parts[i]).catch(() => null); if (again && (again.failed || []).length < json.failed.length) json = again; }
          const got = complexRowsFromApi(json, regionCode, apt, dong); const miss = (json.failed || []).length;
          if (ctl.signal.aborted) return;
          setOlder((o) => ({ ...o, [k]: { from: parts[i].start, rows: [...(o[k]?.rows || []), ...got], miss: (o[k]?.miss || 0) + miss } }));
        } catch (e) {
          if (!ctl.signal.aborted) setOlderRun({ k, error: true });
          return;
        }
      }
      setOlderRun(null);
    })();
    return () => ctl.abort();
    // haveFrom은 받는 동안 바뀌므로 일부러 뺐다(넣으면 한 번 받을 때마다 다시 시작)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otherKey, from, ready, olderTry]);
  const run = olderRun?.k === otherKey ? olderRun : null;
  const rows = useMemo(() => (more ? [...baseRows, ...more.rows] : baseRows), [baseRows, more]);
  const n = ymCount(from, to);
  const quick = [[12, '1년'], [36, '3년'], [60, '5년'], [120, '10년'], [ymCount(first, now), '전체']];
  const quickOn = to === now ? quick.find(([m]) => m === n) : null;
  const dot = (ym) => `${ym.slice(0, 4)}.${ym.slice(4)}`;
  const periodLabel = quickOn ? (quickOn[1] === '전체' ? '전체 기간' : `최근 ${quickOn[1]}`) : `${dot(from)}~${dot(to)}`;
  const pickRange = (r) => { setRange(r); setLimit(FIRST); };
  const inRange = (t) => { const d = Math.floor(dealDateNum(t) / 100); return d >= Number(from) && d <= Number(to); };

  const v = useMemo(() => {
    const modeRows = rowsOfMode(rows, mode).filter((t) => priceOfDeal(t, mode) != null && inRange(t));
    const opts = pyeongOptions(modeRows);
    // v292: 평형별 한눈에 — 평형마다 최근 거래·최고가·건수(고른 기간 안, 이미 받은 거래로만)
    const byP = opts.length > 1 ? opts.map((o) => {
      let last = null;
      let top = null;
      modeRows.forEach((t) => {
        if (!inPyeong(t, o.value)) return;
        if (!last || dealDateNum(t) > dealDateNum(last)) last = t;
        if (!top || priceOfDeal(t, mode) > priceOfDeal(top, mode)) top = t;
      });
      return { ...o, last, top };
    }) : [];
    const pyeong = pyeongSel === 'all' || opts.some((o) => o.value === pyeongSel) ? pyeongSel : topPyeong(opts);
    const pRows = modeRows.filter((t) => inPyeong(t, pyeong));
    const dongOpts = aptDongOptions(pRows);
    const aptDong = dongOpts.includes(aptDongSel) ? aptDongSel : 'all';
    const floorOpts = floorOptions(pRows.filter((t) => inUnit(t, aptDong, 'all')));
    const floor = floorOpts.map(String).includes(String(floorSel)) ? String(floorSel) : 'all';
    const unitRows = pRows.filter((t) => inUnit(t, aptDong, floor));
    const unitOn = aptDong !== 'all' || floor !== 'all';
    const point = (t) => ({
      t: dealTs(t), v: priceOfDeal(t, mode), price: dealPriceText(t, deal),
      tip: `${ymd(t)} · ${unitText(t)} · ${fmtArea(t.area)}`,
    });
    const unitSet = new Set(unitRows);
    const tss = pRows.map(dealTs);
    const minTs = tss.length ? Math.min(...tss) : null;
    const maxTs = tss.length ? Math.max(...tss) : null;
    return {
      minTs, maxTs, ticks: monthTicks(minTs, maxTs, 5),
      opts, byP, pyeong, pRows, dongOpts, aptDong, floorOpts, floor, unitRows, unitOn,
      base: pRows.filter((t) => !unitOn || !unitSet.has(t)).map(point),
      hi: unitOn ? unitRows.map(point) : [],
      avg: monthlyAverage(pRows, mode),
      max: unitRows.reduce((m, t) => (m == null || priceOfDeal(t, mode) > priceOfDeal(m, mode) ? t : m), null),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, mode, deal, pyeongSel, aptDongSel, floorSel, from, to]);

  const switchDeal = (d) => { if (d === deal) return; setDeal(d); setPyeongSel(null); setAptDongSel('all'); setFloorSel('all'); setLimit(FIRST); };
  const resetUnit = () => { setAptDongSel('all'); setFloorSel('all'); setLimit(FIRST); };
  const latest = v.unitRows[0];
  const valueName = mode === 'trade' ? '매매가' : mode === 'jeonse' ? '전세 보증금' : '월세';
  const kindName = deal === 'trade' ? '매매' : rentKind === 'jeonse' ? '전세' : '월세';
  const pyeongLabel = v.pyeong === 'all' ? '전체 평형' : `${v.pyeong}평`;
  const waiting = loading && !rows.length;
  // v298: 최근 일일 신고(수도권 아파트 매매)에 새로 공개된 이 단지 거래 — 매매 탭에서만
  const newList = deal === 'trade' && dailyNews?.list?.length ? dailyNews.list : null;
  const newMap = useMemo(() => {
    if (!newList) return null;
    const m = new Map();
    newList.forEach((x) => m.set(newSig(x.y, x.m, x.d, x.ar, x.f, x.p), x));
    return m;
  }, [newList]);
  const newOf = (t) => (newMap ? newMap.get(newSig(t.year, t.month, t.day, t.area, floorOf(t), priceOfDeal(t, 'trade'))) : null);
  const mdOf = (d8) => (d8 ? `${Number(String(d8).slice(4, 6))}/${Number(String(d8).slice(6, 8))}` : '');
  const newDay = mdOf(dailyNews?.date);
  const week = Boolean(dailyNews?.week); // v301·v302: 최근 7일치(거래마다 공개일 rd)
  // v303: 새 신고마다 같은 평형의 직전 거래(계약일이 더 이른 것 중 가장 최근) — 이미 받은 매매 내역에서
  const newPrev = useMemo(() => {
    if (!newList || !rows?.length) return null;
    const tr = rows.filter((t) => priceOfDeal(t, 'trade') != null);
    return newList.map((x) => {
      const pv = String(supplyPyeong(x.ar));
      const dn = Number(x.y) * 10000 + Number(x.m) * 100 + Number(x.d);
      let prev = null;
      tr.forEach((t) => {
        if (!inPyeong(t, pv) || dealDateNum(t) >= dn) return;
        if (!prev || dealDateNum(t) > dealDateNum(prev)) prev = t;
      });
      return prev;
    });
  }, [newList, rows]);
  const diffText = (d) => `${d > 0 ? '▲' : d < 0 ? '▼' : ''}${d === 0 ? '같음' : fmtEok(Math.abs(d), 2)}`;

  return (
    <div data-trade-panel="1" style={{ color: BLUE.ink }}>
      {/* 매매 / 전월세 — 파란 세그먼트 */}
      <div style={{ display: 'flex', background: BLUE.soft, borderRadius: 12, padding: 4, marginBottom: 10 }}>
        {[['trade', '매매'], ...(rentEndpoint ? [['rent', '전월세']] : [])].map(([k, l]) => (
          <button
            key={k} type="button" data-trade-deal={k} onClick={() => switchDeal(k)}
            style={{
              flex: 1, border: 'none', borderRadius: 9, padding: '8px 0', fontSize: 13, cursor: 'pointer', transition: 'all .15s',
              background: deal === k ? BLUE.primary : 'transparent', color: deal === k ? '#fff' : BLUE.sub,
              fontWeight: deal === k ? 800 : 600, boxShadow: deal === k ? '0 3px 10px rgba(37,99,235,0.30)' : 'none',
            }}
          >
            {l}
          </button>
        ))}
      </div>
      {/* 전세/월세(전월세일 때) + 기간(v246) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
        {deal === 'rent' && [['jeonse', '전세'], ['wolse', '월세']].map(([k, l]) => (
          <button key={k} type="button" data-rent-kind={k} onClick={() => { setRentKind(k); setLimit(FIRST); }} style={pill(rentKind === k)}>{l}</button>
        ))}
        <div data-trade-period="1" style={{ marginLeft: 'auto', display: 'flex', background: BLUE.softer, borderRadius: 999, padding: 2, boxShadow: `inset 0 0 0 1px ${BLUE.line}` }}>
          {quick.map(([m, l]) => (
            <button
              key={l} type="button" data-period={l} onClick={() => pickRange({ start: ymAdd(now, -(m - 1)), end: now })}
              style={{
                border: 'none', borderRadius: 999, padding: '4px 10px', fontSize: 11.5, cursor: 'pointer', whiteSpace: 'nowrap',
                background: quickOn?.[1] === l ? BLUE.primary : 'transparent', color: quickOn?.[1] === l ? '#fff' : BLUE.sub, fontWeight: quickOn?.[1] === l ? 700 : 600,
              }}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      <div style={{ marginBottom: 10 }}>
        <RangeBar start={from} end={to} first={first} now={now} onChange={pickRange} />
        {run && !run.error && <p data-older-loading="1" style={{ fontSize: 12, fontWeight: 700, color: BLUE.primary, margin: '4px 2px 0' }}>예전 기록을 불러오는 중이에요… {Math.round((run.done / run.total) * 100)}% (처음 보는 지역은 1분쯤 걸릴 수 있어요)</p>}
        {(run?.error || (!run && more?.miss > 0)) && (
          <p data-older-missing="1" style={{ fontSize: 12, color: '#B23A2E', margin: '4px 2px 0' }}>{run?.error ? '예전 기록을 다 받지 못했어요.' : `국토부에서 ${more.miss}개월 치를 못 받아 빠져 있어요.`}{' '}
            <button type="button" onClick={() => { if (!run) setOlder((o) => ({ ...o, [otherKey]: undefined })); setOlderTry((x) => x + 1); }} style={pill(false)}>다시 받기</button>
          </p>
        )}
      </div>

      {/* 평형 — 한 줄로 옆으로 밀어 보기 */}
      {v.opts.length > 0 && (
        <div className="trade-pyeong-row" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4, marginBottom: 8, scrollbarWidth: 'none' }}>
          {v.opts.length > 1 && (
            <button type="button" data-pyeong="all" onClick={() => { setPyeongSel('all'); resetUnit(); }} style={pill(v.pyeong === 'all')}>전체</button>
          )}
          {v.opts.map((o) => (
            <button
              key={o.value} type="button" data-pyeong={o.value} title={`전용 ${o.sqm}㎡ · ${o.count}건`}
              onClick={() => { setPyeongSel(o.value); resetUnit(); }} style={pill(v.pyeong === o.value)}
            >
              {o.label}<span style={{ fontSize: 10.5, opacity: 0.75, fontWeight: 500 }}> {o.sqm}㎡</span>
            </button>
          ))}
        </div>
      )}

      {/* 동 · 층 */}
      {v.pRows.length > 0 && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {v.dongOpts.length > 0 && (
            <select data-unit-dong="1" value={v.aptDong} onChange={(e) => { setAptDongSel(e.target.value); setFloorSel('all'); setLimit(FIRST); }} style={selectStyle(v.aptDong !== 'all')}>
              <option value="all">전체 동</option>
              {v.dongOpts.map((d) => <option key={d} value={d}>{d}동</option>)}
            </select>
          )}
          <select data-unit-floor="1" value={v.floor} onChange={(e) => { setFloorSel(e.target.value); setLimit(FIRST); }} style={selectStyle(v.floor !== 'all')}>
            <option value="all">전체 층</option>
            {v.floorOpts.map((f) => <option key={f} value={String(f)}>{f}층</option>)}
          </select>
          {v.unitOn && (
            <button type="button" onClick={resetUnit} title="동·층 선택 지우기" style={{ flexShrink: 0, border: 'none', background: BLUE.soft, color: BLUE.dark, borderRadius: 10, width: 36, height: 36, fontSize: 15, cursor: 'pointer' }}>↺</button>
          )}
        </div>
      )}
      {v.pRows.length > 0 && (
        <div style={{ fontSize: 10.5, color: BLUE.muted, margin: '6px 2px 12px' }}>
          ⓘ {v.dongOpts.length > 0 ? '호수는 국토부가 공개하지 않아 동·층까지 골라 볼 수 있어요.' : `${deal === 'rent' ? '전월세 자료에는 동 정보가 없어' : '이 단지 거래에는 동 정보가 없어'} 층만 고를 수 있어요.`}
        </div>
      )}

      {/* 그래프 카드 */}
      <div style={{ border: `1px solid ${BLUE.line}`, borderRadius: 14, padding: '12px 12px 8px', background: '#fff', boxShadow: '0 2px 10px rgba(30,58,138,0.05)' }}>
        {latest && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 10, marginBottom: 8 }}>
            <div style={{ minWidth: 0 }}>
              <div style={label}>{to === now ? '최근' : '이 기간 마지막'} {kindName} · {pyeongLabel}{v.unitOn ? ` · ${[v.aptDong !== 'all' ? `${v.aptDong}동` : '', v.floor !== 'all' ? `${v.floor}층` : ''].filter(Boolean).join(' ')}` : ''}</div>
              <div data-trade-latest="1" style={{ fontSize: 22, fontWeight: 800, color: BLUE.ink, letterSpacing: '-0.02em', lineHeight: 1.2 }}>{dealPriceText(latest, deal)}</div>
              <div style={{ fontSize: 11, color: BLUE.sub }}>{ymd(latest)} · {unitText(latest)}</div>
            </div>
            {v.max && v.unitRows.length > 1 && (
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={label}>최고가</div>
                <div style={{ fontSize: 14, fontWeight: 800, color: BLUE.dark }}>{dealPriceText(v.max, deal)}</div>
                <div style={{ fontSize: 10.5, color: BLUE.muted }}>{ymd(v.max)}</div>
              </div>
            )}
          </div>
        )}
        {waiting ? (
          <p style={{ fontSize: 12, color: BLUE.muted, padding: '36px 0', textAlign: 'center', margin: 0 }}>실거래가를 불러오는 중이에요…</p>
        ) : !isOwn && other.error ? (
          <p style={{ fontSize: 12, color: '#B23A2E', padding: '24px 0', textAlign: 'center', margin: 0 }}>실거래가를 불러오지 못했어요. 탭을 다시 눌러 주세요.</p>
        ) : v.pRows.length === 0 ? (
          <p style={{ fontSize: 12, color: BLUE.muted, padding: '28px 0', textAlign: 'center', margin: 0 }}>
            {`${periodLabel} 동안 `}이 조건의 {kindName} 거래가 없어요.
          </p>
        ) : (
          <div data-trade-chart="1" style={{ width: '100%', height: 190 }}>
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 6, right: 6, left: -6, bottom: 0 }}>
                <CartesianGrid stroke={BLUE.line} strokeDasharray="3 4" vertical={false} />
                <XAxis dataKey="t" type="number" scale="time" domain={[v.minTs, v.maxTs]} ticks={v.ticks} tickFormatter={fmtTick} stroke={BLUE.muted} fontSize={10} tickLine={false} axisLine={false} />
                <YAxis dataKey="v" type="number" domain={['auto', 'auto']} tickFormatter={(x) => fmtEok(x)} stroke={BLUE.muted} fontSize={10} tickLine={false} axisLine={false} width={44} />
                <Tooltip content={<TipBox />} cursor={{ stroke: BLUE.line, strokeDasharray: '3 3' }} />
                <Scatter
                  data={v.base} isAnimationActive={false}
                  shape={(p) => <circle cx={p.cx} cy={p.cy} r={3.2} fill={v.unitOn ? '#CBD5E1' : BLUE.dot} fillOpacity={v.unitOn ? 0.7 : 0.55} />}
                />
                <Scatter data={v.avg} line={{ stroke: BLUE.deep, strokeWidth: 2 }} shape={noDot} isAnimationActive={false} legendType="none" />
                {v.unitOn && (
                  <Scatter data={v.hi} isAnimationActive={false} shape={(p) => <circle cx={p.cx} cy={p.cy} r={5} fill={BLUE.primary} stroke="#fff" strokeWidth={1.5} />} />
                )}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        )}
        {v.pRows.length > 0 && (
          <div style={{ fontSize: 10.5, color: BLUE.sub, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', padding: '4px 2px 2px' }}>
            <span><span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 7, background: v.unitOn ? '#CBD5E1' : BLUE.dot, marginRight: 4 }} />거래</span>
            {v.unitOn && <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 8, background: BLUE.primary, marginRight: 4 }} />고른 동·층</span>}
            <span><span style={{ display: 'inline-block', width: 12, height: 2, background: BLUE.deep, marginRight: 4, verticalAlign: 'middle' }} />월 평균 {valueName}</span>
          </div>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', fontSize: 10.5, color: BLUE.muted, margin: '6px 2px 16px' }}>
        <span>{periodLabel} · 국토교통부 실거래가</span>
      </div>

      {/* v298: 최근 일일 신고에 새로 공개된 거래 — 누르면 그 평형으로 */}
      {newList && (
        <div data-trade-news="1" style={{ marginBottom: 16, border: `1px solid ${BLUE.line}`, borderRadius: 14, padding: '10px 12px', background: BLUE.softer }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: BLUE.ink, marginBottom: 6 }}>
            🆕 {week ? '최근 7일' : newDay} 새로 공개된 신고 {newList.length}건
            {newList.some((x) => x.high) && <span style={newBadge(true)}>신고가</span>}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {newList.slice(0, 8).map((x, i) => {
              const pr = newPrev?.[i];
              const pp = pr ? priceOfDeal(pr, 'trade') : null;
              const df = pp != null ? Math.round(Number(x.p) - pp) : null;
              return (
                <button
                  key={i} type="button" data-trade-news-item="1"
                  onClick={() => { setPyeongSel(String(supplyPyeong(x.ar))); resetUnit(); }}
                  title={`계약 ${x.y}.${String(x.m).padStart(2, '0')}.${String(x.d).padStart(2, '0')} · 전용 ${x.ar}㎡${x.f != null && x.f !== '' ? ` · ${x.f}층` : ''}${x.high && x.pm ? ` · 이전 최고 ${fmtEok(x.pm, 2)}` : ''}${pr ? ` · 같은 평형 직전 거래 ${fmtEok(pp, 2)}(${ymd(pr)}${floorOf(pr) != null ? ` ${floorOf(pr)}층` : ''})` : ''}`}
                  style={{ border: 'none', borderRadius: 999, padding: '5px 10px', fontSize: 11.5, cursor: 'pointer', background: '#fff', color: BLUE.ink, boxShadow: `inset 0 0 0 1px ${x.high ? '#FCA5A5' : BLUE.line}` }}
                >
                  <b>{fmtEok(x.p, 2)}</b> · {supplyPyeong(x.ar)}평{x.f != null && x.f !== '' ? ` ${x.f}층` : ''} · {x.m}/{x.d}
                  {week && x.rd && <span style={{ color: BLUE.muted, fontSize: 10.5 }}> ({mdOf(x.rd)} 공개)</span>}
                  {df != null && (
                    <span data-trade-news-diff={df} style={{ marginLeft: 4, fontSize: 10.5, fontWeight: 700, whiteSpace: 'nowrap', color: df > 0 ? '#EF4444' : df < 0 ? '#3B6FE0' : BLUE.muted }}>
                      직전 대비 {diffText(df)}
                    </span>
                  )}
                  {x.high && <span style={{ marginLeft: 4, color: '#EF4444', fontWeight: 800 }}>🔺</span>}
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: 10.5, color: BLUE.muted, marginTop: 6 }}>일일 신고 기준{week ? '(최근 7번)' : ''} · 아래 내역에 NEW로 표시돼요(국토부 자료가 늦게 반영되면 안 보일 수 있어요)</div>
        </div>
      )}

      {/* v292: 평형별 한눈에 — 줄을 누르면 위 그래프·아래 내역이 그 평형으로 */}
      {!waiting && v.byP.length > 1 && (
        <div data-pyeong-summary="1" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, fontWeight: 800 }}>평형별 {kindName} 한눈에</span>
            <span style={{ fontSize: 10.5, color: BLUE.muted }}>{periodLabel} · 누르면 그 평형으로</span>
          </div>
          <div style={{ border: `1px solid ${BLUE.line}`, borderRadius: 14, overflow: 'hidden', background: '#fff' }}>
            <div style={{ ...sumGrid, padding: '7px 12px', background: BLUE.softer, ...label }}>
              <span>평형</span><span>최근 거래</span><span>최고가</span><span style={{ textAlign: 'right' }}>건수</span>
            </div>
            {v.byP.map((o) => {
              const on = v.pyeong === o.value;
              return (
                <button
                  key={o.value} type="button" data-pyeong-sum={o.value} onClick={() => { setPyeongSel(o.value); resetUnit(); }}
                  style={{ ...sumGrid, width: '100%', border: 'none', borderTop: `1px solid ${BLUE.tag}`, padding: '8px 12px', textAlign: 'left', cursor: 'pointer', background: on ? BLUE.soft : '#fff', color: BLUE.ink, fontSize: 12 }}
                >
                  <span style={{ fontWeight: 800, color: on ? BLUE.dark : BLUE.ink }}>{o.label}<span style={{ display: 'block', fontSize: 10, fontWeight: 500, color: BLUE.muted }}>{o.sqm}㎡</span></span>
                  <span>{o.last ? <><b>{shortPrice(o.last, mode)}</b><span style={{ display: 'block', fontSize: 10, color: BLUE.muted }}>{ymdShort(o.last)}</span></> : '-'}</span>
                  <span>{o.top ? <><b style={{ color: BLUE.dark }}>{shortPrice(o.top, mode)}</b><span style={{ display: 'block', fontSize: 10, color: BLUE.muted }}>{ymdShort(o.top)}</span></> : '-'}</span>
                  <span style={{ textAlign: 'right', color: BLUE.sub, fontWeight: 600 }}>{o.count.toLocaleString()}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 실거래 내역 (불러오는 중엔 "0건"이 보이지 않게 숨긴다) */}
      {!waiting && (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 4 }}>
            <span style={{ fontSize: 14, fontWeight: 800 }}>실거래 내역</span>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: BLUE.primary }}>{v.unitRows.length.toLocaleString()}건</span>
          </div>
          <div data-trade-list="1" style={{ border: `1px solid ${BLUE.line}`, borderRadius: 14, overflow: 'hidden', background: '#fff' }}>
            {v.unitRows.slice(0, limit).map((t, i) => {
              const nw = newOf(t);
              return (
              <div key={i} data-trade-row="1" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderTop: i ? `1px solid ${BLUE.tag}` : 'none', background: nw ? BLUE.softer : undefined }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: BLUE.ink }}>
                    {ymd(t)}
                    {nw && <span data-trade-row-new="1" title={`${nw.rd ? mdOf(nw.rd) : newDay} 일일 신고에서 새로 공개된 거래`} style={newBadge(false)}>NEW</span>}
                    {nw?.high && <span data-trade-row-high="1" title={nw.pm ? `이전 최고 ${fmtEok(nw.pm, 2)}` : '신고가'} style={newBadge(true)}>신고가</span>}
                  </div>
                  <div style={{ marginTop: 3 }}>
                    <span style={tag}>{supplyPyeong(t.area)}평 · {Math.round(t.area)}㎡</span>
                    {unitText(t) && <span style={tag}>{unitText(t)}</span>}
                  </div>
                </div>
                <b style={{ fontSize: 14.5, whiteSpace: 'nowrap', color: BLUE.ink, letterSpacing: '-0.01em' }}>{dealPriceText(t, deal)}</b>
              </div>
              );
            })}
            {!loading && v.unitRows.length === 0 && (
              <div style={{ fontSize: 12, color: BLUE.muted, padding: '14px 12px' }}>{v.pRows.length ? '고른 동·층의 거래가 없어요.' : '표시할 거래가 없어요.'}</div>
            )}
          </div>
          {v.unitRows.length > limit && (
            <button
              type="button" data-trade-more="1" onClick={() => setLimit((n) => n + MORE)}
              style={{ marginTop: 8, width: '100%', border: 'none', background: BLUE.soft, borderRadius: 12, padding: '10px 0', fontSize: 12.5, fontWeight: 700, color: BLUE.dark, cursor: 'pointer' }}
            >
              더 보기 <span style={{ fontWeight: 500, opacity: 0.8 }}>({(v.unitRows.length - limit).toLocaleString()}건 남음)</span>
            </button>
          )}
        </>
      )}
    </div>
  );
}
