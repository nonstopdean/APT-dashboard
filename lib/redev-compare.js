// v334: 재개발 빌라(구역 안/밖) vs 아파트 비교 — 순수 함수. 테스트하기 쉽게 다른 lib는 molit-code만 쓴다.
import { molitParts } from './molit-code.js';

const PY = 3.305785; // ㎡ → 평

// 법정동 코드 10자리 + 지번("3740-9", "산 12-1") → PNU 19자리. 가려진 지번("2**")이나 이상한 값은 null.
export function pnuOf(dong10, jibun) {
  const m = String(jibun || '').trim().match(/^(산)?\s*(\d{1,4})(?:-(\d{1,4}))?$/);
  if (!/^\d{10}$/.test(String(dong10 || '')) || !m) return null;
  return `${dong10}${m[1] ? '2' : '1'}${m[2].padStart(4, '0')}${(m[3] || '0').padStart(4, '0')}`;
}

// v365: 이 고유번호가 그 시·군·구의 것인지(같은 이름의 구가 다른 도시에도 있다)
export const pnuInRegion = (pnu, code) => [String(code), ...molitParts(String(code)).map((p) => p.code)].some((h) => String(pnu || '').startsWith(h));

// 토지이용계획의 지역·지구 이름이 정비사업 구역인지. 시장정비구역·예정구역은 뺀다.
export function isRedevName(name) {
  const s = String(name || '').replace(/\s/g, '');
  if (/시장정비|예정구역/.test(s)) return false;
  return /정비구역|재개발구역|재건축구역|재정비촉진구역/.test(s);
}

// 브이월드 토지이용계획 줄들 → 이름 목록(중복 없이). '접합'(경계만 닿음)은 그 땅에 걸린 게 아니라서 뺀다.
export function landUseNames(rows) {
  const out = [];
  (rows || []).forEach((r) => {
    if (String(r?.cnflcAtNm || '').trim() === '접합') return;
    const n = String(r?.prposAreaDstrcCodeNm || '').trim();
    if (n && !out.includes(n)) out.push(n);
  });
  return out;
}

// 카카오 주소 검색 결과 → 법정동 코드 10자리. 다른 시·군·구나 이름이 다른 동은 쓰지 않는다.
export function dongCodeOf(documents, code, dong) {
  const want = String(dong || '').replace(/\s/g, '');
  const heads = molitParts(String(code)).map((p) => p.code); // v363: 개편된 지역은 법정동 코드도 새 것
  for (const d of Array.isArray(documents) ? documents : []) {
    const b = String(d?.address?.b_code || '');
    if (/^\d{10}$/.test(b) && heads.some((h) => b.startsWith(h)) && want && String(d?.address_name || '').replace(/\s/g, '').endsWith(want)) return b;
  }
  return null;
}

// 재개발과 방식이 다른 정비(옛 주거환경개선지구, 소규모주택정비, v338부터 도심 공공주택 복합지구)는 안팎 어느 쪽에도 넣지 않는다(실제 산성동 33건이 이 경우였다).
const OTHER = /주거환경개선|소규모주택정비|공공주택복합지구/;

// 이름 목록 → 'in' | 'out' | 'other' | 'unknown'. 자료를 못 받았거나 비었으면 '밖'으로 치지 않는다.
export function zoneStateOf(names) {
  if (!Array.isArray(names) || !names.length) return 'unknown';
  if (names.some(isRedevName)) return 'in';
  return names.some((n) => OTHER.test(String(n).replace(/\s/g, ''))) ? 'other' : 'out';
}

// v338: 지번 하나의 이름 목록 → 화면에 보여 줄 사실. use = 용도지역, permit = 토지거래허가구역, plan = 지구단위계획구역.
export function parcelFacts(names) {
  const list = Array.isArray(names) ? names : [];
  const flat = (n) => String(n).replace(/\s/g, '');
  return {
    state: zoneStateOf(list),
    redev: list.filter(isRedevName),
    other: list.filter((n) => OTHER.test(flat(n))),
    use: list.filter((n) => /(주거|상업|공업|녹지|관리)지역$/.test(flat(n))),
    permit: list.some((n) => /토지거래계약에관한허가구역|토지거래허가구역/.test(flat(n))),
    plan: list.some((n) => flat(n) === '지구단위계획구역'),
  };
}

export function median(arr) {
  const a = (arr || []).filter(Number.isFinite).sort((x, y) => x - y);
  if (!a.length) return null;
  const h = Math.floor(a.length / 2);
  return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
}

const perPy = (amount, area) => (amount > 0 && area > 0 ? amount / (area / PY) : null);
const ymAdd = (ym, n) => {
  const i = Math.floor(ym / 100) * 12 + (ym % 100) - 1 + n;
  return Math.floor(i / 12) * 100 + (i % 12) + 1;
};

// list: [{ amount 만원, area 전용㎡, landAr 대지지분㎡, date 'YYYYMMDD' }].
// 전용 평당가·대지지분 평당가 중간값, 신고가 끝난 달 기준 최근 6개월 vs 그 앞 6개월 전용 평당가 변화(양쪽 5건 이상).
export function groupStats(list, { completeYm, minHalf = 5 } = {}) {
  const rows = (list || []).filter((t) => t.amount > 0);
  const ymOf = (t) => Number(String(t.date).slice(0, 6));
  const from = ymAdd(completeYm, -5);
  const prevFrom = ymAdd(completeYm, -11);
  const recent = rows.filter((t) => ymOf(t) >= from && ymOf(t) <= completeYm);
  const prev = rows.filter((t) => ymOf(t) >= prevFrom && ymOf(t) < from);
  const a = median(recent.map((t) => perPy(t.amount, t.area)));
  const b = median(prev.map((t) => perPy(t.amount, t.area)));
  // v337: 거래된 집의 준공연도. 30년 넘은 비율은 준공연도를 아는 거래가 5건 이상일 때만.
  const years = rows.map((t) => Number(t.buildYear)).filter((y) => y > 1900);
  const nowY = Math.floor(completeYm / 100);
  return {
    n: rows.length,
    medAmount: median(rows.map((t) => t.amount)),
    medArea: median(rows.map((t) => t.area)),
    medPy: median(rows.map((t) => perPy(t.amount, t.area))),
    medLandAr: median(rows.map((t) => t.landAr).filter((x) => x > 0)),
    medLandPy: median(rows.map((t) => perPy(t.amount, t.landAr))),
    medYear: years.length ? Math.round(median(years)) : null,
    old30: years.length >= 5 ? years.filter((y) => nowY - y >= 30).length / years.length : null,
    nRecent: recent.length,
    nPrev: prev.length,
    chg: recent.length >= minHalf && prev.length >= minHalf && b > 0 ? a / b - 1 : null,
  };
}

// 동마다 구역 안/밖. 웃돈(prem) = 안 대지지분 평당가 ÷ 밖 − 1, 양쪽 minN건 이상일 때만.
export function dongGaps(list, { completeYm, minN = 5 } = {}) {
  const by = new Map();
  (list || []).forEach((t) => { if (!by.has(t.dong)) by.set(t.dong, []); by.get(t.dong).push(t); });
  return [...by.entries()].map(([dong, arr]) => {
    const inn = groupStats(arr.filter((t) => t.zone === 'in'), { completeYm });
    const out = groupStats(arr.filter((t) => t.zone === 'out'), { completeYm });
    const ok = inn.n >= minN && out.n >= minN && inn.medLandPy > 0 && out.medLandPy > 0;
    return { dong, n: arr.length, inn, out, unknown: arr.filter((t) => t.zone === 'unknown').length, prem: ok ? inn.medLandPy / out.medLandPy - 1 : null };
  }).sort((x, y) => y.inn.n - x.inn.n || y.n - x.n);
}

// 재개발 빌라를 사서 새 아파트에 들어갈 때까지 드는 돈(만원)과, 지금 신축을 바로 살 때와의 차이.
// buy 매수가, right 권리가액(감정가×비례율), unit 조합원 분양가, years 입주까지 햇수, rate 연 이자율(%), target 지금 신축 시세.
// 이자는 매수가 전액에 단순 이자(내 돈이어도 다른 데 못 쓰는 비용으로 본다). 분담금 이자·세금·이주비·월세 수입은 넣지 않는다.
export function redevCost({ buy, right, unit, years, rate, target }) {
  if (![buy, right, unit, years, rate].every((v) => Number.isFinite(v) && v >= 0) || !(buy > 0) || !(unit > 0)) return null;
  const premium = buy - right; // 권리가액보다 더 준 돈(프리미엄)
  const extra = unit - right; // 분담금(음수면 환급)
  const interest = buy * (rate / 100) * years;
  const total = buy + extra + interest;
  const hasTarget = Number.isFinite(target) && target > 0;
  return { premium, extra, interest, total, diff: hasTarget ? target - total : null, diffPct: hasTarget ? (target - total) / total : null };
}
