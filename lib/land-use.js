// v338: 지번별 토지이용계획·동 코드 — redev-compare, building, parcel-zone 라우트가 같이 쓰는 서버 쪽 도구.
import { dongCodeOf } from './redev-compare';
import { fullRegionName } from './regions';
import { kvReady, kvGet, kvSet } from './kv';

export const LU_TTL = 60 * 86400 * 1000; // 지번별 결과를 쓰는 기간
export const ASK_GAP_MS = 170; // 브이월드를 몰아서 부르면 이 서버의 연결을 끊는다(v335)
export const PAUSE_KEY = 'lu:pause';
export const luKey = (pnu) => `lu:v1:${pnu}`;

// 브이월드 domain 후보(키를 발급할 때 등록한 서비스 주소)
export function vworldDomains(request) {
  const host = (request.headers.get('host') || '').trim().toLowerCase();
  const okHost = /^[a-z0-9.-]{3,100}$/.test(host) ? host : '';
  return [
    (process.env.VWORLD_DOMAIN || '').trim(), okHost && `https://${okHost}`, okHost,
    'https://apt-dashboard-five.vercel.app', 'apt-dashboard-five.vercel.app', 'vworld',
  ].filter(Boolean);
}

// 시·군·구 코드 + 동 이름 → 법정동 코드 10자리(없으면 null, 통신 오류는 throw). 찾으면 저장한다.
export async function dong10Of(code, dong) {
  const key = `bjd:v1:${code}|${dong}`;
  if (kvReady()) {
    try { const s = await kvGet(key); if (/^\d{10}$/.test(String(s?.c || ''))) return s.c; } catch (e) { /* 아래에서 찾는다 */ }
  }
  const kakaoKey = (process.env.KAKAO_REST_API_KEY || '').trim();
  if (!kakaoKey) return null;
  const res = await fetch(`https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent(`${fullRegionName(code)} ${dong}`)}&size=30`, {
    headers: { Authorization: `KakaoAK ${kakaoKey}` }, cache: 'no-store', signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error('DONG_FETCH');
  const c = dongCodeOf((await res.json())?.documents, code, dong);
  if (c && kvReady()) { try { await kvSet(key, { c }); } catch (e) { /* 저장 못 해도 쓴다 */ } }
  return c;
}
