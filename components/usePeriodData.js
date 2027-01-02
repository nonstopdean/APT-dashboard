import { useEffect, useMemo, useRef, useState } from 'react';
import { MAX_PAIRS, planLoads, ymList } from '../lib/period';

// v359: 분석 화면용 거래 자료 — 지도·대시보드의 조회 기간과 따로, 고른 기간에서 없는 달만 받아 온다.
// endpoint별로 받아 둔 달은 다시 받지 않는다. 지도에서는 active=false라 아무것도 받지 않는다.
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

export default function usePeriodData({ active, endpoint, codes, start, end, max = MAX_PAIRS }) {
  const store = useRef({}); // endpoint → { `${코드}_${달}`: 거래[] }
  const [ver, setVer] = useState(0);
  const [prog, setProg] = useState(null); // { done, total }
  const [failed, setFailed] = useState({ sig: '', n: 0 }); // 끝내 못 받은 달 수
  const [again, setAgain] = useState(0);
  const months = useMemo(() => ymList(start, end), [start, end]);
  const codeSig = codes.join(',');
  const sig = `${endpoint}|${codeSig}|${start}|${end}`;
  const pairs = codes.length * months.length;
  const tooBig = pairs > max;

  useEffect(() => {
    if (!active || !endpoint || !codes.length || tooBig) { setProg(null); return undefined; }
    const box = (store.current[endpoint] ||= {});
    const has = (k) => k in box;
    const total = planLoads(codes, months, has).reduce((s, r) => s + r.pairs, 0);
    if (!total) { setProg(null); setFailed((f) => (f.sig === sig ? f : { sig, n: 0 })); return undefined; }
    const ctl = new AbortController();
    const round = async (onDone) => {
      let miss = 0;
      for (const r of planLoads(codes, months, has)) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const res = await fetch(`${endpoint}?codes=${r.codes.join(',')}&start=${r.start}&end=${r.end}`, { signal: ctl.signal });
          // eslint-disable-next-line no-await-in-loop
          const j = await res.json();
          if (!res.ok) throw new Error('http');
          const bad = new Set(j.failed || []);
          Object.entries(j.data || {}).forEach(([k, rows]) => { if (!bad.has(k)) box[k] = rows; });
          miss += bad.size;
        } catch (e) {
          if (ctl.signal.aborted) return -1;
          miss += r.pairs;
        }
        onDone(r.pairs);
      }
      return miss;
    };
    (async () => {
      let done = 0;
      setProg({ done, total });
      let miss = await round((n) => { done += n; if (!ctl.signal.aborted) setProg({ done, total }); });
      // 국토부 초당 한도로 빠진 달은 잠깐 쉬고 한 번 더
      if (miss > 0) { await wait(2000); if (!ctl.signal.aborted) miss = await round(() => {}); }
      if (ctl.signal.aborted || miss < 0) return;
      setFailed({ sig, n: miss }); setProg(null); setVer((v) => v + 1);
    })();
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, sig, tooBig, again]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const raw = useMemo(() => ({ ...(store.current[endpoint] || {}) }), [ver, sig]);
  return { raw, months, prog, tooBig, maxMonths: codes.length ? Math.floor(max / codes.length) : 0, missing: failed.sig === sig ? failed.n : 0, retry: () => setAgain((n) => n + 1) };
}
