import { LAWS, parseBills, countStages, pickBills } from '../../../lib/bills';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// v332: 부동산·세법 법안 진행 단계(열린국회정보, ASSEMBLY_API_KEY, 22대 국회). 공개, 키·오류 원문 없음, CDN 6시간.
// 응답: { ok, laws:[{id,short,group,broad,ok,code?,total,got,counts}], near, passed, fresh }
export async function GET() {
  const key = (process.env.ASSEMBLY_API_KEY || '').trim();
  if (!key) return Response.json({ ok: false, error: '서버에 ASSEMBLY_API_KEY가 설정되지 않았어요.' }, { status: 500 });
  const all = [];
  const laws = await Promise.all(LAWS.map(async (law) => {
    const base = { id: law.id, short: law.short, group: law.group, broad: !!law.broad };
    const url = `https://open.assembly.go.kr/portal/openapi/TVBPMBILL11?KEY=${encodeURIComponent(key)}&Type=json&pIndex=1&pSize=500&AGE=22&BILL_NAME=${encodeURIComponent(law.q)}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
      if (!res.ok) return { ...base, ok: false, code: `HTTP_${res.status}` };
      const p = parseBills(await res.json(), law);
      if (p.error) return { ...base, ok: false, code: p.error };
      all.push(...p.bills);
      return { ...base, ok: true, total: p.total, got: p.bills.length, counts: countStages(p.bills) };
    } catch (e) {
      return { ...base, ok: false, code: e?.name === 'AbortError' ? 'TIMEOUT' : 'FETCH' };
    } finally {
      clearTimeout(timer);
    }
  }));
  const ok = laws.some((l) => l.ok);
  const since = new Date(Date.now() + 9 * 3600e3 - 365 * 86400e3).toISOString().slice(0, 10);
  return Response.json({ ok, since, laws, ...pickBills(all, { since }) }, {
    status: ok ? 200 : 502,
    headers: { 'Cache-Control': laws.every((l) => l.ok) ? 'public, s-maxage=21600, stale-while-revalidate=3600' : 'no-store' },
  });
}
