'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { SOURCES, TAG_RULES } from '../lib/policy-news';
import BillsCard from './BillsCard';
import LawChanges from './LawChanges';
import NaverNews from './NaverNews';

// v325: 시장분석 → 🏛️ 정책·대출 소식. /api/policy-news(국토부·재정경제부·금융위 보도자료, 성남시 고시공고)를
// 날짜별로 보여 준다. 제목 낱말로 나눈 것이라 내용 판단은 원문 링크로.
const SRC_COLOR = { molit: '#1D4ED8', mofe: '#7C3AED', fsc: '#0F766E', seongnam: '#B45309' };
const TAGS = [...TAG_RULES.map(([t]) => t), '기타 주택'];
const DAY_OPTS = [7, 14, 30, 90];
const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const dayLabel = (d, today) => {
  const dt = new Date(`${d}T00:00:00Z`);
  const base = `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 (${WEEK[dt.getUTCDay()]})`;
  if (d === today) return `오늘 · ${base}`;
  const diff = Math.round((new Date(`${today}T00:00:00Z`) - dt) / 86400000);
  return diff === 1 ? `어제 · ${base}` : base;
};

function Chip({ on, onClick, children, data }) {
  return (
    <button type="button" onClick={onClick} data-policy-chip={data}
      style={{
        padding: '5px 11px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
        border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.textPrimary,
      }}>
      {children}
    </button>
  );
}

// v329: 금리·가계대출 숫자 카드(/api/rates, 한국은행 ECOS). 키가 없거나 실패하면 카드를 숨긴다.
const ymLabel = (t) => (t ? `${t.slice(2, 4)}.${t.slice(4, 6)}` : '');
const signed = (x, d = 2) => (x == null ? '-' : `${x > 0 ? '▲' : x < 0 ? '▼' : ''}${Math.abs(x).toFixed(d)}`);
const diffColor = (x) => (x > 0 ? PALETTE.up : x < 0 ? PALETTE.down : PALETTE.textSecondary);
function RatesCard({ styles }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/rates').then((r) => r.json()).then((j) => { if (alive) setD(j); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const list = (d?.series || []).filter((s) => s.ok);
  if (!list.length) return null;
  return (
    <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card" data-rates-card="1">
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>💰 금리·가계대출 <span style={{ fontSize: 11, fontWeight: 400, color: PALETTE.textSecondary }}>한국은행 ECOS · 월 자료</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
        {list.map((s) => {
          const rate = s.kind === 'rate';
          const main = rate ? `${s.v.toFixed(2)}%` : `${(s.v / 1000).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}조`;
          const mPrev = rate ? s.prev?.pp : (s.prev?.amt != null ? s.prev.amt / 1000 : null);
          const mYear = rate ? s.year?.pp : s.year?.pct;
          return (
            <div key={s.id} data-rate={s.id} style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: '8px 10px', minWidth: 0 }}>
              <div style={{ fontSize: 11, color: PALETTE.textSecondary }}>{s.name}</div>
              <div style={{ fontSize: 18, fontWeight: 800 }}>{main} <span style={{ fontSize: 11, fontWeight: 400, color: PALETTE.textSecondary }}>{ymLabel(s.t)}</span></div>
              <div style={{ fontSize: 11 }}>
                <span style={{ color: diffColor(mPrev) }}>전월 {signed(mPrev, rate ? 2 : 1)}{rate ? '%p' : '조'}</span>
                {' · '}
                <span style={{ color: diffColor(mYear) }}>1년 {signed(mYear, 2)}{rate ? '%p' : '%'}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function PolicyNews({ styles }) {
  const [days, setDays] = useState(14);
  const [tag, setTag] = useState(null);
  const [source, setSource] = useState(null);
  const [watchOnly, setWatchOnly] = useState(false);
  const [state, setState] = useState({ loading: true, d: null, error: null });

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fetch(`/api/policy-news?days=${days}`)
      .then((r) => r.json())
      .then((d) => { if (alive) setState({ loading: false, d, error: d.ok ? null : (d.error || '소식을 받지 못했어요.') }); })
      .catch(() => { if (alive) setState({ loading: false, d: null, error: '소식을 받지 못했어요.' }); });
    return () => { alive = false; };
  }, [days]);

  const d = state.d;
  const today = d?.today || new Date().toISOString().slice(0, 10);
  const items = useMemo(() => (d?.items || [])
    .filter((it) => !tag || it.tags.includes(tag))
    .filter((it) => !source || it.source === source)
    .filter((it) => !watchOnly || (it.watch && it.watch.length)), [d, tag, source, watchOnly]);
  const groups = useMemo(() => {
    const m = new Map();
    for (const it of items) { if (!m.has(it.date)) m.set(it.date, []); m.get(it.date).push(it); }
    return [...m.entries()];
  }, [items]);
  const counts = d?.counts || {};
  const watchN = (d?.items || []).filter((it) => it.watch && it.watch.length).length;
  const todayN = (d?.items || []).filter((it) => it.date === today).length;

  return (
    <div data-policy-news="1">
      <RatesCard styles={styles} />
      <LawChanges styles={styles} />
      <BillsCard styles={styles} />
      <NaverNews styles={styles} />
      <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, marginRight: 2 }}>기간</span>
          {DAY_OPTS.map((n) => <Chip key={n} on={days === n} onClick={() => setDays(n)} data={`days-${n}`}>{n}일</Chip>)}
          <span style={{ width: 8 }} />
          <Chip on={watchOnly} onClick={() => setWatchOnly((v) => !v)} data="watch">★ 관심 낱말만 {watchN ? watchN : ''}</Chip>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, marginRight: 2 }}>분류</span>
          <Chip on={!tag} onClick={() => setTag(null)} data="tag-all">전체</Chip>
          {TAGS.filter((t) => counts[t]).map((t) => (
            <Chip key={t} on={tag === t} onClick={() => setTag(tag === t ? null : t)} data={`tag-${t}`}>{t} {counts[t]}</Chip>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 700, marginRight: 2 }}>출처</span>
          <Chip on={!source} onClick={() => setSource(null)} data="src-all">전체</Chip>
          {Object.entries(SOURCES).map(([k, s]) => {
            const st = d?.sources?.find((x) => x.id === k);
            return (
              <Chip key={k} on={source === k} onClick={() => setSource(source === k ? null : k)} data={`src-${k}`}>
                {s.short}{st && !st.ok ? ' ⚠️' : ''}
              </Chip>
            );
          })}
        </div>
        <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: '10px 0 0', lineHeight: 1.6 }}>
          국토교통부·재정경제부·금융위원회 보도자료와 성남시 고시공고(정비·재개발·토지거래) 제목을 낱말로 나눴어요. 30분마다 새로 읽고, 지난 소식은 사이트에 쌓아 둬요.
          {' '}★는 제목에 성남 구역·동탄·규제·대출 같은 관심 낱말이 있는 것. 발표·고시 내용은 꼭 원문으로 확인하세요(투자 권유 아님).
          {d?.sources?.some((s) => !s.ok) && (
            <span style={{ color: '#B23A2E' }}> 지금 못 읽은 곳: {d.sources.filter((s) => !s.ok).map((s) => s.name).join(', ')}(쌓아 둔 소식만 보여요).</span>
          )}
        </p>
      </div>

      {state.loading && <p style={{ fontSize: 13, color: PALETTE.textMuted }}>정부 보도자료를 읽는 중… (처음엔 10초쯤 걸려요)</p>}
      {state.error && !state.loading && <p style={{ fontSize: 13, color: '#B23A2E' }}>{state.error}</p>}
      {!state.loading && d?.ok && (
        <div style={{ fontSize: 13, marginBottom: 10 }} data-policy-summary="1">
          최근 {days}일 부동산 관련 <b>{(d.items || []).length}건</b>
          {todayN ? <> · 오늘 <b style={{ color: PALETTE.accentDark }}>{todayN}건</b></> : ' · 오늘은 아직 없음'}
          {watchN ? <> · ★ 관심 {watchN}건</> : ''}
        </div>
      )}
      {!state.loading && d?.ok && !groups.length && (
        <p style={{ fontSize: 13, color: PALETTE.textMuted }}>조건에 맞는 소식이 없어요.</p>
      )}
      {groups.map(([date, list]) => (
        <div key={date} style={{ marginBottom: 14 }} data-policy-day={date}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: date === today ? PALETTE.accentDark : PALETTE.textSecondary, margin: '0 0 6px' }}>
            {dayLabel(date, today)} · {list.length}건
          </div>
          <div style={{ display: 'grid', gap: 8 }}>
            {list.map((it) => (
              <a key={it.id} href={it.url} target="_blank" rel="noopener noreferrer" data-policy-item={it.source}
                style={{
                  display: 'block', textDecoration: 'none', color: PALETTE.textPrimary, minWidth: 0,
                  border: `1px solid ${it.watch?.length ? PALETTE.accent : PALETTE.border}`, borderRadius: 12, padding: '10px 12px', background: PALETTE.panel,
                }}>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginBottom: 5 }}>
                  <span style={{ fontSize: 10.5, fontWeight: 800, color: '#fff', background: SRC_COLOR[it.source] || PALETTE.textMuted, borderRadius: 6, padding: '2px 6px' }}>
                    {SOURCES[it.source]?.short || it.source}
                  </span>
                  {it.tags.map((t) => (
                    <span key={t} style={{ fontSize: 10.5, fontWeight: 700, color: PALETTE.accentDark, background: PALETTE.accentSoft, borderRadius: 6, padding: '2px 6px' }}>{t}</span>
                  ))}
                  {it.watch?.length ? <span style={{ fontSize: 10.5, fontWeight: 800, color: '#B23A2E' }}>★ {it.watch.slice(0, 3).join('·')}</span> : null}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.5, overflowWrap: 'anywhere' }}>{it.title}</div>
                {(it.no || it.dept || it.field) && (
                  <div style={{ fontSize: 11, color: PALETTE.textMuted, marginTop: 3 }}>
                    {[it.no, it.dept, it.field].filter(Boolean).join(' · ')}
                  </div>
                )}
              </a>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
