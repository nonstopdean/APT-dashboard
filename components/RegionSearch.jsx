'use client';

import React, { useMemo, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { REGION_GROUPS, SIDO_AGGREGATES } from '../lib/regions';
import { searchRegions } from '../lib/region-search';

// v377: 이름을 적어 지역 고르기(시장분석 여러 화면이 같이 쓴다). onPick({ code, label, kind })
export default function RegionSearch({ onPick, filter = null, placeholder = '지역 찾기 (예: 부산, 해운대, 대전 유성)', styles }) {
  const [q, setQ] = useState('');
  const hits = useMemo(() => searchRegions(REGION_GROUPS, SIDO_AGGREGATES, q, 40).filter((h) => !filter || filter(h)).slice(0, 10), [q, filter]);
  const pick = (h) => { setQ(''); onPick(h); };
  return (
    <div data-region-search="1" className="no-print">
      <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && hits[0]) pick(hits[0]); }} placeholder={placeholder} aria-label="지역 찾기"
        style={{ ...styles.select, width: '100%', maxWidth: 380, fontSize: 13, boxSizing: 'border-box' }} />
      {q.trim().length >= 2 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {hits.map((h) => <button key={h.code} type="button" data-region-hit={h.code} onClick={() => pick(h)} style={{ border: `1px solid ${PALETTE.accent}`, background: PALETTE.accentSoft, color: PALETTE.textPrimary, borderRadius: 999, padding: '6px 11px', fontSize: 12.5, cursor: 'pointer' }}>{h.label}</button>)}
          {!hits.length && <span style={{ fontSize: 12, color: PALETTE.textMuted }}>맞는 지역이 없어요. 구·시·군 이름으로 적어 보세요.</span>}
        </div>
      )}
    </div>
  );
}
