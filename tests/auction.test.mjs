import test from 'node:test';
import assert from 'node:assert/strict';
import { REGION_GROUPS, ALL_REGIONS } from '../lib/regions.js';
import { caseNo, dateOf, cleanAuction, cleanAuctions, putAuction, daysLeft, sortAuctions, nextMins, withCarry, asComp, parseAuctionText } from '../lib/auction.js';
import { judge } from '../lib/onbid-comps.js';

const CODES = new Set(ALL_REGIONS.map((r) => r.code));
const H = (o) => cleanAuction({ no: '2026타경1', code: '41131', court: '법원', min: 10000, ...o }, CODES);

test('사건번호·날짜·저장값 검사', () => {
  assert.equal(caseNo('수원 2026 타경 01234 (중복)'), '2026타경1234'); assert.equal(caseNo('2026가단12'), '');
  assert.equal(dateOf('2027-01-25'), '20270125'); assert.equal(dateOf('2027-02-30'), '');
  assert.equal(cleanAuction({ no: '2026타경1', code: '99999' }, CODES), null);
  const h = H({ carry: '', area: '45.2', jibun: 'abc', cut: 50, kind: '?' });
  assert.deepEqual([h.carry, h.area, h.jibun, h.cut, h.kind, h.item], [null, 45.2, '', 30, '기타', '1']);
  assert.equal(H({ carry: '0' }).carry, 0);
  assert.equal(cleanAuctions([H({}), H({}), H({ item: '2' }), null, 3], CODES).length, 2);
});

test('담기·고치기: 처음 최저가를 지키고 중복을 막는다', () => {
  const a = putAuction([], H({})).list; assert.equal(a[0].min0, 10000);
  assert.ok(putAuction(a, H({})).dup);
  const b = putAuction(a, H({ min: 7000 }), a[0].id).list; assert.deepEqual([b.length, b[0].min, b[0].min0], [1, 7000, 10000]);
});

test('남은 날·정렬·어림값', () => {
  const t = '20270102';
  assert.equal(daysLeft({ date: '20270125' }, t), 23); assert.equal(daysLeft({ date: '20261231' }, t), -2); assert.equal(daysLeft({ date: '' }, t), null);
  assert.deepEqual(sortAuctions([{ id: 'a', date: '20261231' }, { id: 'b', date: '' }, { id: 'c', date: '20270125' }, { id: 'd', date: '20270103' }], t).map((x) => x.id), ['d', 'c', 'b', 'a']);
  assert.deepEqual(nextMins(10000, 30), [7000, 4900, 3430]); assert.deepEqual(nextMins(10000, 20, 2), [8000, 6400]);
  assert.equal(withCarry(H({ carry: 5000 })), 15000); assert.equal(withCarry(H({})), null);
  const j = judge(asComp(H({ dong: '수진동', area: 40 })), { same: { amount: 6000 } });
  assert.equal(j.below.k, 2); assert.equal(j.below.min, 4900);
});

test('복사한 글 읽기', () => {
  const r = parseAuctionText(`수원지방법원 성남지원 2025 타경 51234 물건번호 2 다세대
소재지 경기도 성남시 수정구 수진동 4781-2 1층106호 [집합건물 철근콘크리트구조 65.9㎡]
감정평가액 555,000,000원 최저매각가격 388,500,000원 (70%) 유찰 1회 매각기일 2027.01.25 10:00`, REGION_GROUPS, '20270102');
  assert.deepEqual(r, { no: '2025타경51234', court: '수원지방법원 성남지원', item: '2', code: '41131', dong: '수진동', jibun: '4781-2', kind: '다세대(빌라)', area: 65.9, eval: 55500, min: 38850, date: '20270125', fails: 1 });
  const s = parseAuctionText('2026타경77 서울특별시 성북구 장위로 12, 3층 301호 (장위동, 한빛아파트) 감정평가액 최저매각가격 매각기일 800,000,000 512,000,000 2027-02-03', REGION_GROUPS, '20270102');
  assert.deepEqual([s.code, s.dong, s.jibun, s.kind, s.eval, s.min, s.date], ['11290', '장위동', undefined, '아파트', 80000, 51200, '20270203']);
  const u = parseAuctionText('경기도 남양주시 화도읍 묵현리 115-5 외', REGION_GROUPS, '20270102');
  assert.deepEqual([u.dong, u.jibun], ['화도읍 묵현리', '115-5']);
  assert.deepEqual(parseAuctionText('안녕하세요', REGION_GROUPS, '20270102'), {});
});
