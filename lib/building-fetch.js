// v341: 화면에서 건축물대장을 받는다. 정부 서버 쪽 실패면 잠깐 쉬고 다시 묻는다(처음 묻는 지번이 10초쯤 실패하다가 곧 나오는 일이 잦다).
// 동 이름이 틀린 것처럼 다시 물어도 같은 실패는 그대로 돌려준다. 결과는 /api/building 응답 또는 null.
const AGAIN = /^(HTTP_5\d\d|TIMEOUT|FETCH)$/;
export async function fetchBuilding(query, { onRetry, alive = () => true, tries = 3, waitMs = 3000, get = fetch } = {}) {
  let d = null;
  for (let i = 0; i < tries; i += 1) {
    if (i > 0) {
      if (!alive()) return d; // 그사이 다른 지번을 물었으면 그만
      if (onRetry) onRetry(i);
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => { setTimeout(r, waitMs); });
      if (!alive()) return d;
    }
    // eslint-disable-next-line no-await-in-loop
    d = await get(`/api/building?${query}`).then((r) => r.json()).catch(() => null);
    if (d?.ok || (d && !AGAIN.test(d.code))) return d;
  }
  return d;
}
