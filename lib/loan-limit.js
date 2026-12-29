// v347: 집을 살 때 은행 주택담보대출 한도(어림). 순수 함수, 금액은 만원.
// 근거(2026-12-29 확인)
// - 은행업감독규정 별표6(금융위 고시 제2026-52호 시행본): 기본 70%·규제지역 50%, 생애최초 80%(6억까지), 집 있는 세대가 비규제지역에서 더 살 때 60%, DSR 40%. 감독원장이 10%p 안에서 조정 가능(29조의2②).
// - 2025.6.27 대책(정책브리핑 148945077): 수도권·규제지역 최대 6억, 생애최초 70%, 집이 있으면 대출 금지(6개월 안에 팔면 무주택과 같음), 6개월 안 전입, 만기 30년.
// - 2025.10.15 대책(정책브리핑 148950959, 금융위 카드뉴스 2914): 규제지역 40%, 집값 15억 초과 4억·25억 초과 2억, 수도권·규제지역 스트레스 금리 3%.
// - 2026.8.13 대책(금융위 카드뉴스 3374): 위 비율과 금액 상한 유지.
export const LOAN_AS_OF = '2026.12.29';
const DSR = 0.4;
const YEARS = 30;

// 집값(만원) → 수도권·규제지역 금액 상한
export const loanCap = (price) => (price <= 150000 ? 60000 : price <= 250000 ? 40000 : 20000);

// 매달 같은 돈을 갚을 때(원리금균등) 1년에 yearly만큼 갚으면 빌릴 수 있는 원금. ratePct는 연 %.
export function principalOf(yearly, ratePct, years = YEARS) {
  if (!(yearly > 0) || !(ratePct >= 0)) return 0;
  const n = years * 12; const m = ratePct / 1200;
  return (yearly / 12) * (m === 0 ? n : (1 - (1 + m) ** -n) / m);
}

// 빌린 돈(만원) → 매달 갚을 돈(30년 원리금균등, 만원). 금리를 모르면 null.
export function monthlyOf(loan, ratePct, years = YEARS) {
  const one = principalOf(12, ratePct, years); // 매달 1만원씩 갚을 때 빌릴 수 있는 돈
  return loan > 0 && one > 0 ? loan / one : null;
}

// owned: 지금 가진 집 수, first: 생애최초, temp: 지금 집을 곧 팔 예정, deposit: 이어받을 전세 보증금,
// income·debt: 연소득·다른 대출의 1년 원리금(소득이 없으면 DSR은 계산하지 않음), rate: 대출 금리(%).
// by: 한도를 정한 것 'owned'(집이 있어 금지) | 'ltv' | 'cap' | 'dsr'
export function loanLimit({ price, metro, adjusted, owned = 0, first = false, temp = false, deposit = 0, income = NaN, debt = 0, rate = NaN }) {
  if (!(price > 0)) return null;
  const strict = !!(metro || adjusted); // 수도권 또는 규제지역
  const none = owned === 0 || (strict && owned === 1 && temp);
  if (strict && !none) return { max: 0, ltv: 0, by: 'owned', strict, ltvMax: 0, cap: null, dsrMax: null };
  const base = !none ? 0.6 : adjusted ? 0.4 : 0.7;
  const cap = strict ? loanCap(price) : Infinity;
  const pick = (ltv, c) => ({ ltv, cap: c, ltvMax: Math.max(0, price * ltv - deposit) });
  let r = pick(base, cap);
  if (owned === 0 && first) {
    const f = pick(strict ? 0.7 : 0.8, Math.min(cap, 60000));
    if (Math.min(f.ltvMax, f.cap) > Math.min(r.ltvMax, r.cap)) r = f; // 비싼 지방 집은 일반 70%가 더 클 수 있다
  }
  const dsrMax = income > 0 && rate >= 0 ? principalOf(income * DSR - (debt > 0 ? debt : 0), rate + (strict ? 3 : 0.75)) : null;
  let max = r.ltvMax; let by = 'ltv';
  if (r.cap < max) { max = r.cap; by = 'cap'; }
  if (dsrMax != null && dsrMax < max) { max = dsrMax; by = 'dsr'; }
  return { max, ltv: r.ltv, by, strict, ltvMax: r.ltvMax, cap: Number.isFinite(r.cap) ? r.cap : null, dsrMax };
}
