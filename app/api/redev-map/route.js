import { vworldDomains, PAUSE_KEY } from '../../../lib/land-use';
import { kvReady, kvGet, kvSetEx } from '../../../lib/kv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v356 준비: 브이월드가 필지 모양과 정비구역 이름을 같이 주는지 확인한다(정해진 한 곳, 1분에 한 번). 키·주소·오류 원문은 넣지 않는다.
export async function GET(request) {
  const key = (process.env.VWORLD_API_KEY || '').trim();
  if (!key || !kvReady()) return Response.json({ ok: false }, { status: 500 });
  if (await kvGet(PAUSE_KEY)) return Response.json({ ok: false, code: 'PAUSED' });
  if (await kvGet('rm:probe')) return Response.json({ ok: false, code: 'WAIT' });
  await kvSetEx('rm:probe', 1, 45);
  const [s, w, n, e] = [37.437, 127.131, 37.4385, 127.133];
  const doms = [...new Set(vworldDomains(request))];
  const wfs = (bbox, output) => ['https://api.vworld.kr/ned/wfs/getLandUseWFS', { typename: 'dt_d154', bbox, maxFeatures: '5', resultType: 'results', srsName: 'EPSG:4326', output }];
  const data = (layer) => ['https://api.vworld.kr/req/data', { service: 'data', request: 'GetFeature', version: '2.0', data: layer, geomFilter: `BOX(${w},${s},${e},${n})`, size: '5', format: 'json', crs: 'EPSG:4326' }];
  const list = [
    ['wfsYX', ...wfs(`${s},${w},${n},${e},EPSG:4326`, 'application/json')],
    ['wfsXY', ...wfs(`${w},${s},${e},${n},EPSG:4326`, 'application/json')],
    ['wfsXml', ...wfs(`${s},${w},${n},${e},EPSG:4326`, 'GML2')],
    ['parcel', ...data('LP_PA_CBND_BUBUN')],
  ];
  const out = [];
  for (const [name, base, p] of list) {
    for (const domain of doms) {
      const t = Date.now(); let r;
      try {
        const res = await fetch(`${base}?${new URLSearchParams({ key, domain, ...p })}`, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
        const text = await res.text();
        let j = null; try { j = JSON.parse(text); } catch (x) { /* XML */ }
        const f = j?.features || j?.response?.result?.featureCollection?.features || [];
        r = { name, d: doms.indexOf(domain), status: res.status, bytes: text.length, n: f.length, total: j?.totalFeatures ?? null, geom: f[0]?.geometry?.type, pt: f[0]?.geometry?.coordinates?.flat(3).slice(0, 2), props: Object.keys(f[0]?.properties || {}),
          names: f.slice(0, 3).map((x) => Object.entries(x.properties || {}).filter(([k]) => /nm|name/i.test(k)).map(([, v]) => String(v).slice(0, 300))),
          tags: f.length ? undefined : [...new Set(text.match(/<\/?[A-Za-z_:]{2,40}/g) || [])].slice(0, 25), code: (text.match(/INCORRECT_KEY|INVALID_[A-Z_]+|[A-Z]+_ERROR|NOT_FOUND|PARAM_[A-Z]+/) || [])[0] || null, ms: Date.now() - t };
      } catch (x) { r = { name, status: 0, code: x?.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH', ms: Date.now() - t }; }
      out.push(r);
      await new Promise((ok) => { setTimeout(ok, 400); });
      if (r.code !== 'INCORRECT_KEY') break;
    }
  }
  return Response.json({ ok: true, out }, { headers: { 'Cache-Control': 'no-store' } });
}
