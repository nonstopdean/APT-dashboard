import test from 'node:test';
import assert from 'node:assert/strict';
import { backfillMonths, maxFromYm, monthsBefore, backfillTask } from '../lib/daily-report.js';

// 기대값(손계산): 2026.09 → 2006.01 = 20년×12 + 8 + 1 = 249개월
test('2006.01까지 대상 달 — 앞 34개는 예전 목록과 같다', () => {
  const ms = backfillMonths('202609');
  assert.equal(ms.length, 249);
  assert.equal(ms[0], '202609');
  assert.equal(ms[33], '202312');
  assert.equal(ms[248], '200601');
  assert.deepEqual(ms.slice(0, 34), ['202609', ...monthsBefore('202609', 33)]);
  // 이미 채운 2788건(82지역×34달) 다음 작업은 35번째 달(2023.11)의 첫 지역
  assert.deepEqual(backfillTask(2788, 82, ms), { regionIdx: 0, ym: '202311' });
  assert.equal(82 * ms.length, 20418);
  assert.deepEqual(backfillMonths('200601'), ['200601']);
  assert.deepEqual(backfillMonths('200512'), ['200512']);
});

test('채운 범위 시작 달', () => {
  assert.equal(maxFromYm(null), null);
  assert.equal(maxFromYm({ done: 2788, total: 20418, reachedYm: '202312' }), '202312');
  assert.equal(maxFromYm({ done: 20418, total: 20418, reachedYm: '200601', startYm: '200601' }), '200601');
  assert.equal(maxFromYm({ done: 2788, total: 2788, reachedYm: '202312' }), '202312');
});
