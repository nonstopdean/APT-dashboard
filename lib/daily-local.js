// v377: 수도권 밖 일일 신고 — 수도권 작업(daily-snapshot)과 저장 키를 따로 쓴다(dl:*). 화면 요소·저장소 없는 순수 함수.
import { leafRegions, caKey, compact, CAPITAL_SIDOS } from './daily-report.js';
import { median } from './daily-insights.js';

export const localRegions = (groups) => leafRegions(groups, (groups || []).map((g) => g.sido).filter((s) => !CAPITAL_SIDOS.includes(s)));

// 고른 코드(시·도 전체 26000, 시 전체 48120, 구·군 26440) → 실제로 세는 구·시·군 코드들. 모르는 코드면 null
export function scopeOf(groups, code) {
  const c = String(code || '');
  const g = (groups || []).find((x) => x.items.some((i) => i.code === c)) || (/000$/.test(c) ? (groups || []).find((x) => x.items[0].code.slice(0, 2) === c.slice(0, 2)) : null);
  if (!g) return null;
  const leaves = leafRegions(groups, [g.sido]);
  const me = g.items.find((i) => i.code === c);
  const codes = (me ? leaves.filter((r) => r.code === c || r.name.startsWith(`${me.name} `)) : leaves).map((r) => r.code);
  return { code: c, sido: g.sido, capital: CAPITAL_SIDOS.includes(g.sido), whole: !me, codes };
}

// 오늘 아직 안 받은 지역. 한 번 해 보고 실패한 곳은 뒤로(같은 곳만 계속 붙잡지 않게).
// firstOnly = 기준을 한 번도 못 잡은 곳만(크론이 아닌 요청에 허락하는 범위)
export function pendingOf(regions, state, date, firstOnly = false) {
  const today = state?.date === date ? state : null;
  const done = new Set(today?.done || []); const tried = new Set(today?.failed || []); const base = new Set(state?.base || []);
  return regions.filter((r) => !done.has(r.code) && (!firstOnly || !base.has(r.code)))
    .sort((a, b) => Number(tried.has(a.code)) - Number(tried.has(b.code)));
}
// firstOnly(크론 밖에서 첫 기준만 잡음)면 "오늘 받음"으로 치지 않아 그날 크론이 바로 비교할 수 있다
export function nextState(state, date, okCodes, failCodes, firstOnly = false) {
  if (firstOnly) return { date: null, done: [], failed: [], ...state, base: [...new Set([...(state?.base || []), ...okCodes])] };
  const today = state?.date === date ? state : { done: [], failed: [] };
  const done = [...new Set([...(today.done || []), ...okCodes])];
  return { date, done, failed: [...new Set([...(today.failed || []), ...failCodes])].filter((c) => !done.includes(c)), base: [...new Set([...(state?.base || []), ...okCodes])] };
}

// 시·도 하루치 기록에 지역들을 더한다. got: [{ code, base } | { code, since, trades }]
export function mergeDay(prev, got, max = 600) {
  const regions = { ...(prev?.regions || {}) };
  got.forEach((g) => {
    regions[g.code] = g.base ? { base: true, n: 0, t: [] }
      : { n: g.trades.length, since: g.since || null, t: g.trades.map((t) => compact(t, g.code)).sort((a, b) => b.p - a.p).slice(0, max) };
  });
  return { regions };
}

// 저장된 하루치 + 고른 범위 → 화면 자료
export function viewOf(day, codes, max = 1500) {
  const rows = codes.map((c) => ({ code: c, r: day?.regions?.[c] }));
  const have = rows.filter((x) => x.r && !x.r.base);
  const all = have.flatMap((x) => x.r.t).sort((a, b) => b.p - a.p);
  const since = have.map((x) => x.r.since).filter(Boolean).sort()[0] || null;
  return {
    total: have.reduce((s, x) => s + x.r.n, 0), byRegion: have.filter((x) => x.r.n).map((x) => ({ code: x.code, n: x.r.n })).sort((a, b) => b.n - a.n || a.code.localeCompare(b.code)),
    trades: all.slice(0, max), since, base: rows.filter((x) => x.r?.base).map((x) => x.code), missing: rows.filter((x) => !x.r).map((x) => x.code),
  };
}

const day8 = (t) => Number(t.year) * 10000 + Number(t.month) * 100 + Number(t.day || 0);
// 신고가: 같은 단지·면적에서 "계약일이 더 이른" 거래의 최고가를 넘긴 새 거래. 앞선 거래가 없으면 신고가로 치지 않는다.
export function highsOf(news, history) {
  const by = new Map();
  (history || []).forEach((t) => { if (Number.isFinite(t.amount)) { const k = caKey(t); if (!by.has(k)) by.set(k, []); by.get(k).push([t.amount, day8(t)]); } });
  return (news || []).map((t) => {
    const at = t.y * 10000 + t.m * 100 + t.d; let best = null;
    (by.get(`${t.a}|${t.g}|${Math.round(Number(t.ar))}`) || []).forEach((h) => { if (h[1] < at && (!best || h[0] > best[0])) best = h; });
    return best && t.p > best[0] ? { ...t, pm: best[0], pd: best[1] } : null;
  }).filter(Boolean).sort((a, b) => b.p - a.p);
}

// v378: 날짜별 신고 건수 — 시·도마다 { 날짜: { 코드: 건수 } }. 기준만 잡은 지역은 넣지 않는다(0건으로 보이지 않게).
export function addStats(prev, date, got, max = 60) {
  const today = { ...(prev?.[date] || {}) };
  got.forEach((g) => { if (!g.base) today[g.code] = g.trades.length; });
  const all = { ...(prev || {}), ...(Object.keys(today).length ? { [date]: today } : {}) };
  return Object.fromEntries(Object.keys(all).sort().slice(-max).map((d) => [d, all[d]]));
}
// 고른 지역의 날짜별 합계(오래된 날부터). miss = 그날 자료가 없는 지역 수. 한 곳도 없는 날은 뺀다
export function seriesOf(stats, codes, max = 30) {
  return Object.keys(stats || {}).sort().map((d) => {
    const v = codes.map((c) => stats[d][c]).filter((n) => Number.isFinite(n));
    return v.length ? { d, n: v.reduce((a, b) => a + b, 0), miss: codes.length - v.length } : null;
  }).filter(Boolean).slice(-max);
}

// v379: 단지들(지역|동|단지)의 새 신고만. days: [{ date, day }] 최근 날부터
export function hitsOf(days, keys) {
  const want = new Set(keys); const codes = [...new Set(keys.map((k) => k.split('|')[0]))];
  return (days || []).flatMap(({ date, day }) => codes.flatMap((c) => (day?.regions?.[c]?.t || []).filter((t) => want.has(`${t.c}|${t.g}|${t.a}`)).map((t) => ({ rd: date, c: t.c, g: t.g, a: t.a, ar: t.ar, f: t.f, y: t.y, m: t.m, d: t.d, p: t.p, high: false, pm: null }))));
}

// v380: 전월세 하루치. got: [{ code, base } | { code, n, j, jd, since }](lib/daily-insights rentRegionSummary)
export function mergeRentDay(prev, got) {
  const regions = { ...(prev?.regions || {}) };
  got.forEach((g) => { regions[g.code] = g.base ? { base: true } : { n: g.n, j: g.j, jd: g.jd, since: g.since || null }; });
  return { regions };
}
// 고른 범위의 전월세 합계. have = 그날 비교한 지역 수(0이면 아직 없음)
export function rentViewOf(day, codes) {
  const have = codes.map((c) => day?.regions?.[c]).filter((r) => r && !r.base);
  const sum = (k) => have.reduce((a, r) => a + r[k], 0);
  return { have: have.length, n: sum('n'), jeonse: sum('j'), medianJeonse: median(have.flatMap((r) => r.jd)) };
}
