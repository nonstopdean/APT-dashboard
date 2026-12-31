import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// v363: 시각이 "5 15"처럼 두 칸이면 로컬 빌드는 통과하지만 Vercel 배포가 실패해 옛 버전이 남는다.
test('vercel.json 크론은 다섯 칸이고 하루 한 번(무료 요금제)이다', () => {
  const { crons } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
  assert.ok(crons.length > 0);
  crons.forEach((c) => assert.match(c.schedule, /^([0-5]?\d) (1?\d|2[0-3]) \* \* \*$/, c.path));
});
