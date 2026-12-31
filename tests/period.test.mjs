import test from 'node:test';
import assert from 'node:assert/strict';
import { ymAdd, ymCount, ymList, fixRange, shiftRange, planLoads, collectTx } from '../lib/period.js';

test('달 계산', () => {
  assert.equal(ymAdd('202601', -1), '202512'); assert.equal(ymAdd('202512', 1), '202601'); assert.equal(ymAdd('202612', -239), '200701');
  assert.equal(ymCount('202001', '202112'), 24); assert.deepEqual(ymList('202511', '202602'), ['202511', '202512', '202601', '202602']);
});
test('기간 바로잡기와 앞뒤로 옮기기', () => {
  assert.deepEqual(fixRange('202212', '202001', '202612'), { start: '202001', end: '202212' });
  assert.deepEqual(fixRange('199001', '203001', '202612'), { start: '200601', end: '202612' });
  assert.deepEqual(shiftRange({ start: '202607', end: '202612' }, -1, '202612'), { start: '202601', end: '202606' });
  assert.deepEqual(shiftRange({ start: '202604', end: '202609' }, 1, '202612'), { start: '202607', end: '202612' });
  assert.deepEqual(shiftRange({ start: '200603', end: '200702' }, -1, '202612'), { start: '200601', end: '200612' });
});
test('없는 달만 최근부터 나눠 받는다', () => {
  const none = () => false;
  assert.deepEqual(planLoads(['11710'], ymList('200701', '202612'), none).map((r) => [r.start, r.end, r.pairs]), [['201701', '202612', 120], ['200701', '201612', 120]]);
  const have = new Set(['A_202601', 'B_202601', 'A_202602']);
  assert.deepEqual(planLoads(['A', 'B'], ymList('202512', '202603'), (k) => have.has(k)), [
    { codes: ['A', 'B'], start: '202602', end: '202603', pairs: 4 }, { codes: ['A', 'B'], start: '202512', end: '202512', pairs: 2 }]);
  assert.deepEqual(planLoads(['A'], ['202601'], (k) => have.has(k)), []);
});
test('거래 모으기: 고른 달만, 최근 계약부터', () => {
  const raw = { A_202001: [{ year: 2020, month: 1, day: 3 }, { year: 2020, month: 1, day: 20 }], A_202002: [{ year: 2020, month: 2, day: 1, x: 1 }], A_202003: [{ year: 2020, month: 3, day: 1 }] };
  assert.deepEqual(collectTx(raw, ['A'], ['202001', '202002'], (t) => !t.x).map((t) => [t.day, t.regionCode]), [[20, 'A'], [3, 'A']]);
});
