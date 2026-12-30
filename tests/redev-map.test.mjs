import test from 'node:test';
import assert from 'node:assert/strict';
import { N, T_LAT, T_LNG, tileRange, tileCount, tilesOf, tileId, namesOf, kindOf, paint, toRuns, buildZones, nameZones, noticesOf } from '../lib/redev-map.js';

const TY = 14976; const TX = 42377; // 성남 근처 타일
const rect = (x0, y0, x1, y1, hole) => { // 칸 단위 사각형
  const p = (x, y) => [(TX + x / N) * T_LNG, (TY + y / N) * T_LAT];
  const ring = (a, b, c, d) => [p(a, b), p(c, b), p(c, d), p(a, d), p(a, b)];
  return { type: 'MultiPolygon', coordinates: [[ring(x0, y0, x1, y1), ...(hole ? [ring(...hole)] : [])]] };
};
const tileFrom = (dx, dy, ...shapes) => { const g = new Uint8Array(N * N); shapes.forEach(([s, v]) => paint(g, s, TY + dy, TX + dx, v)); const o = toRuns(g, 2); return { r: toRuns(g, 1), ...(o.length ? { o } : {}), d: { 수진동: 3 }, reg: '20261201' }; };
const cells = (runs) => runs.reduce((s, v, i) => s + (i % 2 ? v : 0), 0);

test('지도 범위를 타일로 나누고 가운데부터', () => {
  const r = tileRange({ swLat: 37.4401, neLat: 37.4449, swLng: 127.1311, neLng: 127.1369 });
  assert.equal(tileCount(r), 2 * 2);
  assert.equal(tilesOf({ y0: 0, y1: 2, x0: 0, x1: 2 })[0].join(), '1,1');
});
test('이름 나누기: 괄호 안 쉼표는 그대로, 접함은 뺌', () => {
  const p = { prpos_area_dstrc_nm_list: '도시지역,허가구역(아파트,연립),정비구역', cnflc_at_nm_list: '포함,포함,접함' };
  assert.deepEqual(namesOf(p), ['도시지역', '허가구역(아파트,연립)']);
  assert.equal(kindOf(namesOf(p)), 0);
  assert.equal(kindOf(['정비구역']), 1); assert.equal(kindOf(['주거환경개선지구']), 2); assert.equal(kindOf([]), 0);
});
test('칠하기: 구멍은 빼고, 타일 밖은 자른다', () => {
  const g = new Uint8Array(N * N); paint(g, rect(10, 10, 30, 40, [15, 15, 20, 20]), TY, TX, 1);
  assert.equal(cells(toRuns(g, 1)), 20 * 30 - 25);
  const h = new Uint8Array(N * N); paint(h, rect(90, 0, 120, 10), TY, TX, 1); assert.equal(cells(toRuns(h, 1)), 100);
});
test('두 타일에 걸친 구역은 하나로 이어지고 면적·모양이 맞다', () => {
  const s = rect(80, 20, 130, 60, [90, 30, 100, 40]);
  const tiles = { [tileId(TY, TX)]: tileFrom(0, 0, [s, 1]), [tileId(TY, TX + 1)]: tileFrom(1, 0, [s, 1]) };
  const [z, ...rest] = buildZones(tiles);
  assert.equal(rest.length, 0); assert.equal(z.partial, false); assert.equal(z.paths.length, 2);
  const m2 = (T_LAT / N) * 110990 * (T_LNG / N) * 111320 * Math.cos((TY * T_LAT * Math.PI) / 180);
  assert.ok(Math.abs(z.area - 1900 * m2) < 5);
  assert.equal(z.paths[0].length, 5);
  assert.ok(z.has((TY + 0.5) * T_LAT, (TX + 1.1) * T_LNG)); assert.ok(!z.has((TY + 0.35) * T_LAT, (TX + 0.95) * T_LNG)); assert.ok(!z.has(37, 127)); assert.ok(!z.has((TY + 0.5) * T_LAT, (TX - 5) * T_LNG));
  assert.equal(z.reg, '20261201');
});
test('모르는 타일에 닿으면 partial, 빈 타일이면 아님, 아주 작은 조각은 버림', () => {
  const t = tileFrom(0, 0, [rect(80, 20, 100, 60), 1], [rect(1, 1, 5, 5), 1], [rect(10, 70, 30, 90), 2]);
  const a = buildZones({ [tileId(TY, TX)]: t }); assert.equal(a.length, 2);
  assert.deepEqual(a.map((z) => [z.kind, z.partial]).sort(), [[1, true], [2, false]]);
  assert.equal(buildZones({ [tileId(TY, TX)]: t, [tileId(TY, TX + 1)]: 0 }).find((z) => z.kind === 1).partial, false);
});
test('이름 붙이기와 고시 맞추기', () => {
  const z = nameZones(buildZones({ [tileId(TY, TX)]: tileFrom(0, 0, [rect(20, 20, 60, 60), 1]) }), [{ id: 'a', at: [(TY + 0.4) * T_LAT, (TX + 0.4) * T_LNG], keys: ['수진1구역'] }, { id: 'b', at: [37, 127] }, { id: 'c' }])[0];
  assert.deepEqual(z.known.map((k) => k.id), ['a']);
  const items = [{ title: '수진1구역 관리처분' }, { title: '수진2구역 정비' }, { title: '수진동 가로주택정비사업' }];
  assert.deepEqual(noticesOf(z, items).map((x) => x.title), ['수진1구역 관리처분']);
  assert.deepEqual(noticesOf({ ...z, known: [] }, items).map((x) => [x.title, x.same]), [['수진동 가로주택정비사업', false]]);
});
