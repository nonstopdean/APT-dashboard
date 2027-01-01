import { collectOnbid, groupOnbid, USES } from '../../../lib/onbid';
import { hedged } from '../../../lib/hedge';
import { REGION_GROUPS } from '../../../lib/regions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v370: 온비드 공매 부동산(매각) — ?sido=경기도&use=10200(용도). 한꺼번에 물으면 온비드가 30초 만에 끊는 일이 있어 용도마다 따로 묻는다. 공공데이터포털 키(MOLIT_SERVICE_KEY, 같은 계정이면 활용신청만 하면 됨)로 묻는다.
// 공개, 키·오류 원문 없음(code만), CDN 3시간. 신청 전이면 code NOT_APPLIED.
const BASE = 'https://apis.data.go.kr/B010003/OnbidRlstListSrvc2/getRlstCltrList2';
export async function GET(request) {
  const no = (code, status) => Response.json({ ok: false, code }, { status, headers: { 'Cache-Control': 'no-store' } });
  const sp = new URL(request.url).searchParams;
  const sido = sp.get('sido') || ''; const use = sp.get('use') || '10200';
  if (!REGION_GROUPS.some((g) => g.sido === sido) || !USES.some(([k]) => k === use)) return no('BAD_INPUT', 400);
  let key = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (!key) return no('CONFIG', 500);
  try { key = decodeURIComponent(key); } catch { /* 이미 풀린 키 */ }
  const merged = sido === '광주광역시' || sido === '전라남도'; // 2026.7 합쳐진 시·도는 새 이름부터
  const stop = AbortSignal.timeout(50000);
  // 정상은 1~3초인데 가끔 20초 넘게 끌다가 504를 낸다 → 5초 안에 답이 없으면 겹쳐서 다시 묻는다(모두 4번까지).
  const get = (params) => hedged(async (signal) => {
    const res = await fetch(`${BASE}?${new URLSearchParams({ serviceKey: key, ...params })}`, { cache: 'no-store', signal: AbortSignal.any([signal, stop]) });
    if (res.status >= 500) throw new Error(`HTTP_${res.status}`);
    return { status: res.status, text: await res.text() };
  }, { gapMs: 5000, max: 4 });
  try {
    const r = await collectOnbid(get, merged ? ['전남광주통합특별시', sido] : [sido], { use });
    if (r.error) return no(r.error, 502);
    const t = new Date(Date.now() + 9 * 3600e3).toISOString().replace(/\D/g, '').slice(0, 12);
    const mine = new Set(REGION_GROUPS.find((g) => g.sido === sido).items.map((x) => x.code));
    const items = groupOnbid(r.items, REGION_GROUPS, t).filter((x) => !merged || mine.has(x.code));
    return Response.json({ ok: true, sido, use, at: t, raw: r.items.length, cut: r.cut, items, source: '한국자산관리공사 온비드' }, { headers: { 'Cache-Control': 'public, s-maxage=10800, stale-while-revalidate=10800' } });
  } catch (e) { return no(stop.aborted ? 'TIMEOUT' : /^HTTP_\d+$/.test(e?.message) ? e.message : 'FETCH', 502); }
}
