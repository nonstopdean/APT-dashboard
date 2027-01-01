'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { CANDIDATES, CANDIDATE_GROUPS, SORTS, candidateRow, sortRows } from '../lib/candidates';
import { REGION_GROUPS, regionLabel } from '../lib/regions';
import { leafRegions } from '../lib/daily-report';
import RegionSearch from './RegionSearch';
import { REG_AS_OF } from '../lib/regulation-status';
import { fmtEok, fmtMan } from '../lib/region-brief';

// v318: 시장분석 "후보 비교" — 매수 후보 지역(lib/candidates.js)을 한 표로. 지역마다 /api/region-brief를 받아(동시 3개,
// CDN 6시간 저장) 부동산원 주간·월간, 실거래 3개월, 신고가 비율, 84형 중간값, 규제, 재개발 정리 수를 나란히 놓는다.
// 지역 이름을 누르면 그 지역 리포트로 간다(sessionStorage apt-dashboard-brief-open).

const pctTxt = (v, d = 2) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toFixed(d)}%`);
const upDown = (v) => (v == null ? PALETTE.textSecondary : v > 0 ? PALETTE.up : v < 0 ? PALETTE.down : PALETTE.textSecondary);
const streakTxt = (r) => {
  if (r.streak == null || r.wow == null) return '';
  if (!r.streak) return '보합';
  const n = Math.abs(r.streak); const more = r.streakCapped ? '+' : '';
  return `${n}${more}주 ${r.streak > 0 ? '↑' : '↓'}`;
};
const MOOD_COLOR = { 매수세: '#B91C1C', '상승 둔화': '#C2410C', 상승: '#DC2626', 관망: '#1D4ED8', '저가 매수': '#0F766E', 하락: '#2563EB', 보합: '#64748B' };

// v377: 직접 추가한 지역(전국 구·시·군, 최대 10곳)
const MINE_KEY = 'apt-dashboard-candidates-mine';
const LEAF = new Set(leafRegions(REGION_GROUPS, REGION_GROUPS.map((g) => g.sido)).map((r) => r.code));
const FIXED = new Set(CANDIDATES.map((c) => c.code));
const canAdd = (h) => LEAF.has(h.code);
const GROUPS = [{ id: 'mine', label: '내가 추가' }, ...CANDIDATE_GROUPS];

export default function CandidateCompare({ styles, onOpenBrief = null }) {
  const [briefs, setBriefs] = useState({}); // code → { ok, d } | { error }
  const [sortId, setSortId] = useState('group');
  const [groups, setGroups] = useState(() => new Set(GROUPS.map((g) => g.id)));
  const [freeOnly, setFreeOnly] = useState(false);

  const [mine, setMine] = useState([]);
  const asked = useRef(new Set());
  const saveMine = (next) => { setMine(next); try { localStorage.setItem(MINE_KEY, JSON.stringify(next)); } catch { /* 저장 못 함 */ } };
  const addMine = (h) => { setGroups((p) => new Set([...p, FIXED.has(h.code) ? CANDIDATES.find((c) => c.code === h.code).group : 'mine'])); if (!FIXED.has(h.code) && !mine.includes(h.code)) saveMine([h.code, ...mine].slice(0, 10)); };
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(MINE_KEY) || '[]'); if (Array.isArray(v)) setMine([...new Set(v)].filter((c) => LEAF.has(c) && !FIXED.has(c)).slice(0, 10)); } catch { /* 없음 */ } }, []);
  useEffect(() => {
    mine.filter((c) => !asked.current.has(c)).forEach((code) => {
      asked.current.add(code);
      fetch(`/api/region-brief?code=${code}`).then((r) => r.json()).catch(() => null).then((d) => setBriefs((p) => ({ ...p, [code]: d?.ok ? { ok: true, d } : { error: true } })));
    });
  }, [mine]);
  const list = useMemo(() => [...mine.map((code) => ({ code, group: 'mine', reason: '내가 추가한 지역' })), ...CANDIDATES], [mine]);

  useEffect(() => {
    let dead = false;
    const queue = [...CANDIDATES];
    const worker = async () => {
      while (queue.length && !dead) {
        const c = queue.shift();
        try {
          const r = await fetch(`/api/region-brief?code=${c.code}`);
          const d = await r.json();
          if (!dead) setBriefs((p) => ({ ...p, [c.code]: d.ok ? { ok: true, d } : { error: true } }));
        } catch {
          if (!dead) setBriefs((p) => ({ ...p, [c.code]: { error: true } }));
        }
      }
    };
    Promise.all([worker(), worker(), worker()]);
    return () => { dead = true; };
  }, []);

  const rows = useMemo(() => list.map((c) => ({ ...candidateRow(briefs[c.code]?.d || null, c), loaded: Boolean(briefs[c.code]), failed: Boolean(briefs[c.code]?.error) })), [briefs, list]);
  const shown = useMemo(() => sortRows(rows.filter((r) => groups.has(r.group) && (!freeOnly || r.regFree === true)), sortId, list.map((c) => c.code)), [rows, groups, freeOnly, sortId, list]);
  const done = list.filter((c) => briefs[c.code]).length;
  const weekDesc = Object.values(briefs).find((b) => b.d?.weekly?.weekDesc)?.d.weekly.weekDesc;
  const completeYm = Object.values(briefs).find((b) => b.d?.trades?.completeYm)?.d.trades.completeYm;
  const groupLabel = Object.fromEntries(GROUPS.map((g) => [g.id, g.label]));

  // 열마다 1위(값이 2개 이상일 때만)
  const best = useMemo(() => {
    const out = {};
    ['wow', 'chg13', 'chg52', 'countChg', 'highRate'].forEach((k) => {
      const v = shown.map((r) => r[k]).filter((x) => x != null);
      if (v.length >= 2) out[k] = Math.max(...v);
    });
    return out;
  }, [shown]);

  const toggleGroup = (id) => setGroups((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n.size ? n : p; });
  const openBrief = (code) => {
    try { sessionStorage.setItem('apt-dashboard-brief-open', code); } catch { /* 없음 */ }
    if (onOpenBrief) onOpenBrief(code);
  };

  const th = { padding: '7px 8px', fontSize: 11, fontWeight: 700, color: PALETTE.textSecondary, textAlign: 'right', whiteSpace: 'nowrap', borderBottom: `1px solid ${PALETTE.border}`, background: PALETTE.panel };
  const td = { padding: '7px 8px', fontSize: 12, textAlign: 'right', whiteSpace: 'nowrap', borderBottom: `1px solid ${PALETTE.border}` };
  const cell = (k, v, txt) => <td style={{ ...td, color: upDown(v), fontWeight: best[k] != null && v === best[k] ? 800 : 500, textDecoration: best[k] != null && v === best[k] ? 'underline' : 'none' }}>{txt}</td>;

  return (
    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'minmax(0, 1fr)' }} data-candidate-compare="1">
      <div style={styles.card} className="ui-card">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {GROUPS.filter((g) => g.id !== 'mine' || mine.length).map((g) => (
            <button key={g.id} type="button" onClick={() => toggleGroup(g.id)} data-cand-group={g.id}
              style={{ padding: '5px 10px', borderRadius: 999, fontSize: 12, cursor: 'pointer', border: `1px solid ${groups.has(g.id) ? PALETTE.accent : PALETTE.border}`, background: groups.has(g.id) ? PALETTE.accentSoft : PALETTE.panel, color: groups.has(g.id) ? PALETTE.accentDark : PALETTE.textSecondary, fontWeight: groups.has(g.id) ? 700 : 500 }}>
              {g.label}
            </button>
          ))}
          <button type="button" onClick={() => setFreeOnly((v) => !v)} data-cand-free="1"
            style={{ padding: '5px 10px', borderRadius: 999, fontSize: 12, cursor: 'pointer', border: `1px solid ${freeOnly ? '#0F766E' : PALETTE.border}`, background: freeOnly ? '#E6F6F3' : PALETTE.panel, color: freeOnly ? '#0F766E' : PALETTE.textSecondary, fontWeight: freeOnly ? 700 : 500 }}>
            조정대상지역 아닌 곳만
          </button>
          <select value={sortId} onChange={(e) => setSortId(e.target.value)} data-cand-sort="1" style={{ ...styles.select, fontSize: 12, marginLeft: 'auto', width: 'auto', minWidth: 140 }}>
            {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          </select>
        </div>
        <div style={{ marginTop: 10 }}><RegionSearch onPick={addMine} filter={canAdd} placeholder="비교할 지역 추가 (예: 해운대, 대구 수성)" styles={styles} /></div>
        <div style={{ fontSize: 11, color: PALETTE.textSecondary, marginTop: 8 }}>
          {done < list.length ? `불러오는 중… ${done}/${list.length}곳` : `${list.length}곳 모두 불러옴`}
          {weekDesc ? ` · 부동산원 주간 ${weekDesc} 기준` : ''}
          {completeYm ? ` · 실거래는 신고 끝난 ${String(completeYm).slice(0, 4)}.${String(completeYm).slice(4)}까지 최근 3개월 vs 직전 3개월` : ''}
        </div>
      </div>

      <div style={{ ...styles.card, padding: 0, overflow: 'hidden' }} className="ui-card">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%', minWidth: 1060 }} data-cand-table="1">
            <thead>
              <tr>
                <th style={{ ...th, textAlign: 'left', position: 'sticky', left: 0, zIndex: 1 }}>지역</th>
                <th style={{ ...th, textAlign: 'left' }}>규제</th>
                <th style={th} title="한국부동산원 주간 아파트 매매가격지수 전주 대비">주간</th>
                <th style={th}>연속</th>
                <th style={th}>13주</th>
                <th style={th}>1년</th>
                <th style={th} title="한국부동산원 월간 아파트 평균매매가격">평균 매매가</th>
                <th style={th} title="국토부 실거래 최근 3개월(신고 끝난 달까지) 건수와 직전 3개월 대비">거래 3개월</th>
                <th style={th} title="실거래 평당가(공급면적 기준) 중간값과 직전 3개월 대비">평당가</th>
                <th style={th} title="최근 3개월 거래 중 최근 1년 안 최고가를 넘은 거래 비율">신고가</th>
                <th style={th} title="전용 80~88㎡ 매매 중간값(최근 6개월)">84형 중간값</th>
                <th style={th} title="이 사이트에 정리된 재개발 구역 수(지금은 성남만)">재개발</th>
                <th style={{ ...th, textAlign: 'left' }} title="부동산원 주간 흐름 × 실거래 거래량 변화(단순 규칙)">흐름</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.code} data-cand-row={r.code}>
                  <td style={{ ...td, textAlign: 'left', position: 'sticky', left: 0, background: PALETTE.panel, zIndex: 1, maxWidth: 130, minWidth: 96, whiteSpace: 'normal' }}>
                    <button type="button" onClick={() => openBrief(r.code)} title={r.reason} data-cand-open={r.code}
                      style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer', color: PALETTE.accentDark, fontWeight: 700, fontSize: 12, textAlign: 'left' }}>
                      {(r.label || r.code).replace(/^(경기|서울|부산) /, '')}
                    </button>
                    <div style={{ fontSize: 10, color: PALETTE.textSecondary, marginTop: 2 }}>{groupLabel[r.group]}{r.group === 'mine' && <button type="button" data-cand-drop={r.code} aria-label={`${regionLabel(r.code)} 빼기`} onClick={() => saveMine(mine.filter((c) => c !== r.code))} style={{ border: 'none', background: 'none', color: PALETTE.textMuted, cursor: 'pointer', padding: '2px 6px' }}>✕</button>}</div>
                  </td>
                  <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', minWidth: 96, maxWidth: 120, fontSize: 11, color: r.regFree ? '#0F766E' : PALETTE.textPrimary, fontWeight: r.regFree ? 700 : 500 }}>{r.loaded ? r.reg : '…'}</td>
                  {!r.loaded ? <td style={{ ...td, textAlign: 'left', color: PALETTE.textSecondary }} colSpan={11}>불러오는 중…</td>
                    : r.failed ? <td style={{ ...td, textAlign: 'left', color: PALETTE.textSecondary }} colSpan={11}>자료를 불러오지 못했어요</td>
                      : (
                        <>
                          {cell('wow', r.wow, pctTxt(r.wow))}
                          <td style={{ ...td, color: upDown(r.streak) }}>{streakTxt(r) || '-'}</td>
                          {cell('chg13', r.chg13, pctTxt(r.chg13))}
                          {cell('chg52', r.chg52, pctTxt(r.chg52, 1))}
                          <td style={td}>{r.avgPrice ? fmtEok(r.avgPrice) : '-'}<span style={{ color: upDown(r.mom), fontSize: 10, marginLeft: 4 }}>{r.mom != null ? pctTxt(r.mom, 1) : ''}</span></td>
                          <td style={td}>{r.nRecent != null ? `${r.nRecent.toLocaleString('ko-KR')}건` : '-'}<span style={{ color: upDown(r.countChg), fontSize: 10, marginLeft: 4, fontWeight: best.countChg != null && r.countChg === best.countChg ? 800 : 500 }}>{r.countChg != null ? pctTxt(r.countChg, 0) : ''}</span></td>
                          <td style={td}>{r.pp != null ? fmtMan(r.pp) : '-'}<span style={{ color: upDown(r.ppChg), fontSize: 10, marginLeft: 4 }}>{r.ppChg != null ? pctTxt(r.ppChg, 1) : ''}</span></td>
                          <td style={{ ...td, fontWeight: best.highRate != null && r.highRate === best.highRate ? 800 : 500 }} title={r.highs != null ? `${r.highs}건 / ${r.nRecent}건` : ''}>{r.highRate != null ? `${r.highRate.toFixed(0)}%` : '-'}</td>
                          <td style={td} title={r.p84n ? `${r.p84n}건` : ''}>{r.p84 != null && r.p84n >= 3 ? fmtEok(r.p84) : '-'}</td>
                          <td style={td}>{r.zones ? `${r.zones}곳` : '-'}</td>
                          <td style={{ ...td, textAlign: 'left', color: MOOD_COLOR[r.mood] || PALETTE.textSecondary, fontWeight: 700 }}>{r.mood}</td>
                        </>
                      )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ ...styles.card, fontSize: 11.5, color: PALETTE.textSecondary, lineHeight: 1.7 }} className="ui-card" data-cand-notes="1">
        <div style={{ fontWeight: 700, color: PALETTE.textPrimary, marginBottom: 4 }}>읽는 법 · 한계</div>
        <div>· 기본 후보는 수도권·부산에서 비교용으로 고른 지역이고 추천이 아니에요. 다른 지역은 위에서 찾아 10곳까지 더할 수 있어요. 지역 이름에 마우스를 올리면 고른 이유, 누르면 그 지역 리포트가 열려요.</div>
        <div>· 주간·연속·13주·1년 = 한국부동산원 주간 매매가격지수(표본 시세). 평균 매매가 = 부동산원 월간. 거래·평당가·신고가·84형 = 국토부 실거래(직거래·해제 제외).</div>
        <div>· 신고가는 최근 1년 안 최고가를 넘은 거래예요(역대 최고 아님). 오르는 동네일수록 높게 나와요. 84형은 6개월 거래 3건 미만이면 비워요.</div>
        <div>· 규제는 손으로 정리한 자료({REG_AS_OF} 기준, 언론 보도로 확인)예요. 서울·경기 12곳 토지거래허가는 2027.6.30까지 연장됐고, 동탄·기흥·구리는 2026.7.1부터 규제지역이에요. "조정대상지역 아닌 곳"은 비거주 1주택 비과세의 첫 조건일 뿐, 다른 요건은 세무사 확인이 필요해요.</div>
        <div>· 흐름 = 주간 상승/하락 × 거래량 ±10% 기준 단순 규칙(예: 오르는데 거래가 줄면 "상승 둔화"). 재개발 칸은 이 사이트에 정리된 구역 수라 지금은 성남만 채워져 있어요.</div>
        <div>· 굵은 밑줄 = 지금 보이는 줄 중 가장 높은 값.</div>
      </div>
    </div>
  );
}
