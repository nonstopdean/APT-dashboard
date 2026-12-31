const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

// 저장소 요청은 절대 캐시하면 안 된다. Next.js 14는 서버의 fetch 결과를(POST 포함) 같은 주소·같은 본문이면
// 저장해두고 재사용해서, 실제로 Upstash에 가지 않고 옛 응답을 돌려준다(v166까지 점검 페이지 좌표 개수가
// 변환 후에도 그대로였고, 같은 요청의 저장 결과가 매번 똑같이 나왔다). 그래서 모든 요청에 no-store를 붙인다.
const NO_STORE = { cache: 'no-store' };

export function kvReady() {
  return Boolean(KV_URL && KV_TOKEN);
}

export async function kvGet(key) {
  const res = await fetch(`${KV_URL}/get/${encodeURIComponent(key)}`, {
    ...NO_STORE,
    headers: { Authorization: `Bearer ${KV_TOKEN}` },
  });
  const json = await res.json();
  if (json.result == null) return null;
  try {
    return JSON.parse(json.result);
  } catch (e) {
    return json.result;
  }
}

export async function kvSet(key, value) {
  const body = encodeURIComponent(JSON.stringify(value));
  await fetch(`${KV_URL}/set/${encodeURIComponent(key)}/${body}`, {
    ...NO_STORE,
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}` },
  });
}

// v286: 만료 시간을 두고 저장한다(SET key value EX 초). 본문으로 보내 긴 값도 주소에 넣지 않는다.
export async function kvSetEx(key, value, seconds) {
  await fetch(`${KV_URL}/pipeline`, {
    ...NO_STORE,
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify([['SET', key, JSON.stringify(value), 'EX', String(Math.max(1, Math.round(seconds)))]]),
  });
}

// v358: 정수를 더하고 더한 뒤 값을 돌려준다(한도 세기용). 실패하면 예외 — 못 세면 통과시키지 않으려고.
export async function kvIncrBy(key, n, seconds) {
  const res = await fetch(`${KV_URL}/pipeline`, {
    ...NO_STORE,
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify([['INCRBY', key, String(Math.round(n))], ['EXPIRE', key, String(Math.round(seconds))]]),
  });
  const v = Number((await res.json())?.[0]?.result);
  if (!res.ok || !Number.isFinite(v)) throw new Error('INCRBY 실패');
  return v;
}

// 여러 키를 한 번의 요청(pipeline)으로 조회한다 — 키 개수만큼 개별 요청을 보내면
// 그 자체가 병목이 되므로, 반드시 이 함수로 한 번에 가져온다.
export async function kvMGet(keys) {
  if (!keys || keys.length === 0) return {};
  const commands = keys.map((k) => ['GET', k]);
  const res = await fetch(`${KV_URL}/pipeline`, {
    ...NO_STORE,
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  const results = await res.json();
  const out = {};
  keys.forEach((k, i) => {
    const val = results?.[i]?.result;
    if (val == null) return;
    try {
      out[k] = JSON.parse(val);
    } catch (e) {
      out[k] = val;
    }
  });
  return out;
}

// 여러 키를 한 번의 요청(pipeline)으로 저장한다.
export async function kvMSet(entries) {
  if (!entries || entries.length === 0) return;
  const commands = entries.map(([k, v]) => ['SET', k, JSON.stringify(v)]);
  await fetch(`${KV_URL}/pipeline`, {
    ...NO_STORE,
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
}

// 값이 없을 때만 저장한다(SET ... NX). 이미 있는 값은 덮어쓰지 않는다 — 옛 키를 새 키로 옮길 때
// 더 최신(검증된) 값이 이미 있으면 그걸 지키기 위해 쓴다. 새로 저장된 개수를 돌려준다.
export async function kvMSetNX(entries) {
  if (!entries || entries.length === 0) return 0;
  const commands = entries.map(([k, v]) => ['SET', k, JSON.stringify(v), 'NX']);
  const res = await fetch(`${KV_URL}/pipeline`, {
    ...NO_STORE,
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
  });
  const results = await res.json();
  return (results || []).filter((r) => r?.result === 'OK').length;
}

// 키를 조금씩 훑는다(SCAN). [다음 커서, 키 목록]을 돌려주고, 다음 커서가 '0'이면 끝이다.
export async function kvScan(cursor, match, count = 500) {
  const res = await fetch(`${KV_URL}/pipeline`, {
    ...NO_STORE,
    method: 'POST',
    headers: { Authorization: `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify([['SCAN', String(cursor), 'MATCH', match, 'COUNT', String(count)]]),
  });
  const results = await res.json();
  const out = results?.[0]?.result;
  if (!Array.isArray(out)) throw new Error('SCAN 응답 형식이 예상과 다릅니다.');
  return [String(out[0]), out[1] || []];
}
