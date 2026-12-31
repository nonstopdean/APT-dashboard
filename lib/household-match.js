// v361: 단지 식별정보(세대수) 주소 읽기와 단지 찾기. HomeClient에 있던 매칭을 옮겨 「매수 추천」과 같이 쓴다. 순수 함수.
import { normalizeComplexName } from './complex-match.js';

// "역삼1동" → "역삼동"(lib/dong-geo.js normalizeDongName과 같은 규칙, 그쪽은 브라우저용이라 여기 따로 둔다)
const dongKey = (d) => String(d || '').trim().replace(/(\d+)동$/, '동').replace(/제(\d+)동$/, '동');
const SIDO_OLD = { 강원특별자치도: '강원도', 전북특별자치도: '전라북도' };

// 찾을 주소 앞부분. "수원시 장안구"는 자료에 "수원장안구"·"수원시 장안구"·"수원시 정자동" 중 어떻게 적혔는지 몰라 "수원"으로 넓게 찾고 주소로 고른다.
export function addressPrefixes(sido, name) {
  const [city, gu] = name.split(' ');
  const tail = gu ? city.replace(/시$/, '') : name;
  return [sido, SIDO_OLD[sido]].filter(Boolean).map((s) => `${s} ${tail}`);
}
// 그 구 주소면 동(읍·면) 이름, 아니면 null
export function dongOfAddress(address, sido, name) {
  const t = String(address || '').trim().split(/\s+/);
  if (t[0] !== sido && t[0] !== SIDO_OLD[sido]) return null;
  const [city, gu] = name.split(' ');
  if (!gu) return t[1] === name ? t[2] || null : null;
  if (t[1] === `${city}${gu}` || t[1] === `${city.replace(/시$/, '')}${gu}`) return t[2] || null;
  if (t[1] !== city) return null;
  if (t[2] === gu) return t[3] || null;
  return t[2] && !/구$/.test(t[2]) ? t[2] : null; // 구 없이 적힌 주소는 동 이름으로만 맞춘다
}

// rows: [[동, 세대수, 연도, "이름1|이름2"]] → 동마다 묶기
export function indexHouseholds(rows) {
  const idx = new Map();
  (rows || []).forEach(([d, h, , names]) => {
    const k = dongKey(d);
    if (!idx.has(k)) idx.set(k, []);
    idx.get(k).push({ h, names: String(names).split('|').map(normalizeComplexName) });
  });
  return idx;
}
// 세대수 | null(못 찾음). v213: 같은 동에 후보가 여럿이면 모른다고 본다.
export function findHouseholds(idx, dong, apt) {
  // 읍·면은 자료가 "봉담읍", 실거래가 "봉담읍 와우리"라 앞 낱말로도 찾는다
  const list = idx.get(dongKey(dong)) || idx.get(dongKey(String(dong || '').split(' ')[0])) || [];
  const n = normalizeComplexName(apt);
  if (!n) return null;
  const primary = list.filter((r) => r.names[0] === n);
  if (primary.length === 1) return primary[0].h;
  const exact = list.filter((r) => r.names.includes(n));
  if (exact.length === 1) return exact[0].h;
  if (exact.length > 1) return null;
  const partial = list.filter((r) => r.names.some((x) => x.length >= 2 && (x.includes(n) || n.includes(x))));
  return partial.length === 1 ? partial[0].h : null;
}
