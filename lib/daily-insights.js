// v310: 수도권 일일 신고 "오늘 숫자 읽기" — 그날 리포트(매매)와 전월세 집계에서 숫자 몇 개를 뽑는다.
// 참고한 형식: 수도권 실거래 데이터 블로그의 "오늘 숫자 읽기"(권역별 신고가 비율, 중간값, 신고가 상승폭, 오래된 기록 경신, 면적·연식).
// 순수 함수만(다른 lib를 import하지 않음 — tests/*.test.mjs가 그대로 불러 쓴다).

const SIDO_PREFIX = { 서울: '11', 인천: '28', 경기: '41' };

export function median(values) {
  const v = (values || []).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

const round1 = (x) => Math.round(x * 10) / 10;
const ymdNum = (t) => Number(t.y) * 10000 + Number(t.m) * 100 + Number(t.d || 0);
// YYYYMMDD 두 날짜 사이 일수(b − a)
export function daysBetween(a, b) {
  const toT = (n) => { const s = String(n || ''); return s.length === 8 ? Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)) : NaN; };
  const g = Math.round((toT(b) - toT(a)) / 86400000);
  return Number.isFinite(g) ? g : null;
}

// 권역(서울·인천·경기)별 신고·신고가 수와 비율(%) — byRegion: [{ code, n, h }]
export function sidoHighRatio(byRegion) {
  const out = {};
  Object.entries(SIDO_PREFIX).forEach(([s, p]) => {
    const rows = (byRegion || []).filter((g) => String(g.code).startsWith(p));
    const n = rows.reduce((a, g) => a + (g.n || 0), 0);
    const h = rows.reduce((a, g) => a + (g.h || 0), 0);
    out[s] = { n, h, ratio: n ? round1((h / n) * 100) : null };
  });
  return out;
}

// 신고가 묶음 숫자 — highs: [{ p, pm, pd, y, m, d, ar, by }], year: 기준 연도(연식 계산)
export function highStats(highs, year) {
  const hs = (highs || []).filter((h) => Number.isFinite(h.p) && Number.isFinite(h.pm) && h.pm > 0);
  const gains = hs.map((h) => ((h.p - h.pm) / h.pm) * 100);
  const gapDays = hs.map((h) => daysBetween(h.pd, ymdNum(h)));
  let biggest = null;
  hs.forEach((h, i) => { if (!biggest || gains[i] > biggest.gain) biggest = { ...h, gain: round1(gains[i]) }; });
  const area = { small: 0, mid: 0, large: 0 };
  hs.forEach((h) => {
    const a = Number(h.ar);
    if (!Number.isFinite(a)) return;
    if (a <= 60) area.small += 1; else if (a <= 85) area.mid += 1; else area.large += 1;
  });
  const age = { newer: 0, older: 0, known: 0 };
  hs.forEach((h) => {
    const by = Number(h.by);
    if (!Number.isFinite(by) || by <= 0 || !year) return;
    age.known += 1;
    if (year - by <= 10) age.newer += 1;
    if (year - by > 30) age.older += 1;
  });
  const medGain = median(gains);
  return {
    n: hs.length,
    medianGain: medGain == null ? null : round1(medGain),
    within1: gains.filter((g) => g <= 1).length, // 이전 최고가보다 1% 이하로 넘은 것(사실상 보합)
    over10: gains.filter((g) => g >= 10).length,
    biggest,
    oldRecord1y: gapDays.filter((g) => g != null && g >= 365).length,
    oldRecord3y: gapDays.filter((g) => g != null && g >= 365 * 3).length,
    area,
    age,
  };
}

// 전체 묶음 — trades·highs·byRegion은 화면 필터를 거친 것을 넘겨도 된다.
// total: 그 범위의 실제 신고 수(trades는 리포트에 가격 상위 1500건까지만 있어 total보다 적을 수 있다 → partial).
// rent: { n, j, deposits } (그 범위의 새 전월세 신고 수·전세 수·전세 보증금 목록) 또는 null
export function dailyInsights({ trades, highs, byRegion, total, highCount, year, rent }) {
  const prices = (trades || []).map((t) => t.p);
  const medSale = median(prices);
  const partial = Number.isFinite(total) && prices.length < total;
  const out = {
    total: total ?? prices.length,
    highCount: highCount ?? (highs || []).length,
    highRatio: total ? round1(((highCount ?? (highs || []).length) / total) * 100) : null,
    sido: sidoHighRatio(byRegion),
    medianSale: medSale,
    medianSalePartial: partial,
    high: highStats(highs, year),
    highsPartial: Number.isFinite(highCount) && (highs || []).length < highCount,
    rent: null,
  };
  if (rent && rent.n > 0) {
    const medJ = median(rent.deposits);
    out.rent = {
      n: rent.n,
      jeonse: rent.j,
      wolse: rent.n - rent.j,
      jeonseShare: round1((rent.j / rent.n) * 100),
      medianJeonse: medJ,
      // 전세 중간값 ÷ 매매 중간값 — 서로 다른 집들이라 "전세가율"이 아니라 그날 신고분끼리의 비율(참고용)
      ratio: medJ != null && medSale ? round1((medJ / medSale) * 100) : null,
    };
  }
  return out;
}

// ── 전월세 일일 집계(크론 app/api/daily-rent-snapshot) ──
// 전월세 지문: 같은 단지·동·면적·층·계약일·보증금·월세면 같은 신고
export function rentFpOf(t) {
  const s = `${t.apt}|${t.dong}|${t.area}|${t.floor}|${t.year}${t.month}${t.day}|${t.deposit}|${t.monthlyRent}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
export function rentCountsOf(rents) {
  const c = {};
  (rents || []).forEach((t) => { const f = rentFpOf(t); c[f] = (c[f] || 0) + 1; });
  return c;
}
export function rentDiffNew(prevCounts, rents) {
  const left = { ...(prevCounts || {}) };
  const out = [];
  (rents || []).forEach((t) => {
    const f = rentFpOf(t);
    if (left[f] > 0) left[f] -= 1; else out.push(t);
  });
  return out;
}
// 지역 하나의 새 전월세 신고 요약 — { code, n, j, jd: [전세 보증금(만원)] }
export function rentRegionSummary(code, newRents) {
  const jd = [];
  let j = 0;
  (newRents || []).forEach((t) => {
    if (Number(t.monthlyRent) === 0 && Number(t.deposit) > 0) { j += 1; jd.push(Number(t.deposit)); }
  });
  return { code, n: (newRents || []).length, j, jd };
}
// 지역 요약들을 날짜 리포트로 합친다(다시 도는 크론이 빠진 지역만 더할 때도 같은 함수). 같은 지역은 새 값으로 바꾼다.
export function mergeRentReport(prev, date, regionSummaries, failed, baseline) {
  const map = new Map(((prev && prev.byRegion) || []).map((g) => [g.code, g]));
  (regionSummaries || []).forEach((g) => map.set(g.code, g));
  const byRegion = [...map.values()].sort((a, b) => b.n - a.n);
  const bySido = {};
  Object.entries(SIDO_PREFIX).forEach(([s, p]) => {
    const rows = byRegion.filter((g) => String(g.code).startsWith(p));
    bySido[s] = { n: rows.reduce((a, g) => a + g.n, 0), j: rows.reduce((a, g) => a + g.j, 0) };
  });
  return {
    date,
    total: byRegion.reduce((a, g) => a + g.n, 0),
    jeonse: byRegion.reduce((a, g) => a + g.j, 0),
    bySido,
    byRegion,
    failed: failed || [],
    baseline: [...new Set([...((prev && prev.baseline) || []), ...(baseline || [])])],
  };
}
// 화면 필터(시·도/지역)에 맞는 전월세 범위 — dailyInsights의 rent 인자로
export function rentScope(rentReport, sido, region) {
  if (!rentReport || !Array.isArray(rentReport.byRegion)) return null;
  const rows = rentReport.byRegion.filter((g) => {
    const c = String(g.code);
    if (region) return c === region;
    if (sido && SIDO_PREFIX[sido]) return c.startsWith(SIDO_PREFIX[sido]);
    return true;
  });
  return {
    n: rows.reduce((a, g) => a + (g.n || 0), 0),
    j: rows.reduce((a, g) => a + (g.j || 0), 0),
    deposits: rows.flatMap((g) => g.jd || []),
  };
}
