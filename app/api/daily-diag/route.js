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
export async function GET(request) {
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
