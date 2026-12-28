'use client';

import React, { useEffect, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fmtEok, fmtMan, fmtYm } from '../lib/region-brief';

// v330: 지역 리포트 아래 "🏚️ 빌라·단독·토지 실거래" — /api/house-trades(최근 6개월). 재개발 구역은 아파트보다 이런 거래가 많다.
const TYPES = [['detached', '단독·다가구'], ['rowhouse', '연립·다세대'], ['land', '토지']];
const AREA_WORD = { detached: '대지', rowhouse: '전용', land: '거래면적' };
const fmtDate = (s) => `${s.slice(2, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}`;

export default function HouseTrades({ code, styles }) {
  const [type, setType] = useState('detached');
  const [dong, setDong] = useState(null);
  const [st, setSt] = useState({ loading: true, d: null });

  useEffect(() => {
    let dead = false;
    setSt({ loading: true, d: null }); setDong(null);
    fetch(`/api/house-trades?code=${code}&months=6`)
      .then((r) => r.json())
      .then((d) => { if (!dead) setSt({ loading: false, d }); })
      .catch(() => { if (!dead) setSt({ loading: false, d: null }); });
    return () => { dead = true; };
  }, [code]);

  const d = st.d;
  const t = d?.types?.[type];
  const rows = (t?.recent || []).filter((x) => !dong || x.dong === dong);
  return (
    <div style={styles.card} className="ui-card" data-house-trades="1">
      <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>🏚️ 빌라·단독·토지 실거래 (최근 6개월)</h3>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
        {TYPES.map(([k, label]) => {
          const x = d?.types?.[k];
          const on = type === k;
          return (
            <button key={k} type="button" data-house-type={k} onClick={() => { setType(k); setDong(null); }}
              style={{ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.textPrimary, borderRadius: 999, padding: '5px 11px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              {label}{x ? (x.ok ? ` ${x.n}` : ' · 준비 중') : ''}
            </button>
          );
        })}
      </div>
      {st.loading && <p style={{ margin: 0, fontSize: 12.5, color: PALETTE.textMuted }}>국토부에서 받는 중… (처음엔 10초쯤)</p>}
      {!st.loading && !t && <p style={{ margin: 0, fontSize: 12.5, color: '#B23A2E' }}>실거래를 받지 못했어요.</p>}
      {t && !t.ok && (
        <p style={{ margin: 0, fontSize: 12.5, color: PALETTE.textSecondary }}>
          {t.label} 자료는 아직 열리지 않았어요(공공데이터포털 승인 반영 대기). 열리면 자동으로 나와요.
        </p>
      )}
      {t && t.ok && (
        <>
          <div style={{ fontSize: 13, lineHeight: 1.8 }} data-house-summary="1">
            거래 <strong>{t.n}건</strong> · 거래가 중간값 <strong>{fmtEok(t.medAmount)}</strong>
            {t.medPy ? <> · {AREA_WORD[type]} 평당 중간값 <strong>{fmtMan(t.medPy)}</strong></> : null}
            {t.failedMonths?.length ? <span style={{ color: '#B23A2E' }}> (못 받은 달 {t.failedMonths.map(fmtYm).join(', ')})</span> : null}
          </div>
          {t.dongs.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0' }}>
              <button type="button" onClick={() => setDong(null)} data-house-dong="all"
                style={{ border: `1px solid ${!dong ? PALETTE.accent : PALETTE.border}`, background: !dong ? PALETTE.accentSoft : PALETTE.panel, borderRadius: 999, padding: '4px 10px', fontSize: 11.5, cursor: 'pointer' }}>전체</button>
              {t.dongs.map((g) => (
                <button key={g.dong} type="button" onClick={() => setDong(dong === g.dong ? null : g.dong)} data-house-dong={g.dong}
                  title={`거래가 중간값 ${fmtEok(g.medAmount)}${g.medPy ? ` · 평당 ${fmtMan(g.medPy)}` : ''}`}
                  style={{ border: `1px solid ${dong === g.dong ? PALETTE.accent : PALETTE.border}`, background: dong === g.dong ? PALETTE.accentSoft : PALETTE.panel, borderRadius: 999, padding: '4px 10px', fontSize: 11.5, cursor: 'pointer' }}>
                  {g.dong} {g.n}{g.medPy ? ` · 평당 ${fmtMan(g.medPy)}` : ''}
                </button>
              ))}
            </div>
          )}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 520 }}>
              <thead><tr>{['계약일', '동·지번', type === 'rowhouse' ? '건물' : type === 'land' ? '지목·용도' : '유형', '면적', '거래가', '평당'].map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr></thead>
              <tbody>
                {rows.map((x, i) => (
                  <tr key={`${x.date}${x.jibun}${x.amount}${i}`}>
                    <td style={styles.td}>{fmtDate(x.date)}</td>
                    <td style={styles.td}>{x.dong} {x.jibun}</td>
                    <td style={{ ...styles.td, whiteSpace: 'normal' }}>{type === 'rowhouse' ? `${x.name || '-'}${x.floor != null ? ` ${Number(x.floor) < 0 ? `지하 ${-Number(x.floor)}` : x.floor}층` : ''}` : type === 'land' ? [x.jimok, x.landUse].filter(Boolean).join(' · ') : (x.kind || '-')}{x.buildYear ? ` (${x.buildYear})` : ''}{x.share ? ' · 지분' : ''}</td>
                    <td style={styles.td}>{x.area ? `${AREA_WORD[type]} ${Math.round(x.area)}㎡` : '-'}{type === 'detached' && x.floorArea ? ` · 연 ${Math.round(x.floorArea)}㎡` : ''}</td>
                    <td style={{ ...styles.td, fontWeight: 700 }}>{fmtEok(x.amount)}</td>
                    <td style={styles.td}>{!x.share && x.area ? fmtMan(x.amount / (x.area / 3.305785)) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '6px 0 0', lineHeight: 1.6 }}>
            국토교통부 실거래(직거래·해제 제외). 지번은 국토부가 일부를 가려서 줘요. 평당가는 {AREA_WORD[type]}면적 기준이고 지분 거래는 빼요. 최근 20건까지 보여요.
          </p>
        </>
      )}
    </div>
  );
}
