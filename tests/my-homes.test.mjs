import test from 'node:test';
import assert from 'node:assert/strict';
import { newHome, cleanHomes, evalHome, lowest, MAX_HOMES, checkOf, editHome, packHomes, unpackHomes, mergeHomes, fairPrice, whatIfs } from '../lib/my-homes.js';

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
  assert.deepEqual(cleanHomes(null), { rate: '5', owned: '', first: false, temp: false, broker: false, income: '', debt: '', sellCnt: '1', live: '2', items: [] });
  assert.deepEqual(cleanHomes({ items: 'x', rate: '-1' }), { rate: '', owned: '', first: false, temp: false, broker: false, income: '', debt: '', sellCnt: '1', live: '2', items: [] });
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

test('지번 확인 요약: 부속건물은 빼고 가장 오래된 동 기준, 근생 섞이면 주의', () => {
  const rows = [
    { main: true, approved: '20151102', purpose: '공동주택', purposeEtc: '다세대주택' },
    { main: true, approved: '19920310', purpose: '공동주택', purposeEtc: '다세대주택, 제2종근린생활시설' },
    { main: false, approved: '19700101', purpose: '창고', purposeEtc: null },
  ];
  assert.deepEqual(checkOf({ ok: true, state: 'in', permit: true }, { ok: true, rows }), { zone: 'in', permit: true, bld: 'ok', approved: '19920310', n: 2, warn: 'shop' });
  assert.deepEqual(checkOf({ ok: false }, { ok: true, rows: [] }), { zone: '', permit: false, bld: 'none', approved: '', n: 0, warn: '' });
  assert.deepEqual(checkOf(null, null), { zone: '', permit: false, bld: '', approved: '', n: 0, warn: '' }); // 못 받음 ≠ 없음
  assert.equal(checkOf(null, { ok: true, rows: [{ main: true, approved: null, purpose: '제2종근린생활시설' }] }).warn, 'nothome');
});

test('지번·확인 결과도 저장했다 읽어도 그대로, 이상한 값은 버림', () => {
  const check = { zone: 'out', permit: true, bld: 'ok', approved: '19920310', n: 1, warn: '' };
  const h = { ...newHome('villa', '41131', 1), dong: '태평동', jibun: '3740-9', check };
  assert.deepEqual(cleanHomes({ items: [h] }).items[0], h);
  const bad = cleanHomes({ items: [{ ...h, jibun: 7, check: { zone: '<b>', bld: 'x', approved: '1', n: -1, warn: 3 } }] }).items[0];
  assert.equal(bad.jibun, '');
  assert.deepEqual(bad.check, { zone: '', permit: false, bld: '', approved: '', n: 0, warn: '' });
  const old = { ...h }; delete old.jibun; delete old.check; // v339까지 저장한 매물
  assert.deepEqual([cleanHomes({ items: [old] }).items[0].jibun, cleanHomes({ items: [old] }).items[0].check], ['', null]);
});

test('주소가 바뀌면 예전 확인 결과를 지운다', () => {
  const h = { ...newHome('villa', '41131', 1), dong: '태평동', jibun: '3740-9', check: { zone: 'in' } };
  assert.equal(editHome(h, { buy: '6' }).check.zone, 'in');
  for (const p of [{ jibun: '1' }, { dong: '신흥동' }, { code: '41133' }]) assert.equal(editHome(h, p).check, null);
});

test('대출 한도: 집 수를 고르면 나오고, 넣은 대출이 넘으면 표시(v347)', () => {
  const place = { metro: true, adjusted: true };
  const h = { ...newHome('villa', '41131', 'z'), buy: '5', area: '45' };
  const ev = (x, b = {}) => evalHome({ ...h, ...x }, { rate: '5', buyer: { owned: '0', ...b }, place }).loan;
  assert.equal(evalHome(h, { rate: '5', buyer: { owned: '' }, place }).loan, null);
  assert.equal(ev({}).max, 20000);
  assert.equal(ev({ loan: '2' }).over, false);
  assert.equal(ev({ loan: '2.1' }).over, true);
  assert.equal(ev({ deposit: '1' }).max, 10000);
  assert.equal(ev({}, { owned: '1' }).by, 'owned');
  assert.equal(Math.round(ev({}, { first: true, income: '6000' }).max), 27257); // 70% 3.5억보다 소득 한도가 작음
  assert.equal(ev({ gone: true }), null);
});

test('다른 기기로 보내기: 그대로 풀리고 소득은 빠진다(v348)', () => {
  const st = cleanHomes({ rate: '4', owned: '0', first: true, income: '6000', debt: '100', items: [{ ...villa, name: '신흥 3층 🏚️' }, { ...newHome('apt', '11710', 2), buy: '9' }] });
  const link = packHomes(st);
  assert.match(link, /^#homes=[\w-]+$/);
  assert.deepEqual(unpackHomes(link), { ...st, income: '', debt: '' });
  assert.equal(unpackHomes('#homes=@@'), null);
  assert.equal(unpackHomes('#homes=' + btoa('null')), null);
  assert.equal(unpackHomes(''), null);
});
test('가져온 목록 더하기: 같은 매물은 바꾸고 6개까지', () => {
  const mk = (ids, buy) => cleanHomes({ rate: '5', items: ids.map((i) => ({ ...newHome('apt', '', i), buy })) });
  const m = mergeHomes(mk([1, 2, 3, 4], '1'), { ...mk([2, 7, 8, 9], '2'), rate: '3' });
  assert.deepEqual(m.st.items.map((h) => h.id + h.buy), ['11', '22', '31', '41', '72', '82']);
  assert.equal(m.left, 1);
  assert.equal(m.st.rate, '5');
});

test('공사 동안 살 집: 월 100만 × 5년 = 6,000만을 합계에 더하고, 하나라도 비면 모름', () => {
  const r = evalHome({ ...villa, rentM: '100', rentY: '5' }, { rate: '4', region });
  assert.equal(r.stay, 6000);
  assert.equal(r.total, 150800); // 144,800 + 6,000
  assert.equal(r.diff, -800); // 150,000 − 150,800
  assert.equal(r.cash, 51000); // 처음 현금은 그대로
  const n = evalHome({ ...villa, rentM: '100' }, { rate: '4', region });
  assert.deepEqual([n.stay, n.total], [null, 144800]);
});

test('얼마까지면 괜찮을까: 매수가 × 1.24 + 6.94억 + 0.1억 = 15억 → 6.41억, 틀어질 때마다 다시 계산', () => {
  const ctx = { rate: '4', region };
  assert.deepEqual(whatIfs(villa, ctx).map((r) => [r.id, Math.round(r.diff), r.fair]), [
    ['base', 5200, 64100], // 79,600 ÷ 1.24 = 64,193
    ['late', 400, 60300], // 79,600 ÷ 1.32 = 60,303
    ['unit', -4740, 56100], // 분담금 79,340 → 69,660 ÷ 1.24 = 56,177
    ['fall', -9800, 52000], // 64,600 ÷ 1.24 = 52,096
    ['all', -24540, 41400], // 54,660 ÷ 1.32 = 41,409
  ]);
  assert.equal(whatIfs({ ...villa, rentM: '100', rentY: '5' }, ctx)[1].diff, 400 - 8400); // 월세도 7년치
  assert.equal(fairPrice({ ...villa, unit: '20' }, ctx), 0); // 분담금만 17억
  assert.equal(whatIfs({ ...villa, unit: '' }, ctx), null);
  assert.equal(whatIfs(villa, { rate: '4' }), null); // 지역 자료 없음
  assert.equal(whatIfs({ ...newHome('apt', '41131', 1), buy: '9', area: '59' }, ctx), null);
});
test('얼마까지면 괜찮을까: 취득세·중개비를 켜면 그 매수가에서 딱 맞고 100만원 더 주면 넘는다', () => {
  const ctx = { rate: '4', region, buyer: { owned: '1', broker: true }, place: { metro: true, adjusted: true } };
  const f = fairPrice(villa, ctx);
  assert.ok(f > 0 && f < 64100);
  assert.ok(evalHome({ ...villa, buy: String(f / 10000) }, ctx).diff >= 0);
  assert.ok(evalHome({ ...villa, buy: String((f + 100) / 10000) }, ctx).diff < 0);
});
