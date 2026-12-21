import { ECOS_SERIES, parseEcos, summarizeSeries } from '../../../lib/ecos';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

// v329: 금리·가계대출(한국은행 ECOS, ECOS_API_KEY). 공개, 키·오류 원문 없음, CDN 12시간.
// 응답: { ok, series:[{id,name,unit,kind,ok,code?,t,v,prev,year,rows:[{t,v}] (최근 25개월)}] }
const ymOf = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

export async function GET() {
  const key = (process.env.ECOS_API_KEY || '').trim();
  if (!key) return Response.json({ ok: false, error: '서버에 ECOS_API_KEY가 설정되지 않았어요.' }, { status: 500 });
  const now = new Date(Date.now() + 9 * 3600e3);
  const end = ymOf(now);
  const start = ymOf(new Date(Date.UTC(now.getUTCFullYear() - 2, now.getUTCMonth() - 1, 1)));
  const series = await Promise.all(ECOS_SERIES.map(async (s) => {
    const base = { id: s.id, name: s.name, unit: s.unit, kind: s.kind };
    const url = `https://ecos.bok.or.kr/api/StatisticSearch/${encodeURIComponent(key)}/json/kr/1/100/${s.stat}/M/${start}/${end}/${s.item}`;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 10000);
      const res = await fetch(url, { cache: 'no-store', signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) return { ...base, ok: false, code: `HTTP_${res.status}` };
      const p = parseEcos(await res.json());
      if (p.error) return { ...base, ok: false, code: p.error };
      const sum = summarizeSeries(p.rows, s.kind);
      if (!sum) return { ...base, ok: false, code: 'EMPTY' };
      return { ...base, ok: true, ...sum, rows: p.rows.slice(-25) };
    } catch (e) {
      return { ...base, ok: false, code: e?.name === 'AbortError' ? 'TIMEOUT' : 'FETCH' };
    }
  }));
  const ok = series.some((s) => s.ok);
  return Response.json({ ok, series }, {
    status: ok ? 200 : 502,
    headers: { 'Cache-Control': ok ? 'public, s-maxage=43200, stale-while-revalidate=3600' : 'no-store' },
  });
}
