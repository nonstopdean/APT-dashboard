import { lotOf, parseTitle, normalizeTitle } from '../../../lib/building';
import { hedged } from '../../../lib/hedge';
import { dong10Of } from '../../../lib/land-use';
import { kvReady, kvGet, kvSetEx } from '../../../lib/kv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

// v337: 지번 하나의 건축물대장 표제부. ?code=41131&dong=신흥동&jibun=123-4 → { ok, rows, total }.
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

  const key = `bld:v1:${d10}|${lot.plat}${lot.bun}${lot.ji}`;
  const done = (v) => Response.json({ ok: true, ...v }, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
  if (kvReady()) {
    try { const s = await kvGet(key); if (Array.isArray(s?.rows)) return done(s); } catch (e) { /* 새로 받는다 */ }
  }
  const url = `https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo?serviceKey=${encodeURIComponent(serviceKey)}`
    + `&sigunguCd=${d10.slice(0, 5)}&bjdongCd=${d10.slice(5)}&platGbCd=${lot.plat}&bun=${lot.bun}&ji=${lot.ji}&numOfRows=50&pageNo=1&_type=json`;
  // v340: 건축HUB가 가끔 6초쯤 끌다가 503을 낸다(정상은 1초 안팎) → 2초 안에 답이 없으면 겹쳐서 다시 묻는다(모두 4번까지).
  let p = null;
  try {
    p = await hedged(async (signal) => {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]) });
      if (res.status >= 500) throw new Error(`HTTP_${res.status}`);
      const r = parseTitle(await res.text());
      return r.error && !res.ok ? { error: `HTTP_${res.status}` } : r;
    }, { gapMs: 2000, max: 4 });
  } catch (e) { return fail(/^HTTP_\d{3}$/.test(e?.message) ? e.message : e?.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH'); }
  if (p.error) return fail(p.error);
  const out = { rows: p.rows.map(normalizeTitle), total: p.total };
  if (out.rows.length && kvReady()) { try { await kvSetEx(key, out, TTL_S); } catch (e) { /* 저장 못 해도 응답은 준다 */ } }
  if (!out.rows.length) return Response.json({ ok: true, ...out }, { headers: { 'Cache-Control': 'public, s-maxage=600' } });
  return done(out);
}
