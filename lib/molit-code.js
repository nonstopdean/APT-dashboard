// v359: 2026년 7월 행정구역 개편 뒤 국토부 실거래는 새 지역 코드로만 나온다(예전 달까지 옮겨 놓아 옛 코드는 전부 0건).
// 사이트의 지역 목록·지도 경계·저장 좌표는 옛 코드를 쓰므로, 국토부에 물을 때만 새 코드로 바꾼다.
// 2026-12-31에 새 코드마다 실제 거래의 동 이름으로 확인(함평 12820 포함). 다른 lib를 import하지 않는다.
const ONE = {
  // 광주
  29110: '12210', 29140: '12240', 29155: '12270', 29170: '12300', 29200: '12330',
  // 전남
  46110: '12110', 46130: '12130', 46150: '12150', 46170: '12170', 46230: '12190', 46710: '12710', 46720: '12720', 46730: '12730',
  46770: '12740', 46780: '12750', 46790: '12760', 46800: '12770', 46810: '12780', 46820: '12790', 46830: '12800', 46840: '12810',
  46860: '12820', 46870: '12830', 46880: '12840', 46890: '12850', 46900: '12860', 46910: '12870',
};
// 인천: 중구(내륙)+동구 → 제물포구 28125, 중구(영종) → 영종구 28155, 서구 → 서해구 28275 + 검단구 28290
export const OLD_DONGGU = new Set(['만석동', '화수동', '송현동', '화평동', '창영동', '금곡동', '송림동']);
const inDonggu = (t) => OLD_DONGGU.has(String(t.dong || '').trim());
const SPLIT = {
  28110: [{ code: '28125', keep: (t) => !inDonggu(t) }, { code: '28155' }],
  28140: [{ code: '28125', keep: inDonggu }],
  28260: [{ code: '28275' }, { code: '28290' }],
};
export const RECODED_SPLIT = Object.keys(SPLIT);

export const molitParts = (code) => SPLIT[code] || [{ code: ONE[code] || String(code) }];

// fetchOne(국토부 코드) → 거래 배열. 나뉜 곳은 차례로 받아 합친다.
export async function eachMolitCode(code, fetchOne) {
  const out = [];
  for (const p of molitParts(code)) {
    // eslint-disable-next-line no-await-in-loop
    const rows = await fetchOne(p.code);
    out.push(...(p.keep ? rows.filter(p.keep) : rows));
  }
  return out;
}

// 매일 비교용 저장본이 "옛 코드라 비어 있던 것"인지 — 갑자기 많이 나오면 새 신고가 아니라 기준을 다시 잡아야 한다
export const isRecodedBaseline = (code, prevCounts, n) => code in SPLIT && !Object.keys(prevCounts || {}).length && n > 0;
