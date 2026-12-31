// v250: 수도권 "일일 신고" 리포트 — 매일 크론(app/api/daily-snapshot)이 최근 실거래를 받아 전날 저장본과 비교해
// "새로 공개된 거래(= 그날 신고분)"를 가려낸다. 국토부 자료엔 신고일이 없어서 이렇게 날마다 차이를 본다.
// 여기는 화면 요소·저장소 없는 순수 함수만 둔다.

export const CAPITAL_SIDOS = ['서울특별시', '인천광역시', '경기도'];
export const SIDO_SHORT = { 서울특별시: '서울', 인천광역시: '인천', 경기도: '경기' };

// 시·도의 맨 아래 단위 지역만(구가 있는 시는 시 대신 구들) — "수원시"와 "수원시 장안구"를 함께 받으면 두 번 센다.
export function leafRegions(groups, sidos = CAPITAL_SIDOS) {
  const out = [];
  (groups || []).filter((g) => sidos.includes(g.sido)).forEach((g) => {
    g.items.forEach((it) => {
      const hasChild = g.items.some((o) => o !== it && String(o.name).startsWith(`${it.name} `));
      if (!hasChild) out.push({ code: it.code, name: it.name, sido: g.sido });
    });
  });
  return out;
}

// 거래 하나의 지문(같은 단지·동·면적·층·계약일·금액이면 같은 거래) — 짧게 저장하려고 32비트 해시를 36진수로.
export function fpOf(t) {
  const s = `${t.apt}|${t.dong}|${t.area}|${t.floor}|${t.year}${t.month}${t.day}|${t.amount}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
export function countsOf(trades) {
  const c = {};
  (trades || []).forEach((t) => { const f = fpOf(t); c[f] = (c[f] || 0) + 1; });
  return c;
}
// 전날 지문 개수보다 많아진 만큼만 "새 거래"(같은 거래가 두 건이어도 맞게 센다)
export function diffNew(prevCounts, trades) {
  const left = { ...(prevCounts || {}) };
  const out = [];
  (trades || []).forEach((t) => {
    const f = fpOf(t);
    if (left[f] > 0) left[f] -= 1; else out.push(t);
  });
  return out;
}

export const caKey = (t) => `${t.apt}|${t.dong}|${Math.round(Number(t.area))}`;
const dnum = (t) => Number(t.year) * 10000 + Number(t.month) * 100 + Number(t.day || 0);

// 단지·면적별 최고가 표 갱신 — { caKey: [최고가, 계약일YYYYMMDD] }
export function updateMax(maxMap, trades) {
  const m = maxMap || {};
  (trades || []).forEach((t) => {
    if (!Number.isFinite(t.amount)) return;
    const k = caKey(t);
    if (!m[k] || t.amount > m[k][0]) m[k] = [t.amount, dnum(t)];
  });
  return m;
}

// 화면·저장용으로 줄인 거래
export const compact = (t, code) => ({
  c: code, a: t.apt, g: t.dong, ar: t.area, f: t.floor, y: Number(t.year), m: Number(t.month), d: Number(t.day),
  p: t.amount, by: t.buildYear || null, u: Number.isFinite(t.pricePerPyeong) ? Math.round(t.pricePerPyeong) : null,
});

// 그날 리포트 — perRegion: [{ code, sido, newTrades, maxBefore }]. 신고가 = 저장된 최고가(이전 날까지)를 넘긴 새 거래.
export function buildDailyReport({ date, perRegion, months, failed = [], baseline = [] }) {
  const all = [];
  const highs = [];
  const bySido = {};
  const byRegion = [];
  (perRegion || []).forEach((r) => {
    const sido = SIDO_SHORT[r.sido] || r.sido;
    bySido[sido] = (bySido[sido] || 0) + r.newTrades.length;
    let nHigh = 0;
    r.newTrades.forEach((t) => {
      const ct = compact(t, r.code);
      all.push(ct);
      const prev = r.maxBefore ? r.maxBefore[caKey(t)] : null;
      if (prev && t.amount > prev[0]) { highs.push({ ...ct, pm: prev[0], pd: prev[1] }); nHigh += 1; }
    });
    if (r.newTrades.length) byRegion.push({ code: r.code, n: r.newTrades.length, h: nHigh });
  });
  all.sort((a, b) => b.p - a.p);
  highs.sort((a, b) => b.p - a.p);
  byRegion.sort((a, b) => b.n - a.n);
  // v295: 비교한 전날 저장본의 날짜(지역마다 다를 수 있어 가장 많은 것). 국토부 장애 뒤엔 여러 날치가 한꺼번에 잡힌다.
  const sinceCount = {};
  (perRegion || []).forEach((r) => { if (r.since) sinceCount[r.since] = (sinceCount[r.since] || 0) + 1; });
  const since = Object.entries(sinceCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return {
    date, since, months, total: all.length, bySido, byRegion,
    highs: highs.slice(0, 300), highCount: highs.length,
    trades: all.slice(0, 1500),
    failed, baseline,
  };
}

// v257: 날짜별 추이용 요약 목록(daily:stats). 최신이 앞, 같은 날짜는 바꿔 끼우고 최대 max개.
// 기준만 잡은 날(baseline만 있고 신고 0건)은 추이에 넣지 않는다.
export function appendStat(stats, report, max = 120) {
  const list = Array.isArray(stats) ? stats.filter((s) => s && s.d !== report.date) : [];
  if (!(report.total === 0 && (report.baseline || []).length)) {
    list.unshift({
      d: report.date, t: report.total, h: report.highCount,
      s: { 서울: report.bySido?.서울 || 0, 인천: report.bySido?.인천 || 0, 경기: report.bySido?.경기 || 0 },
      f: (report.failed || []).length,
      ...(report.since ? { sn: report.since } : {}), // v295: 비교 기준 날짜(여러 날치면 추이에 표시)
    });
  }
  return list.sort((a, b) => String(b.d).localeCompare(String(a.d))).slice(0, max);
}

// v251: ym(YYYYMM) 바로 앞 n개월 — 가까운 달부터 [ym-1, ym-2, …]
export function monthsBefore(ym, n) {
  const y = Number(String(ym).slice(0, 4));
  const m = Number(String(ym).slice(4, 6)) - 1;
  const out = [];
  for (let i = 1; i <= n; i += 1) {
    const d = new Date(Date.UTC(y, m - i, 1));
    out.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}
// v362: 과거 최고가 채우기 대상 달 — 기준 달(baseYm)부터 거꾸로 startYm(국토부 실거래 공개 시작 2006.01)까지.
// 순서는 v251과 같다(앞 34개는 예전 "약 3년" 목록과 똑같아서 이미 채운 진행 위치 done을 그대로 이어 쓴다).
export const BACKFILL_START_YM = '200601';
export function backfillMonths(baseYm, startYm = BACKFILL_START_YM) {
  const y = Number(String(baseYm).slice(0, 4)); const m = Number(String(baseYm).slice(4, 6));
  const sy = Number(String(startYm).slice(0, 4)); const sm = Number(String(startYm).slice(4, 6));
  const n = (y - sy) * 12 + (m - sm) + 1;
  if (!(n > 0)) return [String(baseYm)];
  return [String(baseYm), ...monthsBefore(baseYm, n - 1)];
}
// 채운 범위의 가장 오래된 달(다 채웠으면 startYm, 아직이면 reachedYm, 기록 없으면 null)
export function maxFromYm(backfill) {
  if (!backfill) return null;
  if (backfill.total && backfill.done >= backfill.total && backfill.startYm) return backfill.startYm;
  return backfill.reachedYm || null; // 예전 기록(startYm 없음)은 다 채운 곳까지
}

// v265: 국토부 요청 간격 조절기 — 부를 때마다 앞 요청보다 gapMs 뒤에 출발하도록 기다린다(여러 작업이 같이 써도 전체 속도가 일정).
// 11/26 아침 작업은 12개 동시(초당 수십 건)로 받다가 128건 중 97건이 국토부 오류 응답, 새벽 채우기도 155건째에 같은 오류로 멈췄다.
export function makeGate(gapMs) {
  let next = 0;
  return async () => {
    const now = Date.now();
    const at = Math.max(now, next);
    next = at + gapMs;
    if (at > now) await new Promise((r) => { setTimeout(r, at - now); });
  };
}
// v265: 실패 이유 분류 — 'timeout' | 'deadline' | 'rtms:<코드>' | 'other'
export function failKind(x) {
  if (x?.error === 'timeout' || x?.error === 'deadline') return x.error;
  const msg = String(x?.error?.message || '');
  if (msg.startsWith('RTMS_ERROR')) return `rtms:${msg.split(':')[1] || 'UNKNOWN'}`.slice(0, 70);
  return 'other';
}

// v251: 과거 채우기 순서 — 달 우선(가까운 달의 모든 지역 → 그다음 달). i번째 작업 = (지역, 달)
export const backfillTask = (i, regionCount, backMonths) => ({ regionIdx: i % regionCount, ym: backMonths[Math.floor(i / regionCount)] });

// 한국 시간 날짜 YYYYMMDD
export function kstDate(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600 * 1000);
  return `${k.getUTCFullYear()}${String(k.getUTCMonth() + 1).padStart(2, '0')}${String(k.getUTCDate()).padStart(2, '0')}`;
}
// 받을 달 — 신고 기한 30일이라 평소엔 이번 달·지난달, 매달 1~3일엔 지지난달까지(지지난달 말 계약이 지난달 말에 신고될 수 있어서)
export function monthsToFetch(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600 * 1000);
  const n = k.getUTCDate() <= 3 ? 3 : 2;
  const out = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() - i, 1));
    out.push(`${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}
