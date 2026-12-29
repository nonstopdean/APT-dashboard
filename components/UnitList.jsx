'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fetchBuilding } from '../lib/building-fetch';
import { hoName } from '../lib/building';

// v350: 이 지번의 호수별 용도(건축물대장 전유부). onPick이 있으면 줄을 눌러 사려는 호수를 고른다. picked = 고른 { dong, ho }.
const RED = '#B23A2E';
export default function UnitList({ code, dong, jibun, picked, onPick }) {
  const [st, setSt] = useState(null); // { loading, again } | { err } | { units }
  const seq = useRef(0);
  useEffect(() => { seq.current += 1; setSt(null); }, [code, dong, jibun]);
  const load = async () => {
    seq.current += 1; const my = seq.current;
    setSt({ loading: true });
    const d = await fetchBuilding(`code=${code}&dong=${encodeURIComponent(dong.trim())}&jibun=${encodeURIComponent(jibun.trim())}&units=1`, { alive: () => my === seq.current, onRetry: () => setSt({ loading: true, again: true }) });
    if (my !== seq.current) return;
    setSt(d?.ok && Array.isArray(d.units) ? { units: d.units } : { err: d?.code === 'TOO_MANY' ? '호수가 너무 많은 단지라 보여 드리지 못해요.' : '호수별 용도를 받지 못했어요. 잠시 뒤 다시 눌러 주세요.' });
  };
  const note = (t, color = PALETTE.textSecondary) => <p style={{ fontSize: 12, color, margin: '8px 0 0', lineHeight: 1.6 }}>{t}</p>;
  const units = st?.units;
  const shops = (units || []).filter((u) => u.kind === 'nothome').length;
  const many = new Set((units || []).map((u) => u.dong)).size > 1;
  return (
    <div data-unit-list="1" style={{ marginTop: 8 }}>
      {!units && (
        <button type="button" data-unit-load="1" disabled={!!st?.loading} onClick={load}
          style={{ border: `1px solid ${PALETTE.accent}`, background: PALETTE.panel, color: PALETTE.accentDark, borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: st?.loading ? 0.5 : 1 }}>
          {onPick ? '🚪 사려는 호수 고르기' : '🚪 호수별 용도 보기'}
        </button>
      )}
      {st?.loading && note(st.again ? '정부 서버가 늦어서 다시 묻고 있어요. 조금만 기다려 주세요…' : '호수별 용도를 찾는 중…', PALETTE.textMuted)}
      {st?.err && note(st.err, RED)}
      {units && !units.length && note('호수별 대장이 없어요. 단독·다가구주택이거나 지번이 다를 수 있어요.')}
      {units?.length > 0 && (
        <>
          <p data-unit-sum="1" style={{ fontSize: 12.5, fontWeight: 700, margin: '4px 0 6px', color: shops ? RED : PALETTE.textPrimary }}>
            {shops ? `⚠️ ${units.length}개 호수 중 ${shops}개는 주택이 아니에요` : units.every((u) => u.kind === 'home') ? `${units.length}개 호수가 모두 주택이에요` : `호수 ${units.length}개(용도 기록이 없는 호수가 있어요)`}
          </p>
          <div style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 10, maxHeight: 260, overflowY: 'auto' }}>
            {units.map((u, i) => {
              const on = !!picked && picked.ho === u.ho && picked.dong === u.dong;
              const bad = u.kind === 'nothome';
              const Tag = onPick ? 'button' : 'div';
              return (
                <Tag key={`${u.dong}|${u.ho}`} data-unit={u.ho} data-kind={u.kind} {...(onPick ? { type: 'button', 'aria-pressed': on, onClick: () => onPick(u) } : {})}
                  style={{ display: 'flex', gap: 10, width: '100%', boxSizing: 'border-box', textAlign: 'left', alignItems: 'baseline', padding: '8px 10px', border: 'none', borderTop: i ? `1px solid ${PALETTE.border}` : 'none', background: on ? PALETTE.accentSoft : PALETTE.panel, color: PALETTE.textPrimary, fontSize: 12.5, cursor: onPick ? 'pointer' : 'default' }}>
                  <strong style={{ flex: 'none', minWidth: 62 }}>{on ? '✓ ' : ''}{many && u.dong ? `${u.dong} ` : ''}{hoName(u.ho)}</strong>
                  <span style={{ flex: 'none', color: PALETTE.textSecondary }}>{u.area ? `${u.area}㎡` : ''}</span>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere', marginLeft: 'auto', textAlign: 'right', color: bad ? RED : PALETTE.textSecondary, fontWeight: bad ? 700 : 400 }}>{u.use || '용도 기록 없음'}</span>
                </Tag>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
