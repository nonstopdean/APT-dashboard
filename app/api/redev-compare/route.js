import { fetchRegionMonth, runPool, lastNMonths } from '../../../lib/molit';
import { normalizeHouse } from '../../../lib/house-trades';
import { fetchHouseMonth } from '../../../lib/house-fetch';
import { fetchLandUse } from '../../../lib/vworld';
import { makeGate } from '../../../lib/daily-report';
import { regionLabel } from '../../../lib/regions';
import { lastCompleteYm } from '../../../lib/market-change';
import { kvReady, kvGet, kvMGet, kvMSet, kvSetEx } from '../../../lib/kv';
import { zonesOf, REDEV_UPDATED } from '../../../lib/redev-zones';
import {
  pnuOf, dongCodeOf, landUseNames, zoneStateOf, isRedevName, groupStats, dongGaps, median,
} from '../../../lib/redev-compare';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v334: 재개발 빌라(정비구역 안/밖) vs 아파트. ?code=41131(시·군·구 5자리). 최근 13개월 실거래(직거래·해제 제외).
// 구역 안팎은 빌라 거래의 지번마다 브이월드 토지이용계획(정비구역 지정 여부)을 물어 정한다. 못 물어본 거래는 '모름'으로 따로 센다.
// 공개, 키·오류 원문 없음(코드만). 지번별 결과는 Upstash lu:v1:<PNU>에 60일 쓴다.
const LU_TTL = 60 * 86400 * 1000;
// v335: 한 번에 수백 곳을 몰아 물었더니 브이월드가 이 서버의 연결을 계속 끊었다(2026-12-28). 한 번에 ASK_MAX곳까지, 고르게 천천히,
// 연달아 STOP_AFTER번 끊기면 멈추고 PAUSE_S초 동안은 아무도 묻지 않는다. 남은 곳은 다음 조회 때 이어서 묻는다.
const ASK_MAX = 150;
const ASK_GAP_MS = 170;
const STOP_AFTER = 4;
const PAUSE_S = 900;
const PAUSE_KEY = 'lu:pause';
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

async function kvGetAll(keys) {
  const out = {};
  if (!kvReady()) return out;
  for (const part of chunk(keys, 200)) {
    // eslint-disable-next-line no-await-in-loop
    try { Object.assign(out, await kvMGet(part)); } catch (e) { /* 저장분 없이 진행 */ }
  }
  return out;
}

export async function GET(request) {
  const t0 = Date.now();
  const code = String(new URL(request.url).searchParams.get('code') || '').trim();
  if (!/^\d{5}$/.test(code) || code.endsWith('000')) return Response.json({ ok: false, error: '시·군·구 코드(code=5자리)를 넣어 주세요.' }, { status: 400 });
  const serviceKey = (process.env.MOLIT_SERVICE_KEY || '').trim();
  const vworldKey = (process.env.VWORLD_API_KEY || '').trim();
  if (!serviceKey || !vworldKey) return Response.json({ ok: false, error: '서버 설정이 필요해요.' }, { status: 500 });

  const completeYm = lastCompleteYm();
  const yms = lastNMonths(13);
  const failed = { villa: [], apt: [] };
  const got = await runPool(yms.flatMap((ym) => [
    async () => {
      try {
        const r = await fetchHouseMonth(serviceKey, 'rowhouse', code, ym);
        if (r.error) { failed.villa.push(ym); return { villa: [] }; }
        return { villa: r.items.map((x) => normalizeHouse(x, 'rowhouse')) };
      } catch (e) { failed.villa.push(ym); return { villa: [] }; }
    },
    async () => {
      try { return { apt: await fetchRegionMonth(serviceKey, code, ym, { strict: true }) }; } catch (e) { failed.apt.push(ym); return { apt: [] }; }
    },
  ]), 4);
  const villa = got.flatMap((g) => g?.villa || []).filter((t) => !t.cancelled && !t.direct && t.amount > 0 && t.date);
  const apt = got.flatMap((g) => g?.apt || []).map((t) => ({
    amount: t.amount, area: t.area, dong: t.dong, buildYear: Number(t.buildYear) || null,
    date: `${t.year}${String(t.month).padStart(2, '0')}${String(t.day).padStart(2, '0')}`,
  }));

  // 1) 동 이름 → 법정동 코드 10자리(카카오 주소 검색의 b_code)
  const kakaoKey = (process.env.KAKAO_REST_API_KEY || '').trim();
  const dongs = [...new Set(villa.map((t) => t.dong))].filter(Boolean);
  const dongKey = (d) => `bjd:v1:${code}|${d}`;
  const dongSaved = await kvGetAll(dongs.map(dongKey));
  const dong10 = {};
  const newDong = [];
  const why = {};
  const count = (c) => { why[c] = (why[c] || 0) + 1; };
  await runPool(dongs.map((d) => async () => {
    const s = dongSaved[dongKey(d)];
    if (/^\d{10}$/.test(String(s?.c || ''))) { dong10[d] = s.c; return null; }
    if (!kakaoKey) { count('DONG_NO_KEY'); return null; }
    try {
      const res = await fetch(`https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent(`${regionLabel(code)} ${d}`)}&size=30`, {
        headers: { Authorization: `KakaoAK ${kakaoKey}` }, cache: 'no-store', signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) { count('DONG_FETCH'); return null; }
      const c = dongCodeOf((await res.json())?.documents, code, d);
      if (c) { dong10[d] = c; newDong.push([dongKey(d), { c }]); } else count('DONG_NOT_FOUND');
    } catch (e) { count('DONG_FETCH'); }
    return null;
  }), 6);

  // 2) 지번마다 토지이용계획
  villa.forEach((t) => { t.pnu = pnuOf(dong10[t.dong], t.jibun); });
  // 최근에 거래된 지번부터 묻는다
  const pnus = [...new Set([...villa].sort((a, b) => b.date.localeCompare(a.date)).map((t) => t.pnu).filter(Boolean))];
  const luKey = (p) => `lu:v1:${p}`;
  const saved = await kvGetAll(pnus.map(luKey));
  const names = {};
  const todo = [];
  pnus.forEach((p) => {
    const s = saved[luKey(p)];
    if (Array.isArray(s?.n) && s.n.length && Date.now() - Number(s.at || 0) < LU_TTL) names[p] = s.n; else todo.push(p);
  });
  const host = (request.headers.get('host') || '').trim().toLowerCase();
  const okHost = /^[a-z0-9.-]{3,100}$/.test(host) ? host : '';
  const domains = [
    (process.env.VWORLD_DOMAIN || '').trim(), okHost && `https://${okHost}`, okHost,
    'https://apt-dashboard-five.vercel.app', 'apt-dashboard-five.vercel.app', 'vworld',
  ].filter(Boolean);
  const fresh = [];
  let paused = false;
  if (todo.length && kvReady()) { try { paused = !!(await kvGet(PAUSE_KEY)); } catch (e) { /* 모르면 물어본다 */ } }
  const gate = makeGate(ASK_GAP_MS);
  let fails = 0;
  let asked = 0;
  const ask = (p) => async () => {
    if (fails >= STOP_AFTER) return null;
    if (Date.now() - t0 > 40000) { count('DEADLINE'); return null; }
    await gate();
    if (fails >= STOP_AFTER) return null;
    asked += 1;
    try {
      const r = await fetchLandUse(vworldKey, p, domains);
      fails = 0;
      const n = landUseNames(r.rows);
      if (n.length) { names[p] = n; fresh.push([luKey(p), { n, at: Date.now() }]); } else count(r.code || 'EMPTY');
    } catch (e) { fails += 1; count('FETCH'); }
    return null;
  };
  if (!paused) await runPool(todo.slice(0, ASK_MAX).map(ask), 3);
  if (fails >= STOP_AFTER) {
    paused = true;
    try { await kvSetEx(PAUSE_KEY, 1, PAUSE_S); } catch (e) { /* 저장 못 해도 이번엔 멈춘다 */ }
  }
  if (kvReady()) {
    for (const part of chunk([...newDong, ...fresh], 200)) {
      // eslint-disable-next-line no-await-in-loop
      try { await kvMSet(part); } catch (e) { /* 저장 실패는 무시 */ }
    }
  }

  villa.forEach((t) => {
    const n = names[t.pnu];
    t.zone = zoneStateOf(n);
    if (t.zone === 'in') t.zoneNames = n.filter(isRedevName);
  });
  const zoneNames = {};
  villa.forEach((t) => (t.zoneNames || []).forEach((n) => { zoneNames[n] = (zoneNames[n] || 0) + 1; }));
  const allNames = {};
  pnus.forEach((p) => (names[p] || []).forEach((n) => { allNames[n] = (allNames[n] || 0) + 1; }));

  const thisYear = new Date(Date.now() + 9 * 3600 * 1000).getUTCFullYear();
  const isNew = (t) => t.buildYear && thisYear - t.buildYear <= 10;
  const opt = { completeYm };
  const groups = {
    villaIn: groupStats(villa.filter((t) => t.zone === 'in'), opt),
    villaOut: groupStats(villa.filter((t) => t.zone === 'out'), opt),
    aptNew: groupStats(apt.filter(isNew), opt),
    aptOld: groupStats(apt.filter((t) => t.buildYear && !isNew(t)), opt),
  };
  // 신축 목표가: 준공 10년 이내, 최근 6개월(신고가 끝난 달 기준 앞 6개월 + 그 뒤), 평형별 중간값(5건 이상)
  const since = [...yms].map(Number).filter((ym) => ym <= completeYm).sort((a, b) => b - a)[5];
  const target = (lo, hi) => {
    const v = apt.filter((t) => isNew(t) && Number(t.date.slice(0, 6)) >= since && t.area >= lo && t.area < hi).map((t) => t.amount);
    return { n: v.length, med: v.length >= 5 ? median(v) : null };
  };
  const slim = (t) => ({ date: t.date, dong: t.dong, jibun: t.jibun, name: t.name, amount: t.amount, area: t.area, landAr: t.landAr, floor: t.floor, buildYear: t.buildYear, zone: t.zone, zoneNames: t.zoneNames });
  const ok = villa.length > 0 || apt.length > 0;
  const partial = failed.villa.length > 0 || failed.apt.length > 0 || villa.some((t) => t.zone === 'unknown');
  return Response.json({
    ok, code, label: regionLabel(code), completeYm, since, months: yms, failed,
    groups, dongs: dongGaps(villa, opt),
    targets: { a59: target(57, 62), a84: target(80, 88) },
    unknown: villa.filter((t) => t.zone === 'unknown').length,
    other: villa.filter((t) => t.zone === 'other').length,
    zoneNames, allNames,
    recentIn: villa.filter((t) => t.zone === 'in').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30).map(slim),
    zones: zonesOf(code), zonesUpdated: REDEV_UPDATED,
    lookup: { parcels: pnus.length, asked, left: pnus.filter((p) => !names[p]).length, paused, why, ms: Date.now() - t0 },
  }, {
    status: ok ? 200 : 502,
    headers: { 'Cache-Control': !ok ? 'no-store' : partial ? 'public, s-maxage=600' : 'public, s-maxage=21600, stale-while-revalidate=3600' },
  });
}
