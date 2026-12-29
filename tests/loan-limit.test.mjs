import test from 'node:test';
import assert from 'node:assert/strict';
import { loanLimit, loanCap, principalOf, monthlyOf } from '../lib/loan-limit.js';

const reg = { metro: true, adjusted: true };
const cap = { metro: true, adjusted: false };
const local = { metro: false, adjusted: false };
const max = (o) => { const r = loanLimit(o); return [Math.round(r.max), r.by]; };

test('집값 구간별 상한', () => {
  assert.deepEqual([150000, 150001, 250000, 250001].map(loanCap), [60000, 40000, 40000, 20000]);
});
test('규제지역 무주택 40%와 금액 상한', () => {
  assert.deepEqual(max({ price: 60000, ...reg }), [24000, 'ltv']);
  assert.deepEqual(max({ price: 150000, ...reg }), [60000, 'ltv']);
  assert.deepEqual(max({ price: 160000, ...reg }), [40000, 'cap']);
  assert.deepEqual(max({ price: 300000, ...reg }), [20000, 'cap']);
});
test('비규제 수도권 70%·6억, 지방은 금액 상한 없음', () => {
  assert.deepEqual(max({ price: 50000, ...cap }), [35000, 'ltv']);
  assert.deepEqual(max({ price: 100000, ...cap }), [60000, 'cap']);
  assert.deepEqual(max({ price: 100000, ...local }), [70000, 'ltv']);
});
test('생애최초: 수도권·규제지역 70%, 지방 80%(6억까지, 일반이 크면 일반)', () => {
  assert.deepEqual(max({ price: 60000, ...reg, first: true }), [42000, 'ltv']);
  assert.deepEqual(max({ price: 100000, ...reg, first: true }), [60000, 'cap']);
  assert.deepEqual(max({ price: 50000, ...local, first: true }), [40000, 'ltv']);
  assert.deepEqual(max({ price: 100000, ...local, first: true }), [70000, 'ltv']);
});
test('집이 있으면 수도권·규제지역은 0, 곧 팔면 무주택과 같음, 지방 60%', () => {
  assert.deepEqual(max({ price: 60000, ...reg, owned: 1 }), [0, 'owned']);
  assert.deepEqual(max({ price: 60000, ...cap, owned: 2, temp: true }), [0, 'owned']);
  assert.deepEqual(max({ price: 60000, ...reg, owned: 1, temp: true }), [24000, 'ltv']);
  assert.deepEqual(max({ price: 50000, ...local, owned: 1 }), [30000, 'ltv']);
});
test('이어받을 보증금은 한도에서 뺀다', () => {
  assert.deepEqual(max({ price: 60000, ...reg, deposit: 10000 }), [14000, 'ltv']);
  assert.deepEqual(max({ price: 60000, ...reg, deposit: 30000 }), [0, 'ltv']);
});
test('DSR 40%: 연소득 6천만·금리 5%(+스트레스 3%)·30년 → 2억 7,257만', () => {
  assert.equal(Math.round(principalOf(2400, 8)), 27257);
  assert.deepEqual(max({ price: 100000, ...reg, income: 6000, rate: 5 }), [27257, 'dsr']);
  assert.deepEqual(max({ price: 60000, ...reg, income: 6000, rate: 5 }), [24000, 'ltv']);
  assert.equal(Math.round(loanLimit({ price: 100000, ...local, income: 6000, rate: 5 }).max), 34272); // 지방 +0.75%
  assert.equal(Math.round(loanLimit({ price: 100000, ...reg, income: 6000, debt: 1200, rate: 5 }).max), 13628); // 절반
  assert.equal(loanLimit({ price: 100000, ...reg, income: 6000, debt: 3000, rate: 5 }).max, 0);
  assert.equal(principalOf(1200, 0), 36000);
});
test('매수가가 없으면 null', () => assert.equal(loanLimit({ price: NaN, ...reg }), null));
test('매달 갚을 돈: 2억·5%·30년 107.36만', () => {
  assert.equal(monthlyOf(20000, 5).toFixed(2), '107.36');
  assert.equal(monthlyOf(40000, 5).toFixed(2), '214.73');
  assert.equal(monthlyOf(36000, 0), 100);
  assert.equal(monthlyOf(20000, NaN), null);
  assert.equal(monthlyOf(0, 5), null);
});
