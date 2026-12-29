import test from 'node:test';
import assert from 'node:assert/strict';
import { acqTax, baseRate, isMetro } from '../lib/acq-tax.js';
import { cleanHomes, evalHome, newHome } from '../lib/my-homes.js';

const t = (o) => acqTax({ area: 45, apt: false, owned: 0, metro: true, adjusted: true, ...o });
const near = (r, v) => assert.ok(Math.abs(r.total - v) < 0.01, `${r.total} ≠ ${v}`);

test('표준세율: 6억 1% · 7억 1.67% · 9억 3%', () => {
  assert.deepEqual([60000, 70000, 75000, 90000, 90001].map(baseRate), [0.01, 0.0167, 0.02, 0.03, 0.03]);
  near(t({ price: 50000 }), 550); // 500 + 교육세 50
  near(t({ price: 70000 }), 1285.9); // 1169 + 116.9
  near(t({ price: 100000, area: 99, apt: true }), 3500); // 3000 + 300 + 농특세 200
});

test('생애최초: 60㎡ 이하 빌라(수도권 6억까지) 300만, 그 밖 200만, 12억 넘으면 없음', () => {
  near(t({ price: 50000, first: true }), 220); // 200 + 20
  near(t({ price: 50000, first: true, apt: true }), 330); // 300 + 30
  near(t({ price: 50000, first: true, area: NaN }), 330); // 면적을 모르면 적은 쪽
  near(t({ price: 40000, first: true, metro: false }), 220); // 비수도권은 3억까지라 200만 감면
  near(t({ price: 15000, first: true, apt: true }), 0);
  near(t({ price: 121000, first: true }), 3993);
  near(t({ price: 50000, first: true, owned: 1, adjusted: false }), 550); // 집이 있으면 생애최초 아님
});

test('중과: 조정지역 2주택 8%·3주택 12%, 비조정 3주택 8%·4주택 12%, 일시적 2주택은 표준', () => {
  near(t({ price: 60000, owned: 1 }), 5040); // 4800 + 240
  near(t({ price: 60000, owned: 1, temp: true }), 660);
  near(t({ price: 100000, owned: 2, area: 99, temp: true }), 13400); // 12000 + 400 + 1000
  assert.deepEqual([1, 2, 3].map((owned) => t({ price: 50000, owned, adjusted: false }).rate), [0.01, 0.08, 0.12]);
});

test('철거 뒤 입주권은 땅 4.6%, 집 수와 상관없음', () => {
  near(t({ price: 50000, gone: true, owned: 3, first: true }), 2300);
  assert.equal(acqTax({ price: NaN, owned: 0 }), null);
  assert.deepEqual(['11710', '28177', '41131', '26440'].map(isMetro), [true, true, true, false]);
});

test('내 매물 비교: 켜면 현금·합친 돈에 더하고, 끄면 예전과 같다', () => {
  const h = { ...newHome('villa', '41131', 1), buy: '5', right: '2', unit: '6', years: '0', deposit: '1', area: '45', fee: '0.02' };
  const off = evalHome(h, { rate: '5' });
  assert.deepEqual([off.tax, off.cash, off.total], [null, 40200, 90200]);
  const on = evalHome(h, { rate: '5', buyer: { owned: '0', first: true }, place: { metro: true, adjusted: true } });
  assert.deepEqual([on.tax.total, on.cash, on.total].map(Math.round), [220, 40420, 90420]);
  const noPlace = evalHome(h, { rate: '5', buyer: { owned: '0' }, place: null });
  assert.deepEqual([noPlace.tax, noPlace.cash, noPlace.total, noPlace.missing], [null, null, null, ['지역']]);
});

test('저장분: 예전 저장분은 자동 계산 꺼짐, 이상한 값은 버린다', () => {
  assert.equal(cleanHomes({ items: [] }).owned, '');
  const c = cleanHomes({ owned: '1', temp: true, first: 'x', items: [{ id: 'a', kind: 'villa', gone: true, adj: 'n' }, { id: 'b', kind: 'apt', gone: true, adj: '?' }] });
  assert.deepEqual([c.owned, c.temp, c.first, c.items[0].gone, c.items[0].adj, c.items[1].gone, c.items[1].adj], ['1', true, false, true, 'n', false, '']);
});
