import { fetchRtms, rtmsErrorOf } from '../../../lib/molit';
import { monthsToFetch, leafRegions } from '../../../lib/daily-report';
import { REGION_GROUPS } from '../../../lib/regions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v261: 일일 신고 크론 진단. 11/24·11/25 크론에서 경기 지역 대부분이 실패했는데(사이트 조회는 정상) 이유가 기록되지 않았다.
// 정해진 몇 곳만 저장본 없이(fresh) 국토부에 직접 물어 걸린 시간·건수·결과 코드만 돌려준다(키·주소·원문은 넣지 않는다).
// 같은 결과를 2분 동안 CDN이 돌려줘 반복 호출로 국토부 한도를 쓰지 않게 한다.
const SAMPLE = ['41111', '41463', '41281', '11710', '28237'];
const LIMIT_MS = 25000;

const errCode = (msg) => {
  if (!msg) return null;
  if (/^\s*OK\s*$/i.test(String(msg))) return 'OK'; // v294: 실거래 정상 응답은 resultCode 000 + "OK"(전엔 "오류 응답"으로 잘못 보였다)
  const up = String(msg).match(/[A-Z_][A-Z0-9_ .]{3,60}/);
  return up ? up[0].trim().slice(0, 60) : '오류 응답';
};

// v282: ?probe=1 — 11/28부터 아파트 매매 API가 모두 "HTTP ERROR"라 원인을 가린다(국토부 장애인지, 이 API만인지, 키 문제인지).
// 송파 한 곳·한 달을 여러 API로 저장본 없이 한 번씩 물어 HTTP 상태·결과 코드·바이트만 돌려준다(키·주소·원문은 넣지 않는다).
const PROBES = [
  ['trade', 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade', 'LAWD'],
  ['tradeHttp', 'http://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade', 'LAWD'],
  ['tradeDev', 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev', 'LAWD'],
  ['rent', 'https://apis.data.go.kr/1613000/RTMSDataSvcAptRent/getRTMSDataSvcAptRent', 'LAWD'],
  ['offi', 'https://apis.data.go.kr/1613000/RTMSDataSvcOffiTrade/getRTMSDataSvcOffiTrade', 'LAWD'],
  ['aptList', 'https://apis.data.go.kr/1613000/AptListService4/getSigunguAptList4', 'SGG'],
  ['tradeNoKey', 'https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade', 'NOKEY'],
  // v328: 활용신청 여부 확인(재개발 빌라·단독·토지 거래, 건축물대장) — 승인 안 됐으면 보통 HTTP 403/401 또는 resultCode 30번대.
  ['rowhouse', 'https://apis.data.go.kr/1613000/RTMSDataSvcRHTrade2/getRTMSDataSvcRHTrade2', 'LAWD'],
  ['detached', 'https://apis.data.go.kr/1613000/RTMSDataSvcSHTrade/getRTMSDataSvcSHTrade', 'LAWD'],
  ['land', 'https://apis.data.go.kr/1613000/RTMSDataSvcLandTrade/getRTMSDataSvcLandTrade', 'LAWD'],
  ['building', 'https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo', 'BLD'],
];
async function probe(serviceKey, ym) {
  const code = '11710';
  const out = await Promise.all(PROBES.map(async ([name, base, kind]) => {
    const q = kind === 'BLD'
      ? `?serviceKey=${encodeURIComponent(serviceKey)}&sigunguCd=${code}&bjdongCd=10300&numOfRows=1&pageNo=1&_type=json`
      : kind === 'SGG'
      ? `?serviceKey=${encodeURIComponent(serviceKey)}&sigunguCode=${code}&pageNo=1&numOfRows=1&_type=json`
      : kind === 'NOKEY'
        ? `?LAWD_CD=${code}&DEAL_YMD=${ym}&numOfRows=1&pageNo=1`
        : `?serviceKey=${encodeURIComponent(serviceKey)}&LAWD_CD=${code}&DEAL_YMD=${ym}&numOfRows=10&pageNo=1`;
    const t0 = Date.now();
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch(base + q, { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(timer);
      const text = await res.text();
      const rc = (text.match(/<resultCode>\s*([^<\s]{1,10})\s*</) || text.match(/"resultCode"\s*:\s*"([^"]{1,10})"/) || text.match(/<returnReasonCode>\s*([^<\s]{1,10})\s*</) || [])[1] || null;
      const msg = (text.match(/<(?:resultMsg|returnAuthMsg|errMsg)>([^<]*)</) || text.match(/"resultMsg"\s*:\s*"([^"]*)"/) || [])[1];
      const total = Number((text.match(/<totalCount>\s*(\d+)\s*</) || text.match(/"totalCount"\s*:\s*(\d+)/) || [])[1] || 0);
      return { name, status: res.status, resultCode: rc, msgCode: errCode(msg), totalCount: total, bytes: text.length, ms: Date.now() - t0 };
    } catch (e) {
      return { name, status: 0, error: String(e?.name || 'Error').slice(0, 30), ms: Date.now() - t0 };
    }
  }));
  return out;
}

// v262: ?burst=1 이면 경기 24곳을 한꺼번에(크론처럼 몰아서) 물어 초당 요청 한도에 걸리는지 본다.
// v362: 행정구역 개편(광주·전남·인천) 뒤 바깥 자료가 지역을 어떻게 적는지. 고정된 질문만 하고 주소 이름·코드·건수만 돌려준다.
async function renamedProbe() {
  const kakao = (process.env.KAKAO_REST_API_KEY || '').trim(); const school = (process.env.SCHOOL_LOCATION_API_KEY || '').trim();
  const molit = (process.env.MOLIT_SERVICE_KEY || '').trim(); const rone = (process.env.RONE_SERVICE_KEY || '').trim();
  const get = async (url, headers) => { try { const r = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(9000) }); return r.ok ? await r.json() : { http: r.status }; } catch (e) { return { http: 0 }; } };
  const qs = ['광주 동구 월남동 638', '전남광주 동구 월남동 638', '전남광주통합특별시 동구 월남동 638', '광주광역시 광산구 우산동', '전남 여수시 시전동 243', '여수시 시전동', '전라남도 무안군 일로읍 오룡리', '인천 서구 신현동 304-1', '인천 서해구 신현동 304-1', '인천 신현동 304-1', '인천광역시 서구 당하동', '인천 검단구 당하동', '인천 중구 신흥동3가 7-235', '인천 제물포구 신흥동3가 7-235', '인천 신흥동3가 7-235', '인천 동구 송현동 154', '인천 영종구 운서동'];
  const address = {};
  await Promise.all(qs.map(async (q) => {
    const j = await get(`https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent(q)}&size=3`, { Authorization: `KakaoAK ${kakao}` });
    address[q] = j.documents ? j.documents.map((d) => [d.address_name, d.address?.address_name, d.address?.b_code, d.road_address?.address_name]) : j;
  }));
  const schools = {};
  await Promise.all(['광주광역시', '전라남도', '전남광주통합특별시', '전남광주특별시', '전남광주', '전라남도광주'].map(async (n) => {
    const j = await get(`https://api.data.go.kr/openapi/tn_pubr_public_elesch_mskul_lc_api?serviceKey=${school}&pageNo=1&numOfRows=2&type=json&cddcNm=${encodeURIComponent(`${n}교육청`)}`);
    const b = j.body || j.response?.body; schools[n] = b ? [b.totalCount, [].concat(b.items?.item || b.items || []).slice(0, 1).map((r) => [r.cddcNm, r.edcSport, r.lnmadr])] : (j.http ?? 'none');
  }));
  const lists = {};
  await Promise.all(['28110', '28125', '28155', '28275', '28290', '29110', '12210', '12130'].map(async (c) => {
    const j = await get(`https://apis.data.go.kr/1613000/AptListService4/getSigunguAptList4?serviceKey=${encodeURIComponent(molit)}&sigunguCode=${c}&pageNo=1&numOfRows=1&_type=json`);
    const b = j.response?.body; lists[c] = b ? [b.totalCount, [].concat(b.items || []).slice(0, 1).map((x) => [x.as1, x.as2, x.as3, x.bjdCode])] : (j.http ?? 'none');
  }));
  const now = new Date(); const ym = `${now.getFullYear()}${String(now.getMonth()).padStart(2, '0')}`;
  const j = await get(`https://www.reb.or.kr/r-one/openapi/SttsApiTblData.do?KEY=${encodeURIComponent(rone)}&Type=json&pIndex=1&pSize=1000&STATBL_ID=A_2024_00060&DTACYCLE_CD=MM&ITM_ID=100001&START_WRTTIME=${ym}&END_WRTTIME=${ym}`);
  const rows = j.SttsApiTblData?.[1]?.row || [];
  return { address, schools, lists, rone: rows.length ? rows.filter((r) => /인천|광주|전남/.test(r.CLS_FULLNM || r.CLS_NM)).map((r) => [r.CLS_ID, r.CLS_FULLNM || r.CLS_NM]) : (j.RESULT?.CODE || j.http || 'none'), roneYm: ym };
}

export async function GET(request) {
  if (new URL(request.url).searchParams.get('renamed') === '1') return Response.json(await renamedProbe(), { headers: { 'Cache-Control': 'public, s-maxage=600' } });
  const serviceKey = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (!serviceKey) return Response.json({ error: '서버 설정이 필요해요.' }, { status: 500 });
  const sp = new URL(request.url).searchParams;
  if (sp.get('probe') === '1') {
    const ymP = monthsToFetch().slice(-2)[0];
    const results = await probe(serviceKey, ymP);
    return Response.json({ ym: ymP, probe: true, results }, { headers: { 'Cache-Control': 'public, s-maxage=120' } });
  }
  const burst = sp.get('burst') === '1';
  const ym = monthsToFetch().slice(-2)[0];
  const started = Date.now();
  const codes = burst
    ? leafRegions(REGION_GROUPS).filter((r) => r.code.startsWith('41')).slice(0, 24).map((r) => r.code)
    : SAMPLE;
  const results = await Promise.all(codes.map(async (code) => {
    const t0 = Date.now();
    const url = `https://apis.data.go.kr/1613000/RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade`
      + `?serviceKey=${encodeURIComponent(serviceKey)}&LAWD_CD=${code}&DEAL_YMD=${ym}&numOfRows=1000&pageNo=1`;
    try {
      const out = await Promise.race([
        fetchRtms(url, ym, true).then((r) => r.text()),
        new Promise((resolve) => { setTimeout(() => resolve(null), LIMIT_MS); }),
      ]);
      if (out == null) return { code, ms: Date.now() - t0, result: 'timeout' };
      const total = Number((out.match(/<totalCount>\s*(\d+)\s*</) || [])[1] || 0);
      const err = rtmsErrorOf(out);
      return { code, ms: Date.now() - t0, result: err ? 'error' : 'ok', errCode: errCode(err), totalCount: total, bytes: out.length };
    } catch (e) {
      return { code, ms: Date.now() - t0, result: 'throw', errName: String(e?.name || 'Error').slice(0, 30) };
    }
  }));
  const summary = {};
  results.forEach((r) => { const k = r.errCode || r.result; summary[k] = (summary[k] || 0) + 1; });
  return Response.json({ ym, burst, ms: Date.now() - started, summary, results }, {
    headers: { 'Cache-Control': 'public, s-maxage=120' },
  });
}
