import { fetchLandUse } from '../../../lib/vworld';
import { makeGate } from '../../../lib/daily-report';
import { pnuOf, landUseNames, parcelFacts } from '../../../lib/redev-compare';
import { LU_TTL, ASK_GAP_MS, PAUSE_KEY, luKey, vworldDomains, dong10Of } from '../../../lib/land-use';
import { kvReady, kvGet, kvMSet } from '../../../lib/kv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 20;

// v338: 지번 하나가 정비구역 안인지. ?code=41131&dong=신흥동&jibun=2621 → { ok, state, redev, other, use, permit, plan, at }.
// 사용자가 누른 지번만 하나씩 묻고 redev-compare와 같은 저장분(lu:v1:<PNU>, 60일)을 쓴다. 브이월드가 쉬는 중(lu:pause)이면 묻지 않는다.
// 공개, 키·오류 원문 없음(코드만).
const gate = makeGate(ASK_GAP_MS);
const fail = (code, status = 502) => Response.json({ ok: false, code }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const code = String(sp.get('code') || '').trim();
  const dong = String(sp.get('dong') || '').trim();
  const jibun = String(sp.get('jibun') || '').trim();
  if (!/^\d{5}$/.test(code) || !/^[가-힣0-9·\s]{1,20}$/.test(dong) || !pnuOf('0000000000', jibun)) return fail('BAD_INPUT', 400);
  const key = (process.env.VWORLD_API_KEY || '').trim();
  if (!key) return fail('NO_KEY', 500);

  let d10 = null;
  try { d10 = await dong10Of(code, dong); } catch (e) { return fail('DONG_FETCH'); }
  const pnu = pnuOf(d10, jibun);
  if (!pnu) return fail('DONG_NOT_FOUND', 404);

  const done = (names, at) => Response.json({ ok: true, ...parcelFacts(names), at }, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
  if (kvReady()) {
    try {
      const s = await kvGet(luKey(pnu));
      if (Array.isArray(s?.n) && s.n.length && Date.now() - Number(s.at || 0) < LU_TTL) return done(s.n, Number(s.at));
      if (await kvGet(PAUSE_KEY)) return fail('PAUSED', 503);
    } catch (e) { /* 저장분을 못 읽으면 새로 묻는다 */ }
  }
  let r = null;
  try { await gate(); r = await fetchLandUse(key, pnu, vworldDomains(request)); } catch (e) { return fail('FETCH'); }
  const names = landUseNames(r.rows);
  if (!names.length) return fail(r.code && !/^(OK|NOT_FOUND|INFO-?\d*)$/.test(r.code) ? 'UPSTREAM' : 'EMPTY', 404);
  const at = Date.now();
  if (kvReady()) { try { await kvMSet([[luKey(pnu), { n: names, at }]]); } catch (e) { /* 저장 못 해도 응답은 준다 */ } }
  return done(names, at);
}
