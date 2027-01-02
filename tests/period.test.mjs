import test from 'node:test';
import assert from 'node:assert/strict';
import { ymAdd, ymCount, ymList, fixRange, shiftRange, planLoads, collectTx, parseYm, moveKnob, nearKnob, planBack } from '../lib/period.js';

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
  const long = planLoads(['11710'], ymList('200701', '202612'), none).map((r) => [r.start, r.end, r.pairs]); // 240 = 36×6 + 24
  assert.equal(long.length, 7); assert.deepEqual(long[0], ['202401', '202612', 36]); assert.deepEqual(long[6], ['200701', '200812', 24]);
  const have = new Set(['A_202601', 'B_202601', 'A_202602']);
  assert.deepEqual(planLoads(['A', 'B'], ymList('202512', '202603'), (k) => have.has(k)), [
    { codes: ['A', 'B'], start: '202602', end: '202603', pairs: 4 }, { codes: ['A', 'B'], start: '202512', end: '202512', pairs: 2 }]);
  assert.deepEqual(planLoads(['A'], ['202601'], (k) => have.has(k)), []);
});
test('거래 모으기: 고른 달만, 최근 계약부터', () => {
  const raw = { A_202001: [{ year: 2020, month: 1, day: 3 }, { year: 2020, month: 1, day: 20 }], A_202002: [{ year: 2020, month: 2, day: 1, x: 1 }], A_202003: [{ year: 2020, month: 3, day: 1 }] };
  assert.deepEqual(collectTx(raw, ['A'], ['202001', '202002'], (t) => !t.x).map((t) => [t.day, t.regionCode]), [[20, 'A'], [3, 'A']]);
});
test('직접 적은 달 읽기', () => {
  for (const t of ['202103', '2021.3', '2021.03', '2021-03', '2021/3', '2021 3', '2021년 3월', '21.3', ' 2021.03. ']) assert.equal(parseYm(t), '202103', t);
  assert.equal(parseYm('2021'), '202101'); assert.equal(parseYm('2021년', true), '202112');
  for (const t of ['', '2021.13', '202100', '20210', '3', 'abc', null, '18.05.01']) assert.equal(parseYm(t), '', String(t));
});
test('막대 손잡이: 서로 넘어가지 않고, 빈 곳은 가까운 쪽이 온다', () => {
  const r = { start: '202001', end: '202012' };
  assert.deepEqual(moveKnob(r, 'start', '202105'), { start: '202012', end: '202012' });
  assert.deepEqual(moveKnob(r, 'end', '201905'), { start: '202001', end: '202001' });
  assert.deepEqual(moveKnob(r, 'start', '201001'), { start: '201001', end: '202012' });
  assert.equal(nearKnob(r, '202003'), 'start'); assert.equal(nearKnob(r, '202011'), 'end');
  const one = { start: '202012', end: '202012' };
  assert.equal(nearKnob(one, '202001'), 'start'); assert.equal(nearKnob(one, '202105'), 'end');
});
test('앞선 기간만 나눠 받기: 가까운 달부터, 빈틈·겹침 없이', () => {
  assert.deepEqual(planBack('202402', '202203'), [{ start: '202203', end: '202401' }]); // 23개월
  assert.deepEqual(planBack('202402', '202101', 12), [{ start: '202302', end: '202401' }, { start: '202202', end: '202301' }, { start: '202102', end: '202201' }, { start: '202101', end: '202101' }]);
  assert.deepEqual(planBack('202402', '202402'), []); assert.deepEqual(planBack('202402', '202501'), []);
  const all = planBack('202402', '200601').flatMap((r) => ymList(r.start, r.end)); // 217개월
  assert.equal(all.length, 217); assert.equal(new Set(all).size, 217);
});
