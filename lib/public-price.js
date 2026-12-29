// v354: 빌라 호수별 공시가격(/api/gongsi, 브이월드) 정리와 권리가액 어림. 순수 함수.
// 같은 호수가 세 번씩 온다(2026-12-29 실제 응답) → 하나로. 금액은 원 → 만원.
export function unitPrices(rows) {
  const by = new Map();
  (rows || []).forEach((r) => {
    const ho = String(r?.ho || '').trim();
    if (!ho || !(Number(r.price) > 0)) return;
    const dong = String(r.dong || '').trim();
    const k = `${dong}|${ho}`;
    if (!by.has(k)) by.set(k, { dong, ho, area: Number(r.area) > 0 ? Number(r.area) : null, price: Math.round(Number(r.price) / 10000), year: String(r.year || '') });
  });
  const order = (u) => { const k = hoKey(u.ho); return k ? (k.low ? -1000 + k.n : k.n) : 1e6; };
  return [...by.values()].sort((a, b) => a.dong.localeCompare(b.dong) || order(a) - order(b));
}
// '지층02' · '지하2호' · 'B02' → { low: true, n: 2 }, '302' → { low: false, n: 302 }
export function hoKey(ho) {
  const m = String(ho || '').match(/(\d+)\D*$/);
  return m ? { low: /지|비|B/i.test(ho), n: Number(m[1]) } : null;
}
// 건축물대장에서 고른 호수와 같은 집. 동 이름은 두 자료가 달라서 호수 + 면적(±0.5㎡)으로 찾고, 하나일 때만 쓴다.
export function matchUnit(list, hosu) {
  const k = hoKey(hosu?.ho);
  if (!k) return null;
  const hit = (list || []).filter((u) => { const j = hoKey(u.ho); return j && j.low === k.low && j.n === k.n && (!hosu.area || !u.area || Math.abs(hosu.area - u.area) <= 0.5); });
  return hit.length === 1 ? hit[0] : null;
}
// 공시가격의 몇 배로 볼지는 구역마다 달라 정해진 값이 없다 → 예로 든 숫자.
export const GUESS_TIMES = ['1', '1.3', '1.6'];
export const guessRight = (pub, m) => String(Number(((pub * Number(m)) / 10000).toFixed(3))); // 억 글자
