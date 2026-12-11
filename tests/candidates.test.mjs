// v318 후보 지역 비교 — 기대값은 실행 전에 손으로 계산해 적었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { candidateRow, moodOf, regulationTags, sortRows, CANDIDATES } from '../lib/candidates.js';
import { summarizeTrades } from '../lib/region-brief.js';

const T = (apt, area, amount, ymd) => ({ apt, dong: 'd', area, amount, year: Math.floor(ymd / 10000), month: Math.floor(ymd / 100) % 100, day: ymd % 100, pricePerPyeong: 1 });

test('summarizeTrades: 비교 기간 안 신고가 수와 지역 84형 중간값', () => {
  // completeYm 202610 → 비교 기간 202608~202610, 84형은 202605부터
  const tx = [
    T('A', 84, 100000, 20260410), // 기준(202604라 84형 집계 제외)
    T('A', 84, 110000, 20260905), // 신고가 +10%, 비교 기간 안
    T('A', 84, 120000, 20261105), // 신고가, 202611이라 비교 기간 밖
    T('B', 59, 50000, 20260501),
    T('B', 82, 90000, 20260801), // 첫 거래라 신고가 아님
  ];
  const s = summarizeTrades(tx, { completeYm: 202610, toYm: 202612 });
  assert.equal(s.highs.count, 2);
  assert.equal(s.highs.inWindow, 1);
  assert.deepEqual({ med: s.p84.med, n: s.p84.n }, { med: 110000, n: 3 });
});

test('regulationTags', () => {
  assert.deepEqual(regulationTags({ adjusted: true, speculative: true, landPermit: { until: '2026.12.31' } }), { tags: ['조정', '투기과열', '토허~26.12.31'], label: '조정·투기과열·토허~26.12.31', free: false });
  assert.deepEqual(regulationTags({ adjusted: false, speculative: false, landPermit: null }), { tags: [], label: '비규제', free: true });
  assert.equal(regulationTags(null).free, null);
});

test('moodOf 경계값', () => {
  assert.equal(moodOf(0.1, 10), '매수세');
  assert.equal(moodOf(0.1, -10), '상승');      // -10은 '둔화' 기준(-10 미만)에 안 듦
  assert.equal(moodOf(0.1, -10.5), '상승 둔화');
  assert.equal(moodOf(-0.2, -30), '관망');
  assert.equal(moodOf(-0.2, 15), '저가 매수');
  assert.equal(moodOf(0, 50), '보합');
  assert.equal(moodOf(null, 50), '-');
});

test('candidateRow', () => {
  const b = {
    region: { code: '41131', label: '경기 성남시 수정구' },
    weekly: { self: { wow: 0.02, streak: 53, streakCapped: true, chg13: 1.93, chg52: 12.95 } },
    monthly: { v: 110000, prev: 100000 },
    trades: { window: { nRecent: 200, countChg: -20, ppRecent: 4000, ppChg: 3 }, highs: { inWindow: 30 }, p84: { med: 150000, n: 12 } },
    regulation: { adjusted: true, speculative: false, landPermit: { until: '2026.12.31' } },
    zones: [{}, {}],
  };
  const r = candidateRow(b, { group: 'sn', reason: 'x' });
  assert.equal(r.highRate, 15);         // 30 ÷ 200
  assert.equal(r.mom, 10);              // (110000-100000) ÷ 100000
  assert.equal(r.reg, '조정·토허~26.12.31');
  assert.equal(r.regFree, false);
  assert.equal(r.mood, '상승 둔화');     // wow>0, 거래 -20%
  assert.equal(r.zones, 2);
  assert.equal(r.p84, 150000);
  // 자료가 없으면 값은 null, 오류 없이
  const e = candidateRow(null, { code: '26440', group: 'busan' });
  assert.equal(e.code, '26440'); assert.equal(e.wow, null); assert.equal(e.highRate, null); assert.equal(e.mood, '-');
});

test('sortRows: 값 없는 줄은 맨 아래, 구분 순은 목록 순서', () => {
  const rows = [{ code: '11290', wow: 0.1 }, { code: '41131', wow: null }, { code: '41133', wow: 0.3 }];
  assert.deepEqual(sortRows(rows, 'wow').map((r) => r.code), ['41133', '11290', '41131']);
  assert.deepEqual(sortRows(rows, 'group').map((r) => r.code), ['41131', '41133', '11290']);
  assert.equal(new Set(CANDIDATES.map((c) => c.code)).size, CANDIDATES.length); // 중복 없음
});
