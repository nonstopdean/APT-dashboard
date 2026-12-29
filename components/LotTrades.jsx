'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fmtEok } from '../lib/region-brief';
import { sameArea } from '../lib/lot-trades';

// v351: 이 건물(지번)의 최근 5년 실거래. area = 견줄 전용면적(㎡), buy = 매수가(만원), onLand(㎡) = 대지지분 넣기.
const day = (s) => `${s.slice(2, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}`;
export default function LotTrades({ code, dong, jibun, area, buy, landAr, onLand }) {
  const [st, setSt] = useState(null); // { loading } | { err } | { trades, failed, more(옛 거래를 받는 중) }
  const [all, setAll] = useState(false);
  const seq = useRef(0);
  useEffect(() => { seq.current += 1; setSt(null); setAll(false); }, [code, dong, jibun]);
  const load = async () => {
    seq.current += 1; const my = seq.current;
    setSt({ loading: true });
    const get = (part, n) => fetch(`/api/lot-trades?code=${code}&dong=${encodeURIComponent(dong.trim())}&jibun=${encodeURIComponent(jibun.trim())}&part=${part}`).then((r) => r.json()).then((d) => (d?.ok ? d : null)).catch(() => null).then((d) => d || { trades: [], failed: n, none: true });
    const a = await get(1, 24); // 최근 2년을 먼저 보여 주고 그 앞 3년을 이어 받는다
    if (my !== seq.current) return;
    if (a.none) { setSt({ err: '실거래를 받지 못했어요. 잠시 뒤 다시 눌러 주세요.' }); return; }
    setSt({ ...a, more: true });
    const b = await get(2, 36);
    if (my === seq.current) setSt({ trades: [...a.trades, ...b.trades], failed: a.failed + b.failed });
  };
  const p = (t, extra) => <p style={{ fontSize: 12, color: PALETTE.textSecondary, margin: '6px 0 0', lineHeight: 1.6, ...extra }}>{t}</p>;
  const trades = st?.trades;
  const s = trades ? sameArea(trades, area) : null;
  const diff = s?.last && buy > 0 ? buy / s.last.amount - 1 : null;
  const pct = diff == null ? '' : `${Math.abs(diff * 100).toFixed(1)}%`;
  return (
    <div data-lot-trades="1" style={{ marginTop: 8 }}>
      {!trades && (
        <button type="button" data-lot-load="1" disabled={!!st?.loading} onClick={load}
          style={{ border: `1px solid ${PALETTE.accent}`, background: PALETTE.panel, color: PALETTE.accentDark, borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: st?.loading ? 0.5 : 1 }}>💰 이 건물 지난 실거래 보기</button>
      )}
      {st?.loading && p('최근 거래를 찾는 중…', { color: PALETTE.textMuted })}
      {st?.err && p(st.err, { color: '#B23A2E' })}
      {trades && (
        <>
          <strong style={{ fontSize: 13 }}>💰 이 건물 최근 {st.more ? 2 : 5}년 실거래 {trades.length}건</strong>
          {st.more && p('그 앞 3년 거래를 더 찾는 중… 이 지역을 처음 볼 때는 10초쯤 걸려요.', { color: PALETTE.textMuted })}
          {!trades.length && !st.more && p('이 지번으로 신고된 빌라 거래가 없어요.')}
          {s.last && (
            <div data-lot-sum="1" style={{ background: PALETTE.accentSoft, borderRadius: 10, padding: '9px 12px', marginTop: 6, fontSize: 12.5, lineHeight: 1.6 }}>
              같은 면적({s.last.area}㎡) 마지막 거래 <strong>{fmtEok(s.last.amount)}</strong> ({day(s.last.date)}{s.last.floor != null && ` · ${s.last.floor < 0 ? `지하 ${-s.last.floor}` : s.last.floor}층`})
              {diff != null && <div style={{ fontWeight: 800 }}>{Math.abs(diff) < 0.0005 ? '매수가가 이때와 같아요' : `매수가가 이때보다 ${pct} ${diff > 0 ? '높아요' : '낮아요'}`}</div>}
            </div>
          )}
          {trades.length > 0 && Number(area) > 0 && !s.last && !st.more && p('같은 면적의 거래는 없어요. 아래 다른 면적 거래를 참고하세요.')}
          {onLand && s.land != null && Number(landAr) !== s.land && (
            <button type="button" data-lot-land="1" onClick={() => onLand(s.land)} style={{ border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, color: PALETTE.accentDark, borderRadius: 999, padding: '5px 11px', fontSize: 12, fontWeight: 700, cursor: 'pointer', marginTop: 8 }}>같은 면적의 대지지분 {s.land}㎡ 넣기</button>
          )}
          {trades.length > 0 && (
            <div style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 10, marginTop: 8 }}>
              {trades.slice(0, all ? 100 : 5).map((t, i) => (
                <div key={`${t.date}${t.amount}${i}`} data-lot-row="1" style={{ display: 'flex', flexWrap: 'wrap', gap: '0 10px', alignItems: 'baseline', padding: '8px 10px', borderTop: i ? `1px solid ${PALETTE.border}` : 'none', fontSize: 12.5, background: s.rows.includes(t) ? PALETTE.accentSoft : 'transparent' }}>
                  <span style={{ color: PALETTE.textSecondary }}>{day(t.date)}</span>
                  <strong>{fmtEok(t.amount)}</strong>
                  <span style={{ marginLeft: 'auto', color: PALETTE.textSecondary }}>{[t.area && `${t.area}㎡`, t.floor != null && (t.floor < 0 ? `지하 ${-t.floor}층` : `${t.floor}층`), t.landAr && `대지 ${t.landAr}㎡`, t.direct && '직거래', t.share && '지분'].filter(Boolean).join(' · ')}</span>
                </div>
              ))}
            </div>
          )}
          {trades.length > 5 && !all && <button type="button" onClick={() => setAll(true)} style={{ border: 'none', background: 'none', color: PALETTE.accentDark, fontSize: 12, fontWeight: 700, padding: '8px 0 0', cursor: 'pointer' }}>{trades.length - 5}건 더 보기</button>}
          {st.failed > 0 && p(`정부 서버가 ${st.failed}개월 치를 주지 않아 빠진 거래가 있을 수 있어요.`, { color: '#B23A2E' })}
          {p('옛 거래는 지금 시세와 다를 수 있어요. 직거래와 지분 거래는 목록에만 보이고 견줄 때는 빼요.', { color: PALETTE.textMuted, fontSize: 11 })}
        </>
      )}
    </div>
  );
}
