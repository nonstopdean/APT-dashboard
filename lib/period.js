// v359: 분석기간(시장지표·순위·비교·리포트) 계산. 다른 lib를 import하지 않는다. 달은 'YYYYMM' 문자열.
export const FIRST_YM = '200601'; // 국토부 매매 실거래 공개 시작(전월세는 2011년부터)
export const MAX_PAIRS = 720; // 지역 수 × 개월 수 상한(브라우저가 들고 있을 수 있는 양)
const PER_REQUEST = 120;

export const ymAdd = (ym, n) => {
  const i = Number(ym.slice(0, 4)) * 12 + Number(ym.slice(4, 6)) - 1 + n;
  return `${Math.floor(i / 12)}${String((i % 12) + 1).padStart(2, '0')}`;
};
export const ymCount = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(4, 6)) - Number(a.slice(4, 6)) + 1;
export const ymList = (a, b) => Array.from({ length: Math.max(0, ymCount(a, b)) }, (_, i) => ymAdd(a, i));

// 고른 값을 쓸 수 있게: 앞뒤가 바뀌면 바로잡고, 공개 시작~이번 달 안으로
export function fixRange(start, end, now) {
  let a = String(start); let b = String(end);
  if (a > b) [a, b] = [b, a];
  const clamp = (x) => (x < FIRST_YM ? FIRST_YM : x > now ? now : x);
  return { start: clamp(a), end: clamp(b) };
}
// 같은 길이만큼 앞(-1)이나 뒤(+1)로. 끝에 닿으면 길이를 지키며 멈춘다.
export function shiftRange({ start, end }, dir, now) {
  const n = ymCount(start, end); let a = ymAdd(start, dir * n);
  if (ymAdd(a, n - 1) > now) a = ymAdd(now, -(n - 1));
  if (a < FIRST_YM) a = FIRST_YM;
  return fixRange(a, ymAdd(a, n - 1), now);
}

// 아직 없는 달만 요청으로 나눈다(최근 달부터). has(key) → 이미 받았는지. 반환 [{ codes, start, end, pairs }]
export function planLoads(codes, months, has) {
  if (!codes.length) return [];
  const per = Math.max(1, Math.floor(PER_REQUEST / codes.length));
  const out = [];
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const need = codes.filter((c) => run.some((ym) => !has(`${c}_${ym}`)));
    out.push({ codes: need, start: run[run.length - 1], end: run[0], pairs: need.length * run.length });
    run = [];
  };
  for (let i = months.length - 1; i >= 0; i -= 1) {
    if (codes.some((c) => !has(`${c}_${months[i]}`))) { run.push(months[i]); if (run.length === per) flush(); } else flush();
  }
  flush();
  return out;
}

const dayOf = (t) => Number(t.year) * 10000 + Number(t.month) * 100 + Number(t.day);
// 받은 자료에서 고른 지역·달의 거래만, 최근 계약부터
export function collectTx(raw, codes, months, keep = () => true) {
  const all = [];
  codes.forEach((code) => months.forEach((ym) => (raw[`${code}_${ym}`] || []).forEach((r) => { if (keep(r)) all.push({ ...r, regionCode: code }); })));
  return all.sort((a, b) => dayOf(b) - dayOf(a));
}
