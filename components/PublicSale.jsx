'use client';

import React, { useEffect, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { OPEN_KEY } from '../lib/onbid';
import Onbid from './Onbid';
import Auction from './Auction';

// v382: 경·공매 — 공매(온비드, 자동 목록)와 법원 경매(직접 담기)를 한 메뉴에서 나눠 본다.
const LAST = 'apt-dashboard-sale-tab';
const TABS = [['onbid', '🔨 공매 (온비드)'], ['court', '⚖️ 법원 경매']];

export default function PublicSale({ styles }) {
  const [tab, setTab] = useState('');
  useEffect(() => {
    let v = 'onbid';
    try { if (!sessionStorage.getItem(OPEN_KEY) && localStorage.getItem(LAST) === 'court') v = 'court'; } catch { /* 저장 막힘 */ } // 매수 추천에서 오면 공매
    setTab(v);
  }, []);
  const pick = (k) => { setTab(k); try { localStorage.setItem(LAST, k); } catch { /* 저장 막힘 */ } };
  return (
    <>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }} className="no-print">
        {TABS.map(([k, l]) => <button key={k} type="button" data-sale-tab={k} aria-pressed={tab === k} onClick={() => pick(k)} style={{ flex: '1 1 0', maxWidth: 220, border: `1px solid ${tab === k ? PALETTE.accent : PALETTE.border}`, background: tab === k ? PALETTE.accent : PALETTE.panel, color: tab === k ? '#fff' : PALETTE.textPrimary, borderRadius: 10, padding: '10px 8px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>{l}</button>)}
      </div>
      {tab === 'onbid' && <Onbid styles={styles} />}
      {tab === 'court' && <Auction styles={styles} />}
    </>
  );
}
