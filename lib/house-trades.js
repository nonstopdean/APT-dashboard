// v330: 아파트가 아닌 매매 실거래 — 단독·다가구, 연립·다세대(빌라), 토지. 재개발 구역은 이 거래가 많다.
// 국토부 응답(XML)을 정규식으로 읽는 순수 함수와 요약 함수. 테스트하기 쉽게 다른 lib를 import하지 않는다.
export const HOUSE_TYPES = {
  detached: { svc: 'RTMSDataSvcSHTrade', label: '단독·다가구' },
  rowhouse: { svc: 'RTMSDataSvcRHTrade2', label: '연립·다세대' },
  land: { svc: 'RTMSDataSvcLandTrade', label: '토지' },
};
export const PY = 3.305785; // ㎡ → 평

const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

// 응답 → { items:[{태그: 값}], totalCount } 또는 { error: 'CODE' }(값·원문 없이 코드만)
export function parseItemsXml(text) {
  const t = String(text || '');
  const rc = (t.match(/<resultCode>\s*([^<\s]+)\s*<\/resultCode>/) || [])[1];
  if (rc && !/^0+$/.test(rc)) {
    const msg = (t.match(/<resultMsg>([^<]*)</) || [])[1] || '';
    return { error: (msg.match(/[A-Z][A-Z0-9_]{3,60}/) || [`RC_${rc}`])[0] };
  }
  if (!rc) {
    const auth = (t.match(/<returnAuthMsg>([^<]*)</) || [])[1];
    return { error: auth ? ((auth.match(/[A-Z][A-Z0-9_]{3,60}/) || ['AUTH'])[0]) : 'BAD_RESPONSE' };
  }
  const items = [];
  const re = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = re.exec(t))) {
    const o = {};
    const fr = /<([A-Za-z][A-Za-z0-9_]*)>([^<]*)<\/\1>/g;
    let f;
    while ((f = fr.exec(m[1]))) o[f[1]] = decode(f[2]).trim();
    items.push(o);
  }
  return { items, totalCount: Number((t.match(/<totalCount>\s*(\d+)\s*</) || [])[1] || items.length) };
}

const num = (v) => {
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};

// 원본 한 줄 → 공통 모양. amount 만원, area = 평당가 계산에 쓰는 면적(㎡):
//   단독·다가구 = 대지면적(plottageAr), 연립·다세대 = 전용면적(excluUseAr), 토지 = 거래면적(dealArea)
export function normalizeHouse(raw, type) {
  const y = String(raw.dealYear || '').trim();
  const mo = String(raw.dealMonth || '').trim().padStart(2, '0');
  const d = String(raw.dealDay || '').trim().padStart(2, '0');
  const area = type === 'detached' ? num(raw.plottageAr) : type === 'rowhouse' ? num(raw.excluUseAr) : num(raw.dealArea);
  const out = {
    type,
    dong: String(raw.umdNm || '').trim(),
    jibun: String(raw.jibun || '').trim(),
    date: /^\d{4}$/.test(y) ? `${y}${mo}${d}` : '',
    amount: num(raw.dealAmount),
    area,
  };
  if (type === 'detached') { out.floorArea = num(raw.totalFloorAr); out.kind = String(raw.houseType || '').trim(); }
  if (type === 'rowhouse') { out.name = String(raw.mhouseNm || '').trim(); out.landAr = num(raw.landAr); out.floor = num(raw.floor); out.kind = String(raw.houseType || '').trim(); }
  if (type === 'land') { out.jimok = String(raw.jimok || '').trim(); out.landUse = String(raw.landUse || '').trim(); }
  const by = num(raw.buildYear);
  if (by && by > 1900) out.buildYear = by;
  if (/지분/.test(String(raw.shareDealingType || ''))) out.share = true;
  if (String(raw.cdealType || '').trim() === 'O') out.cancelled = true;
  if (String(raw.dealingGbn || '').trim() === '직거래') out.direct = true;
  return out;
}

const median = (arr) => {
  const a = arr.filter((x) => Number.isFinite(x)).sort((p, q) => p - q);
  if (!a.length) return null;
  const h = Math.floor(a.length / 2);
  return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
};

// 평당가(만원/3.3㎡). 지분 거래·면적 없는 거래는 null.
export const perPyeong = (t) => (t.share || !t.area || !t.amount ? null : t.amount / (t.area / PY));

// 해제·직거래는 뺀다(아파트와 같은 기준). 동별·전체 건수, 거래가·평당가 중간값, 최근 거래 목록.
export function summarizeHouse(list, { recent = 20, topDongs = 12 } = {}) {
  const ok = (list || []).filter((t) => !t.cancelled && !t.direct && t.amount > 0 && t.date);
  const byDong = new Map();
  for (const t of ok) {
    if (!byDong.has(t.dong)) byDong.set(t.dong, []);
    byDong.get(t.dong).push(t);
  }
  const dongs = [...byDong.entries()].map(([dong, arr]) => ({
    dong, n: arr.length, medAmount: median(arr.map((t) => t.amount)), medPy: median(arr.map(perPyeong)),
  })).sort((a, b) => b.n - a.n || a.dong.localeCompare(b.dong)).slice(0, topDongs);
  const months = new Map();
  for (const t of ok) months.set(t.date.slice(0, 6), (months.get(t.date.slice(0, 6)) || 0) + 1);
  return {
    n: ok.length,
    excluded: (list || []).length - ok.length,
    medAmount: median(ok.map((t) => t.amount)),
    medPy: median(ok.map(perPyeong)),
    monthly: [...months.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([ym, n]) => ({ ym, n })),
    dongs,
    recent: [...ok].sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount).slice(0, recent),
  };
}
