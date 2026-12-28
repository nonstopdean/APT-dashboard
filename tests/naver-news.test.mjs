import test from 'node:test';
import assert from 'node:assert/strict';
import { plainText, cleanQuery, parseNews, kstLabel } from '../lib/naver-news.js';

test('글자 풀기', () => {
  assert.equal(plainText('<b>신흥</b>3구역 &quot;이주&quot; &amp; &#39;철거&#39; &#x41;'), '신흥3구역 "이주" & \'철거\' A');
  assert.equal(plainText('&amp;lt;'), '&lt;');
  assert.equal(plainText(null), '');
});

test('검색어 정리', () => {
  assert.equal(cleanQuery('  성남\n 재개발 '), '성남 재개발');
  assert.equal(cleanQuery('   '), null);
  assert.equal(cleanQuery('가'.repeat(51)), null);
});

test('응답: 순서·주소 그대로, 위험한 주소는 뺌', () => {
  const p = parseNews({ total: 2, items: [
    { title: 'B', description: 'b', link: 'https://n.news.naver.com/a?x=1&y=2', originallink: 'https://z.kr/1', pubDate: 'Mon, 28 Dec 2026 22:50:00 +0900' },
    { title: 'A', description: 'a', link: 'javascript:alert(1)', originallink: 'http://z.kr/2', pubDate: 'x' },
  ] });
  assert.deepEqual(p.items.map((i) => [i.title, i.url]), [['B', 'https://n.news.naver.com/a?x=1&y=2'], ['A', 'http://z.kr/2']]);
  assert.equal(kstLabel(p.items[0].at), '12.28 22:50');
  assert.equal(p.items[1].at, null);
  assert.deepEqual(parseNews({ errorCode: 'x' }), { error: 'BAD_RESPONSE' });
});
