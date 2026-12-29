import test from 'node:test';
import assert from 'node:assert/strict';
import { unitPrices, matchUnit, guessRight } from '../lib/public-price.js';
import { newHome, cleanHomes, editHome, packHomes, unpackHomes } from '../lib/my-homes.js';

const R = (ho, area, price, dong = '') => ({ ho, area, price, dong, year: '2026' });
// 신흥동 2621 실제 응답(2026-12-29)에서 옮긴 값
const rows = [R('302', 59.88, 361000000), R('지층02', 59.88, 233000000), R('102', 59.88, 325000000), R('302', 59.88, 361000000)];

test('호수별 공시가격: 중복은 하나로, 원 → 만원, 지층부터', () => {
  assert.deepEqual(unitPrices(rows).map((u) => [u.ho, u.price]), [['지층02', 23300], ['102', 32500], ['302', 36100]]);
  assert.deepEqual(unitPrices([R('', 1, 1), R('101', 1, 0)]), []);
  assert.deepEqual(unitPrices(null), []);
});
test('대장에서 고른 호수와 맞추기: 지하 구분, 면적이 다르거나 둘 이상이면 못 찾음', () => {
  const l = unitPrices(rows);
  assert.equal(matchUnit(l, { ho: '302호', area: 59.9 }).price, 36100);
  assert.equal(matchUnit(l, { ho: '지하2호', area: 59.88 }).price, 23300);
  assert.equal(matchUnit(l, { ho: '2', area: 59.88 }), null);
  assert.equal(matchUnit(l, { ho: '302', area: 45 }), null);
  assert.equal(matchUnit(unitPrices([R('101', 50, 1e8, 'A'), R('101', 50, 2e8, 'B')]), { ho: '101', area: 50 }), null);
});
test('권리가액 어림: 3.85억 × 1.3 = 5.005억', () => {
  assert.equal(guessRight(38500, '1.3'), '5.005');
  assert.equal(guessRight(23300, '1'), '2.33');
});
test('어림 표시: 저장·링크로 유지, 권리가액을 직접 고치면 떼고, 다른 지번이면 어림값도 지운다', () => {
  const h = { ...newHome('villa', '41131', 1), dong: '신흥동', jibun: '2621', right: '4.693', rg: { pub: 36100, m: '1.3' } };
  assert.deepEqual(unpackHomes(packHomes(cleanHomes({ items: [h] }))).items[0].rg, { pub: 36100, m: '1.3' });
  assert.equal(editHome(h, { right: '5' }).rg, null);
  assert.equal(editHome(h, { buy: '6' }).rg.m, '1.3');
  const n = editHome(h, { jibun: '1' });
  assert.deepEqual([n.right, n.rg], ['', null]);
  assert.equal(editHome({ ...h, rg: null }, { jibun: '1' }).right, '4.693'); // 직접 넣은 값은 둔다
  for (const rg of [undefined, 'x', { pub: -1, m: '1' }, { pub: 5, m: '9' }]) assert.equal(cleanHomes({ items: [{ ...h, rg }] }).items[0].rg, null);
});
