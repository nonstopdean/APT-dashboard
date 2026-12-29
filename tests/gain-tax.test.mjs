import test from 'node:test';
import assert from 'node:assert/strict';
import { gainTax, incomeTax, liveRate } from '../lib/gain-tax.js';
import { newHome, evalHome, cleanHomes } from '../lib/my-homes.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.02, `${a} ≠ ${b}`);

test('기본세율: 법의 누진 표에 적힌 금액과 같다', () => {
  [[1400, 84], [5000, 624], [8800, 1536], [15000, 3706], [30000, 9406], [50000, 17406], [100000, 38406], [0, 0], [-5, 0]].forEach(([b, t]) => near(incomeTax(b), t));
});

test('거주기간 공제율: 표 1·표 2(2029년 이후)', () => {
  assert.deepEqual([0, 1.9, 2, 3, 5, 9, 10, 20].map((y) => liveRate(y, true)), [0, 0, 0.16, 0.24, 0.4, 0.72, 0.8, 0.8]);
  assert.deepEqual([1, 2, 5, 15, 20].map((y) => liveRate(y, false)), [0, 0.04, 0.1, 0.3, 0.3]);
});

// 9억 들여 15억에 파는 집(차익 6억). 값은 손계산.
test('양도세: 집 수·거주기간·지역별', () => {
  const t = (p) => gainTax({ sell: 150000, cost: 90000, count: 1, live: 2, adjusted: true, ...p });
  near(t({}).total, 2086.15);                             // 12억 넘는 몫 1.2억, 16% 공제
  near(t({ live: 0 }).total, 23651.1);                    // 조정대상지역인데 안 살면 비과세 없음
  near(t({ live: 0, adjusted: false }).total, 2825.35);   // 조정대상지역이 아니면 안 살아도 비과세
  near(t({ live: 10 }).total, 0);                         // 80% 공제 + 기본공제 2,500만
  near(t({ count: 2 }).total, 36796.1);                   // +20%p, 공제 없음
  near(t({ count: 3 }).total, 43368.6);                   // +30%p
  near(t({ count: 2, live: 5, adjusted: false }).total, 20879.1);
  assert.equal(t({ sell: 120000 }).kind, 'free');
  assert.deepEqual([t({ sell: 80000 }).kind, t({ sell: 80000 }).total], ['loss', 0]);
  near(gainTax({ sell: 1000000, cost: 100000, count: 1, live: 10, adjusted: true }).total, 335162.85); // 공제 한도 10억
  assert.equal(t({ cost: NaN }), null);
});

test('내 매물: 들인 돈은 매수가+분담금+취득세·중개비, 이자는 빼지 않는다', () => {
  const h = { ...newHome('villa', '41131', 1), buy: '5', right: '2', unit: '6', years: '4', sell: '15' };
  const place = { metro: true, adjusted: true };
  const r = evalHome(h, { rate: '5', buyer: { owned: '', sellCnt: '1', live: '2' }, place });
  near(r.gain.total, 2086.15);                            // 5억 + 분담금 4억 = 9억
  near(r.left, 150000 - 100000 - 2086.15);                // 다 합친 돈 9억 + 이자 1억
  const t = evalHome({ ...h, build: '4', fee: '0.1' }, { rate: '5', buyer: { owned: '0', broker: true, sellCnt: '1', live: '2' }, place });
  near(t.gain.gain, 60000 - 550 - 220 - 1184);            // 직접 넣은 비용(수리비 등)은 넣지 않는다
  assert.equal(evalHome({ ...h, right: '' }, { rate: '5', buyer: { sellCnt: '1', live: '2' }, place }).gain, null);
  assert.equal(evalHome({ ...h, sell: '' }, { rate: '5', buyer: { sellCnt: '1', live: '2' }, place }).gain, null);
  assert.equal(evalHome(h, { rate: '5', buyer: { sellCnt: '1', live: '2' }, place: null }).gain, null);
  const c = cleanHomes({ sellCnt: '9', live: '5', items: [h] });
  assert.deepEqual([c.sellCnt, c.live, c.items[0].sell], ['1', '5', '15']);
});
