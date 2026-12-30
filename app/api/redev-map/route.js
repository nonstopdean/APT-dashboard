import { vworldDomains, PAUSE_KEY, ASK_GAP_MS } from '../../../lib/land-use';
import { kvReady, kvGet, kvMGet, kvMSet, kvSetEx } from '../../../lib/kv';
import { runPool } from '../../../lib/molit';
import { makeGate } from '../../../lib/daily-report';
import {
  N, T_LAT, T_LNG, MAX_TILES, ASK_TILES, tileRange, tileCount, tilesOf, tileId, blockId, namesOf, kindOf, otherNameOf, onlyTouched, paint, toRuns,
} from '../../../lib/redev-map';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v356: 재개발 구역 지도. ?b=y0,x0,y1,x1(타일 번호) → { tiles: { 'y_x': 0 | {r,o,d,reg,on,at} }, left }. 받지 못한 타일은 빠져 있다.
// 브이월드 「토지이용계획」 필지 지도(getLandUseWFS)는 한 번에 필지 모양과 지역·지구 이름을 준다(한 번에 1000필지까지).
// 결과는 Upstash rz:v2:<블록>(타일 8×8)에 두고 6일 지나면 다시 묻는다. 몰아 부르지 않게 한 번에 24곳·하루 2500곳까지(v335 때 차단당함).
// ?cron=1 = 성남 수정·중원 원도심에서 오래된 곳부터 새로 읽는다(매일 밤, 약 엿새에 한 바퀴).
const FRESH_MS = 6 * 86400e3;
const PER_CALL = 24;
const PER_CRON = 80;
const PER_DAY = 2500;
const SEONGNAM = { swLat: 37.422, neLat: 37.466, swLng: 127.112, neLng: 127.18 };
const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
const bkey = (id) => `rz:v2:${id}`;
let goodDomain = null;

async function ask(key, domains, box) {
  for (const domain of goodDomain ? [goodDomain] : domains) {
    const q = new URLSearchParams({ key, domain, typename: 'dt_d154', bbox: `${box.join(',')},EPSG:4326`, maxFeatures: '1000', resultType: 'results', srsName: 'EPSG:4326', output: 'application/json' });
    // eslint-disable-next-line no-await-in-loop
    const res = await fetch(`https://api.vworld.kr/ned/wfs/getLandUseWFS?${q}`, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    // eslint-disable-next-line no-await-in-loop
    const text = await res.text();
    let j = null; try { j = JSON.parse(text); } catch (e) { /* 오류 응답은 XML */ }
    if (Array.isArray(j?.features)) { goodDomain = domain; return { f: j.features, total: Number(j.totalFeatures) || j.features.length }; }
    if (!/INCORRECT_KEY/.test(text)) throw new Error('BAD');
  }
  throw new Error('KEY');
}
async function dongName(code10, pt, memo) {
  if (memo[code10] !== undefined) return memo[code10];
  const k = `bjn:v1:${code10}`;
  const s = await kvGet(k).catch(() => null);
  if (s?.n) { memo[code10] = s.n; return s.n; }
  memo[code10] = null;
  const kakao = (process.env.KAKAO_REST_API_KEY || '').trim();
  if (!kakao || !pt) return null;
  try {
    const r = await fetch(`https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${pt[0]}&y=${pt[1]}`, { headers: { Authorization: `KakaoAK ${kakao}` }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
    const d = ((await r.json())?.documents || []).find((x) => x.region_type === 'B' && x.code === code10);
    const n = d ? (d.region_4depth_name || d.region_3depth_name) : null;
    if (n) { memo[code10] = n; await kvMSet([[k, { n }]]); }
  } catch (e) { /* 동 이름 없이 진행 */ }
  return memo[code10];
}
async function readTile(key, domains, gate, y, x, memo) {
  const [s, w] = [y * T_LAT, x * T_LNG];
  const fix = (v) => v.toFixed(6);
  const box = (a, b, c, d) => [a, b, c, d].map(fix);
  await gate();
  let { f, total } = await ask(key, domains, box(s, w, s + T_LAT, w + T_LNG));
  if (total > f.length) { // 필지가 1000개를 넘으면 넷으로 나눠 다시
    f = [];
    for (const [i, j] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      // eslint-disable-next-line no-await-in-loop
      await gate();
      // eslint-disable-next-line no-await-in-loop
      const p = await ask(key, domains, box(s + (i * T_LAT) / 2, w + (j * T_LNG) / 2, s + ((i + 1) * T_LAT) / 2, w + ((j + 1) * T_LNG) / 2));
      if (p.total > p.f.length) throw new Error('DENSE');
      f = f.concat(p.f);
    }
  }
  const grid = new Uint8Array(N * N); const by = {}; let reg = null; let on = null;
  const seen = new Set();
  f.forEach((q) => {
    const p = q.properties || {};
    if (seen.has(p.pnu)) return; seen.add(p.pnu);
    const names = namesOf(p); const kind = kindOf(names);
    if (!kind) return;
    paint(grid, q.geometry, y, x, onlyTouched(p) ? 3 : kind);
    const c = String(p.pnu || '').slice(0, 10); by[c] = by[c] || { n: 0, pt: q.geometry?.coordinates?.flat(2)[0] }; by[c].n += 1;
    const r = String(p.frst_regist_dt || '').replace(/\D/g, '').slice(0, 8); if (r.length === 8 && (!reg || r > reg)) reg = r;
    if (kind === 2) on = otherNameOf(names);
  });
  const r = toRuns(grid, 1); const o = toRuns(grid, 2); const c3 = toRuns(grid, 3);
  if (!r.length && !o.length) return { at: Date.now() };
  const d = {};
  for (const [c, v] of Object.entries(by)) {
    // eslint-disable-next-line no-await-in-loop
    const n = await dongName(c, v.pt, memo); if (n) d[n] = (d[n] || 0) + v.n;
  }
  return { r, ...(o.length ? { o } : {}), ...(c3.length ? { p: c3 } : {}), d, ...(reg ? { reg } : {}), ...(on ? { on } : {}), at: Date.now() };
}

export async function GET(request) {
  const t0 = Date.now();
  const json = (body, status, cache) => Response.json(body, { status, headers: { 'Cache-Control': cache } });
  const key = (process.env.VWORLD_API_KEY || '').trim();
  if (!key || !kvReady()) return json({ ok: false, code: 'CONFIG' }, 500, 'no-store');
  const sp = new URL(request.url).searchParams;
  const cron = sp.has('cron');
  if (sp.has('dbg')) { // 임시
    const out = {};
    for (const [y, x] of [[14974, 42387], [14978, 42377], [14978, 42378], [14976, 42383]]) {
      const box = [y * T_LAT, x * T_LNG, (y + 1) * T_LAT, (x + 1) * T_LNG].map((v) => v.toFixed(6));
      const { f, total } = await ask(key, [...new Set(vworldDomains(request))], box);
      const c = {}; const js = {}; let len = 0; let cut = 0; const dates = {};
      f.forEach((q) => { const P = q.properties; const raw = String(P.prpos_area_dstrc_nm_list || ''); len = Math.max(len, raw.length); if ((raw.match(/,/g) || []).length !== (String(P.cnflc_at_nm_list).match(/,/g) || []).length) cut += 1; dates[P.frst_regist_dt] = (dates[P.frst_regist_dt] || 0) + 1; raw.split(',').forEach((n) => { c[n] = (c[n] || 0) + 1; }); if (/정비/.test(raw)) js[P.mnnm + '-' + P.slno] = 1; });
      out[`${y}_${x}`] = { total, n: f.length, len, cut, dates, names: Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 40), js: Object.keys(js).filter((_, i) => i % 40 === 0).slice(0, 12), one: f.filter((q) => ['1900', '3309'].includes(String(q.properties.mnnm).replace(/^0+/, ''))).map((q) => [q.properties.pnu, q.properties.prpos_area_dstrc_nm_list, q.properties.prpos_area_dstrc_code_list]).slice(0, 2) };
      await new Promise((r) => { setTimeout(r, 300); });
    }
    return json(out, 200, 'public, s-maxage=600');
  }
  const n = String(sp.get('b') || '').split(',').map(Number);
  const range = cron ? tileRange(SEONGNAM) : { y0: n[0], x0: n[1], y1: n[2], x1: n[3] };
  const okRange = Object.values(range).every(Number.isInteger) && range.y0 >= 33 / T_LAT && range.y1 <= 39 / T_LAT && range.x0 >= 124 / T_LNG && range.x1 <= 132 / T_LNG
    && range.y1 >= range.y0 && range.x1 >= range.x0 && tileCount(range) <= MAX_TILES;
  if (!okRange) return json({ ok: false, code: 'BAD_INPUT' }, 400, 'no-store');
  try {
    const list = tilesOf(range);
    const blocks = [...new Set(list.map(([y, x]) => blockId(y, x)))];
    const saved = await kvMGet(blocks.map(bkey));
    const get = (y, x) => saved[bkey(blockId(y, x))]?.[tileId(y, x)];
    const stale = list.filter(([y, x]) => !(Date.now() - (get(y, x)?.at || 0) < FRESH_MS));
    // 없는 곳 먼저, 그다음 오래된 곳
    const todo = [...stale.filter(([y, x]) => !get(y, x)), ...stale.filter(([y, x]) => get(y, x)).sort((a, b) => get(...a).at - get(...b).at)];
    const may = cron || tileCount(range) <= ASK_TILES;
    let paused = false; let failed = 0; const fresh = {}; const why = {};
    if (todo.length && may) {
      const dayKey = `rz:day:${kst()}`;
      const st = await kvMGet([PAUSE_KEY, dayKey]);
      const used = Number(st[dayKey]) || 0;
      paused = !!st[PAUSE_KEY] || used >= PER_DAY;
      if (!paused) {
        const gate = makeGate(ASK_GAP_MS); const memo = {}; const domains = [...new Set(vworldDomains(request))];
        let asked = 0;
        await runPool(todo.slice(0, cron ? PER_CRON : PER_CALL).map(([y, x]) => async () => {
          if (failed >= 4 || Date.now() - t0 > (cron ? 40000 : 20000)) return;
          asked += 1;
          try { fresh[tileId(y, x)] = [blockId(y, x), await readTile(key, domains, gate, y, x, memo)]; failed = 0; } catch (e) {
            const c = /^(BAD|KEY|DENSE)$/.test(e?.message) ? e.message : e?.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH';
            why[c] = (why[c] || 0) + 1; if (c !== 'DENSE') failed += 1;
          }
        }), 3);
        const ids = Object.entries(fresh);
        if (ids.length) {
          // 그 사이 다른 요청이 저장했을 수 있어 다시 읽어 합친다
          const bs = [...new Set(ids.map(([, v]) => v[0]))];
          const now = await kvMGet(bs.map(bkey));
          const put = bs.map((b) => [bkey(b), { ...(now[bkey(b)] || {}), ...Object.fromEntries(ids.filter(([, v]) => v[0] === b).map(([k, v]) => [k, v[1]])) }]);
          await kvMSet(put); put.forEach(([k, v]) => { saved[k] = v; });
        }
        await kvSetEx(dayKey, used + asked, 2 * 86400);
        if (failed >= 4) { paused = true; await kvSetEx(PAUSE_KEY, 1, 900); }
      }
    }
    const tiles = {}; let left = 0;
    list.forEach(([y, x]) => { const t = get(y, x); if (!t) { left += 1; return; } tiles[tileId(y, x)] = t.r || t.o ? t : 0; });
    const info = { ok: true, left, paused, asked: Object.keys(fresh).length, ...(Object.keys(why).length ? { why } : {}), ms: Date.now() - t0 };
    if (cron) return json({ ...info, stale: todo.length }, 200, 'no-store');
    return json({ ...info, wide: !may, tiles }, 200, left ? 'no-store' : 'public, s-maxage=1800');
  } catch (e) { return json({ ok: false, code: 'STORE' }, 502, 'no-store'); }
}
