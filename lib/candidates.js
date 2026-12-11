// v318: "후보 지역 비교" — 매수 후보 지역을 한 표로. 화면 요소 없는 순수 함수.
// 재료는 /api/region-brief 응답(지역마다 한 번). 테스트(tests/candidates.test.mjs)가 그대로 import하므로 다른 lib를 import하지 않는다.
// 후보 선정 이유(reason)는 판단 보조용 메모이고 추천이 아니다.

export const CANDIDATE_GROUPS = [
  { id: 'sn', label: '성남 원도심' },
  { id: 'hold', label: '비교 기준' },
  { id: 'gg-reg', label: '경기 규제지역' },
  { id: 'gg-free', label: '경기 비규제' },
  { id: 'seoul', label: '서울 재개발 축' },
  { id: 'busan', label: '부산' },
];

export const CANDIDATES = [
  { code: '41131', group: 'sn', reason: '신흥1·3·수진1, 8호선, 1만 세대 신축 벨트' },
  { code: '41133', group: 'sn', reason: '상대원2·3, 생활권 재개발 후보 다수' },
  { code: '41135', group: 'hold', reason: '성남 신축·재건축 비교 기준' },
  { code: '41597', group: 'hold', reason: '동탄 신도시, 토허 2027.12.31' },
  { code: '41210', group: 'gg-reg', reason: '뉴타운 입주 진행, 서울 접근성' },
  { code: '41290', group: 'gg-reg', reason: '재건축 완성 단계, 경기 최고가권' },
  { code: '41173', group: 'gg-reg', reason: '평촌 1기 신도시 재정비' },
  { code: '41450', group: 'gg-reg', reason: '교산 신도시·3호선 연장' },
  { code: '41430', group: 'gg-reg', reason: '주간 상승률 상위권' },
  { code: '41465', group: 'gg-reg', reason: '신분당선, 리모델링 단지 많음' },
  { code: '41171', group: 'gg-free', reason: '안양 원도심 재개발, 비규제' },
  { code: '41113', group: 'gg-free', reason: '수원 재개발(113-5 등), 비규제' },
  { code: '41410', group: 'gg-free', reason: '주간 상승률 1위권(12월), 비규제' },
  { code: '41281', group: 'gg-free', reason: '능곡·원당 재개발, GTX-A, 비규제' },
  { code: '41310', group: 'gg-free', reason: '8호선 연장, 토허(2027.12.31)' },
  { code: '11290', group: 'seoul', reason: '장위·신월곡 등 재개발 밀집' },
  { code: '11230', group: 'seoul', reason: '이문·휘경 뉴타운, 청량리' },
  { code: '11380', group: 'seoul', reason: '갈현·대조 등 재개발, GTX-A' },
  { code: '11590', group: 'seoul', reason: '노량진 뉴타운, 흑석' },
  { code: '11350', group: 'seoul', reason: '재건축 대단지, 서울 저가권' },
  { code: '26440', group: 'busan', reason: '명지·에코델타시티 신도시' },
  { code: '26350', group: 'busan', reason: '부산 최고가권' },
  { code: '26260', group: 'busan', reason: '부산 학군지, 재개발' },
];

const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? ((a - b) / b) * 100 : null);
const fin = (v) => (Number.isFinite(v) ? v : null);

// 규제 꼬리표. free = 조정대상지역이 아님(비거주 1주택 비과세 가능성의 1차 조건, 다른 요건은 따로 확인).
export function regulationTags(reg) {
  if (!reg) return { tags: [], label: '-', free: null };
  const tags = [];
  if (reg.adjusted) tags.push('조정');
  if (reg.speculative) tags.push('투기과열');
  if (reg.landPermit) tags.push(`토허~${String(reg.landPermit.until || '').slice(2)}`);
  return { tags, label: tags.length ? tags.join('·') : '비규제', free: !reg.adjusted };
}

// 가격 흐름(부동산원 주간) × 거래량 변화(실거래 3개월). region-brief의 '해석:' 문장과 같은 기준.
export function moodOf(wow, countChg) {
  if (!Number.isFinite(wow)) return '-';
  const v = Number.isFinite(countChg) ? countChg : null;
  if (wow > 0 && v != null && v >= 10) return '매수세';
  if (wow > 0 && v != null && v < -10) return '상승 둔화';
  if (wow < 0 && v != null && v < -10) return '관망';
  if (wow < 0 && v != null && v >= 10) return '저가 매수';
  if (wow > 0) return '상승';
  if (wow < 0) return '하락';
  return '보합';
}

// region-brief 응답 하나 → 표 한 줄
export function candidateRow(b, meta = {}) {
  const s = b?.weekly?.self || null;
  const w = b?.trades?.window || null;
  const nRecent = w?.nRecent ?? null;
  const inWin = b?.trades?.highs?.inWindow;
  const reg = regulationTags(b?.regulation);
  return {
    code: b?.region?.code || meta.code,
    label: b?.region?.label || meta.code,
    group: meta.group || null,
    reason: meta.reason || '',
    reg: reg.label,
    regFree: reg.free,
    wow: fin(s?.wow),
    streak: s ? s.streak : null,
    streakCapped: Boolean(s?.streakCapped),
    chg13: fin(s?.chg13),
    chg52: fin(s?.chg52),
    avgPrice: fin(b?.monthly?.v),
    mom: pct(b?.monthly?.v, b?.monthly?.prev),
    nRecent,
    countChg: fin(w?.countChg),
    pp: fin(w?.ppRecent),
    ppChg: fin(w?.ppChg),
    highRate: Number.isFinite(inWin) && nRecent > 0 ? (inWin / nRecent) * 100 : null,
    highs: Number.isFinite(inWin) ? inWin : null,
    p84: fin(b?.trades?.p84?.med),
    p84n: b?.trades?.p84?.n ?? null,
    zones: Array.isArray(b?.zones) ? b.zones.length : 0,
    mood: moodOf(s?.wow, w?.countChg),
  };
}

export const SORTS = {
  group: { label: '구분 순', key: null },
  wow: { label: '주간 상승률', key: 'wow' },
  chg13: { label: '13주 상승률', key: 'chg13' },
  chg52: { label: '1년 상승률', key: 'chg52' },
  countChg: { label: '거래 증가율', key: 'countChg' },
  highRate: { label: '신고가 비율', key: 'highRate' },
  p84: { label: '84형 가격 높은 순', key: 'p84' },
  p84asc: { label: '84형 가격 낮은 순', key: 'p84', asc: true },
};

// 값 없는 줄은 항상 맨 아래. 'group'은 CANDIDATES 순서 그대로.
export function sortRows(rows, sortId, order = CANDIDATES.map((c) => c.code)) {
  const sdef = SORTS[sortId] || SORTS.group;
  const out = [...rows];
  if (!sdef.key) return out.sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
  return out.sort((a, b) => {
    const x = a[sdef.key]; const y = b[sdef.key];
    if (x == null && y == null) return order.indexOf(a.code) - order.indexOf(b.code);
    if (x == null) return 1;
    if (y == null) return -1;
    return sdef.asc ? x - y : y - x;
  });
}
