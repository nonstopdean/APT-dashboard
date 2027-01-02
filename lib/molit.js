import { pickPlace } from './geocode-pick';
import { XMLParser } from 'fast-xml-parser';
import { revalidateTag } from 'next/cache';
import { supplyPyeong } from './pyeong';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { eachMolitCode } from './molit-code';
import { kvReady, kvGet, kvSetEx } from './kv';

const parser = new XMLParser({ parseTagValue: false });

function toArray(v) {
  if (v == null) return [];
  return Array.isArray(v) ? v : [v];
}

// 평당가를 나눌 평수(v195). 아파트·분양권(aptNm)은 공급면적 기준 평형(추정, 84㎡ → 34평)으로 나눠 호갱노노 등과 같은 기준을 쓴다.
// 오피스텔·연립은 전용률이 크게 달라 추정식이 안 맞으므로 예전처럼 전용면적 평(㎡ ÷ 3.3058)으로 둔다.
// pyeong 필드(전용 평)는 비슷한 평형 찾기 등 내부 비교용이라 그대로 둔다.
function unitPyeongOf(raw, area) {
  if (!area) return null;
  return raw.aptNm != null ? supplyPyeong(area) : area / 3.3058;
}

function normalizeItem(raw) {
  const amount = parseInt(String(raw.dealAmount ?? '').replace(/,/g, ''), 10);
  const area = parseFloat(raw.excluUseAr);
  const pyeong = area ? area / 3.3058 : null;
  const unitPyeong = unitPyeongOf(raw, area);
  return {
    apt: String(raw.aptNm ?? raw.offiNm ?? raw.mhouseNm ?? '').trim(),
    dong: String(raw.umdNm ?? '').trim(),
    aptDong: String(raw.aptDong ?? '').trim(),
    amount,
    area,
    pyeong,
    pricePerPyeong: unitPyeong && Number.isFinite(amount) ? amount / unitPyeong : null,
    floor: raw.floor,
    year: raw.dealYear,
    month: raw.dealMonth,
    day: raw.dealDay,
    buildYear: raw.buildYear,
    jibun: raw.jibun,
    // v226: 거래 유형(중개거래/직거래)과 해제 여부. 원본에 있을 때만 붙인다(전월세 자료엔 없다).
    // v227부터 매매 월 자료를 돌려줄 때 직거래·해제 거래를 뺀다(아래 isMarketTrade).
    ...(raw.dealingGbn != null && String(raw.dealingGbn).trim() ? { dealGbn: String(raw.dealingGbn).trim() } : {}),
    ...(String(raw.cdealType ?? '').trim() === 'O' ? { cancelled: true } : {}),
  };
}

export function parseTradeXml(text) {
  let obj;
  try {
    obj = parser.parse(text);
  } catch (e) {
    throw new Error('응답을 해석할 수 없습니다 (XML 파싱 실패)');
  }

  const resp = obj.response;
  if (resp) {
    const resultCode = String(resp.header?.resultCode ?? '');
    if (resultCode !== '000') {
      throw new Error(resp.header?.resultMsg || `오류 코드 ${resultCode}`);
    }
    const totalCount = Number(resp.body?.totalCount || 0);
    const items = toArray(resp.body?.items?.item)
      .map(normalizeItem)
      .filter((t) => Number.isFinite(t.amount) && t.amount > 0);
    return { items, totalCount };
  }

  const errResp = obj.OpenAPI_ServiceResponse;
  if (errResp) {
    const msg = errResp.cmmMsgHeader?.returnAuthMsg || errResp.cmmMsgHeader?.errMsg || '인증 오류';
    throw new Error(msg);
  }

  throw new Error('알 수 없는 응답 형식입니다.');
}

// 실거래 월 자료의 서버 캐시 기간. Next.js 14는 서버 fetch를 기본으로 무기한 저장해서, 한 번 조회한
// 지역·월이 그때 데이터로 고정됐다(v171까지: 같은 지역·월 두 번째 요청이 국토부를 안 부르고 0.27초 =
// 국토부 없는 요청과 같은 시간). 실거래는 계약 후 30일 안에 신고되므로 최근 3개월은 6시간마다 새로 받고,
// 오래된 달은 30일 저장한다(영구로 두면 국토부 일시 오류·한도 초과 응답까지 영원히 남는다).
export function rtmsFetchOptions(ym, now = new Date()) {
  const y = Number(String(ym).slice(0, 4));
  const m = Number(String(ym).slice(4, 6)) - 1;
  const ageMonths = (now.getFullYear() * 12 + now.getMonth()) - (y * 12 + m);
  return { next: { revalidate: ageMonths <= 2 ? 6 * 3600 : 30 * 24 * 3600 } };
}

// 국토부 응답이 오류(초당 요청 한도 초과 등)인지. 정상이면 null.
export function rtmsErrorOf(text) {
  if (/<resultCode>\s*0{2,3}\s*<\/resultCode>/.test(String(text || ''))) return null;
  const m = String(text || '').match(/<(?:resultMsg|returnAuthMsg|errMsg)>([^<]*)</);
  return m ? m[1] : '알 수 없는 응답';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 국토부 월 자료 요청(모든 실거래 조회가 거친다). v176까지는 장기 조회(120개월 동시 요청) 때
// "초당 서비스 요청제한 횟수 초과" 오류가 나면 그 오류 응답까지 30일 저장돼, 송파·강남 10년 중 47~53개월이 비었다.
// 오류면 저장값을 지우고(revalidateTag) 잠시 뒤 저장 없이 최대 2번 다시 받는다. 'x-rtms-cache: v2' 머리글은
// 저장 열쇠를 바꿔 v176까지 저장된(오류 포함) 응답을 쓰지 않게 한다. 반환값은 fetch 응답처럼 .text()를 가진다.
// v261: fresh면 저장본을 쓰지 않는다(매일 아침 크론 — 저장본은 만료돼도 옛 값을 먼저 돌려줘 새 신고를 놓쳤다).
export async function fetchRtms(url, ym, fresh = false) {
  const tag = `rtms:${url.replace(/serviceKey=[^&]*&?/, '')}`.slice(0, 250);
  const base = rtmsFetchOptions(ym);
  let text = '';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const opts = attempt === 0 && !fresh
      ? { headers: { 'x-rtms-cache': 'v2' }, next: { ...base.next, tags: [tag] } }
      : { headers: { 'x-rtms-cache': 'v2' }, cache: 'no-store' };
    // eslint-disable-next-line no-await-in-loop
    const res = await fetch(url, opts);
    // eslint-disable-next-line no-await-in-loop
    text = await res.text();
    const err = rtmsErrorOf(text);
    if (!err) break;
    if (attempt === 0) { try { revalidateTag(tag); } catch (e) { /* 지우기 실패해도 다시 받기는 계속한다 */ } }
    // v273: 국토부 서버 장애(HTTP_ERROR, 11/28 하루 종일)는 다시 받아도 소용없어 한 번만 다시 묻고 그만둔다
    //       (예전엔 3번 + 쉬는 시간으로 요청 하나가 7초 걸려 지도·조회가 느려졌다). 초당 한도 초과 등은 예전처럼 3번.
    if (/HTTP[_ ]?ERROR/i.test(err) && attempt >= 1) break;
    // eslint-disable-next-line no-await-in-loop
    await sleep(/HTTP[_ ]?ERROR/i.test(err) ? 300 : 700 * (attempt + 1) + Math.random() * 500);
  }
  // v286: 국토부 장애 대비 예비본. 정상 응답(최근 6개월분)은 Upstash에 압축해 두고(인스턴스마다 6시간에 한 번),
  //       끝내 오류면 그 예비본을 돌려준다(11/28 장애 때 6시간 저장이 끝난 최근 3개월이 통째로 비었다).
  //       fresh(아침 크론·진단)는 실패를 알아야 하므로 예비본을 쓰지 않는다(저장은 한다).
  if (!rtmsErrorOf(text)) {
    await saveRtmsBackup(tag, ym, text); // 응답 뒤에는 함수가 멈출 수 있어 기다린다(6시간에 한 번이라 대부분 바로 끝남)
  } else if (!fresh) {
    const bak = await loadRtmsBackup(tag);
    if (bak) {
      const st = rtmsStore.getStore();
      if (st) { st.backup += 1; st.savedAt = Math.min(st.savedAt || Infinity, bak.at); }
      return { text: async () => bak.text };
    }
  }
  return { text: async () => text };
}

// v286: 요청 하나(라우트) 동안 예비본을 몇 번 썼는지 — 라우트가 withRtmsStore로 감싸면 알 수 있다.
export const rtmsStore = new AsyncLocalStorage();
export function withRtmsStore(fn) {
  const st = { backup: 0, savedAt: null };
  return rtmsStore.run(st, async () => ({ result: await fn(), backup: st }));
}

export function backupNoticeOf(savedAt) {
  const d = savedAt ? new Date(savedAt + 9 * 3600 * 1000) : null; // 한국 시각
  const when = d ? `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, '0')}시` : '이전';
  return `국토부 실거래 서버 장애로 ${when}에 받아 둔 자료를 보여 드려요. 그 뒤 신고된 거래는 빠져 있을 수 있어요.`;
}

const BACKUP_MAX_AGE_MONTHS = 5; // 지금 달 포함 6개월(지도·대시보드 기본 기간)
const BACKUP_TTL_SEC = 90 * 24 * 3600;
const backupWrittenAt = new Map();
const backupKeyOf = (tag) => `rtb:${createHash('sha1').update(tag).digest('hex')}`;

async function saveRtmsBackup(tag, ym, text) {
  if (!kvReady()) return;
  const now = new Date();
  const y = Number(String(ym).slice(0, 4));
  const m = Number(String(ym).slice(4, 6)) - 1;
  if ((now.getFullYear() * 12 + now.getMonth()) - (y * 12 + m) > BACKUP_MAX_AGE_MONTHS) return;
  const last = backupWrittenAt.get(tag) || 0;
  if (Date.now() - last < 6 * 3600 * 1000) return;
  backupWrittenAt.set(tag, Date.now());
  if (backupWrittenAt.size > 3000) backupWrittenAt.clear();
  try {
    const z = gzipSync(Buffer.from(text, 'utf8')).toString('base64');
    if (z.length > 700000) return; // Upstash 요청 1MB 한도
    await kvSetEx(backupKeyOf(tag), { at: Date.now(), z }, BACKUP_TTL_SEC);
  } catch (e) { /* 예비본 저장 실패는 무시 */ }
}

async function loadRtmsBackup(tag) {
  if (!kvReady()) return null;
  try {
    const v = await kvGet(backupKeyOf(tag));
    if (!v || !v.z) return null;
    const t = gunzipSync(Buffer.from(v.z, 'base64')).toString('utf8');
    return rtmsErrorOf(t) ? null : { text: t, at: Number(v.at) || null };
  } catch (e) {
    return null;
  }
}

// v227: 해제된 거래(계약 취소)와 직거래(가족 간 거래 등 시세와 동떨어질 수 있음)는 사이트 전체 수치에서 뺀다
// (호갱노노·아실과 같은 기준). 페이지를 다 모은 뒤 거른다 — 페이지마다 거르면 "모은 수 < 전체 수"가 되어
// 국토부를 쓸데없이 한 번 더 부른다. 매매(아파트·오피스텔·분양권)에만 해당하고 전월세 자료엔 이 표시가 없다.
const isMarketTrade = (t) => !t.cancelled && t.dealGbn !== '직거래';

// v359: 바뀐 지역 코드 연결(lib/molit-code.js)
export const fetchRegionMonth = (serviceKey, code, ym, opts = {}) => eachMolitCode(code, (c) => fetchRegionMonthRaw(serviceKey, c, ym, opts));
async function fetchRegionMonthRaw(serviceKey, code, ym, opts = {}) {
  const collected = [];
  let page = 1;
  const maxPages = 4;
  while (page <= maxPages) {
    const url = `https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade`
      + `?serviceKey=${encodeURIComponent(serviceKey)}&LAWD_CD=${code}&DEAL_YMD=${ym}`
      + `&numOfRows=1000&pageNo=${page}`;
    const res = await fetchRtms(url, ym, Boolean(opts.fresh));
    const text = await res.text();
    // v261: strict면 다시 받아도 오류 응답일 때 빈 목록 대신 실패로 알린다(크론이 "거래 0건"으로 저장하지 않게)
    // v265: 오류 코드(대문자 영문, 예: LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR)만 붙인다 — 원문·주소는 넣지 않는다
    if (opts.strict && rtmsErrorOf(text)) {
      const code = (String(rtmsErrorOf(text)).match(/[A-Z][A-Z0-9_]{3,60}/) || ['UNKNOWN'])[0];
      throw new Error(`RTMS_ERROR:${code}`);
    }
    const { items, totalCount } = parseTradeXml(text);
    collected.push(...items);
    if (collected.length >= totalCount || items.length === 0) break;
    page += 1;
  }
  return collected.filter(isMarketTrade);
}

// v359: 바뀐 지역 코드 연결(lib/molit-code.js)
export const fetchOffiTradeMonth = (serviceKey, code, ym) => eachMolitCode(code, (c) => fetchOffiTradeMonthRaw(serviceKey, c, ym));
async function fetchOffiTradeMonthRaw(serviceKey, code, ym) {
  const collected = [];
  let page = 1;
  const maxPages = 4;
  while (page <= maxPages) {
    const url = `https://apis.data.go.kr/1613000/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade`
      + `?serviceKey=${encodeURIComponent(serviceKey)}&LAWD_CD=${code}&DEAL_YMD=${ym}`
      + `&numOfRows=1000&pageNo=${page}`;
    const res = await fetchRtms(url, ym);
    const text = await res.text();
    const { items, totalCount } = parseTradeXml(text);
    collected.push(...items);
    if (collected.length >= totalCount || items.length === 0) break;
    page += 1;
  }
  return collected.filter(isMarketTrade);
}

// v359: 바뀐 지역 코드 연결(lib/molit-code.js)
export const fetchSilvTradeMonth = (serviceKey, code, ym) => eachMolitCode(code, (c) => fetchSilvTradeMonthRaw(serviceKey, c, ym));
async function fetchSilvTradeMonthRaw(serviceKey, code, ym) {
  const collected = [];
  let page = 1;
  const maxPages = 4;
  while (page <= maxPages) {
    const url = `https://apis.data.go.kr/1613000/RTMSDataSvcSilvTrade/getRTMSDataSvcSilvTrade`
      + `?serviceKey=${encodeURIComponent(serviceKey)}&LAWD_CD=${code}&DEAL_YMD=${ym}`
      + `&numOfRows=1000&pageNo=${page}`;
    const res = await fetchRtms(url, ym);
    const text = await res.text();
    const { items, totalCount } = parseTradeXml(text);
    collected.push(...items);
    if (collected.length >= totalCount || items.length === 0) break;
    page += 1;
  }
  return collected.filter(isMarketTrade);
}

// v359: 바뀐 지역 코드 연결(lib/molit-code.js)
export const fetchOffiRentMonth = (serviceKey, code, ym) => eachMolitCode(code, (c) => fetchOffiRentMonthRaw(serviceKey, c, ym));
async function fetchOffiRentMonthRaw(serviceKey, code, ym) {
  const collected = [];
  let page = 1;
  const maxPages = 4;
  while (page <= maxPages) {
    const url = `https://apis.data.go.kr/1613000/RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent`
      + `?serviceKey=${encodeURIComponent(serviceKey)}&LAWD_CD=${code}&DEAL_YMD=${ym}`
      + `&numOfRows=1000&pageNo=${page}`;
    const res = await fetchRtms(url, ym);
    const text = await res.text();
    const { items, totalCount } = parseRentXml(text);
    collected.push(...items);
    if (collected.length >= totalCount || items.length === 0) break;
    page += 1;
  }
  return collected;
}

// 국토교통부_공동주택 단지 목록제공 서비스 (시군구 단위). XML이 아니라 JSON으로 응답한다.
// v363: 개편된 지역(광주·전남·인천 3개 구)은 단지 목록도 새 코드로만 나온다
export const fetchAptListBySigungu = (serviceKey, code) => eachMolitCode(code, (c) => fetchAptListOne(serviceKey, c));
async function fetchAptListOne(serviceKey, sigunguCode) {
  const collected = [];
  let page = 1;
  const maxPages = 5;
  while (page <= maxPages) {
    const url = `https://apis.data.go.kr/1613000/AptListService4/getSigunguAptList4`
      + `?serviceKey=${encodeURIComponent(serviceKey)}&sigunguCode=${sigunguCode}`
      + `&pageNo=${page}&numOfRows=100&_type=json`;
    const res = await fetch(url);
    const json = await res.json();
    const body = json?.response?.body;
    if (!body) break;
    const items = Array.isArray(body.items) ? body.items : (body.items ? [body.items] : []);
    collected.push(...items.map((it) => ({
      kaptCode: it.kaptCode,
      kaptName: it.kaptName,
      bjdCode: it.bjdCode,
      sido: it.as1,
      sigungu: it.as2,
      dong: it.as3,
    })));
    const totalCount = body.totalCount || 0;
    if (collected.length >= totalCount || items.length === 0) break;
    page += 1;
  }
  return collected;
}

// 국토교통부_공동주택 기본 정보제공 서비스 (단지코드 기준). JSON 응답.
export async function fetchAptBasicInfo(serviceKey, kaptCode) {
  const url = `https://apis.data.go.kr/1613000/AptBasisInfoServiceV5/getAphusBassInfoV5`
    + `?serviceKey=${encodeURIComponent(serviceKey)}&kaptCode=${kaptCode}&_type=json`;
  const res = await fetch(url);
  const json = await res.json();
  const item = json?.response?.body?.item;
  if (!item) return null;
  return {
    raw: item,
    kaptName: item.kaptName,
    // v389: kaptdaCnt는 이름과 달리 실제 세대수보다 큰 단지가 많다(동탄역포레너스 2,488 ↔ 대장 1,316). 표본 120곳 중
    // 식별정보와 같은 곳이 kaptdaCnt 53 · hoCnt 113 → hoCnt를 먼저 쓴다.
    households: [item.hoCnt, item.kaptdaCnt].find((x) => Number(x) > 0) ?? null,
    dongCount: item.kaptDongCnt ?? null,
    useDate: item.kaptUsedate ?? item.kaptUseDate ?? item.kaptMarea ?? null,
    builder: item.kaptBcompany ?? null,
    developer: item.kaptAcompany ?? null,
    address: item.bjdCode ?? item.doroJuso ?? item.kaptAddr ?? null,
  };
}

// 한국부동산원_공동주택 단지 식별정보 (odcloud 게이트웨이, 지역 필터 없이 주소로 조건검색 시도).
// 주로 국토부 기본정보에서 매칭이 안 될 때 보조로 쓴다.
export async function fetchAptIdentityByAddress(serviceKey, addressQuery) {
  const url = `https://api.odcloud.kr/api/15106861/v1/uddi:46a20910-19aa-462e-ba09-e897b77d0e76`
    + `?page=1&perPage=20&returnType=JSON`
    + `&cond[주소::LIKE]=${encodeURIComponent(addressQuery)}`
    + `&serviceKey=${encodeURIComponent(serviceKey)}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.map((r) => ({
    complexId: r['단지고유번호'],
    address: r['주소'],
    nameKb: r['단지명_공시가격'],
    nameBldg: r['단지명_건축물대장'],
    nameRoad: r['단지명_도로명주소'],
    dongCount: r['동수'],
    households: r['세대수'],
    useDate: r['사용승인일'],
  }));
}

function normalizeRentItem(raw) {
  const deposit = parseInt(String(raw.deposit ?? '').replace(/,/g, ''), 10) || 0;
  const monthlyRent = parseInt(String(raw.monthlyRent ?? '').replace(/,/g, ''), 10) || 0;
  const area = parseFloat(raw.excluUseAr);
  const pyeong = area ? area / 3.3058 : null;
  const unitPyeong = unitPyeongOf(raw, area);
  return {
    apt: String(raw.aptNm ?? raw.offiNm ?? raw.mhouseNm ?? '').trim(),
    dong: String(raw.umdNm ?? '').trim(),
    aptDong: String(raw.aptDong ?? '').trim(),
    deposit,
    monthlyRent,
    isJeonse: monthlyRent === 0,
    area,
    pyeong,
    depositPerPyeong: unitPyeong ? deposit / unitPyeong : null,
    floor: raw.floor,
    year: raw.dealYear,
    month: raw.dealMonth,
    day: raw.dealDay,
    contractType: raw.contractType,
  };
}

export function parseRentXml(text) {
  let obj;
  try {
    obj = parser.parse(text);
  } catch (e) {
    throw new Error('응답을 해석할 수 없습니다 (XML 파싱 실패)');
  }

  const resp = obj.response;
  if (resp) {
    const resultCode = String(resp.header?.resultCode ?? '');
    if (resultCode !== '000') {
      throw new Error(resp.header?.resultMsg || `오류 코드 ${resultCode}`);
    }
    const totalCount = Number(resp.body?.totalCount || 0);
    const items = toArray(resp.body?.items?.item)
      .map(normalizeRentItem)
      .filter((t) => Number.isFinite(t.deposit));
    return { items, totalCount };
  }

  const errResp = obj.OpenAPI_ServiceResponse;
  if (errResp) {
    const msg = errResp.cmmMsgHeader?.returnAuthMsg || errResp.cmmMsgHeader?.errMsg || '인증 오류';
    throw new Error(msg);
  }

  throw new Error('알 수 없는 응답 형식입니다.');
}

// v310: opts { fresh, strict } — 아침 전월세 집계 크론(daily-rent-snapshot)용. 매매 fetchRegionMonth와 같은 뜻. 다른 화면은 예전 그대로.
// v359: 바뀐 지역 코드 연결(lib/molit-code.js)
export const fetchRegionMonthRent = (serviceKey, code, ym, opts = {}) => eachMolitCode(code, (c) => fetchRegionMonthRentRaw(serviceKey, c, ym, opts));
async function fetchRegionMonthRentRaw(serviceKey, code, ym, opts = {}) {
  const collected = [];
  let page = 1;
  const maxPages = 4;
  while (page <= maxPages) {
    const url = `https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent`
      + `?serviceKey=${encodeURIComponent(serviceKey)}&LAWD_CD=${code}&DEAL_YMD=${ym}`
      + `&numOfRows=1000&pageNo=${page}`;
    const res = await fetchRtms(url, ym, Boolean(opts.fresh));
    const text = await res.text();
    if (opts.strict && rtmsErrorOf(text)) {
      const ecode = (String(rtmsErrorOf(text)).match(/[A-Z][A-Z0-9_]{3,60}/) || ['UNKNOWN'])[0];
      throw new Error(`RTMS_ERROR:${ecode}`);
    }
    const { items, totalCount } = parseRentXml(text);
    collected.push(...items);
    if (collected.length >= totalCount || items.length === 0) break;
    page += 1;
  }
  return collected;
}

// v321: 10년치(120개월)를 한꺼번에 부르면 국토부 "초당 요청 한도 초과"로 몇십 개월이 빠졌다(그 달이 0건처럼 보여
//       장기 지표·점수가 부를 때마다 달라짐). 실패한 일만 잠깐 쉬고 3개씩 천천히 한 번 더 한다(시작 뒤 budgetMs 안일 때만).
export async function runPoolRetry(tasks, concurrency, { budgetMs = 30000, pauseMs = 1200, retryConcurrency = 3 } = {}) {
  const t0 = Date.now();
  const results = await runPool(tasks, concurrency);
  const failedIdx = results.map((r, i) => (r && r.error ? i : -1)).filter((i) => i >= 0);
  if (failedIdx.length && Date.now() - t0 < budgetMs) {
    await sleep(pauseMs);
    const again = await runPool(failedIdx.map((i) => tasks[i]), retryConcurrency);
    again.forEach((r, k) => { if (!(r && r.error)) results[failedIdx[k]] = r; });
  }
  return results;
}

// v321: 요청한 코드 기준으로 끝내 못 받은 달(`${code}_${ym}`). 시/도 전체 같은 가상 코드는 구성 시군구 중 하나라도 실패면 포함.
export function failedKeysOf(codes, months, expansion, failedMember) {
  const out = [];
  codes.forEach((code) => {
    months.forEach((ym) => {
      if ((expansion[code] || [code]).some((mc) => failedMember.has(`${mc}_${ym}`))) out.push(`${code}_${ym}`);
    });
  });
  return out;
}

export async function runPool(tasks, concurrency) {
  let idx = 0;
  const results = new Array(tasks.length);
  async function worker() {
    while (idx < tasks.length) {
      const my = idx++;
      try {
        results[my] = await tasks[my]();
      } catch (e) {
        results[my] = { error: e };
      }
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, worker);
  await Promise.all(workers);
  return results;
}

export function lastNMonths(n) {
  const arr = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 0; i < n; i++) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    arr.unshift(`${y}${m}`);
    d.setMonth(d.getMonth() - 1);
  }
  return arr;
}

// "YYYYMM" 형태의 시작월~종료월(포함) 사이 모든 월을 배열로 반환한다.
export function monthsBetween(startYm, endYm) {
  const parse = (ym) => ({ y: parseInt(ym.slice(0, 4), 10), m: parseInt(ym.slice(4, 6), 10) });
  const s = parse(startYm);
  const e = parse(endYm);
  const arr = [];
  const d = new Date(s.y, s.m - 1, 1);
  const end = new Date(e.y, e.m - 1, 1);
  while (d <= end && arr.length < 240) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    arr.push(`${y}${m}`);
    d.setMonth(d.getMonth() + 1);
  }
  return arr;
}

// 카카오 REST API로 서버에서 직접 좌표를 검색한다 (JavaScript 키가 아니라 REST API 키 사용,
// 브라우저 없이 서버에서 미리 대량으로 좌표를 찾아둘 때 쓴다).
// ctx({ place, dong, aptName })가 있으면 시·도/시군구가 맞는 결과만 채택한다 — 예전에는 첫 번째 결과를
// 그대로 써서, 단지명만으로 검색할 때 다른 도시의 좌표가 공유 캐시에 저장될 수 있었다.
export async function geocodeViaKakaoRest(restApiKey, query, ctx) {
  const url = `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(query)}&size=15`;
  const res = await fetch(url, { headers: { Authorization: `KakaoAK ${restApiKey}` } });
  if (!res.ok) return null;
  const json = await res.json();
  const docs = json?.documents;
  if (!docs || docs.length === 0) return null;
  if (!ctx) return null; // 지역 정보 없이는 어느 도시의 단지인지 확인할 수 없으니 채택하지 않는다
  return pickPlace(docs, ctx);
}
