import test from 'node:test';
import assert from 'node:assert/strict';
import { packSale, unpackSale, mergeSale } from '../lib/sale-move.js';
import { cleanStars } from '../lib/onbid-stars.js';
import { cleanAuctions } from '../lib/auction.js';

const SIDOS = ['경기도']; const CODES = new Set(['41131']);
const star = (id, min = 100) => ({ sido: '경기도', at: '202701020900', x: { id, use: '10200', kind: '연립주택', name: '수진동 🏠', code: '41131', min, eval: 200, to: '202701201700', url: 'https://www.onbid.co.kr/a', later: [{ to: '202702171700', min: 50 }], org: '캠코' } });
const auc = (n, o = {}) => ({ no: `2026타경${n}`, code: '41131', court: '성남지원', min: 7000, min0: 10000, carry: 0, memo: '메모 😀', ...o });
const S = (a) => cleanStars(a, SIDOS); const A = (a) => cleanAuctions(a, CODES);

test('링크로 옮겨도 경매는 그대로, 공매는 알아볼 칸이 남는다', () => {
  const link = packSale({ stars: S([star('1')]), auctions: A([auc(1), auc(2, { carry: null, share: true })]) });
  assert.match(link, /^#sale=[\w-]+$/);
  const r = unpackSale(link, SIDOS, CODES);
  assert.deepEqual(r.auctions, A([auc(1), auc(2, { carry: null, share: true })]));
  assert.equal(r.auctions[0].carry, 0); assert.equal(r.auctions[1].carry, null);
  assert.deepEqual([r.stars[0].x.id, r.stars[0].x.min, r.stars[0].x.name, r.stars[0].x.later], ['1', 100, '수진동 🏠', []]);
});
test('깨진 링크·빈 링크는 null, 가득 찬 목록도 풀린다', () => {
  for (const h of ['', '#sale=', '#sale=@@', `#sale=${btoa('null')}`, packSale({})]) assert.equal(unpackSale(h, SIDOS, CODES), null);
  const full = { stars: S(Array.from({ length: 30 }, (_, i) => star(String(i)))), auctions: A(Array.from({ length: 30 }, (_, i) => auc(i + 1, { memo: '가'.repeat(300) }))) };
  const r = unpackSale(packSale(full), SIDOS, CODES); assert.deepEqual([r.stars.length, r.auctions.length], [30, 30]);
});
test('더하기: 같은 경매는 링크 쪽, 같은 공매는 지금 것, 넘치면 수를 알린다', () => {
  const m = mergeSale({ stars: S([star('1', 100)]), auctions: A([auc(1), auc(2)]) }, { stars: S([star('1', 90), star('2')]), auctions: A([auc(2, { min: 5000 }), auc(3)]) });
  assert.deepEqual(m.stars.map((s) => [s.x.id, s.x.min]), [['1', 100], ['2', 100]]);
  assert.deepEqual(m.auctions.map((h) => [h.no, h.min]), [['2026타경1', 7000], ['2026타경2', 5000], ['2026타경3', 7000]]);
  const big = A(Array.from({ length: 30 }, (_, i) => auc(i + 1)));
  const f = mergeSale({ stars: [], auctions: big }, { stars: [], auctions: A([auc(99)]) }); assert.deepEqual([f.auctions.length, f.left], [30, 1]);
});
