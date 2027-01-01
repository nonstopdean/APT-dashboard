// v376: 관심 공매 물건. 저장은 브라우저에만 하고, 볼 때마다 /api/onbid 최신 목록과 견준다. 화면 요소 없는 순수 함수.
import { USES } from './onbid.js';

export const STAR_KEY = 'apt-dashboard-onbid-stars';
export const MAX_STARS = 30;
const str = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const stamp = (v) => (typeof v === 'string' && /^\d{12}$/.test(v) ? v : '');

// 저장값 검사: 모양이 이상한 것은 버린다. 한 건 = { sido, at(저장한 때), x(저장할 때 본 물건) }
export function cleanStars(raw, sidos) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).map((s) => {
    const x = s?.x; const id = str(x?.id, 60);
    if (!id || seen.has(id) || !sidos.includes(s.sido) || !USES.some(([k]) => k === x.use) || !stamp(s.at)) return null;
    seen.add(id);
    return { sido: s.sido, at: s.at, x: {
      id, use: x.use, kind: str(x.kind, 40), name: str(x.name, 300), code: typeof x.code === 'string' && /^\d{5}$/.test(x.code) ? x.code : null,
      sgg: str(x.sgg, 40), dong: str(x.dong, 40), jibun: str(x.jibun, 20), eval: num(x.eval), min: num(x.min), rate: num(x.rate),
      from: stamp(x.from), to: stamp(x.to), url: /^https:\/\/www\.onbid\.co\.kr\//.test(x.url) ? str(x.url, 400) : '',
      later: (Array.isArray(x.later) ? x.later : []).map((l) => ({ to: stamp(l?.to), min: num(l?.min) })).filter((l) => l.min != null).slice(0, 6),
      fails: num(x.fails) ?? 0, direct: x.direct === true, share: x.share === true, land: num(x.land), bld: num(x.bld),
      prpt: str(x.prpt, 40), org: str(x.org, 60), due: str(x.due, 60),
    } };
  }).filter(Boolean).slice(0, MAX_STARS);
}

// 담기/빼기. 꽉 찼으면 full: true (있던 것을 몰래 지우지 않는다)
export function toggleStar(stars, sido, x, now) {
  if (stars.some((s) => s.x.id === x.id)) return { stars: stars.filter((s) => s.x.id !== x.id), on: false };
  if (stars.length >= MAX_STARS) return { stars, full: true };
  return { stars: [{ sido, at: now, x }, ...stars], on: true };
}

// 온비드 자료는 몇 시간 늦을 수 있다 → 이미 마감된 회차면 다음 회차로 넘긴다. 남은 회차가 없으면 ended
export function roundNow(x, now) {
  if (x.direct || !x.to || x.to >= now) return { x, ended: false };
  const i = x.later.findIndex((l) => l.to && l.to >= now);
  if (i < 0) return { x, ended: true };
  const l = x.later[i];
  return { ended: false, x: { ...x, from: '', to: l.to, min: l.min, rate: x.eval ? Math.round((l.min / x.eval) * 1000) / 10 : null, later: x.later.slice(i + 1) } };
}

const dayNo = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)) / 864e5;
// data = 그 시·도·용도의 /api/onbid 응답(아직이면 undefined).
// state: wait 확인 중 / error 못 받음 / gone 목록에 없음 / ended 회차 끝남 / direct 바로 계약 / open 입찰 중 / soon 입찰 전 / tbd 일정 미정
export function starStatus(star, data, now) {
  const fresh = data?.ok ? (data.items || []).find((i) => i.id === star.x.id) : null;
  if (!fresh) return { x: star.x, state: !data ? 'wait' : data.ok && !data.cut ? 'gone' : 'error', diff: null, left: null };
  const { x, ended } = roundNow(fresh, now);
  const state = x.direct ? 'direct' : ended ? 'ended' : !x.to ? 'tbd' : x.from && x.from > now ? 'soon' : x.from ? 'open' : 'next';
  return { x, state, diff: x.min != null && star.x.min != null ? x.min - star.x.min : null, left: !x.direct && !ended && x.to ? dayNo(x.to) - dayNo(now) : null };
}

// 마감 가까운 순 → 바로 계약 → 일정 미정 → 아직 모름 → 끝난 것
const ORDER = { direct: 1, tbd: 2, wait: 3, error: 3, ended: 4, gone: 5 };
export const sortStars = (rows) => [...rows].sort((a, b) => (ORDER[a.state] || 0) - (ORDER[b.state] || 0) || String(a.x.to || '9').localeCompare(String(b.x.to || '9')) || a.x.id.localeCompare(b.x.id));
