// v340: 가끔 끌다가 실패하는 서버용 — gapMs 안에 답이 없으면 먼저 것을 둔 채 하나 더 묻고, 실패하면 바로 다음을 묻는다(모두 max번까지).
// 처음 성공한 답을 돌려주고 나머지는 끊는다. ask(signal, i)는 다시 물어볼 만한 실패일 때만 throw 할 것.
export function hedged(ask, { gapMs, max }) {
  return new Promise((resolve, reject) => {
    const ctrls = [];
    let started = 0; let failed = 0; let over = false; let timer = null;
    const finish = (f, v) => { over = true; clearTimeout(timer); f(v); ctrls.forEach((c) => c.abort()); };
    const start = () => {
      if (over || started >= max) return;
      clearTimeout(timer);
      const i = started; started += 1;
      const c = new AbortController(); ctrls.push(c);
      timer = setTimeout(start, gapMs);
      Promise.resolve().then(() => ask(c.signal, i)).then(
        (v) => { if (!over) finish(resolve, v); },
        (e) => {
          if (over) return;
          failed += 1;
          if (failed >= max) finish(reject, e); else start();
        },
      );
    };
    start();
  });
}
