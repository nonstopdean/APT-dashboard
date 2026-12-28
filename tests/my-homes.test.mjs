import test from 'node:test';
import assert from 'node:assert/strict';
import { newHome, cleanHomes, evalHome, lowest, MAX_HOMES } from '../lib/my-homes.js';

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`);
const region = {
  targets: { a59: { n: 12, med: 80000 }, a84: { n: 30, med: 150000 } },
  dongs: [{ dong: '신흥동', inn: { n: 40, medLandPy: 3000 } }, { dong: '태평동', inn: { n: 4, medLandPy: 9000 } }],
};
const villa = { ...newHome('villa', '41131', 1), dong: '신흥동', buy: '6', deposit: '1', fee: '0.1', right: '3', unit: '9.94', years: '6', landAr: '33.05785' };

test('빌라: 6억(보증금 1억·부대비용 0.1억), 권리가 3억, 분양가 9.94억, 6년 4%', () => {
  const r = evalHome(villa, { rate: '4', region });
  assert.equal(r.cash, 51000); // 6 − 1 + 0.1
  assert.equal(r.premium, 30000);
  assert.equal(r.extra, 69400);
  assert.equal(r.interest, 14400); // 6억 × 4% × 6년
  assert.equal(r.total, 144800); // 6 + 6.94 + 1.44 + 0.1
  assert.equal(r.diff, 5200); // 15 − 14.48
  assert.equal(r.pyeong, 34);
  near(r.perPy, 4258.82);
  near(r.landPy, 6000); // 대지 10평에 6억
  near(r.landDiff, 1, 1e-6); // 3,000만 대비 +100%
  assert.deepEqual(r.missing, []);
});

test('빌라: 빈칸은 0이 아니라 모름 — 아는 칸만 계산', () => {
  const r = evalHome({ ...villa, right: '', unit: '' }, { rate: '4', region });
  assert.equal(r.cash, 51000);
  assert.equal(r.premium, null);
  assert.equal(r.total, null);
  assert.equal(r.diff, null);
  assert.deepEqual(r.missing, ['권리가액', '조합원 분양가']);
  assert.equal(evalHome({ ...villa, right: '0' }, { rate: '4', region }).premium, 60000); // 0을 넣은 건 0
});

test('같은 동 구역 안 거래가 5건 미만이면 비교 안 함, 지역 자료가 없어도 돈 계산은 됨', () => {
  const r = evalHome({ ...villa, dong: '태평동' }, { rate: '4', region });
  assert.equal(r.dongN, 4);
  assert.equal(r.landDiff, null);
  const n = evalHome(villa, { rate: '4' });
  assert.equal(n.total, 144800);
  assert.equal(n.diff, null);
  assert.equal(n.dongN, null);
});

test('아파트: 59㎡ 7억(대출 2억) → 현금 5억, 공급 25평 평당 2,800만, 신축 8억보다 1억 쌈', () => {
  const a = { ...newHome('apt', '41131', 2), buy: '7', loan: '2', area: '59.9' };
  const r = evalHome(a, { rate: '4', region });
  assert.equal(r.cash, 50000);
  assert.equal(r.total, 70000);
  assert.equal(r.interest, null);
  assert.equal(r.diff, 10000);
  assert.equal(evalHome({ ...a, area: '59' }, { region }).perPy, 2800);
  assert.equal(evalHome({ ...a, area: '74' }, { region }).diff, null); // 신축 비교값은 59·84만
});

test('저장분 정리: 6개까지, 이상한 값은 빈칸, 중복·모르는 종류는 버림', () => {
  assert.deepEqual(cleanHomes(null), { rate: '5', items: [] });
  assert.deepEqual(cleanHomes({ items: 'x', rate: '-1' }), { rate: '', items: [] });
  const c = cleanHomes({ rate: '4.2', items: [{ ...villa, buy: '-3', right: 'abc', code: '11', name: 5 }, villa, { id: 9, kind: 'land' }, null] });
  assert.equal(c.rate, '4.2');
  assert.equal(c.items.length, 1);
  assert.deepEqual([c.items[0].buy, c.items[0].right, c.items[0].code, c.items[0].name, c.items[0].unit], ['', '', '', '', '9.94']);
  assert.equal(cleanHomes({ items: Array.from({ length: 9 }, (_, i) => newHome('apt', '41131', i + 1)) }).items.length, MAX_HOMES);
  assert.deepEqual(cleanHomes({ rate: '5', items: [villa] }).items[0], villa); // 저장했다 읽어도 그대로
});

test('가장 낮은 값: 2개 이상이고 서로 다를 때만', () => {
  assert.equal(lowest([3, null, 1]), 1);
  assert.equal(lowest([3, null]), null);
  assert.equal(lowest([2, 2]), null);
});
