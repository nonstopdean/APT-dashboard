import test from 'node:test';
import assert from 'node:assert/strict';
import { lotOf, parseTitle, normalizeTitle, ageYears, isNotHome, hasShop, unitsOf } from '../lib/building.js';

const wrap = (items, resultCode = '00') => JSON.stringify({ response: { header: { resultCode }, body: { items, totalCount: 1 } } });

test('지번 → 대장 번호: 가려진 지번은 null', () => {
  assert.deepEqual(lotOf('3740-9'), { plat: '0', bun: '3740', ji: '0009' });
  assert.deepEqual(lotOf('산 12'), { plat: '1', bun: '0012', ji: '0000' });
  assert.equal(lotOf('2**'), null);
});

test('응답 읽기: 한 건은 객체, 없으면 빈 문자열, 오류는 코드만', () => {
  assert.equal(parseTitle(wrap({ item: { bldNm: 'A' } })).rows.length, 1);
  assert.equal(parseTitle(wrap({ item: [{}, {}] })).rows.length, 2);
  assert.equal(parseTitle(wrap('')).rows.length, 0);
  assert.equal(parseTitle(wrap('', '30')).error, 'CODE_30');
  assert.equal(parseTitle('<r><returnReasonCode>30</returnReasonCode><m>비밀</m></r>').error, 'CODE_30');
  assert.equal(parseTitle('비밀 문장').error, 'NOT_JSON');
});

test('한 줄 정리와 나이', () => {
  const r = normalizeTitle({ bldNm: ' ', mainAtchGbCd: '0', mainPurpsCdNm: '공동주택', strctCdNm: '벽돌구조', useAprDay: '19911230', grndFlrCnt: 3, ugrndFlrCnt: '1', hhldCnt: 8, hoCnt: 0 });
  assert.equal(r.name, null);
  assert.equal(r.main, true);
  assert.equal(r.approved, '19911230');
  assert.equal(r.floors, 3);
  assert.equal(r.under, 1);
  assert.equal(r.homes, 8);
  assert.equal(r.units, null);
  assert.equal(normalizeTitle({ useAprDay: '1991' }).approved, null);
  assert.equal(ageYears('19911230', '20261228'), 34);
  assert.equal(ageYears('19911228', '20261228'), 35);
  assert.equal(ageYears(null, '20261228'), null);
});

test('주택이 아닌 용도', () => {
  assert.equal(isNotHome('공동주택'), false);
  assert.equal(isNotHome('제2종근린생활시설'), true);
  assert.equal(isNotHome(''), null);
  assert.equal(hasShop('공동주택 · 제2종근린생활시설(사무소),공동주택(다세대주택)'), true);
  assert.equal(hasShop('공동주택 · 다세대 주택'), false);
});

test('호수별 용도: 전유만, 같은 호수는 합치고, 근생이 섞이면 주택 아님', () => {
  const r = (hoNm, gb, use, area, etc = '') => ({ hoNm, exposPubuseGbCd: gb, mainPurpsCdNm: use, etcPurps: etc, area, flrNoNm: '2층', dongNm: ' ' });
  assert.deepEqual(unitsOf([
    r('201호', '1', '다세대주택', 40.1), r('201호', '2', '계단실', 5), r('102호', '1', '제2종근린생활시설', '30', '사무소'),
    r('201호', '1', '다세대주택', 2.25), r('B01호', '1', '', 20), r('', '1', '다세대주택', 9), r('301호', 1, '다세대주택', 40, '일부 근린생활시설'),
  ]).map((u) => [u.ho, u.area, u.kind]), [['B01호', 20, ''], ['102호', 30, 'nothome'], ['201호', 42.35, 'home'], ['301호', 40, 'nothome']]);
  assert.deepEqual(unitsOf(undefined), []);
});
