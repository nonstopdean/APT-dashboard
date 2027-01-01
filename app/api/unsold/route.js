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
  const meta = (id) => ask('statisticsData.do', { method: 'getMeta', type: 'ITM', orgId: '116', tblId: id });
  const at = (ym) => ask('Param/statisticsParameterData.do', { method: 'getList', itmId: 'ALL', objL1: 'ALL', objL2: 'ALL', prdSe: 'M', startPrdDe: ym, endPrdDe: ym, orgId: '116', tblId: 'DT_MLTM_2082' });
  const yms = ['202310', '202510', '202606', '202607', '202610'];
  const [m1, m2, ...a] = await Promise.all([meta('DT_MLTM_2082'), meta('DT_MLTM_5328'), ...yms.map(at)]);
  const pairs = {}; a.forEach((x, i) => (x.rows || []).forEach((r) => { const k = `${r.C1_NM}|${r.C2_NM}`; (pairs[k] = pairs[k] || ['', '', '', '', ''])[i] = r.DT; }));
  const mm = (x) => x.code || x.rows.map((r) => [r.OBJ_ID, r.OBJ_NM, r.ITM_ID, r.ITM_NM, r.UP_ITM_ID].join('|'));
  return Response.json({ codes: a.map((x) => x.code || x.rows.length), pairs, m1: mm(m1), m2: mm(m2), m2keys: m2.rows && Object.keys(m2.rows[0]) }, { headers: { 'Cache-Control': 'public, s-maxage=600' } });
}
