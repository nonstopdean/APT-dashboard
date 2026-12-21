import { kvReady, kvGet, kvSetEx } from '../../../lib/kv';
import {
  SOURCES, parseMolitList, parseMofeRss, parseFscList, parseSeongnamList, tagItems, mergeItems, pickItems, countByTag,
} from '../../../lib/policy-news';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// v325: 정책·대출 소식 — 국토부·재정경제부·금융위 보도자료와 성남시 고시공고(재개발·정비·토지거래)를 읽어
// 부동산 관련만 꼬리표(대출·세제·규제·공급·정비·청약·분양·시장 동향)를 붙여 돌려준다. 공개, 키 없음, CDN 30분.
// 출처 목록은 며칠치만 보여 주므로 읽은 것을 Upstash `policy:items`(최대 500개, 1년)에 쌓아 지난 소식도 남긴다.
// ?days=14(1~120) ?tag=대출 ?source=molit|mofe|fsc|seongnam
// 응답: { ok, today, items:[{source, title, date, url, tags, watch, no?, dept?, field?, seen}], counts, sources:[{id,name,ok,n}] }
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; dogaengnono/1.0)', 'Accept-Language': 'ko-KR,ko;q=0.9' };
const KEY = 'policy:items';

async function getText(url, ms = 8000, encoding = 'utf-8') {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { headers: UA, cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return new TextDecoder(encoding).decode(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

const SN = (q) => `https://www.seongnam.go.kr/pm010301?srchKey=sj&cntPerPage=30&srchText=${encodeURIComponent(q)}`;
const JOBS = [
  ['molit', () => Promise.all([1, 2, 3].map((p) => getText(`https://www.molit.go.kr/USR/NEWS/m_71/lst.jsp?lcmspage=${p}`).then(parseMolitList)))],
  ['mofe', () => getText('https://www.moef.go.kr/com/detailRssTagService.do?bbsId=MOSFBBS_000000000028').then((x) => [parseMofeRss(x)])],
  ['fsc', () => Promise.all([1, 2, 3].map((p) => getText(`https://www.fsc.go.kr/no010101?curPage=${p}`).then(parseFscList)))],
  ['seongnam', () => Promise.all(['정비', '재개발', '토지거래'].map((q) => getText(SN(q)).then(parseSeongnamList)))],
];
const kindOf = (e) => (e?.name === 'AbortError' ? 'TIMEOUT' : String(e?.message || 'ERROR').slice(0, 20).replace(/[^A-Z0-9_]/gi, '') || 'ERROR');

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const days = Math.min(120, Math.max(1, Number(sp.get('days')) || 14));
  const tag = sp.get('tag') || null;
  const source = SOURCES[sp.get('source')] ? sp.get('source') : null;
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); // 한국 날짜

  const settled = await Promise.allSettled(JOBS.map(([, run]) => run()));
  const sources = [];
  let fresh = [];
  settled.forEach((r, i) => {
    const id = JOBS[i][0];
    if (r.status === 'fulfilled') {
      const list = r.value.flat();
      fresh = fresh.concat(list);
      sources.push({ id, name: SOURCES[id].name, ok: true, n: list.length });
    } else {
      sources.push({ id, name: SOURCES[id].name, ok: false, n: 0, code: kindOf(r.reason) });
    }
  });

  // 분류는 매번 다시 한다(낱말 규칙을 고치면 저장된 지난 소식에도 바로 반영).
  let all = tagItems(mergeItems([], fresh));
  let stored = false;
  if (kvReady()) {
    try {
      const prev = await kvGet(KEY);
      all = tagItems(mergeItems(Array.isArray(prev) ? prev : [], tagItems(fresh), { now: new Date().toISOString() }));
      if (fresh.length) await kvSetEx(KEY, all, 366 * 86400);
      stored = true;
    } catch { /* 저장 실패면 이번에 읽은 것만 */ }
  }
  if (!fresh.length && !all.length) {
    return Response.json({ ok: false, error: '정부 보도자료 사이트에서 소식을 읽지 못했어요.', sources }, { status: 502 });
  }
  const items = pickItems(all, { today, days, tag, source });
  return Response.json(
    {
      ok: true,
      today,
      days,
      stored,
      note: '정부·지자체 공식 보도자료·고시 제목을 낱말로 분류한 것(본문 해석 아님). watch = 제목에 든 관심 낱말(성남 구역·동탄·규제·대출).',
      counts: countByTag(pickItems(all, { today, days, source })),
      sources,
      items,
    },
    { headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=600' } },
  );
}
