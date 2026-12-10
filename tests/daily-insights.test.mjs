// v310 "오늘 숫자 읽기"·전월세 일일 집계 단위 테스트. 기대값은 코드를 돌리기 전에 손으로 계산해 적었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  median, daysBetween, sidoHighRatio, highStats, dailyInsights,
  rentFpOf, rentCountsOf, rentDiffNew, rentRegionSummary, mergeRentReport, rentScope,
} from '../lib/daily-insights.js';

test('median·daysBetween', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([10, 30, 20, 40]), 25);
  assert.equal(median([]), null);
  assert.equal(daysBetween(20251201, 20261205), 369); // 2025.12.01 → 2026.12.01 365일 + 4
  assert.equal(daysBetween('2026', 20261205), null);
});

test('sidoHighRatio: 권역별 신고가 비율', () => {
  // 서울 10+30=40건 중 2+1=3건 → 7.5%, 인천 없음, 경기 20건 중 5건 → 25%
  const r = sidoHighRatio([{ code: '11680', n: 10, h: 2 }, { code: '11710', n: 30, h: 1 }, { code: '41135', n: 20, h: 5 }]);
  assert.deepEqual(r.서울, { n: 40, h: 3, ratio: 7.5 });
  assert.deepEqual(r.인천, { n: 0, h: 0, ratio: null });
  assert.deepEqual(r.경기, { n: 20, h: 5, ratio: 25 });
});

const A = { p: 110, pm: 100, pd: 20251201, y: 2026, m: 12, d: 5, ar: 59, by: 2020 };
const B = { p: 100.5, pm: 100, pd: 20230101, y: 2026, m: 12, d: 6, ar: 84.9, by: 1990 };
const C = { p: 103, pm: 100, pd: 20261101, y: 2026, m: 12, d: 1, ar: 114, by: null };

test('highStats: 상승폭·오래된 기록·면적·연식', () => {
  // 상승폭 10%, 0.5%, 3% → 중간값 3, 1% 이하 1건(B), 10% 이상 1건(A)
  // 이전 최고 뒤 경과: A 369일, B 2023.01.01→2026.12.06 = 약 1435일, C 30일 → 1년+ 2건, 3년+ 1건
  const s = highStats([A, B, C], 2026);
  assert.equal(s.n, 3);
  assert.equal(s.medianGain, 3);
  assert.equal(s.within1, 1);
  assert.equal(s.over10, 1);
  assert.equal(s.biggest.p, 110);
  assert.equal(s.biggest.gain, 10);
  assert.equal(s.oldRecord1y, 2);
  assert.equal(s.oldRecord3y, 1);
  assert.deepEqual(s.area, { small: 1, mid: 1, large: 1 });
  assert.deepEqual(s.age, { newer: 1, older: 1, known: 2 }); // A 6년차 신축, B 36년차, C 모름
});

test('dailyInsights: 중간값·잘림 표시·전세 비율', () => {
  // 매매 10·30·20·40 → 중간값 25, 실제 신고 5건인데 4건만 있음 → partial
  // 신고가 2/5 = 40%, 전세 보증금 5·15·10·20 → 중간값 12.5 → 매매 중간값 대비 50%, 월세 6건, 전세 비중 40%
  const r = dailyInsights({
    trades: [{ p: 10 }, { p: 30 }, { p: 20 }, { p: 40 }], highs: [A, B], byRegion: [], total: 5, highCount: 2, year: 2026,
    rent: { n: 10, j: 4, deposits: [5, 15, 10, 20] },
  });
  assert.equal(r.medianSale, 25);
  assert.equal(r.medianSalePartial, true);
  assert.equal(r.highRatio, 40);
  assert.equal(r.highsPartial, false);
  assert.deepEqual(r.rent, { n: 10, jeonse: 4, wolse: 6, jeonseShare: 40, medianJeonse: 12.5, ratio: 50 });
  assert.equal(dailyInsights({ trades: [], highs: [], byRegion: [], total: 0, highCount: 0, rent: null }).rent, null);
});

test('전월세 지문 비교: 같은 신고가 여러 건이어도 늘어난 만큼만 새 신고', () => {
  const x = { apt: '가', dong: '동', area: 84.9, floor: 3, year: 2026, month: 12, day: 1, deposit: 50000, monthlyRent: 0 };
  const y = { ...x, floor: 5 };
  const z = { ...x, monthlyRent: 100 };
  assert.notEqual(rentFpOf(x), rentFpOf(z)); // 월세만 달라도 다른 신고
  const prev = rentCountsOf([x, x, y]);
  const got = rentDiffNew(prev, [x, x, x, y, z]);
  assert.equal(got.length, 2); // x 한 건 더, z 새로
  assert.equal(rentFpOf(got[0]), rentFpOf(x));
  assert.equal(rentFpOf(got[1]), rentFpOf(z));
});

test('rentRegionSummary·mergeRentReport·rentScope', () => {
  // 전세(보증금 3억·월세 0) 1건, 월세 1건, 보증금 0원 0월세(자료 이상) → 전세로 안 셈
  const s = rentRegionSummary('11680', [
    { deposit: 30000, monthlyRent: 0 }, { deposit: 1000, monthlyRent: 50 }, { deposit: 0, monthlyRent: 0 },
  ]);
  assert.deepEqual(s, { code: '11680', n: 3, j: 1, jd: [30000] });
  // 이전 리포트 강남 5건 → 다시 도는 크론이 강남 6건(바꿔 끼움)·인천 중구 3건을 더함
  const prev = { byRegion: [{ code: '11680', n: 5, j: 2, jd: [1, 2] }], baseline: ['41135'] };
  const m = mergeRentReport(prev, '20261210', [{ code: '28110', n: 3, j: 1, jd: [7] }, { code: '11680', n: 6, j: 3, jd: [1, 2, 3] }], [], ['41590']);
  assert.equal(m.total, 9);
  assert.equal(m.jeonse, 4);
  assert.deepEqual(m.bySido, { 서울: { n: 6, j: 3 }, 인천: { n: 3, j: 1 }, 경기: { n: 0, j: 0 } });
  assert.deepEqual(m.byRegion.map((g) => g.code), ['11680', '28110']);
  assert.deepEqual(m.baseline, ['41135', '41590']);
  assert.deepEqual(rentScope(m, '인천', ''), { n: 3, j: 1, deposits: [7] });
  assert.deepEqual(rentScope(m, '', '11680'), { n: 6, j: 3, deposits: [1, 2, 3] });
  assert.equal(rentScope(null, '', ''), null);
});
