'use client';

import React, { useEffect, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fmtEok, fmtMan } from '../lib/region-brief';
import { newHome, cleanHomes, HOMES_KEY, MAX_HOMES } from '../lib/my-homes';
import { villaAreas, pickVillas } from '../lib/villa-pick';

// v366: 매수 추천 결과 아래 「같은 조건으로 살 수 있던 재개발 빌라」. 아파트 추천이 끝난 뒤 따로 불러와 기다리게 하지 않는다.
const small = { fontSize: 12.5, color: PALETTE.textMuted, lineHeight: 1.6 };
const day = (s) => `${String(s).slice(2, 4)}.${String(s).slice(4, 6)}.${String(s).slice(6, 8)}`;
const won = (v) => (v >= 10000 ? fmtEok(v) : fmtMan(v));
const SHOW = 4;

export default function VillaPicks({ q, now }) {
  const [got, setGot] = useState({}); // 코드 → { ok, list, label }
  const [all, setAll] = useState({});
  const [added, setAdded] = useState({});
  const areas = villaAreas(q);
  useEffect(() => {
    const ctl = new AbortController(); setGot({}); setAll({}); setAdded({});
    (async () => {
      for (const a of areas) {
        let j = null;
        // eslint-disable-next-line no-await-in-loop
        try { const r = await fetch(`/api/redev-compare?code=${a.code}`, { signal: ctl.signal }); if (r.ok) j = await r.json(); } catch (e) { if (ctl.signal.aborted) return; }
        if (ctl.signal.aborted) return;
        setGot((g) => ({ ...g, [a.code]: { ok: !!j?.ok, list: j?.recentIn || [], unknown: j?.unknown || 0 } }));
      }
    })();
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  if (!areas.length) return null;

  const put = (a, x) => {
    let t = '담지 못했어요';
    try {
      const st = cleanHomes(JSON.parse(window.localStorage.getItem(HOMES_KEY) || 'null'));
      const area = String(Math.round(x.area * 100) / 100);
      if (st.items.some((h) => h.kind === 'villa' && h.code === a.code && h.dong === x.dong && h.jibun === x.jibun && h.area === area)) t = '이미 담겨 있어요';
      else if (st.items.length >= MAX_HOMES) t = `매물이 ${MAX_HOMES}개라 더 담을 수 없어요`;
      else {
        const h = { ...newHome('villa', a.code, Date.now()), name: x.name || '', dong: x.dong, jibun: x.jibun, area, landAr: x.land ? String(Math.round(x.land * 100) / 100) : '', buy: String(Math.round(x.amount) / 10000) };
        window.localStorage.setItem(HOMES_KEY, JSON.stringify({ ...st, items: [...st.items, h] })); t = '✓ 담았어요';
      }
    } catch (e) { /* 저장 못 하는 브라우저 */ }
    setAdded((s) => ({ ...s, [`${a.code}|${x.key}`]: t }));
  };

  return (
    <section data-villa-picks="1" style={{ borderTop: `2px solid ${PALETTE.border}`, marginTop: 14, paddingTop: 14 }}>
      <b style={{ fontSize: 17 }}>🏚️ 같은 조건으로 살 수 있던 재개발 빌라</b>
      <p style={{ ...small, margin: '4px 0 0' }}>정비구역 안에서 최근 6개월에 팔린 빌라예요. 지금 나온 매물이 아니라 <b>이 값이면 살 수 있었다</b>는 참고예요. 점수는 매기지 않고 최근 거래부터 보여요. 고른 집 크기는 빌라에는 쓰지 않아요.</p>
      <p style={{ fontSize: 13, lineHeight: 1.7, margin: '6px 0 0', color: '#B23A2E' }}>
        ⚠️ 나중에 낼 분담금은 여기 없어요. 권리가액에 따라 크게 달라져요. 오래 기다려야 하고, 사도 새 아파트를 못 받는 경우가 있으니 계약 전 확인을 꼭 하세요.
        {q.live ? ' 대출을 받으면 6개월 안에 들어가 살아야 해요.' : ' 토지거래허가구역으로 나오는 지번은 직접 살 사람만 살 수 있어요.'}
      </p>
      {areas.map((a) => {
        const g = got[a.code];
        if (!g) return <p key={a.code} style={small}>{a.label} 빌라 거래를 불러오는 중이에요…</p>;
        if (!g.ok) return <p key={a.code} style={small}>{a.label} 자료를 받지 못했어요. 잠시 뒤 다시 눌러 주세요.</p>;
        const r = pickVillas(g.list, q, { now });
        const show = all[a.code] ? r.fit : r.fit.slice(0, SHOW);
        return (
          <div key={a.code} data-villa-area={a.code} style={{ marginTop: 12 }}>
            <b style={{ fontSize: 15 }}>{a.label}</b> <span style={small}>
              {r.n ? `구역 안 최근 거래 ${r.n}건(${day(r.from)}부터)을 봤고, 예산에 맞는 집은 ${r.fit.length}곳이에요.` : '최근 6개월 구역 안 거래가 없어요.'}
              {r.n > 0 && !r.fit.length && ` 가장 싼 거래도 ${fmtEok(r.min)}이었어요.`}
              {g.unknown > 0 && ` 구역 안인지 아직 확인하지 못한 거래 ${g.unknown}건은 뺐어요.`}
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 270px), 1fr))', gap: 8, marginTop: 8 }}>
              {show.map((x) => {
                const k = `${a.code}|${x.key}`;
                return (
                  <div key={k} data-villa={x.key} style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: 12, minWidth: 0, overflowWrap: 'anywhere' }}>
                    <b style={{ fontSize: 14.5 }}>{x.name || '이름 없음'}</b>
                    <div style={small}>{x.dong} {x.jibun} · 전용 {Math.round(x.area)}㎡ · {x.floor < 0 ? '지하' : x.floor > 0 ? `${x.floor}층` : '층 모름'} · {x.buildYear ? `${x.buildYear}년` : '준공 모름'}</div>
                    <div style={{ fontSize: 18, fontWeight: 800, margin: '4px 0' }}>{fmtEok(x.amount)} <span style={{ ...small, fontWeight: 400 }}>{day(x.date)} 거래</span></div>
                    <div style={small}>{x.land ? `대지지분 ${x.land.toFixed(1)}㎡ · 지분 평당 ${fmtMan(x.landPy)}` : '대지지분은 등기부로 확인하세요'}</div>
                    <div style={{ fontSize: 13, lineHeight: 1.65 }}>
                      대출 {x.cost.loan > 0 ? fmtEok(x.cost.loan) : '0원'} · 세금·중개비 {fmtMan(x.cost.tax + x.cost.fee)}<br />
                      살 때 필요한 현금 <b>{fmtEok(x.cost.need)}</b> → <b>{won(x.left)}</b> 남아요
                      {x.cost.monthly > 0 && <><br />매달 갚을 돈 {fmtMan(x.cost.monthly)}</>}
                    </div>
                    <button type="button" data-villa-put={k} onClick={() => put(a, x)} disabled={!!added[k]} style={{ border: 'none', background: 'none', padding: '6px 0 0', fontSize: 13, fontWeight: 700, color: PALETTE.accentDark, cursor: 'pointer' }}>{added[k] || '📝 내 매물 비교에 담기'}</button>
                  </div>
                );
              })}
            </div>
            {r.fit.length > SHOW && <button type="button" data-villa-more={a.code} onClick={() => setAll((s) => ({ ...s, [a.code]: !s[a.code] }))} style={{ marginTop: 8, border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, color: PALETTE.textPrimary, borderRadius: 999, padding: '7px 12px', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{all[a.code] ? '접기' : `${r.fit.length - SHOW}곳 더 보기`}</button>}
          </div>
        );
      })}
      <p style={{ ...small, marginTop: 10 }}>담은 뒤 비교 → 「재개발 vs 아파트」 → 「내 매물 비교」에서 권리가액·분양가를 넣으면 아파트와 견줄 수 있어요. 지금은 성남 수정구·중원구만 되고, 한 곳에서 최근 30건까지 봐요. 빌라는 은행이 집값을 낮게 매겨 대출이 더 적게 나올 수 있어요.</p>
    </section>
  );
}
