import test from 'node:test';
import assert from 'node:assert/strict';
import { REGION_GROUPS as G } from '../lib/regions.js';
import { localRegions, scopeOf, pendingOf, nextState, mergeDay, viewOf, highsOf, addStats, seriesOf, mergeRentDay, rentViewOf } from '../lib/daily-local.js';
import { focusWeekly } from '../lib/weekly-report.js';

const T = (o) => ({ apt: '가', dong: '명지동', area: 84.9, floor: 3, year: 2026, month: 12, day: 20, amount: 50000, buildYear: 2018, pricePerPyeong: 1470.6, ...o });
test('수도권 밖 지역만, 구가 있는 시는 구만', () => {
  const L = localRegions(G); const c = L.map((r) => r.code);
  assert.equal(L.some((r) => /^(11|28|41)/.test(r.code)), false);
  assert.equal(c.includes('26440'), true); assert.equal(new Set(c).size, c.length);
  assert.equal(L.some((r) => r.name === '창원시'), false); assert.equal(L.some((r) => r.name.startsWith('창원시 ')), true);
});
test('고른 범위', () => {
  const b = scopeOf(G, '26000');
  assert.deepEqual([b.sido, b.capital, b.whole, b.codes.length], ['부산광역시', false, true, 16]);
  assert.deepEqual(scopeOf(G, '26440').codes, ['26440']);
  const cw = G.find((g) => g.sido === '경상남도').items.find((i) => i.name === '창원시');
  assert.equal(scopeOf(G, cw.code).codes.length, 5);
  assert.equal(scopeOf(G, '11680').capital, true);
  assert.equal(scopeOf(G, '99999'), null); assert.equal(scopeOf(G, ''), null);
});
test('오늘 남은 지역과 상태', () => {
  const R = ['a', 'b', 'c'].map((code) => ({ code })); const ids = (...x) => pendingOf(...x).map((r) => r.code).join('');
  assert.equal(ids(R, null, '1'), 'abc');
  const s = nextState(null, '1', ['b'], ['a']);
  assert.deepEqual(s, { date: '1', done: ['b'], failed: ['a'], base: ['b'] });
  assert.equal(ids(R, s, '1'), 'ca'); assert.equal(ids(R, s, '2'), 'abc'); assert.equal(ids(R, s, '2', true), 'ac');
  assert.deepEqual(nextState(s, '1', ['a'], []), { date: '1', done: ['b', 'a'], failed: [], base: ['b', 'a'] });
  assert.deepEqual(nextState(s, '2', ['c'], []), { date: '2', done: ['c'], failed: [], base: ['b', 'c'] });
});
test('첫 기준만 잡은 날도 그날 크론이 비교한다', () => {
  const R = ['a', 'b'].map((code) => ({ code })); const s = nextState(null, '1', ['a'], ['b'], true);
  assert.deepEqual(s, { date: null, done: [], failed: [], base: ['a'] });
  assert.equal(pendingOf(R, s, '1').length, 2); assert.equal(pendingOf(R, s, '1', true).length, 1);
});
test('하루치 합치고 보기', () => {
  const d1 = mergeDay(null, [{ code: 'x', since: '20270101', trades: [T(), T({ amount: 70000 })] }]);
  const d = mergeDay(d1, [{ code: 'y', base: true }, { code: 'z', since: '20270102', trades: [T({ amount: 60000 })] }]);
  const v = viewOf(d, ['x', 'y', 'z', 'w']);
  assert.deepEqual([v.total, v.byRegion, v.trades.map((t) => t.p), v.since, v.base, v.missing], [3, [{ code: 'x', n: 2 }, { code: 'z', n: 1 }], [70000, 60000, 50000], '20270101', ['y'], ['w']]);
  assert.equal(viewOf(null, ['x']).missing.length, 1);
});
test('신고가는 계약일이 더 이른 거래와만 비교', () => {
  const n = mergeDay(null, [{ code: 'x', trades: [T({ amount: 60000 }), T({ apt: '나', amount: 90000 }), T({ apt: '다', amount: 40000 })] }]).regions.x.t;
  const h = [T({ amount: 60000 }), T({ year: 2025, month: 3, day: 2, amount: 55000 }), T({ year: 2024, amount: 52000 }), T({ day: 25, amount: 80000 }), T({ year: 2025, area: 59, amount: 99000 }), T({ apt: '다', year: 2025, amount: 40000 }), T({ apt: '나', amount: 90000 })];
  assert.deepEqual(highsOf(n, h).map((x) => [x.a, x.p, x.pm, x.pd]), [['가', 60000, 55000, 20250302]]);
});
test('주간 시황: 고른 지역', () => {
  const s = (full, wow, leaf = true) => ({ full, name: full.split('>').pop(), leaf, wow, streak: Math.sign(wow), chg13: 1, chg52: 2 });
  const all = [s('부산', 0.01, false), s('부산>서부산권', 0.02, false), s('부산>서부산권>강서구', -0.05), s('부산>동부산권>해운대구', 0.1), s('경남>김해시', 0.3)];
  const agg = [s('전국', 0.02)];
  const f = focusWeekly(all, agg, '부산');
  assert.deepEqual([f.self.full, f.rows.map((r) => r.name), f.up, f.down, f.flat], ['부산', ['해운대구', '강서구'], 1, 1, 0]);
  const k = focusWeekly(all, agg, '부산>서부산권>강서구');
  assert.deepEqual([k.rows.map((r) => r.full), k.rank, k.of], [['부산>서부산권>강서구', '부산', '전국'], 2, 2]);
  assert.equal(focusWeekly(all, agg, '없음'), null);
});
test('날짜별 건수', () => {
  const a = addStats(null, '20270102', [{ code: 'x', trades: [1, 2] }, { code: 'y', base: true }]);
  assert.deepEqual(a, { 20270102: { x: 2 } });
  const b = addStats(addStats(a, '20270102', [{ code: 'z', trades: [1] }]), '20270103', [{ code: 'x', trades: [] }, { code: 'y', trades: [1, 1, 1] }]);
  assert.deepEqual(seriesOf(b, ['x', 'y']), [{ d: '20270102', n: 2, miss: 1 }, { d: '20270103', n: 3, miss: 0 }]);
  assert.deepEqual(seriesOf(b, ['z']), [{ d: '20270102', n: 1, miss: 0 }]);
  assert.deepEqual(addStats(a, '20270103', [{ code: 'y', base: true }]), a);
  assert.deepEqual(Object.keys(addStats(b, '20270104', [{ code: 'x', trades: [] }], 2)), ['20270103', '20270104']);
  assert.deepEqual(seriesOf(null, ['x']), []);
});
test('전월세 하루치', () => {
  const a = mergeRentDay(null, [{ code: 'x', n: 3, j: 2, jd: [30000, 10000], since: '1' }, { code: 'y', base: true }]);
  const b = mergeRentDay(a, [{ code: 'z', n: 1, j: 1, jd: [50000], since: '1' }]);
  assert.deepEqual(rentViewOf(b, ['x', 'y', 'z', 'w']), { have: 2, n: 4, jeonse: 3, medianJeonse: 30000 });
  assert.deepEqual(rentViewOf(a, ['y']), { have: 0, n: 0, jeonse: 0, medianJeonse: null });
  assert.equal(rentViewOf(null, ['x']).have, 0);
});
