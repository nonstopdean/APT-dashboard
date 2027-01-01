import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUnsold, collect, placeOf, unsoldOf, changeOf, nationOf, unsoldLine } from '../lib/unsold.js';
import { REGION_GROUPS } from '../lib/regions.js';
import { sidoShort } from '../lib/region-search.js';

const r = (C1_NM, C2_NM, PRD_DE, DT) => ({ C1_NM, C2_NM, PRD_DE, DT: String(DT) });
// 2026-01-01에 받은 실제 값 일부(2026.06 → 2026.07에 구 이름이 바뀜)
const ALL = [
  r('인천', '계', '202606', 4204), r('인천', '중구', '202606', 1629), r('인천', '동구', '202606', 35), r('인천', '서구', '202606', 750),
  r('인천', '계', '202607', 4071), r('인천', '영종구', '202607', 1614), r('인천', '제물포구', '202607', 33), r('인천', '서해구', '202607', 0), r('인천', '검단구', '202607', 741),
  r('광주', '계', '202606', 1245), r('광주', '서구', '202606', 247), r('전남', '계', '202606', 2649), r('전남', '목포시', '202606', 241),
  r('전남광주', '계', '202607', 3716), r('전남광주', '서구', '202607', 216), r('전남광주', '목포시', '202607', 241),
  r('경기', '계', '202606', 13553), r('경기', '계', '202607', 14394), r('경기', '성남시', '202606', 55), r('경기', '성남시', '202607', 32),
  r('세종', '계', '202606', 43), r('세종', '계', '202607', 43), r('세종', '세종시', '202606', 43), r('세종', '세종시', '202607', 43),
];
const DONE = [r('경기', '계', '202607', 2000), r('경기', '성남시', '202607', 5), r('경기', '성남시', '202606', 7)];

test('바뀐 구 이름은 앞뒤가 이어지게 묶고, 전남광주는 둘로 나눈다', () => {
  assert.deepEqual(placeOf('전남광주', '계'), null);
  assert.deepEqual(placeOf('전남광주', '서구'), ['광주', '서구']);
  const m = collect(ALL);
  assert.deepEqual(m['인천|중구·동구'], { 202606: 1664, 202607: 1647 });
  assert.deepEqual(m['인천|서구'], { 202606: 750, 202607: 741 });
  assert.deepEqual(m['광주|'], { 202606: 1245, 202607: 216 });
  assert.deepEqual(m['전남|'], { 202606: 2649, 202607: 241 });
  assert.deepEqual(collect([...ALL, ...ALL])['경기|성남시'], { 202606: 55, 202607: 32 }, '같은 줄이 두 번 와도 한 번만');
  assert.deepEqual(collect([r('경기', '성남시', '202607', '')]), {}, '빈 값은 0이 아니다');
});
test('두 표를 합치고 지역을 찾는다', () => {
  const d = buildUnsold(ALL, DONE);
  assert.equal(d.ym, '202607');
  const s = unsoldOf(d, '경기', '성남시 수정구');
  assert.deepEqual([s.all, s.done, s.whole], [[55, 32], [7, 5], '성남시']);
  assert.equal(unsoldOf(d, '인천', '동구').label, '중구·동구 (제물포구·영종구)');
  assert.equal(unsoldOf(d, '세종', '세종특별자치시').all.at(-1), 43);
  assert.equal(unsoldOf(d, '경기', '').all.at(-1), 14394);
  assert.equal(unsoldOf(d, '부산', '중구'), null);
  assert.equal(changeOf(s.all, 1), -23); assert.equal(changeOf(s.all, 12), null);
  assert.equal(nationOf(d).all.at(-1), 4071 + 216 + 241 + 14394 + 43);
  assert.equal(unsoldLine(s, '202607', '경기 성남시 수정구'), '[미분양] 성남시 전체 32호(2026.07) · 다 짓고도 안 팔린 집 5호.');
  assert.equal(buildUnsold(ALL, []), null, '한쪽 표가 비면 만들지 않는다');
});
test('1년 전 비교 문장', () => {
  const u = { all: [10, ...Array(11).fill(0), 1019], done: Array(13).fill(0) };
  assert.equal(unsoldLine(u, '202610', '부산 강서구'), '[미분양] 부산 강서구 1,019호(2026.10), 1년 전보다 +1,009호 · 다 짓고도 안 팔린 집 0호.');
});
test('사이트의 모든 지역 이름이 통계 이름과 맞는 모양이다', () => {
  REGION_GROUPS.forEach((g) => g.items.forEach((it) => {
    const city = it.name.split(' ')[0];
    const name = sidoShort(g.sido) === '세종' ? '세종시' : city;
    const d = buildUnsold([r(sidoShort(g.sido), name, '202607', 1)], [r('경기', '계', '202607', 0)]);
    assert.ok(unsoldOf(d, sidoShort(g.sido), it.name), `${g.sido} ${it.name}`);
  }));
});
