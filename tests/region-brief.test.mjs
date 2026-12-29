// v316 지역 리포트 단위 테스트. 기대값은 코드를 돌리기 전에 손으로 계산해 적었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchWeekly, newHighs, windowCompare, topComplexes, ymAdd, median, briefLines } from '../lib/region-brief.js';
import { isRegulatedByCode } from '../lib/regions.js';
import { regulationOf } from '../lib/regulation-status.js';
import { zonesOf, REDEV_STAGES } from '../lib/redev-zones.js';

const ALL = [
  { full: '경기', name: '경기' },
  { full: '경기>경부1권>성남시', name: '성남시' },
  { full: '경기>경부1권>성남시>수정구', name: '성남 수정구' },
  { full: '서울', name: '서울' },
  { full: '서울>강남지역>동남권>송파구', name: '서울 송파구' },
  { full: '서울>강서지역>서남권>강서구', name: '서울 강서구' },
  { full: '부산>서부산권>강서구', name: '부산 강서구' },
  { full: '경기>서해안권>화성시>동탄구', name: '화성 동탄구' },
];

test('ymAdd·median', () => {
  assert.equal(ymAdd(202601, -1), 202512);
  assert.equal(ymAdd(202611, 3), 202702);
  assert.equal(ymAdd(202610, -5), 202605);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), null);
});

test('matchWeekly: 같은 이름 구는 시·도로 가르고, 시 이름이 있으면 부모 행도', () => {
  const a = matchWeekly(ALL, '경기', '성남시 수정구');
  assert.equal(a.self.full, '경기>경부1권>성남시>수정구');
  assert.equal(a.parent.full, '경기>경부1권>성남시');
  assert.equal(a.sido.full, '경기');
  const b = matchWeekly(ALL, '서울', '강서구');
  assert.equal(b.self.full, '서울>강서지역>서남권>강서구');
  assert.equal(b.parent, null);
  const c = matchWeekly(ALL, '부산', '강서구');
  assert.equal(c.self.full, '부산>서부산권>강서구');
  const d = matchWeekly(ALL, '경기', '화성시 동탄구');
  assert.equal(d.self.full, '경기>서해안권>화성시>동탄구');
  assert.equal(d.parent, null); // 화성시 행이 없음
  const e = matchWeekly(ALL, '경기', '의왕시');
  assert.equal(e.self, null);
  assert.equal(e.sido.full, '경기');
});

const T = (apt, area, amount, y, m, d, pp = null, dong = '신흥동') => ({ apt, dong, area, amount, year: y, month: m, day: d, pricePerPyeong: pp, buildYear: '2020' });

test('newHighs: 같은 단지·면적에서 그 전날까지의 최고가를 넘은 거래', () => {
  const tx = [
    T('A', 84.9, 100000, 2026, 1, 1),
    T('A', 84.9, 110000, 2026, 2, 1), // 10만 넘음 → +10%
    T('A', 84.9, 105000, 2026, 2, 1), // 같은 날 → 그 전 최고 10만과 비교 → +5%
    T('A', 84.9, 108000, 2026, 3, 1), // 최고 11만보다 낮음
    T('A', 59.9, 50000, 2026, 3, 1), // 첫 거래
  ];
  const h = newHighs(tx, { sinceYm: 202601 });
  assert.equal(h.length, 2);
  assert.deepEqual(h.map((x) => Math.round(x.pct * 10) / 10).sort((a, b) => b - a), [10, 5]);
  assert.equal(newHighs(tx, { sinceYm: 202603 }).length, 0);
});

test('windowCompare: 최근 3개월 vs 직전 3개월(신고 끝난 달까지)', () => {
  const prev = [1000, 1100, 1200, 1300, 1400].map((pp, i) => T('A', 84, 1, 2026, 5 + (i % 3), 1, pp));
  const recent = [1300, 1300, 1300, 1400, 1500, 1600].map((pp, i) => T('A', 84, 1, 2026, 8 + (i % 3), 1, pp));
  const extra = [T('A', 84, 1, 2026, 11, 1, 9999), T('A', 84, 1, 2026, 4, 1, 1)];
  const w = windowCompare([...prev, ...recent, ...extra], 202610, 3);
  assert.equal(w.nPrev, 5);
  assert.equal(w.nRecent, 6);
  assert.equal(w.ppPrev, 1200);
  assert.equal(w.ppRecent, 1350);
  assert.equal(Math.round(w.countChg * 10) / 10, 20);
  assert.equal(Math.round(w.ppChg * 10) / 10, 12.5);
  assert.equal(w.recentFrom, 202608);
  assert.equal(w.prevFrom, 202605);
});

test('topComplexes: 기간 안 건수 순, 84형(80~88㎡) 중간값', () => {
  const tx = [
    T('A', 84.5, 80000, 2026, 6, 1, 2000),
    T('A', 84.9, 90000, 2026, 7, 1, 2200),
    T('A', 59.9, 60000, 2026, 8, 3, 2400),
    T('A', 84.9, 70000, 2025, 1, 1, 1500), // 기간 전
    T('B', 84.9, 50000, 2026, 9, 1, 1500),
  ];
  const top = topComplexes(tx, { sinceYm: 202605 });
  assert.equal(top.length, 2);
  assert.equal(top[0].apt, 'A');
  assert.equal(top[0].n, 3);
  assert.equal(top[0].med84, 85000);
  assert.equal(top[0].n84, 2);
  assert.equal(top[0].ppMed, 2200);
  assert.equal(top[0].last.date, 20260803);
  assert.equal(top[1].apt, 'B');
});

test('regulationOf·zonesOf', () => {
  const sj = regulationOf('경기도', '성남시 수정구');
  assert.equal(sj.adjusted, true);
  assert.equal(sj.speculative, true);
  assert.equal(sj.landPermit.until, '2027.6.30');
  const dt = regulationOf('경기도', '화성시 동탄구');
  assert.equal(dt.adjusted, true); // 2026.7.1부터
  assert.deepEqual(['용인시 기흥구', '구리시', '용인시 처인구', '군포시'].map((n) => regulationOf('경기도', n).adjusted), [true, true, false, false]);
  assert.deepEqual(['41597', '41310', '41131', '11710', '41410', '26440'].map(isRegulatedByCode), [true, true, true, true, false, false]);
  assert.equal(dt.landPermit.until, '2027.12.31');
  const bs = regulationOf('부산광역시', '강서구');
  assert.equal(bs.adjusted, false);
  assert.equal(bs.landPermit, null);
  assert.equal(regulationOf('서울특별시', '송파구').adjusted, true);
  const z = zonesOf('41131');
  assert.equal(z.length, 5);
  assert.equal(z.find((x) => x.id === 'sujin1').stageLabel, '이주·철거');
  assert.equal(zonesOf('41133').length, 3);
  assert.equal(zonesOf('11710').length, 0);
  assert.equal(REDEV_STAGES.length, 8);
});

test('briefLines: 숫자를 그대로 문장으로', () => {
  const lines = briefLines({
    label: '성남 수정구',
    weekly: { self: { name: '성남 수정구', wow: 0.02, streak: 20, streakCapped: true, chg4: 0.1, chg13: 1.5, chg52: 6.2 }, sido: { name: '경기', wow: 0.1, streak: 3 } },
    weekDesc: '2026-12-07',
    monthly: { v: 111324, prev: 110364, ym: '202610' },
    trades: { window: { recentFrom: 202608, recentTo: 202610, nRecent: 600, countChg: -25, ppRecent: 6000, ppChg: 1.2 }, highs: { count: 0, top: [] } },
    regulation: regulationOf('경기도', '성남시 수정구'),
    zones: zonesOf('41131'),
  });
  assert.equal(lines[0], '[부동산원 주간] 성남 수정구 아파트값 전주 대비 +0.02%(20주 이상 연속 상승), 4주 +0.10% · 13주 +1.50% · 1년 +6.20% (2026-12-07 기준).');
  assert.equal(lines[1], '같은 주 경기 전체는 +0.10%(3주 연속 상승).');
  // 111324 / 110364 − 1 = 0.8698…% → +0.87%
  assert.equal(lines[2], '[부동산원 월간] 평균 매매가 11.13억(2026.10), 전월 대비 +0.87%.');
  assert.equal(lines[3], '[국토부 실거래] 2026.08~2026.10 매매 600건, 직전 3개월 대비 -25.0%. 평당가 중간값 6,000만(직전 3개월 대비 +1.2%).');
  assert.ok(lines.some((l) => l.startsWith('[규제] 조정대상지역 · 투기과열지구 · 토지거래허가(~2027.6.30)')));
  assert.ok(lines.some((l) => l.startsWith('[재개발] 정리된 구역 5곳')));
  // 주간 상승 + 거래 −25% → "가격은 오르지만 거래가 줄어"
  assert.ok(lines[lines.length - 1].startsWith('해석: 가격은 오르지만 거래가 줄어'));
});
