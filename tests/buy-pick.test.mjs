import test from 'node:test';
import assert from 'node:assert/strict';
import { nearestOf } from '../lib/place-info.js';
import { costsAt, maxPrice, scoreOf, shortlist, pickInRegion, rankPicks, meetsNeeds, applyNeeds, PREFS, RULES, SIDOS } from '../lib/buy-pick.js';

const place = { metro: true, adjusted: true };
const q = { cash: 30770, income: NaN, debt: 0, rate: 5, own: 'none', live: true, size: 'any', pref: 'even' };
test('살 수 있는 값: 5억이면 대출 2억, 취득세 550만, 중개비 220만', () => {
  const c = costsAt(50000, 59, q, place);
  assert.deepEqual([c.loan, Math.round(c.tax), Math.round(c.fee), Math.round(c.need)], [20000, 550, 220, 30770]);
  assert.equal(maxPrice(59, q, place), 50000);
  assert.equal(maxPrice(59, { ...q, cash: 30700 }, place), 49800); // 498×100: 0.6154×49,800 = 30,646.9, 49,900이면 30,708
});
test('안 살면 수도권 대출 0원, 집이 있으면 대출 금지에 취득세 8.4%', () => {
  assert.equal(costsAt(50000, 59, { ...q, live: false }, place).loan, 0);
  const c = costsAt(50000, 59, { ...q, own: 'one' }, place); assert.deepEqual([c.loan, Math.round(c.tax)], [0, 4200]);
  assert.equal(costsAt(50000, 59, { ...q, live: false }, { metro: false, adjusted: false }).loan, 35000);
});
test('점수: 비중 합 100, 모르는 항목은 빼고 나눈다', () => {
  Object.values(PREFS).forEach(([, w]) => { assert.equal(Object.values(w).reduce((a, b) => a + b), 100); assert.deepEqual(Object.keys(w), Object.keys(RULES)); });
  // w13 50점×25 + w4 100×10 + vol 100×20 + liq 100×20 + age 60×10 + spare 50×15 = 7600
  assert.equal(scoreOf({ w13: 1, w4: 2, vol: 50, liq: 10, age: 15, spare: 0.9 }, 'even').score, 76);
  assert.equal(scoreOf({ w13: 3, w4: null, vol: null, liq: 1, age: null, spare: null }, 'even').score, 55.6); // 2500÷45
});
const weekly = { report: { all: [
  { full: '경기>경부1권>성남시>수정구', chg13: 1, chg4: 0.25 }, { full: '경기>경부1권>성남시>중원구', chg13: 2, chg4: 0.25 }, { full: '부산>해운대구', chg13: 3, chg4: 1 }] } };
const prices = { items: { 41131: { v: 60000 }, 41133: { v: 50000 }, 26350: { v: 50000 } } };
test('지역 좁히기: 시·도, 흐름 순, 안 살면 토지거래허가구역 제외', () => {
  assert.deepEqual(shortlist({ ...q, sidos: ['경기'] }, weekly, prices).regions.map((r) => r.code), ['41133', '41131']);
  const no = shortlist({ ...q, live: false, sidos: ['경기'], codes: ['41131'] }, weekly, prices); assert.deepEqual([no.regions.length, no.permitSkipped], [0, 1]);
  assert.ok(SIDOS.includes('서울'));
});
test('단지 고르기: 2건 이상·예산 안·거래량 변화', () => {
  const t = (apt, y, m, amount, area = 59) => ({ apt, dong: '가동', year: y, month: m, day: 5, amount, area, buildYear: '2011', floor: 3 });
  const tx = [...Array(10)].map(() => t('옛', 2026, 6, 45000)).concat([...Array(12)].map((_, i) => t('옛', 2026, 9 + (i % 3), 45000)),
    [t('한건', 2026, 11, 45000), t('비쌈', 2026, 11, 60000), t('비쌈', 2026, 12, 60000), t('작은값', 2026, 11, 10000), t('작은값', 2026, 12, 10000)]);
  const [r0] = shortlist({ ...q, codes: ['41131'] }, weekly, prices).regions;
  const r = pickInRegion(r0, tx, q, { now: 202612, completeYm: 202611 });
  assert.deepEqual([r.before, r.recent], [10, 15]); assert.equal(r.vol, 50);
  assert.deepEqual(r.top.map((x) => [x.apt, x.n, x.price, x.max]), [['옛', 12, 45000, 50000]]);
  // w13 50×25 + w4 50×10 + vol 100×20 + liq 100×20 + age(15년) 60×10 + spare 0.9 50×15 = 7100
  assert.equal(r.score, 71); assert.equal(Math.round(r.top[0].left), 30770 - Math.round(27000 + 495 + 198));
  assert.deepEqual(rankPicks([{ score: null }, r]).map((x) => x.score), [71, null]);
});

test('꼭 필요한 조건: 경계값 포함, 모르면 null, 안 맞는 게 하나라도 있으면 false', () => {
  const n = { hh: '500', st: '500', sc: 'all' };
  assert.equal(meetsNeeds({ hh: 500, st: { m: 500 } }, n), true);
  assert.equal(meetsNeeds({ hh: 499, st: null }, n), false);
  assert.equal(meetsNeeds({ hh: null, st: { m: 100 } }, n), null);
  assert.equal(meetsNeeds({ hh: null, st: { m: 501 } }, n), false);
  assert.equal(meetsNeeds({}, { hh: 'all' }), true);
});
test('조건으로 거른 뒤 지역 점수는 남은 상위 3곳 평균', () => {
  const cands = [[90, 100], [80, 600], [70, null], [60, 700], [50, 800], [40, 900]].map(([score, hh]) => ({ score, hh }));
  const r = applyNeeds({ cands, matched: 6, score: 80 }, { hh: '500' }, (x) => ({ hh: x.hh }));
  assert.deepEqual([r.matched, r.unknown, r.score, r.top.map((x) => x.score)], [4, 1, 63.3, [80, 60, 50, 40]]);
  assert.equal(applyNeeds({ cands, score: 80 }, { hh: 'all' }, () => null).score, 80);
});
test('가장 가까운 곳: 위도 0.001도 = 111m', () => {
  assert.deepEqual(nearestOf([{ name: '먼', lat: 37.01, lng: 127 }, { name: '가까운', lat: 37.001, lng: 127 }], { lat: 37, lng: 127 }), { name: '가까운', m: 111 });
  assert.equal(nearestOf([], { lat: 37, lng: 127 }), null);
});
