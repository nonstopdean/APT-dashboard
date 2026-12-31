// v360: 무료 「매수 추천」 — 조건(현금·소득·집 수)으로 살 수 있는 값을 계산하고, 정해 둔 점수로 지역과 아파트 단지를 줄 세운다.
// AI를 쓰지 않는다. 금액은 만원. 점수 구간·비중은 결과를 보기 전에 정한 고정값(2026-12-31).
import { REGION_GROUPS } from './regions.js';
import { sidoShort } from './region-search.js';
import { matchWeekly, median } from './region-brief.js';
import { regulationOf } from './regulation-status.js';
import { loanLimit, monthlyOf } from './loan-limit.js';
import { acqTax, brokerFee, isMetro } from './acq-tax.js';

export const MAX_REGIONS = 8;
export const MONTHS = 8; // 거래량 비교에 필요한 달(신고 끝난 6개월 + 덜 끝난 최근 2개월)
export const SIZES = { any: ['상관없음', 0, 999], s: ['20평대(전용 50~70㎡)', 50, 70], m: ['30평대(전용 70~90㎡)', 70, 90], l: ['40평 이상(전용 100㎡~)', 100, 999] };
// [이름, 0점 값, 100점 값, 설명]
export const RULES = {
  w13: ['석 달 가격 흐름', -1, 3, '부동산원 아파트값 13주 변화 −1% → 0점, +3% → 100점'],
  w4: ['최근 한 달 흐름', -0.5, 1, '부동산원 아파트값 4주 변화 −0.5% → 0점, +1% → 100점'],
  vol: ['지역 거래량', -30, 50, '최근 3개월과 그 앞 3개월 거래 수 비교, −30% → 0점, +50% → 100점'],
  liq: ['단지 거래', 1, 10, '같은 단지·면적 6개월 거래 1건 → 0점, 10건 → 100점(되팔기 쉬운 정도)'],
  age: ['지은 지', 30, 5, '30년 → 0점, 5년 → 100점'],
  spare: ['예산 여유', 1, 0.8, '살 수 있는 가장 비싼 값과 같으면 0점, 그 80%면 100점'],
};
export const PREFS = {
  even: ['고르게', { w13: 25, w4: 10, vol: 20, liq: 20, age: 10, spare: 15 }],
  rise: ['가격이 오르는 곳', { w13: 40, w4: 20, vol: 20, liq: 10, age: 5, spare: 5 }],
  safe: ['부담이 적은 집', { w13: 10, w4: 5, vol: 10, liq: 20, age: 10, spare: 45 }],
  young: ['새 아파트', { w13: 15, w4: 5, vol: 10, liq: 15, age: 45, spare: 10 }],
};
// 가진 집: none 없음, first 생애최초, sell 1채(6개월 안에 팔 예정), one 1채(계속 보유), two 2채 이상
export const OWNS = { first: '없음(처음 사는 집)', none: '없음(예전에 산 적 있음)', sell: '1채(6개월 안에 팔 예정)', one: '1채(계속 가짐)', two: '2채 이상' };
const ownOf = (o) => ({ owned: o === 'two' ? 2 : o === 'one' || o === 'sell' ? 1 : 0, first: o === 'first', temp: o === 'sell' });

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
export function scoreOf(values, pref) {
  const w = (PREFS[pref] || PREFS.even)[1]; let sum = 0; let ws = 0; const parts = {};
  Object.entries(RULES).forEach(([k, [, a, b]]) => {
    if (!finite(values[k])) return; // 모르는 항목은 빼고 비중을 다시 나눈다
    const p = Math.min(100, Math.max(0, ((values[k] - a) / (b - a)) * 100));
    parts[k] = Math.round(p); sum += p * w[k]; ws += w[k];
  });
  return ws ? { score: Math.round((sum / ws) * 10) / 10, parts } : null;
}

// q: { cash, income, debt, rate, own, live } place: { metro, adjusted }. 살 때 드는 돈
// apt가 false면 빌라(생애최초 취득세 감면이 다르다)
export function costsAt(price, area, q, place, apt = true) {
  const o = ownOf(q.own);
  const lim = loanLimit({ price, ...place, ...o, income: q.income > 0 ? q.income : NaN, debt: q.debt || 0, rate: q.rate });
  const strict = place.metro || place.adjusted;
  const loan = strict && !q.live ? 0 : lim.max; // 수도권·규제지역은 대출을 받으면 6개월 안에 들어가 살아야 한다
  const tax = acqTax({ price, area, apt, gone: false, ...place, ...o }).total; const fee = brokerFee(price);
  return { price, loan, tax, fee, need: price - loan + tax + fee, monthly: monthlyOf(loan, q.rate), by: strict && !q.live ? 'live' : lim.by };
}
// 가진 현금으로 살 수 있는 가장 비싼 값(100만원 단위). 필요한 현금은 집값이 오를수록 늘기만 한다.
export function maxPrice(area, q, place, apt = true) {
  let lo = 0; let hi = 30000;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (costsAt(mid * 100, area, q, place, apt).need <= q.cash) lo = mid; else hi = mid - 1;
  }
  return lo * 100;
}

const leaves = () => REGION_GROUPS.flatMap((g) => g.items
  .filter((it) => !String(it.code).endsWith('000') && !g.items.some((o) => o !== it && String(o.name).startsWith(`${it.name} `)))
  .map((it) => ({ code: it.code, sido: g.sido, short: sidoShort(g.sido), name: it.name, label: `${sidoShort(g.sido)} ${it.name}` })));
export const SIDOS = [...new Set(REGION_GROUPS.map((g) => sidoShort(g.sido)))];
const sizeArea = (size) => ({ s: 59, m: 84, l: 114 }[size] || 59);

// 1단계: 예산과 가격 흐름으로 지역을 MAX_REGIONS곳까지 좁힌다. q.codes가 있으면 그 지역만.
export function shortlist(q, weekly, prices) {
  const all = weekly?.report?.all || []; const skipped = [];
  const rows = leaves().filter((r) => (q.codes?.length ? q.codes.includes(r.code) : !q.sidos?.length || q.sidos.includes(r.short))).map((r) => {
    const reg = regulationOf(r.sido, r.name); const place = { metro: isMetro(r.code), adjusted: reg.adjusted };
    const w = matchWeekly(all, r.short, r.name)?.self;
    return { ...r, place, permit: !!reg.landPermit, max: maxPrice(sizeArea(q.size), q, place), avg: prices?.items?.[r.code]?.v ?? null, w13: w?.chg13 ?? null, w4: w?.chg4 ?? null, parts: w?.parts || null };
  }).filter((r) => {
    if (r.permit && !q.live) { skipped.push(r.code); return false; } // 토지거래허가구역 아파트는 직접 살 사람만
    if (q.codes?.length) return true;
    return finite(r.w13) && finite(r.avg) && r.avg >= r.max * 0.45 && r.avg <= r.max * 1.7;
  });
  const pre = (r) => scoreOf({ w13: r.w13, w4: r.w4 }, q.pref)?.score ?? -1;
  rows.sort((a, b) => pre(b) - pre(a) || a.code.localeCompare(b.code));
  return { regions: rows.slice(0, MAX_REGIONS), matched: rows.length, permitSkipped: skipped.length };
}

const ymd = (t) => Number(t.year) * 10000 + Number(t.month) * 100 + Number(t.day);
const ymi = (t) => Number(t.year) * 12 + Number(t.month) - 1;
const toI = (ym) => Math.floor(ym / 100) * 12 + (ym % 100) - 1;

// 2단계: 지역 하나의 실거래 → 살 수 있는 단지와 점수. now·completeYm은 yyyymm 정수(신고가 끝난 마지막 달)
export function pickInRegion(r, tx, q, { now, completeYm }) {
  const c = toI(completeYm); const n0 = toI(now);
  const inRange = (a, b) => tx.filter((t) => ymi(t) >= a && ymi(t) <= b).length;
  const recent = inRange(c - 2, c); const before = inRange(c - 5, c - 3);
  const vol = before >= 10 ? ((recent - before) / before) * 100 : null;
  const [, lo, hi] = SIZES[q.size] || SIZES.any;
  const by = new Map();
  tx.forEach((t) => {
    if (!(t.amount > 0) || !(t.area >= lo && t.area < hi) || ymi(t) < n0 - 5) return;
    const k = `${t.dong}|${t.apt}|${Math.round(t.area)}`; if (!by.has(k)) by.set(k, []); by.get(k).push(t);
  });
  const list = [];
  by.forEach((l) => {
    if (l.length < 2) return; // 한 건짜리 값은 믿기 어렵다
    l.sort((a, b) => ymd(b) - ymd(a));
    const price = median(l.slice(0, 3).map((t) => t.amount)); const area = l[0].area;
    const max = maxPrice(area, q, r.place);
    if (!(price <= max) || price < max * 0.5) return; // 예산의 절반도 안 되는 집은 뺀다
    const built = Number(l[0].buildYear) || null;
    const values = { w13: r.w13, w4: r.w4, vol, liq: l.length, age: built ? Math.floor(now / 100) - built : null, spare: price / max };
    const cost = costsAt(price, area, q, r.place);
    list.push({ key: `${r.code}|${l[0].dong}|${l[0].apt}`, jibun: l[0].jibun || '', apt: l[0].apt, dong: l[0].dong, code: r.code, area, built, n: l.length, price, last: { amount: l[0].amount, date: ymd(l[0]), floor: l[0].floor }, max, left: q.cash - cost.need, cost, values, ...scoreOf(values, q.pref) });
  });
  list.sort((a, b) => b.score - a.score || b.n - a.n);
  const seen = new Set(); const cands = [];
  list.forEach((x) => { const k = `${x.dong}|${x.apt}`; if (!seen.has(k)) { seen.add(k); cands.push(x); } }); // 같은 단지는 한 번만
  return { ...r, vol, recent, before, matched: cands.length, cands, ...topOf(cands) };
}
const topOf = (cands) => {
  const best = cands.slice(0, 3);
  return { top: cands.slice(0, 5), score: best.length ? Math.round((best.reduce((s, x) => s + x.score, 0) / best.length) * 10) / 10 : null };
};

// v361: 꼭 필요한 조건(세대수·역·초등학교). 점수에는 넣지 않고 거르기만 한다. 거리는 직선거리(m).
export const NEEDS = {
  hh: ['세대수', { all: '상관없음', 300: '300세대 이상', 500: '500세대 이상', 1000: '1,000세대 이상' }],
  st: ['지하철역', { all: '상관없음', 500: '500m 안', 1000: '1km 안' }],
  sc: ['초등학교', { all: '상관없음', 300: '300m 안', 500: '500m 안' }],
};
export const needsOf = (n) => Object.keys(NEEDS).filter((k) => n?.[k] && n[k] !== 'all' && NEEDS[k][1][n[k]]);
// info: { hh: 세대수|null, st: {name, m}|null, sc: {name, m}|null }. true 맞음, false 안 맞음, null 자료가 없어 모름
export function meetsNeeds(info, needs) {
  let unknown = false;
  for (const k of needsOf(needs)) {
    const v = k === 'hh' ? info?.hh : info?.[k]?.m;
    if (!finite(v)) unknown = true;
    else if (k === 'hh' ? v < Number(needs[k]) : v > Number(needs[k])) return false;
  }
  return unknown ? null : true;
}
// infoOf(x) → info. 모르는 단지는 빼고 몇 곳인지 센다.
export function applyNeeds(r, needs, infoOf) {
  if (!needsOf(needs).length) return { ...r, unknown: 0 };
  let unknown = 0;
  const cands = r.cands.filter((x) => { const ok = meetsNeeds(infoOf(x), needs); if (ok === null) unknown += 1; return ok === true; });
  return { ...r, cands, matched: cands.length, unknown, ...topOf(cands) };
}
export const rankPicks = (rows) => rows.slice().sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

const pct = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
export function regionReasons(r) {
  const good = []; const bad = [];
  if (finite(r.w13)) (r.w13 > 0 ? good : bad).push(`아파트값이 석 달 동안 ${pct(r.w13)}${r.parts ? `(${r.parts.join('·')}${r.parts.length > 1 ? ' 평균' : ''})` : ''}`);
  if (finite(r.w4) && finite(r.w13) && Math.sign(r.w4) !== Math.sign(r.w13) && r.w4 !== 0) (r.w4 > 0 ? good : bad).push(`최근 한 달은 ${pct(r.w4)}`);
  if (finite(r.vol)) (r.vol >= 0 ? good : bad).push(`거래 ${r.before}건 → ${r.recent}건(${pct(r.vol)})`);
  if (r.permit) bad.push('토지거래허가구역이라 허가를 받고 직접 살아야 해요');
  return { good, bad };
}
export function complexNotes(x) {
  const bad = [];
  if (x.values.age >= 30) bad.push(`지은 지 ${x.values.age}년`);
  if (x.n < 4) bad.push(`6개월 거래가 ${x.n}건뿐이라 값이 부정확할 수 있어요`);
  if (x.values.spare > 0.97) bad.push('예산에 거의 꽉 차요');
  return bad;
}
