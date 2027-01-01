import { readOnbid, ALL_PRPT } from '../../../lib/onbid';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
// 확인용(곧 지움): 온비드 원본 줄에서 정해진 칸만, 걸린 시간·건수. 키 없음.
const COLS = ['cltrMngNo', 'pbctCdtnNo', 'pbctNsq', 'pbctStatCd', 'pbctStatNm', 'cltrStatMngCd', 'prptDivCd', 'cltrUsgMclsCtgrId', 'cltrBidBgngDt', 'cltrBidEndDt', 'lowstBidPrcIndctCont', 'apslEvlAmt', 'usbdNft', 'onbidCltrNm', 'lctnSggnm', 'lctnEmdNm', 'ltnoPnu', 'mdfcnDt'];
export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  let key = (process.env.MOLIT_SERVICE_KEY || '').trim(); try { key = decodeURIComponent(key); } catch { /* 그대로 */ }
  const sido = (sp.get('sido') || '').slice(0, 12); const size = Math.min(3000, Number(sp.get('size')) || 100);
  const q = { serviceKey: key, pageNo: 1, numOfRows: size, resultType: 'json', prptDivCd: ALL_PRPT, pvctTrgtYn: sp.get('y') === '1' ? 'Y' : 'N', dspsMthodCd: '0001', lctnSdnm: sido };
  if (/^\d{5}$/.test(sp.get('use') || '')) q.cltrUsgMclsCtgrId = sp.get('use');
  if (sp.get('sgg')) q.lctnSggnm = sp.get('sgg').slice(0, 20);
  const t0 = Date.now();
  try {
    const res = await fetch(`https://apis.data.go.kr/B010003/OnbidRlstListSrvc2/getRlstCltrList2?${new URLSearchParams(q)}`, { cache: 'no-store', signal: AbortSignal.timeout(50000) });
    const r = readOnbid(res.status, await res.text());
    return Response.json({ ms: Date.now() - t0, error: r.error, total: r.total, rows: (r.items || []).map((x) => COLS.map((c) => x[c])) });
  } catch (e) { return Response.json({ ms: Date.now() - t0, error: e?.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH' }); }
}
