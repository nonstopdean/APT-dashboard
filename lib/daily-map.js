// v379: 지도에 쓰는 일일 신고 자료 — 수도권 리포트 하나 + 수도권 밖 구·시·군별 자료를 한 모양으로 합친다. 화면 요소 없는 순수 함수.
export const isCapitalCode = (code) => /^(11|28|41)/.test(String(code));
const keyOf = (t) => `${t.c}|${t.g}|${t.a}`;
export const sigOf = (t) => `${t.c}|${t.g}|${t.a}|${t.ar}|${t.f}|${t.y}.${t.m}.${t.d}|${t.p}`;

// sources: [{ date, trades, highs, byRegion: [{ code, n, h }] }]
// → { map: 신고가 단지(가장 비싼 것), news: 단지별 새 거래, all: 거래 전부, byRegion, dateOf(코드), dates }
export function buildDaily(sources) {
  const map = new Map(); const news = new Map(); const all = []; const byRegion = []; const dates = new Map();
  (sources || []).filter(Boolean).forEach((s) => {
    const highs = new Map((s.highs || []).map((h) => [sigOf(h), h]));
    highs.forEach((h) => { const k = keyOf(h); const prev = map.get(k); if (!prev || h.p > prev.p) map.set(k, { p: h.p, pm: h.pm, ar: h.ar }); });
    (s.trades || []).forEach((t) => {
      const h = highs.get(sigOf(t)); const k = keyOf(t);
      const it = { c: t.c, g: t.g, a: t.a, ar: t.ar, f: t.f, y: t.y, m: t.m, d: t.d, p: t.p, pm: h?.pm || null, high: Boolean(h) };
      const prev = news.get(k) || { n: 0, p: 0, ar: null, list: [] };
      prev.n += 1; if (t.p > prev.p) { prev.p = t.p; prev.ar = t.ar; }
      if (prev.list.length < 30) prev.list.push(it);
      news.set(k, prev); all.push(it);
    });
    (s.byRegion || []).forEach((r) => { byRegion.push(r); dates.set(String(r.code), s.date || ''); });
  });
  return { map, news, all, byRegion, dateOf: (code) => dates.get(String(code)) || '' };
}

// 여러 구·시의 날짜 중 가장 최근
export const latestDate = (daily, codes) => [...codes].map((c) => daily?.dateOf(c) || '').sort().at(-1) || '';

// 지금 화면에서 아직 안 받은 수도권 밖 구·시·군(단지가 많은 순, 최대 max곳)
export function localToLoad(keys, loaded, max = 5) {
  const n = new Map();
  // 단지가 아직 없으면 mapPanelList가 배열이라 .keys가 함수로 온다
  (keys instanceof Set ? [...keys] : []).forEach((k) => { const c = String(k).split('|')[0]; if (/^\d{5}$/.test(c) && !isCapitalCode(c)) n.set(c, (n.get(c) || 0) + 1); });
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(([c]) => c).filter((c) => !loaded[c]);
}

// 단지들(지역|동|단지)의 최근 7번 새 신고. 수도권과 그 밖은 저장된 곳이 달라 나눠 묻는다.
export async function fetchDailyWeek(keys) {
  const ask = async (path, list) => {
    if (!list.length) return { dates: [], hits: [] };
    try { const j = await (await fetch(`${path}?days=7&${list.map((k) => `k=${encodeURIComponent(k)}`).join('&')}`)).json(); return { dates: j?.dates || [], hits: j?.hits || [] }; } catch { return { dates: [], hits: [] }; }
  };
  const [a, b] = await Promise.all([ask('/api/daily-report', keys.filter(isCapitalCode)), ask('/api/daily-local', keys.filter((k) => !isCapitalCode(k)))]);
  const hits = [...a.hits, ...b.hits].sort((x, y) => (y.rd > x.rd ? 1 : y.rd < x.rd ? -1 : y.p - x.p));
  return { hits, latestOf: (code) => (isCapitalCode(code) ? a : b).dates[0] || '' };
}
