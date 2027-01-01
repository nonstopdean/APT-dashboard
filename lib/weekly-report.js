// v314: 한국부동산원 (주) 매매가격지수 → "주간 아파트값 시황" 리포트(기사처럼 읽히는 문장 + 표).
// 입력은 R-ONE 주간 표의 행(지역 이름은 "부산>서부산권>강서구"처럼 단계를 '>'로 이은 CLS_FULLNM).
// 순수 함수만(테스트에서 바로 import). 해석·추천은 넣지 않고 숫자가 말하는 것만 문장으로 만든다.
import { weeklyChanges } from './market-watch.js';

// 묶음 지역(시·도 위 단계) — 시·도 표에서는 뺀다
export const AGGREGATES = ['전국', '수도권', '지방권', '5대광역시', '4대광역시', '8개도', '7개도'];

// 사용자가 매일 보는 후보 묶음(R-ONE 이름 그대로). ?watch=로 바꿀 수 있다.
export const DEFAULT_WATCH = [
  { group: '성남', names: ['경기>경부1권>성남시>수정구', '경기>경부1권>성남시>중원구', '경기>경부1권>성남시>분당구'] },
  { group: '화성 동탄', names: ['경기>서해안권>화성시>동탄구', '경기>서해안권>화성시'] },
  { group: '부산', names: ['부산', '부산>서부산권>강서구', '부산>동부산권>해운대구', '부산>중부산권>수영구', '부산>동부산권>동래구', '부산>중부산권>연제구', '부산>중부산권>부산진구'] },
  { group: '수도권 비규제 후보', names: ['경기>경부1권>안양시>만안구', '경기>경부2권>수원시>권선구', '경기>서해안권>부천시', '경기>경부1권>군포시', '경기>경의권>고양시>덕양구'] },
];

const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? Math.round((a / b - 1) * 10000) / 100 : null);
export const shortName = (full) => {
  const seg = String(full || '').split('>');
  const last = seg[seg.length - 1];
  // "성남시>수정구"처럼 구는 시 이름을 붙여야 알아본다(서울 구·광역시 구는 시·도 이름)
  if (seg.length >= 2 && /구$/.test(last)) {
    const parent = seg[seg.length - 2];
    if (/시$/.test(parent)) return `${parent.replace(/시$/, '')} ${last}`;
    // 권역 이름(도심권·서부산권·강북지역)은 건너뛰고 시·도 이름, "전남광주>광주>북구"는 광주
    if (/(권|지역)$/.test(parent)) return `${seg[0]} ${last}`;
    return `${parent} ${last}`;
  }
  return last;
};

// 행 → 지역별 통계. rows: [{ CLS_ID, CLS_FULLNM|CLS_NM, ITM_NM, WRTTIME_IDTFR_ID, WRTTIME_DESC, DTA_VAL }]
export function buildRegionStats(rows) {
  const byCls = new Map();
  (rows || []).forEach((r) => {
    if (r == null || !/지수/.test(String(r.ITM_NM || '지수'))) return;
    const k = String(r.CLS_ID);
    if (!byCls.has(k)) byCls.set(k, { cls: k, full: String(r.CLS_FULLNM || r.CLS_NM || ''), list: [], desc: {} });
    const g = byCls.get(k);
    g.list.push({ t: String(r.WRTTIME_IDTFR_ID), value: Number(r.DTA_VAL) });
    g.desc[String(r.WRTTIME_IDTFR_ID)] = r.WRTTIME_DESC || null;
  });
  const all = [...byCls.values()];
  const fulls = all.map((g) => g.full);
  return all.map((g) => {
    const ch = weeklyChanges(g.list);
    if (!ch) return null;
    const sorted = g.list.filter((x) => Number.isFinite(x.value)).sort((a, b) => a.t.localeCompare(b.t));
    const n = sorted.length;
    const prevWow = n >= 3 ? pct(sorted[n - 2].value, sorted[n - 3].value) : null;
    return {
      cls: g.cls,
      full: g.full,
      name: shortName(g.full),
      depth: g.full.split('>').length,
      sido: g.full.split('>')[0],
      leaf: !AGGREGATES.includes(g.full) && !fulls.some((f) => f !== g.full && f.startsWith(`${g.full}>`)),
      week: ch.t,
      weekDesc: g.desc[ch.t] || null,
      index: ch.value,
      wow: ch.wow,
      prevWow,
      streak: ch.streak,
      streakCapped: Math.abs(ch.streak) >= ch.weeks - 1, // 받은 기간 내내 같은 방향 → "N주 이상"
      chg4: n >= 5 ? pct(sorted[n - 1].value, sorted[n - 5].value) : null,
      chg13: ch.chg13,
      chg52: n >= 53 ? pct(sorted[n - 1].value, sorted[n - 53].value) : null,
      weeks: ch.weeks,
    };
  }).filter(Boolean);
}

const dir = (w) => (w == null ? null : w > 0 ? 'up' : w < 0 ? 'down' : 'flat');

export function buildWeeklyReport(stats, { watch = DEFAULT_WATCH, top = 10 } = {}) {
  const list = (stats || []).filter((s) => s && Number.isFinite(s.wow));
  if (!list.length) return null;
  // 기준 주 = 가장 많은 지역의 최신 주
  const wc = {};
  list.forEach((s) => { wc[s.week] = (wc[s.week] || 0) + 1; });
  const week = Object.entries(wc).sort((a, b) => b[1] - a[1] || b[0].localeCompare(a[0]))[0][0];
  const cur = list.filter((s) => s.week === week);
  const byFull = new Map(cur.map((s) => [s.full, s]));
  const leaves = cur.filter((s) => s.leaf);
  const count = { up: 0, flat: 0, down: 0 };
  leaves.forEach((s) => { count[dir(s.wow)] += 1; });
  const byWowDesc = [...leaves].sort((a, b) => b.wow - a.wow || a.full.localeCompare(b.full));
  const pick = (arr) => arr.slice(0, top).map((s) => ({ name: s.name, full: s.full, wow: s.wow, streak: s.streak, streakCapped: s.streakCapped }));
  return {
    week,
    weekDesc: cur.find((s) => s.weekDesc)?.weekDesc || null,
    regions: cur.length,
    leafCount: leaves.length,
    count,
    aggregates: AGGREGATES.map((n) => byFull.get(n)).filter(Boolean),
    sido: cur.filter((s) => s.depth === 1 && !AGGREGATES.includes(s.full)).sort((a, b) => b.wow - a.wow || a.full.localeCompare(b.full)),
    topUp: pick(byWowDesc.filter((s) => s.wow > 0)),
    topDown: pick([...byWowDesc].reverse().filter((s) => s.wow < 0)),
    longestUp: pick([...leaves].filter((s) => s.streak > 0).sort((a, b) => b.streak - a.streak || b.wow - a.wow || a.full.localeCompare(b.full))),
    longestDown: pick([...leaves].filter((s) => s.streak < 0).sort((a, b) => a.streak - b.streak || a.wow - b.wow || a.full.localeCompare(b.full))),
    turnedUp: pick(byWowDesc.filter((s) => s.wow > 0 && s.prevWow != null && s.prevWow < 0)),
    turnedDown: pick([...byWowDesc].reverse().filter((s) => s.wow < 0 && s.prevWow != null && s.prevWow > 0)),
    watch: (watch || []).map((g) => ({ group: g.group, rows: g.names.map((n) => byFull.get(n)).filter(Boolean) })),
    // 화면에서 아무 지역이나 찾아 관심 지역에 넣을 수 있게 전 지역 요약(묶음 지역 제외)
    all: cur.filter((s) => !AGGREGATES.includes(s.full)).map((s) => ({
      full: s.full, name: s.name, depth: s.depth, leaf: s.leaf, wow: s.wow, streak: s.streak, streakCapped: s.streakCapped, chg4: s.chg4, chg13: s.chg13, chg52: s.chg52,
    })),
  };
}

// ── 문장 만들기 ──
export const fmtW = (w) => (w == null ? '-' : `${w > 0 ? '+' : ''}${w.toFixed(2)}%`);
export const streakText = (s) => {
  if (!s || !s.streak) return '';
  const n = Math.abs(s.streak);
  const more = s.streakCapped ? ' 이상' : '';
  if (s.streak > 0) return n === 1 ? '상승 전환' : `${n}주${more} 연속 상승`;
  return n === 1 ? '하락 전환' : `${n}주${more} 연속 하락`;
};
const withStreak = (s) => { const t = streakText(s); return `${s.name} ${fmtW(s.wow)}${t ? `(${t})` : ''}`; };

export function weeklyReportLines(r) {
  if (!r) return [];
  const lines = [];
  const agg = Object.fromEntries(r.aggregates.map((s) => [s.full, s]));
  const head = ['전국', '수도권', '지방권'].filter((k) => agg[k]).map((k) => withStreak(agg[k]));
  lines.push(`한국부동산원 주간 아파트 매매가격지수(${r.weekDesc || r.week} 기준): ${head.join(', ')}.`);
  const sidoMap = Object.fromEntries(r.sido.map((s) => [s.full, s]));
  const cap = ['서울', '경기', '인천'].filter((k) => sidoMap[k]).map((k) => withStreak(sidoMap[k]));
  if (cap.length) lines.push(`수도권은 ${cap.join(', ')}.`);
  const sUp = r.sido.filter((s) => s.wow > 0).length;
  const sDown = r.sido.filter((s) => s.wow < 0).length;
  lines.push(`시·도 ${r.sido.length}곳 중 상승 ${sUp}곳·하락 ${sDown}곳, 시·군·구 ${r.leafCount}곳 중 상승 ${r.count.up}·보합 ${r.count.flat}·하락 ${r.count.down}곳.`);
  if (r.topUp.length) lines.push(`상승률 상위: ${r.topUp.slice(0, 5).map((s) => `${s.name} ${fmtW(s.wow)}`).join(', ')}.`);
  if (r.topDown.length) lines.push(`하락률 상위: ${r.topDown.slice(0, 5).map((s) => `${s.name} ${fmtW(s.wow)}`).join(', ')}.`);
  if (r.longestUp.length) lines.push(`가장 오래 오른 곳: ${r.longestUp.slice(0, 5).map((s) => `${s.name} ${streakText(s)}`).join(', ')}.`);
  if (r.turnedUp.length) lines.push(`이번 주 하락에서 상승으로 돌아선 곳 ${r.turnedUp.length}곳(${r.turnedUp.slice(0, 5).map((s) => s.name).join(', ')}).`);
  if (r.turnedDown.length) lines.push(`이번 주 상승에서 하락으로 돌아선 곳 ${r.turnedDown.length}곳(${r.turnedDown.slice(0, 5).map((s) => s.name).join(', ')}).`);
  r.watch.forEach((g) => {
    if (g.rows.length) lines.push(`[${g.group}] ${g.rows.map((s) => `${withStreak(s)}${s.chg13 != null ? `·13주 ${fmtW(s.chg13)}` : ''}`).join(', ')}.`);
  });
  return lines;
}

// v377: 고른 지역 하나만 보기. 시·도·시처럼 아래가 있으면 그 안의 시·군·구(상승률 순), 맨 아래 지역이면 시·도·전국과 나란히.
export function focusWeekly(all, aggregates, full) {
  const self = (all || []).find((s) => s.full === full);
  if (!self) return null;
  const leavesOf = (f) => all.filter((s) => s.leaf && s.full.startsWith(`${f}>`)).sort((a, b) => b.wow - a.wow || a.full.localeCompare(b.full));
  const kids = leavesOf(full);
  if (kids.length) return { self, rows: kids, up: kids.filter((s) => s.wow > 0).length, down: kids.filter((s) => s.wow < 0).length, flat: kids.filter((s) => s.wow === 0).length };
  const sido = all.find((s) => s.full === full.split('>')[0] && s.full !== full);
  const peers = sido ? leavesOf(sido.full) : [];
  return { self, rows: [self, sido, (aggregates || []).find((s) => s.full === '전국')].filter(Boolean), rank: peers.length ? peers.findIndex((s) => s.full === full) + 1 : null, of: peers.length };
}
