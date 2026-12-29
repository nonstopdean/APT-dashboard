// v344: 집을 살 때 내는 취득세 어림값(개인·유상매매). 다른 lib를 import하지 않는다.
// 근거(2026-12-29에 국가법령정보센터 원문 확인): 지방세법 11조①7나·8(표준세율), 13조의2①2·3(중과), 151조①1(지방교육세),
// 지방세특례제한법 36조의3(생애최초, 2028.12.31까지), 농어촌특별세법 4조11·5조①6. 세율이 바뀌면 이 파일과 TAX_AS_OF를 같이 고친다.
export const TAX_AS_OF = '2026.12.29';
const EOK = 10000; // 만원

export const isMetro = (code) => /^(11|28|41)/.test(String(code || ''));

// 1주택 등 표준세율: 6억까지 1%, 9억 초과 3%, 그 사이는 (억 × 2/3 − 3)%를 소수 넷째 자리까지(예: 7억 0.0167)
export function baseRate(price) {
  if (price <= 6 * EOK) return 0.01;
  if (price > 9 * EOK) return 0.03;
  return Math.round(((price / EOK) * 2 / 3 - 3) * 100) / 10000;
}

// price 만원, area 전용㎡(모르면 NaN → 85㎡ 이하로 본다), apt 아파트인지, owned 지금 세대가 가진 집 수(입주권·분양권 포함),
// first 생애최초, temp 일시적 2주택, gone 이미 철거돼 땅(입주권)으로 사는 것. 금액은 만원.
export function acqTax({ price, area, apt, owned, first, temp, gone, adjusted, metro }) {
  if (!(price > 0) || !(owned >= 0)) return null;
  const big = area > 85;
  const done = (kind, rate, edu, agri, cut = 0) => {
    const full = price * rate;
    const acq = Math.max(0, full - cut);
    const e = price * edu * (acq / full); // 감면받은 만큼 지방교육세도 같은 비율로 준다
    const g = price * agri;
    return { kind, rate, acq, edu: e, agri: g, cut: full - acq, total: acq + e + g };
  };
  if (gone) return done('land', 0.04, 0.004, 0.002);
  const n = owned + 1;
  const heavy = adjusted ? (n >= 3 ? 0.12 : n === 2 && !temp ? 0.08 : 0) : (n >= 4 ? 0.12 : n === 3 ? 0.08 : 0);
  if (heavy) return done('heavy', heavy, 0.004, big ? (heavy === 0.12 ? 0.01 : 0.006) : 0);
  const rate = baseRate(price);
  let cut = 0;
  if (first && n === 1 && price <= 12 * EOK) cut = !apt && area <= 60 && price <= (metro ? 6 : 3) * EOK ? 300 : 200;
  return done(cut ? 'first' : 'base', rate, rate * 0.1, big ? 0.002 : 0, cut);
}

// v345: 재개발 새 집이 다 지어졌을 때(입주) 취득세. 조합원은 건물을 '원시취득'(지방세법 7조⑯·11조①3, 2.8%) + 지방교육세 0.16%.
// build = 새 집 건물값(공사비 몫, 만원). 59·84㎡만 다뤄서 농특세는 없다. 땅이 늘어난 경우의 땅 취득세는 넣지 않았다.
// 감면(지방세특례제한법 74조⑤3)은 정비구역 지정 고시일에 이미 주인이던 사람만 받아서 여기서는 빼지 않는다.
export const moveInTax = (build) => (build > 0 ? build * 0.0296 : null);

// v345: 집 매매 중개비 상한 + 부가세 10%(만원). 서울·경기 조례 같은 값(서울 부동산정보광장·수원시 요율표, 2026-12-29 확인).
export function brokerFee(price) {
  if (!(price > 0)) return null;
  const fee = price < 5000 ? Math.min(price * 0.006, 25) : price < 20000 ? Math.min(price * 0.005, 80)
    : price * (price < 90000 ? 0.004 : price < 120000 ? 0.005 : price < 150000 ? 0.006 : 0.007);
  return fee * 1.1;
}
