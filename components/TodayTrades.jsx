'use client';

import { withNewName } from '../lib/region-rename';
import { useEffect, useMemo, useState } from 'react';
import { BLUE, PALETTE } from '../lib/ui-helpers';
import { supplyPyeong } from '../lib/pyeong';

// v357: 「오늘 공개된 실거래」 — /today?city=성남&date=YYYYMMDD. 자료는 /api/today-trades(매일 아침 일일 신고 리포트).

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
const POPULAR = ['성남', '화성', '서울', '용인', '수원', '광명', '과천', '하남', '안양'];

function fmtPrice(manwon) {
  if (!Number.isFinite(manwon)) return '-';
  const eok = Math.floor(manwon / 10000);
  const man = Math.round(manwon % 10000);
  if (eok <= 0) return `${man.toLocaleString()}만`;
  return man ? `${eok}억 ${man.toLocaleString()}만` : `${eok}억`;
}
function fmtDiff(manwon) {
  const a = Math.abs(manwon);
  return a >= 10000 ? fmtPrice(a) : `${Math.round(a).toLocaleString()}만`;
}
const ymdDot = (n) => { const s = String(n || ''); return s.length >= 8 ? `${s.slice(2, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}` : ''; };
function dateLabel(d) {
  if (!/^\d{8}$/.test(d || '')) return '';
  const dt = new Date(Number(d.slice(0, 4)), Number(d.slice(4, 6)) - 1, Number(d.slice(6, 8)));
  return `${d.slice(4, 6)}.${d.slice(6, 8)} (${WEEK[dt.getDay()]})`;
}

function readQuery() {
  if (typeof window === 'undefined') return { city: '성남', date: '' };
  const q = new URLSearchParams(window.location.search);
  return { city: q.get('city') || '성남', date: q.get('date') || '' };
}

const chip = (on) => ({
  padding: '6px 12px', borderRadius: 999, border: `1px solid ${on ? BLUE.primary : BLUE.line}`, background: on ? BLUE.primary : '#fff',
  color: on ? '#fff' : BLUE.ink, fontSize: 13, fontWeight: on ? 700 : 500, cursor: 'pointer', whiteSpace: 'nowrap',
});

const ymText = (ym) => (/^\d{6}$/.test(ym || '') ? `${ym.slice(0, 4)}.${ym.slice(4, 6)}` : null);

function Card({ c, thisYear, fromText }) {
  const age = c.by ? thisYear - Number(c.by) + 1 : null;
  const mapHref = `/?c=${encodeURIComponent(c.c)}&d=${encodeURIComponent(c.g)}&a=${encodeURIComponent(c.a)}`;
  const up = c.diff > 0;
  const badge = c.kind === 'high' ? { t: '↗ 최고가 경신', bg: '#FDECEC', fg: PALETTE.up }
    : c.kind === 'drop10' ? { t: '↘ 최고가 대비 10% 이상 낮음', bg: BLUE.soft, fg: BLUE.dark } : null;
  return (
    <div data-today-card={c.kind} style={{ background: '#fff', border: `1px solid ${BLUE.line}`, borderRadius: 14, padding: '14px 16px', minWidth: 0 }}>
      {badge && <div style={{ display: 'inline-block', fontSize: 12, fontWeight: 700, color: badge.fg, background: badge.bg, borderRadius: 6, padding: '2px 8px', marginBottom: 6 }}>{badge.t}</div>}
      <div style={{ fontSize: 16, fontWeight: 800, color: BLUE.ink, overflowWrap: 'anywhere' }}>{c.a}</div>
      <div style={{ fontSize: 12.5, color: BLUE.sub, marginTop: 3 }}>
        {c.by ? `${c.by}년(${age}년차) · ` : ''}{c.gu !== c.g ? `${c.gu} ` : ''}{c.g}
        {' '}<a href={mapHref} style={{ color: BLUE.primary, fontWeight: 700, textDecoration: 'none' }}>지도 ›</a>
      </div>
      <div style={{ fontSize: 12.5, color: BLUE.sub, marginTop: 2 }}>
        {Number(c.ar).toFixed(2)}㎡({supplyPyeong(c.ar)}평형) · {c.f}층 · {String(c.m).padStart(2, '0')}.{String(c.d).padStart(2, '0')} 계약
      </div>
      <div style={{ fontSize: 22, fontWeight: 800, color: BLUE.ink, marginTop: 8 }}>{fmtPrice(c.p)}</div>
      {c.ref ? (
        <div style={{ fontSize: 13, marginTop: 2 }}>
          <span style={{ color: up ? PALETTE.up : PALETTE.down, fontWeight: 700 }}>{up ? '▲' : '▼'} {fmtDiff(c.diff)} ({up ? '+' : ''}{c.pct}%)</span>
          <span style={{ color: BLUE.muted }}> · {c.kind === 'high' ? '이전 최고' : '최고가'} {fmtPrice(c.ref)}{c.refDate ? ` (${ymdDot(c.refDate)})` : ''}</span>
        </div>
      ) : (
        <div style={{ fontSize: 12.5, color: BLUE.muted, marginTop: 2 }}>{c.kind === 'peak' ? `${fromText ? `${fromText} 이후 ` : ''}기록 중 최고가와 같아요` : '같은 단지·면적의 비교 기록이 없어요'}</div>
      )}
    </div>
  );
}

export default function TodayTrades() {
  const [q, setQ] = useState({ city: '성남', date: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gu, setGu] = useState('all');
  const [sort, setSort] = useState('price');
  const [cityInput, setCityInput] = useState('');

  useEffect(() => { setQ(readQuery()); }, []);
  useEffect(() => {
    let dead = false;
    setLoading(true);
    const p = new URLSearchParams({ city: q.city });
    if (q.date) p.set('date', q.date);
    fetch(`/api/today-trades?${p}`).then((r) => r.json()).then((d) => { if (!dead) { setData(d); setLoading(false); } })
      .catch(() => { if (!dead) { setData({ error: '자료를 불러오지 못했어요.' }); setLoading(false); } });
    return () => { dead = true; };
  }, [q.city, q.date]);

  const go = (next) => {
    const nq = { ...q, ...next };
    setQ(nq); setGu('all');
    const p = new URLSearchParams({ city: nq.city });
    if (nq.date) p.set('date', nq.date);
    window.history.replaceState(null, '', `/today?${p}`);
  };

  const thisYear = data?.date ? Number(String(data.date).slice(0, 4)) : new Date().getFullYear();
  const shown = useMemo(() => {
    let cs = (data?.cards || []).filter((c) => gu === 'all' || c.c === gu);
    if (sort === 'high') cs = cs.filter((c) => c.kind === 'high');
    if (sort === 'date') cs = [...cs].sort((a, b) => (b.y * 10000 + b.m * 100 + b.d) - (a.y * 10000 + a.m * 100 + a.d) || b.p - a.p);
    return cs;
  }, [data, gu, sort]);

  const idx = data?.index || [];
  const pos = idx.indexOf(data?.date);
  const older = pos >= 0 && pos < idx.length - 1 ? idx[pos + 1] : null;
  const newer = pos > 0 ? idx[pos - 1] : null;
  const chips = [...new Set([...POPULAR, ...(data?.cityCounts || []).slice(0, 6).map((c) => c.city)])];
  const countOf = new Map((data?.cityCounts || []).map((c) => [c.city, c]));
  const submitCity = (e) => { e.preventDefault(); if (cityInput.trim()) { go({ city: cityInput.trim() }); setCityInput(''); } };

  return (
    <div style={{ minHeight: '100vh', background: PALETTE.bg, fontFamily: '"Pretendard Variable", Pretendard, -apple-system, sans-serif' }}>
      <div style={{ background: '#0F1E3D', color: '#fff', padding: '12px 16px' }}>
        <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', alignItems: 'center', gap: 10 }}>
          <a href="/" style={{ color: '#60A5FA', fontWeight: 800, textDecoration: 'none' }}>도갱노노</a>
          <span style={{ color: '#9FB3D9', fontSize: 13 }}>오늘 공개된 실거래</span>
        </div>
      </div>
      <div style={{ maxWidth: 760, margin: '0 auto', padding: '14px 14px 40px' }}>
        <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 6 }}>
          {chips.map((c) => (
            <button key={c} type="button" data-today-city={c} style={chip(data?.city === c)} onClick={() => go({ city: c })}>
              {c}{countOf.get(c) ? ` ${countOf.get(c).n}` : ''}
            </button>
          ))}
        </div>
        <form onSubmit={submitCity} style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          <input value={cityInput} onChange={(e) => setCityInput(e.target.value)} placeholder="다른 시·군 (예: 구리, 의왕)" style={{ flex: 1, minWidth: 0, padding: '7px 10px', border: `1px solid ${BLUE.line}`, borderRadius: 8, fontSize: 13 }} />
          <button type="submit" style={chip(false)}>보기</button>
        </form>

        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: BLUE.ink }}>{data?.city || q.city} 아파트 실거래</div>
          {data && !data.error && (
            <div style={{ fontSize: 14, color: BLUE.sub, marginTop: 4 }}>
              새로 공개된 거래 <b style={{ color: BLUE.ink }}>{data.total || 0}건</b> · 신고가 <b style={{ color: PALETTE.up }}>{data.high || 0}건</b>
              {data.drop10 ? <> · 최고가 대비 10%↓ <b style={{ color: BLUE.dark }}>{data.drop10}건</b></> : null}
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, fontSize: 14 }}>
            <button type="button" disabled={!older} onClick={() => go({ date: older })} style={{ ...chip(false), opacity: older ? 1 : 0.4 }}>◀ {older ? dateLabel(older).slice(0, 5) : ''}</button>
            <b style={{ color: BLUE.ink }}>{dateLabel(data?.date)} 아침 업데이트</b>
            <button type="button" disabled={!newer} onClick={() => go({ date: newer })} style={{ ...chip(false), opacity: newer ? 1 : 0.4 }}>{newer ? dateLabel(newer).slice(0, 5) : ''} ▶</button>
          </div>
        </div>

        {loading && <div style={{ marginTop: 20, color: BLUE.sub }}>불러오는 중…</div>}
        {!loading && data?.error && <div style={{ marginTop: 20, color: '#B23A2E' }}>{data.error}</div>}
        {!loading && data && !data.error && (
          <>
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginTop: 12, paddingBottom: 4 }}>
              <button type="button" style={chip(gu === 'all')} onClick={() => setGu('all')}>전체 {data.total}</button>
              {(data.byGu || []).filter((g) => (data.byGu.length > 1 ? g.n > 0 : true)).map((g) => (
                <button key={g.code} type="button" data-today-gu={g.code} style={chip(gu === g.code)} onClick={() => setGu(g.code)}>{withNewName(g.code, g.name)} {g.n}{g.high ? ` · 🔺${g.high}` : ''}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              {[['price', '금액 높은 순'], ['date', '계약일 순'], ['high', '신고가만']].map(([k, t]) => (
                <button key={k} type="button" style={{ ...chip(sort === k), padding: '4px 10px', fontSize: 12 }} onClick={() => setSort(k)}>{t}</button>
              ))}
            </div>
            {data.since && data.date && Number(data.date) - Number(data.since) > 1 && (
              <div style={{ marginTop: 10, fontSize: 12.5, color: '#92400E', background: '#FEF3C7', borderRadius: 8, padding: '6px 10px' }}>
                전날 저장본이 {ymdDot(data.since)}라 그 뒤 며칠치가 한꺼번에 잡혔을 수 있어요.
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', gap: 10, marginTop: 12 }}>
              {shown.map((c, i) => <Card key={`${c.c}|${c.a}|${c.ar}|${c.f}|${c.d}|${c.p}|${i}`} c={c} thisYear={thisYear} fromText={ymText(data.maxFrom)} />)}
            </div>
            {!shown.length && <div style={{ marginTop: 16, color: BLUE.sub }}>이 날 새로 공개된 거래가 없어요.</div>}
            {data.capped && <div style={{ marginTop: 10, fontSize: 12, color: BLUE.muted }}>이 날은 수도권 거래가 많아 비싼 순 1,500건까지만 저장돼 있어요. 싼 거래 일부가 빠졌을 수 있어요.</div>}
          </>
        )}
        <div style={{ marginTop: 22, fontSize: 12, color: BLUE.muted, lineHeight: 1.6 }}>
          국토교통부 아파트 매매 실거래 공개 자료를 매일 아침 8시쯤 전날 저장본과 비교해 새로 잡힌 거래만 모았어요(직거래·해제 거래 제외, 계약일은 대부분 최근 1~2개월).
          최고가는 같은 단지·같은 전용면적(㎡ 반올림)의 <b>{ymText(data?.maxFrom) ? `${ymText(data.maxFrom)} 이후` : '최근 약 3년'}</b> 기록 기준이에요{data?.maxFrom && data.maxFrom > '200601' ? ' (2006년까지 매일 새벽 채우는 중이라, 그보다 오래된 최고가와는 다를 수 있어요)' : ''}. 수도권(서울·인천·경기)만 있어요.
        </div>
      </div>
    </div>
  );
}
