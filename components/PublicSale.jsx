'use client';

import React, { useEffect, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { REGION_GROUPS, ALL_REGIONS } from '../lib/regions';
import { OPEN_KEY } from '../lib/onbid';
import { STAR_KEY, cleanStars } from '../lib/onbid-stars';
import { AUCTION_KEY, SALE_TAB_KEY, cleanAuctions } from '../lib/auction';
import { SALE_LINK, packSale, unpackSale, mergeSale } from '../lib/sale-move';
import { shareOrCopy } from '../lib/copy-text';
import Onbid from './Onbid';
import Auction from './Auction';

// v382: 경·공매 — 공매(온비드, 자동 목록)와 법원 경매(직접 담기)를 한 메뉴에서 나눠 본다. v383: 담은 물건을 링크로 다른 기기에 옮기기.
const TABS = [['onbid', '🔨 공매 (온비드)'], ['court', '⚖️ 법원 경매']];
const SIDOS = REGION_GROUPS.map((g) => g.sido);
const CODES = new Set(ALL_REGIONS.map((r) => r.code));
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
const saved = () => ({ stars: cleanStars(read(STAR_KEY), SIDOS), auctions: cleanAuctions(read(AUCTION_KEY), CODES) });
const names = ({ stars, auctions }) => [stars.length && `공매 ${stars.length}개`, auctions.length && `경매 ${auctions.length}개`].filter(Boolean).join(', ');

export default function PublicSale({ styles }) {
  const [tab, setTab] = useState('');
  const [inc, setInc] = useState(null); // 링크로 들어온 물건
  const [msg, setMsg] = useState('');
  const [round, setRound] = useState(0); // 가져온 뒤 아래 화면이 저장본을 다시 읽게
  useEffect(() => {
    let v = 'onbid';
    try { if (!sessionStorage.getItem(OPEN_KEY) && localStorage.getItem(SALE_TAB_KEY) === 'court') v = 'court'; } catch { /* 저장 막힘 */ } // 매수 추천에서 오면 공매
    setTab(v);
    const look = () => {
      if (!window.location.hash.startsWith(SALE_LINK)) return;
      const got = unpackSale(window.location.hash, SIDOS, CODES);
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search); // 새로고침해도 또 묻지 않게
      setInc(got); setMsg(got ? '' : '링크를 읽지 못했어요. 보낸 기기에서 링크를 다시 만들어 주세요.');
    };
    look();
    window.addEventListener('hashchange', look);
    return () => window.removeEventListener('hashchange', look);
  }, []);
  const pick = (k) => { setTab(k); try { localStorage.setItem(SALE_TAB_KEY, k); } catch { /* 저장 막힘 */ } };
  const send = async () => {
    const now = saved();
    if (!names(now)) { setMsg('아직 담은 물건이 없어요. 공매는 ☆를 누르고, 경매는 「물건 담기」로 먼저 담아 주세요.'); return; }
    const r = await shareOrCopy('경·공매 관심 물건', `${window.location.origin}/${packSale(now)}`);
    if (r === 'ok') setMsg(`${names(now)}가 든 링크를 복사했어요. 다른 기기에서 열면 가져올 수 있어요. 메모도 들어 있으니 나에게만 보내세요.`);
    else if (r === 'fail') setMsg('링크를 복사하지 못했어요.');
  };
  const take = () => {
    const m = mergeSale(saved(), inc);
    try { localStorage.setItem(STAR_KEY, JSON.stringify(m.stars)); localStorage.setItem(AUCTION_KEY, JSON.stringify(m.auctions)); } catch { setMsg('이 브라우저가 저장을 막고 있어서 가져오지 못했어요.'); return; }
    setMsg(`${names(inc)}를 가져왔어요.${m.left ? ` 자리가 모자라 ${m.left}개는 담지 못했어요.` : ''}`);
    setInc(null); setRound(round + 1); pick(inc.auctions.length && !inc.stars.length ? 'court' : 'onbid');
  };
  const btn = (on) => ({ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accentSoft : PALETTE.panel, color: on ? PALETTE.accentDark : PALETTE.textPrimary, borderRadius: 999, padding: '7px 13px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' });
  return (
    <>
      {inc && (
        <div data-sale-incoming={inc.stars.length + inc.auctions.length} style={{ border: `1px solid ${PALETTE.accent}`, background: PALETTE.accentSoft, borderRadius: 10, padding: 12, marginBottom: 12, fontSize: 13, lineHeight: 1.6 }}>
          <b>링크에 {names(inc)}가 들어 있어요.</b>
          <div style={{ fontSize: 12, color: PALETTE.textSecondary }}>지금 담아 둔 물건에 더해요. 이미 담은 경매 물건은 링크에 든 내용으로 바뀌어요.</div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <button type="button" data-sale-take="1" onClick={take} style={btn(true)}>가져오기</button>
            <button type="button" data-sale-take="0" onClick={() => setInc(null)} style={btn(false)}>안 가져오기</button>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }} className="no-print">
        {TABS.map(([k, l]) => <button key={k} type="button" data-sale-tab={k} aria-pressed={tab === k} onClick={() => pick(k)} style={{ flex: '1 1 0', maxWidth: 220, border: `1px solid ${tab === k ? PALETTE.accent : PALETTE.border}`, background: tab === k ? PALETTE.accent : PALETTE.panel, color: tab === k ? '#fff' : PALETTE.textPrimary, borderRadius: 10, padding: '10px 8px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}>{l}</button>)}
      </div>
      <div style={{ marginBottom: 12 }} className="no-print">
        <button type="button" data-sale-send="1" onClick={send} style={btn(false)}>🔗 담은 물건 다른 기기로 보내기</button>
        {msg && <p data-sale-msg="1" role="status" style={{ fontSize: 12, lineHeight: 1.6, color: PALETTE.textPrimary, margin: '6px 0 0' }}>{msg}</p>}
      </div>
      {tab === 'onbid' && <Onbid key={round} styles={styles} />}
      {tab === 'court' && <Auction key={round} styles={styles} />}
    </>
  );
}
