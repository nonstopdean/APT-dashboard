// v369: 시·군·구별 미분양(통계청 KOSIS에 올라오는 국토교통부 통계). 화면 요소 없는 순수 함수.
// 표: DT_MLTM_2082 시·군·구별 미분양현황, DT_MLTM_5328 공사완료후 미분양현황. 구가 있는 시는 시 전체 값만 있다.
// 2026.7 행정구역 개편으로 이름이 바뀐 곳은 앞뒤가 이어지게 묶는다(제물포구 = 옛 중구 일부 + 동구라 중구·동구는 하나로).
const GWANGJU = new Set(['동구', '서구', '남구', '북구', '광산구']);
const INCHEON = { 중구: '중구·동구', 동구: '중구·동구', 제물포구: '중구·동구', 영종구: '중구·동구', 서구: '서구', 서해구: '서구', 검단구: '서구' };
const NEW_LABEL = { '인천|중구·동구': '중구·동구 (제물포구·영종구)', '인천|서구': '서구 (서해구·검단구)' };
const isSum = (n) => n === '계' || n === '합계';

// KOSIS 줄 → ['경기', '성남시']. 시·도 합계 줄은 이름이 ''. 버릴 줄은 null
export function placeOf(sido, name) {
  const s = String(sido || '').trim(); const n = String(name || '').trim();
  if (!s || !n || s === '전국') return null;
  if (s === '전남광주') return isSum(n) ? null : [GWANGJU.has(n) ? '광주' : '전남', n]; // 합계는 두 곳으로 나눠 직접 더한다
  if (isSum(n)) return [s, ''];
  return [s, (s === '인천' && INCHEON[n]) || n];
}

// rows → { '경기|성남시': { 202610: 19 } }. 같은 곳으로 묶이는 줄은 더한다.
export function collect(rows) {
  const out = {}; const seen = new Set();
  (rows || []).forEach((r) => {
    const p = placeOf(r.C1_NM, r.C2_NM); const v = Number(r.DT); const ym = String(r.PRD_DE || '');
    const id = `${r.C1_NM}|${r.C2_NM}|${ym}`;
    if (!p || !/^\d{6}$/.test(ym) || String(r.DT ?? '').trim() === '' || !Number.isFinite(v) || seen.has(id)) return;
    seen.add(id);
    const add = (k) => { out[k] = out[k] || {}; out[k][ym] = (out[k][ym] || 0) + v; };
    add(p.join('|'));
    if (r.C1_NM === '전남광주') add(`${p[0]}|`);
  });
  return out;
}

// 두 표를 합쳐 화면·리포트가 쓰는 모양으로. months는 두 표 모두 있는 마지막 달까지
export function buildUnsold(allRows, doneRows) {
  const a = collect(allRows); const d = collect(doneRows);
  const last = (x) => Object.values(x).flatMap((m) => Object.keys(m)).reduce((p, c) => (c > p ? c : p), '');
  const end = [last(a), last(d)].filter(Boolean).sort()[0];
  if (!end || !last(d)) return null;
  const months = [...new Set(Object.values(a).flatMap((m) => Object.keys(m)))].filter((m) => m <= end).sort();
  const pick = (m) => months.map((ym) => (m?.[ym] ?? null));
  const areas = Object.keys(a).map((k) => {
    const [sido, name] = k.split('|');
    return { sido, name, label: NEW_LABEL[k] || name, all: pick(a[k]), done: pick(d[k]) };
  }).filter((x) => x.all.at(-1) != null);
  return { ym: end, months, areas };
}

// 사이트 지역 이름("성남시 수정구")이 속한 미분양 줄. whole = 시 전체 값이라는 뜻
export function unsoldOf(data, sido, name) {
  let n = String(name || '').trim();
  if (n.startsWith('세종')) n = '세종시';
  const city = n.split(/\s+/)[0];
  const key = (sido === '인천' && INCHEON[n]) || city;
  const row = (data?.areas || []).find((x) => x.sido === sido && x.name === (n ? key : ''));
  return row ? { ...row, whole: city !== n ? city : null } : null;
}

// n달 전보다 몇 채 늘었나(그 달 자료가 없으면 null)
export function changeOf(list, n) {
  const now = list?.at(-1); const was = list?.[list.length - 1 - n];
  return now == null || was == null ? null : now - was;
}
export function nationOf(data) {
  const s = (data?.areas || []).filter((x) => x.name === '');
  const sum = (k) => (data?.months || []).map((_, i) => (s.every((x) => x[k][i] != null) ? s.reduce((p, x) => p + x[k][i], 0) : null));
  return { sido: '전국', name: '', label: '전국', all: sum('all'), done: sum('done') };
}
const n0 = (v) => v.toLocaleString('ko-KR');
const diff = (v) => (v === 0 ? '그대로' : `${v > 0 ? '+' : '-'}${n0(Math.abs(v))}호`);
export function unsoldLine(u, ym, label) {
  if (!u || u.all.at(-1) == null) return null;
  const y = changeOf(u.all, 12); const d = u.done.at(-1);
  const who = u.whole ? `${u.whole} 전체` : label;
  return `[미분양] ${who} ${n0(u.all.at(-1))}호(${ym.slice(0, 4)}.${ym.slice(4)})${y == null ? '' : `, 1년 전보다 ${diff(y)}`}${d == null ? '' : ` · 다 짓고도 안 팔린 집 ${n0(d)}호`}.`;
}
