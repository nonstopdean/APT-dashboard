// v336: 「내 매물 비교」 — 보고 있는 재개발 빌라·아파트를 6개까지 같은 기준으로 놓는다. 순수 함수(테스트하려고 import에 .js를 붙인다).
import { redevCost } from './redev-compare.js';
import { supplyPyeong } from './pyeong.js';
import { acqTax, moveInTax, brokerFee } from './acq-tax.js';
import { gainTax } from './gain-tax.js';
import { loanLimit, monthlyOf } from './loan-limit.js';
import { CHECK_IDS } from './buy-check.js';
import { hasShop, isNotHome } from './building.js';
import { GUESS_TIMES } from './public-price.js';

const PY = 3.305785; // ㎡ → 평
export const MAX_HOMES = 6;
export const HOMES_KEY = 'apt-dashboard-my-homes'; // 이 브라우저에만 저장(서버로 보내지 않음)
const NUM_FIELDS = ['buy', 'deposit', 'loan', 'fee', 'area', 'landAr', 'right', 'unit', 'years', 'build', 'sell', 'rentM', 'rentY'];

export function newHome(kind, code, id) {
  const base = { id: String(id), kind: kind === 'apt' ? 'apt' : 'villa', name: '', code: String(code || ''), dong: '', jibun: '', check: null, size: 'a84', gone: false, adj: '', stage: '', done: [], hosu: null, zoneId: '', rg: null };
  NUM_FIELDS.forEach((k) => { base[k] = ''; });
  if (base.kind === 'villa') base.years = '8';
  return base;
}

// v340: 지번 확인 결과 요약(비교표용). zone·bld가 ''면 못 받은 것, bld 'none'은 대장이 없는 것.
export function checkOf(z, b) {
  const all = b?.ok && Array.isArray(b.rows) ? b.rows : null;
  const main = (all || []).filter((r) => r.main);
  const rows = main.length ? main : all || [];
  const use = (r) => [r.purpose, r.purposeEtc].filter(Boolean).join(' · ');
  return {
    zone: z?.ok ? z.state : '', permit: !!(z?.ok && z.permit),
    bld: !all ? '' : rows.length ? 'ok' : 'none',
    approved: rows.map((r) => r.approved).filter(Boolean).sort()[0] || '', n: rows.length,
    warn: rows.some((r) => isNotHome(r.purpose) === true) ? 'nothome' : rows.some((r) => hasShop(use(r))) ? 'shop' : '',
  };
}
function cleanCheck(c) {
  if (!c || typeof c !== 'object') return null;
  const one = (v, list) => (list.includes(v) ? v : '');
  return {
    zone: one(c.zone, ['in', 'out', 'other']), permit: c.permit === true, bld: one(c.bld, ['ok', 'none']),
    approved: /^\d{8}$/.test(c.approved) ? String(c.approved) : '', n: Number.isInteger(c.n) && c.n > 0 ? c.n : 0, warn: one(c.warn, ['shop', 'nothome']),
  };
}
// v350: 건축물대장 전유부에서 고른 호수 { dong, ho, kind, area }
function cleanUnit(u) {
  if (!u || typeof u.ho !== 'string' || !u.ho) return null;
  return { dong: typeof u.dong === 'string' ? u.dong.slice(0, 20) : '', ho: u.ho.slice(0, 20), kind: u.kind === 'home' || u.kind === 'nothome' ? u.kind : '', area: Number(u.area) > 0 ? Number(u.area) : null };
}
// 호수를 고르면 빈 면적을 대장 면적으로 채운다. 앞에 자동으로 채운 면적은 바꾸고, 직접 넣은 면적은 두고.
export function pickUnit(h, u) {
  const hosu = cleanUnit(u);
  const auto = !h.area || h.area === String(h.hosu?.area ?? '');
  return { ...h, hosu, area: auto ? String(hosu?.area ?? '') : h.area };
}
// v354: 권리가액이 공시가격(만원)의 m배로 어림한 값이라는 표시
const cleanGuess = (g) => (g && Number.isInteger(g.pub) && g.pub > 0 && GUESS_TIMES.includes(g.m) ? { pub: g.pub, m: g.m } : null);
// 매물 고치기. 지역·동·지번이 바뀌면 예전 지번 확인 결과는 버린다.
export function editHome(h, p) {
  const moved = ['code', 'dong', 'jibun'].some((k) => k in p && p[k] !== h[k]);
  // 계약 전 확인은 다른 집으로 바꿀 때만 지운다(비어 있던 동·지번을 채우는 것은 같은 집)
  const other = ['code', 'dong', 'jibun'].some((k) => k in p && h[k] && p[k] !== h[k]);
  return { ...h, ...p, ...(moved ? { check: null, hosu: null } : {}), ...(moved && h.rg ? { right: '', rg: null } : {}), ...('right' in p ? { rg: null } : {}), ...(other ? { stage: '', done: [], zoneId: '' } : {}) };
}

// 저장분(JSON을 푼 값) → 쓸 수 있는 모양. 이상한 값은 빈칸, 6개까지.
export function cleanHomes(raw) {
  const num = (v) => { const s = String(v ?? '').trim(); return s !== '' && Number.isFinite(Number(s)) && Number(s) >= 0 ? s.slice(0, 12) : ''; };
  const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  const seen = new Set();
  const items = [];
  (Array.isArray(raw?.items) ? raw.items : []).forEach((x) => {
    const id = String(x?.id ?? '');
    if (!id || seen.has(id) || (x.kind !== 'villa' && x.kind !== 'apt') || items.length >= MAX_HOMES) return;
    seen.add(id);
    const h = { id, kind: x.kind, name: text(x.name, 30), code: /^\d{5}$/.test(x.code) ? String(x.code) : '', dong: text(x.dong, 20), jibun: text(x.jibun, 14), check: cleanCheck(x.check), size: x.size === 'a59' ? 'a59' : 'a84', gone: x.kind === 'villa' && x.gone === true, adj: x.adj === 'y' || x.adj === 'n' ? x.adj : '', stage: x.stage === 'before' || x.stage === 'after' ? x.stage : '', done: CHECK_IDS.filter((k) => Array.isArray(x.done) && x.done.includes(k)), hosu: x.kind === 'villa' ? cleanUnit(x.hosu) : null, zoneId: typeof x.zoneId === 'string' && /^[a-z0-9-]{1,30}$/.test(x.zoneId) ? x.zoneId : '', rg: x.kind === 'villa' ? cleanGuess(x.rg) : null };
    NUM_FIELDS.forEach((k) => { h[k] = num(x[k]); });
    items.push(h);
  });
  return { rate: raw && 'rate' in raw ? num(raw.rate) : '5', owned: ['0', '1', '2', '3'].includes(raw?.owned) ? raw.owned : '', first: raw?.first === true, temp: raw?.temp === true, broker: raw?.broker === true, income: num(raw?.income), debt: num(raw?.debt), sellCnt: ['1', '2', '3'].includes(raw?.sellCnt) ? raw.sellCnt : '1', live: ['0', '2', '5', '10'].includes(raw?.live) ? raw.live : '2', items };
}

// v348: 폰 ↔ PC로 옮기는 링크. 주소의 # 뒤에만 담아 서버로 가지 않는다. 소득·다른 대출은 담지 않는다(남에게 보낼 수 있어서).
export const LINK_KEY = '#homes=';
export function packHomes(st) {
  const { income, debt, items, ...rest } = st;
  const slim = items.map((h) => Object.fromEntries(Object.entries(h).filter(([, v]) => v !== '' && v !== null && v !== false)));
  const bytes = new TextEncoder().encode(JSON.stringify({ ...rest, items: slim }));
  return LINK_KEY + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// 읽을 수 없거나 매물이 없으면 null
export function unpackHomes(hash) {
  const s = String(hash || '');
  if (!s.startsWith(LINK_KEY) || s.length > 20000) return null;
  try {
    const bin = atob(s.slice(LINK_KEY.length).replace(/-/g, '+').replace(/_/g, '/'));
    const st = cleanHomes({ ...JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))), income: '', debt: '' });
    return st.items.length ? st : null;
  } catch (e) { return null; }
}
// 지금 목록에 더하기: 같은 매물(id)은 링크 쪽으로 바꾸고 나머지는 뒤에 붙인다. 6개를 넘는 것은 left. 집 수·이자율은 지금 것을 그대로 둔다.
export function mergeHomes(cur, inc) {
  const by = new Map(inc.items.map((h) => [h.id, h]));
  const all = [...cur.items.map((h) => by.get(h.id) || h), ...inc.items.filter((h) => !cur.items.some((x) => x.id === h.id))];
  return { st: { ...cur, items: all.slice(0, MAX_HOMES) }, left: Math.max(0, all.length - MAX_HOMES) };
}

const val = (s) => (String(s ?? '').trim() === '' ? NaN : Number(s)); // 빈칸은 0이 아니라 '모름'
const won = (s) => Math.round(val(s) * 10000); // 억 → 만원
const zero = (v) => (Number.isFinite(v) ? v : 0);

// h: 매물(금액은 '억' 글자), rate: 이자율 글자(%), region: /api/redev-compare 응답(없으면 시세 비교만 빈칸).
// buyer { owned, first, temp }의 owned가 있으면 취득세를 계산해 더한다(v344, place = { metro, adjusted } — 지역을 모르면 null).
// 금액은 만원. 값을 안 넣어 계산할 수 없는 칸은 null.
export function evalHome(h, { rate, region, buyer, place } = {}) {
  const villa = h.kind === 'villa';
  const buy = won(h.buy);
  const hasBuy = buy > 0;
  const taxOn = !!buyer?.owned;
  const tax = taxOn && place ? acqTax({ price: buy, area: val(h.area), apt: !villa, owned: Number(buyer.owned), first: buyer.first, temp: buyer.temp, gone: villa && h.gone, ...place }) : null;
  const lost = taxOn && !place; // 지역을 몰라 취득세를 못 내면 합계도 내지 않는다(적게 보이지 않게)
  const broker = taxOn && buyer.broker ? brokerFee(buy) : null;
  const later = taxOn && villa ? moveInTax(won(h.build)) : null; // 입주 때 내는 돈이라 처음 필요한 현금에는 넣지 않는다
  const fee = zero(won(h.fee)) + (tax ? tax.total : 0) + zero(broker);
  const deposit = zero(won(h.deposit));
  const out = {
    tax, broker, later, loan: null, monthly: monthlyOf(zero(won(h.loan)), val(rate)), gain: null, left: null, cash: hasBuy && !lost ? buy - deposit - zero(won(h.loan)) + fee : null,
    deposit, premium: null, extra: null, interest: null, stay: null, total: null,
    pyeong: null, perPy: null, target: null, targetN: 0, diff: null,
    landPy: null, dongMed: null, dongN: null, landDiff: null, missing: [],
  };
  // v347: 대출 한도. 이미 철거된 입주권은 은행이 집값을 따로 매겨 계산하지 않는다.
  if (taxOn && place && !(villa && h.gone)) {
    out.loan = loanLimit({ price: buy, ...place, owned: Number(buyer.owned), first: buyer.first, temp: buyer.temp, deposit, income: val(buyer.income), debt: zero(val(buyer.debt)), rate: val(rate) });
    if (out.loan) out.loan.over = zero(won(h.loan)) > Math.round(out.loan.max); // 넣은 대출이 한도보다 큼
  }
  if (!hasBuy) out.missing.push('매수가');
  if (lost) out.missing.push('지역');
  let key = null;
  if (villa) {
    key = h.size === 'a59' ? 'a59' : 'a84';
    out.pyeong = supplyPyeong(key === 'a59' ? 59 : 84);
    const right = won(h.right); const unit = won(h.unit);
    if (!Number.isFinite(right)) out.missing.push('권리가액');
    if (!(unit > 0)) out.missing.push('조합원 분양가');
    if (!Number.isFinite(val(h.years))) out.missing.push('입주까지');
    if (!Number.isFinite(val(rate))) out.missing.push('이자율');
    if (hasBuy && Number.isFinite(right)) out.premium = buy - right;
    const r = redevCost({ buy, right, unit, years: val(h.years), rate: val(rate), target: NaN });
    // v352: 이주한 뒤 새 집에 들어갈 때까지 살 집 월세(만원 × 12 × 년). 둘 중 하나라도 비면 모름(합계에 안 넣음)
    const stay = val(h.rentM) * 12 * val(h.rentY);
    if (Number.isFinite(stay)) out.stay = stay;
    if (r && !lost) { out.extra = r.extra; out.interest = r.interest; out.total = r.total + fee + zero(later) + zero(out.stay); }
    const land = val(h.landAr);
    if (hasBuy && land > 0) out.landPy = buy / (land / PY);
    const g = (region?.dongs || []).find((x) => x.dong === String(h.dong || '').trim());
    if (g) {
      out.dongN = g.inn.n;
      if (g.inn.n >= 5 && g.inn.medLandPy > 0) {
        out.dongMed = g.inn.medLandPy;
        if (out.landPy) out.landDiff = out.landPy / out.dongMed - 1;
      }
    }
  } else {
    const area = val(h.area);
    if (!(area > 0)) out.missing.push('전용면적');
    out.pyeong = supplyPyeong(area);
    key = area >= 57 && area < 62 ? 'a59' : area >= 80 && area < 88 ? 'a84' : null; // API의 신축 목표가와 같은 범위
    if (hasBuy && !lost) out.total = buy + fee;
  }
  if (out.total != null && out.pyeong) out.perPy = out.total / out.pyeong;
  const t = key ? region?.targets?.[key] : null;
  if (t) { out.targetN = t.n; out.target = t.med ?? null; }
  if (out.total != null && out.target > 0) out.diff = out.target - out.total;
  // v346: 팔 때 양도세. 세금에서 빼 주는 돈은 매수가 + 분담금 + 취득세·중개비(자동 계산분)만. 이자와 직접 넣은 비용은 넣지 않는다.
  const sell = won(h.sell);
  if (sell > 0 && place && !lost) {
    const cost = buy + (villa ? out.extra ?? NaN : 0) + (tax ? tax.total : 0) + zero(broker) + zero(later);
    out.gain = gainTax({ sell, cost, count: Number(buyer?.sellCnt || 1), live: Number(buyer?.live ?? 2), adjusted: place.adjusted });
    if (out.gain && out.total != null) out.left = sell - out.total - out.gain.total;
  }
  return out;
}

// 값이 있는 매물이 2개 이상이고 서로 다를 때만 가장 낮은 값(아니면 null).
export function lowest(values) {
  const v = (values || []).filter(Number.isFinite);
  if (v.length < 2) return null;
  const m = Math.min(...v);
  return m === Math.max(...v) ? null : m;
}

// v353: 얼마까지 주고 사도 되나 — 다 합친 돈이 신축 시세와 같아지는 매수가(100만원 아래 버림)를 거꾸로 찾는다.
// 권리가액·분양가는 매수가와 상관없이 정해진 값이라 그대로 두고, 이자·취득세·중개비는 매수가마다 다시 계산한다.
// 공짜여도 손해면 0, 계산할 수 없으면 null.
export function fairPrice(h, ctx) {
  const ok = (m) => { const r = evalHome({ ...h, buy: String(m / 100) }, ctx); return r.diff == null ? null : r.diff >= 0; }; // m: 100만원 단위
  if (ok(1) == null) return null;
  let lo = 0; let hi = 10000; // 100억
  while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (ok(mid)) lo = mid; else hi = mid; }
  return lo * 100;
}
// 계획이 틀어질 때. 늦어지면 이자와 (넣었다면) 월세 기간도 같이 늘어난다.
export const WHAT_IFS = [
  { id: 'base', label: '지금 넣은 대로' },
  { id: 'late', label: '입주가 2년 늦어지면', late: 2 },
  { id: 'unit', label: '조합원 분양가가 10% 오르면', unit: 1.1 },
  { id: 'fall', label: '신축 시세가 10% 내리면', target: 0.9 },
  { id: 'all', label: '세 가지가 다 겹치면', late: 2, unit: 1.1, target: 0.9 },
];
export function whatIfs(h, ctx) {
  if (h.kind !== 'villa' || evalHome(h, ctx).diff == null) return null;
  const add = (s, n) => (Number.isFinite(val(s)) ? String(val(s) + n) : s);
  return WHAT_IFS.map(({ id, label, late = 0, unit = 1, target = 1 }) => {
    const h2 = { ...h, years: add(h.years, late), rentY: add(h.rentY, late), unit: String(val(h.unit) * unit) };
    const targets = Object.fromEntries(Object.entries(ctx.region.targets).map(([k, t]) => [k, t && { ...t, med: t.med == null ? null : t.med * target }]));
    const c2 = { ...ctx, region: { ...ctx.region, targets } };
    return { id, label, diff: evalHome(h2, c2).diff, fair: fairPrice(h2, c2) };
  });
}
