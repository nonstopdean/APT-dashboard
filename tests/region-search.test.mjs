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
