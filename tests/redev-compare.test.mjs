import test from 'node:test';
import assert from 'node:assert/strict';
import { parcelFacts, pnuOf, isRedevName, landUseNames, zoneStateOf, groupStats, dongGaps, redevCost, dongCodeOf } from '../lib/redev-compare.js';

const near = (a, b, e = 0.01) => assert.equal(Math.abs(a - b) < e, true);

test('지번 → PNU, 가려진 지번은 null', () => {
  assert.equal(pnuOf('4113110300', '3740-9'), '4113110300137400009');
  assert.equal(pnuOf('4113110300', '3784'), '4113110300137840000');
  assert.equal(pnuOf('4113110300', '산 12-1'), '4113110300200120001');
  assert.equal(pnuOf('4113110300', '2**'), null);
  assert.equal(pnuOf('', '12'), null);
});

test('카카오 주소 → 법정동 코드: 다른 구·다른 동은 안 씀', () => {
  const doc = (address_name, b_code) => ({ address_name, address: { b_code } });
  const docs = [doc('서울 강서구 송파동', '1150010900'), doc('서울 송파구 송파동', '1171010400')];
  assert.equal(dongCodeOf(docs, '11710', '송파동'), '1171010400');
  assert.equal(dongCodeOf(docs, '11710', '가락동'), null);
  assert.equal(dongCodeOf(undefined, '11710', '송파동'), null);
});

test('구역 판정: 못 받은 자료는 밖이 아니라 모름, 접합은 뺌', () => {
  assert.equal(isRedevName('정비구역'), true);
  assert.equal(isRedevName('시장정비구역'), false);
  assert.equal(isRedevName('정비예정구역'), false);
  assert.equal(isRedevName('제2종일반주거지역'), false);
  assert.deepEqual(landUseNames([
    { prposAreaDstrcCodeNm: '도시지역', cnflcAtNm: '포함' },
    { prposAreaDstrcCodeNm: '정비구역', cnflcAtNm: '접합' },
    { prposAreaDstrcCodeNm: '도시지역', cnflcAtNm: '포함' },
  ]), ['도시지역']);
  assert.equal(zoneStateOf(['도시지역', '정비구역']), 'in');
  assert.equal(zoneStateOf(['도시지역']), 'out');
  assert.equal(zoneStateOf(['정비구역기타']), 'in');
  assert.equal(zoneStateOf(['도시지역', '주거환경개선지구']), 'other');
  assert.equal(zoneStateOf([]), 'unknown');
  assert.equal(zoneStateOf(undefined), 'unknown');
});

const P10 = 33.05785; // 10평
const mk = (n, date, amount, zone, landAr = P10 / 2) => Array.from({ length: n }, () => ({ dong: '신흥동', amount, area: P10, landAr, date, zone }));

test('묶음 통계: 최근 6개월 vs 그 앞 6개월, 대지지분 평당가', () => {
  const s = groupStats([...mk(5, '20260510', 11000), ...mk(5, '20251105', 10000), ...mk(1, '20261103', 99999)], { completeYm: 202610 });
  assert.equal(s.n, 11);
  assert.equal(s.nRecent, 5); // 신고가 덜 끝난 11월은 변화 계산에서 뺀다
  assert.equal(s.nPrev, 5);
  near(s.chg, 0.1, 1e-6);
  near(s.medPy, 1100);
  near(s.medLandPy, 2200);
  assert.equal(groupStats(mk(4, '20260510', 11000), { completeYm: 202610 }).chg, null);
});

test('준공연도: 30년 넘은 비율은 연도를 아는 거래 5건 이상일 때만', () => {
  const y = (buildYear) => ({ ...mk(1, '20260510', 10000)[0], buildYear });
  const s = groupStats([y(1990), y(1994), y(1996), y(1997), y(2018), y(null)], { completeYm: 202610 });
  assert.equal(s.medYear, 1996);
  near(s.old30, 0.6, 1e-9); // 1990·1994·1996 = 3/5 (1996은 꼭 30년)
  assert.equal(groupStats([y(1990), y(1994)], { completeYm: 202610 }).old30, null);
  assert.equal(groupStats([y(null)], { completeYm: 202610 }).medYear, null);
});

test('구역 웃돈: 안 3,000만 vs 밖 2,000만 → +50%, 표본 부족이면 없음', () => {
  const inn = mk(5, '20260510', 15000, 'in'); const out = mk(5, '20260510', 10000, 'out');
  const [g] = dongGaps([...inn, ...out, ...mk(2, '20260510', 1, 'unknown')], { completeYm: 202610 });
  near(g.prem, 0.5, 1e-6);
  assert.equal(g.unknown, 2);
  assert.equal(dongGaps([...inn, ...out.slice(0, 4)], { completeYm: 202610 })[0].prem, null);
});

test('총 투입액: 6억 매수·권리가 3억·분양가 9.94억·6년·4%', () => {
  const r = redevCost({ buy: 60000, right: 30000, unit: 99400, years: 6, rate: 4, target: 150000 });
  assert.equal(r.premium, 30000);
  assert.equal(r.extra, 69400);
  assert.equal(r.interest, 14400);
  assert.equal(r.total, 143800);
  assert.equal(r.diff, 6200);
  near(r.diffPct, 0.0431, 0.0001);
  assert.equal(redevCost({ buy: 0, right: 0, unit: 1, years: 1, rate: 1 }), null);
  assert.equal(redevCost({ buy: 60000, right: 30000, unit: 99400, years: 6, rate: 4 }).diff, null);
});

test('지번 하나: 구역·허가구역·용도지역 읽기(수정구·중원구에 실제로 있는 이름)', () => {
  const a = parcelFacts(['도시지역', '과밀억제권역', '제2종일반주거지역', '토지거래계약에관한허가구역', '정비구역', '정비구역기타', '도시교통정비지역', '지구단위계획구역']);
  assert.deepEqual(a, { state: 'in', redev: ['정비구역', '정비구역기타'], other: [], use: ['제2종일반주거지역'], permit: true, plan: true });
  const b = parcelFacts(['도시지역', '준주거지역', '도심 공공주택 복합지구', '대기환경규제지역']);
  assert.deepEqual(b, { state: 'other', redev: [], other: ['도심 공공주택 복합지구'], use: ['준주거지역'], permit: false, plan: false });
  assert.equal(parcelFacts(['도시지역', '자연녹지지역']).state, 'out');
  assert.equal(parcelFacts(undefined).state, 'unknown');
});
