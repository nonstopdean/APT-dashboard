import test from 'node:test';
import assert from 'node:assert/strict';
import { molitParts, eachMolitCode, isRecodedBaseline } from '../lib/molit-code.js';

test('바뀐 코드만 새 코드로 묻는다', () => {
  assert.deepEqual(molitParts('41131'), [{ code: '41131' }]);
  assert.equal(molitParts('29140')[0].code, '12240'); assert.equal(molitParts('46910')[0].code, '12870');
  assert.deepEqual(molitParts('28260').map((p) => p.code), ['28275', '28290']);
});
test('인천 중구·동구는 동 이름으로 나눈다(겹치거나 빠지지 않게)', async () => {
  const data = { 28125: [{ dong: '송림동' }, { dong: '항동7가' }, { dong: '송현동' }], 28155: [{ dong: '운서동' }] };
  const get = async (c) => data[c];
  assert.deepEqual((await eachMolitCode('28110', get)).map((t) => t.dong), ['항동7가', '운서동']);
  assert.deepEqual((await eachMolitCode('28140', get)).map((t) => t.dong), ['송림동', '송현동']);
});
test('비어 있던 저장본은 기준을 다시 잡는다', () => {
  assert.equal(isRecodedBaseline('28260', {}, 400), true); assert.equal(isRecodedBaseline('28260', { a: 1 }, 400), false); assert.equal(isRecodedBaseline('41131', {}, 5), false);
});
