// 글 복사: 'ok' | 'fail'
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return 'ok'; } catch (e) { /* 아래 예전 방식으로 */ }
  // v278: 클립보드 권한이 막힌 창(앱 안 브라우저 등)에서는 숨긴 입력칸 + 복사 명령으로 한 번 더
  try {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok ? 'ok' : 'fail';
  } catch (e) { return 'fail'; }
}
// 주소 보내기: 폰은 공유 창, 아니면 복사. 'ok'(복사함) | 'shared' | 'cancel'(공유 창을 닫음) | 'fail'
export async function shareOrCopy(title, url) {
  if (navigator.share && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
    try { await navigator.share({ title, url }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancel'; }
  }
  return copyText(url);
}
