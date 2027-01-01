import test from 'node:test';
import assert from 'node:assert/strict';
import { compTypes, whyNoComps, compRow, buildComps, judge } from '../lib/onbid-comps.js';

const raw = (o) => ({ dealAmount: '20,000', excluUseAr: '50.4', dealYear: '2026', dealMonth: '8', dealDay: '1', umdNm: '의정부동', jibun: '520-10', floor: '2', buildYear: '1990', ...o });
test('종류와 비교하지 않는 까닭', () => {
  assert.deepEqual([compTypes('다세대주택'), compTypes('주상복합'), compTypes('도시형생활주택'), compTypes('오피스텔'), compTypes('근린생활시설'), compTypes('단독주택')], [['rowhouse'], ['apt'], ['rowhouse', 'apt'], ['offi'], [], []]);
  const x = { kind: '다세대주택', name: '의정부동 520-10 외 1필지 202호', code: '41150', dong: '의정부동', bld: 50.4 };
  assert.equal(whyNoComps(x), '');
  assert.equal(whyNoComps({ ...x, name: '면목동 104-4 외 1,401호' }), '');
  assert.match(whyNoComps({ ...x, name: '301호 외 22건' }), /묶어/); assert.match(whyNoComps({ ...x, share: true }), /지분/);
  assert.match(whyNoComps({ ...x, kind: '단독주택' }), /단독/); assert.match(whyNoComps({ ...x, kind: '근린생활시설' }), /오피스텔만/); assert.match(whyNoComps({ ...x, bld: null }), /면적/);
});
test('해제·직거래·지분은 버린다', () => {
  assert.equal(compRow(raw({})).date, '20260801');
  assert.equal(compRow(raw({ cdealType: 'O' })), null); assert.equal(compRow(raw({ dealingGbn: '직거래' })), null);
  assert.equal(compRow(raw({ shareDealingType: '지분' })), null); assert.equal(compRow(raw({ dealAmount: '' })), null);
});
test('같은 건물·같은 동 비교', () => {
  const rows = [raw({}), raw({ dealMonth: '3', dealAmount: '19,000' }), raw({ excluUseAr: '60', dealAmount: '25,000' }),
    raw({ jibun: '1', dealAmount: '16,000' }), raw({ jibun: '2', dealAmount: '30,000', excluUseAr: '57.9' }), raw({ jibun: '3', dealYear: '2025', dealAmount: '99,000' }), raw({ umdNm: '가능동', dealAmount: '1' }), raw({ dealingGbn: '직거래', dealMonth: '9' })].map(compRow);
  const c = buildComps(rows, { dong: '의정부동', jibun: '520-10', area: 50.4, since: '20260101' });
  assert.deepEqual(c.same, { date: '20260801', amount: 20000, area: 50.4, floor: '2', n: 2 });
  assert.equal(c.lotN, 3);
  // 같은 동 ±15%(42.84~57.96㎡): 20000·19000·16000·30000 → 중간값 19500
  assert.deepEqual(c.near, { n: 4, med: 19500, lo: 16000, hi: 30000 });
  const x = { min: 24000, later: [{ to: '202701271700', min: 21600 }, { to: '202702031700', min: 19200 }] };
  assert.deepEqual(judge(x, c), { kind: 'same', v: 20000, diff: 20, below: x.later[1] });
  assert.deepEqual(judge({ min: 15600, later: x.later }, { same: null, near: c.near }), { kind: 'near', v: 19500, diff: -20, below: null });
  assert.equal(judge(x, { same: null, near: { n: 2, med: 1 } }), null); assert.equal(judge({ min: null }, c), null);
  assert.equal(buildComps(rows, { dong: '의정부동', jibun: '', area: 50.4, since: '20260101' }).same, null);
});
