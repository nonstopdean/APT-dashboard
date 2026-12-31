import test from 'node:test'; import assert from 'node:assert/strict';
import { API_TOOLS, TOOL_LIST, checkInput, costOf, roundsOf, turnOf, echoContent, rankRegions, pickApartments, buyingCosts, runTool } from '../lib/ai-tools.js';
import { mdBlocks, mdInline } from '../lib/mini-md.js';

test('도구 모양: 이름 규칙, 필수 항목이 속성에 있음, 화면용 label은 안 보냄', () => {
  TOOL_LIST.forEach((t) => { assert.match(t.name, /^[a-z_]+$/); t.input_schema.required.forEach((k) => assert.ok(t.input_schema.properties[k])); });
  assert.ok(API_TOOLS.every((t) => !('label' in t) && t.description && t.input_schema.type === 'object'));
});
test('입력 검사', () => {
  assert.equal(checkInput('region_report', { code: '41131' }), null);
  assert.ok(checkInput('region_report', {})); assert.ok(checkInput('region_report', { code: '99999' })); assert.ok(checkInput('region_report', { code: 41131 }));
  assert.ok(checkInput('region_report', { code: '41131', x: 1 })); assert.ok(checkInput('region_ranking', { sort: 'best' })); assert.ok(checkInput('nope', {}));
  assert.ok(checkInput('region_report', { code: '41131&x=1' }));
});
test('요금: 100만 토큰당 4·20·5·0.2달러(백만분의 1달러)', () => {
  assert.equal(costOf({ input_tokens: 1000, output_tokens: 500, cache_creation_input_tokens: 2000, cache_read_input_tokens: 10000 }, 'claude-opus-5-6'), 4000 + 10000 + 10000 + 2000);
  assert.equal(costOf({ input_tokens: 1000, output_tokens: 0 }, 'claude-opus-4-8'), 5000);
});
const U = (c) => ({ role: 'user', content: c }); const A = (c) => ({ role: 'assistant', content: c });
const use = { type: 'tool_use', id: 'a', name: 'x', input: {} }; const res = { type: 'tool_result', tool_use_id: 'a', content: '' };
test('차례와 찾아본 횟수', () => {
  assert.equal(turnOf([U('q')]), 'model'); assert.equal(turnOf([U('q'), A([use])]), 'tools'); assert.equal(turnOf([U('q'), A([{ type: 'text', text: 'x' }])]), null);
  assert.equal(turnOf([A([use])]), null); assert.equal(turnOf([U('q'), U('q')]), null); assert.equal(turnOf([]), null); assert.equal(turnOf([{ role: 'system', content: 'x' }]), null);
  assert.equal(roundsOf([U('q'), A([use]), U([res]), A([{ type: 'text', text: 'x' }]), U([{ type: 'text', text: 'q2' }]), A([use]), U([res]), A([use]), U([res])]), 2);
});
test('대체 모델로 넘어간 답은 그 앞의 생각·도구 호출만 뺀다', () => {
  const c = [{ type: 'thinking' }, { type: 'text', text: 'a' }, use, { type: 'fallback' }, { type: 'thinking' }, { type: 'text', text: 'b' }];
  assert.deepEqual(echoContent(c).map((b) => b.type), ['text', 'fallback', 'thinking', 'text']); assert.equal(echoContent(c.slice(0, 3)).length, 3);
});
test('지역 순위: 정렬·상한·규제 제외', () => {
  const w = { weekDesc: 'd', report: { all: [['경기>경부1권>성남시>수정구', 3], ['경기>군포시', 2], ['경기>경부1권>수원시>권선구', 1]].map(([full, x]) => ({ full, name: full.split('>').pop(), depth: full.split('>').length, leaf: true, wow: x, chg13: -x })) } };
  const p = { ym: '202610', items: { 41131: { v: 111324 }, 41410: { v: 50000 }, 41113: { v: 45000 } } };
  assert.deepEqual(rankRegions({ sort: 'week' }, w, p).regions.map((r) => r.code), ['41131', '41410', '41113']);
  assert.deepEqual(rankRegions({ sort: 'weeks13', not_regulated: true }, w, p).regions.map((r) => r.code), ['41113', '41410']);
  assert.deepEqual(rankRegions({ sort: 'price_low', max_avg_eok: 5, sido: '경기도', limit: 1 }, w, p).regions.map((r) => [r.code, r.avg_eok]), [['41113', 4.5]]);
});
test('예산에 맞는 단지: 면적별로 묶고 중간값으로 거른다', () => {
  const t = (apt, amount, area, day, buildYear = 2010) => ({ apt, dong: '신흥동', amount, area, year: '2026', month: '11', day, floor: '3', buildYear });
  const d = { data: { a: [t('가', 70000, 84.9, '1'), t('가', 74000, 84.6, '9'), t('가', 50000, 59.9, '2'), t('나', 90000, 84, '1'), t('다', 60000, 84, '3', 1990)] }, failed: ['x'] };
  const r = pickApartments(d, { code: '41131', max_eok: 8, min_area: 80, built_after: 2000 });
  assert.deepEqual([r.matched, r.list[0].apt, r.list[0].median_eok, r.list[0].last_eok, r.list[0].last_date, r.missing_months], [1, '가', 7.2, 7.4, 20261109, 1]);
  assert.equal(pickApartments(d, { code: '41131', name: '나' }).matched, 1);
});
test('대출·세금: 수정구 5억 빌라(v344·345·347에서 확인한 값)', () => {
  const q = { code: '41131', price_eok: 5, kind: 'villa', area: 45, owned: 0 };
  const a = buyingCosts(q); // 한도 2억, 취득세 550만, 중개비 220만 → 현금 5−2+0.077
  assert.deepEqual([a.loan_limit_eok, a.acquisition_tax_man, a.broker_fee_max_man, a.cash_needed_eok], [2, 550, 220, 3.08]);
  const b = buyingCosts({ ...q, first: true, income_man: 6000, rate: 5 });
  assert.deepEqual([b.loan_limit_eok, b.acquisition_tax_man, b.dsr_checked], [2.72, 220, true]);
  const c = buyingCosts({ ...q, owned: 1 }); assert.deepEqual([c.loan_limit_eok, c.acquisition_tax_man], [0, 4200]);
  assert.equal(buyingCosts({ ...q, loan_eok: 1, rate: 5 }).monthly_payment_man, 54);
});
test('도구 실행: 못 받으면 오류로 알린다, 지역 찾기', async () => {
  assert.ok((await runTool('region_report', { code: '41131' }, async () => null)).error);
  assert.equal((await runTool('find_region', { query: '수정구' }, null)).regions[0].code, '41131');
});
test('마크다운: 표·목록·굵게·주소, HTML은 글자 그대로', () => {
  assert.deepEqual(mdBlocks('# 제목\n첫 줄\n둘째\n\n- 가\n1. 나\n| a | b |\n|---|---|\n| 1 | 2 |').map((b) => b.k), ['h', 'p', 'li', 'li', 'table']);
  assert.deepEqual(mdInline('**굵게** 그리고 https://a.kr/x'), [{ t: '굵게', b: true }, { t: ' 그리고 ' }, { t: 'https://a.kr/x', href: 'https://a.kr/x' }]);
  assert.deepEqual(mdInline('<b>x</b> [a](javascript:1)'), [{ t: '<b>x</b> [a](javascript:1)' }]);
});
