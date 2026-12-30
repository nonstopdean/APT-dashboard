import test from 'node:test';
import assert from 'node:assert/strict';
import { N, T_LAT, T_LNG, tileRange, tileCount, tilesOf, tileId, namesOf, parcelZone, realName, paint, toRuns, buildZones, nameZones, waitingPins, noticesOf } from '../lib/redev-map.js';

const TY = 14976; const TX = 42377; // 성남 근처 타일
const rect = (x0, y0, x1, y1, hole) => { // 칸 단위 사각형
  const p = (x, y) => [(TX + x / N) * T_LNG, (TY + y / N) * T_LAT];
  const ring = (a, b, c, d) => [p(a, b), p(c, b), p(c, d), p(a, d), p(a, b)];
  return { type: 'MultiPolygon', coordinates: [[ring(x0, y0, x1, y1), ...(hole ? [ring(...hole)] : [])]] };
};
// 모양마다 [사각형, 구역 정보]
const tileFrom = (dx, dy, ...shapes) => ({ z: shapes.map(([s, z]) => { const g = new Uint8Array(N * N); paint(g, s, TY + dy, TX + dx, 1); return { k: 1, s: '41131', n: null, ...z, r: toRuns(g, 1) }; }), d: { 수진동: 3 }, reg: '20261201' });
const cells = (runs) => runs.reduce((s, v, i) => s + (i % 2 ? v : 0), 0);

test('지도 범위를 타일로 나누고 가운데부터', () => {
  const r = tileRange({ swLat: 37.4401, neLat: 37.4449, swLng: 127.1311, neLng: 127.1369 });
  assert.equal(tileCount(r), 2 * 2);
  assert.equal(tilesOf({ y0: 0, y1: 2, x0: 0, x1: 2 })[0].join(), '1,1');
});
test('이름 나누기: 괄호 안 쉼표는 그대로, 접함은 뺌', () => {
  const p = { prpos_area_dstrc_nm_list: '도시지역,허가구역(아파트,연립),정비구역', cnflc_at_nm_list: '포함,포함,접함' };
  assert.deepEqual(namesOf(p), ['도시지역', '허가구역(아파트,연립)']);
  assert.equal(parcelZone(p), null);
});
test('필지의 구역 이름(실제 자료 모양)', () => {
  const z = (n, c) => parcelZone({ prpos_area_dstrc_nm_list: n, cnflc_at_nm_list: c || n.split(',').map(() => '포함').join() });
  assert.deepEqual(z('도시지역,정비구역(태평3 재개발 정비구역),지구단위계획구역(태평3 재개발 지구단위계획구역)'), { k: 1, n: '태평3 재개발' });
  assert.deepEqual(z('정비구역(정비예정구역),지구단위계획구역(상대원3 지구단위계획구역)'), { k: 1, n: '상대원3', e: 1 });
  assert.deepEqual(z('정비구역,지구단위계획구역(도시환경 중1)'), { k: 1, n: '도시환경 중1' });
  assert.deepEqual(z('정비구역,정비구역기타'), { k: 1, n: null });
  assert.equal(z('정비구역,도시지역', '저촉,포함'), null);
  assert.equal(z('도시지역,지구단위계획구역(어디 지구단위계획구역)'), null);
  assert.deepEqual(z('도심 공공주택 복합지구(성남금광2)'), { k: 2, n: '성남금광2', t: '도심 공공주택 복합지구' });
  assert.deepEqual(z('소규모주택정비사업의 사업시행구역(조합설립인가)'), { k: 2, n: null, t: '소규모주택정비사업의 사업시행구역' });
});
test('부서 메모·일반 말은 구역 이름이 아니다(서울 실제 자료)', () => {
  ['주택재개발:주택과', '주택재건축:주택과', '행위제한', '예정지구', '도시환경', '소규모재건축사업', '재건축', '석관지구중심 자세한 사항 도시계획과 문의', '조합설립인가', null].forEach((n) => assert.equal(realName(n), null, String(n)));
  ['태평3 재개발', '도시환경 중1', '재개발 산성', '성지궁전', '장위10', '신흥1 재개발', '한남3 재정비촉진'].forEach((n) => assert.equal(realName(n), n));
});
test('같은 이름은 길로 떨어져도 한 구역, 다른 이름은 붙어 있어도 따로', () => {
  const a = buildZones({ [tileId(TY, TX)]: tileFrom(0, 0, [rect(10, 10, 30, 30), { n: '수진1' }], [rect(36, 10, 50, 30), { n: '수진1' }], [rect(50, 10, 70, 30), { n: '신흥1' }], [rect(10, 60, 30, 80), {}], [rect(40, 60, 60, 80), {}]) });
  assert.deepEqual(a.map((z) => [z.name, z.paths.length]), [['수진1', 2], ['신흥1', 1], [null, 1], [null, 1]]);
});
test('칠하기: 구멍은 빼고, 타일 밖은 자른다', () => {
  const g = new Uint8Array(N * N); paint(g, rect(10, 10, 30, 40, [15, 15, 20, 20]), TY, TX, 1);
  assert.equal(cells(toRuns(g, 1)), 20 * 30 - 25);
  const h = new Uint8Array(N * N); paint(h, rect(90, 0, 120, 10), TY, TX, 1); assert.equal(cells(toRuns(h, 1)), 100);
});
test('두 타일에 걸친 구역은 하나로 이어지고 면적·모양이 맞다', () => {
  const s = rect(80, 20, 130, 60, [90, 30, 100, 40]);
  const tiles = { [tileId(TY, TX)]: tileFrom(0, 0, [s, {}]), [tileId(TY, TX + 1)]: tileFrom(1, 0, [s, {}]) };
  const [z, ...rest] = buildZones(tiles);
  assert.equal(rest.length, 0); assert.equal(z.partial, false); assert.equal(z.paths.length, 2);
  const m2 = (T_LAT / N) * 110990 * (T_LNG / N) * 111320 * Math.cos((TY * T_LAT * Math.PI) / 180);
  assert.ok(Math.abs(z.area - 1900 * m2) < 5);
  assert.equal(z.paths[0].length, 5);
  assert.ok(z.has((TY + 0.5) * T_LAT, (TX + 1.1) * T_LNG)); assert.ok(!z.has((TY + 0.35) * T_LAT, (TX + 0.95) * T_LNG)); assert.ok(!z.has(37, 127)); assert.ok(!z.has((TY + 0.5) * T_LAT, (TX - 5) * T_LNG));
  assert.equal(z.reg, '20261201');
});
test('모르는 타일에 닿으면 partial, 빈 타일이면 아님, 아주 작은 조각은 버림', () => {
  const t = tileFrom(0, 0, [rect(80, 20, 100, 60), {}], [rect(1, 1, 5, 5), {}], [rect(10, 70, 30, 90), { k: 2 }]);
  const a = buildZones({ [tileId(TY, TX)]: t }); assert.equal(a.length, 2);
  assert.deepEqual(a.map((z) => [z.kind, z.partial]).sort(), [[1, true], [2, false]]);
  assert.equal(buildZones({ [tileId(TY, TX)]: t, [tileId(TY, TX + 1)]: 0 }).find((z) => z.kind === 1).partial, false);
});
test('딸려 온 가는 도로 띠는 걷어 내고, 원래 가는 구역은 둔다', () => {
  const [z] = buildZones({ [tileId(TY, TX)]: tileFrom(0, 0, [rect(10, 10, 50, 50), { n: '가' }], [rect(50, 20, 90, 24), { n: '가' }]) });
  assert.ok(z.has((TY + 0.3) * T_LAT, (TX + 0.3) * T_LNG)); assert.ok(z.has((TY + 0.102) * T_LAT, (TX + 0.102) * T_LNG));
  assert.ok(!z.has((TY + 0.22) * T_LAT, (TX + 0.7) * T_LNG));
  assert.equal(buildZones({ [tileId(TY, TX)]: tileFrom(0, 0, [rect(10, 20, 90, 24), { n: '나' }]) }).length, 1);
});
test('이름 없는 조각은 기준 위치들로 한 구역이 된다', () => {
  const zs = buildZones({ [tileId(TY, TX)]: tileFrom(0, 0, [rect(10, 10, 40, 40), {}], [rect(50, 10, 60, 40), {}], [rect(70, 10, 80, 40), {}]) });
  const at = (a, b) => [(TY + a) * T_LAT, (TX + b) * T_LNG];
  const r = nameZones(zs, [{ id: 'x', at: [at(0.2, 0.2), at(0.2, 0.55)] }]);
  assert.equal(r.length, 2); assert.equal(r[0].paths.length, 2); assert.equal(r[0].area, zs[0].area + zs[1].area); assert.ok(r[0].has(...at(0.2, 0.55)));
});
test('이름 붙이기와 고시 맞추기', () => {
  const zs = buildZones({ [tileId(TY, TX)]: tileFrom(0, 0, [rect(20, 20, 60, 60), { n: '수진1 재개발' }]) });
  const at = (a, b) => [(TY + a) * T_LAT, (TX + b) * T_LNG];
  assert.deepEqual(nameZones(zs, [{ id: 'a', at: at(0.4, 0.4) }, { id: 'n', nm: '수진1' }, { id: 'b', at: [37, 127] }, { id: 'c', nm: '수진2' }])[0].known.map((k) => k.id), ['a', 'n']);
  assert.deepEqual(waitingPins(zs, [{ nm: '수진2', at: at(0.9, 0.9) }, { nm: 'x', at: at(0.5, 0.5) }]).map((p) => p.nm), ['수진2']);
  const items = [{ title: '수진1구역 관리처분' }, { title: '수진2구역 정비' }, { title: '수진동 가로주택정비사업' }];
  assert.deepEqual(noticesOf(['수진1구역'], ['수진동'], items).map((x) => x.title), ['수진1구역 관리처분']);
  assert.deepEqual(noticesOf([], ['수진동'], items).map((x) => [x.title, x.same]), [['수진동 가로주택정비사업', false]]);
});
