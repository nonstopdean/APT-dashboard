import https from 'node:https';
import tls from 'node:tls';
import { kvReady, kvGet, kvSetEx } from '../../../lib/kv';
import {
  SOURCES, parseMolitList, parseMofeRss, parseFscList, parseSeongnamList, tagItems, mergeItems, pickItems, countByTag,
} from '../../../lib/policy-news';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// v325: 정책·대출 소식 — 국토부·재정경제부·금융위 보도자료와 성남시 고시공고(재개발·정비·토지거래)를 읽어
// 부동산 관련만 꼬리표(대출·세제·규제·공급·정비·청약·분양·시장 동향)를 붙여 돌려준다. 공개, 키 없음, CDN 30분.
// 출처 목록은 며칠치만 보여 주므로 읽은 것을 Upstash `policy:items`(최대 500개, 1년)에 쌓아 지난 소식도 남긴다.
// ?days=14(1~120) ?tag=대출 ?source=molit|mofe|fsc|seongnam
// 응답: { ok, today, items:[{source, title, date, url, tags, watch, no?, dept?, field?, seen}], counts, sources:[{id,name,ok,n}] }
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; dogaengnono/1.0)', 'Accept-Language': 'ko-KR,ko;q=0.9' };
const KEY = 'policy:items';

async function getText(url, ms = 8000, encoding = 'utf-8') {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { headers: UA, cache: 'no-store', signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP_${res.status}`);
    return new TextDecoder(encoding).decode(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

// v326: 국토부(www.molit.go.kr)는 서버가 중간 인증서를 보내지 않는다(발급: TuringSign RSA Secure CA 3 ← OISTE Server Root RSA G1 ← OISTE WISeKey Global Root GB CA).
// Windows·브라우저는 스스로 받아 채우지만 Node fetch는 못 해서 Vercel에서 "fetch failed"였다 → 이 두 중간 인증서(공개 정보)를 더해 node:https로 받는다.
const MOLIT_EXTRA_CA = `-----BEGIN CERTIFICATE-----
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
q844uBGWG1x5SiE/YG0S/Ew=
-----END CERTIFICATE-----
-----BEGIN CERTIFICATE-----
MIIFYDCCBEigAwIBAgIQZNJN2AY/MXVnrbcTt1VoRTANBgkqhkiG9w0BAQsFADBt
MQswCQYDVQQGEwJDSDEQMA4GA1UEChMHV0lTZUtleTEiMCAGA1UECxMZT0lTVEUg
Rm91bmRhdGlvbiBFbmRvcnNlZDEoMCYGA1UEAxMfT0lTVEUgV0lTZUtleSBHbG9i
YWwgUm9vdCBHQiBDQTAeFw0yNjAyMjUxNTA2MjdaFw0zOTEyMDExNTEwMzFaMEsx
CzAJBgNVBAYTAkNIMRkwFwYDVQQKDBBPSVNURSBGb3VuZGF0aW9uMSEwHwYDVQQD
DBhPSVNURSBTZXJ2ZXIgUm9vdCBSU0EgRzEwggIiMA0GCSqGSIb3DQEBAQUAA4IC
DwAwggIKAoICAQCqrvSrgs/75TcL59WWrZDoSyncVWDjzLyzvC2SueSjevGBtJ5y
ckPfP6sLJrTuexpp+yjQclxKbWmZ8GMeDNKx/9aMNNDu26xIueqwFI7YB6kkmN3p
Cb6oIhtZOdEnh9wczfj7s+vpk3jtD843fCZ3bqHYLCFM5IpPxxM8bsfVE5eyqNsk
aYNW02nLghK7nRvy+DTymCsqjgRn9uOHoR2tbs42dA5eMzvL21GXlGqVPM4YWm5L
xvwHjy4auUr3ZDQp3KaNUOGNi0vlSBtuLoAQP+SfG2U/EbTqV2mftADrhSSZJPUh
nZeq+zR/AmsVkK27nloZf6SM2PptKPw4x+NMrWrO2U6Tko7MDGe/C0uWzmZnU2jL
FxGOWfesnBu5jmhEtxiv5uUPZdyVCbCTErUfPpSlx4h1IbHeCSQqTOK87ExnR8Ip
iLkKuvnBdM6MGCZl2vdvxox7aFwL7mPAXkvxTsyfLw/h6Jp6k/HgyNu/J+ZlKXs2
4DMVc/Kda4QIaCs2BysnzHjYaocOR3T0qqATXWR+9NsUrvs65C/BZeO5ekBs8Aa3
eyib1+FfOHOUrNlwky3chK9GHKJ6LD+BJkLn1NjFbIRmEYt3a1Qco7XYEPCuKfdn
CIgXXLiXec/qKyruWDPlbekpqmUBDYIT7CULXSxAchUp05As9xpD1WrwaQIDAQAB
o4IBHDCCARgwDwYDVR0TAQH/BAUwAwEB/zAfBgNVHSMEGDAWgBQ1D8g2Y17io+z5
O2YVzlFS45GaPTBGBggrBgEFBQcBAQQ6MDgwNgYIKwYBBQUHMAKGKmh0dHA6Ly9w
dWJsaWMud2lzZWtleS5jb20vY3J0L293Z3JnYmNhLmNlcjARBgNVHSAECjAIMAYG
BFUdIAAwHQYDVR0lBBYwFAYIKwYBBQUHAwIGCCsGAQUFBwMBMDsGA1UdHwQ0MDIw
MKAuoCyGKmh0dHA6Ly9wdWJsaWMud2lzZWtleS5jb20vY3JsL293Z3JnYmNhLmNy
bDAdBgNVHQ4EFgQU8snBDw1jALvsRQ5KH7WxszbNDo0wDgYDVR0PAQH/BAQDAgEG
MA0GCSqGSIb3DQEBCwUAA4IBAQCiI2dLxIevU2i9Ih26QWi/n/ZXx48IDqLmWdJS
YhqfNXw9EFKByWvMfdl9UtYF+6eEzFUzw9z2lrnTNRJEx8im4ctnwPBI23iR8S4R
Ixn6rkt3vzF6fA6lhkH+Mp5TbmjxMT/VAiOkJhM13HXkosvYAivJa2b0tpqW5g8W
noB3OiSFpCf4/D1ZfqRoD2i4Z9Q40KEVtkpYn8+EwAJ9o3eRUJK/0NxXf8AJRhPG
nwE+Z4uEjeumoCSS9ThE9JxH261cnPjfTzQilet/JDp6ZrZJCzPiHowMuncEc7nF
GWPmsp5wOuXLa7XxrmFWDAHTNVsiBhMx/s4a0Yikp3obll6o
-----END CERTIFICATE-----
`;
let molitAgent = null;
// v327: 국토부 보안장비가 처음 요청에 307 + 쿠키(TMOSHCooKie)를 주고 같은 주소로 다시 오게 한다 → 받은 쿠키를 붙여 최대 3번 따라간다.
let molitCookie = '';
function getMolitText(url, ms = 8000, hop = 0) {
  if (!molitAgent) molitAgent = new https.Agent({ ca: [...tls.rootCertificates, MOLIT_EXTRA_CA], keepAlive: true });
  return new Promise((resolve, reject) => {
    const headers = molitCookie ? { ...UA, Cookie: molitCookie } : UA;
    const req = https.get(url, { agent: molitAgent, headers, timeout: ms }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && hop < 3) {
        res.resume();
        const sc = [].concat(res.headers['set-cookie'] || []).map((c) => String(c).split(';')[0]).filter(Boolean);
        if (sc.length) molitCookie = sc.join('; ');
        const next = res.headers.location ? new URL(res.headers.location, url).toString() : url;
        if (!next.startsWith('https://www.molit.go.kr/')) { reject(new Error(`HTTP_${res.statusCode}`)); return; }
        getMolitText(next, ms, hop + 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) { res.resume(); reject(new Error(`HTTP_${res.statusCode}`)); return; }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('TIMEOUT'), { name: 'AbortError' })));
    req.on('error', (e) => reject(e?.code ? new Error(String(e.code)) : e));
  });
}

const SN = (q) => `https://www.seongnam.go.kr/pm010301?srchKey=sj&cntPerPage=30&srchText=${encodeURIComponent(q)}`;
const JOBS = [
  ['molit', () => Promise.all([1, 2, 3].map((p) => getMolitText(`https://www.molit.go.kr/USR/NEWS/m_71/lst.jsp?lcmspage=${p}`).then(parseMolitList)))],
  ['mofe', () => getText('https://www.moef.go.kr/com/detailRssTagService.do?bbsId=MOSFBBS_000000000028').then((x) => [parseMofeRss(x)])],
  ['fsc', () => Promise.all([1, 2, 3].map((p) => getText(`https://www.fsc.go.kr/no010101?curPage=${p}`).then(parseFscList)))],
  ['seongnam', () => Promise.all(['정비', '재개발', '토지거래'].map((q) => getText(SN(q)).then(parseSeongnamList)))],
];
const kindOf = (e) => (e?.name === 'AbortError' ? 'TIMEOUT' : String(e?.cause?.code || e?.message || 'ERROR').slice(0, 40).replace(/[^A-Z0-9_]/gi, '') || 'ERROR');

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const days = Math.min(120, Math.max(1, Number(sp.get('days')) || 14));
  const tag = sp.get('tag') || null;
  const source = SOURCES[sp.get('source')] ? sp.get('source') : null;
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); // 한국 날짜

  const settled = await Promise.allSettled(JOBS.map(([, run]) => run()));
  const sources = [];
  let fresh = [];
  settled.forEach((r, i) => {
    const id = JOBS[i][0];
    if (r.status === 'fulfilled') {
      const list = r.value.flat();
      fresh = fresh.concat(list);
      sources.push({ id, name: SOURCES[id].name, ok: true, n: list.length });
    } else {
      sources.push({ id, name: SOURCES[id].name, ok: false, n: 0, code: kindOf(r.reason) });
    }
  });

  // 분류는 매번 다시 한다(낱말 규칙을 고치면 저장된 지난 소식에도 바로 반영).
  let all = tagItems(mergeItems([], fresh));
  let stored = false;
  if (kvReady()) {
    try {
      const prev = await kvGet(KEY);
      all = tagItems(mergeItems(Array.isArray(prev) ? prev : [], tagItems(fresh), { now: new Date().toISOString() }));
      if (fresh.length) await kvSetEx(KEY, all, 366 * 86400);
      stored = true;
    } catch { /* 저장 실패면 이번에 읽은 것만 */ }
  }
  if (!fresh.length && !all.length) {
    return Response.json({ ok: false, error: '정부 보도자료 사이트에서 소식을 읽지 못했어요.', sources }, { status: 502 });
  }
  const items = pickItems(all, { today, days, tag, source });
  return Response.json(
    {
      ok: true,
      today,
      days,
      stored,
      note: '정부·지자체 공식 보도자료·고시 제목을 낱말로 분류한 것(본문 해석 아님). watch = 제목에 든 관심 낱말(성남 구역·동탄·규제·대출).',
      counts: countByTag(pickItems(all, { today, days, source })),
      sources,
      items,
    },
    { headers: { 'Cache-Control': 'public, s-maxage=1800, stale-while-revalidate=600' } },
  );
}
