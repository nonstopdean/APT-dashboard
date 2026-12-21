// v329: 한국은행 ECOS 통계 — 금리·가계대출. 순수 함수(파싱·요약)는 테스트하기 쉽게 이 파일에 둔다.
// 표 코드는 ECOS 공개 sample 키로 2026-12-21 확인한 것.
export const ECOS_SERIES = [
  { id: 'base', name: '한국은행 기준금리', stat: '722Y001', item: '0101000', unit: '%', kind: 'rate' },
  { id: 'mortgage', name: '주택담보대출 금리(은행 신규취급)', stat: '121Y006', item: 'BECBLA0302', unit: '%', kind: 'rate' },
  { id: 'hhLoan', name: '가계대출 잔액(예금취급기관)', stat: '151Y005', item: '1110000', unit: '십억원', kind: 'amount' },
  { id: 'hhHouse', name: '주택관련대출 잔액(예금취급기관)', stat: '151Y005', item: '11100A0', unit: '십억원', kind: 'amount' },
];

// ECOS 응답 → [{t:'YYYYMM', v:number}] (시간순). 오류면 { error: 'INFO-100' 같은 코드 }.
export function parseEcos(json) {
  if (!json || typeof json !== 'object') return { error: 'BAD_JSON' };
  if (json.RESULT) return { error: String(json.RESULT.CODE || 'ERROR').slice(0, 20) };
  const rows = json.StatisticSearch?.row;
  if (!Array.isArray(rows)) return { error: 'NO_ROWS' };
  const out = rows
    .map((r) => ({ t: String(r.TIME || ''), v: Number(r.DATA_VALUE) }))
    .filter((r) => /^\d{6}$/.test(r.t) && Number.isFinite(r.v))
    .sort((a, b) => a.t.localeCompare(b.t));
  return { rows: out };
}

// 최근 값·전월 대비·1년 전 대비. 금리는 %p 차이, 잔액은 % 변화와 차액.
export function summarizeSeries(rows, kind) {
  if (!rows || !rows.length) return null;
  const last = rows[rows.length - 1];
  const prev = rows.length > 1 ? rows[rows.length - 2] : null;
  const yearAgoT = `${Number(last.t.slice(0, 4)) - 1}${last.t.slice(4)}`;
  const yearAgo = rows.find((r) => r.t === yearAgoT) || null;
  const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
  const diff = (a) => {
    if (!a) return null;
    if (kind === 'rate') return { pp: round(last.v - a.v, 2) };
    return { amt: round(last.v - a.v, 1), pct: a.v ? round(((last.v - a.v) / a.v) * 100, 2) : null };
  };
  return { t: last.t, v: last.v, prevT: prev?.t || null, prev: diff(prev), year: diff(yearAgo) };
}
