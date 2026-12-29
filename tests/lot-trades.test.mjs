import test from 'node:test';
import assert from 'node:assert/strict';
import { tradesOfLot, sameArea } from '../lib/lot-trades.js';

const t = (o) => ({ dong: '수진동', jibun: '1298', date: '20250310', amount: 50000, area: 61.595, landAr: 30.1, floor: 3, ...o });
test('같은 동·지번만, 해제 빼고, 최근 것부터', () => {
  const r = tradesOfLot([t({}), t({ date: '20260101', amount: 60000 }), t({ jibun: '1298-1' }), t({ dong: '신흥동' }), t({ cancelled: true }), t({ jibun: '129*' }), t({ jibun: '산 1298' }), t({ jibun: '1298-0', date: '20240101', direct: true })], '수진동', '1298');
  assert.deepEqual(r.map((x) => [x.date, x.amount, !!x.direct]), [['20260101', 60000, false], ['20250310', 50000, false], ['20240101', 50000, true]]);
});
test('같은 면적: 마지막 시장 거래는 직거래·지분을 건너뛰고, 대지지분은 모두 같을 때만', () => {
  const l = [t({ date: '20260301', direct: true, amount: 1 }), t({ date: '20260201', share: true, landAr: 15 }), t({ date: '20260101', amount: 60000 }), t({ area: 53.38, landAr: 26 })];
  const s = sameArea(l, '61.6');
  assert.equal(s.rows.length, 3);
  assert.equal(s.last.amount, 60000);
  assert.equal(s.land, 30.1);
  assert.equal(sameArea([t({}), t({ landAr: 31 })], 61.6).land, null);
  assert.deepEqual(sameArea(l, ''), { rows: [], last: null, land: null });
  assert.equal(sameArea(l, 70).last, null);
});
