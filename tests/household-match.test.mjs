import test from 'node:test';
import assert from 'node:assert/strict';
import { addressPrefixes, dongOfAddress, indexHouseholds, findHouseholds } from '../lib/household-match.js';

test('찾을 주소: 시 안의 구는 넓게, 이름이 바뀐 도는 옛 이름도', () => {
  assert.deepEqual(addressPrefixes('경기도', '수원시 장안구'), ['경기도 수원']);
  assert.deepEqual(addressPrefixes('서울특별시', '송파구'), ['서울특별시 송파구']);
  assert.deepEqual(addressPrefixes('전북특별자치도', '전주시 완산구'), ['전북특별자치도 전주', '전라북도 전주']);
});
test('주소에서 동 읽기: 세 가지 적는 방식, 다른 구는 제외', () => {
  const d = (a) => dongOfAddress(a, '경기도', '성남시 수정구');
  assert.equal(d('경기도 성남수정구 신흥동 10'), '신흥동');
  assert.equal(d('경기도 성남시 수정구 태평동 1'), '태평동');
  assert.equal(d('경기도 성남시수정구 산성동 1'), '산성동');
  assert.equal(d('경기도 성남시 단대동 1'), '단대동');
  assert.equal(d('경기도 성남분당구 정자동 1'), null);
  assert.equal(d('경기도 성남시 분당구 정자동 1'), null);
  assert.equal(dongOfAddress('서울특별시 송파구 가락동 913', '서울특별시', '송파구'), '가락동');
  assert.equal(dongOfAddress('서울특별시 강남구 역삼동 1', '서울특별시', '송파구'), null);
});
test('세대수 찾기: 대표 이름 > 다른 이름 > 포함, 여럿이면 모름, 읍·면', () => {
  const x = indexHouseholds([['가락1동', 9510, 2018, '헬리오시티|송파헬리오'], ['가락동', 100, 1990, '현대아파트'], ['가락동', 200, 1991, '현대'], ['봉담읍', 700, 2010, '한신더휴']]);
  assert.equal(findHouseholds(x, '가락동', '헬리오시티아파트'), 9510);
  assert.equal(findHouseholds(x, '가락동', '송파헬리오'), 9510);
  assert.equal(findHouseholds(x, '가락동', '현대'), null);
  assert.equal(findHouseholds(x, '봉담읍 와우리', '한신더휴'), 700);
  assert.equal(findHouseholds(x, '없는동', '헬리오시티'), null);
});
