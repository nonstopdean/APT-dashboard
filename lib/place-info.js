// v361: 한 점에서 가장 가까운 곳(직선거리 m). 순수 함수.
export function metersBetween(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
export function nearestOf(list, at) {
  let best = null;
  (list || []).forEach((s) => { const m = metersBetween(at, s); if (!best || m < best.m) best = { name: s.name, m }; });
  return best ? { name: best.name, m: Math.round(best.m) } : null;
}
