import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanStars, toggleStar, roundNow, starStatus, sortStars, MAX_STARS } from '../lib/onbid-stars.js';

const X = (o) => ({ id: 'A', use: '10200', kind: '다세대주택', name: '집', code: '41131', sgg: '성남시 수정구', dong: '수진동', jibun: '1-2', eval: 50000, min: 50000, rate: 100, from: '202701181000', to: '202701201700', url: 'https://www.onbid.co.kr/op/a', later: [{ to: '202701271700', min: 45000 }, { to: '202702031700', min: 40000 }], fails: 0, direct: false, share: false, land: 20, bld: 40, prpt: '', org: '', due: '', ...o });
const star = (o) => ({ sido: '경기도', at: '202701021000', x: X(o) });
const ok = (items, o) => ({ ok: true, items, ...o });

test('저장값 검사', () => {
  assert.deepEqual(cleanStars([star()], ['경기도']), [star()]);
  assert.deepEqual(cleanStars(null, ['경기도']), []);
  assert.equal(cleanStars([star(), star(), null, 3, { x: {} }, { ...star({ id: 'B' }), sido: '없는도' }, star({ id: 'C', use: '1' })], ['경기도']).length, 1);
  const c = cleanStars([star({ url: 'javascript:alert(1)', min: '5', later: 'x', code: undefined })], ['경기도'])[0].x;
  assert.deepEqual([c.url, c.min, c.later, c.code], ['', null, [], null]);
  assert.equal(cleanStars(Array.from({ length: 40 }, (_, i) => star({ id: `n${i}` })), ['경기도']).length, MAX_STARS);
});
test('담기·빼기·꽉 참', () => {
  const a = toggleStar([], '경기도', X(), '202701021000');
  assert.deepEqual([a.on, a.stars], [true, [star()]]);
  assert.deepEqual(toggleStar(a.stars, '경기도', X(), '1').stars, []);
  const full = Array.from({ length: MAX_STARS }, (_, i) => star({ id: `n${i}` }));
  assert.deepEqual(toggleStar(full, '경기도', X(), '1'), { stars: full, full: true });
});
test('마감된 회차는 다음 회차로', () => {
  const r = roundNow(X(), '202701210900');
  assert.deepEqual([r.ended, r.x.to, r.x.min, r.x.rate, r.x.later.length], [false, '202701271700', 45000, 90, 1]);
  assert.equal(roundNow(X(), '202703010900').ended, true);
  assert.equal(roundNow(X({ direct: true }), '202703010900').ended, false);
});
test('지금 상태: 내려간 값과 남은 날', () => {
  const s = (data, now, o) => { const r = starStatus(star(), data && ok([X(o)], data), now); return [r.state, r.diff, r.left]; };
  assert.deepEqual(s({}, '202701021000'), ['soon', 0, 18]);
  assert.deepEqual(s({}, '202701201000'), ['open', 0, 0]);
  assert.deepEqual(s({}, '202701210900'), ['next', -5000, 6]);
  assert.deepEqual(s({}, '202701021000', { min: 40000, from: '', to: '' }), ['tbd', -10000, null]);
  assert.deepEqual(s({}, '202701021000', { min: null }), ['soon', null, 18]);
  assert.deepEqual(s({}, '202701021000', { direct: true, min: 30000 }), ['direct', -20000, null]);
  const st = (d) => starStatus(star(), d, '202701021000').state;
  assert.deepEqual([st(undefined), st({ ok: false }), st(ok([])), st(ok([], { cut: true }))], ['wait', 'error', 'gone', 'error']);
});
test('마감 가까운 순, 끝난 것은 뒤로', () => {
  const r = (id, state, to) => ({ state, x: { id, to } });
  assert.equal(sortStars([r('g', 'gone', '1'), r('d', 'direct', ''), r('b', 'soon', '3'), r('a', 'open', '2'), r('w', 'wait', '1')]).map((x) => x.x.id).join(''), 'abdwg');
});
