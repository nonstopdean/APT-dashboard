'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fmtEok } from '../lib/region-brief';
import { hoName } from '../lib/building';
import { unitPrices, matchUnit, guessRight, GUESS_TIMES } from '../lib/public-price';

// v354: 빌라 호수별 공시가격. 권리가액을 모를 때 어림값을 넣는다(어림이라고 표시해 둔다).
const RED = '#B23A2E';
const pill = (on) => ({ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.accentDark, borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' });
export default function PublicPrice({ h, title, onChange }) {
  const [st, setSt] = useState(null); // { loading } | { err } | { units, many }
  const [ho, setHo] = useState(null);
  const seq = useRef(0);
  useEffect(() => { seq.current += 1; setSt(null); setHo(null); }, [h.code, h.dong, h.jibun]);
  useEffect(() => { setHo(null); }, [h.hosu]);
  const load = async () => {
    seq.current += 1; const my = seq.current;
    setSt({ loading: true });
    const d = await fetch(`/api/gongsi?regionCode=${h.code}&dong=${encodeURIComponent(h.dong.trim())}&jibun=${encodeURIComponent(h.jibun.trim())}`).then((r) => r.json()).catch(() => null);
    if (my !== seq.current) return;
    setSt(Array.isArray(d?.rows) ? { units: unitPrices(d.rows), many: d.rows.length >= 100 } : { err: true });
  };
  const p = (t, extra) => <p style={{ fontSize: 12, color: PALETTE.textSecondary, margin: '6px 0 0', lineHeight: 1.6, ...extra }}>{t}</p>;
  const units = st?.units;
  const mine = units ? matchUnit(units, h.hosu) : null;
  const u = units?.find((x) => `${x.dong}|${x.ho}` === ho) || mine;
  const right = Math.round(Number(h.right) * 10000);
  const buy = Math.round(Number(h.buy) * 10000);
  const dongs = new Set((units || []).map((x) => x.dong)).size > 1;
  return (
    <div data-pubprice={h.id} style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: 12, marginTop: 10, fontSize: 13, lineHeight: 1.6 }}>
      <strong style={{ overflowWrap: 'anywhere' }}>🏷️ {title} · 공시가격으로 권리가액 어림하기</strong>
      {h.rg && p(`지금 권리가액 ${fmtEok(right)}은 공시가격 ${fmtEok(h.rg.pub)}의 ${h.rg.m}배로 어림한 값이에요.`, { color: PALETTE.accentDark, fontWeight: 700 })}
      {!units && <div style={{ marginTop: 8 }}><button type="button" data-pub-load="1" disabled={!!st?.loading} onClick={load} style={{ ...pill(false), opacity: st?.loading ? 0.5 : 1 }}>{st?.loading ? '공시가격을 찾는 중…' : '호수별 공시가격 보기'}</button></div>}
      {st?.err && p('공시가격을 받지 못했어요. 잠시 뒤 다시 눌러 주세요.', { color: RED })}
      {units && !units.length && p('이 지번의 공동주택 공시가격이 없어요. 단독·다가구주택이거나 새로 지은 집일 수 있어요.')}
      {units?.length > 0 && (
        <>
          {h.hosu && !mine && p(`고른 ${hoName(h.hosu.ho)}와 맞는 공시가격을 찾지 못했어요. 주택이 아닌 호수는 공시가격이 없어요. 아래에서 직접 골라 주세요.`, { color: RED })}
          {p('사려는 호수를 고르세요.')}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4, maxHeight: 180, overflowY: 'auto' }}>
            {units.map((x) => <button key={`${x.dong}|${x.ho}`} type="button" data-pub-unit={x.ho} aria-pressed={x === u} onClick={() => setHo(`${x.dong}|${x.ho}`)} style={pill(x === u)}>{dongs && x.dong ? `${x.dong} ` : ''}{hoName(x.ho)} {fmtEok(x.price)}</button>)}
          </div>
          {st.many && p('호수가 많아 일부만 보일 수 있어요.', { color: PALETTE.textMuted })}
          {u && (
            <div data-pub-sum="1" style={{ background: PALETTE.accentSoft, borderRadius: 10, padding: '9px 12px', marginTop: 8, fontSize: 12.5 }}>
              {hoName(u.ho)}{u.area ? `(${u.area}㎡)` : ''} {u.year}년 공시가격 <strong>{fmtEok(u.price)}</strong>
              {buy > 0 && <div>매수가는 공시가격의 {(buy / u.price).toFixed(1)}배예요.</div>}
              {right > 0 && !h.rg && <div>넣은 권리가액은 공시가격의 {(right / u.price).toFixed(2)}배예요.</div>}
              <div style={{ marginTop: 6 }}>권리가액을 모르면 어림값을 넣어 볼 수 있어요.{right > 0 && !h.rg && ' 누르면 넣어 둔 권리가액이 바뀌어요.'}</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                {GUESS_TIMES.map((m) => {
                  const v = guessRight(u.price, m);
                  const on = h.rg?.pub === u.price && h.rg.m === m;
                  return <button key={m} type="button" data-pub-guess={m} aria-pressed={on} onClick={() => onChange({ ...h, right: v, rg: { pub: u.price, m } })} style={pill(on)}>{m}배 · {fmtEok(Number(v) * 10000)}</button>;
                })}
              </div>
            </div>
          )}
        </>
      )}
      <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 }}>
        진짜 권리가액은 감정평가액에 비례율을 곱한 값이라 시행자(조합)만 알려 줄 수 있어요. 공시가격의 몇 배인지 정해진 기준은 없고, 1배·1.3배·1.6배는 예로 든 숫자예요. 세 값으로 바꿔 보며 결과가 얼마나 흔들리는지 보는 용도로 쓰세요.
      </p>
    </div>
  );
}
