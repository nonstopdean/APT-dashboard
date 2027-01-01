import { buildUnsold } from '../../../lib/unsold';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 45;

// v369: 시·군·구별 미분양과 준공 후 미분양, 최근 25개월. 통계청(KOSIS_API_KEY). 공개, 키·오류 원문 없음(code만), CDN 12시간.
// KOSIS는 한 번에 받을 수 있는 칸 수가 정해져 있어(넘으면 오류 31) 7달씩 나눠 묻는다. 보통 두 달 전 자료가 월말에 올라온다.
const MONTHS = 28; const STEP = 7;
const ymBack = (n) => { const d = new Date(Date.now() + 9 * 3600e3); const t = d.getUTCFullYear() * 12 + d.getUTCMonth() - n; return `${Math.floor(t / 12)}${String((t % 12) + 1).padStart(2, '0')}`; };
async function ask(key, tblId, extra, from, to) {
  const q = new URLSearchParams({
    method: 'getList', apiKey: key, format: 'json', jsonVD: 'Y', orgId: '116', tblId, itmId: 'ALL', objL1: 'ALL', objL2: 'ALL', ...extra, prdSe: 'M', startPrdDe: from, endPrdDe: to,
  });
  for (let i = 0; i < 2; i += 1) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const r = await fetch(`https://kosis.kr/openapi/Param/statisticsParameterData.do?${q}`, { cache: 'no-store', signal: AbortSignal.timeout(18000) });
      // eslint-disable-next-line no-await-in-loop
      const j = await r.json();
      if (Array.isArray(j)) return j;
      if (String(j?.err) === '30') return []; // 아직 자료가 없는 기간
      if (i) throw new Error(`KOSIS_${String(j?.err || '').replace(/\D/g, '').slice(0, 3)}`);
    } catch (e) { if (i) throw new Error(/^KOSIS_/.test(e?.message) ? e.message : e?.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH'); }
  }
  return [];
}
export async function GET() {
  const fail = (code, status) => Response.json({ ok: false, code }, { status, headers: { 'Cache-Control': 'no-store' } });
  const key = (process.env.KOSIS_API_KEY || '').trim();
  if (!key) return fail('CONFIG', 500);
  const spans = []; for (let b = MONTHS - 1; b >= 0; b -= STEP) spans.push([ymBack(b), ymBack(Math.max(0, b - STEP + 1))]);
  const total = { objL3: '13102871088C.0001', objL4: '13102871088D.0001' }; // 부문 계 · 규모 계
  try {
    const [all, done] = await Promise.all([['DT_MLTM_2082', {}], ['DT_MLTM_5328', total]]
      .map(async ([id, x]) => (await Promise.all(spans.map(([f, t]) => ask(key, id, x, f, t)))).flat()));
    const data = buildUnsold(all, done);
    if (!data) return fail('EMPTY', 502);
    return Response.json({ ok: true, ...data, source: '국토교통부 미분양주택현황(통계청 KOSIS)' }, { headers: { 'Cache-Control': 'public, s-maxage=43200, stale-while-revalidate=86400' } });
  } catch (e) { return fail(/^(KOSIS_\d*|TIMEOUT|FETCH)$/.test(e?.message) ? e.message : 'FAIL', 502); }
}
