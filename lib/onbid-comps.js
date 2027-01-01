// v374: 공매 물건 옆에 붙일 실거래 비교. 화면 요소 없는 순수 함수.
import { lotOf } from './building.js';

// 공매 물건 종류 → 국토부 실거래 종류. 도시형생활주택은 건물에 따라 아파트로도 빌라로도 신고된다.
export function compTypes(kind) {
  const k = String(kind || '');
  if (/도시형/.test(k)) return ['rowhouse', 'apt'];
  if (/아파트|주상복합/.test(k)) return ['apt'];
  if (/오피스텔/.test(k)) return ['offi'];
  if (/다세대|연립|빌라/.test(k)) return ['rowhouse'];
  return [];
}
// 비교하지 않는 까닭. 없으면 ''
export function whyNoComps(x) {
  if (x.share) return '지분만 파는 물건이라 실거래와 비교하지 않아요.';
  if (/일괄|외\s*\d+\s*(?:건|개|세대)/.test(x.name || '')) return '여러 집을 묶어 파는 물건이라 실거래와 비교하지 않아요.';
  if (!compTypes(x.kind).length) return /주택/.test(x.kind || '') ? '단독·다가구주택은 땅과 건물 크기가 집마다 달라서 비교하지 않아요.' : '아파트·빌라·오피스텔만 실거래와 비교해 드려요.';
  if (!x.code || !x.dong || !(x.bld > 0)) return '주소나 면적이 없어 실거래를 찾지 못해요.';
  return '';
}

const num = (v) => { const n = Number(String(v ?? '').replace(/,/g, '').trim()); return Number.isFinite(n) && n > 0 ? n : null; };
// 국토부 원본 한 줄 → 공통 모양. 해제·직거래·지분 거래는 시세가 아니라서 버린다(null)
export function compRow(raw) {
  const s = (v) => String(v ?? '').trim();
  if (s(raw.cdealType) === 'O' || s(raw.dealingGbn) === '직거래' || /지분/.test(s(raw.shareDealingType))) return null;
  const amount = num(raw.dealAmount); const area = num(raw.excluUseAr);
  const date = `${s(raw.dealYear)}${s(raw.dealMonth).padStart(2, '0')}${s(raw.dealDay).padStart(2, '0')}`;
  if (!amount || !area || !/^\d{8}$/.test(date)) return null;
  return { date, amount, area, dong: s(raw.umdNm), jibun: s(raw.jibun), floor: s(raw.floor), year: num(raw.buildYear) };
}

const median = (a) => { const v = [...a].sort((p, q) => p - q); const h = v.length >> 1; return v.length ? (v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2) : null; };
const sameLot = (a, b) => { const x = lotOf(a); const y = lotOf(b); return !!x && !!y && x.plat === y.plat && x.bun === y.bun && x.ji === y.ji; };

// rows(compRow) → same: 같은 지번·같은 면적(±0.5㎡) 마지막 거래, lot: 같은 지번 거래 목록, near: 같은 동·면적 ±15%의 since 뒤 거래
export function buildComps(rows, { dong, jibun, area, since }) {
  const here = rows.filter((t) => t && t.dong === dong).sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount);
  const lot = jibun ? here.filter((t) => sameLot(t.jibun, jibun)) : [];
  const same = lot.filter((t) => Math.abs(t.area - area) <= 0.5);
  const near = here.filter((t) => t.date >= since && Math.abs(t.area / area - 1) <= 0.15);
  const v = near.map((t) => t.amount);
  const slim = ({ date, amount, area: a, floor }) => ({ date, amount, area: a, floor });
  return { same: same[0] ? { ...slim(same[0]), n: same.length } : null, lot: lot.slice(0, 8).map(slim), lotN: lot.length, near: { n: v.length, med: median(v), lo: v.length ? Math.min(...v) : null, hi: v.length ? Math.max(...v) : null } };
}

// 견줄 값: 같은 건물 같은 크기가 있으면 그것, 없으면 같은 동 중간값(3건 이상). below = 실거래보다 싸지는 첫 회차
export function judge(x, c) {
  const base = c?.same ? { kind: 'same', v: c.same.amount } : c?.near?.n >= 3 ? { kind: 'near', v: c.near.med } : null;
  if (!base || !x.min) return null;
  const below = x.min < base.v ? null : (x.later || []).find((r) => r.min < base.v) || null;
  return { ...base, diff: Math.round((x.min / base.v - 1) * 1000) / 10, below };
}
