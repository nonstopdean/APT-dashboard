// v316: "지역 리포트" — 한 지역(시·군·구)의 지금 분위기를 한 장으로. 화면 요소 없는 순수 함수.
// 재료: 한국부동산원 주간 지수(/api/weekly-report의 all), 월간 평균매매가(/api/region-prices),
// 국토부 실거래(최근 12개월), 일일 신고(수도권), 규제·재개발 목록(lib/regulation-status, lib/redev-zones).
// 테스트(tests/region-brief.test.mjs)가 그대로 import하므로 region-rename만 import한다.
import { oldRoneName, roneParts, meanOf } from './region-rename.js';

const pad2 = (n) => String(n).padStart(2, '0');
export const ymOfTrade = (t) => Number(`${t.year}${pad2(t.month)}`);
const dateOf = (t) => Number(`${t.year}${pad2(t.month)}${pad2(t.day)}`);

export function median(arr) {
  const a = (arr || []).filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const h = Math.floor(a.length / 2);
  return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
}
const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? ((a - b) / b) * 100 : null);

// yyyymm 정수에서 n달 이동
export function ymAdd(ym, n) {
  const y = Math.floor(ym / 100);
  const m = (ym % 100) - 1 + n;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return yy * 100 + mm + 1;
}

// ── 부동산원 주간 지수에서 이 지역 행 찾기 ──
// all: [{ full: '경기>경부1권>성남시>수정구', name, depth, wow, streak, ... }]
// sidoShort: '경기', name: '성남시 수정구'(우리 지역 이름). 반환 { self, parent, sido }.
export function matchWeekly(all, sidoShort, name) {
  const list = all || [];
  const segs = (f) => String(f).split('>');
  const inSido = list.map((r) => (/^전남광주>/.test(r.full) ? { ...r, full: oldRoneName(r.full) } : r)).filter((r) => segs(r.full)[0] === sidoShort);
  const sido = inSido.find((r) => segs(r.full).length === 1) || null;
  const toks = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!toks.length) return { self: sido, parent: null, sido };
  const parts = roneParts(sidoShort, String(name).trim());
  if (parts) { // v363: 인천 옛 중구·동구·서구는 새 구 값으로(둘이면 평균)
    const rows = parts.map((p) => inSido.find((r) => segs(r.full).pop() === p));
    if (rows.some((r) => !r)) return { self: null, parent: null, sido };
    if (rows.length === 1) return { self: { ...rows[0], parts }, parent: null, sido };
    const avg = Object.fromEntries(['wow', 'chg4', 'chg13', 'chg52'].map((k) => [k, meanOf(rows.map((r) => r[k]))]));
    const [a, b] = rows.map((r) => r.streak || 0);
    return { self: { ...rows[0], ...avg, name: parts.join('·'), parts, streak: a * b > 0 ? Math.sign(a) * Math.min(Math.abs(a), Math.abs(b)) : 0, streakCapped: rows.every((r) => r.streakCapped) }, parent: null, sido };
  }
  const last = toks[toks.length - 1];
  const city = toks.length > 1 ? toks[0] : null;
  const leafMatch = inSido.filter((r) => {
    const s = segs(r.full);
    return s.length > 1 && s[s.length - 1] === last && (!city || s.includes(city));
  });
  const self = leafMatch.sort((a, b) => segs(b.full).length - segs(a.full).length)[0] || null;
  let parent = null;
  if (city) parent = inSido.find((r) => { const s = segs(r.full); return s.length > 1 && s[s.length - 1] === city; }) || null;
  return { self, parent, sido };
}

// ── 실거래 요약 ──
// tx: 정리된 매매 거래 [{ apt, dong, amount(만원), area(㎡), pricePerPyeong(만원/공급평), year, month, day, buildYear }]
// completeYm: 신고가 끝난 마지막 달(yyyymm 정수). 그 뒤 달은 "아직 덜 신고됨"으로 표시만 한다.
export function monthlyStats(tx, { fromYm, toYm }) {
  const by = new Map();
  for (let ym = fromYm; ym <= toYm; ym = ymAdd(ym, 1)) by.set(ym, []);
  (tx || []).forEach((t) => { const ym = ymOfTrade(t); if (by.has(ym)) by.get(ym).push(t); });
  return [...by.entries()].map(([ym, list]) => ({
    ym, n: list.length, ppMed: median(list.map((t) => t.pricePerPyeong)),
  }));
}

// 최근 k개월(신고 끝난 달까지) vs 그 앞 k개월: 거래 수·평당가 중간값·변화율
export function windowCompare(tx, completeYm, k = 3) {
  const recentFrom = ymAdd(completeYm, -(k - 1));
  const prevFrom = ymAdd(completeYm, -(2 * k - 1));
  const prevTo = ymAdd(completeYm, -k);
  const recent = []; const prev = [];
  (tx || []).forEach((t) => {
    const ym = ymOfTrade(t);
    if (ym >= recentFrom && ym <= completeYm) recent.push(t);
    else if (ym >= prevFrom && ym <= prevTo) prev.push(t);
  });
  const rPP = median(recent.map((t) => t.pricePerPyeong));
  const pPP = median(prev.map((t) => t.pricePerPyeong));
  return {
    k, recentFrom, recentTo: completeYm, prevFrom, prevTo,
    nRecent: recent.length, nPrev: prev.length,
    countChg: prev.length >= 5 ? pct(recent.length, prev.length) : null,
    ppRecent: rPP, ppPrev: pPP,
    ppChg: recent.length >= 5 && prev.length >= 5 ? pct(rPP, pPP) : null,
  };
}

const keyOf = (t) => `${t.dong}|${t.apt}`;
const areaKey = (t) => `${keyOf(t)}|${Math.round(Number(t.area))}`;

// 신고가: 같은 단지·같은 전용㎡(반올림)에서 앞선 날까지의 최고가를 넘은 거래(첫 거래·같은 날 거래끼리는 비교 안 함).
// 받은 기간(최근 12개월) 안에서만 본 최고가라 "역대" 신고가가 아니다 — 화면에 밝힌다.
export function newHighs(tx, { sinceYm }) {
  const sorted = [...(tx || [])].filter((t) => Number.isFinite(t.amount)).sort((a, b) => dateOf(a) - dateOf(b));
  const maxBefore = new Map(); // areaKey → { amount, date }
  const out = [];
  let i = 0;
  while (i < sorted.length) {
    const d = dateOf(sorted[i]);
    let j = i;
    while (j < sorted.length && dateOf(sorted[j]) === d) j += 1;
    const day = sorted.slice(i, j);
    day.forEach((t) => {
      const prev = maxBefore.get(areaKey(t));
      if (prev && t.amount > prev.amount && ymOfTrade(t) >= sinceYm) {
        out.push({ apt: t.apt, dong: t.dong, area: t.area, amount: t.amount, date: d, prevAmount: prev.amount, prevDate: prev.date, pct: pct(t.amount, prev.amount) });
      }
    });
    day.forEach((t) => {
      const k = areaKey(t); const prev = maxBefore.get(k);
      if (!prev || t.amount > prev.amount) maxBefore.set(k, { amount: t.amount, date: d });
    });
    i = j;
  }
  return out;
}

// 많이 거래된 단지(최근 sinceYm부터): 건수, 마지막 거래, 84형(전용 80~88㎡) 중간값, 평당가 중간값
export function topComplexes(tx, { sinceYm, limit = 10 }) {
  const by = new Map();
  (tx || []).forEach((t) => {
    if (ymOfTrade(t) < sinceYm || !t.apt) return;
    const k = keyOf(t);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(t);
  });
  return [...by.values()].map((list) => {
    const last = [...list].sort((a, b) => dateOf(b) - dateOf(a))[0];
    const a84 = list.filter((t) => t.area >= 80 && t.area <= 88);
    return {
      apt: last.apt, dong: last.dong, buildYear: last.buildYear ? Number(last.buildYear) : null, n: list.length,
      last: { amount: last.amount, area: last.area, date: dateOf(last) },
      med84: a84.length ? median(a84.map((t) => t.amount)) : null, n84: a84.length,
      ppMed: median(list.map((t) => t.pricePerPyeong)),
    };
  }).sort((a, b) => b.n - a.n || (b.ppMed || 0) - (a.ppMed || 0) || a.apt.localeCompare(b.apt)).slice(0, limit);
}

export function summarizeTrades(tx, { completeYm, toYm, months = 12 }) {
  const fromYm = ymAdd(toYm, -(months - 1));
  const sinceYm = ymAdd(completeYm, -5); // 최근 6개월(신고 끝난 달 기준)
  const highs = newHighs(tx, { sinceYm: ymAdd(completeYm, -2) });
  return {
    fromYm, toYm, completeYm,
    total: (tx || []).length,
    monthly: monthlyStats(tx, { fromYm, toYm }),
    window: windowCompare(tx, completeYm, 3),
    // v318: inWindow = 비교 기간(신고 끝난 최근 3개월) 안의 신고가 수 → 신고가 비율 = inWindow ÷ window.nRecent
    highs: {
      count: highs.length, since: ymAdd(completeYm, -2),
      inWindow: highs.filter((h) => { const ym = Math.floor(h.date / 100); return ym >= ymAdd(completeYm, -2) && ym <= completeYm; }).length,
      top: [...highs].sort((a, b) => b.pct - a.pct).slice(0, 5),
    },
    top: topComplexes(tx, { sinceYm, limit: 10 }),
    topSince: sinceYm,
    // v318: 지역 전체 84형(전용 80~88㎡) 매매가 중간값, 최근 6개월(신고 끝난 달 기준 6개월 전부터)
    p84: (() => {
      const a = (tx || []).filter((t) => ymOfTrade(t) >= sinceYm && t.area >= 80 && t.area <= 88 && Number.isFinite(t.amount)).map((t) => t.amount);
      return { med: median(a), n: a.length, since: sinceYm };
    })(),
  };
}

// ── 문장 ──
const fmtPct = (v, d = 2) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`);
export const fmtEok = (man) => (Number.isFinite(man) ? `${(man / 10000).toFixed(2)}억` : '-');
export const fmtMan = (man) => (Number.isFinite(man) ? `${Math.round(man).toLocaleString('ko-KR')}만` : '-');
export const fmtYm = (ym) => `${String(ym).slice(0, 4)}.${String(ym).slice(4, 6)}`;
const streakWord = (s) => {
  if (s?.parts?.length > 1 && !s.streak) return '두 구 평균';
  if (!s || !s.streak) return '보합';
  const n = Math.abs(s.streak); const more = s.streakCapped ? ' 이상' : '';
  if (s.streak > 0) return n === 1 ? '이번 주 상승 전환' : `${n}주${more} 연속 상승`;
  return n === 1 ? '이번 주 하락 전환' : `${n}주${more} 연속 하락`;
};

// 반환: 문장 배열. 각 문장은 숫자를 그대로 옮긴 것(해석 없음). 해석 문장은 '해석:'으로 시작.
export function briefLines({ label, weekly, weekDesc, monthly, trades, daily, regulation, zones, unsoldText }) {
  const L = [];
  if (weekly?.self) {
    const s = weekly.self;
    L.push(`[부동산원 주간] ${label}${s.parts ? `(${s.parts.join('·')}${s.parts.length > 1 ? ' 평균' : ''})` : ''} 아파트값 전주 대비 ${fmtPct(s.wow)}(${streakWord(s)}), 4주 ${fmtPct(s.chg4)} · 13주 ${fmtPct(s.chg13)} · 1년 ${fmtPct(s.chg52)}${weekDesc ? ` (${weekDesc} 기준)` : ''}.`);
  } else {
    L.push(`[부동산원 주간] ${label}은(는) 부동산원 주간 조사 지역이 아니에요.`);
  }
  if (weekly?.sido && weekly.sido !== weekly.self) L.push(`같은 주 ${weekly.sido.name} 전체는 ${fmtPct(weekly.sido.wow)}(${streakWord(weekly.sido)}).`);
  if (monthly?.v) {
    const mom = monthly.prev ? pct(monthly.v, monthly.prev) : null;
    L.push(`[부동산원 월간] 평균 매매가 ${fmtEok(monthly.v)}(${fmtYm(monthly.ym)}), 전월 대비 ${fmtPct(mom)}.`);
  }
  if (trades) {
    const w = trades.window;
    const cc = w.countChg == null ? '' : `, 직전 3개월 대비 ${fmtPct(w.countChg, 1)}`;
    const pc = w.ppChg == null ? '' : ` 평당가 중간값 ${fmtMan(w.ppRecent)}(직전 3개월 대비 ${fmtPct(w.ppChg, 1)})`;
    L.push(`[국토부 실거래] ${fmtYm(w.recentFrom)}~${fmtYm(w.recentTo)} 매매 ${w.nRecent.toLocaleString('ko-KR')}건${cc}.${pc ? `${pc}.` : ''}`);
    if (trades.highs.count) {
      const t = trades.highs.top[0];
      L.push(`최근 3개월 신고가(최근 1년 안 최고가 경신) ${trades.highs.count}건 — 가장 크게 넘은 거래 ${t.apt} ${Math.round(t.area)}㎡ ${fmtEok(t.amount)}(${fmtPct(t.pct, 1)}).`);
    }
  }
  if (daily && daily.n) L.push(`[일일 신고] ${daily.date.slice(4, 6)}/${daily.date.slice(6, 8)} 아침 새로 공개된 매매 ${daily.n}건(신고가 ${daily.h}건).`);
  if (unsoldText) L.push(unsoldText);
  if (regulation) {
    const tags = [];
    if (regulation.adjusted) tags.push('조정대상지역');
    if (regulation.speculative) tags.push('투기과열지구');
    if (regulation.landPermit) tags.push(`토지거래허가(~${regulation.landPermit.until})`);
    L.push(`[규제] ${tags.length ? tags.join(' · ') : '조정·투기과열·토허 없음'} (${regulation.asOf} 기준 정리).`);
  }
  if (zones && zones.length) {
    L.push(`[재개발] 정리된 구역 ${zones.length}곳: ${zones.slice(0, 4).map((z) => `${z.name} ${z.stageLabel}`).join(', ')}${zones.length > 4 ? ' 등' : ''}.`);
  }
  // 해석(규칙 기반, 표시만): 가격·거래 방향
  if (weekly?.self && trades?.window?.countChg != null) {
    const up = weekly.self.wow > 0; const dn = weekly.self.wow < 0;
    const vol = trades.window.countChg;
    let msg = null;
    if (up && vol >= 10) msg = '가격과 거래가 함께 늘어 매수세가 살아 있는 쪽';
    else if (up && vol < -10) msg = '가격은 오르지만 거래가 줄어 상승 탄력이 약해지는 쪽';
    else if (dn && vol < -10) msg = '가격과 거래가 함께 줄어 관망이 짙은 쪽';
    else if (dn && vol >= 10) msg = '가격은 내리지만 거래가 늘어 저가 매수가 들어오는 쪽';
    if (msg) L.push(`해석: ${msg}으로 볼 수 있어요(부동산원 주간 방향 + 실거래 건수 변화로 정한 단순 규칙).`);
  }
  return L;
}
