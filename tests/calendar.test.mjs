import test from 'node:test';
import assert from 'node:assert/strict';
import { googleUrl, icsOf } from '../lib/calendar.js';

const DAY = { uid: '수원지방법원|2026타경77|1', title: '경매 매각기일: 산본동', note: '최저가 3.88억, 감정가 5.55억\n사건 2026타경77', day: '20270131' };
const END = { uid: '2026-1', title: '공매 마감', note: 'a;b', end: '202701200500' };
const NOW = Date.UTC(2027, 0, 2, 1, 0, 0);
const unfold = (s) => s.replace(/\r\n /g, '');

test('하루 종일 일정: 다음 날이 끝(월말 넘김)', () => {
  const s = unfold(icsOf(DAY, NOW));
  assert.match(s, /DTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201\r\n/);
  assert.match(s, /DTSTAMP:20270102T010000Z/);
  assert.match(s, /DESCRIPTION:최저가 3\.88억\\, 감정가 5\.55억\\n사건 2026타경77\r\n/);
  assert.deepEqual(s.match(/TRIGGER:.*/g).map((x) => x.trim()), ['TRIGGER:-P2DT15H', 'TRIGGER:-PT15H']);
  assert.equal(new URL(googleUrl(DAY)).searchParams.get('dates'), '20270131/20270201');
});
test('마감 시각: 한국 시각을 세계시로, 마감 1시간 전부터', () => {
  const s = unfold(icsOf(END, NOW)); // 1/20 05:00 KST = 1/19 20:00Z
  assert.match(s, /DTSTART:20270119T190000Z\r\nDTEND:20270119T200000Z\r\n/);
  assert.match(s, /DESCRIPTION:a\\;b\r\n/);
  assert.equal(s.match(/TRIGGER/g).length, 3);
  const u = new URL(googleUrl(END));
  assert.equal(u.searchParams.get('dates'), '20270119T190000Z/20270119T200000Z');
  assert.equal(u.searchParams.get('text'), '공매 마감');
});
test('줄은 75바이트까지, 줄바꿈은 CRLF, 이어 붙이면 원래 글', () => {
  const e = { ...DAY, title: '가나다😀'.repeat(20) };
  const s = icsOf(e, NOW);
  for (const l of s.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l);
  assert.ok(!/[^\r]\n/.test(s));
  assert.ok(unfold(s).includes(`SUMMARY:${e.title}\r\n`));
  assert.ok(!s.includes('�'));
});
