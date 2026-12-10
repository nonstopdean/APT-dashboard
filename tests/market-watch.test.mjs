// v309 브리핑용 시세 요약 단위 테스트. 기대값은 코드를 돌리기 전에 손으로 계산해 적었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyChanges, pickWeeklyTable, isoWeekId, weeklyChanges, WATCH_REGIONS } from '../lib/market-watch.js';

test('monthlyChanges: 전월·3개월 대비', () => {
  // 202609 100 → 202612 110: 3개월 +10%; 202611 105 → 전월 대비 110/105−1 = 4.7619% → 4.76
  const r = monthlyChanges([
    { ym: '202612', value: 110 }, { ym: '202609', value: 100 }, { ym: '202611', value: 105 }, { ym: '202610', value: 102 },
  ]);
  assert.equal(r.ym, '202612');
  assert.equal(r.value, 110);
  assert.equal(r.mom, 4.76);
  assert.equal(r.chg3, 10);
  assert.deepEqual(r.series.map((x) => x.ym), ['202609', '202610', '202611', '202612']);
});

test('monthlyChanges: 연도 넘김, 빠진 달은 null', () => {
  // 202702 기준 3개월 전 = 202611(없음) → null, 전월 202701 200 → 202702 190: −5%
  const r = monthlyChanges([{ ym: '202701', value: 200 }, { ym: '202702', value: 190 }, { ym: '202612', value: 1 }]);
  assert.equal(r.mom, -5);
  assert.equal(r.chg3, null);
  assert.equal(monthlyChanges([]), null);
  assert.equal(monthlyChanges([{ ym: 'x', value: 1 }]), null);
});

test('pickWeeklyTable: 주간 아파트 매매가격지수 중 가장 짧은 이름', () => {
  const t = pickWeeklyTable([
    { STATBL_ID: 'A1', STATBL_NM: '(월) 매매가격지수_아파트', DTACYCLE_CD: 'MM' },
    { STATBL_ID: 'W2', STATBL_NM: '(주) 규모별 매매가격지수_아파트', DTACYCLE_CD: 'WK' },
    { STATBL_ID: 'W3', STATBL_NM: '(주) 전세가격지수_아파트' },
    { STATBL_ID: 'W1', STATBL_NM: '(주) 매매가격지수_아파트' },
  ]);
  assert.deepEqual(t, { id: 'W1', name: '(주) 매매가격지수_아파트' });
  assert.equal(pickWeeklyTable([{ STATBL_ID: 'A1', STATBL_NM: '(월) 매매가격지수_아파트', DTACYCLE_CD: 'MM' }]), null);
});

test('pickWeeklyTable: 실제 R-ONE 주간 표 이름(v310 배포본에서 받은 목록)', () => {
  const t = pickWeeklyTable([
    { STATBL_ID: 'T242143133025413', STATBL_NM: '(주) 규모별 매매가격지수', DTACYCLE_CD: 'WK' },
    { STATBL_ID: 'T247243133036080', STATBL_NM: '(주) 연령별 매매가격지수', DTACYCLE_CD: 'WK' },
    { STATBL_ID: 'T248163133074619', STATBL_NM: '(주) 매매수급동향', DTACYCLE_CD: 'WK' },
    { STATBL_ID: 'T244183132827305', STATBL_NM: '(주) 매매가격지수', DTACYCLE_CD: 'WK' },
  ]);
  assert.deepEqual(t, { id: 'T244183132827305', name: '(주) 매매가격지수' });
});

test('isoWeekId', () => {
  // 2026-12-10(목) → 2026년 1월 1일이 목요일이라 1주 = 12/29(2025)~1/4. 12/10은 50주.
  assert.equal(isoWeekId(new Date(Date.UTC(2026, 11, 10))), '202650');
  // 2027-01-01(금) → 2026년 53주(2026년은 목요일 시작이라 53주까지 있음)
  assert.equal(isoWeekId(new Date(Date.UTC(2027, 0, 1))), '202653');
  assert.equal(isoWeekId(new Date(Date.UTC(2026, 0, 1))), '202601');
});

test('weeklyChanges: 전주 대비·연속 상승·13주', () => {
  // 100,101,...,114 (15주) → 최신 114, 전주 113 → 0.88%, 연속 상승 14주, 13주 전(인덱스 1 = 101) 대비 114/101−1 = 12.871% → 12.87
  const rows = Array.from({ length: 15 }, (_, i) => ({ t: `2026${String(30 + i).padStart(2, '0')}`, value: 100 + i }));
  const r = weeklyChanges(rows);
  assert.equal(r.value, 114);
  assert.equal(r.wow, 0.88);
  assert.equal(r.streak, 14);
  assert.equal(r.chg13, 12.87);
});

test('weeklyChanges: 하락 연속은 음수, 보합이면 멈춤', () => {
  // 100, 100, 99, 98 → 연속 하락 2주(−2), 전주 대비 98/99−1 = −1.0101% → −1.01, 13주 자료 부족 → null
  const r = weeklyChanges([{ t: '1', value: 100 }, { t: '2', value: 100 }, { t: '3', value: 99 }, { t: '4', value: 98 }]);
  assert.equal(r.streak, -2);
  assert.equal(r.wow, -1.01);
  assert.equal(r.chg13, null);
  // 마지막이 보합 → 0
  assert.equal(weeklyChanges([{ t: '1', value: 1 }, { t: '2', value: 2 }, { t: '3', value: 2 }]).streak, 0);
});

test('WATCH_REGIONS 코드가 rone-regions와 같음', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../lib/rone-regions.js', import.meta.url), 'utf8');
  WATCH_REGIONS.forEach((r) => assert.ok(src.includes(`'${r.code}': '${r.cls}'`), r.code));
});
