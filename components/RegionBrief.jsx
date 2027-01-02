'use client';

import { withNewName } from '../lib/region-rename';
import React, { useEffect, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { REGION_GROUPS, uniqueRegionLabel } from '../lib/regions';
import { fmtEok, fmtMan, fmtYm } from '../lib/region-brief';
import HouseTrades from './HouseTrades';
import RegionSearch from './RegionSearch';

// v316: 시장분석 "지역 리포트" — 지역 하나를 고르면 /api/region-brief(부동산원 주간·월간, 국토부 실거래 12개월,
// 일일 신고, 규제, 재개발 진행)를 한 장의 보고서로 보여준다. 최근 본 지역은 localStorage apt-dashboard-brief-recent.

const LS_KEY = 'apt-dashboard-brief-recent';
const DEFAULT_CHIPS = [
  { code: '41131', label: '성남 수정구' }, { code: '41133', label: '성남 중원구' }, { code: '41135', label: '성남 분당구' },
  { code: '41597', label: '화성 동탄구' }, { code: '11710', label: '서울 송파구' }, { code: '41210', label: '광명시' },
  { code: '26440', label: '부산 강서구' }, { code: '26350', label: '부산 해운대구' }, { code: '27260', label: '대구 수성구' },
];
const GRADE_COLOR = { 공식: '#0F766E', 언론: '#1D4ED8', 중개사: '#B45309' };
const color = (v) => (v > 0 ? PALETTE.up : v < 0 ? PALETTE.down : PALETTE.textMuted);
const fmtPct = (v, d = 2) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`);
const Pct = ({ v, d }) => <span style={{ color: color(v), fontWeight: 700 }}>{fmtPct(v, d)}</span>;
const fmtDate = (n) => { const s = String(n); return `${s.slice(2, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}`; };
const streakWord = (s) => {
  if (s?.parts?.length > 1 && !s.streak) return `${s.parts.join('·')} 평균`;
  if (!s || !s.streak) return '보합';
  const n = Math.abs(s.streak); const more = s.streakCapped ? '+' : '';
  return s.streak > 0 ? (n === 1 ? '상승 전환' : `${n}${more}주 연속 상승`) : (n === 1 ? '하락 전환' : `${n}${more}주 연속 하락`);
};

function Tile({ title, value, sub }) {
  return (
    <div style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 12, padding: '10px 12px', background: PALETTE.panel, minWidth: 0 }}>
      <div style={{ fontSize: 11.5, color: PALETTE.textMuted, marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color: PALETTE.textPrimary, overflowWrap: 'anywhere' }}>{value}</div>
      {sub && <div style={{ fontSize: 11.5, marginTop: 3, color: PALETTE.textSecondary, overflowWrap: 'anywhere' }}>{sub}</div>}
    </div>
  );
}

function MonthBars({ monthly, completeYm }) {
  const maxN = Math.max(1, ...monthly.map((m) => m.n));
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 130, padding: '6px 0' }} data-brief-bars="1">
      {monthly.map((m) => {
        const pending = m.ym > completeYm;
        return (
          <div key={m.ym} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}
            title={`${fmtYm(m.ym)} 매매 ${m.n}건${m.ppMed ? ` · 평당가 중간값 ${fmtMan(m.ppMed)}` : ''}${pending ? ' (아직 신고 기간 중)' : ''}`}>
            <span style={{ fontSize: 9.5, color: PALETTE.textMuted }}>{m.n}</span>
            <div style={{ width: '100%', maxWidth: 28, height: `${Math.max(2, (m.n / maxN) * 90)}px`, borderRadius: '4px 4px 0 0',
              background: pending ? PALETTE.accentSoft : PALETTE.accent, border: pending ? `1px dashed ${PALETTE.accent}` : 'none' }} />
            <span style={{ fontSize: 9.5, color: PALETTE.textMuted }}>{String(m.ym).slice(4, 6)}월</span>
          </div>
        );
      })}
    </div>
  );
}

function ZoneCard({ z, stages }) {
  return (
    <div style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 12, padding: '12px 14px', background: PALETTE.panel, minWidth: 0 }} data-brief-zone={z.id}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
        <strong style={{ fontSize: 14.5 }}>{z.name}</strong>
        <span style={{ fontSize: 11.5, color: PALETTE.textMuted }}>{z.type}{z.size && z.size !== '-' ? ` · ${z.size}` : ''}</span>
      </div>
      <div style={{ display: 'flex', gap: 3, margin: '10px 0 4px' }}>
        {stages.map((s, i) => (
          <div key={s} title={s} style={{ flex: 1, height: 7, borderRadius: 4, background: i <= z.stage ? PALETTE.accent : PALETTE.border }} />
        ))}
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, color: PALETTE.accentDark, marginBottom: 6 }}>
        지금: {stages[z.stage]}{z.stage + 1 < stages.length ? ` → 다음: ${stages[z.stage + 1]}` : ''}
      </div>
      <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5, lineHeight: 1.75 }}>
        {z.events.map(([d, t, g]) => (
          <li key={d + t}>
            <span style={{ color: PALETTE.textMuted }}>{d}</span> {t}{' '}
            <span style={{ fontSize: 10.5, color: '#fff', background: GRADE_COLOR[g.split('·')[0]] || PALETTE.textMuted, borderRadius: 6, padding: '1px 5px' }}>{g}</span>
          </li>
        ))}
      </ul>
      {z.note && <p style={{ fontSize: 11.5, color: PALETTE.textSecondary, margin: '8px 0 0', lineHeight: 1.6 }}>{z.note}</p>}
    </div>
  );
}

export default function RegionBrief({ styles }) {
  const [code, setCode] = useState(''); // 마지막에 본 지역(없으면 수정구). 저장값을 읽은 뒤 정한다
  const [sido, setSido] = useState('');
  const [recent, setRecent] = useState([]);
  const [state, setState] = useState({ loading: true, d: null, error: null });

  useEffect(() => {
    let first = '41131';
    try { const r = JSON.parse(localStorage.getItem(LS_KEY) || '[]'); if (Array.isArray(r)) { const ok = r.filter((x) => x && /^\d{5}$/.test(x.code)).slice(0, 8); setRecent(ok); first = ok[0]?.code || first; } } catch { /* 없음 */ }
    // v318: 후보 비교 표에서 지역 이름을 누르고 넘어온 경우 그 지역으로
    try { const o = sessionStorage.getItem('apt-dashboard-brief-open'); if (o && /^\d{5}$/.test(o)) { sessionStorage.removeItem('apt-dashboard-brief-open'); first = o; } } catch { /* 없음 */ }
    setCode(first);
  }, []);

  useEffect(() => {
    if (!code) return undefined;
    let dead = false;
    setState({ loading: true, d: null, error: null });
    fetch(`/api/region-brief?code=${code}`)
      .then((r) => r.json())
      .then((d) => { if (!dead) setState(d.ok ? { loading: false, d, error: null } : { loading: false, d: null, error: d.error || '리포트를 만들지 못했어요.' }); })
      .catch(() => { if (!dead) setState({ loading: false, d: null, error: '리포트를 불러오지 못했어요.' }); });
    return () => { dead = true; };
  }, [code]);

  const group = REGION_GROUPS.find((g) => g.sido === sido);
  const pick = (c, label) => {
    setCode(c);
    const next = [{ code: c, label }, ...recent.filter((x) => x.code !== c)].slice(0, 8);
    setRecent(next);
    try { localStorage.setItem(LS_KEY, JSON.stringify(next)); } catch { /* 저장 못 함 */ }
  };
  const chips = [...recent, ...DEFAULT_CHIPS.filter((c) => !recent.some((r) => r.code === c.code))].slice(0, 10);

  const d = state.d;
  const t = d?.trades;
  const w = t?.window;
  const wk = d?.weekly?.self;
  const reg = d?.regulation;

  return (
    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'minmax(0, 1fr)' }} data-region-brief="1">
      <div style={styles.card} className="ui-card">
        <h2 style={{ ...styles.sectionTitle, marginBottom: 4 }}>📋 어느 지역을 볼까요?</h2>
        <p style={{ fontSize: 12, color: PALETTE.textMuted, margin: '0 0 10px' }}>전국 시·군·구를 이름으로 찾거나 목록에서 고르세요.</p>
        <RegionSearch styles={styles} onPick={(h) => pick(h.code, h.label)} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }} className="no-print">
          <select aria-label="시·도" data-brief-sido="1" value={sido} onChange={(e) => setSido(e.target.value)} style={{ ...styles.select, width: 'auto', fontSize: 13 }}>
            <option value="">시·도 고르기</option>
            {REGION_GROUPS.map((g) => <option key={g.sido} value={g.sido}>{g.sido}</option>)}
          </select>
          {group && (
            <select aria-label="시·군·구" data-brief-sgg="1" value={group.items.some((r) => r.code === code) ? code : ''} onChange={(e) => e.target.value && pick(e.target.value, uniqueRegionLabel(e.target.value))} style={{ ...styles.select, width: 'auto', maxWidth: '100%', fontSize: 13 }}>
              <option value="">시·군·구 고르기</option>
              {group.items.map((r) => <option key={r.code} value={r.code}>{withNewName(r.code, r.name)}</option>)}
            </select>
          )}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {chips.map((c) => (
            <button key={c.code} type="button" onClick={() => pick(c.code, c.label)} data-brief-chip={c.code}
              style={{ border: `1px solid ${code === c.code ? PALETTE.accent : PALETTE.border}`, background: code === c.code ? PALETTE.accent : PALETTE.panel, color: code === c.code ? '#fff' : PALETTE.textPrimary, borderRadius: 999, padding: '5px 11px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>{c.label}</button>
          ))}
        </div>
      </div>

      {state.loading && <div style={styles.card} className="ui-card"><p style={{ margin: 0, fontSize: 13, color: PALETTE.textMuted }}>리포트를 만드는 중… (처음 보는 지역은 국토부 12개월을 받느라 10초쯤 걸려요)</p></div>}
      {state.error && <div style={styles.card} className="ui-card"><p style={{ margin: 0, fontSize: 13, color: '#B23A2E' }}>{state.error}</p></div>}

      {d && (
        <>
          <div style={styles.card} className="ui-card" data-brief-summary="1">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
              <h2 style={{ ...styles.sectionTitle, marginBottom: 0 }}>📋 {withNewName(d.region.code, d.region.label)} 지역 리포트</h2>
              <span style={{ fontSize: 11.5, color: PALETTE.textMuted }}>{new Date(d.generatedAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} 기준</span>
            </div>
            {reg && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '8px 0 2px' }} data-brief-reg="1">
                {[reg.adjusted && '조정대상지역', reg.speculative && '투기과열지구', reg.landPermit && `토지거래허가 ~${reg.landPermit.until}`].filter(Boolean).map((x) => (
                  <span key={x} style={{ fontSize: 11.5, fontWeight: 700, color: '#9A3412', background: '#FFEDD5', borderRadius: 999, padding: '3px 9px' }}>{x}</span>
                ))}
                {!reg.adjusted && !reg.landPermit && <span style={{ fontSize: 11.5, fontWeight: 700, color: '#166534', background: '#DCFCE7', borderRadius: 999, padding: '3px 9px' }}>비규제</span>}
              </div>
            )}
            <ul style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 13.5, lineHeight: 1.85 }} data-brief-lines="1">
              {d.lines.map((l) => <li key={l} style={l.startsWith('해석:') ? { color: PALETTE.textSecondary, fontStyle: 'italic' } : null}>{l}</li>)}
            </ul>
            {(d.tradesError || d.backupNote) && <p style={{ fontSize: 11.5, color: '#B23A2E', margin: '8px 0 0' }}>{d.tradesError} {d.backupNote}</p>}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))', gap: 10 }} data-brief-tiles="1">
            <Tile title="부동산원 주간(전주 대비)" value={wk ? <Pct v={wk.wow} /> : '-'} sub={wk ? `${streakWord(wk)} · ${d.weekly.weekDesc || ''}` : '조사 지역 아님'} />
            <Tile title="부동산원 1년 변화" value={wk ? <Pct v={wk.chg52} /> : '-'} sub={wk ? <>13주 <Pct v={wk.chg13} /></> : null} />
            <Tile title="부동산원 평균 매매가" value={d.monthly ? fmtEok(d.monthly.v) : '-'} sub={d.monthly ? <>{fmtYm(d.monthly.ym)} · 전월 <Pct v={d.monthly.prev ? ((d.monthly.v - d.monthly.prev) / d.monthly.prev) * 100 : null} /></> : null} />
            <Tile title="실거래(최근 3개월)" value={w ? `${w.nRecent.toLocaleString('ko-KR')}건` : '-'} sub={w ? <>직전 3개월 대비 <Pct v={w.countChg} d={1} /></> : null} />
            <Tile title="평당가 중간값(공급면적)" value={w?.ppRecent ? fmtMan(w.ppRecent) : '-'} sub={w ? <>직전 3개월 대비 <Pct v={w.ppChg} d={1} /></> : null} />
            <Tile title="신고가(최근 3개월)" value={t ? `${t.highs.count}건` : '-'} sub="최근 1년 안 최고가 경신" />
            {d.unsold && <Tile title={`미분양${d.unsold.whole ? `(${d.unsold.whole} 전체)` : ''}`} value={`${d.unsold.all.at(-1).toLocaleString('ko-KR')}호`} sub={`${fmtYm(d.unsold.ym)} · 준공 후 ${d.unsold.done.at(-1)?.toLocaleString('ko-KR') ?? '-'}호`} />}
          </div>

          {t && (
            <div style={styles.card} className="ui-card">
              <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>📊 월별 매매 거래(국토부 실거래)</h3>
              <MonthBars monthly={t.monthly} completeYm={t.completeYm} />
              <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '4px 0 0' }}>점선 막대는 아직 신고 기간(계약 후 30일)이 끝나지 않은 달이라 건수가 더 늘어요. 직거래·해제 거래 제외.</p>
            </div>
          )}

          {t && t.top.length > 0 && (
            <div style={styles.card} className="ui-card" data-brief-top="1">
              <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>🏢 많이 거래된 단지 ({fmtYm(t.topSince)}부터)</h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
                  <thead><tr>{['단지', '동', '준공', '거래', '84형 중간값', '평당가', '최근 거래'].map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr></thead>
                  <tbody>
                    {t.top.map((c) => (
                      <tr key={c.dong + c.apt}>
                        <td style={{ ...styles.td, fontWeight: 700, whiteSpace: 'normal' }}>{c.apt}</td>
                        <td style={styles.td}>{c.dong}</td>
                        <td style={styles.td}>{c.buildYear || '-'}</td>
                        <td style={styles.td}>{c.n}건</td>
                        <td style={styles.td}>{c.med84 ? `${fmtEok(c.med84)} (${c.n84})` : '-'}</td>
                        <td style={styles.td}>{c.ppMed ? fmtMan(c.ppMed) : '-'}</td>
                        <td style={styles.td}>{fmtEok(c.last.amount)} · {Math.round(c.last.area)}㎡ · {fmtDate(c.last.date)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {t && t.highs.top.length > 0 && (
            <div style={styles.card} className="ui-card" data-brief-highs="1">
              <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>🔺 크게 넘은 신고가 ({fmtYm(t.highs.since)}부터, 최근 1년 안 최고가 대비)</h3>
              <ol style={{ margin: 0, paddingLeft: 20, fontSize: 12.5, lineHeight: 1.85 }}>
                {t.highs.top.map((h) => (
                  <li key={`${h.apt}${h.date}${h.amount}`}>
                    <strong>{h.apt}</strong> {Math.round(h.area)}㎡ {fmtEok(h.amount)} ({fmtDate(h.date)}) — 이전 {fmtEok(h.prevAmount)}({fmtDate(h.prevDate)}) 대비 <Pct v={h.pct} d={1} />
                  </li>
                ))}
              </ol>
            </div>
          )}

          {d.region.kind === 'sgg' && <HouseTrades code={d.region.code} styles={styles} />}

          <div style={styles.card} className="ui-card" data-brief-zones="1">
            <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>🏗️ 재개발 진행 ({d.zones.length}곳 정리됨 · {d.zonesUpdated} 기준)</h3>
            {d.zones.length === 0 ? (
              <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: 0, lineHeight: 1.7 }}>
                이 지역 재개발 구역은 아직 정리하지 않았어요. Claude에게 "○○ 재개발 어디까지 진행됐어?"라고 물으면 고시·보도를 찾아 조사하고 여기에 더해요.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))' }}>
                {d.zones.map((z) => <ZoneCard key={z.id} z={z} stages={d.stages} />)}
              </div>
            )}
            <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '10px 0 0', lineHeight: 1.6 }}>
              등급: <span style={{ color: GRADE_COLOR.공식, fontWeight: 700 }}>공식</span>(시 고시·법령 원문) · <span style={{ color: GRADE_COLOR.언론, fontWeight: 700 }}>언론</span> · <span style={{ color: GRADE_COLOR.중개사, fontWeight: 700 }}>중개사</span>(주장, 미확인).
            </p>
          </div>

          {reg && (reg.notes.length > 0 || reg.landPermit) && (
            <div style={styles.card} className="ui-card">
              <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>⚖️ 규제 메모 ({reg.asOf} 정리)</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.75 }}>
                {reg.landPermit && <li>토지거래허가: {reg.landPermit.scope}, ~{reg.landPermit.until}. {reg.landPermit.note}</li>}
                {reg.notes.map((n) => <li key={n}>{n}</li>)}
                {reg.sources.map((s) => <li key={s} style={{ color: PALETTE.textMuted }}>출처: {s}</li>)}
              </ul>
            </div>
          )}

          <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: 0, lineHeight: 1.7 }}>
            자료: {Object.values(d.sources).join(' · ')}. 숫자는 원자료를 그대로 옮겼고, &quot;해석&quot; 문장만 단순 규칙으로 만든 것이에요. 투자 권유가 아니라 판단 보조용입니다.
          </p>
        </>
      )}
    </div>
  );
}
