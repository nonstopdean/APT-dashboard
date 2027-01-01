import { collectOnbid, groupOnbid } from '../../../lib/onbid';
import { REGION_GROUPS } from '../../../lib/regions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v370: 온비드 공매 부동산(매각) — ?sido=경기도. 공공데이터포털 키(MOLIT_SERVICE_KEY, 같은 계정이면 활용신청만 하면 됨)로 묻는다.
// 공개, 키·오류 원문 없음(code만), CDN 3시간. 신청 전이면 code NOT_APPLIED.
const BASE = 'https://apis.data.go.kr/B010003/OnbidRlstListSrvc2/getRlstCltrList2';
export async function GET(request) {
  const no = (code, status) => Response.json({ ok: false, code }, { status, headers: { 'Cache-Control': 'no-store' } });
  const sido = new URL(request.url).searchParams.get('sido') || '';
  if (!REGION_GROUPS.some((g) => g.sido === sido)) return no('BAD_INPUT', 400);
  let key = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (!key) return no('CONFIG', 500);
  try { key = decodeURIComponent(key); } catch { /* 이미 풀린 키 */ }
  const merged = sido === '광주광역시' || sido === '전라남도'; // 2026.7 합쳐진 시·도는 새 이름부터
  const stop = AbortSignal.timeout(50000);
  const get = async (params) => {
    const res = await fetch(`${BASE}?${new URLSearchParams({ serviceKey: key, ...params })}`, { cache: 'no-store', signal: stop });
    return { status: res.status, text: await res.text() };
  };
  try {
    const r = await collectOnbid(get, merged ? ['전남광주통합특별시', sido] : [sido]);
    if (r.error) return no(r.error, 502);
    const t = new Date(Date.now() + 9 * 3600e3).toISOString().replace(/\D/g, '').slice(0, 12);
    const mine = new Set(REGION_GROUPS.find((g) => g.sido === sido).items.map((x) => x.code));
    const items = groupOnbid(r.items, REGION_GROUPS, t).filter((x) => !merged || mine.has(x.code));
    return Response.json({ ok: true, sido, at: t, raw: r.items.length, cut: r.cut, items, source: '한국자산관리공사 온비드' }, { headers: { 'Cache-Control': 'public, s-maxage=10800, stale-while-revalidate=10800' } });
  } catch (e) { return no(e?.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH', 502); }
}
