'use client';

import React, { useEffect, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { daysUntil, groupByDay, markHome } from '../lib/law-history';

// v342: 🏛️ 정책·대출 소식 — 법·시행령이 언제부터 어떻게 바뀌는지(/api/law-changes). 줄을 누르면 법제처가 쓴 개정이유를 펼친다.
const GROUPS = ['정비', '거래', '세금'];
const VIEWS = [['upcoming', '곧 시행'], ['recent', '최근 1년 시행']];
const day = (s) => `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}`;
const ROW = { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 };

function Chip({ on, onClick, children, data }) {
  return (
    <button type="button" onClick={onClick} data-law-chip={data} aria-pressed={on}
      style={{
        padding: '5px 11px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer',
        border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.textPrimary,
      }}>
      {children}
    </button>
  );
}

function Why({ g }) {
  const [i, setI] = useState(0);
  const r = g.items[i];
  const [w, setW] = useState(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    let alive = true;
    setW(null);
    fetch(`/api/law-changes?why=${r.seq}`).then((x) => x.json()).catch(() => null).then((d) => { if (alive) setW(d?.ok ? d.lines : 'err'); });
    return () => { alive = false; };
  }, [r.seq, n]);
  const marked = Array.isArray(w) ? (g.group === '세금' ? markHome(w) : w.map((t) => ({ t, on: false }))) : [];
  const p = { fontSize: 12.5, lineHeight: 1.7, margin: '4px 0 0', overflowWrap: 'anywhere' };
  return (
    <div data-law-why={r.seq} style={{ borderTop: `1px solid ${PALETTE.border}`, marginTop: 8, paddingTop: 6 }}>
      {g.items.length > 1 && (
        <div style={{ ...ROW, margin: '2px 0 6px' }}>
          {g.items.map((x, k) => <Chip key={x.seq} on={k === i} onClick={() => setI(k)} data={`why-${x.seq}`}>{day(x.anc)} 공포</Chip>)}
        </div>
      )}
      {marked.some((x) => x.on) && <p style={{ ...p, color: PALETTE.accentDark, fontWeight: 700 }}>파란 줄이 있는 곳이 집·부동산 이야기예요.</p>}
      <p style={{ ...p, color: PALETTE.textMuted }}>법제처가 쓴 글이에요. 시행일이 다른 조항도 함께 적혀 있을 수 있어요.</p>
      {w === null && <p style={{ ...p, color: PALETTE.textMuted }}>개정이유를 불러오는 중…</p>}
      {w === 'err' && <p style={{ ...p, color: '#B23A2E' }}>개정이유를 받지 못했어요. <button type="button" onClick={() => setN((v) => v + 1)} style={{ border: 'none', background: 'none', color: PALETTE.accentDark, fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 12.5 }}>다시 받기</button></p>}
      {marked.map(({ t, on }, k) => <p key={k} data-law-home={on ? '1' : undefined} style={{ ...p, fontWeight: /^◇/.test(t) ? 800 : 400, ...(on ? { margin: 0, padding: '3px 0 3px 8px', borderLeft: `3px solid ${PALETTE.accent}`, background: PALETTE.accentSoft } : {}) }}>{t}</p>)}
      <a href={`https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=${r.seq}&efYd=${r.ef}`} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 8, fontSize: 12.5, fontWeight: 700, color: PALETTE.accentDark }}>국가법령정보센터에서 원문 보기</a>
    </div>
  );
}

export default function LawChanges({ styles }) {
  const [d, setD] = useState(null);
  const [view, setView] = useState('upcoming');
  const [group, setGroup] = useState(null);
  const [others, setOthers] = useState(false);
  const [limit, setLimit] = useState(5);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/law-changes').then((r) => r.json()).then((j) => { if (alive) setD(j); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!d?.ok) return null;
  const pass = (r) => (!group || r.group === group) && (others || !r.by);
  const list = groupByDay(d[view].filter(pass));
  const hidden = d[view].filter((r) => r.by && (!group || r.group === group)).length;
  const reset = (f) => () => { f(); setLimit(5); setOpen(null); };
  const missing = d.laws.filter((l) => !l.at);
  const checked = Math.min(...d.laws.filter((l) => l.at).map((l) => l.at));
  return (
    <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card" data-law-changes="1">
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>
        ⚖️ 법·시행령, 언제부터 바뀌나 <span style={{ fontSize: 11, fontWeight: 400, color: PALETTE.textSecondary }}>국가법령정보센터 · 법령 {d.laws.length}개</span>
      </div>
      <div style={ROW}>
        {VIEWS.map(([k, t]) => <Chip key={k} on={view === k} onClick={reset(() => setView(k))} data={k}>{t} {groupByDay(d[k].filter(pass)).length}</Chip>)}
      </div>
      <div style={ROW}>
        <Chip on={!group} onClick={reset(() => setGroup(null))} data="all">모두</Chip>
        {GROUPS.map((g) => <Chip key={g} on={group === g} onClick={reset(() => setGroup(group === g ? null : g))} data={g}>{g}</Chip>)}
        {hidden > 0 && <Chip on={others} onClick={reset(() => setOthers((v) => !v))} data="others">다른 법 때문에 바뀐 것도 {hidden}</Chip>}
      </div>
      {!list.length && <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: '4px 0' }}>{view === 'upcoming' ? '공포됐지만 아직 시행 전인 개정이 없어요.' : '최근 1년에 시행된 개정이 없어요.'}</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6 }}>
        {list.slice(0, limit).map((g) => {
          const r = g.items[0]; const k = g.key; const on = open === k; const left = daysUntil(g.ef, d.today);
          return (
            <div key={k} data-law-row={k} style={{ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, borderRadius: 10, padding: '8px 10px', minWidth: 0 }}>
              <button type="button" onClick={() => setOpen(on ? null : k)} aria-expanded={on} style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: 'none', padding: 0, cursor: 'pointer', color: PALETTE.textPrimary }}>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span style={{ fontSize: 10.5, fontWeight: 800, color: left > 0 ? '#fff' : PALETTE.accentDark, background: left > 0 ? PALETTE.accent : PALETTE.accentSoft, borderRadius: 6, padding: '2px 6px' }}>{left > 0 ? `D-${left}` : left === 0 ? '오늘 시행' : '시행 중'}</span>
                  <span style={{ fontSize: 13, fontWeight: 700, overflowWrap: 'anywhere' }}>{r.name}</span>
                </span>
                <span style={{ display: 'block', fontSize: 11.5, color: PALETTE.textSecondary, marginTop: 3 }}>
                  <strong>{day(r.ef)} 시행</strong> · {day(r.anc)} 공포 · {r.rev}{g.items.length > 1 ? ` 외 ${g.items.length - 1}건` : ''} · {on ? '접기 ▴' : '무엇이 바뀌나 ▾'}
                </span>
              </button>
              {on && <Why g={g} />}
            </div>
          );
        })}
      </div>
      {list.length > limit && (
        <button type="button" onClick={() => setLimit((v) => v + 10)} data-law-more="1"
          style={{ marginTop: 8, padding: '6px 12px', borderRadius: 8, border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, color: PALETTE.accentDark, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
          더 보기 ({list.length - limit}건)
        </button>
      )}
      <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 }}>
        이미 공포된 것만 나와요. 아직 발표만 됐거나 입법예고 중인 내용은 없어요. 한 번 바뀐 법도 조항마다 시행일이 다르면 따로 보여요. 내 거래에 언제부터 적용되는지는 원문의 부칙을 확인하세요.
        {' '}{new Date(checked + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '.')} 확인.
        {missing.length > 0 && <span style={{ color: '#B23A2E' }}> 아직 못 읽은 법령 {missing.length}개: {missing.slice(0, 3).map((l) => l.name).join(', ')}{missing.length > 3 ? ' 등' : ''}. 잠시 뒤 다시 열면 이어서 읽어요.</span>}
      </p>
    </div>
  );
}
