// v358: AI 답의 간단한 마크다운을 화면용 조각으로 나눈다(제목·목록·표·문단). HTML은 만들지 않는다 — 글자는 React가 그대로 그린다.
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
export function mdBlocks(text) {
  const out = []; const lines = String(text || '').split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i]; let m;
    if (!l.trim() || /^\s*([-*_])\1{2,}\s*$/.test(l)) out.push(null);
    else if ((m = l.match(/^\s*#{1,6}\s+(.*)$/))) out.push({ k: 'h', t: m[1] });
    else if (l.trim().startsWith('|') && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] || '') && (lines[i + 1] || '').includes('-')) {
      const b = { k: 'table', head: cells(l), rows: [] }; i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) { b.rows.push(cells(lines[i])); i += 1; }
      i -= 1; out.push(b);
    } else if ((m = l.match(/^(\s*)([-*•]|\d+[.)])\s+(.*)$/))) out.push({ k: 'li', n: /\d/.test(m[2]) ? m[2].replace(')', '.') : null, deep: m[1].length >= 2, t: m[3] });
    else {
      const p = out[out.length - 1];
      if (p?.k === 'p') p.t += `\n${l}`; else out.push({ k: 'p', t: l });
    }
  }
  return out.filter(Boolean);
}
// 한 줄 안: 굵은 글씨와 https 주소만 → [{ t, b?, href? }]
export function mdInline(text) {
  const out = []; const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)|(https:\/\/[^\s)<>\]]+)/g; let at = 0; let m;
  while ((m = re.exec(text))) {
    if (m.index > at) out.push({ t: text.slice(at, m.index) });
    out.push(m[1] ? { t: m[1], b: true } : m[2] ? { t: m[2], href: m[3] } : { t: m[4], href: m[4] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ t: text.slice(at) });
  return out;
}
