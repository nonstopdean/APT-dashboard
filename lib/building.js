// v337: 건축HUB 건축물대장 표제부(getBrTitleInfo) — 순수 함수. 테스트하기 쉽게 다른 lib를 import하지 않는다.

// 지번("3740-9", "산 12-1") → 대장 조회용 { plat, bun, ji }. 가려진 지번·이상한 값은 null.
export function lotOf(jibun) {
  const m = String(jibun || '').trim().match(/^(산)?\s*(\d{1,4})(?:-(\d{1,4}))?$/);
  if (!m) return null;
  return { plat: m[1] ? '1' : '0', bun: m[2].padStart(4, '0'), ji: (m[3] || '0').padStart(4, '0') };
}

const text = (v, n = 40) => { const s = String(v ?? '').trim(); return s ? s.slice(0, n) : null; };
const numOf = (v) => { const n = Number(String(v ?? '').trim()); return Number.isFinite(n) && n > 0 ? n : null; };

// 응답 본문(JSON 문자열) → { rows, total } 또는 { error: 코드 }. 오류 원문은 돌려주지 않는다.
export function parseTitle(body) {
  let j = null;
  try { j = JSON.parse(body); } catch (e) {
    const c = String(body || '').match(/<(?:returnReasonCode|resultCode)>\s*([A-Za-z0-9_]{1,20})\s*</);
    return { error: c ? `CODE_${c[1]}` : 'NOT_JSON' };
  }
  const code = String(j?.response?.header?.resultCode ?? '');
  if (!/^0+$/.test(code)) return { error: /^[A-Za-z0-9_]{1,20}$/.test(code) ? `CODE_${code}` : 'NO_CODE' };
  const it = j?.response?.body?.items?.item;
  const list = Array.isArray(it) ? it : it && typeof it === 'object' ? [it] : [];
  return { rows: list, total: Number(j?.response?.body?.totalCount) || 0 };
}

// 표제부 한 줄 → 화면에 쓸 값만. 사용승인일이 이상하면 null.
export function normalizeTitle(r) {
  const day = String(r?.useAprDay ?? '').trim();
  return {
    name: text(r?.bldNm), dongNm: text(r?.dongNm, 20),
    main: String(r?.mainAtchGbCd ?? '').trim() !== '1', // 1 = 부속건축물(창고 등)
    purpose: text(r?.mainPurpsCdNm), purposeEtc: text(r?.etcPurps, 80), structure: text(r?.strctCdNm),
    approved: /^(19|20)\d{2}(0[1-9]|1[0-2])\d{2}$/.test(day) ? day : null,
    floors: numOf(r?.grndFlrCnt), under: numOf(r?.ugrndFlrCnt),
    homes: numOf(r?.hhldCnt), families: numOf(r?.fmlyCnt), units: numOf(r?.hoCnt),
    landArea: numOf(r?.platArea), totalArea: numOf(r?.totArea),
  };
}

// 사용승인일부터 오늘(YYYYMMDD)까지 꽉 찬 햇수
export function ageYears(approved, today) {
  if (!approved || !today) return null;
  const a = Number(approved); const t = Number(today);
  return t >= a ? Math.floor((t - a) / 10000) : null;
}

// 근린생활시설(상가·사무소)로 허가받은 부분이 섞였는지
export function hasShop(purpose) {
  return /근린생활/.test(String(purpose || '').replace(/\s/g, ''));
}

// 주된 용도가 집이 아닌지(근린생활시설로 허가받아 집처럼 쓰는 "근생빌라" 확인용). 용도를 모르면 null.
export function isNotHome(purpose) {
  const s = String(purpose || '').replace(/\s/g, '');
  if (!s) return null;
  return !/주택|아파트/.test(s);
}
