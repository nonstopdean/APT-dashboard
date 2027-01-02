// v308 장기 투자 지표 단위 테스트. 기대값은 코드를 돌리기 전에 손으로 계산해 적었다(주석에 계산식).
// 실행: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bucketStartYm, bucketRange, cagrOf, drawdownOf, downturnOf, volatilityOf, monthlyCounts, volumeTrend,
  scorePoints, investScore, investMetrics, ymShiftLC, SCORE_RULES, excessOver, yearlyReturns, yearlySummary, sameComplexYearly, entryYearReturns,
} from '../lib/long-compare.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
// 구간 범위를 만들고 값이 있는 구간만 채운다.
const mk = (start, end, unit, vals) => bucketRange(start, end, unit).map((b) => ({ bucket: b, value: vals[b] ?? null, n: vals[b] != null ? 5 : 0 }));

test('bucketStartYm', () => {
  assert.equal(bucketStartYm('2021Q3'), '202107');
  assert.equal(bucketStartYm('2024Q1'), '202401');
  assert.equal(bucketStartYm('2024Q4'), '202410');
  assert.equal(bucketStartYm('202409'), '202409');
});

test('cagrOf: 10년 두 배 → 2^(1/10)−1 = 7.1773%', () => {
  const s = mk('201601', '202603', 'quarter', { '2016Q1': 100, '2026Q1': 200 });
  const g = cagrOf(s);
  near(g.years, 10);
  near(g.cagr, (Math.pow(2, 0.1) - 1) * 100);
  near(g.cagr, 7.17734625, 1e-6);
  near(g.changePct, 100);
});

test('cagrOf: 1년 미만이면 CAGR 없음, 등락률만', () => {
  const g = cagrOf(mk('202501', '202506', 'month', { 202501: 100, 202506: 110 }));
  assert.equal(g.cagr, null);
  near(g.changePct, 10);
});

test('drawdownOf: 100,120,90,110,130,117 → MDD −25%(120→90), 고점 대비 지금 −10%', () => {
  const s = mk('202501', '202506', 'month', { 202501: 100, 202502: 120, 202503: 90, 202504: 110, 202505: 130, 202506: 117 });
  const d = drawdownOf(s);
  near(d.mdd, -25);
  assert.equal(d.peakBucket, '202502');
  assert.equal(d.troughBucket, '202503');
  assert.equal(d.topBucket, '202505');
  near(d.fromPeakNow, -10);
});

test('downturnOf: 고점 150(21.Q4) → 저점 105(23.Q2) = −30%, 지금 135 → 회복 66.67%', () => {
  const s = mk('202001', '202612', 'quarter', {
    '2020Q1': 100, '2021Q1': 120, '2021Q4': 150, '2022Q2': 145, '2022Q4': 110, '2023Q2': 105, '2023Q4': 115,
    '2024Q1': 100, // 저점 구간(~2023.12) 밖이라 저점으로 안 잡힘
    '2026Q4': 135,
  });
  const d = downturnOf(s);
  assert.equal(d.covered, true);
  assert.equal(d.peakBucket, '2021Q4');
  assert.equal(d.troughBucket, '2023Q2');
  near(d.drop, -30);
  near(d.recovery, (30 / 45) * 100);
});

test('downturnOf: 하락이 없으면 낙폭 0·회복 null, 2021년 이전 자료가 없으면 covered=false', () => {
  const up = downturnOf(mk('202001', '202612', 'quarter', { '2021Q2': 100, '2022Q4': 110, '2023Q3': 120, '2026Q4': 130 }));
  assert.equal(up.covered, true);
  assert.equal(up.drop, 0);
  assert.equal(up.recovery, null);
  const late = downturnOf(mk('202201', '202612', 'quarter', { '2022Q1': 100, '2023Q1': 90 }));
  assert.deepEqual(late, { covered: false, reason: 'range' });
  const noData = downturnOf(mk('202001', '202612', 'quarter', { '2024Q1': 100 }));
  assert.deepEqual(noData, { covered: false, reason: 'data' });
});

test('volatilityOf: 등락률 +10,−10,+10,−10% → 표준편차 0.11547 × √12 = 40%', () => {
  const s = mk('202501', '202505', 'month', { 202501: 100, 202502: 110, 202503: 99, 202504: 108.9, 202505: 98.01 });
  near(volatilityOf(s, 'month'), 40, 1e-6);
  near(volatilityOf(s, 'quarter'), 40 / Math.sqrt(3), 1e-6);
  assert.equal(volatilityOf(s.slice(0, 4), 'month'), null); // 등락률 3개
});

test('volumeTrend: 앞 12개월 120건 → 최근 12개월 180건 = +50%, 신고 덜 끝난 달 제외', () => {
  const counts = new Map();
  for (let ym = '202411'; ym <= '202510'; ym = ymShiftLC(ym, 1)) counts.set(ym, 10);
  for (let ym = '202511'; ym <= '202610'; ym = ymShiftLC(ym, 1)) counts.set(ym, 15);
  counts.set('202611', 50);
  const v = volumeTrend(counts, '202610');
  assert.equal(v.recent, 180);
  assert.equal(v.prev, 120);
  near(v.changePct, 50);
  assert.deepEqual(v.yearly, [{ year: '2024', n: 20 }, { year: '2025', n: 130 }, { year: '2026', n: 150 }]);
  const few = new Map([['202501', 3], ['202601', 9]]);
  assert.equal(volumeTrend(few, '202610').changePct, null); // 앞 12개월 3건 < 5
});

test('monthlyCounts: 평형대·기간으로 거른다', () => {
  const rows = [
    { year: 2025, month: 1, area: 84 }, { year: 2025, month: 1, area: 59 }, { year: 2025, month: 2, area: 84.9 },
    { year: 2024, month: 12, area: 84 }, { year: 2025, month: 3, area: NaN },
  ];
  const c = monthlyCounts(rows, { startYm: '202501', endYm: '202512', areaKey: 'mid' });
  assert.deepEqual([...c.entries()], [['202501', 1], ['202502', 1]]);
});

test('scorePoints: 직선·자르기·뒤집힌 구간', () => {
  near(scorePoints(2.5, -5, 10), 50);
  near(scorePoints(15, -5, 10), 100);
  near(scorePoints(-35, -35, 0), 0);
  near(scorePoints(17.5, 30, 5), 50);
  assert.equal(scorePoints(null, 0, 1), null);
});

test('investScore(v309 가중치 50/15/10/5/10/10): 6개 항목 → 52.5점, 2개 빠지면 46.875점, 2개뿐이면 null', () => {
  const full = investScore({ growth: 2.5, defense: -17.5, recovery: 100, stability: 30, liquidity: 0, jeonse: 50 });
  // 성장 50×50 + 방어 15×50 + 회복 10×100 + 안정 5×0 + 거래 10×50 + 전세 10×50 = 5250 → ÷100
  near(full.score, 52.5);
  assert.equal(full.missing.length, 0);
  const part = investScore({ growth: 2.5, defense: -17.5, stability: 30, liquidity: 0 });
  near(part.score, 3750 / 80); // (2500+750+0+500) ÷ (50+15+5+10)
  assert.equal(part.missing.length, 2);
  near(part.parts.reduce((s, p) => s + p.share, 0), 100);
  assert.equal(investScore({ growth: 1, jeonse: 50 }).score, null);
});

test('investMetrics: 하락기 자료 없으면 방어 칸을 MDD로 대신하고 회복은 뺀다', () => {
  const s = mk('202501', '202506', 'month', { 202501: 100, 202502: 120, 202503: 90, 202504: 110, 202505: 130, 202506: 117 });
  const m = investMetrics(s, { unit: 'month', jeonseRatio: 50 });
  assert.equal(m.defenseFrom, 'mdd');
  const def = m.score.parts.find((p) => p.key === 'defense');
  near(def.value, -25);
  assert.ok(m.score.missing.includes('회복(하락기 회복률)'));
  assert.ok(m.score.missing.includes('성장(연평균 상승률)')); // 1년 미만
});

test('investMetrics(v309): 하락기에 안 떨어졌으면 회복은 빼고 방어만 만점', () => {
  const s = mk('202001', '202612', 'quarter', { '2020Q1': 90, '2021Q2': 100, '2022Q4': 110, '2023Q3': 120, '2026Q4': 130 });
  const m = investMetrics(s, { unit: 'quarter' });
  assert.equal(m.defenseFrom, 'downturn');
  near(m.score.parts.find((p) => p.key === 'defense').points, 100);
  assert.equal(m.score.parts.find((p) => p.key === 'recovery'), undefined);
  assert.ok(m.score.missing.includes('회복(하락기 회복률)'));
});

test('가중치 합계는 100', () => {
  assert.equal(SCORE_RULES.reduce((a, r) => a + r.weight, 0), 100);
});

test('excessOver(v310): 겹친 구간 2016Q1→2026Q1만 비교 → 7.1773% − 4.1380% = +3.0393%p', () => {
  const a = mk('201501', '202603', 'quarter', { '2016Q1': 100, '2020Q1': 130, '2026Q1': 200 });
  const g = mk('201501', '202603', 'quarter', { '2015Q1': 80, '2016Q1': 100, '2026Q1': 150 });
  const e = excessOver(a, g);
  assert.equal(e.fromBucket, '2016Q1');
  assert.equal(e.toBucket, '2026Q1');
  near(e.years, 10);
  near(e.mine, 7.17734625, 1e-6);
  near(e.base, 4.13797439, 1e-6);
  near(e.excess, 3.03937186, 1e-6);
});

test('excessOver: 겹친 기간이 1년 미만이거나 겹친 점이 1개면 null', () => {
  const a = mk('202501', '202512', 'month', { 202501: 100, 202506: 110 });
  const g = mk('202501', '202512', 'month', { 202501: 90, 202506: 95 });
  assert.equal(excessOver(a, g), null);
  const b = mk('202001', '202512', 'month', { 202001: 100, 202512: 120 });
  const c = mk('202001', '202512', 'month', { 202001: 100, 202412: 110 });
  assert.equal(excessOver(b, c), null);
});

test('volumeTrend(v321): 비교 24개월 안에 못 받은 달이 있으면 변화율 null·gaps 수, 없으면 그대로', () => {
  const counts = new Map();
  for (let ym = '202412'; ym <= '202611'; ym = ymShiftLC(ym, 1)) counts.set(ym, 10);
  const ok = volumeTrend(counts, '202611');
  assert.equal(ok.recent, 120);
  assert.equal(ok.prev, 120);
  near(ok.changePct, 0);
  assert.equal(ok.gaps, 0);
  counts.delete('202503'); // 실패한 달은 자료가 비어 있다
  const bad = volumeTrend(counts, '202611', { missing: new Set(['202503', '201901']) }); // 201901은 창 밖이라 안 셈
  assert.equal(bad.changePct, null);
  assert.equal(bad.gaps, 1);
  assert.equal(bad.prev, 110);
});

test('yearlyReturns·yearlySummary(v322): 그해 거래 가중 평균의 전년 대비, 빈 해 건너 비교 안 함, 진행 중인 해 요약 제외', () => {
  // 2020: Q1 100(n1), Q3 200(n3) → (100 + 600)/4 = 175
  // 2021: Q2 210(n2) → 210 → +20%
  // 2022: 값 없음(null) → 해 자체가 없음
  // 2023: Q1 168(n1) → 168, 전년(2022) 없어 chg null
  // 2024: Q1 151.2(n2) → −10%, partial
  const s = [
    { bucket: '2020Q1', value: 100, n: 1 }, { bucket: '2020Q3', value: 200, n: 3 },
    { bucket: '2021Q2', value: 210, n: 2 }, { bucket: '2022Q1', value: null, n: 0 },
    { bucket: '2023Q1', value: 168, n: 1 }, { bucket: '2024Q1', value: 151.2, n: 2 },
  ];
  const r = yearlyReturns(s, { partialYear: '2024' });
  assert.deepEqual(r.map((x) => x.year), ['2020', '2021', '2023', '2024']);
  near(r[0].avg, 175);
  assert.equal(r[0].chg, null);
  near(r[1].chg, 20);
  assert.equal(r[2].chg, null);
  near(r[3].chg, -10);
  assert.equal(r[3].partial, true);
  const sm = yearlySummary(r);
  assert.equal(sm.total, 1); // 2024는 진행 중이라 빼고 2021만
  assert.equal(sm.up, 1);
  assert.equal(sm.best.year, '2021');
  // minN: 그해 거래 2건 미만이면 평균 없음 → 다음 해 비교도 안 함
  const r2 = yearlyReturns(s, { minN: 2 });
  assert.equal(r2[2].avg, null);
  assert.equal(r2[3].chg, null);
  assert.equal(yearlySummary([]), null);
});

test('sameComplexYearly(v323): 두 해 모두 minN건 이상인 단지의 전년 대비 중간값, 구성 효과 없음', () => {
  // 비싼 단지 A(2020 1000×3 → 2021 1100×3, +10%)와 싼 단지 B(2020 500×3 → 2021 550×30, +10%)
  // 구 평균은 B 거래가 몰려 2020 750 → 2021 (3300+16500)/33 = 600 (−20%)처럼 보이지만, 같은 단지 기준은 +10%.
  const rows = [];
  const add = (apt, year, v, n, area = 84) => { for (let i = 0; i < n; i += 1) rows.push({ apt, dong: '가동', year, month: 6, area, v }); };
  add('A', 2020, 1000, 3); add('A', 2021, 1100, 3);
  add('B', 2020, 500, 3); add('B', 2021, 550, 30);
  add('C', 2020, 800, 3); add('C', 2021, 760, 3); // −5%
  add('D', 2020, 900, 2); add('D', 2021, 2000, 5); // 2020이 2건 → 제외
  add('E', 2020, 700, 3, 120); add('E', 2021, 9999, 3, 120); // 85㎡ 초과 → 60~85 평형에서 제외
  const r = sameComplexYearly(rows, { areaKey: 'mid', valueOf: (x) => x.v, minComplexes: 3, partialYear: '2021' });
  assert.equal(r.length, 1);
  assert.equal(r[0].year, '2021');
  assert.equal(r[0].nComplex, 3);
  near(r[0].chg, 10); // [+10, +10, −5]의 중간값
  assert.equal(r[0].up, 2);
  assert.equal(r[0].partial, true);
  // 단지 수가 minComplexes(기본 5) 미만이면 null
  assert.equal(sameComplexYearly(rows, { areaKey: 'mid', valueOf: (x) => x.v })[0].chg, null);
  // 짝수 개면 가운데 둘의 평균: 정렬 [−5, +10, +10, +20(F)] → (10+10)/2 = 10
  add('F', 2020, 1000, 3); add('F', 2021, 1200, 3);
  near(sameComplexYearly(rows, { areaKey: 'mid', valueOf: (x) => x.v, minComplexes: 4 })[0].chg, 10);
});

test('entryYearReturns(v324): 그해 평균에 샀다면 마지막 해 평균까지 누적·연평균, 평균 없는 해 건너뜀', () => {
  // 마지막 해 2023 평균 133.1. 2020(100) → 2023: 3년, 누적 +33.1%, 연 +10%. 2021은 평균 없음(건너뜀). 2022(121) → 2023: 1년, +10%
  const yr = [
    { year: '2020', avg: 100 }, { year: '2021', avg: null }, { year: '2022', avg: 121 }, { year: '2023', avg: 133.1, partial: true },
  ];
  const e = entryYearReturns(yr);
  assert.equal(e.toYear, '2023');
  assert.equal(e.toPartial, true);
  assert.deepEqual(e.rows.map((r) => r.year), ['2020', '2022']);
  near(e.rows[0].total, 33.1);
  near(e.rows[0].cagr, 10);
  assert.equal(e.rows[0].years, 3);
  near(e.rows[1].cagr, 10);
  assert.deepEqual(entryYearReturns([{ year: '2020', avg: 100 }]).rows, []);
});

test('v388: 고른 기간이 24개월을 못 덮으면 거래량 변화율은 내지 않는다', () => {
  const counts = new Map(bucketRange('202401', '202512', 'month').map((b, i) => [bucketStartYm(b), i < 12 ? 10 : 15])); // 앞 12개월 120건 → 뒤 12개월 180건
  assert.equal(volumeTrend(counts, '202512', { startYm: '202401' }).changePct, 50);
  const v = volumeTrend(counts, '202512', { startYm: '202402' }); // 한 달 모자람
  assert.equal(v.changePct, null); assert.equal(v.short, true);
});
test('v388: 2023년 말 전에 끝나는 기간은 하락기 낙폭을 내지 않는다', () => {
  const mk = (end) => bucketRange('202101', end, 'month').map((bucket, i) => ({ bucket, value: 1000 - i, n: 5 }));
  assert.equal(downturnOf(mk('202212')).covered, false);
  assert.equal(downturnOf(mk('202312')).covered, true);
});
