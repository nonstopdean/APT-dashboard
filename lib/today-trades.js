// v357: 「오늘 공개된 실거래」 — 매일 아침 일일 신고 리포트(daily:report)와 단지·면적별 최고가 기록(daily:max)으로
// 시·군·구별 거래 카드를 만든다. 화면·저장소 없는 순수 함수만(다른 lib를 import하지 않음 — node 테스트용).

const SIDO_CITY = { 서울특별시: '서울', 인천광역시: '인천' };

// 맨 아래 지역(leafRegions 결과: { code, name, sido }) → 도시 이름과 구 이름
// 서울·인천은 시 하나에 구들, 경기는 "성남시 수정구" → 도시 "성남", 구 "수정구" / "광명시" → 도시 "광명", 구 "광명시"
export function cityOf(region) {
  if (!region) return null;
  if (SIDO_CITY[region.sido]) return { city: SIDO_CITY[region.sido], gu: region.name };
  const [first, ...rest] = String(region.name).split(' ');
  return { city: first.replace(/(시|군)$/, ''), gu: rest.length ? rest.join(' ') : first };
}

// "성남" "성남시" " 성남 " 모두 같은 도시로
export function normCity(q) {
  return String(q || '').trim().replace(/(특별시|광역시|시|군)$/, '');
}

export function citiesOf(regions) {
  const m = new Map();
  (regions || []).forEach((r) => {
    const c = cityOf(r);
    if (!c) return;
    if (!m.has(c.city)) m.set(c.city, { city: c.city, sido: r.sido, gus: [] });
    m.get(c.city).gus.push({ code: r.code, name: c.gu });
  });
  return [...m.values()];
}

const sigOf = (t) => `${t.c}|${t.g}|${t.a}|${t.ar}|${t.f}|${t.y}.${t.m}.${t.d}|${t.p}`;
export const maxKeyOf = (t) => `${t.a}|${t.g}|${Math.round(Number(t.ar))}`;
const r1 = (x) => Math.round(x * 10) / 10;

// 거래 하나를 카드로: kind = high(최고가 경신) / peak(기록상 최고가와 같음) / drop10(최고가 대비 10% 이상 낮음) / below / none(비교 기록 없음)
// 신고가 판단은 리포트(그날 아침 이전 최고가)를 따르고, 나머지는 지금 최고가 기록과 비교한다.
export function cardOf(t, highInfo, maxMap) {
  const card = { ...t, kind: 'none', ref: null, refDate: null, diff: null, pct: null };
  if (highInfo) {
    card.kind = 'high'; card.ref = highInfo.pm; card.refDate = highInfo.pd || null;
  } else {
    const mx = maxMap ? maxMap[maxKeyOf(t)] : null;
    if (mx && Number.isFinite(mx[0])) {
      if (mx[0] > t.p) { card.ref = mx[0]; card.refDate = mx[1] || null; card.kind = 'below'; }
      else card.kind = 'peak';
    }
  }
  if (card.ref) {
    card.diff = t.p - card.ref;
    card.pct = r1((card.diff / card.ref) * 100);
    if (card.kind === 'below' && card.pct <= -10) card.kind = 'drop10';
  }
  return card;
}

// report: daily:report 한 날치, gus: [{ code, name }], maxMaps: { 지역코드: { maxKey: [가격, YYYYMMDD] } }
export function todayCards(report, gus, maxMaps = {}) {
  const want = new Map((gus || []).map((g) => [g.code, g.name]));
  const highs = new Map((report?.highs || []).map((h) => [sigOf(h), h]));
  const cards = (report?.trades || [])
    .filter((t) => want.has(t.c))
    .map((t) => ({ ...cardOf(t, highs.get(sigOf(t)), maxMaps[t.c]), gu: want.get(t.c) }))
    .sort((a, b) => b.p - a.p || String(a.a).localeCompare(String(b.a)));
  const byGu = (gus || []).map((g) => {
    const cs = cards.filter((c) => c.c === g.code);
    return { code: g.code, name: g.name, n: cs.length, high: cs.filter((c) => c.kind === 'high').length, drop10: cs.filter((c) => c.kind === 'drop10').length };
  });
  return {
    total: cards.length,
    high: cards.filter((c) => c.kind === 'high').length,
    drop10: cards.filter((c) => c.kind === 'drop10').length,
    byGu, cards,
  };
}
