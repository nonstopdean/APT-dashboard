import { loadWeeklyIndexRows } from '../../../lib/rone-weekly';
import { buildRegionStats, buildWeeklyReport, weeklyReportLines, DEFAULT_WATCH } from '../../../lib/weekly-report';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// v314: 한국부동산원 주간 아파트값 시황(전국 시·도·시군구 236곳, 최근 약 1년). 공개, 키·오류 원문 없음, CDN 6시간.
// ?watch=부산>서부산권>강서구,경기>... 로 관심 지역(R-ONE 이름)을 바꿀 수 있다(그룹 하나 '관심 지역').
// 응답: { ok, week, weekDesc, lines(기사 문장), report(표 자료), table }.
const errCode = (e) => String(e?.message || 'ERROR').slice(0, 40).replace(/[^A-Z0-9_-]/gi, '') || 'ERROR';

export async function GET(request) {
  const key = (process.env.RONE_SERVICE_KEY || '').trim();
  if (!key) return Response.json({ ok: false, error: '서버에 RONE_SERVICE_KEY 환경변수가 설정되지 않았습니다.' }, { status: 500 });
  const sp = new URL(request.url).searchParams;
  const custom = String(sp.get('watch') || '').split(',').map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, 20);
  const watch = custom.length ? [{ group: '관심 지역', names: custom }] : DEFAULT_WATCH;
  try {
    const { table, rows, truncated } = await loadWeeklyIndexRows({ key });
    const stats = buildRegionStats(rows);
    const report = buildWeeklyReport(stats, { watch });
    if (!report) return Response.json({ ok: false, error: '주간 자료가 비어 있어요.' }, { status: 502 });
    return Response.json(
      {
        ok: true,
        source: '한국부동산원 R-ONE (주) 매매가격지수',
        table: table.name,
        week: report.week,
        weekDesc: report.weekDesc,
        rows: rows.length,
        truncated,
        note: 'wow = 전주 대비 %, streak = 연속 상승 주수(음수면 하락), streakCapped = 받은 기간(약 1년) 내내 같은 방향, chg4/chg13/chg52 = 4·13·52주 전 대비 %.',
        lines: weeklyReportLines(report),
        report,
      },
      { headers: { 'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=3600' } },
    );
  } catch (e) {
    return Response.json({ ok: false, error: '부동산원 주간 자료를 받지 못했어요.', code: errCode(e) }, { status: 502 });
  }
}
