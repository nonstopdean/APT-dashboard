import { kvReady, kvGet, kvMGet } from '../../../lib/kv';
import { REGION_GROUPS } from '../../../lib/regions';
import { leafRegions, maxFromYm } from '../../../lib/daily-report';
import { citiesOf, normCity, todayCards } from '../../../lib/today-trades';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// v357: 「오늘 공개된 실거래」 — ?city=성남(&date=YYYYMMDD). 그날 아침 일일 신고 리포트에서 그 도시 거래만 카드로,
// 신고가가 아닌 거래는 단지·면적별 최고가 기록(daily:max, 약 3년)과 비교한다. 누구나 읽기, 키·원문 없음.
export async function GET(request) {
  const cities = citiesOf(leafRegions(REGION_GROUPS));
  const cityList = cities.map((c) => ({ city: c.city, sido: c.sido }));
  if (!kvReady()) return Response.json({ error: '저장소가 연결되지 않았어요.', cities: cityList, index: [] });
  const { searchParams } = new URL(request.url);
  const want = normCity(searchParams.get('city') || '성남');
  const city = cities.find((c) => c.city === want);
  if (!city) return Response.json({ error: '수도권 시·군 이름으로 찾아 주세요(예: 성남, 화성, 서울).', cities: cityList, index: [] }, { status: 404 });
  const index = (await kvGet('daily:index')) || [];
  const askDate = String(searchParams.get('date') || '').trim();
  const date = /^\d{8}$/.test(askDate) && index.includes(askDate) ? askDate : index[0];
  if (!date) return Response.json({ city: city.city, cities: cityList, index, date: null, total: 0, cards: [], byGu: [] });
  const keys = [`daily:report:${date}`, 'daily:backfill', ...city.gus.map((g) => `daily:max:${g.code}`)];
  let got = {};
  try { got = await kvMGet(keys); } catch (e) { got = {}; }
  const report = got[keys[0]] || null;
  const maxMaps = {};
  city.gus.forEach((g) => { maxMaps[g.code] = got[`daily:max:${g.code}`] || null; });
  const out = todayCards(report, city.gus, maxMaps);
  // 도시 칩용: 그날 도시별 건수
  const nByCode = new Map((report?.byRegion || []).map((r) => [r.code, r]));
  const cityCounts = cities.map((c) => ({
    city: c.city,
    n: c.gus.reduce((s, g) => s + (nByCode.get(g.code)?.n || 0), 0),
    h: c.gus.reduce((s, g) => s + (nByCode.get(g.code)?.h || 0), 0),
  })).filter((c) => c.n > 0).sort((a, b) => b.n - a.n);
  return Response.json({
    city: city.city, sido: city.sido, date, since: report?.since || null, index: index.slice(0, 60),
    cities: cityList, cityCounts,
    capped: (report?.total || 0) > (report?.trades || []).length,
    maxFrom: maxFromYm(got['daily:backfill']), // v362: 최고가 기록이 몇 년 몇 월부터인지(채우는 중이면 그 자리)
    ...out,
  }, { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=300' } });
}
