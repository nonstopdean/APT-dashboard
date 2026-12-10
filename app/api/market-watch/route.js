import { fetchRoneAllRegions, fetchRoneTables, fetchRoneRows } from '../../../lib/rone';
import { WATCH_REGIONS, monthlyChanges, pickWeeklyTable, isoWeekId, weeklyChanges } from '../../../lib/market-watch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// v309: 아침 브리핑(성남 재개발 + 동탄)용 한국부동산원 시세 요약. 공개, 키·오류 원문 없이 숫자와 결과 코드만.
// monthly = (월) 평균매매가격_아파트(지도 말풍선과 같은 표), weekly = (주) 아파트 매매가격지수(표 이름으로 찾음).
// 주간 표는 조회 형식을 확인하지 못해 몇 가지 형식을 차례로 시도하고, 통한 형식 번호와 시도 결과를 diag로 돌려준다.
const MONTHLY_STATBL = 'A_2024_00060';
const MONTHLY_ITM = '100001';

const ymOf = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const ymdOf = (d) => `${ymOf(d)}${String(d.getUTCDate()).padStart(2, '0')}`;
const daysAgo = (d, n) => new Date(d.getTime() - n * 86400000);
const errCode = (e) => String(e?.message || 'ERROR').slice(0, 40).replace(/[^A-Z0-9_-]/gi, '') || 'ERROR';

// 이름으로 찾을 때 쓸 낱말(주간 표의 지역코드가 월간 표와 다를 때).
const NAME_KEYS = { 41131: ['성남', '수정'], 41133: ['성남', '중원'], 41135: ['성남', '분당'], 41130: ['성남'], 41597: ['화성', '동탄'], 41590: ['화성'] };

function weeklyListOf(rows) {
  if (!rows.length) return [];
  const byItm = new Map();
  rows.forEach((r) => { const k = String(r.ITM_ID); byItm.set(k, (byItm.get(k) || 0) + 1); });
  const idx = rows.find((r) => /지수/.test(String(r.ITM_NM || '')));
  const itm = idx ? String(idx.ITM_ID) : [...byItm.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return rows.filter((r) => String(r.ITM_ID) === itm)
    .map((r) => ({ t: r.WRTTIME_IDTFR_ID, value: Number(r.DTA_VAL), desc: r.WRTTIME_DESC }));
}

async function weekly(key, now, opts = {}) {
  const diag = [];
  let table = null;
  // v310: 표를 못 찾았을 때 원인을 보려고 이름 후보만 남긴다(공개 통계표 이름·번호·주기 — 키나 원문은 없음)
  const seen = { pages: 0, rows: 0, total: null, weeklyNames: [] };
  try {
    for (let page = 1; page <= 3 && !table; page += 1) {
      const { rows, total } = await fetchRoneTables({ key, page });
      seen.pages = page; seen.rows += rows.length; seen.total = total || null;
      rows.forEach((t) => {
        const nm = String(t?.STATBL_NM || '');
        if (seen.weeklyNames.length < 25 && (String(t?.DTACYCLE_CD || '') === 'WK' || /\(주\)|주간/.test(nm)) && /아파트|매매/.test(nm)) {
          seen.weeklyNames.push(`${String(t.STATBL_ID).slice(0, 20)} ${nm.slice(0, 40)} ${String(t?.DTACYCLE_CD || '').slice(0, 4)}`);
        }
      });
      table = pickWeeklyTable(rows);
      if (!rows.length || (total && page * 1000 >= total)) break;
    }
  } catch (e) {
    return { ok: false, step: 'tables', reason: errCode(e), seen };
  }
  if (!table) return { ok: false, step: 'tables', reason: 'NOT_FOUND', seen };

  const wkStart = isoWeekId(daysAgo(now, 7 * 20));
  const wkEnd = isoWeekId(now);
  const variants = [
    { start: wkStart, end: wkEnd, itmId: '100001' },
    { start: wkStart, end: wkEnd },
    { start: ymdOf(daysAgo(now, 140)), end: ymdOf(now) },
    {},
  ];
  const probe = WATCH_REGIONS[0];
  let found = null;
  for (let i = 0; i < variants.length && !found; i += 1) {
    try {
      const rows = await fetchRoneRows({ key, statblId: table.id, cycle: 'WK', clsId: probe.cls, ...variants[i] });
      diag.push({ v: i + 1, rows: rows.length });
      if (rows.length) found = { i, byName: false };
    } catch (e) {
      diag.push({ v: i + 1, code: errCode(e) });
    }
  }
  // 지역코드로 안 되면 지역 구분 없이 받아 이름으로 찾는다.
  let allRows = null;
  if (!found) {
    try {
      // v312: 전 지역 × 20주가 1000줄을 넘어 최근 주가 잘렸다(v311 배포본: 2026.08 주) → 다음 쪽까지(최대 10쪽)
      allRows = [];
      for (let page = 1; page <= 10; page += 1) {
        let part;
        try {
          part = await fetchRoneRows({ key, statblId: table.id, cycle: 'WK', start: wkStart, end: wkEnd, size: 1000, page });
        } catch (e) {
          if (page === 1) throw e;
          break;
        }
        allRows.push(...part);
        if (part.length < 1000) break;
      }
      diag.push({ v: 5, rows: allRows.length });
      if (allRows.length) found = { i: 1, byName: true };
    } catch (e) {
      diag.push({ v: 5, code: errCode(e) });
    }
  }
  if (!found) return { ok: false, step: 'rows', table: table.name, diag };
  // v313: ?names=1 — 주간 표의 지역 이름·번호·항목 이름 목록(공개 통계 이름만, 주간 시황 리포트 설계용)
  if (opts.names && allRows) {
    const seenNm = new Map();
    allRows.forEach((x) => {
      const k = String(x.CLS_ID);
      if (!seenNm.has(k)) seenNm.set(k, [k, String(x.CLS_FULLNM || x.CLS_NM || '').slice(0, 60), String(x.ITM_NM || '').slice(0, 30)]);
    });
    return { ok: true, table: table.name, names: [...seenNm.values()], weeksSample: [...new Set(allRows.map((x) => String(x.WRTTIME_IDTFR_ID)))].slice(0, 30) };
  }

  const items = await Promise.all(WATCH_REGIONS.map(async (r) => {
    try {
      let rows;
      if (found.byName) {
        const keys = NAME_KEYS[r.code];
        const nm = (x) => String(x.CLS_FULLNM || x.CLS_NM || '');
        const hits = allRows.filter((x) => keys.every((k) => nm(x).includes(k)));
        const shortest = hits.map(nm).sort((a, b) => a.length - b.length)[0];
        rows = hits.filter((x) => nm(x) === shortest);
      } else {
        rows = await fetchRoneRows({ key, statblId: table.id, cycle: 'WK', clsId: r.cls, ...variants[found.i] });
      }
      const list = weeklyListOf(rows);
      const ch = weeklyChanges(list);
      if (!ch) return { code: r.code, name: r.name, value: null };
      const last = list.find((x) => String(x.t) === ch.t);
      return { code: r.code, name: r.name, week: ch.t, weekDesc: last?.desc || null, index: ch.value, wow: ch.wow, streak: ch.streak, chg13: ch.chg13, weeks: ch.weeks };
    } catch (e) {
      return { code: r.code, name: r.name, value: null, err: errCode(e) };
    }
  }));
  return { ok: true, table: table.name, variant: found.byName ? 5 : found.i + 1, items, diag };
}

async function monthly(key, now) {
  try {
    const startYm = ymOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 7, 1)));
    // v310: 전 지역(약 200곳) × 8개월이 한 쪽(1000줄)을 넘어 최근 달이 잘렸다(v309 배포본: 수정구 2026.09, 나머지 08) → 다음 쪽까지
    const rows = [];
    for (let page = 1; page <= 4; page += 1) {
      let part;
      try {
        part = await fetchRoneAllRegions({ key, statblId: MONTHLY_STATBL, itmId: MONTHLY_ITM, startYm, endYm: ymOf(now), page });
      } catch (e) {
        if (page === 1) throw e;
        break; // 다음 쪽이 없으면(자료 없음 응답) 여기까지
      }
      rows.push(...part);
      if (part.length < 1000) break;
    }
    const items = WATCH_REGIONS.map((r) => {
      const ch = monthlyChanges(rows.filter((x) => x.clsId === r.cls).map((x) => ({ ym: x.ym, value: x.value })));
      if (!ch) return { code: r.code, name: r.name, value: null };
      return { code: r.code, name: r.name, ym: ch.ym, value: Math.round(ch.value), mom: ch.mom, chg3: ch.chg3, series: ch.series.map((x) => [x.ym, Math.round(x.value)]) };
    });
    return { ok: true, table: '(월) 평균매매가격_아파트', unit: '만원', items };
  } catch (e) {
    return { ok: false, reason: errCode(e) };
  }
}

export async function GET(request) {
  const key = (process.env.RONE_SERVICE_KEY || '').trim();
  if (!key) return Response.json({ error: '서버에 RONE_SERVICE_KEY 환경변수가 설정되지 않았습니다.' }, { status: 500 });
  const now = new Date();
  if (new URL(request.url).searchParams.get('names') === '1') {
    return Response.json(await weekly(key, now, { names: true }), { headers: { 'Cache-Control': 'public, s-maxage=21600' } });
  }
  const [m, w] = await Promise.all([monthly(key, now), weekly(key, now)]);
  return Response.json(
    {
      source: '한국부동산원 R-ONE',
      fetchedAt: now.toISOString(),
      note: 'chg3 = 최근 달 ÷ 3개월 전 달 − 1(%). chg13 = 최근 주 지수 ÷ 13주 전 − 1(%). streak = 연속 상승 주수(음수면 연속 하락).',
      monthly: m,
      weekly: w,
    },
    { headers: { 'Cache-Control': 'public, s-maxage=21600, stale-while-revalidate=3600' } },
  );
}
