// v384: 경·공매 날짜를 폰 달력에 넣기(알림 대신). 화면 요소 없는 순수 함수.
// 일정 하나 = { uid, title, note, day: 'YYYYMMDD' }(하루 종일) 또는 { uid, title, note, end: 'YYYYMMDDHHMM' }(한국 시각 마감, 1시간 전부터)
// 개인 메모는 넣지 않는다(구글 달력 링크를 누르면 내용이 구글로 간다).

const Z = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, '');
const kstMs = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10) - 9, +s.slice(10, 12));
const nextDay = (d) => Z(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + 1)).slice(0, 8);
const range = (e) => (e.day ? [e.day, nextDay(e.day)] : [Z(kstMs(e.end) - 3600e3), Z(kstMs(e.end))]);

export function googleUrl(e) {
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: e.title, details: e.note, dates: range(e).join('/') })}`;
}

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);
// 한 줄은 75바이트까지(RFC 5545). 글자 중간을 자르지 않는다
function fold(line) {
  const out = []; let cur = ''; let n = 0; const enc = new TextEncoder();
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > 75) { out.push(cur); cur = ' '; n = 1; }
    cur += ch; n += b;
  }
  return [...out, cur].join('\r\n');
}
// 하루 종일 일정은 3일 전·하루 전 아침 9시, 마감 시각이 있으면 3일 전·하루 전·3시간 전(마감 기준)에 알린다
export function icsOf(e, now) {
  const [a, b] = range(e);
  const alarms = e.day ? ['-P2DT15H', '-PT15H'] : ['-P2DT23H', '-PT23H', '-PT2H'];
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dogaengnono//sale//KO', 'BEGIN:VEVENT',
    `UID:${encodeURIComponent(e.uid)}@dogaengnono`, `DTSTAMP:${Z(now)}`,
    ...(e.day ? [`DTSTART;VALUE=DATE:${a}`, `DTEND;VALUE=DATE:${b}`] : [`DTSTART:${a}`, `DTEND:${b}`]),
    `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.note)}`,
    ...alarms.flatMap((t) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:${t}`, 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
}
