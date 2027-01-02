// v383: 경·공매에서 담은 물건을 다른 기기로 옮기는 링크. 내용은 주소의 # 뒤에만 있어 서버로 가지 않는다. 화면 요소 없는 순수 함수.
import { cleanStars, MAX_STARS } from './onbid-stars.js';
import { cleanAuctions, MAX_AUCTIONS } from './auction.js';

export const SALE_LINK = '#sale=';
const slim = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false));
// 공매는 열 때 최신 값을 다시 받으므로 알아보는 데 필요한 칸만 담는다(메모가 있는 경매는 전부)
export function packSale({ stars = [], auctions = [] }) {
  const s = stars.map(({ sido, at, x }) => { const { later, prpt, org, due, url, ...rest } = x; return { sido, at, x: slim(rest) }; });
  const bytes = new TextEncoder().encode(JSON.stringify({ s, a: auctions.map(({ id, ...h }) => slim(h)) }));
  let bin = ''; bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return SALE_LINK + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// 읽을 수 없거나 담긴 것이 없으면 null
export function unpackSale(hash, sidos, codes) {
  const h = String(hash || '');
  if (!h.startsWith(SALE_LINK) || h.length > 120000) return null;
  try {
    const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(h.slice(SALE_LINK.length).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
    const r = { stars: cleanStars(d?.s, sidos), auctions: cleanAuctions(d?.a, codes) };
    return r.stars.length + r.auctions.length ? r : null;
  } catch { return null; }
}
// 지금 목록에 더하기. 같은 경매는 링크 쪽으로 바꾸고, 같은 공매는 지금 것을 둔다(지금 값은 어차피 새로 받는다). left = 자리가 없어 못 담은 수
export function mergeSale(cur, inc) {
  const by = new Map(inc.auctions.map((h) => [h.id, h]));
  const a = [...cur.auctions.map((h) => by.get(h.id) || h), ...inc.auctions.filter((h) => !cur.auctions.some((x) => x.id === h.id))];
  const s = [...cur.stars, ...inc.stars.filter((n) => !cur.stars.some((c) => c.x.id === n.x.id))];
  return { stars: s.slice(0, MAX_STARS), auctions: a.slice(0, MAX_AUCTIONS), left: Math.max(0, s.length - MAX_STARS) + Math.max(0, a.length - MAX_AUCTIONS) };
}
