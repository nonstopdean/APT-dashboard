import { runPool, lastNMonths } from '../../../lib/molit';
import { normalizeHouse } from '../../../lib/house-trades';
import { fetchHouseMonth } from '../../../lib/house-fetch';
import { lotOf } from '../../../lib/building';
import { tradesOfLot } from '../../../lib/lot-trades';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v351: 지번 하나의 최근 5년 연립·다세대 매매. ?code=41131&dong=수진동&jibun=1298 → { ok, from, trades, failed }.
// &part=1은 최근 24개월, 2는 그 앞 36개월(화면이 나눠 받는다), 없으면 전부.
// 구 전체 달 자료(지난달들은 30일 저장)를 받아 그 지번만 고른다. 공개, 키·오류 원문 없음. 못 받은 달이 있으면 오래 저장하지 않는다.
const MONTHS = 60;
export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const code = String(sp.get('code') || '').trim();
  const dong = String(sp.get('dong') || '').trim();
  const jibun = String(sp.get('jibun') || '').trim();
  const bad = (c, status) => Response.json({ ok: false, code: c }, { status, headers: { 'Cache-Control': 'no-store' } });
  if (!/^\d{5}$/.test(code) || code.endsWith('000') || !/^[가-힣0-9·\s]{1,20}$/.test(dong) || !lotOf(jibun)) return bad('BAD_INPUT', 400);
  const serviceKey = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (!serviceKey) return bad('NO_KEY', 500);

  const end = Date.now() + 40000;
  // 동시 4개가 쉬지 않고 물으면 국토부 초당 한도에 걸려 45초·12개월 누락(v351 첫 측정) → 저장본이 아니면(0.1초 넘게 걸리면) 한 줄에 0.7초 간격
  const one = async (ym) => {
    const at = Date.now();
    if (at > end) return { ym, error: 'TIMEOUT' };
    let r;
    try { r = { ym, ...(await fetchHouseMonth(serviceKey, 'rowhouse', code, ym)) }; } catch (e) { r = { ym, error: 'FETCH' }; }
    const took = Date.now() - at;
    if (took > 100 && took < 700) await new Promise((ok) => { setTimeout(ok, 700 - took); });
    return r;
  };
  const part = sp.get('part');
  const newest = lastNMonths(MONTHS).sort().reverse();
  const yms = part === '1' ? newest.slice(0, 24) : part === '2' ? newest.slice(24) : newest;
  let got = await runPool(yms.map((ym) => () => one(ym)), 4);
  const miss = got.filter((r) => r.error).map((r) => r.ym);
  if (miss.length && miss.length < yms.length) { // 몰려서 막힌 달만 잠깐 쉬고 한 번 더
    await new Promise((r) => { setTimeout(r, 1200); });
    const again = await runPool(miss.map((ym) => () => one(ym)), 2);
    got = got.filter((r) => !r.error).concat(again);
  }
  const failed = got.filter((r) => r.error).length;
  if (failed === yms.length) return bad(got[0].error, 502);
  const trades = tradesOfLot(got.flatMap((r) => r.items || []).map((x) => normalizeHouse(x, 'rowhouse')), dong, jibun);
  return Response.json({ ok: true, from: yms.slice().sort()[0], trades, failed }, { headers: { 'Cache-Control': failed ? 'no-store' : 'public, s-maxage=21600, stale-while-revalidate=3600' } });
}
