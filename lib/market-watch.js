// v309: 아침 브리핑용 "성남 수정·중원·분당 + 화성 동탄" 부동산원 시세 요약(순수 함수).
// app/api/market-watch/route.js가 쓴다. 다른 lib를 import하지 않는다(테스트에서 바로 import).

// 우리 지역코드 → R-ONE 지역코드(CLS_ID). lib/rone-regions.js의 LAWD_TO_CLS와 같은 값.
export const WATCH_REGIONS = [
  { code: '41131', cls: '530048', name: '성남 수정구' },
  { code: '41133', cls: '530049', name: '성남 중원구' },
  { code: '41135', cls: '530050', name: '성남 분당구' },
  { code: '41130', cls: '520020', name: '성남시' },
  { code: '41597', cls: '530097', name: '화성 동탄구' },
  { code: '41590', cls: '520032', name: '화성시' },
];

const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? Math.round((a / b - 1) * 10000) / 100 : null);

const ymBack = (ym, n) => {
  const y = Number(String(ym).slice(0, 4));
  const m = Number(String(ym).slice(4, 6));
  const d = new Date(Date.UTC(y, m - 1 - n, 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

// 월간 [{ym, value}] → 가장 최근 달 값, 전월 대비 %, 3개월 전 같은 달 대비 %.
// 3개월 변화 = 최근 달 ÷ (최근 달 − 3개월) − 1. 그 달 값이 없으면 null(다른 달로 대신하지 않는다).
export function monthlyChanges(list) {
  const rows = (list || [])
    .filter((r) => r && /^\d{6}$/.test(String(r.ym)) && Number.isFinite(Number(r.value)))
    .map((r) => ({ ym: String(r.ym), value: Number(r.value) }))
    .sort((a, b) => a.ym.localeCompare(b.ym));
  if (!rows.length) return null;
  const by = new Map(rows.map((r) => [r.ym, r.value]));
  const last = rows[rows.length - 1];
  return {
    ym: last.ym,
    value: last.value,
    mom: pct(last.value, by.get(ymBack(last.ym, 1))),
    chg3: pct(last.value, by.get(ymBack(last.ym, 3))),
    series: rows,
  };
}

// R-ONE 통계표 목록에서 주간 아파트 매매가격지수 표를 고른다.
// 이름에 '매매가격지수'와 '아파트'가 있고, 주기가 주간(WK)이거나 이름이 '(주)'로 시작하는 것.
// '규모별'·'연령별'·'전세' 같은 세부 표보다 이름이 가장 짧은 표를 고른다.
export function pickWeeklyTable(tables) {
  const cands = (tables || []).filter((t) => {
    const nm = String(t?.STATBL_NM || '');
    const cyc = String(t?.DTACYCLE_CD || '');
    // v311: 실제 표 이름은 "(주) 매매가격지수"(주간 조사는 아파트만이라 '아파트'가 안 붙음) — v309는 '아파트'를 요구해 못 찾았다.
    return nm.includes('매매가격지수') && !/전세|규모|연령/.test(nm)
      && (cyc === 'WK' || /^\(주\)/.test(nm.trim()));
  });
  if (!cands.length) return null;
  cands.sort((a, b) => String(a.STATBL_NM).length - String(b.STATBL_NM).length || String(a.STATBL_ID).localeCompare(String(b.STATBL_ID)));
  return { id: String(cands[0].STATBL_ID), name: String(cands[0].STATBL_NM) };
}

// ISO 주차(월요일 시작, 그해 첫 목요일이 있는 주가 1주). → 'YYYYWW'
export function isoWeekId(date) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}${String(week).padStart(2, '0')}`;
}

// 주간 지수 [{t, value}](t = 시점 식별자, 문자열 정렬이 시간 순서) → 최신 주 지수, 전주 대비 %,
// 연속 상승 주수(0이면 이번 주 상승 아님, 음수면 연속 하락 주수), 13주 전 대비 %(약 3개월).
export function weeklyChanges(list) {
  const rows = (list || [])
    .filter((r) => r && r.t != null && Number.isFinite(Number(r.value)))
    .map((r) => ({ t: String(r.t), value: Number(r.value) }))
    .sort((a, b) => a.t.localeCompare(b.t));
  if (!rows.length) return null;
  const n = rows.length;
  const last = rows[n - 1];
  let streak = 0;
  for (let i = n - 1; i > 0; i -= 1) {
    const diff = rows[i].value - rows[i - 1].value;
    if (diff > 0 && streak >= 0) streak += 1;
    else if (diff < 0 && streak <= 0) streak -= 1;
    else break;
  }
  return {
    t: last.t,
    value: last.value,
    wow: n >= 2 ? pct(last.value, rows[n - 2].value) : null,
    streak,
    chg13: n >= 14 ? pct(last.value, rows[n - 14].value) : null,
    weeks: n,
  };
}
