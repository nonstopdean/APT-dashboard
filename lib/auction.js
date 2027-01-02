// v382: 법원 경매 물건을 직접 담아 관리. 화면 요소 없는 순수 함수. 금액은 만원, 날짜는 YYYYMMDD.
// 법원 경매는 공식 자료 통로(오픈API)가 없고, 법원경매정보 사이트는 많이 조회하면 접속을 막는다 → 자동으로 긁어 오지 않는다.
import { lotOf } from './building.js';
import { regionOfOnbid, lotOfName } from './onbid.js';

export const AUCTION_KEY = 'apt-dashboard-auctions';
export const SALE_TAB_KEY = 'apt-dashboard-sale-tab'; // 경·공매에서 마지막에 본 탭('onbid' | 'court')
export const MAX_AUCTIONS = 30;
export const KINDS = ['아파트', '다세대(빌라)', '연립주택', '오피스텔', '도시형생활주택', '단독·다가구', '상가', '토지', '기타'];
export const CUTS = [20, 30];

const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const num = (v) => { const n = typeof v === 'string' ? (v.trim() ? Number(v.replace(/,/g, '')) : NaN) : v; return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null; };
export function dateOf(v) {
  const s = String(v ?? '').replace(/\D/g, '');
  if (s.length !== 8) return '';
  const d = new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6)));
  return d.toISOString().slice(0, 10).replace(/-/g, '') === s ? s : '';
}
// "2026 타경 1234" → "2026타경1234". 아니면 ''
export function caseNo(v) { const m = String(v ?? '').match(/((?:19|20)\d{2})\s*타경\s*(\d{1,7})/); return m ? `${m[1]}타경${Number(m[2])}` : ''; }

// 저장값·입력값 검사. 사건번호와 지역이 없으면 버린다
export function cleanAuction(h, codes) {
  const no = caseNo(h?.no);
  if (!no || !codes.has(h.code)) return null;
  const jibun = str(h.jibun, 20);
  return {
    id: str(h.id, 40), no, item: str(String(h.item ?? ''), 6).replace(/\D/g, '') || '1', court: str(h.court, 30), code: h.code, dong: str(h.dong, 30), jibun: lotOf(jibun) ? jibun : '',
    kind: KINDS.includes(h.kind) ? h.kind : '기타', area: num(h.area) || null, eval: num(h.eval) || null, min: num(h.min) || null, min0: num(h.min0) || num(h.min) || null,
    date: dateOf(h.date), fails: num(h.fails), carry: num(h.carry), cut: CUTS.includes(h.cut) ? h.cut : 30, share: h.share === true, memo: str(h.memo, 300),
  };
}
export const auctionId = (h) => `${h.court}|${h.no}|${h.item}`;
export function cleanAuctions(raw, codes) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).map((h) => cleanAuction(h, codes)).filter((h) => { const k = h && auctionId(h); if (!k || seen.has(k)) return false; seen.add(k); return true; }).map((h) => ({ ...h, id: auctionId(h) })).slice(0, MAX_AUCTIONS);
}
// 넣기·고치기. oldId = 고치는 물건. 처음 담은 최저가(min0)는 지킨다
export function putAuction(list, h, oldId = '') {
  const next = { ...h, id: auctionId(h) };
  if (list.some((x) => x.id === next.id && x.id !== oldId)) return { list, dup: true };
  const old = list.find((x) => x.id === oldId);
  if (old) return { list: list.map((x) => (x === old ? { ...next, min0: old.min0 || next.min } : x)) };
  if (list.length >= MAX_AUCTIONS) return { list, full: true };
  return { list: [{ ...next, min0: next.min }, ...list] };
}

const dayNo = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6)) / 864e5;
// 매각기일까지 남은 날. 지났으면 음수, 모르면 null
export const daysLeft = (h, today) => (h.date ? dayNo(h.date) - dayNo(today) : null);
export function sortAuctions(list, today) {
  const k = (h) => { const n = daysLeft(h, today); return n == null ? 1e6 : n < 0 ? 2e6 - n : n; };
  return [...list].sort((a, b) => k(a) - k(b) || a.id.localeCompare(b.id));
}
// 유찰될 때마다 cut% 내려간 어림값(만원). 실제 값은 법원이 정한다
export const nextMins = (min, cut, n = 3) => (min ? Array.from({ length: n }, (_, i) => Math.round(min * (1 - cut / 100) ** (i + 1))) : []);
// 낙찰값 말고 떠안을 보증금까지 더한 돈. 보증금을 안 적었으면 null(0과 다르다)
export const withCarry = (h) => (h.min && h.carry != null ? h.min + h.carry : null);
// 실거래 비교 부품(OnbidComps)에 넘길 모양
export const asComp = (h) => ({ id: h.id, code: h.code, dong: h.dong, jibun: h.jibun, bld: h.area, kind: h.kind, share: h.share, name: '', direct: false, min: h.min, later: nextMins(h.min, h.cut).map((min, i) => ({ to: '', min, k: i + 1 })) });

const wonOf = (s) => Math.round(Number(s.replace(/,/g, '')) / 1e4);
const SIDO = '(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청?[북남]|충청[북남]|전라?[북남]|전라[북남]|경상?[북남]|경상[북남]|제주)[가-힣]*';
// 법원경매정보 화면에서 복사한 글 → 칸 값. 찾은 것만 담고, 못 찾은 칸은 넣지 않는다(사람이 확인·수정).
export function parseAuctionText(text, groups, today) {
  const t = String(text || '').replace(/ /g, ' ').slice(0, 20000);
  const one = t.replace(/\s+/g, ' ');
  const out = {};
  const no = caseNo(one); if (no) out.no = no;
  const court = one.match(/([가-힣]{2,10}지방법원(?:\s*[가-힣]{2,6}지원)?)/); if (court) out.court = court[1].replace(/\s+/g, ' ');
  const item = one.match(/물건\s*번호\s*:?\s*(\d{1,3})(?![\d,.])/); if (item) out.item = item[1];
  // 주소: 시·도 이름으로 시작하는 첫 자리 중 우리 지역 목록에 있는 것
  for (const m of one.matchAll(new RegExp(`(?:^|[\\s:\\[(])(${SIDO})\\s+([^\\s]+)\\s+([^\\s]+)`, 'g'))) {
    const g = regionOfOnbid(groups, m[1], `${m[2]} ${m[3]}`, '');
    if (!g) continue;
    out.code = g.code;
    const rest = one.slice(m.index + m[0].indexOf(m[1]), m.index + 160);
    const emd = rest.split(' ').slice(1, 6).map((w) => w.replace(/[,()]/g, '')).find((w) => /^[가-힣0-9·]+(?:동|읍|면|가)$/.test(w) && !/^\d/.test(w));
    const par = rest.match(/\(([가-힣0-9]+(?:동|가))[,)\s]/);
    if (emd) { const l = lotOfName(rest, emd); out.dong = l.ri ? `${emd} ${l.ri}` : emd; if (l.jibun) out.jibun = l.jibun; } else if (par) out.dong = par[1];
    break;
  }
  const kind = [[/아파트|주상복합/, '아파트'], [/도시형\s*생활/, '도시형생활주택'], [/오피스텔/, '오피스텔'], [/다세대|빌라/, '다세대(빌라)'], [/연립/, '연립주택'], [/단독|다가구/, '단독·다가구'], [/상가|근린생활/, '상가']].find(([re]) => re.test(one));
  if (kind) out.kind = kind[1];
  const ar = one.match(/(?:전용(?:면적)?|전유부분?|건물\s*(?:면적)?)[^㎡]{0,60}?(\d+(?:\.\d+)?)\s*㎡/) || (() => { const a = [...one.matchAll(/(\d+(?:\.\d+)?)\s*㎡/g)]; return a.length === 1 ? a[0] : null; })();
  if (ar) out.area = Number(ar[1]);
  if (/지분\s*(?:매각|\d|경매)|\d+\s*분의\s*\d+\s*지분/.test(one)) out.share = true;
  // 금액: 이름표 뒤 첫 숫자. 표 머리글이 붙어 있으면("감정평가액 최저매각가격 5억 3.5억") 둘째 숫자가 최저가
  const money = [...one.matchAll(/\d{1,3}(?:,\d{3}){2,}/g)].map((m) => ({ i: m.index, v: wonOf(m[0]) }));
  const after = (re) => { const m = one.match(re); const at = m ? m.index + m[0].length : -1; const k = m ? money.findIndex((x) => x.i >= at && x.i - at <= 40) : -1; return k; };
  let ev = after(/감정\s*(?:평가)?\s*(?:액|금액|가격|가)/); let mn = after(/최저\s*(?:매각)?\s*(?:입찰)?\s*(?:가격|가)/);
  if (ev >= 0 && ev === mn) mn = ev + 1 < money.length ? ev + 1 : -1;
  if (ev < 0 && mn < 0 && money.length === 2 && money[1].v <= money[0].v) { ev = 0; mn = 1; }
  if (ev >= 0) out.eval = money[ev].v;
  if (mn >= 0) out.min = money[mn].v;
  const dates = [...one.matchAll(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/g)].map((m) => ({ i: m.index, d: dateOf(`${m[1]}${m[2].padStart(2, '0')}${m[3].padStart(2, '0')}`) })).filter((x) => x.d);
  const lab = one.search(/매각\s*기일/);
  const dt = dates.find((x) => lab >= 0 && x.i > lab && x.i - lab < 40) || dates.filter((x) => x.d >= today).sort((a, b) => a.d.localeCompare(b.d))[0];
  if (dt) out.date = dt.d;
  const f = one.match(/유찰\s*(?:횟수)?\s*:?\s*(\d{1,2})\s*(?:회|번)/) || one.match(/유찰\s*횟수\s*:?\s*(\d{1,2})(?![\d,.])/); if (f) out.fails = Number(f[1]);
  return out;
}
