import { fetchRegionMonthRent, runPool } from '../../../lib/molit';
import { REGION_GROUPS } from '../../../lib/regions';
import {
  kvReady, kvGet, kvMGet, kvMSet, kvSet,
} from '../../../lib/kv';
import {
  leafRegions, kstDate, monthsToFetch, makeGate, failKind,
} from '../../../lib/daily-report';
import { isRecodedBaseline } from '../../../lib/molit-code';
import { rentCountsOf, rentDiffNew, rentRegionSummary, mergeRentReport } from '../../../lib/daily-insights';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v310: 수도권 아파트 전월세 "그날 새로 공개된 신고" 집계(블로그 "전세 N건"·전세 중간값용).
// 매매 아침 작업(daily-snapshot, 한국 08:00)과 시간을 나눠 08:20에 따로 돈다 — 같이 받으면 국토부 요청이 두 배라 60초 안에 못 끝낸다.
// 저장: daily:rseen:<지역> = { months, counts, at }(전월세 지문 개수), daily:rent:<YYYYMMDD> = 그날 집계(건수·전세 수·전세 보증금 목록).
// 같은 날 다시 부르면(크론 ?retry=1) 그날 빠진 지역만 받아 더한다. 처음 보는 지역은 기준만 저장(새 신고로 치지 않음).
// 화면에서는 건수·중간값만 쓰고(거래 목록은 저장하지 않음), 응답에 키·오류 원문을 넣지 않는다.
const SEEN = 'daily:rseen:';
const REPORT = 'daily:rent:';
const LASTRUN = 'daily:rlastrun';
const UNTIL_MS = 50000;
const TASK_MS = 15000;
const POOL = 6;
const GAP_MS = 170;

const chunks = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
const withTimeout = (fn, ms) => () => Promise.race([
  Promise.resolve().then(fn),
  new Promise((resolve) => { setTimeout(() => resolve({ error: 'timeout' }), ms); }),
]);

export async function GET(request) {
  const rawSecret = process.env.CRON_SECRET || '';
  const secret = rawSecret.trim();
  const got = request.headers.get('authorization') || '';
  const authed = Boolean(secret) && (got === `Bearer ${secret}` || got === `Bearer ${rawSecret}` || got.trim() === `Bearer ${secret}`);
  if (secret && !authed) return Response.json({ error: '인증 실패' }, { status: 401 });
  if (!kvReady()) return Response.json({ error: '저장소(KV)가 연결되지 않았어요.' }, { status: 500 });
  const serviceKey = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (!serviceKey) return Response.json({ error: '서버 설정이 필요해요.' }, { status: 500 });

  const started = Date.now();
  const date = kstDate();
  const all = leafRegions(REGION_GROUPS);
  const prev = await kvGet(`${REPORT}${date}`);
  // 오늘 이미 끝났으면 건너뜀. 빠진 지역이 있으면 그 지역만 다시.
  if (prev && !(prev.failed || []).length) return Response.json({ skipped: '오늘은 이미 저장했어요', date });
  const want = prev ? new Set(prev.failed) : null;
  const regions = want ? all.filter((r) => want.has(r.code)) : all;
  const mark = (stage, extra = {}) => kvSet(LASTRUN, { date, stage, ms: Date.now() - started, at: new Date().toISOString(), ...extra }).catch(() => {});
  await mark('start', { regions: regions.length });

  const months = monthsToFetch();
  const gate = makeGate(GAP_MS);
  const task = (code, ym) => async () => {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const left = UNTIL_MS - (Date.now() - started);
      if (left < 1000) return { error: 'deadline' };
      try {
        // eslint-disable-next-line no-await-in-loop
        return await withTimeout(async () => { await gate(); return fetchRegionMonthRent(serviceKey, code, ym, { fresh: true, strict: true }); }, Math.min(TASK_MS, left))();
      } catch (e) {
        if (attempt > 0 || !String(e?.message || '').startsWith('RTMS_ERROR')) return { error: e };
        // eslint-disable-next-line no-await-in-loop
        await new Promise((r) => { setTimeout(r, 1500); });
      }
    }
    return { error: 'deadline' };
  };
  const tasks = [];
  regions.forEach((r) => months.forEach((ym) => tasks.push(task(r.code, ym))));
  const results = await runPool(tasks, POOL);
  const why = {};
  results.forEach((x) => { if (!Array.isArray(x)) { const k = failKind(x); why[k] = (why[k] || 0) + 1; } });

  const prevSeen = {};
  for (const part of chunks(regions, 10)) {
    // eslint-disable-next-line no-await-in-loop
    Object.assign(prevSeen, await kvMGet(part.map((r) => `${SEEN}${r.code}`)));
  }
  const summaries = [];
  const failed = [];
  const baseline = [];
  const writes = [];
  regions.forEach((r, ri) => {
    const chunk = results.slice(ri * months.length, (ri + 1) * months.length);
    if (chunk.some((x) => !Array.isArray(x))) { failed.push(r.code); return; }
    const rents = chunk.flat();
    const seen = prevSeen[`${SEEN}${r.code}`];
    if (!seen || isRecodedBaseline(r.code, seen.counts, rents.length)) baseline.push(r.code);
    else summaries.push(rentRegionSummary(r.code, rentDiffNew(seen.counts, rents)));
    writes.push([`${SEEN}${r.code}`, { months, counts: rentCountsOf(rents), at: date }]);
  });

  if (!prev && failed.length === regions.length) {
    await mark('molit-down', { failed: failed.length, why });
    return Response.json({ date, skipped: '국토부 응답 오류로 오늘 자료를 받지 못했어요(나중에 다시 시도)', why, ms: Date.now() - started });
  }
  const report = mergeRentReport(prev, date, summaries, failed, baseline);
  report.months = months;
  report.ranAt = new Date().toISOString();
  // 지문 저장값이 지역마다 수십 KB라 몇 개씩 묶어 POST로 쓴다(kvSet은 값이 주소에 들어가 크면 안 됨, Upstash 한 요청 1MB 한도)
  for (const part of chunks(writes, 6)) {
    // eslint-disable-next-line no-await-in-loop
    await kvMSet(part);
  }
  await kvMSet([[`${REPORT}${date}`, report]]);
  await mark('saved', { total: report.total, jeonse: report.jeonse, failed: failed.length, baseline: baseline.length, why });
  return Response.json({
    date, months, regions: regions.length, total: report.total, jeonse: report.jeonse, failed: failed.length, baseline: baseline.length, ms: Date.now() - started,
  });
}
