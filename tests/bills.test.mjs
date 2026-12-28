import test from 'node:test';
import assert from 'node:assert/strict';
import { LAWS, billStage, parseBills, countStages, pickBills } from '../lib/bills.js';

const law = LAWS.find((l) => l.id === 'housing');
const row = (o) => ({ BILL_NO: '1', BILL_NAME: '주택법 일부개정법률안', PROPOSE_DT: '2026-01-01', ...o });

test('단계 판정', () => {
  assert.equal(billStage(row({})), 'received');
  assert.equal(billStage(row({ COMMITTEE_DT: '2026-01-02' })), 'committee');
  assert.equal(billStage(row({ CMT_PROC_DT: '2026-02-01', CMT_PROC_RESULT_CD: '수정가결' })), 'law');
  assert.equal(billStage(row({ LAW_SUBMIT_DT: '2026-02-01', LAW_PROC_DT: '2026-02-08' })), 'floor');
  assert.equal(billStage(row({ PROC_RESULT_CD: '원안가결' })), 'passed');
  assert.equal(billStage(row({ PROC_RESULT_CD: '대안반영폐기' })), 'merged');
  assert.equal(billStage(row({ CMT_PROC_DT: '2026-02-01', CMT_PROC_RESULT_CD: '대안반영폐기' })), 'merged');
  for (const c of ['철회', '폐기', '부결']) assert.equal(billStage(row({ PROC_RESULT_CD: c })), 'dropped');
});

test('응답 읽기: 다른 법·오류·자료 없음·링크', () => {
  const j = { TVBPMBILL11: [{ head: [{ list_total_count: 2 }, { RESULT: { CODE: 'INFO-000' } }] }, { row: [
    row({ LINK_URL: 'https://likms.assembly.go.kr/bill/billDetail.do?billId=A', COMMITTEE_DT: '2026-01-05' }),
    row({ BILL_NO: '2', BILL_NAME: '공공주택법 일부개정법률안' }),
  ] }] };
  const p = parseBills(j, law);
  assert.equal(p.total, 2);
  assert.equal(p.bills.length, 1);
  assert.equal(p.bills[0].moved, '2026-01-05');
  assert.match(p.bills[0].url, /billId=A$/);
  assert.deepEqual(parseBills({ RESULT: { CODE: 'INFO-200' } }, law), { total: 0, bills: [] });
  assert.deepEqual(parseBills({ RESULT: { CODE: 'ERROR-290', MESSAGE: 'x' } }, law), { error: 'ERROR-290' });
  assert.deepEqual(parseBills({}, law), { error: 'BAD_RESPONSE' });
});

test('묶음 나누기', () => {
  const b = (no, l, stage, proposed, moved) => ({ no, law: l, stage, proposed, moved });
  const all = [b('1', 'a', 'law', '2026-01-01', '2026-03-01'), b('2', 'a', 'floor', '2026-01-01', '2026-04-01'),
    b('3', 'a', 'passed', '2025-01-01', '2025-06-01'), b('4', 'a', 'passed', '2025-01-01', '2026-02-01'),
    b('5', 'a', 'committee', '2026-05-01', '2026-05-02'), b('6', 'a', 'received', '2026-06-01', '2026-06-01'), b('7', 'b', 'merged', '2026-06-01', '2026-06-01')];
  const p = pickBills(all, { since: '2026-01-01', perLaw: 1 });
  assert.deepEqual([p.near, p.passed, p.fresh].map((x) => x.map((y) => y.no)), [['2', '1'], ['4'], ['6']]);
  assert.deepEqual(countStages(all), { law: 1, floor: 1, passed: 2, committee: 1, received: 1, merged: 1 });
});
