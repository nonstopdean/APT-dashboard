export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// v369 준비: 통계청(KOSIS) 미분양 표의 번호·항목·분류를 확인한다. 키·주소·오류 원문은 넣지 않는다.
async function ask(path, params) {
  const key = (process.env.KOSIS_API_KEY || '').trim();
  const q = new URLSearchParams({ apiKey: key, format: 'json', jsonVD: 'Y', ...params });
  try {
    const r = await fetch(`https://kosis.kr/openapi/${path}?${q}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    return Array.isArray(j) ? { rows: j } : { code: String(j?.err || 'BAD').slice(0, 6) };
  } catch (e) { return { code: e?.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH' }; }
}
const uniq = (rows, k) => [...new Set(rows.map((r) => r[k]).filter(Boolean))];
export async function GET() {
  if (!(process.env.KOSIS_API_KEY || '').trim()) return Response.json({ ok: false, code: 'CONFIG' }, { status: 500 });
  const tbl = (id, n) => ask('Param/statisticsParameterData.do', { method: 'getList', itmId: 'ALL', objL1: 'ALL', ...(n > 1 ? { objL2: 'ALL' } : {}), ...(n > 2 ? { objL3: 'ALL' } : {}), prdSe: 'M', newEstPrdCnt: '1', orgId: '116', tblId: id });
  const ids = ['DT_MLTM_2082', 'DT_MLTM_5328'];
  const [s1, s2, ...t] = await Promise.all([
    ask('statisticsSearch.do', { method: 'getList', searchNm: '미분양', resultCount: '40' }),
    ask('statisticsSearch.do', { method: 'getList', searchNm: '공사완료후 미분양', resultCount: '20' }),
    ...ids.flatMap((id) => [1, 2, 3].map((n) => tbl(id, n))),
  ]);
  const found = (s) => (s.rows ? s.rows.map((r) => [r.ORG_ID, r.TBL_ID, r.TBL_NM, r.STRT_PRD_DE, r.END_PRD_DE]) : s.code);
  return Response.json({
    search: found(s1), search2: found(s2),
    tables: t.map((x, i) => ({ id: ids[Math.floor(i / 3)], dims: (i % 3) + 1, code: x.code, n: x.rows?.length, ...(x.rows ? { nm: uniq(x.rows, 'TBL_NM'), prd: uniq(x.rows, 'PRD_DE'), itm: uniq(x.rows, 'ITM_NM'), unit: uniq(x.rows, 'UNIT_NM'), c1n: uniq(x.rows, 'C1_OBJ_NM'), c1: uniq(x.rows, 'C1_NM').slice(0, 30), c2n: uniq(x.rows, 'C2_OBJ_NM'), c2: uniq(x.rows, 'C2_NM').slice(0, 60), c3: uniq(x.rows, 'C3_NM').slice(0, 20), sample: x.rows.slice(0, 2) } : {}) })),
  }, { headers: { 'Cache-Control': 'public, s-maxage=600' } });
}
