import test from 'node:test';
import assert from 'node:assert/strict';
import { buyChecks, askText, CHECK_IDS } from '../lib/buy-check.js';
import { newHome, pickUnit, cleanHomes, editHome, packHomes, unpackHomes } from '../lib/my-homes.js';

const base = newHome('villa', '41131', 1);
const st = (h, reg = true) => Object.fromEntries(buyChecks({ ...base, ...h }, reg).map((x) => [x.id, x.state]));
const ck = (o) => ({ zone: '', permit: false, bld: '', approved: '', n: 0, warn: '', ...o });

test('아무것도 모르면 판정하지 않는다', () => {
  assert.deepEqual(buyChecks(base, true).map((x) => x.id), CHECK_IDS);
  assert.ok(Object.values(st({})).every((v) => v === ''));
});
test('관리처분인가 뒤: 규제지역이면 위험, 아니면 괜찮음, 지역을 모르면 판정 안 함', () => {
  assert.equal(st({ stage: 'after' }).stage, 'bad');
  assert.equal(st({ gone: true }).stage, 'bad'); // 철거됐으면 인가 뒤
  assert.equal(st({ stage: 'before' }).stage, 'ok');
  assert.equal(st({ stage: 'after' }, false).stage, 'ok');
  assert.equal(st({ stage: 'after' }, null).stage, '');
});
test('지번 확인 결과로 구역·용도 판정', () => {
  assert.equal(st({ check: ck({ zone: 'in' }) }).zone, 'ok');
  assert.equal(st({ check: ck({ zone: 'out' }) }).zone, 'bad');
  assert.equal(st({ check: ck({ zone: 'other' }) }).zone, 'bad');
  assert.equal(st({ check: ck({ warn: 'shop' }) }).use, 'bad');
  assert.equal(st({ check: ck({ bld: 'ok' }) }).use, ''); // 건물 대장만으로 호수가 주택이라고 하지 않는다
});
test('질문 모음: 확인한 것·괜찮은 것은 빼고 위험은 체크해도 남긴다', () => {
  const c = buyChecks({ ...base, stage: 'after', check: ck({ zone: 'in' }) }, true);
  const t = askText('신흥동 1', c, ['stage', 'seller', 'base', 'apply', 'five', 'use', 'permit']);
  assert.equal(t.split('\n').length, 3); // 첫 줄 + 관리처분 + 등기부
  assert.match(t, /^신흥동 1 매물/);
  assert.equal(askText('x', buyChecks({ ...base, stage: 'before', check: ck({ zone: 'in' }) }, true), CHECK_IDS), '');
});
test('저장: 이상한 체크는 버리고, 링크로도 옮겨지고, 다른 지번으로 바꾸면 지운다', () => {
  const h = cleanHomes({ items: [{ ...base, jibun: '1', stage: 'after', done: ['debt', 'x', 'debt', 3] }] }).items[0];
  assert.deepEqual([h.stage, h.done], ['after', ['debt']]);
  assert.deepEqual(unpackHomes(packHomes(cleanHomes({ items: [h] }))).items[0], h);
  assert.deepEqual(editHome(h, { jibun: '2' }).done, []);
  assert.deepEqual(editHome({ ...h, jibun: '' }, { jibun: '2' }).done, ['debt']); // 비어 있던 지번을 채우는 것은 같은 집
  assert.deepEqual(editHome(h, { buy: '3' }).done, ['debt']);
});

test('고른 호수의 용도가 건물 전체보다 먼저다. 주택이어도 위반건축물 질문은 남는다', () => {
  const w = ck({ warn: 'shop' });
  assert.equal(st({ check: w, hosu: { dong: '', ho: '201', kind: 'home' } }).use, '');
  assert.equal(st({ check: ck({}), hosu: { dong: '', ho: '601', kind: 'nothome' } }).use, 'bad');
  assert.equal(st({ check: w, hosu: { dong: '', ho: '1', kind: '' } }).use, 'bad'); // 용도를 모르면 건물 결과대로
  const c = buyChecks({ ...base, hosu: { dong: '', ho: '201', kind: 'home' } }, true);
  assert.match(askText('x', c, []), /201호 건축물대장에 위반건축물 표시가 없나요/);
});
test('고른 호수: 저장·링크로 유지, 지번을 바꾸면 지움, 이상한 값은 버림', () => {
  const h = cleanHomes({ items: [{ ...base, jibun: '1', hosu: { dong: '가동', ho: '201', kind: 'home', area: 40.1, x: 1 } }] }).items[0];
  assert.deepEqual(h.hosu, { dong: '가동', ho: '201', kind: 'home', area: 40.1 });
  assert.deepEqual(unpackHomes(packHomes(cleanHomes({ items: [h] }))).items[0], h);
  assert.equal(editHome(h, { jibun: '2' }).hosu, null);
  assert.equal(cleanHomes({ items: [{ ...base, hosu: { ho: 3 } }] }).items[0].hosu, null);
});
test('호수를 고르면 빈 면적을 채우고, 바꿔 고르면 따라 바뀌되 직접 넣은 면적은 그대로', () => {
  const a = pickUnit(base, { dong: '', ho: '201', kind: 'home', area: 40.1 });
  assert.equal(a.area, '40.1');
  const b = pickUnit(a, { dong: '', ho: '301', kind: 'home', area: 38 });
  assert.deepEqual([b.area, b.hosu.ho], ['38', '301']);
  assert.equal(pickUnit({ ...b, area: '50' }, { dong: '', ho: '201', kind: 'home', area: 40.1 }).area, '50');
  assert.equal(pickUnit(b, { dong: '', ho: '1', kind: '', area: null }).area, '');
});
