import test from 'node:test';
import assert from 'node:assert/strict';
import { lotOfName, jibunOfPnu, regionOfOnbid, onbidUrl, codesOf, groupOnbid, readOnbid, collectOnbid, pickOnbid } from '../lib/onbid.js';
import { REGION_GROUPS as G } from '../lib/regions.js';

const row = (o) => ({
  cltrMngNo: 'A-1', onbidCltrno: '11', onbidPbancNo: '22', pbctNo: '33', pbctCdtnNo: '44', dspsMthodCd: '0001', pbctStatCd: '0001', pvctTrgtYn: 'N',
  cltrUsgMclsCtgrId: '10200', cltrUsgSclsCtgrNm: '다세대주택', onbidCltrNm: '경기도 성남시 수정구 태평동 3740-9 201호', lctnSdnm: '경기도', lctnSggnm: '성남시 수정구', lctnEmdNm: '태평동',
  ltnoPnu: '4113110200137400009', apslEvlAmt: '300000000', lowstBidPrcIndctCont: '240000000', cltrBidBgngDt: '202701111000', cltrBidEndDt: '202701131700', usbdNft: '2', alcYn: 'N', landSqms: '22.5', bldSqms: '41.2', ...o,
});
const NOW = '202701020900';

test('지번과 지역', () => {
  assert.equal(jibunOfPnu('4113110200137400009'), '3740-9');
  assert.equal(jibunOfPnu('4113110200200120000'), '산 12');
  assert.equal(jibunOfPnu('41131'), '');
  assert.equal(regionOfOnbid(G, '경기도', '성남시 수정구', '태평동').code, '41131');
  assert.equal(regionOfOnbid(G, '경기도', '수정구', '태평동').code, '41131');
  assert.equal(regionOfOnbid(G, '경기도', '성남시', '태평동').code, '41130');
  assert.equal(regionOfOnbid(G, '경기도', '성남시', '태평동', '4113110200137400009').code, '41131');
  const gg = G.find((x) => x.sido === '경기도').items;
  assert.deepEqual(codesOf(gg, '41130').sort(), ['41130', '41131', '41133', '41135']);
  assert.deepEqual(codesOf(gg, '41131'), ['41131']); assert.equal(codesOf(gg, ''), null);
  assert.equal(regionOfOnbid(G, '경기도', '', ''), null);
  assert.equal(regionOfOnbid(G, '인천광역시', '서해구', '신현동').code, '28260');
  assert.equal(regionOfOnbid(G, '전남광주통합특별시', '동구', '월남동').code, '29110');
  assert.equal(regionOfOnbid(G, '부산광역시', '강서구', '명지동').code, '26440');
});
test('회차를 한 물건으로 묶는다', () => {
  const out = groupOnbid([
    row({ pbctCdtnNo: '46', lowstBidPrcIndctCont: '180000000', cltrBidBgngDt: '202701251000', cltrBidEndDt: '202701271700' }),
    row({}), row({}),
    row({ pbctCdtnNo: '43', lowstBidPrcIndctCont: '270000000', cltrBidEndDt: '202701011700' }), // 이미 마감
    row({ cltrMngNo: 'B', pbctStatCd: '0003' }), row({ cltrMngNo: 'C', cltrUsgMclsCtgrId: '10400' }),
    row({ cltrMngNo: 'D', lowstBidPrcIndctCont: '비공개', cltrBidBgngDt: '299901021000', cltrBidEndDt: '299901021000' }),
    row({ cltrMngNo: 'E', pvctTrgtYn: 'Y', pbctStatCd: '0009', cltrBidEndDt: '202601011700' }),
  ], G, NOW);
  assert.deepEqual(out.map((x) => x.id), ['A-1', 'D', 'E']);
  const a = out[0];
  assert.deepEqual([a.min, a.eval, a.rate, a.to, a.later, a.code, a.jibun, a.fails], [24000, 30000, 80, '202701131700', [{ to: '202701271700', min: 18000 }], '41131', '3740-9', 2]);
  assert.match(a.url, /onbidCltrno=11&onbidPbancNo=22&pbctNo=33&pbctCdtnNo=44$/);
  assert.deepEqual([out[1].min, out[1].rate, out[1].to], [null, null, '']);
  assert.equal(out[2].direct, true);
  assert.equal(onbidUrl(row({ pbctNo: '' })), '');
});
test('실제 이름에서 지번과 지분 읽기', () => {
  const j = (n, e) => { const x = lotOfName(n, e); return [x.ri, x.jibun].join('|'); };
  assert.equal(j('경기도 의정부시 가능동 356-6 스마트시티 제3층 제301호', '가능동'), '|356-6');
  assert.equal(j('경기도 광명시 소하동 930 1402호 아파트', '소하동'), '|930');
  assert.equal(j('경기도 화성시 남양읍 활초리 353-38번지 301호 다세대주택', '남양읍'), '활초리|353-38');
  assert.equal(j('경기도 용인시 기흥구 고매동 377-13(두진노블하우스) 902호 아파트', '고매동'), '|377-13');
  assert.equal(j('경기도 양주시 백석읍 오산리 산 27-6 외1필지 다세대주택', '백석읍'), '오산리|산 27-6');
  assert.equal(j('서울특별시 중랑구 중화동 301-77외1 제3층', '중화동'), '|301-77');
  assert.equal(j('경기도 성남시 중원구 갈현동 101동 202호', '갈현동'), '|');
  assert.equal(j('경주시 황성동537-2, 대흥그린파크 에이동 413호 아파트', '황성동'), '|537-2');
  assert.equal(j('경상북도 경주시 충효구획1길 53(충효동) 경주웰라움더테라스 제101동', '충효동'), '|');
  assert.equal(j('아파트 한 채', '갈현동'), '|');
  const s = (onbidCltrNm) => groupOnbid([row({ onbidCltrNm })], G, NOW)[0].share;
  assert.equal(s('갈현동 259-2 외 3필지 및 리치하우스(지분 1/2)'), true);
  assert.equal(s('동백동 73-260 토지 및 건물(도로지분 포함) 단독주택'), false);
});
test('거르기와 정렬', () => {
  const L = [{ id: '1', use: '10200', code: '41131', min: 30000, rate: 50, to: '202701100000', share: false, fails: 1 }, { id: '2', use: '10200', code: '41133', min: 10000, rate: 90, to: '202701050000', share: true, fails: 0 }, { id: '3', use: '10200', code: '41133', min: null, rate: null, to: '', share: false, fails: 0 }, { id: '4', use: '10100', code: '41131', min: 1, rate: 1, to: '1', share: false, fails: 0 }];
  const ids = (o) => pickOnbid(L, o).map((x) => x.id).join('');
  assert.equal(ids({}), '13'); assert.equal(ids({ noShare: false }), '213');
  assert.equal(ids({ noShare: false, sort: 'rate' }), '123'); assert.equal(ids({ noShare: false, max: 20000 }), '2');
  assert.equal(ids({ onlyFailed: true }), '1'); assert.equal(ids({ codes: ['41133'] }), '3');
});
test('응답 읽기: 오류는 코드만', async () => {
  assert.equal(readOnbid(403, 'Forbidden').error, 'NOT_APPLIED');
  assert.equal(readOnbid(400, JSON.stringify({ OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'NO_OPENAPI_SERVICE_ERROR' } } })).error, 'HTTP_400');
  assert.equal(readOnbid(200, '{"header":{"resultCode":"99"},"body":{}}').error, 'RC_99');
  assert.deepEqual(readOnbid(200, '{"header":{"resultCode":"03"}}'), { items: [], total: 0 });
  assert.equal(readOnbid(200, '{"response":{"header":{"resultCode":"00"},"body":{"items":{"item":{"a":1}},"totalCount":1}}}').items.length, 1);
  assert.deepEqual(readOnbid(200, '{"result":{"resultCode":"03","resultMsg":"NODATA_ERROR"}}'), { items: [], total: 0 });
  assert.equal((await collectOnbid(async () => ({ status: 504, text: '' }), ['가'])).error, 'HTTP_504');
  const asked = [];
  const get = async (p) => { asked.push([p.lctnSdnm, p.pvctTrgtYn, p.pageNo].join()); const n = p.lctnSdnm === '새이름' ? 0 : p.pvctTrgtYn === 'N' ? 5 : 1; const items = Array.from({ length: n }, (_, i) => ({ i })).slice((p.pageNo - 1) * 2, p.pageNo * 2); return { status: 200, text: JSON.stringify({ header: { resultCode: '00' }, body: { items: { item: items }, totalCount: n } }) }; };
  const r = await collectOnbid(get, ['새이름', '옛이름'], { size: 2 });
  assert.deepEqual([r.items.length, r.cut, asked.length], [6, false, 6]);
  assert.deepEqual((await collectOnbid(get, ['옛이름'], { size: 2, maxPages: 2 })).cut, true);
});

test('지역에 나온 집 수: 지분·다른 용도·다른 지역은 빼고, 시를 고르면 구까지', async () => {
  const { countHere } = await import('../lib/onbid.js');
  const R = [{ code: '41130', name: '성남시' }, { code: '41131', name: '성남시 수정구' }, { code: '41135', name: '성남시 분당구' }];
  const x = (id, code, o) => ({ id, code, use: '10200', direct: false, share: false, min: 1, ...o });
  const L = [x('1', '41131'), x('2', '41131', { direct: true }), x('3', '41131', { share: true }), x('4', '41135'), x('5', '41131', { use: '10300' }), x('6', null)];
  assert.deepEqual(countHere(L, R, '41131'), { bid: 1, direct: 1 }); assert.deepEqual(countHere(L, R, '41130'), { bid: 2, direct: 1 }); assert.deepEqual(countHere(L, R, '99999'), { bid: 0, direct: 0 });
});
