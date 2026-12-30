// v356: 재개발 구역 지도 — 순수 함수. 브이월드 필지(토지이용계획)를 약 2.7m 칸에 칠해 구역 모양을 만든다.
// 칸 번호는 전국 공통이라 조각(타일)끼리 이어 붙는다. 경계는 필지를 모은 것이라 고시 도면과 조금 다를 수 있다.
import { zoneStateOf, isRedevName } from './redev-compare.js';

export const N = 100; // 타일 한 변의 칸 수
export const T_LAT = 0.0025;
export const T_LNG = 0.003;
export const BLOCK = 8; // 저장은 8×8 타일씩 한 키
export const MAX_TILES = 1400; // 한 번에 볼 수 있는 타일
export const ASK_TILES = 260; // 이보다 넓게 보면 저장된 것만(새로 묻지 않음)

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
// 정비구역에 일부만 걸친 필지인가('저촉'). 긴 도로가 많아 통째로 칠하면 구역이 5~16% 부풀어서 칠하지 않는다.
function onlyTouched(props, names) {
  const n = splitTop(props?.prpos_area_dstrc_nm_list); const c = splitTop(props?.cnflc_at_nm_list);
  if (n.length !== c.length) return false;
  const hit = c.filter((_, i) => names.includes(n[i]));
  return hit.length > 0 && hit.every((x) => x !== '포함');
}
// 괄호 안 말이 진짜 구역 이름인지. 서울은 "주택재개발:주택과", "행위제한", "예정지구"처럼 메모가 들어 있어 이름으로 치지 않는다.
export function realName(n) {
  if (!n || /[:?]|문의|자세한|확인|고시|인가|과$/.test(n)) return null;
  const rest = n.replace(/주택|도시환경|도시정비형|단독|공동|소규모|가로|정비|재개발|재건축|재정비|촉진|공공|사업|예정|행위제한|지구단위계획|지구|구역|계획|및|[^가-힣0-9A-Za-z]/g, '');
  return rest.length >= 2 ? n : null;
}
const base = (n) => n.replace(/\(.*$/s, '').trim();
const inner = (n) => { const m = n.match(/\((.*)\)\s*$/s); return m ? m[1].trim() : ''; };
const clean = (n) => {
  const t = n.replace(/\s+/g, ' ').replace(/\s*(지구단위계획|특별계획|정비)\s*구역$/, '').trim();
  return t && t.length <= 30 && realName(t) && !/예정구역|확인|고시|제\d+호|^(정비|기타)$/.test(t) ? t : null;
};
// 필지 하나 → { k: 1 재개발·재건축 정비구역 | 2 방식이 다른 정비, n: 구역 이름(없으면 null), e: 자료에 '정비예정구역'으로 적힘 } | null
// 이름은 「정비구역(태평3 재개발 정비구역)」의 괄호, 없으면 같은 필지의 「지구단위계획구역(상대원3 지구단위계획구역)」에서 얻는다.
export function parcelZone(props) {
  const names = namesOf(props);
  const redev = names.filter((n) => isRedevName(base(n)));
  if (redev.length) {
    if (onlyTouched(props, redev)) return null;
    const plan = names.filter((n) => base(n) === '지구단위계획구역');
    const n = [...redev, ...plan].map((x) => clean(inner(x))).find(Boolean) || null;
    return { k: 1, n, ...(redev.every((x) => /예정구역/.test(x)) ? { e: 1 } : {}) };
  }
  const o = names.find((n) => zoneStateOf([base(n)]) === 'other');
  if (!o || onlyTouched(props, [o])) return null;
  const n = inner(o); const t = n && n.length <= 30 && !/인가|확인|고시/.test(n) ? n : null;
  return { k: 2, n: t, t: base(o) };
}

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

// 구역에 딸려 온 둘레 도로처럼 가는 띠(폭 약 19m 미만)를 걷어 낸다. 구역 안쪽 길은 양옆 땅과 붙어 있어 남는다.
// 걷어 내면 60% 넘게 사라지는 구역(원래 가늘거나 작은 곳)은 그대로 둔다.
function trimThin(g, W, H, count, R = 3) {
  const run = new Uint8Array(g.length); const core = new Uint8Array(g.length); const keep = new Uint8Array(g.length);
  const need = 2 * R + 1;
  for (let y = 0; y < H; y += 1) { // 가로로 양옆 R칸이 모두 같은 구역
    let n = 0;
    for (let x = 0; x < W; x += 1) { const i = y * W + x; n = g[i] && x && g[i] === g[i - 1] ? n + 1 : g[i] ? 1 : 0; if (n >= need) run[i - R] = 1; }
  }
  for (let x = 0; x < W; x += 1) { // 그런 칸이 세로로도 이어지면 속살
    let n = 0;
    for (let y = 0; y < H; y += 1) { const i = y * W + x; n = run[i] ? (y && run[i - W] && g[i] === g[i - W] ? n + 1 : 1) : 0; if (n >= need) core[i - R * W] = 1; }
  }
  const all = new Float64Array(count); const left = new Float64Array(count);
  for (let i = 0; i < g.length; i += 1) {
    if (g[i]) all[g[i]] += 1;
    if (core[i]) for (let a = -R - 1; a <= R + 1; a += 1) for (let b = -R - 1; b <= R + 1; b += 1) { const j = i + a * W + b; if (g[j] === g[i] && !keep[j]) { keep[j] = 1; left[g[i]] += 1; } }
  }
  for (let i = 0; i < g.length; i += 1) if (g[i] && !keep[i] && left[g[i]] >= all[g[i]] * 0.4) g[i] = 0;
}

// 타일들 → 구역들. tiles = { 'y_x': 0(빈 곳) | { z: [{ k, n, t, e, s(시군구), r(칸) }], d(동), reg } }. 모르는 타일은 아예 없다.
// 이름이 있으면 같은 시군구의 같은 이름을 한 구역으로, 없으면 서로 이어진 칸끼리 묶는다.
// 각 구역: { kind, name, type, expected, paths(위도·경도), area(㎡), center, dongs, reg, partial(모르는 타일과 맞닿음), has(lat,lng) }
export function buildZones(tiles, { minCells = 40, minHole = 25 } = {}) {
  const ids = Object.keys(tiles).filter((k) => tiles[k]?.z?.length).map((k) => k.split('_').map(Number));
  if (!ids.length) return [];
  const y0 = Math.min(...ids.map((t) => t[0])); const x0 = Math.min(...ids.map((t) => t[1]));
  const H = (Math.max(...ids.map((t) => t[0])) - y0 + 1) * N + 2; const W = (Math.max(...ids.map((t) => t[1])) - x0 + 1) * N + 2;
  const g = new Uint16Array(W * H); // 구역 종류 번호(0 = 없음). 가장자리 한 칸은 늘 0
  const kinds = [null]; const idx = new Map();
  ids.forEach(([ty, tx]) => tiles[tileId(ty, tx)].z.map((z) => ({ ...z, n: z.k === 1 ? realName(z.n) : z.n })).forEach((z) => {
    const key = [z.k, z.s, z.n || '', z.t || ''].join('|');
    if (!idx.has(key)) { idx.set(key, kinds.length); kinds.push({ key, sgg: z.s, k: z.k, n: z.n || null, t: z.t || null, e: false }); }
    const v = idx.get(key); if (z.e) kinds[v].e = true;
    for (let i = 0; i + 1 < z.r.length; i += 2) {
      for (let k = z.r[i]; k < z.r[i] + z.r[i + 1]; k += 1) g[((ty - y0) * N + Math.floor(k / N) + 1) * W + (tx - x0) * N + (k % N) + 1] = v;
    }
  }));
  trimThin(g, W, H, kinds.length);
  const lab = new Int32Array(W * H); const groups = new Map(); const stack = []; let last = 0;
  const dLat = T_LAT / N; const dLng = T_LNG / N;
  const latOf = (gy) => (y0 * N + gy - 1) * dLat; const lngOf = (gx) => (x0 * N + gx - 1) * dLng;
  const gone = (ty, tx) => tiles[tileId(ty, tx)] === undefined;
  for (let s = 0; s < g.length; s += 1) {
    if (!g[s] || lab[s]) continue; // eslint-disable-line no-continue
    last += 1; const id = last; const v = g[s]; const cells = []; lab[s] = id; stack.push(s);
    while (stack.length) {
      const c = stack.pop(); cells.push(c);
      for (const q of [c - 1, c + 1, c - W, c + W]) if (g[q] === v && !lab[q]) { lab[q] = id; stack.push(q); }
    }
    if (cells.length < minCells) continue; // eslint-disable-line no-continue
    const gk = kinds[v].n ? `n${v}` : `c${id}`;
    if (!groups.has(gk)) groups.set(gk, { v, n: 0, sx: 0, sy: 0, ids: new Set(), seen: new Set(), partial: false, paths: [], big: 0 });
    const G = groups.get(gk); G.ids.add(id);
    let sx = 0; let sy = 0; const next = new Map();
    const edge = (a, b) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
    cells.forEach((c) => {
      const x = c % W; const y = (c - x) / W; sx += x; sy += y;
      const ty = y0 + Math.floor((y - 1) / N); const tx = x0 + Math.floor((x - 1) / N);
      const mx = (x - 1) % N; const my = (y - 1) % N;
      if (mx === 0 || my === 0 || mx === N - 1 || my === N - 1 || c === s) G.seen.add(tileId(ty, tx));
      if ((mx === 0 && gone(ty, tx - 1)) || (mx === N - 1 && gone(ty, tx + 1)) || (my === 0 && gone(ty - 1, tx)) || (my === N - 1 && gone(ty + 1, tx))) G.partial = true;
      // 칸 모서리 (x,y)~(x+1,y+1), 안쪽이 왼쪽에 오게 돈다
      if (lab[c - W] !== id) edge(c, c + 1);
      if (lab[c + 1] !== id) edge(c + 1, c + 1 + W);
      if (lab[c + W] !== id) edge(c + 1 + W, c + W);
      if (lab[c - 1] !== id) edge(c + W, c);
    });
    next.forEach((_, start) => {
      while (next.get(start)?.length) {
        const ring = [start]; let p = start;
        do { p = next.get(p).pop(); ring.push(p); } while (p !== start);
        const r = ring.map((q) => [q % W, Math.floor(q / W)]); const a = ringArea(r);
        if (a > 0 || -a >= minHole) { const t = simplify(r, 1.1); if (t.length > 3) G.paths.push(t.map(([x, y]) => [latOf(y), lngOf(x)])); }
      }
    });
    G.n += cells.length;
    if (cells.length > G.big) { G.big = cells.length; G.sx = sx / cells.length; G.sy = sy / cells.length; } // 이름표는 가장 큰 덩어리에
  }
  return [...groups.values()].map((G) => {
    const K = kinds[G.v]; const lat = latOf(G.sy + 0.5); const lng = lngOf(G.sx + 0.5);
    const dongs = {}; let reg = null;
    G.seen.forEach((k) => {
      const t = tiles[k]; Object.entries(t.d || {}).forEach(([d, n]) => { dongs[d] = (dongs[d] || 0) + n; });
      if (t.reg && (!reg || t.reg > reg)) reg = t.reg;
    });
    return {
      id: K.n ? K.key : `${K.k}:${lat.toFixed(4)},${lng.toFixed(4)}`, kind: K.k, sgg: K.sgg, name: K.n, type: K.t, expected: K.e, paths: G.paths, partial: G.partial,
      area: Math.round(G.n * dLat * 110990 * dLng * 111320 * Math.cos((lat * Math.PI) / 180)),
      center: { lat, lng }, dongs: Object.entries(dongs).sort((a, b) => b[1] - a[1]).map((d) => d[0]), reg,
      has: (la, ln) => {
        const gx = Math.floor(ln / dLng) - x0 * N + 1; const gy = Math.floor(la / dLat) - y0 * N + 1;
        return gx > 0 && gy > 0 && gx < W && gy < H && G.ids.has(lab[gy * W + gx]);
      },
    };
  });
}

// 정리해 둔 구역(REDEV_ZONES)과 맞춘다: 자료의 이름에 nm이 들거나 기준 지번 위치(at)가 구역 안.
const flat = (t) => String(t || '').replace(/\s/g, '');
// 기준 위치가 여러 개면(이름 없이 길로 갈라진 구역) 맞은 조각들을 한 구역으로 합친다.
export function nameZones(zones, known) {
  const hit = (z, k) => (k.nm && z.name && flat(z.name).replace(/^(주택)?(재개발|재건축)/, '').startsWith(k.nm)) || (k.at && [].concat(typeof k.at[0] === 'number' ? [k.at] : k.at).some(([a, b]) => z.has(a, b)));
  const out = []; const by = {};
  zones.forEach((z0) => {
    const z = { ...z0, known: z0.kind === 1 ? (known || []).filter((k) => hit(z0, k)) : [] };
    const id = !z.name && z.known.length === 1 ? z.known[0].id : null;
    const p = id && by[id];
    if (!p) { out.push(z); if (id) { by[id] = z; z.id = `k:${id}`; } return; }
    const a = p.has; const b = z.has;
    if (z.area > p.area) p.center = z.center;
    Object.assign(p, { paths: [...p.paths, ...z.paths], area: p.area + z.area, partial: p.partial || z.partial, dongs: [...new Set([...p.dongs, ...z.dongs])], has: (x, y) => a(x, y) || b(x, y) });
  });
  return out;
}
// 고시는 났지만 필지 자료에 아직 없는 구역: 기준 지번에 핀만 보인다. 자료에 들어오면 저절로 사라진다.
export const waitingPins = (zones, pins) => (pins || []).filter((p) => !zones.some((z) => z.kind === 1 && (z.has(p.at[0], p.at[1]) || (z.name && flat(z.name).replace(/^(주택)?(재개발|재건축)/, '').startsWith(p.nm)))));

// 시청 고시 가운데 이 구역 것: 구역 이름이 든 것. 이름이 안 맞으면 같은 동의 것(same=false)
export function noticesOf(keys, dongs, items) {
  const hit = (items || []).filter((x) => keys.some((k) => flat(x.title).includes(k)));
  if (hit.length || keys.length) return hit.map((x) => ({ ...x, same: true }));
  return (items || []).filter((x) => (dongs || []).slice(0, 2).some((d) => flat(x.title).includes(d)) && /정비|재개발|재건축/.test(x.title)).map((x) => ({ ...x, same: false }));
}
