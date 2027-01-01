import { fetchRegionMonth, runPool } from '../../../lib/molit';
import { REGION_GROUPS } from '../../../lib/regions';
import { kvReady, kvGet, kvMGet, kvMSet, kvSetEx, kvIncrBy } from '../../../lib/kv';
import { countsOf, diffNew, kstDate, monthsToFetch, monthsBefore, makeGate, failKind } from '../../../lib/daily-report';
import { localRegions, scopeOf, pendingOf, nextState, mergeDay, viewOf, highsOf, addStats, seriesOf, hitsOf } from '../../../lib/daily-local';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v377: 수도권 밖(14개 시·도 173곳) 일일 신고. 수도권 작업과 같은 방법(전날 저장본과 비교)이지만 키(dl:*)와 시각이 따로다.
// 크론 ?run=1~6(vercel.json, 한국 09:05~): 부를 때마다 오늘 아직 안 받은 지역을 44초 동안 이어서 받는다. 겹치면 먼저 시작한 것만.
//   dl:seen:<코드> 거래 지문, dl:d:<날짜>:<시·도> 새 거래(100일), dl:stats:<시·도> 날짜별 건수(60일), dl:index 날짜 목록, dl:state 진행, dl:lastrun 마지막 기록.
// 읽기 ?code=26000|26440&date= : 새 거래. &highs=1(구·시·군 하나일 때만): 최근 3년 거래와 비교한 신고가(볼 때 계산).
const GAP_MS = 170; const START_UNTIL = 36000; const ALL_UNTIL = 46000; const KEEP = 100 * 86400;
const regions = localRegions(REGION_GROUPS);
const no = (error, status) => Response.json({ ok: false, error }, { status, headers: { 'Cache-Control': 'no-store' } });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function run(serviceKey, firstOnly) {
  let n = 99; try { n = await kvIncrBy('dl:running', 1, 70); } catch { /* 못 세면 건너뛴다 */ }
  if (n > 1) return { skipped: '다른 작업이 도는 중' };
  const t0 = Date.now(); const date = kstDate(); const state = (await kvGet('dl:state')) || null;
  const todo = pendingOf(regions, state, date, firstOnly);
  if (!todo.length) return { skipped: '오늘 받을 지역이 없어요', date };
  const months = monthsToFetch(); const gate = makeGate(GAP_MS); const why = {};
  const one = async (code, ym) => {
    for (let i = 0; i < 2; i += 1) {
      const left = ALL_UNTIL - (Date.now() - t0); if (left < 1000) return { error: 'deadline' };
      try {
        // eslint-disable-next-line no-await-in-loop
        return await Promise.race([(async () => { await gate(); return fetchRegionMonth(serviceKey, code, ym, { fresh: true, strict: true }); })(), wait(Math.min(12000, left)).then(() => ({ error: 'timeout' }))]);
      } catch (e) { if (i) return { error: e }; await wait(1500); } // eslint-disable-line no-await-in-loop
    }
    return { error: 'deadline' };
  };
  const got = []; const failed = [];
  await runPool(todo.map((r) => async () => {
    if (Date.now() - t0 > START_UNTIL) return; // 다음 번에 이어서
    const ms = await Promise.all(months.map((ym) => one(r.code, ym)));
    const bad = ms.filter((x) => !Array.isArray(x));
    if (bad.length) { failed.push(r.code); bad.forEach((x) => { const k = failKind(x); why[k] = (why[k] || 0) + 1; }); } else got.push({ ...r, trades: ms.flat() });
  }), 3);
  const seen = {};
  for (let i = 0; i < got.length; i += 20) Object.assign(seen, await kvMGet(got.slice(i, i + 20).map((r) => `dl:seen:${r.code}`))); // eslint-disable-line no-await-in-loop
  const bySido = {}; const based = new Set(state?.base || []);
  // 기준을 잡아 둔 지역인데 저장본을 못 읽었으면 실패로(첫 기준으로 덮으면 그날 신고가 통째로 빠진다)
  const ok = got.filter((r) => { const fine = seen[`dl:seen:${r.code}`]?.counts || !based.has(r.code); if (!fine) { failed.push(r.code); why.store = (why.store || 0) + 1; } return fine; });
  ok.forEach((r) => {
    const s = seen[`dl:seen:${r.code}`];
    (bySido[r.sido] ||= []).push(s ? { code: r.code, since: s.at, trades: diffNew(s.counts, r.trades) } : { code: r.code, base: true });
  });
  // 새 거래를 먼저 저장하고 기준(seen)을 나중에: 중간에 끊기면 다음 번에 다시 세게 된다(빠지는 것보다 낫다)
  for (const [sido, list] of firstOnly ? [] : Object.entries(bySido)) { // eslint-disable-line no-restricted-syntax
    const k = `dl:d:${date}:${sido}`;
    await kvSetEx(k, mergeDay(await kvGet(k), list), KEEP); // eslint-disable-line no-await-in-loop
    const sk = `dl:stats:${sido}`; await kvMSet([[sk, addStats(await kvGet(sk), date, list)]]); // eslint-disable-line no-await-in-loop
  }
  for (let i = 0; i < ok.length; i += 15) await kvMSet(ok.slice(i, i + 15).map((r) => [`dl:seen:${r.code}`, { counts: countsOf(r.trades), at: date }])); // eslint-disable-line no-await-in-loop
  const next = nextState(state, date, ok.map((r) => r.code), failed, firstOnly);
  const left = regions.length - (firstOnly ? next.base : next.done).length;
  const writes = [['dl:state', next], ['dl:lastrun', { date, at: new Date().toISOString(), ms: Date.now() - t0, got: ok.length, failed: failed.length, left, why, firstOnly }]];
  if (Object.values(bySido).flat().some((x) => !x.base)) { const index = (await kvGet('dl:index')) || []; if (!index.includes(date)) writes.push(['dl:index', [date, ...index].slice(0, 90)]); }
  await kvMSet(writes);
  return { date, got: ok.length, failed: failed.length, left, why, ms: Date.now() - t0 };
}

export async function GET(request) {
  if (!kvReady()) return no('저장소가 연결되지 않았어요.', 500);
  const serviceKey = (process.env.MOLIT_SERVICE_KEY || '').trim(); if (!serviceKey) return no('서버 설정이 필요해요.', 500);
  const sp = new URL(request.url).searchParams;
  if (sp.get('run')) {
    const secret = (process.env.CRON_SECRET || '').trim(); const auth = (request.headers.get('authorization') || '').trim();
    // 크론이 아니면 "아직 기준이 없는 지역의 첫 기준 잡기"만 된다(다 잡으면 아무 일도 안 한다)
    return Response.json(await run(serviceKey, Boolean(secret) && auth !== `Bearer ${secret}`), { headers: { 'Cache-Control': 'no-store' } });
  }
  // v379: 지도에서 연 단지·관심 단지의 최근 7번 새 신고 — ?k=지역|동|단지(여러 번, 최대 30개). 신고가인지는 여기서 모른다(3년 자료가 필요해서).
  const keys = [...new Set(sp.getAll('k').map((s) => String(s).slice(0, 120)))].filter((s) => s.split('|').length === 3).slice(0, 30);
  if (keys.length) {
    const sidos = [...new Set(keys.map((k) => scopeOf(REGION_GROUPS, k.split('|')[0])).filter((s) => s && !s.capital).map((s) => s.sido))];
    const dates = ((await kvGet('dl:index')) || []).slice(0, 7);
    const got = await Promise.all(sidos.map((s) => kvMGet(dates.map((d) => `dl:d:${d}:${s}`))));
    const hits = sidos.flatMap((s, i) => hitsOf(dates.map((d) => ({ date: d, day: got[i][`dl:d:${d}:${s}`] })), keys));
    return Response.json({ dates, hits }, { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=300' } });
  }
  const scope = scopeOf(REGION_GROUPS, sp.get('code')); if (!scope || scope.capital) return no('수도권 밖 지역을 골라 주세요.', 400);
  const [index0, state, lastrun] = await Promise.all(['dl:index', 'dl:state', 'dl:lastrun'].map((k) => kvGet(k)));
  const index = index0 || []; const date = index.includes(sp.get('date')) ? sp.get('date') : index[0] || null;
  const day = date ? await kvGet(`dl:d:${date}:${scope.sido}`) : null;
  const view = viewOf(day, scope.codes);
  if (sp.get('highs')) {
    if (scope.codes.length !== 1 || !date) return no('구·시·군 하나를 골라 주세요.', 400);
    if (!view.trades.length) return Response.json({ ok: true, date, highs: [], from: null, missing: 0 }, { headers: { 'Cache-Control': 'public, s-maxage=600' } });
    const cur = kstDate().slice(0, 6); const yms = [cur, ...monthsBefore(cur, 36)];
    const rs = await runPool(yms.map((ym) => () => fetchRegionMonth(serviceKey, scope.codes[0], ym, { strict: true })), 5);
    const missing = rs.filter((x) => !Array.isArray(x)).length;
    return Response.json({ ok: true, date, highs: highsOf(view.trades, rs.filter(Array.isArray).flat()), from: yms.at(-1), missing }, { headers: { 'Cache-Control': missing ? 'no-store' : 'public, s-maxage=3600, stale-while-revalidate=600' } });
  }
  const series = seriesOf(await kvGet(`dl:stats:${scope.sido}`), scope.codes);
  const based = scope.codes.filter((c) => (state?.base || []).includes(c)).length;
  return Response.json({ ok: true, index, date, scope: { code: scope.code, n: scope.codes.length, based }, ...view, series, lastrun: lastrun || null }, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=300' } });
}
