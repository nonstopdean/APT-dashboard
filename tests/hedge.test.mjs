import test from 'node:test';
import assert from 'node:assert/strict';
import { hedged } from '../lib/hedge.js';

const later = (ms, v, bad) => new Promise((ok, no) => { setTimeout(() => (bad ? no(new Error(v)) : ok(v)), ms); });

test('첫 요청이 빨리 되면 한 번만 묻는다', async () => {
  let n = 0;
  assert.equal(await hedged(() => { n += 1; return later(5, 'a'); }, { gapMs: 40, max: 4 }), 'a');
  await later(60);
  assert.equal(n, 1);
});

test('첫 요청이 끌면 겹쳐 물은 두 번째 답을 쓰고, 첫 요청은 끊는다', async () => {
  const signals = []; const t = Date.now();
  const r = await hedged((signal, i) => { signals.push(signal); return i === 0 ? later(400, '느림') : later(5, '빠름'); }, { gapMs: 30, max: 4 });
  assert.equal(r, '빠름');
  assert.ok(Date.now() - t < 300);
  assert.equal(signals.length, 2);
  assert.ok(signals[0].aborted);
});

test('실패하면 기다리지 않고 다음을 묻고, 모두 실패하면 마지막 오류', async () => {
  let n = 0;
  await assert.rejects(hedged(() => { n += 1; return later(1, `e${n}`, true); }, { gapMs: 5000, max: 3 }), /e3/);
  assert.equal(n, 3);
});
