'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { cleanQuery, kstLabel } from '../lib/naver-news';

// v333: 뉴스 검색 카드(/api/naver-news). 약관에 따라 받은 순서 그대로, 목록 중간에 다른 내용을 끼우지 않고, 저장하지 않는다.
const WORDS = ['성남 재개발', '신흥1구역', '신흥3구역', '수진1구역', '태평3구역', '상대원2구역', '동탄 아파트', '토지거래허가구역', '주택담보대출 규제', '양도세 개정'];
const moreUrl = (q) => `https://search.naver.com/search.naver?where=news&sort=1&query=${encodeURIComponent(q)}`;
const WHY = { HTTP_401: '키가 맞지 않아요', HTTP_403: '키 권한이 없어요', HTTP_429: '쓸 수 있는 횟수를 넘었어요', NO_KEY: '서버에 키가 없어요', TIMEOUT: '응답이 늦어요' };

export default function NaverNews({ styles }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState(WORDS[0]);
  const [s, setS] = useState({ loading: true, items: [], code: null, total: 0 });
  const seq = useRef(0);

  const load = (word, start) => {
    seq.current += 1;
    const my = seq.current;
    setS((p) => ({ loading: true, items: start === 1 ? [] : p.items, code: null, total: start === 1 ? 0 : p.total }));
    fetch(`/api/naver-news?q=${encodeURIComponent(word)}&start=${start}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (my !== seq.current) return;
        setS((p) => (j.ok
          ? { loading: false, items: [...p.items, ...j.items], code: null, total: j.total }
          : { ...p, loading: false, code: j.code || 'FETCH' }));
      })
      .catch(() => { if (my === seq.current) setS((p) => ({ ...p, loading: false, code: 'FETCH' })); });
  };
  useEffect(() => { load(q, 1); return () => { seq.current += 1; }; }, [q]);

  const submit = (e) => {
    e.preventDefault();
    const w = cleanQuery(text);
    if (!w) return;
    if (w === q) load(w, 1); else setQ(w);
  };
  const n = s.items.length;
  const canMore = !s.loading && !s.code && n > 0 && n % 10 === 0 && n < Math.min(s.total, 100);
  return (
    <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card" data-naver-news="1">
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>
        🔎 뉴스 검색 <span style={{ fontSize: 11, fontWeight: 400, color: PALETTE.textSecondary }}>네이버 뉴스 검색 결과 · 최신순</span>
      </div>
      <form onSubmit={submit} style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={50} placeholder="예: 신흥3구역 이주" aria-label="뉴스 검색어"
          style={{ flex: 1, minWidth: 0, padding: '8px 10px', fontSize: 16, borderRadius: 8, border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, color: PALETTE.textPrimary }} />
        <button type="submit" style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: PALETTE.accent, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}>검색</button>
      </form>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {WORDS.map((w) => (
          <button key={w} type="button" onClick={() => { setText(''); setQ(w); }} data-naver-word={w}
            style={{
              padding: '5px 11px', borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
              border: `1px solid ${q === w ? PALETTE.accent : PALETTE.border}`, background: q === w ? PALETTE.accent : PALETTE.panel, color: q === w ? '#fff' : PALETTE.textPrimary,
            }}>
            {w}
          </button>
        ))}
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }} data-naver-query={q}>「{q}」 검색 결과</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>
        {s.items.map((x, i) => (
          <a key={`${i}-${x.url}`} href={x.url || undefined} target="_blank" rel="noopener noreferrer" data-naver-item={i}
            style={{ display: 'block', textDecoration: 'none', color: PALETTE.textPrimary, borderTop: `1px solid ${PALETTE.border}`, padding: '8px 2px', minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{x.title}</div>
            <div style={{ fontSize: 11.5, color: PALETTE.textSecondary, lineHeight: 1.5, marginTop: 2, overflowWrap: 'anywhere' }}>{x.desc}</div>
            <div style={{ fontSize: 11, color: PALETTE.textMuted, marginTop: 2 }}>{kstLabel(x.at)}</div>
          </a>
        ))}
      </div>
      {s.loading && <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: '6px 0' }}>뉴스를 찾는 중…</p>}
      {s.code && (
        <p style={{ fontSize: 12.5, color: '#B23A2E', margin: '6px 0' }} data-naver-error={s.code}>
          뉴스를 못 받았어요{WHY[s.code] ? ` (${WHY[s.code]})` : ''}. 아래에서 네이버로 바로 열어 보세요.
        </p>
      )}
      {!s.loading && !s.code && !n && <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: '6px 0' }}>검색 결과가 없어요.</p>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
        {canMore && (
          <button type="button" onClick={() => load(q, n + 1)} data-naver-more="1"
            style={{ padding: '6px 12px', borderRadius: 8, border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, color: PALETTE.accentDark, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
            10개 더 보기
          </button>
        )}
        <a href={moreUrl(q)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, fontWeight: 700, color: PALETTE.accentDark }}>네이버에서 열기</a>
      </div>
      <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '8px 0 0' }}>기사는 저장하지 않고 검색할 때마다 새로 받아요. 네이버™는 NAVER®의 등록상표입니다.</p>
    </div>
  );
}
