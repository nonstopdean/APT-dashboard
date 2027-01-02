// 비교분석 탭의 "장기 시세 비교" 계산(순수 함수). 화면에 묶인 조회 기간(기본 6개월)과 상관없이
// 1~10년 실거래를 받아, 같은 평형대끼리 월/분기별 평균 평당가를 낸다.

export const LONG_PERIODS = [
  { key: '1y', label: '1년', months: 12 },
  { key: '3y', label: '3년', months: 36 },
  { key: '5y', label: '5년', months: 60 },
  { key: '10y', label: '10년', months: 120 },
];

// 정부 통계에서 쓰는 전용면적 구분(소형·중소형·중대형).
export const AREA_BUCKETS = [
  { key: 'all', label: '전체', test: () => true },
  { key: 'small', label: '60㎡ 이하', test: (a) => a <= 60 },
  { key: 'mid', label: '60~85㎡', test: (a) => a > 60 && a <= 85 },
  { key: 'large', label: '85㎡ 초과', test: (a) => a > 85 },
];

export function ymShiftLC(ym, delta) {
  const y = Number(String(ym).slice(0, 4));
  const m = Number(String(ym).slice(4, 6)) - 1 + delta;
  const yy = y + Math.floor(m / 12);
  const mm = ((m % 12) + 12) % 12;
  return `${yy}${String(mm + 1).padStart(2, '0')}`;
}

// 5년 이상은 분기로 묶는다(월별은 표본이 적어 들쭉날쭉하다).
export function bucketOf(ym, unit) {
  if (unit !== 'quarter') return String(ym);
  const y = String(ym).slice(0, 4);
  const q = Math.floor((Number(String(ym).slice(4, 6)) - 1) / 3) + 1;
  return `${y}Q${q}`;
}

export function bucketLabel(b) {
  const s = String(b);
  if (s.includes('Q')) return `${s.slice(2, 4)}.${s.slice(4)}`; // 2024Q3 → 24.Q3
  return `${s.slice(2, 4)}.${s.slice(4, 6)}`; // 202409 → 24.09
}

// 시작~끝 사이의 모든 구간 키(데이터가 없는 구간도 빈칸으로 남겨 선이 끊겨 보이게 한다).
export function bucketRange(startYm, endYm, unit) {
  const out = [];
  let ym = startYm;
  for (let i = 0; i < 400 && ym <= endYm; i += 1) {
    const b = bucketOf(ym, unit);
    if (out[out.length - 1] !== b) out.push(b);
    ym = ymShiftLC(ym, 1);
  }
  return out;
}

const ymOfRow = (r) => `${r.year}${String(r.month).padStart(2, '0')}`;

// rows: 실거래 행 목록. valueOf: 행 → 평당가(만원) 또는 null. 반환: 구간별 { bucket, value, n }.
export function buildLongSeries(rows, {
  startYm, endYm, unit = 'month', areaKey = 'all', valueOf, minN = 1,
}) {
  // minN: 이 건수보다 적은 구간은 빈칸으로 둔다. 지역 평균은 거래 몇 건짜리 구간(예: 이번 달 초)이
  // 싼 거래 하나에 크게 흔들려서(v174 송파 26.Q4 "0.45억") 호출하는 쪽이 10을 넘긴다.
  const area = AREA_BUCKETS.find((a) => a.key === areaKey) || AREA_BUCKETS[0];
  const sums = new Map();
  (rows || []).forEach((r) => {
    const ym = ymOfRow(r);
    if (ym < startYm || ym > endYm) return;
    if (!Number.isFinite(r.area) || !area.test(r.area)) return;
    const v = valueOf(r);
    if (!Number.isFinite(v)) return;
    const b = bucketOf(ym, unit);
    const cur = sums.get(b) || { s: 0, n: 0 };
    cur.s += v;
    cur.n += 1;
    sums.set(b, cur);
  });
  return bucketRange(startYm, endYm, unit).map((b) => {
    const c = sums.get(b);
    return { bucket: b, value: c && c.n >= minN ? c.s / c.n : null, n: c ? c.n : 0 };
  });
}

// 요약: 처음·마지막 값이 있는 구간 기준 등락률, 최고 구간, 총 거래 수.
export function summarizeLongSeries(series) {
  const withData = (series || []).filter((s) => s.value != null);
  if (!withData.length) return { latest: null, changePct: null, peak: null, count: 0 };
  const first = withData[0];
  const last = withData[withData.length - 1];
  const peak = withData.reduce((a, b) => (b.value > a.value ? b : a));
  return {
    latest: last.value,
    latestBucket: last.bucket,
    changePct: first.value ? ((last.value - first.value) / first.value) * 100 : null,
    firstBucket: first.bucket,
    peak,
    count: withData.reduce((s, x) => s + x.n, 0),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// v308: 장기 투자 지표 — "어디가 장기적으로 더 이익이었나"를 판단할 근거.
// 모두 buildLongSeries가 만든 구간 시계열(평균 평당가)로 계산한다. 같은 평형대끼리 비교해야 의미가 있다.
// 거래가 적은 단지·월 단위는 구성 효과(그 달에 어떤 층·동이 팔렸나)로 흔들리므로 화면에 안내한다.

// 구간 키 → 그 구간의 첫 달 'YYYYMM'. '2021Q3' → '202107', '202109' → '202109'.
export function bucketStartYm(b) {
  const s = String(b);
  if (s.includes('Q')) {
    const q = Number(s.slice(5));
    return `${s.slice(0, 4)}${String((q - 1) * 3 + 1).padStart(2, '0')}`;
  }
  return s.slice(0, 6);
}
const monthIndex = (ym) => Number(String(ym).slice(0, 4)) * 12 + Number(String(ym).slice(4, 6)) - 1;
const dataPoints = (series) => (series || []).filter((s) => s && Number.isFinite(s.value) && s.value > 0);

// 연평균 상승률(CAGR, %) = (마지막/처음)^(1/연수) − 1. 처음·마지막 구간 사이가 1년 미만이면 연율로 늘리면
// 과장되므로 null(기간 등락률만 본다). changePct는 summarizeLongSeries와 같은 처음→마지막 등락률.
export function cagrOf(series) {
  const pts = dataPoints(series);
  if (pts.length < 2) return { cagr: null, changePct: null, years: 0 };
  const first = pts[0];
  const last = pts[pts.length - 1];
  const years = (monthIndex(bucketStartYm(last.bucket)) - monthIndex(bucketStartYm(first.bucket))) / 12;
  const changePct = ((last.value - first.value) / first.value) * 100;
  const cagr = years >= 1 ? (Math.pow(last.value / first.value, 1 / years) - 1) * 100 : null;
  return { cagr, changePct, years, firstBucket: first.bucket, lastBucket: last.bucket };
}

// 최대 낙폭(MDD, %, 0 이하) = 그때까지의 최고 구간 대비 가장 크게 떨어진 비율. fromPeakNow = 기간 최고 대비 지금(마지막 구간).
export function drawdownOf(series) {
  const pts = dataPoints(series);
  if (!pts.length) return { mdd: null, fromPeakNow: null };
  let run = pts[0];
  let best = { mdd: 0, peakBucket: pts[0].bucket, troughBucket: pts[0].bucket };
  let top = pts[0];
  pts.forEach((p) => {
    if (p.value > run.value) run = p;
    if (p.value > top.value) top = p;
    const dd = ((p.value - run.value) / run.value) * 100;
    if (dd < best.mdd) best = { mdd: dd, peakBucket: run.bucket, troughBucket: p.bucket };
  });
  const last = pts[pts.length - 1];
  return {
    ...best,
    topBucket: top.bucket,
    topValue: top.value,
    fromPeakNow: ((last.value - top.value) / top.value) * 100,
  };
}

// 2021~23 하락기: 고점 = 2021.01~2022.06 중 최고 구간, 저점 = 고점 뒤 ~2023.12 중 최저 구간.
// drop(%) = 저점÷고점 − 1(방어력: 0에 가까울수록 잘 버팀), recovery(%) = (지금 − 저점) ÷ (고점 − 저점)(100 이상이면 전고점 회복).
export const DOWNTURN = { peakFrom: '202101', peakTo: '202206', troughTo: '202312' };
export function downturnOf(series) {
  const all = series || [];
  if (!all.length || bucketStartYm(all[0].bucket) > DOWNTURN.peakFrom) return { covered: false, reason: 'range' };
  // v388: 2023년 말 전에 끝나는 기간은 저점을 다 못 봐서 계산하지 않는다
  if (bucketStartYm(all[all.length - 1].bucket) < '202310') return { covered: false, reason: 'range' };
  const pts = dataPoints(all);
  const inPeak = pts.filter((p) => { const y = bucketStartYm(p.bucket); return y >= DOWNTURN.peakFrom && y <= DOWNTURN.peakTo; });
  if (!inPeak.length) return { covered: false, reason: 'data' };
  const peak = inPeak.reduce((a, b) => (b.value > a.value ? b : a));
  const after = pts.filter((p) => { const y = bucketStartYm(p.bucket); return y > bucketStartYm(peak.bucket) && y <= DOWNTURN.troughTo; });
  if (!after.length) return { covered: false, reason: 'data' };
  const trough = after.reduce((a, b) => (b.value < a.value ? b : a));
  const last = pts[pts.length - 1];
  const fell = trough.value < peak.value;
  return {
    covered: true,
    peakBucket: peak.bucket,
    peakValue: peak.value,
    troughBucket: fell ? trough.bucket : null,
    troughValue: fell ? trough.value : null,
    drop: fell ? ((trough.value - peak.value) / peak.value) * 100 : 0,
    recovery: fell ? ((last.value - trough.value) / (peak.value - trough.value)) * 100 : null,
    latestValue: last.value,
  };
}

// 변동성(%, 연율) = 이웃한 두 구간(둘 다 값이 있을 때)의 등락률 표준편차 × √(1년 구간 수). 등락률 4개 미만이면 null.
export function volatilityOf(series, unit = 'month') {
  const s = series || [];
  const rets = [];
  for (let i = 1; i < s.length; i += 1) {
    const a = s[i - 1]?.value;
    const b = s[i]?.value;
    if (Number.isFinite(a) && a > 0 && Number.isFinite(b) && b > 0) rets.push(b / a - 1);
  }
  if (rets.length < 4) return null;
  const mean = rets.reduce((x, y) => x + y, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((x, y) => x + (y - mean) ** 2, 0) / (rets.length - 1));
  return sd * Math.sqrt(unit === 'quarter' ? 4 : 12) * 100;
}

// 달별 거래 건수(같은 평형대). 평당가가 없는 거래도 한 건으로 센다.
export function monthlyCounts(rows, { startYm, endYm, areaKey = 'all' }) {
  const area = AREA_BUCKETS.find((a) => a.key === areaKey) || AREA_BUCKETS[0];
  const out = new Map();
  (rows || []).forEach((r) => {
    const ym = ymOfRow(r);
    if (ym < startYm || ym > endYm) return;
    if (!Number.isFinite(r.area) || !area.test(r.area)) return;
    out.set(ym, (out.get(ym) || 0) + 1);
  });
  return out;
}

// 거래량 추이: 신고가 끝난 마지막 달(completeYm, lib/market-change.js lastCompleteYm)까지 최근 12개월 vs 그 앞 12개월,
// 그리고 연도별 건수. 앞 12개월이 minPrev건 미만이면 변화율은 null(몇 건짜리 비교는 의미가 없다).
// v321: missing = 국토부 요청 한도 등으로 끝내 못 받은 달(Set of 'YYYYMM'). 그 달은 0건이 아니라 "모름"이라
//       비교 24개월 안에 하나라도 있으면 변화율을 내지 않는다(예전엔 0건으로 세어 −60%가 "앞 12개월 0건"이 되곤 했다).
// v388: startYm(고른 기간의 시작)이 비교할 24개월보다 늦으면 앞 12개월이 잘려 있으므로 변화율을 내지 않는다(short).
export function volumeTrend(counts, completeYm, { minPrev = 5, missing = null, startYm = null } = {}) {
  const end = String(completeYm);
  let gaps = 0;
  const sumRange = (from, to) => {
    let n = 0;
    for (let ym = from; ym <= to; ym = ymShiftLC(ym, 1)) {
      if (missing && missing.has(ym)) gaps += 1;
      n += counts?.get(ym) || 0;
    }
    return n;
  };
  const recent = sumRange(ymShiftLC(end, -11), end);
  const prev = sumRange(ymShiftLC(end, -23), ymShiftLC(end, -12));
  const years = new Map();
  (counts ? [...counts.entries()] : []).forEach(([ym, n]) => {
    if (ym > end) return;
    const y = ym.slice(0, 4);
    years.set(y, (years.get(y) || 0) + n);
  });
  return {
    recent,
    prev,
    short: !!startYm && ymShiftLC(end, -23) < startYm,
    changePct: !gaps && !(startYm && ymShiftLC(end, -23) < startYm) && prev >= minPrev ? ((recent - prev) / prev) * 100 : null,
    gaps,
    yearly: [...years.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([year, n]) => ({ year, n })),
  };
}

// 종합 점수(0~100) 기준 — 결과를 보기 전에 정한 고정 구간(비교 대상끼리 상대 순위가 아니라 절대 기준이라
// 하나만 봐도 같은 점수). 값이 lo면 0점, hi면 100점, 사이는 직선, 밖은 0/100. 값이 없는 항목은 빼고 나머지 가중치로 다시 나눈다.
export const SCORE_RULES = [
  // v309: 사용자 요청으로 성장 비중을 30 → 50으로 올렸다(가격이 그대로인 단지가 방어·안정성 만점으로 오른 단지를 앞서던 문제).
  { key: 'growth', label: '성장(연평균 상승률)', weight: 50, lo: -5, hi: 10, unit: '%' },
  { key: 'defense', label: '하락 방어(하락기 낙폭)', weight: 15, lo: -35, hi: 0, unit: '%' },
  { key: 'recovery', label: '회복(하락기 회복률)', weight: 10, lo: 0, hi: 100, unit: '%' },
  { key: 'stability', label: '안정성(변동성)', weight: 5, lo: 30, hi: 5, unit: '%' },
  { key: 'liquidity', label: '거래 활력(거래량 변화)', weight: 10, lo: -50, hi: 50, unit: '%' },
  { key: 'jeonse', label: '전세 받침(전세가율)', weight: 10, lo: 30, hi: 70, unit: '%' },
];
export const MIN_SCORE_PARTS = 3;

export function scorePoints(v, lo, hi) {
  if (!Number.isFinite(v)) return null;
  const t = (v - lo) / (hi - lo);
  return Math.max(0, Math.min(100, t * 100));
}

// inputs: { growth, defense, recovery, stability, liquidity, jeonse } — 지표 값(%). note: 항목별 대체 설명.
export function investScore(inputs) {
  const parts = [];
  const missing = [];
  SCORE_RULES.forEach((r) => {
    const v = inputs?.[r.key];
    const pts = scorePoints(v, r.lo, r.hi);
    if (pts == null) missing.push(r.label);
    else parts.push({ key: r.key, label: r.label, value: v, points: pts, weight: r.weight });
  });
  const wsum = parts.reduce((s, p) => s + p.weight, 0);
  parts.forEach((p) => { p.share = wsum ? (p.weight / wsum) * 100 : 0; p.contrib = wsum ? (p.points * p.weight) / wsum : 0; });
  const score = parts.length >= MIN_SCORE_PARTS ? parts.reduce((s, p) => s + p.contrib, 0) : null;
  return { score, parts, missing };
}

// 시계열 하나의 지표를 한 번에. jeonseRatio(%)는 화면이 따로 계산해 넘긴다(최근 12개월 같은 평형대).
// 하락기 자료가 없으면 방어 칸은 기간 최대 낙폭(MDD)으로 대신하고(defenseFrom='mdd'), 회복 칸은 뺀다.
// 하락기에 떨어지지 않았으면 회복 항목은 뺀다(v309: 예전엔 100점이라 방어 만점과 같은 장점이 두 번 계산됐다).
export function investMetrics(series, { unit = 'month', counts = null, completeYm = null, jeonseRatio = null, minPrev = 5, missing = null, startYm = null } = {}) {
  const g = cagrOf(series);
  const dd = drawdownOf(series);
  const dt = downturnOf(series);
  const vol = volatilityOf(series, unit);
  const volm = counts && completeYm ? volumeTrend(counts, completeYm, { minPrev, missing, startYm }) : null;
  const defense = dt.covered ? dt.drop : dd.mdd;
  const recovery = dt.covered ? dt.recovery : null;
  const score = investScore({
    growth: g.cagr,
    defense,
    recovery,
    stability: vol,
    liquidity: volm?.changePct ?? null,
    jeonse: Number.isFinite(jeonseRatio) ? jeonseRatio : null,
  });
  return {
    cagr: g, drawdown: dd, downturn: dt, volatility: vol, volume: volm,
    missingMonths: missing ? missing.size : 0, // v321: 못 받은 달 수(화면에 경고)
    jeonseRatio: Number.isFinite(jeonseRatio) ? jeonseRatio : null,
    defenseFrom: dt.covered ? 'downturn' : 'mdd',
    score,
  };
}

// v310: 기준(소속 구 평균) 대비 초과 상승률(연, %p). 두 시계열이 모두 값이 있는 구간만 써서
// 같은 처음·마지막 구간 사이 CAGR을 비교한다(단지 자료가 늦게 시작해도 공정하게). 겹친 기간 1년 미만이면 null.
export function excessOver(series, bench) {
  const b = new Map(dataPoints(bench).map((p) => [p.bucket, p.value]));
  const both = dataPoints(series).filter((p) => b.has(p.bucket));
  if (both.length < 2) return null;
  const first = both[0];
  const last = both[both.length - 1];
  const years = (monthIndex(bucketStartYm(last.bucket)) - monthIndex(bucketStartYm(first.bucket))) / 12;
  if (years < 1) return null;
  const cagr = (a, z) => (Math.pow(z / a, 1 / years) - 1) * 100;
  const mine = cagr(first.value, last.value);
  const base = cagr(b.get(first.bucket), b.get(last.bucket));
  return { excess: mine - base, mine, base, years, fromBucket: first.bucket, toBucket: last.bucket };
}

// v322: 연도별 상승률 — 해마다 그해 평균 평당가(구간 값을 거래 수로 가중 평균 = 그해 거래 평균)가
// 전년 평균보다 몇 % 올랐나. 빈 구간(값 null)은 건너뛴다. 그해 거래가 minN건 미만이면 평균을 내지 않는다.
// partialYear(진행 중인 해, 'YYYY')는 표시만 다르게 하도록 partial 표시. 반환: 오래된 해부터.
export function yearlyReturns(series, { minN = 1, partialYear = null } = {}) {
  const acc = new Map();
  dataPoints(series).forEach((p) => {
    const y = bucketStartYm(p.bucket).slice(0, 4);
    const w = Number.isFinite(p.n) && p.n > 0 ? p.n : 1;
    const c = acc.get(y) || { s: 0, n: 0 };
    c.s += p.value * w;
    c.n += w;
    acc.set(y, c);
  });
  const years = [...acc.keys()].sort();
  let prev = null;
  return years.map((y) => {
    const c = acc.get(y);
    const avg = c.n >= minN ? c.s / c.n : null;
    const chg = avg != null && prev && prev.year === String(Number(y) - 1) && prev.avg != null ? ((avg - prev.avg) / prev.avg) * 100 : null;
    const row = { year: y, avg, n: c.n, chg, partial: partialYear != null && y === String(partialYear) };
    prev = { year: y, avg };
    return row;
  });
}

// v323: 지역(구) "같은 단지 기준" 연도별 상승률 — 구 평균은 그해 어떤 단지가 많이 팔렸나(구성)에 따라 흔들린다
// (비싼 단지 거래가 줄면 실제로는 올라도 평균이 내려간다). 그래서 두 해 모두 거래가 minN건 이상인 단지마다
// 그해 평균 평당가의 전년 대비 등락률을 구하고, 그 단지들의 중간값을 그 지역 값으로 쓴다(단지가 minComplexes개 미만이면 null).
// rows: 실거래 행(year, month, apt, dong, area). valueOf: 행 → 평당가. 반환: [{ year, chg, nComplex, up, partial }] (전년이 있는 해만)
export function sameComplexYearly(rows, {
  areaKey = 'all', valueOf, minN = 3, minComplexes = 5, partialYear = null, startYm = null, endYm = null,
} = {}) {
  const area = AREA_BUCKETS.find((a) => a.key === areaKey) || AREA_BUCKETS[0];
  const acc = new Map(); // `${apt}|${dong}` -> Map(year -> {s, n})
  (rows || []).forEach((r) => {
    if (!Number.isFinite(r.area) || !area.test(r.area)) return;
    const ym = ymOfRow(r);
    if (startYm && ym < startYm) return;
    if (endYm && ym > endYm) return;
    const v = valueOf(r);
    if (!Number.isFinite(v) || v <= 0) return;
    const k = `${r.apt}|${r.dong}`;
    const y = String(r.year);
    const m = acc.get(k) || new Map();
    const c = m.get(y) || { s: 0, n: 0 };
    c.s += v;
    c.n += 1;
    m.set(y, c);
    acc.set(k, m);
  });
  const years = [...new Set([...acc.values()].flatMap((m) => [...m.keys()]))].sort();
  const median = (a) => {
    const s = [...a].sort((x, y) => x - y);
    const h = Math.floor(s.length / 2);
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  };
  const out = [];
  years.forEach((y) => {
    const py = String(Number(y) - 1);
    const chgs = [];
    acc.forEach((m) => {
      const a = m.get(py);
      const b = m.get(y);
      if (a && b && a.n >= minN && b.n >= minN) chgs.push(((b.s / b.n) / (a.s / a.n) - 1) * 100);
    });
    if (!years.includes(py)) return;
    out.push({
      year: y,
      chg: chgs.length >= minComplexes ? median(chgs) : null,
      nComplex: chgs.length,
      up: chgs.filter((v) => v > 0).length,
      partial: partialYear != null && y === String(partialYear),
    });
  });
  return out;
}

// v324: 매수 연도별 지금까지 수익률 — yearlyReturns 결과(해마다 평균)로 "그해(평균가)에 샀다면 마지막 해 평균까지"
// 누적 등락률과 연평균(연수 = 마지막 해 − 매수 해). 평균이 없는 해는 건너뛴다. 반환: { toYear, rows: [{ year, total, cagr, years }] }
export function entryYearReturns(yearRows) {
  const pts = (yearRows || []).filter((r) => Number.isFinite(r.avg) && r.avg > 0);
  if (pts.length < 2) return { toYear: null, rows: [] };
  const last = pts[pts.length - 1];
  const rows = pts.slice(0, -1).map((p) => {
    const years = Number(last.year) - Number(p.year);
    const ratio = last.avg / p.avg;
    return { year: p.year, total: (ratio - 1) * 100, cagr: years > 0 ? (Math.pow(ratio, 1 / years) - 1) * 100 : null, years };
  });
  return { toYear: last.year, toPartial: !!last.partial, rows };
}

// v322: 연도별 상승률 요약 — 전년 대비 값이 있는 해 중(진행 중인 해 제외) 오른 해 수, 가장 좋았던·나빴던 해.
export function yearlySummary(rows) {
  const done = (rows || []).filter((r) => Number.isFinite(r.chg) && !r.partial);
  if (!done.length) return null;
  const best = done.reduce((a, b) => (b.chg > a.chg ? b : a));
  const worst = done.reduce((a, b) => (b.chg < a.chg ? b : a));
  return { up: done.filter((r) => r.chg > 0).length, total: done.length, best, worst };
}
