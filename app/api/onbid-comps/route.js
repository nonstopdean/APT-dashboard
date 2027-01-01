import { runPoolRetry, lastNMonths } from '../../../lib/molit';
import { fetchHouseMonth } from '../../../lib/house-fetch';
import { lotOf } from '../../../lib/building';
import { compTypes, compRow, buildComps } from '../../../lib/onbid-comps';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v374: 공매 물건 하나의 실거래 비교 — ?code=41131&dong=수진동&jibun=4781-2&area=65.9&kind=연립주택
// 그 구의 최근 24개월 실거래(지난달들은 30일 저장)에서 같은 지번·같은 동만 고른다. 공개, 키·오류 원문 없음. 못 받은 달이 있으면 저장하지 않는다.
export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const g = (k) => String(sp.get(k) || '').trim();
  const no = (code, status) => Response.json({ ok: false, code }, { status, headers: { 'Cache-Control': 'no-store' } });
  const code = g('code'); const dong = g('dong'); const jibun = g('jibun'); const area = Number(g('area')); const types = compTypes(g('kind'));
  if (!/^\d{5}$/.test(code) || code.endsWith('000') || !/^[가-힣0-9·\s]{1,20}$/.test(dong) || (jibun && !lotOf(jibun)) || !(area > 0 && area < 1000) || !types.length) return no('BAD_INPUT', 400);
  const key = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (!key) return no('CONFIG', 500);
  const yms = lastNMonths(24).sort();
  const end = Date.now() + 40000;
  const tasks = types.flatMap((type) => yms.slice().reverse().map((ym) => async () => {
    const at = Date.now();
    if (at > end) return { error: 'TIMEOUT' };
    let r; try { r = await fetchHouseMonth(key, type, code, ym); } catch { r = { error: 'FETCH' }; }
    const took = Date.now() - at; // 국토부 초당 한도: 저장본이 아니면 한 줄에 0.7초 간격(lot-trades와 같음)
    if (took > 100 && took < 700) await new Promise((ok) => { setTimeout(ok, 700 - took); });
    return r;
  }));
  const got = await runPoolRetry(tasks, 4);
  const failed = got.filter((r) => r.error).length;
  if (failed === got.length) return no('MOLIT', 502);
  const since = `${yms[12]}01`; // 최근 12개월
  const c = buildComps(got.flatMap((r) => r.items || []).map(compRow), { dong, jibun, area, since });
  return Response.json({ ok: true, from: yms[0], since, failed, ...c }, { headers: { 'Cache-Control': failed ? 'no-store' : 'public, s-maxage=21600, stale-while-revalidate=3600' } });
}
