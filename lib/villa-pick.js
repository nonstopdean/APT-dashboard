// v366: 「매수 추천」의 재개발 빌라 칸. 정비구역 안에서 최근 팔린 빌라 중 같은 조건(현금·소득·집 수)으로 살 수 있던 것만 고른다.
// 점수는 매기지 않는다(아파트와 기준이 다르고, 권리가액·분담금을 모르면 좋고 나쁨을 가를 수 없다). 금액은 만원.
import { costsAt, maxPrice } from './buy-pick.js';

// 구역 안/밖을 이미 나눠 둔 곳만(다른 곳은 지번을 새로 많이 물어야 해서 브이월드에 부담이 된다)
export const VILLA_AREAS = [{ code: '41131', label: '성남 수정구' }, { code: '41133', label: '성남 중원구' }];
export const VILLA_PLACE = { metro: true, adjusted: true };
export const villaAreas = (q) => VILLA_AREAS.filter((a) => (q.codes?.length ? q.codes.includes(a.code) : !q.sidos?.length || q.sidos.includes('경기')));

// 이 달 포함 6개월 전 1일(yyyymmdd)
export function sinceOf(now) {
  const i = Math.floor(now / 100) * 12 + (now % 100) - 1 - 5;
  return `${Math.floor(i / 12)}${String((i % 12) + 1).padStart(2, '0')}01`;
}
// 대지지분이 전용면적의 1.5배를 넘으면 건물 전체 땅이 적힌 것으로 보고 믿지 않는다
const landOf = (t) => (t.landAr > 0 && t.landAr <= t.area * 1.5 ? t.landAr : null);

// list: /api/redev-compare의 recentIn. 같은 지번·면적은 가장 최근 거래만.
export function pickVillas(list, q, { now, place = VILLA_PLACE } = {}) {
  const since = sinceOf(now); const seen = new Set();
  const rows = (list || []).filter((t) => t.amount > 0 && t.area > 0 && String(t.date) >= since)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const fit = [];
  rows.forEach((t) => {
    if (!(t.amount <= maxPrice(t.area, q, place, false))) return;
    const k = `${t.dong}|${t.jibun}|${Math.round(t.area)}`; if (seen.has(k)) return; seen.add(k);
    const cost = costsAt(t.amount, t.area, q, place, false); const land = landOf(t);
    fit.push({ ...t, key: k, cost, left: q.cash - cost.need, land, landPy: land ? t.amount / (land / 3.305785) : null });
  });
  return { n: rows.length, since, from: rows.length ? rows[rows.length - 1].date : null, fit, min: rows.length ? Math.min(...rows.map((t) => t.amount)) : null };
}
