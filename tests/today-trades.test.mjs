import test from 'node:test';
import assert from 'node:assert/strict';
import { cityOf, normCity, citiesOf, cardOf, todayCards } from '../lib/today-trades.js';

test('도시·구 이름', () => {
  assert.deepEqual(cityOf({ code: '41131', name: '성남시 수정구', sido: '경기도' }), { city: '성남', gu: '수정구' });
  assert.deepEqual(cityOf({ code: '41210', name: '광명시', sido: '경기도' }), { city: '광명', gu: '광명시' });
  assert.deepEqual(cityOf({ code: '11680', name: '강남구', sido: '서울특별시' }), { city: '서울', gu: '강남구' });
  assert.deepEqual(cityOf({ code: '41800', name: '연천군', sido: '경기도' }), { city: '연천', gu: '연천군' });
  assert.equal(normCity(' 성남시 '), '성남');
  assert.equal(normCity('서울특별시'), '서울');
  const cs = citiesOf([
    { code: '41131', name: '성남시 수정구', sido: '경기도' },
    { code: '41135', name: '성남시 분당구', sido: '경기도' },
    { code: '41210', name: '광명시', sido: '경기도' },
  ]);
  assert.deepEqual(cs.map((c) => [c.city, c.gus.length]), [['성남', 2], ['광명', 1]]);
});

// 기대값(손계산): 14.5억 vs 최고 16.1억 → −1.6억, −9.9%(below) / 21.65 vs 24.45 → −2.8억, −11.5%(drop10)
// 신고가 7.55억, 이전 6억 → +1.55억, +25.8%
test('카드 종류와 비교', () => {
  const t = { c: '41131', a: '산성역포레스티아', g: '신흥동', ar: 74.96, f: '3', y: 2026, m: 12, d: 22, p: 145000 };
  const c1 = cardOf(t, null, { '산성역포레스티아|신흥동|75': [161000, 20260915] });
  assert.equal(c1.kind, 'below'); assert.equal(c1.diff, -16000); assert.equal(c1.pct, -9.9); assert.equal(c1.refDate, 20260915);
  const c2 = cardOf({ ...t, p: 216500 }, null, { '산성역포레스티아|신흥동|75': [244500, 20260301] });
  assert.equal(c2.kind, 'drop10'); assert.equal(c2.pct, -11.5);
  const c3 = cardOf({ ...t, p: 75500 }, { pm: 60000, pd: 20240105 }, { '산성역포레스티아|신흥동|75': [75500, 20261212] });
  assert.equal(c3.kind, 'high'); assert.equal(c3.diff, 15500); assert.equal(c3.pct, 25.8);
  assert.equal(cardOf(t, null, { '산성역포레스티아|신흥동|75': [145000, 20261222] }).kind, 'peak');
  assert.equal(cardOf(t, null, {}).kind, 'none');
  assert.equal(cardOf(t, null, undefined).pct, null);
});

test('구별 묶음 — 다른 도시 거래는 빼고, 비싼 순', () => {
  const tr = (c, a, p, extra = {}) => ({ c, a, g: '동', ar: 84, f: '1', y: 2026, m: 12, d: 1, p, ...extra });
  const report = {
    trades: [tr('41131', 'A', 90000), tr('41135', 'B', 200000), tr('11680', 'C', 500000), tr('41131', 'D', 50000)],
    highs: [{ ...tr('41131', 'D', 50000), pm: 40000, pd: 20250101 }],
  };
  const gus = [{ code: '41131', name: '수정구' }, { code: '41133', name: '중원구' }, { code: '41135', name: '분당구' }];
  const maxMaps = { '41135': { 'B|동|84': [250000, 20260101] } };
  const out = todayCards(report, gus, maxMaps);
  assert.equal(out.total, 3);
  assert.equal(out.high, 1);
  assert.equal(out.drop10, 1); // B: 20억 vs 25억 = −20%
  assert.deepEqual(out.cards.map((c) => c.a), ['B', 'A', 'D']);
  assert.deepEqual(out.byGu.map((g) => [g.name, g.n, g.high, g.drop10]), [['수정구', 2, 1, 0], ['중원구', 0, 0, 0], ['분당구', 1, 0, 1]]);
  assert.equal(out.cards[0].gu, '분당구');
  assert.equal(todayCards(null, gus).total, 0);
});
