// v363: 2026년 7월 행정구역 개편 — 바깥 자료(카카오·부동산원·학교)는 새 이름으로 오고 사이트는 옛 지역 이름·코드를 쓴다.
// 받은 이름을 옛 이름으로 바꿔 읽는다. 국토부 코드는 lib/molit-code.js. (2026-12-31에 실제 응답으로 확인)
import { OLD_DONGGU } from './molit-code.js';

const GWANGJU = new Set(['동구', '서구', '남구', '북구', '광산구']);
// "전남광주통합특별시 동구 월남동 638" → "광주 동구 월남동 638", "인천 서해구 신현동 1" → "인천 서구 신현동 1"
export function toOldAddress(address) {
  const t = String(address || '').trim().split(/\s+/);
  if (/^전남광주/.test(t[0])) return [GWANGJU.has(t[1]) ? '광주' : '전남', ...t.slice(1)].join(' ');
  if (!/^인천/.test(t[0])) return String(address || '');
  if (t[1] === '서해구' || t[1] === '검단구') t[1] = '서구';
  else if (t[1] === '영종구') t[1] = '중구';
  else if (t[1] === '제물포구') t[1] = OLD_DONGGU.has(t[2]) ? '동구' : '중구';
  else return String(address);
  return t.join(' ');
}

// 부동산원 지역 이름 "전남광주>광주>동구" → "광주>동구"
export const oldRoneName = (full) => String(full || '').replace(/^전남광주>/, '');
// 옛 인천 구 → 지금 부동산원이 조사하는 구. 둘이면 평균을 쓰고 화면에 알린다.
const INCHEON = { 중구: ['제물포구', '영종구'], 동구: ['제물포구'], 서구: ['서해구', '검단구'] };
export const roneParts = (short, name) => (short === '인천' && INCHEON[name]) || null;
// 월간 평균 매매가격 표의 지역 번호(CLS_ID). 한 지역에 둘이면 평균
export const RONE_CLS_PARTS = { 28110: ['530099', '530100'], 28140: ['530099'], 28260: ['530101', '530102'] };
export const meanOf = (list) => { const v = list.filter((x) => typeof x === 'number' && Number.isFinite(x)); return v.length && v.length === list.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

// 학교 자료는 교육청 이름으로 찾는다
export const eduSido = (sido) => (sido === '광주광역시' || sido === '전라남도' ? '전남광주통합특별시' : sido);
export const isInSido = (address, sido) => (eduSido(sido) === sido ? true : toOldAddress(address).startsWith(sido === '광주광역시' ? '광주' : '전남'));

// v367: 사이트는 옛 이름으로 보이므로, 새 구 이름으로도 찾고 옆에 적어 준다. 없으면 빈 배열
const NEW_NAMES = { 28110: INCHEON.중구, 28140: INCHEON.동구, 28260: INCHEON.서구 };
export const newNamesOf = (code) => NEW_NAMES[code] || [];
// "서구" → "서구 (서해구·검단구)"
export const withNewName = (code, name) => (NEW_NAMES[code] ? `${name} (${NEW_NAMES[code].join('·')})` : name);
// 검색 글자 "전남광주통합특별시 동구" → "광주 동구", "전남광주 여수" → "전남 여수"
export const oldSidoQuery = (q) => String(q || '').replace(/전남광주(?:통합특별시|시)?\s*(?=(\S*))/, (m, next) => (/^(동구|서구|남구|북구|광산)/.test(next) ? '광주 ' : '전남 '));
