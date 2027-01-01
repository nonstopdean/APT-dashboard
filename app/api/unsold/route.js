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
  const tbl = (id, n, cnt) => ask('Param/statisticsParameterData.do', { method: 'getList', itmId: 'ALL', ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`objL${i + 1}`, 'ALL'])), prdSe: 'M', newEstPrdCnt: String(cnt), orgId: '116', tblId: id });
  const [a, ...b] = await Promise.all([tbl('DT_MLTM_2082', 2, 37), tbl('DT_MLTM_5328', 4, 1), tbl('DT_MLTM_5328', 5, 1), tbl('DT_MLTM_5328', 4, 37)]);
  const pairs = {}; (a.rows || []).forEach((r) => { const k = `${r.C1_NM}|${r.C2_NM}`; (pairs[k] = pairs[k] || {})[r.PRD_DE] = r.DT; });
  const prds = a.rows ? uniq(a.rows, 'PRD_DE').sort() : [];
  return Response.json({
    a: a.code || a.rows.length, prds, pairs: Object.fromEntries(Object.entries(pairs).map(([k, v]) => [k, prds.map((p) => v[p] ?? '')])),
    b: b.map((x) => x.code || { n: x.rows.length, prd: uniq(x.rows, 'PRD_DE'), dims: [1, 2, 3, 4, 5].map((k) => [uniq(x.rows, `C${k}_OBJ_NM`), uniq(x.rows, `C${k}_NM`)]), itm: uniq(x.rows, 'ITM_NM'), sample: x.rows.slice(0, 400).map((r) => [r.C1_NM, r.C2_NM, r.C3_NM, r.C4_NM, r.PRD_DE, r.DT]) }),
  }, { headers: { 'Cache-Control': 'public, s-maxage=600' } });
}
