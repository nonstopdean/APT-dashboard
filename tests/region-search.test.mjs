import test from 'node:test';
import assert from 'node:assert/strict';
import { REGION_GROUPS, SIDO_AGGREGATES } from '../lib/regions.js';
import { searchRegions } from '../lib/region-search.js';
import { parseSearchQuery } from '../lib/search-parse.js';
import { withNewName, oldSidoQuery } from '../lib/region-rename.js';

const find = (q) => searchRegions(REGION_GROUPS, SIDO_AGGREGATES, q).map((r) => r.code);
const parse = (q) => parseSearchQuery(q).region?.codes || null;
test('새 구 이름으로 찾기', () => {
  assert.deepEqual(['서해구', '검단구', '검단', '인천 서해구', '인천광역시 검단구'].map(find), Array(5).fill(['28260']));
  assert.deepEqual([find('영종'), find('제물포구'), find('인천 제물포')], [['28110'], ['28110', '28140'], ['28110', '28140']]);
  assert.deepEqual([find('전남광주통합특별시 동구'), find('전남광주 광산구'), find('전남광주 여수')], [['29110'], ['29200'], ['46130']]);
  assert.deepEqual(find('전남광주통합특별시').slice().sort(), ['29000', '46000']);
});
test('예전 이름은 그대로', () => {
  assert.equal(find('인천 서구')[0], '28260'); assert.deepEqual(find('강서구').sort(), ['11500', '26440']); assert.deepEqual(find('수정구'), ['41131']);
  assert.equal(searchRegions(REGION_GROUPS, SIDO_AGGREGATES, '검단구')[0].label, '인천 서구 (서해구·검단구)');
  assert.deepEqual([withNewName('41131', '성남시 수정구'), oldSidoQuery('광주 동구')], ['성남시 수정구', '광주 동구']);
});
test('위쪽 문장 검색', () => {
  assert.deepEqual([parse('검단구 84 8억 이하'), parse('인천 영종구'), parse('제물포구'), parse('전남광주 동구 84')], [['28260'], ['28110'], ['28110', '28140'], ['29110']]);
  const r = parseSearchQuery('해운대 84 8억 이하'); assert.deepEqual([r.region.codes, r.maxPriceEok, r.unitSize.value], [['26350'], 8, 'sqm84']);
});

test('표·제목 이름: 개편된 곳만 새 이름을 붙인다', async () => {
  const { withNewName } = await import('../lib/region-rename.js');
  assert.equal(withNewName('28260', '인천 서구'), '인천 서구 (서해구·검단구)');
  assert.equal(withNewName('29140', '광주 서구'), '광주 서구');
  assert.equal(withNewName(undefined, '이름'), '이름');
});

test('여러 시·도에 있는 이름만 시·도를 붙여 구분한다', async () => {
  const { uniqueRegionLabel: u, REGION_GROUPS } = await import('../lib/regions.js');
  assert.equal(u('11140'), '서울 중구');
  assert.equal(u('28110'), '인천 중구');
  assert.equal(u('11500'), '서울 강서구');
  assert.equal(u('26440'), '부산 강서구');
  assert.equal(u('11710'), '송파구');
  const all = REGION_GROUPS.flatMap((g) => g.items.map((x) => u(x.code)));
  assert.equal(new Set(all).size, all.length, '모든 지역 이름이 서로 달라야 한다');
});
