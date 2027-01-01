'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fmtW, streakText, focusWeekly } from '../lib/weekly-report';

// v314: 시장분석 "주간 시황" — /api/weekly-report(한국부동산원 (주) 매매가격지수, 전국 236곳 약 1년)를
// 기사 문장 + 관심 지역 표 + 시·도 표 + 순위로 보여준다. 관심 지역은 기본 묶음(성남·동탄·부산·수도권 후보)에
// 직접 찾아 넣은 지역을 더한다(localStorage apt-dashboard-weekly-watch, R-ONE 이름 목록).

const LS_KEY = 'apt-dashboard-weekly-watch';
const FOCUS_KEY = 'apt-dashboard-weekly-focus'; // v377: 골라 보는 지역(R-ONE 이름)
const BASE_KEY = 'apt-dashboard-weekly-hide-base';
const color = (w) => (w > 0 ? PALETTE.up : w < 0 ? PALETTE.down : PALETTE.textMuted);
const Pct = ({ v }) => <span style={{ color: color(v), fontWeight: 700 }}>{fmtW(v)}</span>;

function RegionTable({ rows, styles, onRemove }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 460 }}>
        <thead>
          <tr>{['지역', '전주 대비', '흐름', '4주', '13주', '1년', onRemove ? '' : null].filter((h) => h !== null).map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.full} data-weekly-row={s.full}>
              <td style={{ ...styles.td, fontWeight: 700 }} title={s.full.replace(/>/g, ' > ')}>{s.name}</td>
              <td style={styles.td}><Pct v={s.wow} /></td>
              <td style={{ ...styles.td, fontSize: 11.5, color: color(s.streak) }}>{streakText(s) || '보합'}</td>
              <td style={styles.td}><Pct v={s.chg4} /></td>
              <td style={styles.td}><Pct v={s.chg13} /></td>
              <td style={styles.td}><Pct v={s.chg52} /></td>
              {onRemove && (
                <td style={styles.td}>
                  {s.custom && <button type="button" onClick={() => onRemove(s.full)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: PALETTE.textMuted }} title="관심 지역에서 빼기">✕</button>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RankCard({ title, rows, render, styles }) {
  return (
    <div style={{ ...styles.card, minWidth: 0 }} className="ui-card">
      <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>{title}</h3>
      {rows.length === 0 ? <p style={{ fontSize: 12, color: PALETTE.textMuted, margin: 0 }}>없음</p> : (
        <ol style={{ margin: 0, paddingLeft: 20, fontSize: 12.5, lineHeight: 1.8 }}>
          {rows.map((s) => <li key={s.full}>{s.name} {render(s)}</li>)}
        </ol>
      )}
    </div>
  );
}

export default function WeeklyMarket({ styles }) {
  const [data, setData] = useState({ loading: true, d: null, error: '' });
  const [custom, setCustom] = useState([]);
  const [q, setQ] = useState('');

  const [focus, setFocus] = useState('');
  const [fq, setFq] = useState('');
  const [hideBase, setHideBase] = useState(false);
  const pickFocus = (f) => { setFocus(f); setFq(''); try { localStorage.setItem(FOCUS_KEY, f); } catch (e) { /* 저장 못 함 */ } };

  useEffect(() => {
    try { setFocus(localStorage.getItem(FOCUS_KEY) || ''); setHideBase(localStorage.getItem(BASE_KEY) === '1'); } catch (e) { /* 없음 */ }
    try {
      const v = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
      if (Array.isArray(v)) setCustom(v.filter((x) => typeof x === 'string').slice(0, 30));
    } catch (e) { /* 저장값이 없으면 기본 묶음만 */ }
    let cancelled = false;
    fetch('/api/weekly-report')
      .then((r) => r.json())
      .then((j) => { if (!cancelled) setData({ loading: false, d: j.ok ? j : null, error: j.ok ? '' : (j.error || '불러오지 못했어요.') }); })
      .catch(() => { if (!cancelled) setData({ loading: false, d: null, error: '불러오지 못했어요.' }); });
    return () => { cancelled = true; };
  }, []);

  const saveCustom = (next) => {
    setCustom(next);
    try { localStorage.setItem(LS_KEY, JSON.stringify(next)); } catch (e) { /* 막혀 있으면 이번 방문만 */ }
  };
  const r = data.d?.report;
  const allByFull = useMemo(() => new Map((r?.all || []).map((s) => [s.full, s])), [r]);
  const customRows = custom.map((f) => allByFull.get(f)).filter(Boolean).map((s) => ({ ...s, custom: true }));
  const find = (text) => {
    const t = text.replace(/\s+/g, '');
    if (!t || !r) return [];
    return (r.all || []).filter((s) => s.full.replace(/[>\s]/g, '').includes(t) || s.name.replace(/\s+/g, '').includes(t)).slice(0, 12);
  };
  const hits = find(q);
  const fHits = find(fq);
  const fc = r && focus ? focusWeekly(r.all, r.aggregates, focus) : null;

  if (data.loading) return <div style={styles.card} className="ui-card"><p style={{ margin: 0, fontSize: 13, color: PALETTE.textMuted }}>부동산원 주간 자료를 불러오는 중… (처음엔 5초쯤 걸려요)</p></div>;
  if (!r) return <div style={styles.card} className="ui-card"><p style={{ margin: 0, fontSize: 13, color: '#B23A2E' }}>{data.error || '자료가 없어요.'}</p></div>;

  return (
    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'minmax(0, 1fr)' }} data-weekly-market="1">
      <div style={styles.card} className="ui-card" data-weekly-focus={fc ? focus : ''}>
        <h2 style={{ ...styles.sectionTitle, marginBottom: 8 }}>🔎 지역 골라 보기</h2>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }} className="no-print">
          {[{ full: '', name: '전국' }, ...r.sido].map((s) => { const on = s.full === (fc ? focus : ''); return <button key={s.full || 'all'} type="button" data-weekly-focus-pick={s.full || 'all'} onClick={() => pickFocus(s.full)} style={{ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.textPrimary, borderRadius: 999, padding: '5px 11px', fontSize: 12, fontWeight: on ? 700 : 500, cursor: 'pointer' }}>{s.name === '전남광주' ? '광주·전남' : s.name}</button>; })}
        </div>
        <input className="no-print" value={fq} onChange={(e) => setFq(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && fHits[0]) pickFocus(fHits[0].full); }} aria-label="지역 찾기" data-weekly-focus-search="1" placeholder="구·시 이름으로 찾기 (예: 해운대, 수성, 청주)" style={{ ...styles.select, width: '100%', maxWidth: 360, fontSize: 13, boxSizing: 'border-box' }} />
        {fq.trim() && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>{fHits.map((s) => <button key={s.full} type="button" data-weekly-focus-hit={s.full} onClick={() => pickFocus(s.full)} style={{ border: `1px solid ${PALETTE.accent}`, background: PALETTE.accentSoft, color: PALETTE.textPrimary, borderRadius: 999, padding: '5px 10px', fontSize: 12, cursor: 'pointer' }}>{s.full.replace(/>/g, ' › ')}</button>)}{!fHits.length && <span style={{ fontSize: 12, color: PALETTE.textMuted }}>부동산원이 매주 조사하는 지역에는 없어요(군 지역은 대부분 빠져 있어요).</span>}</div>}
        {fc && (
          <div style={{ marginTop: 12 }}>
            <p data-weekly-focus-text="1" style={{ fontSize: 13.5, lineHeight: 1.75, margin: '0 0 8px' }}>
              이번 주 <b>{fc.self.name}</b> 아파트값은 <Pct v={fc.self.wow} />{streakText(fc.self) && ` (${streakText(fc.self)})`}이에요. 13주 동안 <Pct v={fc.self.chg13} />, 1년 동안 <Pct v={fc.self.chg52} /> 움직였어요.
              {fc.up != null && <> 안에 있는 {fc.rows.length}곳 가운데 오른 곳 <b>{fc.up}</b>, 그대로 {fc.flat}, 내린 곳 <b>{fc.down}</b>이에요.</>}
              {fc.rank && <> 같은 시·도 {fc.of}곳 중 상승률 <b>{fc.rank}번째</b>예요.</>}
            </p>
            <RegionTable rows={fc.rows} styles={styles} />
          </div>
        )}
      </div>

      <div style={styles.card} className="ui-card" data-weekly-article="1">
        <h2 style={{ ...styles.sectionTitle, marginBottom: 4 }}>📰 주간 아파트값 시황</h2>
        <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: '0 0 10px' }}>
          한국부동산원 (주) 아파트 매매가격지수 · {r.weekDesc ? `${r.weekDesc} 조사` : r.week} · 전국 {r.regions}개 지역 · 6시간마다 갱신
        </p>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.85 }}>
          {data.d.lines.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
        <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '10px 0 0', lineHeight: 1.6 }}>
          숫자를 그대로 문장으로 옮긴 자동 요약이에요(해석·추천 아님). "N주 이상"은 받은 기간(약 1년) 내내 같은 방향이었다는 뜻이에요. 주간 지수는 표본 아파트의 시세 조사값이라 실거래가와 다를 수 있어요.
        </p>
      </div>

      <div style={styles.card} className="ui-card" data-weekly-watch="1">
        <h2 style={styles.sectionTitle}>⭐ 관심 지역</h2>
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'minmax(0, 1fr)' }}>
          {[...(hideBase ? [] : r.watch.filter((g) => g.rows.length)), ...(customRows.length ? [{ group: '내가 추가한 지역', rows: customRows }] : [])].map((g) => (
            <div key={g.group}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: PALETTE.accentDark, marginBottom: 4 }}>{g.group}</div>
              <RegionTable rows={g.rows} styles={styles} onRemove={g.group === '내가 추가한 지역' ? (f) => saveCustom(custom.filter((x) => x !== f)) : null} />
            </div>
          ))}
        </div>
        <button type="button" className="no-print" data-weekly-hide-base={hideBase ? 1 : 0} onClick={() => { const v = !hideBase; setHideBase(v); try { localStorage.setItem(BASE_KEY, v ? '1' : '0'); } catch (e) { /* 저장 못 함 */ } }} style={{ marginTop: 10, border: 'none', background: 'none', padding: 0, color: PALETTE.accentDark, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{hideBase ? '기본 지역(성남·동탄·부산 등) 다시 보기' : '기본 지역(성남·동탄·부산 등) 숨기기'}</button>
        <div style={{ marginTop: 12 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="지역 찾아 추가 (예: 송파, 해운대, 수지)" data-weekly-search="1"
            style={{ ...styles.select, width: '100%', maxWidth: 360, fontSize: 13, boxSizing: 'border-box' }} />
          {hits.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {hits.map((s) => {
                const on = custom.includes(s.full);
                return (
                  <button key={s.full} type="button" data-weekly-add={s.full}
                    onClick={() => saveCustom(on ? custom.filter((x) => x !== s.full) : [...custom, s.full].slice(-30))}
                    style={{ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accentSoft : PALETTE.panel, color: PALETTE.textPrimary, borderRadius: 999, padding: '5px 10px', fontSize: 12, cursor: 'pointer' }}>
                    {on ? '✓ ' : '+ '}{s.full.replace(/>/g, ' › ')} <Pct v={s.wow} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12 }}>
        <RankCard title="🔺 상승률 상위" rows={r.topUp} styles={styles} render={(s) => <Pct v={s.wow} />} />
        <RankCard title="🔻 하락률 상위" rows={r.topDown} styles={styles} render={(s) => <Pct v={s.wow} />} />
        <RankCard title="⏫ 가장 오래 오른 곳" rows={r.longestUp} styles={styles} render={(s) => <span style={{ color: PALETTE.up, fontSize: 11.5 }}>{streakText(s)}</span>} />
        <RankCard title="⏬ 가장 오래 내린 곳" rows={r.longestDown} styles={styles} render={(s) => <span style={{ color: PALETTE.down, fontSize: 11.5 }}>{streakText(s)}</span>} />
        <RankCard title="↗️ 이번 주 상승 전환" rows={r.turnedUp} styles={styles} render={(s) => <Pct v={s.wow} />} />
        <RankCard title="↘️ 이번 주 하락 전환" rows={r.turnedDown} styles={styles} render={(s) => <Pct v={s.wow} />} />
      </div>

      <div style={styles.card} className="ui-card" data-weekly-sido="1">
        <h2 style={styles.sectionTitle}>🗺️ 시·도별</h2>
        <RegionTable rows={[...r.aggregates.filter((s) => ['전국', '수도권', '지방권'].includes(s.full)), ...r.sido]} styles={styles} />
      </div>
    </div>
  );
}
