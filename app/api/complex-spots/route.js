import { kvReady } from '../../../lib/kv';
import { readCoords, writeCoords } from '../../../lib/geocode-store';
import { placeContextOf, jibunAddressOf, pickPlace, plausibleForRegion } from '../../../lib/geocode-pick';
import { geocodeViaKakaoRest } from '../../../lib/molit';
import { runPool } from '../../../lib/geocode-warm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

// v361: 단지 위치를 한꺼번에(「매수 추천」의 역·학교 거리용). 저장된 좌표를 먼저 쓰고, 없으면 실거래 지번으로 카카오 주소 검색을 해서 저장한다.
// POST { items: [{ k: '지역코드|동|단지명', j: 지번 }] } (120개까지) → { data: { [k]: {lat, lng} }, asked, found }
const MAX = 120;
const BUDGET_MS = 12000;

export async function POST(request) {
  const body = await request.json().catch(() => null);
  const items = (Array.isArray(body?.items) ? body.items : []).slice(0, MAX).map((x) => {
    const [code, dong, apt, extra] = String(x?.k || '').slice(0, 120).split('|');
    const place = placeContextOf(code);
    return place && dong && apt && extra === undefined ? { k: `${code}|${dong}|${apt}`, code, dong, apt, place, jibun: String(x.j || '').slice(0, 15) } : null;
  }).filter(Boolean);
  if (!items.length) return Response.json({ data: {}, asked: 0, found: 0 });
  let data = {};
  try { if (kvReady()) ({ data } = await readCoords(items.map((x) => x.k))); } catch (e) { data = {}; }
  const todo = items.filter((x) => !data[x.k]);
  const key = (process.env.KAKAO_REST_API_KEY || '').trim();
  const found = [];
  if (key && todo.length) {
    const t0 = Date.now();
    await runPool(todo, async (x) => {
      if (Date.now() - t0 > BUDGET_MS) return;
      const ctx = { place: x.place, dong: x.dong, aptName: x.apt };
      let c = null;
      try {
        const address = jibunAddressOf(x.code, x.dong, x.jibun);
        if (address) {
          const ask = () => fetch(`https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent(address)}&size=5`, { headers: { Authorization: `KakaoAK ${key}` }, cache: 'no-store', signal: AbortSignal.timeout(4000) });
          let r = await ask();
          for (let i = 0; i < 2 && r.status === 429; i += 1) { await new Promise((ok) => { setTimeout(ok, 700); }); r = await ask(); } // 한꺼번에 몰리면 카카오가 잠깐 막는다
          // 주소 검색은 road_address가 객체라 pickPlace가 보는 글자 칸으로 맞춘다
          if (r.ok) c = pickPlace(((await r.json())?.documents || []).map((d) => ({ x: d.x, y: d.y, address_name: d.address?.address_name || d.address_name, road_address_name: d.road_address?.address_name })), ctx);
        }
        if (!c) c = await geocodeViaKakaoRest(key, `${x.place.name} ${x.dong} ${x.apt}`, ctx);
      } catch (e) { c = null; }
      if (c && plausibleForRegion(x.code, c)) { data[x.k] = c; found.push({ key: x.k, lat: c.lat, lng: c.lng }); }
    }, 10);
    try { if (kvReady() && found.length) await writeCoords(found); } catch (e) { /* 저장 못 해도 이번 답은 준다 */ }
  }
  return Response.json({ data, asked: todo.length, found: found.length });
}
