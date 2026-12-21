// v325: 정책·대출 소식 — 정부 공식 보도자료·고시를 모아 부동산과 관련된 것만 분류한다.
// 출처(모두 공개 페이지): 국토교통부 보도자료 목록, 재정경제부 보도자료 RSS, 금융위원회 보도자료 목록, 성남시 고시공고 검색.
// 이 파일은 다른 lib를 import하지 않는다(node 테스트용). 화면·API가 같은 분류를 쓴다.

export const SOURCES = {
  molit: { name: '국토교통부', short: '국토부', kind: '보도자료' },
  mofe: { name: '재정경제부', short: '재경부', kind: '보도자료' },
  fsc: { name: '금융위원회', short: '금융위', kind: '보도자료' },
  seongnam: { name: '성남시', short: '성남시', kind: '고시공고' },
};

// 분류 — 제목(+국토부 분야)에 이 낱말이 있으면 그 꼬리표. 하나도 없으면 부동산과 무관으로 본다(성남시 고시는 검색어로 이미 골랐으므로 '정비·개발'로 둔다).
export const TAG_RULES = [
  ['대출', ['대출', '주담대', 'LTV', 'DSR', 'DTI', '가계부채', '가계대출', '이주비', '보금자리론', '디딤돌', '버팀목', '전세자금', '주택금융', '모기지', '주택담보']],
  ['세제', ['양도세', '양도소득세', '종부세', '종합부동산세', '취득세', '재산세', '보유세', '중과', '비과세', '장기보유', '장기거주', '세법', '세제', '공시가격', '공시가']],
  ['규제', ['토지거래', '허가구역', '조정대상', '투기과열', '규제지역', '실거주', '갭투자', '분양가상한', '전매제한', '거래신고', '이상거래', '부동산 불법', '집값 담합', '시장 교란']],
  ['공급·정비', ['재개발', '재건축', '정비사업', '정비구역', '정비계획', '관리처분', '사업시행', '도시정비', '노후계획도시', '1기 신도시', '신도시', '공공주택', '주택공급', '주택 공급', '공급대책', '공급 대책', '택지', '모아타운', '가로주택', '소규모주택', '소규모재개발', '리모델링', '주택 착공', '주택 인허가']],
  ['청약·분양', ['청약', '분양', '입주물량', '입주 물량', '특별공급', '무순위', '임대주택', '공공임대', '전세사기', '임대차', '전세']],
  ['시장 동향', ['주택가격', '주택시장', '부동산 시장', '부동산시장', '실거래', '매매가격', '주택 통계', '미분양', '주택공급 실적', '거래량', '아파트값']],
];
// 국토부 목록의 '분야'가 이 값이면 낱말이 없어도 부동산 관련으로 본다.
const MOLIT_HOUSING_FIELDS = ['주택토지', '국토도시', '주택', '토지', '도시'];

// 사용자 관심(성남 원도심·동탄·규제·대출) — 제목에 있으면 ★ 표시하고 맨 위로.
export const WATCH_WORDS = ['성남', '신흥', '수진', '태평', '상대원', '단대', '산성', '금광', '은행동', '중원구', '수정구', '분당', '동탄', '화성', '토지거래', '조정대상', '투기과열', 'LTV', 'DSR', '이주비', '양도세', '중과', '장기거주', '도시정비', '관리처분', '사업시행'];

const ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#38;': '&', '&nbsp;': ' ', '&middot;': '·', '&hellip;': '…', '&lsquo;': '‘', '&rsquo;': '’', '&ldquo;': '“', '&rdquo;': '”' };
export function cleanText(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&[a-z]+;|&#\d+;/gi, (m) => ENT[m] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

// 날짜를 'YYYY-MM-DD'로. '2026-12-21', '2026.12.21', 'Mon, 21 Dec 2026 08:36:18 +0900', '2026-12-21 00:00:00.0'
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function normDate(s) {
  const t = String(s || '').trim();
  let m = t.match(/(\d{4})[.\-/]\s?(\d{1,2})[.\-/]\s?(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/(\d{1,2})\s+([A-Za-z]{3})\w*\s+(\d{4})/);
  if (m && MON[m[2].toLowerCase()]) return `${m[3]}-${String(MON[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

export function classify(title, { source, field } = {}) {
  const t = String(title || '');
  const tags = TAG_RULES.filter(([, words]) => words.some((w) => t.includes(w))).map(([tag]) => tag);
  // 성남시 고시는 '정비' 등으로 검색해 온 것이라 주택 쪽 낱말이 있을 때만(소하천정비 같은 것 제외).
  if (!tags.length && source === 'seongnam' && /재개발|재건축|주택|정비구역|정비계획|정비사업|도시정비|토지거래|지구단위/.test(t)) tags.push('공급·정비');
  // 국토부는 분야가 주택·도시여도 장·차관 동정은 뺀다.
  if (!tags.length && source === 'molit' && !/동정\]/.test(t) && MOLIT_HOUSING_FIELDS.some((f) => String(field || '').includes(f))) tags.push('기타 주택');
  const watch = WATCH_WORDS.filter((w) => t.includes(w));
  return { tags, watch };
}

// ── 출처별 읽기 (HTML/RSS 문자열 → [{ source, id, title, date, url, field?, dept?, no? }]) ──

// 국토부 보도자료 목록(https://www.molit.go.kr/USR/NEWS/m_71/lst.jsp): <a href="dtl.jsp?...id=95092761">제목</a> … bd_field … bd_date
export function parseMolitList(html) {
  const out = [];
  const rows = String(html || '').split(/<tr[\s>]/i).slice(1);
  for (const r of rows) {
    const a = r.match(/href="dtl\.jsp\?[^"]*?id=(\d+)[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
    if (!a) continue;
    const field = cleanText((r.match(/class="bd_field"[^>]*>([\s\S]*?)<\/td>/i) || [])[1]);
    const date = normDate(cleanText((r.match(/class="bd_date"[^>]*>([\s\S]*?)<\/td>/i) || [])[1]));
    const title = cleanText(a[2]);
    if (!title || !date) continue;
    out.push({ source: 'molit', id: `molit:${a[1]}`, title, date, field, url: `https://www.molit.go.kr/USR/NEWS/m_71/dtl.jsp?id=${a[1]}` });
  }
  return out;
}

// 재정경제부 보도자료 RSS: <item><title><![CDATA[…]]></title><link><![CDATA[…searchNttId=MOSF_…]]></link><pubDate>2026-12-21 00:00:00.0</pubDate>
export function parseMofeRss(xml) {
  const out = [];
  for (const it of String(xml || '').split(/<item>/i).slice(1)) {
    const title = cleanText((it.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]);
    const link = cleanText((it.match(/<link>([\s\S]*?)<\/link>/i) || [])[1]);
    const date = normDate((it.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1]);
    const nid = (link.match(/searchNttId=([A-Z0-9_]+)/i) || [])[1];
    if (!title || !date || !nid) continue;
    out.push({ source: 'mofe', id: `mofe:${nid}`, title, date, url: link.replace(/^http:/, 'https:') });
  }
  return out;
}

// 금융위 보도자료 목록(https://www.fsc.go.kr/no010101): <a href="/no010101/88433?..." title="제목"> … 담당부서 : 상호금융팀 … <div class="day">2026-12-21</div>
export function parseFscList(html) {
  const out = [];
  for (const li of String(html || '').split(/<div class="inner">/i).slice(1)) {
    const a = li.match(/href="\/no010101\/(\d+)[^"]*"[^>]*>([\s\S]*?)<(?:span|\/a)/i);
    if (!a) continue;
    const title = cleanText(a[2]);
    const date = normDate(cleanText((li.match(/class="day"[^>]*>([\s\S]*?)<\/div>/i) || [])[1]));
    const dept = cleanText((li.match(/담당부서\s*:\s*([^<]+)/) || [])[1]);
    if (!title || !date) continue;
    out.push({ source: 'fsc', id: `fsc:${a[1]}`, title, date, dept, url: `https://www.fsc.go.kr/no010101/${a[1]}` });
  }
  return out;
}

// 성남시 고시공고(https://www.seongnam.go.kr/pm010301?srchKey=sj&srchText=…): 행마다 고시공고번호·f_view('번호')·제목·담당부서·등록일
export function parseSeongnamList(html) {
  const out = [];
  const body = String(html || '');
  const tb = body.indexOf('<tbody');
  for (const r of (tb >= 0 ? body.slice(tb) : body).split(/<tr[\s>]/i).slice(1)) {
    const v = r.match(/f_view\('(\d+)'\)[^>]*>([\s\S]*?)<\/a>/i);
    if (!v) continue;
    const cells = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => cleanText(m[1].replace(/<strong class="mobile-tit">[\s\S]*?<\/strong>/i, '')));
    const no = cells.find((c) => /고시|공고/.test(c) && /제?\s?\d{4}-\d+/.test(c)) || '';
    const date = normDate(cells.find((c) => /^\d{4}\.\d{1,2}\.\d{1,2}$/.test(c)) || '');
    const title = cleanText(v[2]);
    const dept = cells[3] || '';
    if (!title || !date) continue;
    out.push({ source: 'seongnam', id: `seongnam:${v[1]}`, title, date, no, dept, url: `https://www.seongnam.go.kr/pm010301/${v[1]}` });
  }
  return out;
}

// 분류를 붙이고 부동산과 무관한 것은 뺀다.
export function tagItems(items) {
  return (items || [])
    .map((it) => ({ ...it, ...classify(it.title, it) }))
    .filter((it) => it.tags.length);
}

// 저장해 둔 목록(prev)과 새로 읽은 목록을 합친다 — 같은 id면 처음 본 시각(seen)은 유지. 날짜 최신순, 최대 max개.
export function mergeItems(prev, fresh, { now = new Date().toISOString(), max = 500 } = {}) {
  const map = new Map();
  for (const it of prev || []) if (it && it.id) map.set(it.id, it);
  for (const it of fresh || []) {
    const old = map.get(it.id);
    map.set(it.id, { ...it, seen: old?.seen || now });
  }
  return [...map.values()]
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.seen || '').localeCompare(a.seen || '') || a.id.localeCompare(b.id))
    .slice(0, max);
}

// 화면·브리핑용 고르기 — days일 이내, 꼬리표·출처 거르기, 관심 낱말 있는 것을 같은 날짜 안에서 위로.
export function pickItems(items, { today, days = 14, tag = null, source = null } = {}) {
  const t = today || new Date().toISOString().slice(0, 10);
  const from = new Date(new Date(`${t}T00:00:00Z`).getTime() - (days - 1) * 86400000).toISOString().slice(0, 10);
  return (items || [])
    .filter((it) => it.date >= from && it.date <= t)
    .filter((it) => !tag || it.tags.includes(tag))
    .filter((it) => !source || it.source === source)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.watch?.length ? 1 : 0) - (a.watch?.length ? 1 : 0));
}

export function countByTag(items) {
  const out = {};
  for (const it of items || []) for (const t of it.tags || []) out[t] = (out[t] || 0) + 1;
  return out;
}
