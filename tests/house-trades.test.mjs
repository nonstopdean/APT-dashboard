import test from 'node:test';
import assert from 'node:assert/strict';
import { parseItemsXml, normalizeHouse, summarizeHouse, perPyeong } from '../lib/house-trades.js';

const item = (o) => `<item>${Object.entries(o).map(([k, v]) => `<${k}>${v}</${k}>`).join('')}</item>`;
const ok = (items) => `<response><header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header><body><items>${items.join('')}</items><totalCount>${items.length}</totalCount></body></response>`;

test('단독·다가구: 대지 평당가 중간값, 직거래·해제 제외', () => {
  const xml = ok([
    item({ dealAmount: '66,115', dealYear: 2026, dealMonth: 11, dealDay: 5, umdNm: '신흥동', plottageAr: 100, dealingGbn: '중개거래' }),
    item({ dealAmount: '33,000', dealYear: 2026, dealMonth: 10, dealDay: 20, umdNm: '신흥동', plottageAr: 50, dealingGbn: '중개거래' }),
    item({ dealAmount: '50,000', dealYear: 2026, dealMonth: 9, dealDay: 1, umdNm: '수진동', plottageAr: 80, dealingGbn: '직거래' }),
    item({ dealAmount: '40,000', dealYear: 2026, dealMonth: 9, dealDay: 2, umdNm: '수진동', plottageAr: 80, cdealType: 'O' }),
  ]);
  const p = parseItemsXml(xml);
  assert.equal(p.totalCount, 4);
  const s = summarizeHouse(p.items.map((x) => normalizeHouse(x, 'detached')));
  assert.equal(s.n, 2);
  assert.equal(s.excluded, 2);
  assert.equal(s.medAmount, 49557.5);
  // 66115/(100/3.305785)=2185.62, 33000/(50/3.305785)=2181.82 → 중간값 2183.72
  assert.ok(Math.abs(s.medPy - 2183.72) < 0.01);
  assert.deepEqual(s.recent.map((r) => r.date), ['20261105', '20261020']);
});

test('오류 응답은 코드만, 지분 토지는 평당가 없음', () => {
  assert.deepEqual(parseItemsXml('<OpenAPI_ServiceResponse><cmmMsgHeader><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>'), { error: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR' });
  const land = normalizeHouse({ dealAmount: '10,000', dealYear: '2026', dealMonth: '1', dealDay: '3', umdNm: '태평동', dealArea: '33.05785', shareDealingType: '지분' }, 'land');
  assert.equal(land.share, true);
  assert.equal(perPyeong(land), null);
});
