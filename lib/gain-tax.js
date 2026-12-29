// v346: 나중에 팔 때 내는 양도소득세 어림값(개인, 주택). 다른 lib를 import하지 않는다.
// 전제: 2029년 이후에 팔고 3년 이상 보유. 금액은 만원, 지방소득세 10% 포함.
// 근거(2026-12-29에 국가법령정보센터 원문 확인): 소득세법 제22151호(2026.12.22 공포) 55조①(세율), 89조①3(12억까지 비과세),
// 95조②⑤(장기거주 소득공제 표 1·2의 '2029.1.1 이후', 한도 10억), 103조①(기본공제), 104조⑦(조정대상지역 다주택 중과),
// 시행령 154조①(보유 2년, 살 때 조정대상지역이면 거주 2년)·159조의4·160조. 95조 개정은 2028.1.1 이후 파는 것부터다(부칙 1조1·11조).
export const GAIN_AS_OF = '2026.12.29';
const FREE = 120000; // 12억

const STEPS = [[100000, 0.45], [50000, 0.42], [30000, 0.4], [15000, 0.38], [8800, 0.35], [5000, 0.24], [1400, 0.15], [0, 0.06]];
export function incomeTax(base) {
  let left = Math.max(0, base); let tax = 0;
  STEPS.forEach(([from, rate]) => { if (left > from) { tax += (left - from) * rate; left = from; } });
  return tax;
}

// 거주기간별 공제율. one = 팔 때 1세대 1주택(거주 2년 이상): 해마다 8%·최대 80%, 그 밖: 해마다 2%·최대 30%.
export function liveRate(live, one) {
  const y = Math.floor(live);
  return y < 2 ? 0 : one ? Math.min(y * 8, 80) / 100 : Math.min(y * 2, 30) / 100;
}

// sell 팔 값, cost 산 값+분담금+취득세·중개비, count 팔 때 우리 세대 집 수(이 집 포함), live 이 집에 산 햇수,
// adjusted 조정대상지역(살 때와 팔 때 모두 같다고 본다).
export function gainTax({ sell, cost, count, live, adjusted }) {
  if (!(sell > 0) || !(cost > 0) || !(count >= 1) || !(live >= 0)) return null;
  const gain = sell - cost;
  if (gain <= 0) return { kind: 'loss', gain, rate: 0, extra: 0, total: 0 };
  const one = count === 1;
  const free = one && (live >= 2 || !adjusted);
  if (free && sell <= FREE) return { kind: 'free', gain, rate: 0, extra: 0, total: 0 };
  const part = free ? gain * (sell - FREE) / sell : gain;
  const extra = adjusted && !one ? (count === 2 ? 0.2 : 0.3) : 0;
  const rate = extra ? 0 : liveRate(live, one);
  const income = part - Math.min(part * rate, 100000);
  const base = Math.max(0, income - (one && live >= 10 && sell <= 300000 ? 2500 : 250));
  return { kind: extra ? 'heavy' : free ? 'over' : 'full', gain, rate, extra, total: (incomeTax(base) + base * extra) * 1.1 };
}
