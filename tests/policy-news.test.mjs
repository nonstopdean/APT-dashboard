import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normDate, classify, parseMolitList, parseMofeRss, parseFscList, parseSeongnamList, tagItems, mergeItems, pickItems,
} from '../lib/policy-news.js';

// v325: 표본은 실제 페이지(2026-12-21) 구조를 줄인 것.
test('normDate: 여러 날짜 형식', () => {
  assert.equal(normDate('2026-12-21'), '2026-12-21');
  assert.equal(normDate(' 2026.12.1'), '2026-12-01');
  assert.equal(normDate('Mon, 21 Dec 2026 08:36:18 +0900'), '2026-12-21');
  assert.equal(normDate('2026-12-21 00:00:00.0'), '2026-12-21');
  assert.equal(normDate('등록일'), null);
});

test('classify: 낱말 꼬리표·관심 낱말, 성남 고시·국토부 분야 보완, 무관한 것 제외', () => {
  assert.deepEqual(classify('가계대출 DSR 3단계 시행').tags, ['대출']);
  assert.deepEqual(classify('신흥3 재개발 정비사업 사업시행자 변경 지정 고시', { source: 'seongnam' }).watch, ['신흥', '사업시행']);
  assert.deepEqual(classify('소하천정비종합계획의 (변경)고시', { source: 'seongnam' }).tags, []);
  assert.deepEqual(classify('2026년 공동주택 우수관리단지 선정', { source: 'molit', field: '주택토지' }).tags, ['기타 주택']);
  assert.deepEqual(classify('[차관동정] 새만금 투자', { source: 'molit', field: '국토도시' }).tags, []);
  assert.deepEqual(classify('디지털자산 과세 민관합동 워킹그룹 출범', { source: 'mofe' }).tags, []);
});

test('출처별 읽기', () => {
  const molit = parseMolitList(`<table><tbody><tr><td class="bd_num">850</td><td class="bd_title"><a href="dtl.jsp?lcmspage=2&amp;id=95092772" class=""> ’27년 1기 신도시 특별정비구역 지정 가능물량 대폭 확대 </a></td><td class="bd_field">국토도시</td><td class="bd_date">2026-12-21</td></tr><tr><th>제목</th></tr></tbody></table>`);
  assert.deepEqual(molit, [{ source: 'molit', id: 'molit:95092772', title: '’27년 1기 신도시 특별정비구역 지정 가능물량 대폭 확대', date: '2026-12-21', field: '국토도시', url: 'https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=95092772' }]);
  const mofe = parseMofeRss(`<rss><item><title><![CDATA[2027년 세법 개정 후속 시행령 개정안]]></title><link><![CDATA[http://mofe.go.kr/nw/nes/detailNesDtaView.do?searchBbsId=MOSFBBS_000000000028&menuNo=4010100&searchNttId=MOSF_000000000080275]]></link><pubDate>2026-12-21 00:00:00.0</pubDate></item></rss>`);
  assert.equal(mofe[0].id, 'mofe:MOSF_000000000080275');
  assert.ok(mofe[0].url.startsWith('https://mofe.go.kr/'));
  const fsc = parseFscList(`<div class="inner"><div class="count">15556</div><div class="subject"><a href="/no010101/88433?srchCtgry=" title="x" class="new">가계부채 관리방안<span class="newbbs-span">. 금일</span></a></div><div class="info"><span>담당부서 : 금융정책과</span></div><div class="day">2026-12-21</div></div>`);
  assert.deepEqual(fsc, [{ source: 'fsc', id: 'fsc:88433', title: '가계부채 관리방안', date: '2026-12-21', dept: '금융정책과', url: 'https://www.fsc.go.kr/no010101/88433' }]);
  const sn = parseSeongnamList(`<thead><tr><th>번호</th></tr></thead><tbody><tr><td><strong class="mobile-tit">번호</strong>173</td><td><strong class="mobile-tit">고시공고번호</strong>성남시 고시 제2026-325호</td><td class="text-left"><strong class="mobile-tit">제목</strong><a href="javascript:void();" onclick="javascript:f_view('156987'); return false;">신흥1 관리처분계획 인가 고시</a></td><td><strong class="mobile-tit">담당부서</strong>도시정비과</td><td><strong class="mobile-tit">등록일</strong> 2026.12.21</td><td></td></tr></tbody>`);
  assert.deepEqual(sn, [{ source: 'seongnam', id: 'seongnam:156987', title: '신흥1 관리처분계획 인가 고시', date: '2026-12-21', no: '성남시 고시 제2026-325호', dept: '도시정비과', url: 'https://www.seongnam.go.kr/pm010301/156987' }]);
  const tagged = tagItems([...molit, ...mofe, ...fsc, ...sn]);
  assert.deepEqual(tagged.map((x) => x.tags), [['공급·정비'], ['세제'], ['대출'], ['공급·정비']]);
});

test('mergeItems·pickItems: 처음 본 시각 유지, 기간·꼬리표 거르기, 같은 날 관심 낱말 먼저', () => {
  const a = { id: 'x:1', source: 'molit', title: '주택공급 확대', date: '2026-12-20', tags: ['공급·정비'], watch: [] };
  const b = { id: 'x:2', source: 'seongnam', title: '신흥1 관리처분', date: '2026-12-20', tags: ['공급·정비'], watch: ['신흥', '관리처분'] };
  const c = { id: 'x:3', source: 'fsc', title: 'LTV 조정', date: '2026-12-01', tags: ['대출'], watch: ['LTV'] };
  const m1 = mergeItems([], [a], { now: 'T1' });
  const m2 = mergeItems(m1, [a, b, c], { now: 'T2' });
  assert.equal(m2.find((x) => x.id === 'x:1').seen, 'T1');
  assert.equal(m2.find((x) => x.id === 'x:2').seen, 'T2');
  const p = pickItems(m2, { today: '2026-12-21', days: 14 });
  assert.deepEqual(p.map((x) => x.id), ['x:2', 'x:1']); // 12-01은 14일 밖, 같은 날은 ★ 먼저
  assert.deepEqual(pickItems(m2, { today: '2026-12-21', days: 30, tag: '대출' }).map((x) => x.id), ['x:3']);
});
