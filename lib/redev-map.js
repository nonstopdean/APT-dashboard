// v356: 재개발 구역 지도 — 순수 함수. 브이월드 필지(토지이용계획)를 약 2.7m 칸에 칠해 구역 모양을 만든다.
// 칸 번호는 전국 공통이라 조각(타일)끼리 이어 붙는다. 경계는 필지를 모은 것이라 고시 도면과 조금 다를 수 있다.
import { zoneStateOf, isRedevName } from './redev-compare.js';

export const N = 100; // 타일 한 변의 칸 수
export const T_LAT = 0.0025;
export const T_LNG = 0.003;
export const BLOCK = 8; // 저장은 8×8 타일씩 한 키
export const MAX_TILES = 1400; // 한 번에 볼 수 있는 타일
export const ASK_TILES = 160; // 이보다 넓게 보면 저장된 것만(새로 묻지 않음)

export const tileId = (y, x) => `${y}_${x}`;
export const blockId = (y, x) => `${Math.floor(y / BLOCK)}_${Math.floor(x / BLOCK)}`;
// 지도 범위 → 타일 번호 범위(양 끝 포함)
export function tileRange(b) {
  return { y0: Math.floor(b.swLat / T_LAT), y1: Math.floor(b.neLat / T_LAT), x0: Math.floor(b.swLng / T_LNG), x1: Math.floor(b.neLng / T_LNG) };
}
export const tileCount = (r) => (r.y1 - r.y0 + 1) * (r.x1 - r.x0 + 1);
// 가운데에 가까운 순
export function tilesOf(r) {
  const cy = (r.y0 + r.y1) / 2; const cx = (r.x0 + r.x1) / 2; const out = [];
  for (let y = r.y0; y <= r.y1; y += 1) for (let x = r.x0; x <= r.x1; x += 1) out.push([y, x]);
  return out.sort((a, b) => Math.hypot(a[0] - cy, a[1] - cx) - Math.hypot(b[0] - cy, b[1] - cx));
}

const splitTop = (s) => {
  const out = []; let depth = 0; let cur = '';
  for (const ch of String(s || '')) {
    if (ch === '(') depth += 1; else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
};
// 필지 하나의 지역·지구 이름. '접함/접합'(경계만 닿음)은 뺀다. 개수가 안 맞으면 모두 둔다.
export function namesOf(props) {
  const n = splitTop(props?.prpos_area_dstrc_nm_list);
  const c = splitTop(props?.cnflc_at_nm_list);
  return n.length === c.length ? n.filter((_, i) => !/^접[함합]$/.test(c[i])) : n;
}
// 정비구역에 일부만 걸친 필지인가('저촉'). 긴 도로가 많아 통째로 칠하면 구역이 부풀어 보인다.
export function onlyTouched(props) {
  const n = splitTop(props?.prpos_area_dstrc_nm_list); const c = splitTop(props?.cnflc_at_nm_list);
  if (n.length !== c.length) return false;
  const hit = c.filter((_, i) => zoneStateOf([n[i]]) === 'in' || zoneStateOf([n[i]]) === 'other');
  return hit.length > 0 && hit.every((x) => x !== '포함');
}
// 1 = 재개발·재건축 정비구역, 2 = 방식이 다른 정비, 0 = 해당 없음
export function kindOf(names) {
  const s = zoneStateOf(names);
  return s === 'in' ? 1 : s === 'other' ? 2 : 0;
}
export const otherNameOf = (names) => names.find((n) => !isRedevName(n) && zoneStateOf([n]) === 'other') || null;

// 필지 모양(경도,위도)을 타일 칸에 칠한다. 칸 가운데가 안에 들면 칠함(짝홀 규칙이라 구멍도 맞다).
export function paint(grid, geom, ty, tx, val) {
  const polys = geom?.type === 'Polygon' ? [geom.coordinates] : geom?.type === 'MultiPolygon' ? geom.coordinates : [];
  const gx = (lng) => (lng / T_LNG - tx) * N; const gy = (lat) => (lat / T_LAT - ty) * N;
  polys.forEach((rings) => {
    const segs = [];
    let lo = Infinity; let hi = -Infinity;
    rings.forEach((r) => {
      for (let i = 0; i + 1 < r.length; i += 1) {
        const a = [gx(r[i][0]), gy(r[i][1])]; const b = [gx(r[i + 1][0]), gy(r[i + 1][1])];
        segs.push([a, b]); lo = Math.min(lo, a[1], b[1]); hi = Math.max(hi, a[1], b[1]);
      }
    });
    for (let y = Math.max(0, Math.floor(lo)); y <= Math.min(N - 1, Math.ceil(hi)); y += 1) {
      const cy = y + 0.5; const xs = [];
      segs.forEach(([a, b]) => { if ((a[1] <= cy) !== (b[1] <= cy)) xs.push(a[0] + ((cy - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); });
      xs.sort((p, q) => p - q);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        for (let x = Math.max(0, Math.ceil(xs[i] - 0.5)); x < Math.min(N, xs[i + 1] - 0.5); x += 1) grid[y * N + x] = val;
      }
    }
  });
}
// 칠한 칸 → [시작, 길이, 시작, 길이 …]
export function toRuns(grid, val) {
  const out = [];
  for (let i = 0; i < grid.length; i += 1) {
    if (grid[i] !== val) continue; // eslint-disable-line no-continue
    let j = i; while (j < grid.length && grid[j] === val) j += 1;
    out.push(i, j - i); i = j;
  }
  return out;
}

// 꺾은선 줄이기(더글러스-포이커, 단위 = 칸)
function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = 1; keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let m = 0; let k = -1;
    const [x1, y1] = pts[a]; const [x2, y2] = pts[b]; const L = Math.hypot(x2 - x1, y2 - y1);
    for (let i = a + 1; i < b; i += 1) {
      const [x, y] = pts[i];
      const d = L ? Math.abs((x2 - x1) * (y1 - y) - (x1 - x) * (y2 - y1)) / L : Math.hypot(x - x1, y - y1);
      if (d > m) { m = d; k = i; }
    }
    if (m > tol) { keep[k] = 1; st.push([a, k], [k, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const ringArea = (p) => { let s = 0; for (let i = 0; i < p.length - 1; i += 1) s += p[i][0] * p[i + 1][1] - p[i + 1][0] * p[i][1]; return s / 2; };

// 타일들 → 이어진 구역들. tiles = { 'y_x': 0(빈 곳) | { r, o, d, at, reg, on } }. 모르는 타일은 아예 없다.
// 각 구역: { kind, paths(위도·경도), area(㎡), center, dongs, reg, partial(모르는 타일과 맞닿음), has(lat,lng) }
export function buildZones(tiles, { minCells = 40, minHole = 25 } = {}) {
  const ids = Object.keys(tiles).filter((k) => tiles[k] && (tiles[k].r?.length || tiles[k].o?.length)).map((k) => k.split('_').map(Number));
  if (!ids.length) return [];
  const y0 = Math.min(...ids.map((t) => t[0])); const x0 = Math.min(...ids.map((t) => t[1]));
  const H = (Math.max(...ids.map((t) => t[0])) - y0 + 1) * N + 2; const W = (Math.max(...ids.map((t) => t[1])) - x0 + 1) * N + 2;
  const g = new Uint8Array(W * H); // 가장자리 한 칸은 늘 0
  ids.forEach(([ty, tx]) => {
    const t = tiles[tileId(ty, tx)];
    [[t.r, 1], [t.o, 2]].forEach(([runs, v]) => {
      for (let i = 0; i + 1 < (runs?.length || 0); i += 2) {
        for (let k = runs[i]; k < runs[i] + runs[i + 1]; k += 1) g[((ty - y0) * N + Math.floor(k / N) + 1) * W + (tx - x0) * N + (k % N) + 1] = v;
      }
    });
  });
  const lab = new Int32Array(W * H); const out = []; const stack = [];
  const dLat = T_LAT / N; const dLng = T_LNG / N;
  const latOf = (gy) => (y0 * N + gy - 1) * dLat; const lngOf = (gx) => (x0 * N + gx - 1) * dLng;
  for (let s = 0; s < g.length; s += 1) {
    if (!g[s] || lab[s]) continue; // eslint-disable-line no-continue
    const id = out.length + 1; const v = g[s]; const cells = []; lab[s] = id; stack.push(s);
    while (stack.length) {
      const c = stack.pop(); cells.push(c);
      [c - 1, c + 1, c - W, c + W].forEach((q) => { if (g[q] === v && !lab[q]) { lab[q] = id; stack.push(q); } });
    }
    let sx = 0; let sy = 0; const seen = new Set(); let partial = false; const next = new Map();
    const edge = (a, b) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
    cells.forEach((c) => {
      const x = c % W; const y = (c - x) / W; sx += x; sy += y;
      const ty = y0 + Math.floor((y - 1) / N); const tx = x0 + Math.floor((x - 1) / N);
      seen.add(tileId(ty, tx));
      const mx = (x - 1) % N; const my = (y - 1) % N;
      if ((mx === 0 && tiles[tileId(ty, tx - 1)] === undefined) || (mx === N - 1 && tiles[tileId(ty, tx + 1)] === undefined)
        || (my === 0 && tiles[tileId(ty - 1, tx)] === undefined) || (my === N - 1 && tiles[tileId(ty + 1, tx)] === undefined)) partial = true;
      // 칸 모서리 (x,y)~(x+1,y+1), 안쪽이 왼쪽에 오게 돈다
      if (lab[c - W] !== id) edge(c, c + 1);
      if (lab[c + 1] !== id) edge(c + 1, c + 1 + W);
      if (lab[c + W] !== id) edge(c + 1 + W, c + W);
      if (lab[c - 1] !== id) edge(c + W, c);
    });
    const rings = [];
    next.forEach((_, start) => {
      while (next.get(start)?.length) {
        const ring = [start]; let p = start;
        do { p = next.get(p).pop(); ring.push(p); } while (p !== start);
        rings.push(ring.map((q) => [q % W, Math.floor(q / W)]));
      }
    });
    const small = cells.length < minCells;
    const paths = small ? [] : rings.filter((r) => { const a = ringArea(r); return a > 0 || -a >= minHole; })
      .map((r) => simplify(r, 1.1)).filter((r) => r.length > 3).map((r) => r.map(([x, y]) => [latOf(y), lngOf(x)]));
    const lat = latOf(sy / cells.length + 0.5); const lng = lngOf(sx / cells.length + 0.5);
    const dongs = {}; let reg = null; let other = null;
    seen.forEach((k) => {
      const t = tiles[k]; Object.entries(t.d || {}).forEach(([d, n]) => { dongs[d] = (dongs[d] || 0) + n; });
      if (t.reg && (!reg || t.reg > reg)) reg = t.reg; if (t.on) other = t.on;
    });
    out.push({
      id: `${v}:${lat.toFixed(4)},${lng.toFixed(4)}`, kind: v, small, paths, partial,
      area: Math.round(cells.length * dLat * 110990 * dLng * 111320 * Math.cos((lat * Math.PI) / 180)),
      center: { lat, lng }, dongs: Object.entries(dongs).sort((a, b) => b[1] - a[1]).map((d) => d[0]), reg, other: v === 2 ? other : null,
      has: (la, ln) => lab[(Math.floor(la / dLat) - y0 * N + 1) * W + Math.floor(ln / dLng) - x0 * N + 1] === id
        && Math.floor(ln / dLng) >= x0 * N && Math.floor(ln / dLng) - x0 * N + 2 < W,
    });
  }
  return out.filter((z) => !z.small);
}

// 정리해 둔 구역(기준점 at)과 맞춘다. 길 하나 사이로 붙은 구역은 한 덩어리에 이름이 둘 이상일 수 있다.
export const nameZones = (zones, known) => zones.map((z) => ({ ...z, known: z.kind === 1 ? (known || []).filter((k) => k.at && z.has(k.at[0], k.at[1])) : [] }));

// 시청 고시 가운데 이 구역 것: 구역 이름이 든 것, 이름을 모르면 같은 동의 것(same=false)
export function noticesOf(zone, items) {
  const keys = zone.known.flatMap((k) => k.keys || []);
  const flat = (s) => String(s || '').replace(/\s/g, '');
  const hit = (items || []).filter((x) => keys.some((k) => flat(x.title).includes(k)));
  if (hit.length || keys.length) return hit.map((x) => ({ ...x, same: true }));
  return (items || []).filter((x) => zone.dongs.slice(0, 2).some((d) => flat(x.title).includes(d)) && /정비|재개발|재건축/.test(x.title)).map((x) => ({ ...x, same: false }));
}
