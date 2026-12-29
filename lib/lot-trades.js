// v351: 같은 건물(지번)의 지난 빌라 실거래. 순수 함수(테스트하려고 import에 .js를 붙인다).
import { lotOf } from './building.js';

const sameLot = (a, b) => { const x = lotOf(a); const y = lotOf(b); return !!x && !!y && x.plat === y.plat && x.bun === y.bun && x.ji === y.ji; };

// 한 구의 빌라 거래(normalizeHouse 모양) → 그 지번 거래만, 최근 것부터. 해제된 거래는 빼고 직거래·지분 거래는 표시만 한다.
export function tradesOfLot(list, dong, jibun) {
  return (list || []).filter((t) => t.dong === dong && t.amount > 0 && t.date && !t.cancelled && sameLot(t.jibun, jibun))
    .map((t) => ({ date: t.date, amount: t.amount, area: t.area, landAr: t.landAr ?? null, floor: t.floor ?? null, ...(t.direct ? { direct: true } : {}), ...(t.share ? { share: true } : {}) }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);
}

const near = (a, b) => Math.abs(a - b) <= 0.5; // 같은 면적으로 볼 차이(㎡). 대장 61.6 ↔ 거래 61.595

// 전용면적이 같은 거래. last = 마지막 시장 거래(직거래·지분 제외), land = 대지지분이 모두 같을 때만 그 값
export function sameArea(trades, area) {
  const a = Number(area);
  const rows = a > 0 ? (trades || []).filter((t) => t.area > 0 && near(t.area, a)) : [];
  const lands = rows.filter((t) => t.landAr > 0 && !t.share).map((t) => t.landAr);
  const one = lands.length > 0 && Math.max(...lands) - Math.min(...lands) <= 0.05;
  return { rows, last: rows.find((t) => !t.direct && !t.share) || null, land: one ? lands[0] : null };
}
