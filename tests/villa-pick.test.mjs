import test from 'node:test';
import assert from 'node:assert/strict';
import { villaAreas, pickVillas, sinceOf } from '../lib/villa-pick.js';
import { costsAt } from '../lib/buy-pick.js';

const place = { metro: true, adjusted: true };
const q = { cash: 30770, income: NaN, debt: 0, rate: 5, own: 'none', live: true, size: 'any', pref: 'even', sidos: ['경기'] };
test('생애최초 취득세: 5억 59㎡ 아파트 330만, 빌라 220만', () => {
  const f = { ...q, own: 'first' };
  assert.deepEqual([true, false].map((a) => Math.round(costsAt(50000, 59, f, place, a).tax)), [330, 220]);
});
test('어느 지역을 볼지', () => {
  assert.deepEqual([villaAreas(q).length, villaAreas({ sidos: [] }).length, villaAreas({ sidos: ['부산'] }).length], [2, 2, 0]);
  assert.deepEqual(villaAreas({ codes: ['41133', '11710'], sidos: ['경기'] }).map((a) => a.code), ['41133']);
});
test('6개월 창: 해가 바뀌어도', () => { assert.deepEqual([sinceOf(202612), sinceOf(202701), sinceOf(202605)], ['20260701', '20260801', '20251201']); });
test('예산 안, 6개월 안, 같은 지번·면적은 최근 것만', () => {
  const t = (o) => ({ dong: '신흥동', jibun: '1', area: 50, landAr: 33.05785, floor: 1, ...o });
  const r = pickVillas([
    t({ date: '20260930', amount: 40000 }), t({ date: '20261101', amount: 50000 }), t({ date: '20261201', jibun: '2', amount: 50100 }),
    t({ date: '20260630', jibun: '3', amount: 10000 }), t({ date: '20260701', jibun: '4', amount: 20000, landAr: 368 }),
  ], q, { now: 202612 });
  assert.deepEqual([r.n, r.from, r.min], [4, '20260701', 20000]);
  assert.deepEqual(r.fit.map((x) => [x.jibun, x.amount, x.landPy && Math.round(x.landPy)]), [['1', 50000, 5000], ['4', 20000, null]]); // 지분 10평 → 5억÷10
  assert.equal(Math.round(r.fit[0].left), 0); // 필요한 현금 3억 770만
  assert.deepEqual(pickVillas([], q, { now: 202612 }).fit, []);
});
