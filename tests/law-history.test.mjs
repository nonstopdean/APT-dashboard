import test from 'node:test';
import assert from 'node:assert/strict';
import { LAW_LIST, parseHistory, keepSince, splitLaws, daysUntil, parseReason, groupByDay, markHome } from '../lib/law-history.js';

// 2026-12-29에 받은 실제 화면(주택법)의 모양을 줄인 것
const li = (seq, ef, tail) => `<li style="width:auto"><a href="javascript:void(0); " onclick="lsViewLsHst2('${seq}', '20260908', '1', '1', 'N', '0');return false;"><b>1. <img src="x.svg" alt="앞으로 시행될 법령" /> 주택법</b><br />
  <div class="subtit1_1">
   [시행${ef}] [${tail}]
  </div></a></li>`;
const HTML = li('289383', '2027. 9. 9.', '법률 제21901호 2026. 9. 8., 타법개정') + li('289171', '2027. 3. 9.', '법률 제21902호 2026. 9. 8., 일부개정')
  + li('289171', '2026. 9. 8.', '법률 제21902호 2026. 9. 8., 일부개정') + li('100', '2024. 7. 17.', '대통령령 제20048호, 2024. 1. 16., 전부개정');

test('연혁 읽기: 같은 공포라도 시행일이 다르면 따로, 한 자리 월·일은 두 자리로', () => {
  const r = parseHistory(HTML);
  assert.equal(r.length, 4);
  assert.deepEqual(r[1], { seq: '289171', ef: '20270309', anc: '20260908', kind: '법률', no: '21902', rev: '일부개정' });
  assert.deepEqual([r[3].kind, r[3].rev, r[3].anc], ['대통령령', '전부개정', '20240116']);
  const cut = parseHistory(li('269615', '2028. 1. 1.', '국토교통부... 제1461호 2025. 2. 27., 일부개정'));
  assert.deepEqual([cut.length, cut[0].kind, cut[0].no], [1, '국토교통부', '1461']); // 긴 부처 이름은 화면에서 줄여 나온다
  assert.deepEqual(parseHistory('<html>점검 중</html>'), []);
  assert.equal(keepSince(r, '20260101').length, 3);
});

test('곧 시행(가까운 순)과 시행됨(최근 순): 오늘 시행분은 시행됨, 다른 법 때문에 바뀐 것은 표시', () => {
  const id = LAW_LIST[0].id;
  const byId = { [id]: { rows: parseHistory(HTML) } };
  const a = splitLaws(byId, { today: '20261229', since: '20251229' });
  assert.deepEqual(a.upcoming.map((x) => [x.ef, x.by]), [['20270309', false], ['20270909', true]]);
  assert.deepEqual(a.recent.map((x) => x.ef), ['20260908']);
  assert.equal(splitLaws(byId, { today: '20270309', since: '20260309' }).recent[0].ef, '20270309');
  assert.equal(daysUntil('20270101', '20261229'), 3);
});

test('개정이유: 이유와 주요내용만, 개정문·버튼 글자는 빼고 줄을 나눈다', () => {
  const h = '<script>【제정·개정이유】가짜</script><h3>【제정·개정이유】</h3><a>제정·개정문보기</a> <a>전체 제정·개정이유보기</a><p>[일부개정]</p><p>◇ 개정이유<br/> 조합원 &quot;보호&quot;를\n 위함.</p><p>◇ 주요내용<br>가. 하나<br>나. 둘</p>&lt;법제처 제공&gt;<h3>【제정·개정문】</h3><p>제2조 중</p>';
  assert.deepEqual(parseReason(h), ['[일부개정]', '◇ 개정이유', '조합원 "보호"를 위함.', '◇ 주요내용', '가. 하나', '나. 둘']);
  assert.deepEqual(parseReason('<p>없음</p>'), []);
  assert.equal(parseReason(h, 20).at(-1).startsWith('…'), true);
});

test('같은 법·같은 시행일은 한 줄, 안에서는 최근 공포 순', () => {
  const r = (law, ef, anc, no) => ({ law, ef, anc, no, name: law, group: '세금' });
  const g = groupByDay([r('a', '20270101', '20201229', '9'), r('a', '20270101', '20261222', '22151'), r('b', '20270101', '20261222', '1'), r('a', '20280101', '20261222', '22151')]);
  assert.deepEqual(g.map((x) => [x.key, x.items.map((i) => i.anc)]), [['a|20270101', ['20261222', '20201229']], ['b|20270101', ['20261222']], ['a|20280101', ['20261222']]]);
});

test('부동산 대목 표시: 항목 제목이 정하고 아래 줄이 따른다', () => {
  const L = ['◇ 개정이유', '주택 시장…', '◇ 주요내용', '가. 출산 지원', '1) 주택과 무관', '타. 다주택자 양도소득세', '1) 100분의 5', '파. 전자신고'];
  assert.deepEqual(markHome(L).map((x) => x.on), [false, false, false, false, false, true, true, false]);
});

test('법령 목록: 번호 6자리, 중복 없음', () => {
  assert.ok(LAW_LIST.length >= 20);
  assert.equal(new Set(LAW_LIST.map((l) => l.id)).size, LAW_LIST.length);
  LAW_LIST.forEach((l) => { assert.match(l.id, /^\d{6}$/); assert.ok(['정비', '거래', '세금'].includes(l.group)); });
});
