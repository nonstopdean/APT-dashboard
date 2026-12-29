import { lotOf, parseTitle, normalizeTitle, unitsOf } from '../../../lib/building';
import { hedged } from '../../../lib/hedge';
import { dong10Of } from '../../../lib/land-use';
import { kvReady, kvGet, kvSetEx } from '../../../lib/kv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 40;

// v337: 지번 하나의 건축물대장 표제부. ?code=41131&dong=신흥동&jibun=123-4 → { ok, rows, total }. &units=1이면 호수별 용도 { ok, units }(v350).
// 사용자가 누른 지번만 하나씩 묻는다(몰아서 부르지 않음). 공개, 키·오류 원문 없음(코드만). 결과는 Upstash bld:v1:<동코드>|<지번>에 30일.
const TTL_S = 30 * 86400;
const fail = (code, status = 502) => Response.json({ ok: false, code }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const code = String(sp.get('code') || '').trim();
  const dong = String(sp.get('dong') || '').trim();
  const lot = lotOf(sp.get('jibun'));
  if (!/^\d{5}$/.test(code) || !/^[가-힣0-9·\s]{1,20}$/.test(dong) || !lot) return fail('BAD_INPUT', 400);
  const serviceKey = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (!serviceKey) return fail('NO_KEY', 500);

  let d10 = null;
  try { d10 = await dong10Of(code, dong); } catch (e) { return fail('DONG_FETCH'); }
  if (!d10) return fail('DONG_NOT_FOUND', 404);

  const units = sp.get('units') === '1';
  const key = `${units ? 'bldu:v1' : 'bld:v1'}:${d10}|${lot.plat}${lot.bun}${lot.ji}`;
  const done = (v) => Response.json({ ok: true, ...v }, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
  if (kvReady()) {
    try { const s = await kvGet(key); if (Array.isArray(units ? s?.units : s?.rows)) return done(s); } catch (e) { /* 새로 받는다 */ }
  }
  // v340: 건축HUB가 가끔 6초쯤 끌다가 503을 낸다(정상은 1초 안팎) → 2초 안에 답이 없으면 겹쳐서 다시 묻는다(모두 4번까지).
  const ask = (op, size, page) => hedged(async (signal) => {
    const url = `https://apis.data.go.kr/1613000/BldRgstHubService/${op}?serviceKey=${encodeURIComponent(serviceKey)}`
      + `&sigunguCd=${d10.slice(0, 5)}&bjdongCd=${d10.slice(5)}&platGbCd=${lot.plat}&bun=${lot.bun}&ji=${lot.ji}&numOfRows=${size}&pageNo=${page}&_type=json`;
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]) });
    if (res.status >= 500) throw new Error(`HTTP_${res.status}`);
    const r = parseTitle(await res.text());
    return r.error && !res.ok ? { error: `HTTP_${res.status}` } : r;
  }, { gapMs: 2000, max: 4 });

  let out = null;
  try {
    if (units) {
      // v350: 호수별 용도. 한 쪽 100줄, 5쪽(빌라는 보통 1쪽)까지만. 더 많으면(아파트 단지) 받지 않는다.
      const p = await ask('getBrExposPubuseAreaInfo', 100, 1);
      if (p.error) return fail(p.error);
      const all = [...p.rows]; const size = p.rows.length;
      if (size && p.total > size * 5) return fail('TOO_MANY', 422);
      for (let page = 2; all.length < p.total && page <= 5; page += 1) {
        // eslint-disable-next-line no-await-in-loop
        const q = await ask('getBrExposPubuseAreaInfo', 100, page);
        if (q.error) return fail(q.error);
        if (!q.rows.length) return fail('SHORT');
        all.push(...q.rows);
      }
      out = { units: unitsOf(all) };
    } else {
      const p = await ask('getBrTitleInfo', 50, 1);
      if (p.error) return fail(p.error);
      out = { rows: p.rows.map(normalizeTitle), total: p.total };
    }
  } catch (e) { return fail(/^HTTP_\d{3}$/.test(e?.message) ? e.message : e?.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH'); }
  if (!(out.units || out.rows).length) return Response.json({ ok: true, ...out }, { headers: { 'Cache-Control': 'public, s-maxage=600' } });
  if (kvReady()) { try { await kvSetEx(key, out, TTL_S); } catch (e) { /* 저장 못 해도 응답은 준다 */ } }
  return done(out);
}
