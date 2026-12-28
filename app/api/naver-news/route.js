import { cleanQuery, parseNews } from '../../../lib/naver-news';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 15;

// v333: 네이버 뉴스 검색(NAVER API HUB, NAVER_CLIENT_ID·NAVER_CLIENT_SECRET). ?q=검색어&start=1|11|…
// 약관상 결과를 저장·캐시하지 않고(no-store), 제3자에게 다시 제공하지 않도록 이 사이트 화면에서 온 요청만 받는다.
// 브리핑·분석(AI)이 이 주소를 읽지 않게 할 것. 실패는 코드만 돌려준다.
const HEAD = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const fail = (code, status) => Response.json({ ok: false, code }, { status, headers: HEAD });

export async function GET(req) {
  if (req.headers.get('sec-fetch-site') !== 'same-origin') return fail('SAME_ORIGIN_ONLY', 403);
  const id = (process.env.NAVER_CLIENT_ID || '').trim();
  const secret = (process.env.NAVER_CLIENT_SECRET || '').trim();
  if (!id || !secret) return fail('NO_KEY', 500);
  const sp = new URL(req.url).searchParams;
  const q = cleanQuery(sp.get('q'));
  if (!q) return fail('BAD_QUERY', 400);
  const start = Math.min(91, Math.max(1, parseInt(sp.get('start') || '1', 10) || 1));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`https://naverapihub.apigw.ntruss.com/search/v1/news?query=${encodeURIComponent(q)}&display=10&start=${start}&sort=date&format=json`, {
      cache: 'no-store', signal: ctrl.signal,
      headers: { 'X-NCP-APIGW-API-KEY-ID': id, 'X-NCP-APIGW-API-KEY': secret },
    });
    if (!res.ok) return fail(`HTTP_${res.status}`, 502);
    const p = parseNews(await res.json());
    if (p.error) return fail(p.error, 502);
    return Response.json({ ok: true, ...p }, { headers: HEAD });
  } catch (e) {
    return fail(e?.name === 'AbortError' ? 'TIMEOUT' : 'FETCH', 502);
  } finally {
    clearTimeout(timer);
  }
}
