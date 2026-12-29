// v342: 부동산·세금 법령의 개정 연혁(국가법령정보센터 공개 화면, 키 없음). 순수 함수만, 다른 lib를 import하지 않는다.
// id = 법령 번호(lsId). 법이 개정돼도 바뀌지 않는다.
export const LAW_LIST = [
  { id: '014554', name: '노후계획도시 정비 및 지원에 관한 특별법', group: '정비' },
  { id: '014643', name: '노후계획도시 정비 및 지원에 관한 특별법 시행령', group: '정비' },
  { id: '009410', name: '도시 및 주거환경정비법', group: '정비' },
  { id: '009524', name: '도시 및 주거환경정비법 시행규칙', group: '정비' },
  { id: '009521', name: '도시 및 주거환경정비법 시행령', group: '정비' },
  { id: '010088', name: '도시재정비 촉진을 위한 특별법', group: '정비' },
  { id: '010234', name: '도시재정비 촉진을 위한 특별법 시행령', group: '정비' },
  { id: '012805', name: '빈집 및 소규모주택 정비에 관한 특례법', group: '정비' },
  { id: '013079', name: '빈집 및 소규모주택 정비에 관한 특례법 시행령', group: '정비' },
  { id: '010209', name: '재건축초과이익 환수에 관한 법률', group: '정비' },
  { id: '010291', name: '재건축초과이익 환수에 관한 법률 시행령', group: '정비' },
  { id: '012480', name: '부동산 거래신고 등에 관한 법률', group: '거래' },
  { id: '012790', name: '부동산 거래신고 등에 관한 법률 시행령', group: '거래' },
  { id: '008243', name: '주택공급에 관한 규칙', group: '거래' },
  { id: '001809', name: '주택법', group: '거래' },
  { id: '004949', name: '주택법 시행령', group: '거래' },
  { id: '001248', name: '주택임대차보호법', group: '거래' },
  { id: '004950', name: '주택임대차보호법 시행령', group: '거래' },
  { id: '001565', name: '소득세법', group: '세금' },
  { id: '003956', name: '소득세법 시행령', group: '세금' },
  { id: '009873', name: '종합부동산세법', group: '세금' },
  { id: '009968', name: '종합부동산세법 시행령', group: '세금' },
  { id: '001649', name: '지방세법', group: '세금' },
  { id: '005077', name: '지방세법 시행령', group: '세금' },
  { id: '011178', name: '지방세특례제한법', group: '세금' },
  { id: '011278', name: '지방세특례제한법 시행령', group: '세금' },
];

const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const ymd = (y, m, d) => `${y}${String(m).padStart(2, '0')}${String(d).padStart(2, '0')}`;

// 연혁 목록 화면 → [{ seq, ef: 시행일, anc: 공포일, kind: 법률·대통령령…, no, rev: 일부개정·타법개정… }] (화면 순서 = 시행일 최신순)
export function parseHistory(html) {
  const out = []; const seen = new Set();
  const re = /lsViewLsHst2\(\s*'(\d+)'[^)]*\)[\s\S]*?\[\s*시행\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*\]\s*\[\s*([가-힣]+)\.*\s*제\s*(\d+)\s*호\s*,?\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.\s*,\s*([가-힣]+)\s*\]/g;
  let m = re.exec(String(html || ''));
  while (m) {
    const r = { seq: m[1], ef: ymd(m[2], m[3], m[4]), anc: ymd(m[7], m[8], m[9]), kind: m[5], no: m[6], rev: m[10] };
    const k = `${r.seq}|${r.ef}`;
    if (!seen.has(k)) { seen.add(k); out.push(r); }
    m = re.exec(html);
  }
  return out;
}

// 저장할 만큼만: 시행일이 since(YYYYMMDD) 이후인 것
export const keepSince = (rows, since) => rows.filter((r) => r.ef >= since);

// 법마다 저장분 { [id]: { rows, at } } → 화면용. 오늘 시행되는 것은 이미 시행된 쪽에 넣는다.
export function splitLaws(byId, { today, since }) {
  const all = LAW_LIST.flatMap((l) => (byId[l.id]?.rows || []).map((r) => ({ ...r, law: l.id, name: l.name, group: l.group, by: r.rev === '타법개정' })));
  return {
    upcoming: all.filter((r) => r.ef > today).sort((a, b) => a.ef.localeCompare(b.ef) || a.name.localeCompare(b.name)),
    recent: all.filter((r) => r.ef <= today && r.ef >= since).sort((a, b) => b.ef.localeCompare(a.ef) || a.name.localeCompare(b.name)),
  };
}

// 같은 법·같은 시행일은 한 줄로(예전에 미뤄 둔 조항까지 여러 개정이 한날 시행되는 일이 많다). items는 최근 공포 순.
export function groupByDay(rows) {
  const m = new Map();
  for (const r of rows) {
    const k = `${r.law}|${r.ef}`;
    if (!m.has(k)) m.set(k, { key: k, name: r.name, group: r.group, ef: r.ef, items: [] });
    m.get(k).items.push(r);
  }
  for (const g of m.values()) g.items.sort((a, b) => b.anc.localeCompare(a.anc) || Number(b.no) - Number(a.no));
  return [...m.values()];
}

// 개정이유 줄마다 부동산 대목인지(가·나·다 항목 제목으로 정하고, 그 아래 줄은 제목을 따른다). 세법처럼 다른 내용이 섞인 글에서만 쓴다.
const HOME_RE = /주택|부동산|양도소득|장기보유|조합원입주권|분양권|재개발|재건축|정비사업|비사업용 토지|임대료|취득세|재산세|종합부동산세/;
export function markHome(lines) {
  let on = false;
  return lines.map((t) => {
    if (/^(◇|◎|\[)/.test(t)) { on = false; return { t, on: false }; }
    if (/^[가-힣]\. ?/.test(t)) on = HOME_RE.test(t);
    return { t, on };
  });
}

export function daysUntil(ef, today) {
  const t = (s) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6, 8)));
  return Math.round((t(ef) - t(today)) / 86400000);
}

// 제정·개정이유 화면 → 줄 목록(법제처가 쓴 글 그대로, 개정문은 뺌). 없으면 [].
export function parseReason(html, max = 9000) {
  const text = decode(String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/\r?\n/g, ' ').replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' '));
  const from = text.search(/【\s*제정[·ㆍ]개정이유\s*】/);
  if (from < 0) return [];
  let t = text.slice(from).replace(/^【[^】]*】/, '');
  const to = t.search(/【\s*제정[·ㆍ]개정문\s*】/);
  if (to >= 0) t = t.slice(0, to);
  t = t.replace(/전체 제정[·ㆍ]개정이유보기|제정[·ㆍ]개정문보기|<\s*법제처 제공\s*>/g, ' ').replace(/\s*(◇|◎)\s*/g, '\n$1 ');
  const lines = t.split('\n').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const out = []; let n = 0;
  for (const l of lines) {
    if (n + l.length > max) { out.push('… (뒤가 길어서 줄였어요. 원문에서 확인하세요.)'); break; }
    out.push(l); n += l.length;
  }
  return out;
}
