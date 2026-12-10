// v314 주간 시황 리포트 단위 테스트. 기대값은 코드를 돌리기 전에 손으로 계산해 적었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shortName, buildRegionStats, buildWeeklyReport, weeklyReportLines, streakText } from '../lib/weekly-report.js';

const W = ['202601', '202602', '202603', '202604', '202605'];
const rowsOf = (cls, full, vals) => vals.map((v, i) => ({
  CLS_ID: cls, CLS_FULLNM: full, ITM_NM: '지수', WRTTIME_IDTFR_ID: W[i], WRTTIME_DESC: i === 4 ? '2026-02-02' : null, DTA_VAL: v,
}));
const ROWS = [
  ...rowsOf('1', '전국', [100, 100.5, 101, 101.5, 102]),
  ...rowsOf('2', '서울', [100, 101, 102, 101, 102]),
  ...rowsOf('3', '서울>강남구', [100, 101, 102, 101, 102]),
  ...rowsOf('4', '서울>송파구', [100, 100, 100, 100, 100]),
  ...rowsOf('5', '부산', [100, 99, 98, 97, 96]),
  ...rowsOf('6', '부산>서부산권', [100, 99, 98, 97, 96]),
  ...rowsOf('7', '부산>서부산권>강서구', [100, 101, 102, 103, 102]),
];

test('shortName', () => {
  assert.equal(shortName('경기>경부1권>성남시>수정구'), '성남 수정구');
  assert.equal(shortName('서울>강북지역>도심권>종로구'), '서울 종로구');
  assert.equal(shortName('부산>서부산권>강서구'), '부산 강서구');
  assert.equal(shortName('경기>경부1권>의왕시'), '의왕시');
  assert.equal(shortName('전국'), '전국');
  assert.equal(shortName('전남광주>광주>북구'), '광주 북구');
  assert.equal(shortName('대구>수성구'), '대구 수성구');
});

test('buildRegionStats: 변동·연속·전주 변동·끝 단계 여부', () => {
  const s = Object.fromEntries(buildRegionStats(ROWS).map((x) => [x.full, x]));
  // 전국 102/101.5−1 = 0.4926% → 0.49, 4주 연속(5주 자료라 받은 기간 내내 → 이상), 4주 전 대비 2%
  assert.equal(s['전국'].wow, 0.49);
  assert.equal(s['전국'].streak, 4);
  assert.equal(s['전국'].streakCapped, true);
  assert.equal(s['전국'].chg4, 2);
  assert.equal(s['전국'].weekDesc, '2026-02-02');
  // 강남 101→102 = +0.99%, 전주 102→101 = −0.98%, 1주 상승
  assert.equal(s['서울>강남구'].wow, 0.99);
  assert.equal(s['서울>강남구'].prevWow, -0.98);
  assert.equal(s['서울>강남구'].streak, 1);
  assert.equal(s['서울>강남구'].leaf, true);
  assert.equal(s['서울'].leaf, false);
  assert.equal(s['부산>서부산권'].leaf, false);
  // 강서 103→102 = −0.97%, 전주 102→103 = +0.98%
  assert.equal(s['부산>서부산권>강서구'].wow, -0.97);
  assert.equal(s['부산>서부산권>강서구'].prevWow, 0.98);
  assert.equal(s['부산'].wow, -1.03); // 96/97−1 = −1.0309%
  assert.equal(s['부산'].streak, -4);
});

test('buildWeeklyReport: 집계·순위·전환·관심 지역', () => {
  const r = buildWeeklyReport(buildRegionStats(ROWS), { watch: [{ group: '부산', names: ['부산>서부산권>강서구', '없는곳'] }] });
  assert.equal(r.week, '202605');
  assert.equal(r.leafCount, 3);
  assert.deepEqual(r.count, { up: 1, flat: 1, down: 1 });
  assert.deepEqual(r.aggregates.map((x) => x.full), ['전국']);
  assert.deepEqual(r.sido.map((x) => x.full), ['서울', '부산']);
  assert.deepEqual(r.topUp.map((x) => x.name), ['서울 강남구']);
  assert.deepEqual(r.topDown.map((x) => x.name), ['부산 강서구']);
  assert.deepEqual(r.turnedUp.map((x) => x.name), ['서울 강남구']);
  assert.deepEqual(r.turnedDown.map((x) => x.name), ['부산 강서구']);
  assert.deepEqual(r.longestDown.map((x) => x.name), ['부산 강서구']);
  assert.equal(r.watch[0].rows.length, 1);
});

test('weeklyReportLines: 기사 문장', () => {
  const r = buildWeeklyReport(buildRegionStats(ROWS), { watch: [{ group: '부산', names: ['부산>서부산권>강서구'] }] });
  const L = weeklyReportLines(r);
  assert.equal(L[0], '한국부동산원 주간 아파트 매매가격지수(2026-02-02 기준): 전국 +0.49%(4주 이상 연속 상승).');
  assert.equal(L[1], '수도권은 서울 +0.99%(상승 전환).');
  assert.equal(L[2], '시·도 2곳 중 상승 1곳·하락 1곳, 시·군·구 3곳 중 상승 1·보합 1·하락 1곳.');
  assert.ok(L.includes('상승률 상위: 서울 강남구 +0.99%.'));
  assert.ok(L.includes('하락률 상위: 부산 강서구 -0.97%.'));
  assert.ok(L.includes('이번 주 하락에서 상승으로 돌아선 곳 1곳(서울 강남구).'));
  assert.ok(L.includes('[부산] 부산 강서구 -0.97%(하락 전환).'));
  assert.equal(streakText({ streak: -3, streakCapped: false }), '3주 연속 하락');
});
