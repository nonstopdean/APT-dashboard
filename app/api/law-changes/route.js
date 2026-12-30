import { LAW_LIST, parseHistory, keepSince, splitLaws, parseReason } from '../../../lib/law-history';
import { hedged } from '../../../lib/hedge';
import { kvReady, kvGet, kvMGet, kvSetEx } from '../../../lib/kv';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v342: 부동산·세금 법령 개정 — 국가법령정보센터(law.go.kr) 공개 화면. 키 없음, robots.txt 전부 허용(2026-12-29 확인).
// 법마다 Upstash law:v1:<번호>에 두고 12시간 지난 것만 하나씩 천천히 다시 읽는다(몰아 물으면 연결이 끊긴다). 새벽 크론 두 번(?cron=1·2)이 미리 채운다.
// ?why=<연혁 번호> → { ok, lines } 법제처 「제정·개정이유」. 저장해 둔 연혁에 있는 번호만 받는다.
const BASE = 'https://www.law.go.kr/LSW';
const TTL_S = 90 * 86400;
const STALE_MS = 12 * 3600e3; // 크론이 다시 읽는 기준(v356: 20시간이면 낮에 읽은 다음 새벽 크론이 '아직 새 것'이라며 건너뛰었다)
const LATE_MS = 44 * 3600e3; // 크론이 이틀 가까이 못 읽었으면 화면을 열 때 읽는다
const GAP_MS = 400;
const PAUSE = 'law:pause';
const keyOf = (id) => `law:v1:${id}`;
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });
const kst = (days = 0) => new Date(Date.now() + 9 * 3600e3 + days * 86400e3).toISOString().slice(0, 10).replace(/-/g, '');
const codeOf = (e) => (/^(HTTP_\d+|EMPTY)$/.test(e?.message) ? e.message : e?.name === 'TimeoutError' ? 'TIMEOUT' : 'FETCH');

// 접속이 절반쯤 아예 안 되고(응답 없음) 되면 1~2초라서, 2.5초 안에 답이 없으면 하나 더 묻는다.
function post(path, body) {
  return hedged(async (signal) => {
    const res = await fetch(`${BASE}/${path}`, {
      method: 'POST', body: new URLSearchParams(body), cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return res.text();
  }, { gapMs: 2500, max: 3 });
}
const loadAll = async () => {
  const s = await kvMGet(LAW_LIST.map((l) => keyOf(l.id)));
  return Object.fromEntries(LAW_LIST.map((l) => [l.id, s[keyOf(l.id)]]).filter(([, v]) => Array.isArray(v?.rows)));
};
const json = (body, status, cache) => Response.json(body, { status, headers: { 'Cache-Control': cache } });

async function why(seq) {
  if (!/^\d{1,9}$/.test(seq)) return json({ ok: false, code: 'BAD_INPUT' }, 400, 'no-store');
  const k = `law:why:${seq}`;
  const saved = await kvGet(k);
  if (Array.isArray(saved)) return json({ ok: true, lines: saved }, 200, 'public, s-maxage=86400');
  const known = Object.values(await loadAll()).some((v) => v.rows.some((r) => r.seq === seq));
  if (!known) return json({ ok: false, code: 'NOT_FOUND' }, 404, 'no-store');
  let lines = [];
  try { lines = parseReason(await post('lsRvsDocInfoR.do', { lsiSeq: seq, chrClsCd: '010202' })); } catch (e) { return json({ ok: false, code: codeOf(e) }, 502, 'no-store'); }
  if (!lines.length) return json({ ok: false, code: 'EMPTY' }, 502, 'no-store');
  await kvSetEx(k, lines, 365 * 86400).catch(() => {});
  return json({ ok: true, lines }, 200, 'public, s-maxage=86400');
}

export async function GET(request) {
  if (!kvReady()) return json({ ok: false, code: 'NO_STORE' }, 500, 'no-store');
  const started = Date.now();
  const sp = new URL(request.url).searchParams;
  try {
    if (sp.has('why')) return await why(sp.get('why') || '');
    const byId = await loadAll();
    const cron = sp.has('cron');
    const old = LAW_LIST.filter((l) => !(Date.now() - (byId[l.id]?.at || 0) < (cron ? STALE_MS : LATE_MS))).sort((a, b) => (byId[a.id]?.at || 0) - (byId[b.id]?.at || 0));
    // 화면에서는 6초까지만(저장분이 있으면 곧바로 보이게), 크론은 45초까지 읽는다.
    const until = started + (cron ? 45000 : 6000);
    const codes = {};
    let bad = 0;
    if (old.length && !(await kvGet(PAUSE))) {
      for (const l of old) {
        if (Date.now() > until || bad >= 4) break;
        try {
          // eslint-disable-next-line no-await-in-loop
          const all = parseHistory(await post('lsHstListR.do', { lsId: l.id, chrClsCd: '010202', ancYnChk: '0' }));
          if (!all.length) throw new Error('EMPTY');
          byId[l.id] = { rows: keepSince(all, kst(-800)), at: Date.now() };
          // eslint-disable-next-line no-await-in-loop
          await kvSetEx(keyOf(l.id), byId[l.id], TTL_S).catch(() => {});
          bad = 0;
        } catch (e) { codes[l.id] = codeOf(e); bad += 1; }
        // eslint-disable-next-line no-await-in-loop
        await sleep(GAP_MS);
      }
      if (bad >= 4) await kvSetEx(PAUSE, 1, 600).catch(() => {}); // 연달아 끊기면 10분 쉰다
    }
    const today = kst(); const since = kst(-365);
    const laws = LAW_LIST.map((l) => ({ id: l.id, name: l.name, group: l.group, at: byId[l.id]?.at || null, ...(codes[l.id] ? { code: codes[l.id] } : {}) }));
    const missing = laws.filter((l) => !l.at).length;
    const waiting = laws.some((l) => !(Date.now() - (l.at || 0) < LATE_MS));
    return json({ ok: missing < laws.length, today, since, missing, laws, ...splitLaws(byId, { today, since }) },
      missing < laws.length ? 200 : 502, waiting ? 'no-store' : 'public, s-maxage=3600');
  } catch (e) { return json({ ok: false, code: 'STORE' }, 502, 'no-store'); }
}
