import test from 'node:test';
import assert from 'node:assert/strict';
import { toOldAddress, roneParts, meanOf, isInSido, eduSido } from '../lib/region-rename.js';
import { pickPlace, placeContextOf } from '../lib/geocode-pick.js';
import { parseKakaoAddress } from '../lib/complex-search.js';
import { dongCodeOf, pnuInRegion } from '../lib/redev-compare.js';
import { fullRegionName } from '../lib/regions.js';
import { matchWeekly } from '../lib/region-brief.js';

test('새 주소 → 옛 이름', () => {
  assert.equal(toOldAddress('전남광주통합특별시 동구 월남동 638'), '광주 동구 월남동 638');
  assert.equal(toOldAddress('전남광주통합특별시 여수시 시전동 243'), '전남 여수시 시전동 243');
  assert.equal(toOldAddress('인천 검단구 당하동'), '인천 서구 당하동');
  assert.equal(toOldAddress('인천 제물포구 송현동 154'), '인천 동구 송현동 154');
  assert.equal(toOldAddress('인천 제물포구 신흥동3가 7-235'), '인천 중구 신흥동3가 7-235');
  assert.equal(toOldAddress('인천 남동구 구월동 1'), '인천 남동구 구월동 1');
  assert.equal(toOldAddress('경기 광주시 역동 1'), '경기 광주시 역동 1');
  assert.equal(toOldAddress(undefined), '');
});
test('카카오 결과 고르기: 개편 지역도 맞고, 남동구가 동구로 잡히지 않는다', () => {
  const doc = (address_name) => [{ x: '126.9', y: '35.1', address_name, road_address_name: '' }];
  const ctx = (c, dong) => ({ place: placeContextOf(c), dong, aptName: 'x' });
  assert.ok(pickPlace(doc('전남광주통합특별시 동구 월남동 638'), ctx('29110', '월남동')));
  assert.equal(pickPlace(doc('전남광주통합특별시 동구 월남동 638'), ctx('29140', '월남동')), null);
  assert.ok(pickPlace(doc('인천 서해구 신현동 304-1'), ctx('28260', '신현동')));
  assert.equal(pickPlace(doc('인천 남동구 구월동 1'), ctx('28140', '구월동')), null);
  assert.ok(pickPlace(doc('경기 성남시 수정구 신흥동 1'), ctx('41131', '신흥동')));
  assert.ok(pickPlace(doc('세종특별자치시 반곡동 1'), ctx('36110', '반곡동')));
});
test('주소 → 우리 지역 코드', () => {
  assert.deepEqual([parseKakaoAddress('전남광주통합특별시 무안군 일로읍 오룡리 6').regionCode, parseKakaoAddress('인천 영종구 운서동 1').regionCode, parseKakaoAddress('인천 검단구 당하동 1').regionCode], ['46840', '28110', '28260']);
});
test('법정동 코드: 새 코드도 그 구의 것으로', () => {
  const d = [{ address_name: '인천 검단구 당하동', address: { b_code: '2829010400' } }];
  assert.equal(dongCodeOf(d, '28260', '당하동'), '2829010400');
  assert.equal(dongCodeOf(d, '28110', '당하동'), null);
  assert.equal(dongCodeOf([{ address_name: '경기 성남시 수정구 신흥동', address: { b_code: '4113110100' } }], '41131', '신흥동'), '4113110100');
});
test('부동산원 주간: 광주·전남 이름, 인천은 나뉜 구의 평균', () => {
  const all = [{ full: '전남광주>광주', wow: 0 }, { full: '전남광주>광주>동구', wow: 0.1 }, { full: '전남광주>전남>여수시', wow: 0.2 }, { full: '인천', wow: 0 },
    { full: '인천>서해구', wow: 0.1, chg4: 0.2, chg13: 1, chg52: 2, streak: 5 }, { full: '인천>검단구', wow: 0.3, chg4: 0.4, chg13: 2, chg52: null, streak: 3 }, { full: '인천>제물포구', wow: -0.1, streak: -2 }];
  assert.equal(matchWeekly(all, '광주', '동구').self.wow, 0.1);
  assert.equal(matchWeekly(all, '광주', '동구').sido.wow, 0);
  assert.equal(matchWeekly(all, '전남', '여수시').self.wow, 0.2);
  const s = matchWeekly(all, '인천', '서구').self;
  assert.deepEqual([s.wow, s.chg13, s.chg52, s.streak, s.parts.length], [0.2, 1.5, null, 3, 2]);
  assert.equal(matchWeekly(all, '인천', '동구').self.wow, -0.1);
  assert.equal(matchWeekly(all, '인천', '중구').self, null); // 영종구가 없으면 반쪽만 쓰지 않는다
});
test('평균과 교육청', () => {
  assert.equal(meanOf([1, 3]), 2); assert.equal(meanOf([1, null]), null);
  assert.deepEqual([roneParts('서울', '중구'), eduSido('전라남도'), eduSido('경기도')], [null, '전남광주통합특별시', '경기도']);
  assert.deepEqual([isInSido('전남광주통합특별시 북구 용봉동 1', '광주광역시'), isInSido('전남광주통합특별시 나주시 교동 118', '광주광역시'), isInSido('전남광주통합특별시 나주시 교동 118', '전라남도')], [true, false, true]);
});
test('고유번호는 그 구의 것만, 주소는 시·도까지', () => {
  assert.equal(pnuInRegion('1221012300106380000', '29110'), true);
  assert.equal(pnuInRegion('2914012300106380000', '29110'), false);
  assert.equal(pnuInRegion('4113110100126210000', '41131'), true);
  assert.equal(pnuInRegion(null, '41131'), false);
  assert.deepEqual(['28140', '41131', '36110'].map(fullRegionName), ['인천광역시 동구', '경기도 성남시 수정구', '세종특별자치시']);
});
