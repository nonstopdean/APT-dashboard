import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchBuilding } from '../lib/building-fetch.js';

const server = (...answers) => { const g = async () => { g.n += 1; const a = answers[Math.min(g.n, answers.length) - 1]; if (a === null) throw new Error('끊김'); return { json: async () => a }; }; g.n = 0; return g; };
const bad = { ok: false, code: 'HTTP_503' };

test('정부 서버 실패·연결 끊김이면 다시 묻고, 나오면 멈춘다', async () => {
  const get = server(bad, null, { ok: true, rows: [] }); const seen = [];
  assert.equal((await fetchBuilding('q', { get, waitMs: 1, onRetry: (i) => { seen.push(i); } })).ok, true);
  assert.deepEqual([get.n, seen], [3, [1, 2]]);
});
test('세 번까지만 묻고 마지막 실패를 돌려준다', async () => {
  const get = server(bad);
  assert.equal((await fetchBuilding('q', { get, waitMs: 1 })).code, 'HTTP_503');
  assert.equal(get.n, 3);
});
test('다시 물어도 같은 실패(동 없음)와, 그만두라는 신호에는 다시 묻지 않는다', async () => {
  const a = server({ ok: false, code: 'DONG_NOT_FOUND' }); await fetchBuilding('q', { get: a, waitMs: 1 }); assert.equal(a.n, 1);
  const b = server(bad); await fetchBuilding('q', { get: b, waitMs: 1, alive: () => false }); assert.equal(b.n, 1);
  let on = true; const c = server(bad); // 쉬는 동안 다른 지번을 물은 경우
  await fetchBuilding('q', { get: c, waitMs: 20, alive: () => on, onRetry: () => { setTimeout(() => { on = false; }, 1); } }); assert.equal(c.n, 1);
});
