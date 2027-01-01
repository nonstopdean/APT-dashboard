import { fetchRegionMonth, runPool, lastNMonths, withRtmsStore } from '../../../lib/molit';
import { REGION_GROUPS, SIDO_AGGREGATES } from '../../../lib/regions';
import { searchRegions, sidoShort } from '../../../lib/region-search';
import { lastCompleteYm } from '../../../lib/market-change';
import { matchWeekly, summarizeTrades, briefLines } from '../../../lib/region-brief';
import { unsoldOf, unsoldLine } from '../../../lib/unsold';
import { regulationOf } from '../../../lib/regulation-status';
import { zonesOf, REDEV_STAGES, REDEV_UPDATED } from '../../../lib/redev-zones';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v316: 지역 리포트 — 한 시·군·구의 지금 분위기를 한 번에. ?code=41131 또는 ?q=수정구.
// 부동산원 주간(/api/weekly-report)·월간(/api/region-prices)·일일 신고(/api/daily-report)는 이 사이트의 저장된 응답을 다시 쓰고,
// 국토부 실거래는 최근 12개월을 받아 요약한다. 공개, 키·오류 원문 없음, CDN 6시간.
// 사람(비서 역할의 Claude 포함)이 "요즘 ○○ 분위기?"를 물으면 이 주소 하나로 답할 수 있게 lines(문장)를 같이 준다.

function findRegion(code) {
  for (const g of REGION_GROUPS) {
    const it = g.items.find((x) => x.code === code);
    if (it) return { code, sido: g.sido, name: it.name, label: `${sidoShort(g.sido)} ${it.name}`, kind: 'sgg' };
  }
  const agg = SIDO_AGGREGATES.find((a) => a.code === code);
  if (agg) return { code, sido: agg.sido, name: '', label: `${sidoShort(agg.sido)} 전체`, kind: 'sido' };
  return null;
}

async function getJson(origin, path) {
  try {
    const res = await fetch(new URL(path, origin), { next: { revalidate: 3600 } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  let code = String(sp.get('code') || '').trim();
  const q = String(sp.get('q') || '').trim().slice(0, 30);
  if (!/^\d{5}$/.test(code) && q) {
    const hit = searchRegions(REGION_GROUPS, SIDO_AGGREGATES, q, 5);
    if (!hit.length) return Response.json({ ok: false, error: `"${q}"에 맞는 지역을 찾지 못했어요.` }, { status: 404 });
    code = hit[0].code;
  }
  const region = findRegion(code);
  if (!region) return Response.json({ ok: false, error: '지역 코드(code=5자리) 또는 이름(q=)을 넣어 주세요.' }, { status: 400 });

  const origin = new URL(request.url).origin;
  const [weeklyRes, monthlyRes, dailyRes, unsoldRes] = await Promise.all([
    getJson(origin, '/api/weekly-report'),
    getJson(origin, '/api/region-prices'),
    /^(11|28|41)/.test(code) ? getJson(origin, '/api/daily-report') : Promise.resolve(null),
    Promise.race([getJson(origin, '/api/unsold'), new Promise((r) => { setTimeout(() => r(null), 12000); })]),
  ]);

  const short = sidoShort(region.sido);
  const all = weeklyRes?.report?.all || [];
  const wk = weeklyRes?.ok ? matchWeekly(all, short, region.name) : null;
  const weekly = wk ? { ...wk, week: weeklyRes.week, weekDesc: weeklyRes.weekDesc } : null;
  const monthly = monthlyRes?.items?.[code] || null;

  // 국토부 실거래(시·군·구만; 시·도 전체는 호출이 너무 많아 생략)
  let trades = null; let tradesError = null; let backupNote = null;
  const serviceKey = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (region.kind === 'sgg' && serviceKey) {
    const months = lastNMonths(12);
    const { result, backup } = await withRtmsStore(() => runPool(months.map((ym) => () => fetchRegionMonth(serviceKey, code, ym)), 4));
    const tx = [];
    let failed = 0;
    result.forEach((r) => { if (r && r.error) failed += 1; else if (Array.isArray(r)) tx.push(...r); });
    if (failed) tradesError = `국토부 실거래 ${failed}개월을 받지 못했어요(그 달은 비어 있음).`;
    if (backup?.backup) backupNote = '국토부 서버 장애로 일부 달은 예전에 받아 둔 자료를 썼어요.';
    const toYm = Number(months[months.length - 1]);
    trades = summarizeTrades(tx, { completeYm: lastCompleteYm(), toYm, months: 12 });
  } else if (region.kind === 'sgg') {
    tradesError = '서버에 국토부 키가 없어 실거래를 받지 못했어요.';
  }

  let daily = null;
  const rep = dailyRes?.report;
  // baseline = 그날 기준만 잡은(새 거래로 치지 않은) 지역 코드 목록
  const isBaseline = Array.isArray(rep?.baseline) ? rep.baseline.includes(code) : Boolean(rep?.baseline);
  if (rep && !isBaseline && Array.isArray(rep.byRegion)) {
    const r = rep.byRegion.find((x) => x.code === code);
    daily = { date: String(rep.date), n: r?.n || 0, h: r?.h || 0, since: rep.since || null };
  }

  const regulation = region.kind === 'sgg' ? regulationOf(region.sido, region.name) : null;
  const zones = zonesOf(code);
  const uns = unsoldRes?.ok ? unsoldOf(unsoldRes, short, region.name) : null;
  const unsold = uns ? { ym: unsoldRes.ym, months: unsoldRes.months, ...uns } : null;
  const unsoldText = unsold ? unsoldLine(unsold, unsold.ym, region.label) : null;
  const lines = briefLines({ label: region.label, weekly, weekDesc: weekly?.weekDesc, monthly, trades, daily, regulation, zones, unsoldText });

  return Response.json(
    {
      ok: true,
      region,
      generatedAt: new Date().toISOString(),
      lines,
      weekly,
      monthly,
      trades,
      tradesError,
      backupNote,
      daily,
      unsold,
      regulation,
      zones,
      stages: REDEV_STAGES,
      zonesUpdated: REDEV_UPDATED,
      sources: {
        weekly: '한국부동산원 (주) 아파트 매매가격지수',
        monthly: '한국부동산원 (월) 아파트 평균매매가격',
        trades: '국토교통부 아파트 매매 실거래가(직거래·해제 제외, 최근 12개월)',
        daily: '도갱노노 매일 아침 수도권 신고 집계',
        unsold: '국토교통부 미분양주택현황(통계청 KOSIS)',
        regulation: '국토부·경기도 발표(언론 확인, 수동 정리)',
        zones: '성남시 고시공고 원문·언론·중개사(항목마다 표시)',
      },
      note: 'trades.window: 신고가 끝난 달(completeYm)까지 최근 3개월 vs 그 앞 3개월. highs: 최근 1년 안 최고가 경신(역대 아님). 해석 문장은 단순 규칙.',
    },
    { headers: { 'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=3600' } },
  );
}
