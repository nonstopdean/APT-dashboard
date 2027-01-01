import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDaily, latestDate, localToLoad, isCapitalCode } from '../lib/daily-map.js';
import { hitsOf } from '../lib/daily-local.js';

const T = (o) => ({ c: '26440', g: '명지동', a: '가', ar: 84.9, f: 3, y: 2026, m: 12, d: 20, p: 50000, ...o });
test('수도권 리포트와 지역 자료 합치기', () => {
  const cap = { date: '20270102', trades: [T({ c: '11710', g: '가락동', a: '헬리오' })], highs: [], byRegion: [{ code: '11710', n: 1, h: 0 }] };
  const loc = { date: '20270101', trades: [T({ p: 61000 }), T({ p: 60000, f: 9 }), T({ a: '나' })], highs: [T({ p: 60000, f: 9, pm: 55000 }), T({ p: 61000, pm: 50000 })], byRegion: [{ code: '26440', n: 3, h: 2 }] };
  const d = buildDaily([cap, null, {}, loc]);
  assert.deepEqual(d.map.get('26440|명지동|가'), { p: 61000, pm: 50000, ar: 84.9 }); assert.equal(d.map.size, 1);
  assert.deepEqual([d.news.get('26440|명지동|가').n, d.news.get('26440|명지동|가').p, d.news.get('26440|명지동|나').n, d.all.length], [2, 61000, 1, 4]);
  assert.deepEqual(d.all.map((t) => [t.high, t.pm]), [[false, null], [true, 50000], [true, 55000], [false, null]]);
  assert.deepEqual([d.dateOf('11710'), d.dateOf(26440), d.dateOf('1')], ['20270102', '20270101', '']);
  assert.equal(latestDate(d, ['26440', '99999']), '20270101'); assert.equal(latestDate(d, new Set(['26440', '11710'])), '20270102'); assert.equal(latestDate(d, []), '');
});
test('받을 지역: 수도권 빼고 단지 많은 순, 이미 받은 곳 빼고', () => {
  const keys = new Set(['11710|a|a', '26440|a|a', '26440|a|b', '26350|a|a', '41131|a|a', 'x|a|a']);
  assert.deepEqual(localToLoad(keys, {}), ['26440', '26350']); assert.deepEqual(localToLoad(keys, { 26440: {} }), ['26350']);
  assert.deepEqual(localToLoad(keys, {}, 1), ['26440']); assert.deepEqual(localToLoad(undefined, {}), []); assert.deepEqual(localToLoad([].keys, {}), []);
  assert.deepEqual(['11710', '28110|동|가', '41131', '43111'].map(isCapitalCode), [true, true, true, false]);
});
test('단지별 최근 신고', () => {
  const days = [{ date: '20270102', day: { regions: { 26440: { n: 2, t: [T({}), T({ a: '나' })] }, 26350: { base: true, n: 0, t: [] } } } }, { date: '20270101', day: undefined }];
  assert.deepEqual(hitsOf(days, ['26440|명지동|가', '26350|우동|다']).map((t) => [t.rd, t.a, t.p, t.high]), [['20270102', '가', 50000, false]]);
});
