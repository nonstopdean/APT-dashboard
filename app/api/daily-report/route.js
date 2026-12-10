import { kvReady, kvGet } from '../../../lib/kv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// v250: 저장된 수도권 일일 신고 리포트 읽기(누구나). ?date=YYYYMMDD 없으면 가장 최근 것. 날짜 목록(index)도 같이 준다.
export async function GET(request) {
  if (!kvReady()) return Response.json({ index: [], report: null, error: '저장소가 연결되지 않았어요.' });
  const { searchParams } = new URL(request.url);
  const index = (await kvGet('daily:index')) || [];
  // v301: 관심 단지 최근 며칠 새 신고만 — ?k=지역|동|단지 (여러 번, 최대 30개) &days=7(최대 7). 리포트 전체 대신 맞는 거래만 돌려준다.
  const keys = [...new Set(searchParams.getAll('k').map((s) => String(s).slice(0, 120)))].filter((s) => s.split('|').length === 3).slice(0, 30);
  if (keys.length) {
    const days = Math.min(7, Math.max(1, parseInt(searchParams.get('days'), 10) || 7));
    // v302: 국토부 장애로 거래가 0건인 리포트(예: 11/28)는 건너뛰고 거래 있는 리포트 days개
    const cand = index.slice(0, days + 3);
    const want = new Set(keys);
    const sig = (t) => `${t.c}|${t.g}|${t.a}|${t.ar}|${t.f}|${t.y}.${t.m}.${t.d}|${t.p}`;
    const got = await Promise.all(cand.map((d) => Promise.resolve().then(() => kvGet(`daily:report:${d}`)).catch(() => null)));
    const dates = [];
    const reports = [];
    got.forEach((rep, i) => { if (rep && (rep.trades || []).length && dates.length < days) { dates.push(cand[i]); reports.push(rep); } });
    const hits = [];
    reports.forEach((rep, i) => {
      const highs = new Map((rep.highs || []).map((h) => [sig(h), h.pm || null]));
      (rep.trades || []).forEach((t) => {
        if (!want.has(`${t.c}|${t.g}|${t.a}`)) return;
        const s = sig(t);
        hits.push({ rd: dates[i], c: t.c, g: t.g, a: t.a, ar: t.ar, f: t.f, y: t.y, m: t.m, d: t.d, p: t.p, high: highs.has(s), pm: highs.get(s) || null });
      });
    });
    return Response.json({ dates, hits }, { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=300' } });
  }
  const want = String(searchParams.get('date') || '').trim();
  const date = /^\d{8}$/.test(want) && index.includes(want) ? want : index[0];
  const report = date ? await kvGet(`daily:report:${date}`) : null;
  // v257: 날짜별 추이 요약(크론이 daily:stats에 쌓는다)
  let stats = [];
  try { stats = (await kvGet('daily:stats')) || []; } catch (e) { stats = []; }
  // v259: 마지막 아침 작업이 어디까지 갔는지(단계·걸린 시간만)
  let lastrun = null;
  try { lastrun = (await kvGet('daily:lastrun')) || null; } catch (e) { lastrun = null; }
  // v262: 새벽 채우기 작업 기록과 지금 진행 위치(리포트에 담긴 값은 그날 아침 기준이라 늦다)
  let bflastrun = null;
  let backfill = null;
  try { [bflastrun, backfill] = await Promise.all([kvGet('daily:bflastrun'), kvGet('daily:backfill')]); } catch (e) { /* 없어도 리포트는 준다 */ }
  // v310: 같은 날 전월세 집계(daily-rent-snapshot이 저장, 없으면 null)
  let rent = null;
  try { rent = date ? (await kvGet(`daily:rent:${date}`)) || null : null; } catch (e) { rent = null; }
  return Response.json({ index, report, rent, stats, lastrun, bflastrun: bflastrun || null, backfill: backfill || null }, { headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=300' } });
}
