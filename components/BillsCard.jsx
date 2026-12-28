'use client';

import React, { useEffect, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { STAGES } from '../lib/bills';

// v332: 🏛️ 정책·대출 소식 위쪽 두 카드 — 법안 진행 단계(/api/bills)와 네이버 뉴스 바로 검색(링크만, API 없음).
const STAGE_COLOR = { received: '#64748B', committee: '#2563EB', law: '#7C3AED', floor: '#B45309', passed: '#0F766E' };
const VIEWS = [['near', '통과에 가까운 것'], ['passed', '최근 1년 통과'], ['fresh', '새로 발의']];

function Chip({ on, onClick, children, data }) {
  return (
    <button type="button" onClick={onClick} data-bill-chip={data}
      style={{
        padding: '5px 11px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
        border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.textPrimary,
      }}>
      {children}
    </button>
  );
}

const ROW = { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 };

export default function BillsCard({ styles }) {
  const [d, setD] = useState(null);
  const [view, setView] = useState(null);
  const [law, setLaw] = useState(null);
  const [limit, setLimit] = useState(5);
  useEffect(() => {
    let alive = true;
    fetch('/api/bills').then((r) => r.json()).then((j) => { if (alive) setD(j); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!d?.ok) return null;
  const cur = view || VIEWS.map(([k]) => k).find((k) => d[k]?.length) || 'fresh';
  const list = (d[cur] || []).filter((b) => !law || b.law === law);
  const lawOf = Object.fromEntries(d.laws.map((l) => [l.id, l]));
  const picked = law ? lawOf[law] : null;
  const failed = d.laws.filter((l) => !l.ok);
  return (
    <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card" data-bills-card="1">
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>
        📜 부동산·세금 법안 <span style={{ fontSize: 11, fontWeight: 400, color: PALETTE.textSecondary }}>열린국회정보 · 22대 국회</span>
      </div>
      <div style={ROW}>
        {VIEWS.map(([k, label]) => (
          <Chip key={k} on={cur === k} onClick={() => { setView(k); setLimit(5); }} data={k}>
            {label} {(d[k] || []).filter((b) => !law || b.law === law).length}
          </Chip>
        ))}
      </div>
      <div style={ROW}>
        <Chip on={!law} onClick={() => { setLaw(null); setLimit(5); }} data="law-all">모든 법</Chip>
        {d.laws.filter((l) => l.ok).map((l) => (
          <Chip key={l.id} on={law === l.id} onClick={() => { setLaw(law === l.id ? null : l.id); setLimit(5); }} data={`law-${l.id}`}>{l.short}</Chip>
        ))}
      </div>
      {picked && (
        <div style={{ fontSize: 12, color: PALETTE.textSecondary, marginBottom: 8 }} data-bill-counts="1">
          {picked.short} 전체 {picked.got}건 — {Object.entries(STAGES).filter(([k]) => picked.counts[k]).map(([k, t]) => `${t} ${picked.counts[k]}`).join(' · ')}
        </div>
      )}
      {!list.length && <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: '4px 0' }}>해당하는 법안이 없어요.</p>}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 6 }}>
        {list.slice(0, limit).map((b) => (
          <a key={b.no} href={b.url || undefined} target="_blank" rel="noopener noreferrer" data-bill={b.no}
            style={{ display: 'block', textDecoration: 'none', color: PALETTE.textPrimary, border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: '8px 10px', minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: 10.5, fontWeight: 800, color: '#fff', background: STAGE_COLOR[b.stage] || PALETTE.textMuted, borderRadius: 6, padding: '2px 6px' }}>{STAGES[b.stage]}</span>
              <span style={{ fontSize: 13, fontWeight: 700, overflowWrap: 'anywhere' }}>{b.name}</span>
            </div>
            <div style={{ fontSize: 11, color: PALETTE.textMuted, marginTop: 3 }}>
              {[b.by, b.committee, `발의 ${b.proposed || '-'}`, b.moved && b.moved !== b.proposed ? `최근 움직임 ${b.moved}` : null].filter(Boolean).join(' · ')}
            </div>
          </a>
        ))}
      </div>
      {list.length > limit && (
        <button type="button" onClick={() => setLimit((n) => n + 10)} data-bill-more="1"
          style={{ marginTop: 8, padding: '6px 12px', borderRadius: 8, border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, color: PALETTE.accentDark, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
          더 보기 ({list.length - limit}건)
        </button>
      )}
      <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 }}>
        법 이름으로 찾은 거예요. 소득세법·지방세법에는 부동산과 상관없는 법안도 섞여 있으니, 눌러서 제안 이유를 확인하세요. 본회의를 통과해도 공포·시행일은 따로예요.
        {failed.length > 0 && <span style={{ color: '#B23A2E' }}> 지금 못 읽은 법: {failed.map((l) => l.short).join(', ')}</span>}
      </p>
    </div>
  );
}

const NEWS_WORDS = ['성남 재개발', '신흥1구역', '신흥3구역', '수진1구역', '태평3구역', '상대원2구역', '동탄 아파트', '토지거래허가구역', '주택담보대출 규제', '양도세 개정'];
const newsUrl = (q) => `https://search.naver.com/search.naver?where=news&sort=1&query=${encodeURIComponent(q)}`;

export function NaverNewsSearch({ styles }) {
  const [q, setQ] = useState('');
  const submit = (e) => {
    e.preventDefault();
    const w = q.trim();
    if (w) window.open(newsUrl(w), '_blank', 'noopener,noreferrer');
  };
  return (
    <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card" data-naver-news="1">
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>
        🔎 네이버 뉴스 검색 <span style={{ fontSize: 11, fontWeight: 400, color: PALETTE.textSecondary }}>최신순 · 새 창으로 열려요</span>
      </div>
      <form onSubmit={submit} style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 신흥3구역 이주" aria-label="네이버 뉴스 검색어"
          style={{ flex: 1, minWidth: 0, padding: '8px 10px', fontSize: 16, borderRadius: 8, border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, color: PALETTE.textPrimary }} />
        <button type="submit" style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: PALETTE.accent, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>검색</button>
      </form>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {NEWS_WORDS.map((w) => (
          <a key={w} href={newsUrl(w)} target="_blank" rel="noopener noreferrer" data-naver-word={w}
            style={{ padding: '5px 11px', borderRadius: 999, fontSize: 12, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap', border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, color: PALETTE.textPrimary }}>
            {w}
          </a>
        ))}
      </div>
    </div>
  );
}
