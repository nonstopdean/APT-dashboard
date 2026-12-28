// 브이월드(VWorld) API — 주소를 PNU(19자리 고유번호)로 변환한 뒤, 그 번호로 공동주택 공시가격을 조회한다.

// v221: 예전엔 res.json()이 실패하면(브이월드가 JSON이 아닌 오류 페이지를 줄 때) 원인 없이 500 "불러오지 못했습니다"만 남았다.
// 응답 상태와 브이월드 오류 코드만(키·주소는 빼고) 한국어 문장으로 올려서 화면·로그에서 원인을 알 수 있게 한다.
async function readJson(res, label) {
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { json = null; }
  if (!json || typeof json !== 'object') {
    const kind = /<html|<!doctype/i.test(text) ? '웹페이지' : /^\s*</.test(text) ? 'XML' : '알 수 없는 형식';
    throw new Error(`브이월드 ${label} 응답을 읽지 못했어요 (HTTP ${res.status}, ${kind})`);
  }
  return json;
}

// 연결 자체가 실패하면(예외) 원인 코드를 한국어 분류로만 바꿔 올린다(영문 원문에는 주소가 섞일 수 있다).
async function vfetch(url, label) {
  try {
    return await fetch(url);
  } catch (e) {
    const code = String((e && e.cause && e.cause.code) || (e && e.code) || '');
    const kind = /TIMEOUT|ETIMEDOUT/.test(code) ? '시간 초과'
      : /ECONNRESET|UND_ERR_SOCKET/.test(code) ? '연결 끊김'
        : /ECONNREFUSED/.test(code) ? '연결 거부'
          : /ENOTFOUND|EAI_AGAIN/.test(code) ? '주소 찾기 실패' : '네트워크 오류';
    throw new Error(`브이월드 ${label} 서버에 연결하지 못했어요 (${kind})`);
  }
}

// 브이월드 오류 응답에서 대문자 오류 코드만 꺼낸다(설명 문장에는 요청 값이 섞일 수 있어 쓰지 않는다).
function vworldErrorCode(json) {
  const err = json?.response?.error || json?.error || json?.response?.result?.error;
  const code = err && (err.code || err.errorCode);
  if (typeof code === 'string' && /^[A-Z0-9_]{2,40}$/.test(code)) return code;
  if (json?.response?.status === 'ERROR') return 'ERROR';
  return null;
}

export async function searchPnu(vworldKey, addressQuery) {
  const url = `https://api.vworld.kr/req/search`
    + `?service=search&request=search&version=2.0&crs=EPSG:900913`
    + `&size=5&page=1&query=${encodeURIComponent(addressQuery)}`
    + `&type=address&category=parcel&format=json&errorformat=json&key=${encodeURIComponent(vworldKey)}`;
  const res = await vfetch(url, '주소 검색');
  const json = await readJson(res, '주소 검색');
  const code = vworldErrorCode(json);
  if (code) throw new Error(`브이월드 주소 검색 오류 (${code})`);
  const items = json?.response?.result?.items || json?.result?.items;
  const pnu = items?.[0]?.id;
  return pnu || null;
}

// v258: 공시가격 응답의 맨 위 이름이 문서·버전마다 달라(aptHousingPriceAttr / apartHousingPrices 등)
// field 배열을 가진 첫 객체를 찾는다. 한 건이면 배열이 아니라 객체로 오기도 한다.
export function findFields(json) {
  if (!json || typeof json !== 'object') return [];
  const pick = (f) => (Array.isArray(f) ? f : f && typeof f === 'object' ? [f] : null);
  const direct = pick(json.field);
  if (direct) return direct;
  for (const v of Object.values(json)) {
    if (v && typeof v === 'object') {
      const got = pick(v.field);
      if (got) return got;
    }
  }
  return [];
}

// v258: 결과가 비었을 때 원인을 볼 수 있게 "모양"만 요약(키 이름, 대문자·숫자 결과 코드, 건수). 값·문장은 넣지 않는다.
export function shapeOf(json) {
  if (!json || typeof json !== 'object') return { keys: [] };
  const keys = Object.keys(json).slice(0, 8);
  let code = null; let total = null;
  for (const v of [json, ...Object.values(json)]) {
    if (!v || typeof v !== 'object') continue;
    const c = v.resultCode ?? v.result_code;
    if (code == null && c != null && /^[A-Za-z0-9_-]{1,40}$/.test(String(c))) code = String(c);
    const t = v.totalCount ?? v.total_count;
    if (total == null && t != null && /^\d{1,9}$/.test(String(t))) total = Number(t);
  }
  return { keys, code, total };
}

const toRows = (fields) => fields.map((f) => ({
  complexName: f.aphusNm,
  dong: f.dongNm,
  ho: f.hoNm,
  area: parseFloat(f.prvuseAr),
  price: parseInt(f.pblntfPc, 10), // 원 단위
  year: f.stdrYear,
})).filter((r) => Number.isFinite(r.price) && r.price > 0);

async function queryApartHousingPrice(vworldKey, pnu, { dongNm, hoNm, stdrYear, numOfRows = 100, domain = 'vworld' } = {}) {
  const params = new URLSearchParams({
    key: vworldKey,
    domain,
    pnu,
    format: 'json',
    numOfRows: String(numOfRows),
    pageNo: '1',
  });
  if (stdrYear) params.set('stdrYear', String(stdrYear));
  if (dongNm) params.set('dongNm', dongNm);
  if (hoNm) params.set('hoNm', hoNm);
  const url = `https://api.vworld.kr/ned/data/getApartHousingPriceAttr?${params.toString()}`;
  const res = await vfetch(url, '공시가격');
  const json = await readJson(res, '공시가격');
  const code = vworldErrorCode(json);
  if (code) throw new Error(`브이월드 공시가격 오류 (${code})`);
  return { rows: toRows(findFields(json)), shape: shapeOf(json) };
}

// v258: 올해 → 작년 순으로 찾고, 동 이름이 안 맞으면(예: "101" vs "101동") 동 없이 다시 찾는다.
// 돌려주는 값 { rows, diag } — rows가 비면 diag(응답 모양 요약)로 원인을 본다.
// v258b: 공시가격(NED) API는 키를 발급할 때 등록한 서비스 주소를 domain으로 보내야 한다(아니면 INCORRECT_KEY).
// 주소 검색 API는 domain 없이도 되는데 NED만 막혀서, 후보(domains)를 차례로 써 보고 처음 통과한 것을 기억한다.
let goodDomain = null;
export async function fetchApartHousingPrice(vworldKey, pnu, dongNm, hoNm, domains = ['vworld']) {
  const kstYear = new Date(Date.now() + 9 * 3600 * 1000).getUTCFullYear();
  const tries = [];
  const cands = [...new Set([goodDomain, ...domains].filter(Boolean))];
  let domain = cands[0];
  // 먼저 domain만 맞춘다. 기억한 값이 없으면 v259: 후보를 한꺼번에 물어보고(예전엔 하나씩이라 첫 조회가 13초) 앞 순서로 고른다.
  if (!goodDomain || cands[0] !== goodDomain) {
    const probes = await Promise.all(cands.map((d) => queryApartHousingPrice(vworldKey, pnu, { hoNm, stdrYear: kstYear, domain: d, numOfRows: 1 })
      .catch(() => ({ rows: [], shape: { code: 'FAIL' } }))));
    probes.forEach((p, i) => tries.push({ step: 'domain', d: i, n: p.rows.length, ...p.shape }));
    const ok = probes.findIndex((p) => p.shape.code !== 'INCORRECT_KEY' && p.shape.code !== 'FAIL');
    if (ok < 0) return { rows: [], diag: tries };
    domain = cands[ok]; goodDomain = cands[ok];
  }
  const dongs = dongNm ? [dongNm, /동$/.test(dongNm) ? dongNm.replace(/동$/, '') : `${dongNm}동`, null] : [null];
  for (const year of [kstYear, kstYear - 1]) {
    for (const d of dongs) {
      // eslint-disable-next-line no-await-in-loop
      const { rows, shape } = await queryApartHousingPrice(vworldKey, pnu, { dongNm: d || undefined, hoNm, stdrYear: year, domain });
      tries.push({ year, dong: d ? 'y' : 'n', n: rows.length, ...shape });
      if (rows.length) return { rows, diag: null };
    }
  }
  return { rows: [], diag: tries.slice(0, 10) };
}

// v334: 지번(PNU) 하나의 토지이용계획(용도지역·정비구역 등 지역·지구 이름). { rows, code } — code는 결과가 없을 때 원인 코드만.
// domain은 공시가격과 같은 규칙(키를 발급할 때 등록한 서비스 주소)이라 통과한 값을 goodDomain으로 같이 쓴다.
export async function fetchLandUse(vworldKey, pnu, domains = ['vworld']) {
  const cands = goodDomain ? [goodDomain] : [...new Set(domains.filter(Boolean))];
  let code = null;
  for (const domain of cands) {
    const params = new URLSearchParams({ key: vworldKey, domain, pnu, format: 'json', numOfRows: '100', pageNo: '1' });
    // eslint-disable-next-line no-await-in-loop
    const res = await vfetch(`https://api.vworld.kr/ned/data/getLandUseAttr?${params.toString()}`, '토지이용계획');
    // eslint-disable-next-line no-await-in-loop
    const json = await readJson(res, '토지이용계획');
    const rows = findFields(json);
    code = vworldErrorCode(json) || shapeOf(json).code;
    if (rows.length) { goodDomain = domain; return { rows, code: null }; }
    if (code !== 'INCORRECT_KEY') return { rows: [], code };
  }
  return { rows: [], code };
}
