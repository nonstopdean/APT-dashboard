'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fetchBuilding } from '../lib/building-fetch';
import LotTrades from './LotTrades';
import UnitList from './UnitList';
import { checkOf } from '../lib/my-homes';
import { lotOf, ageYears, isNotHome, hasShop } from '../lib/building';

// v337: 지번을 넣으면 건축물대장 표제부로 준공·나이·구조·용도를 보여 준다. pick = 아래 거래 표에서 누른 { dong, jibun, n }.
const ERR = {
  BAD_INPUT: '동과 지번을 확인해 주세요. 예: 태평동 3740-9',
  DONG_NOT_FOUND: '이 지역에서 그 동을 찾지 못했어요. 위에서 고른 시·군·구가 맞는지 봐 주세요.',
};
const ZERR = {
  PAUSED: '브이월드 연결이 끊겨 잠시 쉬고 있어요. 15분쯤 뒤에 다시 눌러 주세요.',
  EMPTY: '이 지번의 토지이용계획을 찾지 못했어요. 지번이 맞는지 봐 주세요.',
};

// v338: 이 지번이 정비구역 안인지 — /api/parcel-zone(토지이용계획)
function ZoneBox({ z, isNewDong }) {
  if (!z) return null;
  const p = (t, extra) => <p style={{ fontSize: 12.5, lineHeight: 1.6, margin: '4px 0 0', ...extra }}>{t}</p>;
  const wrap = (kids, on) => <div data-parcel-zone={z.state || (z.loading ? 'loading' : 'error')} style={{ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accentSoft : PALETTE.panel, borderRadius: 10, padding: '10px 12px', marginTop: 8 }}>{kids}</div>;
  if (z.loading) return wrap(p('정비구역 안인지 찾는 중…', { margin: 0, color: PALETTE.textMuted }));
  if (z.err) return wrap(p(`정비구역 확인: ${z.err}`, { margin: 0, color: '#B23A2E' }));
  const head = { in: '🏗️ 정비구역 안이에요', out: '정비구역 표시가 없어요', other: '재개발과 방식이 다른 정비 지역이에요' }[z.state];
  return wrap(
    <>
      <div style={{ fontSize: 16, fontWeight: 800 }}>{head}</div>
      {z.state === 'in' && p('구역 안이라고 모두 입주권이 나오는 건 아니에요. 권리산정기준일과 지위 양도 제한을 확인하세요.')}
      {z.state === 'out' && p(isNewDong ? '이 동에는 최근(2026.8.31) 새로 지정된 구역이 있어요. 아직 반영되지 않았을 수 있으니 구청에 꼭 확인하세요.' : '아직 지정 전 단계인 곳도 이렇게 나와요.')}
      {z.state === 'other' && p(`「${z.other.join(', ')}」 표시가 있어요. 새 집을 받는 조건이 재개발과 달라요.`)}
      {z.permit && p('📌 토지거래허가구역으로 나와요. 이 집이 허가 대상인지는 면적과 주택 종류에 따라 달라서 구청에 물어봐야 해요.')}
      {p(`${[...z.use, z.plan && '지구단위계획구역'].filter(Boolean).join(' · ') || '용도지역 기록 없음'} · ${new Date(z.at + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '.')} 확인`, { color: PALETTE.textMuted, fontSize: 11.5 })}
    </>, z.state === 'in');
}

const today = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
const day = (s) => `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}`;

export default function BuildingCheck({ code, label, dongs = [], newDongs = [], pick, onAdd, styles }) {
  const [dong, setDong] = useState('');
  const [jibun, setJibun] = useState('');
  const [st, setSt] = useState(null); // { loading } | { err } | { rows, total, at }
  const [z, setZ] = useState(null); // { loading } | { err } | parcel-zone 응답 + { dong }
  const seq = useRef(0);
  const box = useRef(null);

  const look = (dg, jb) => {
    const dn = dg.trim(); const j = jb.trim();
    seq.current += 1; const my = seq.current;
    if (!dn || !lotOf(j)) { setSt({ err: ERR.BAD_INPUT }); setZ(null); return; }
    setSt({ loading: true }); setZ({ loading: true });
    fetch(`/api/parcel-zone?code=${code}&dong=${encodeURIComponent(dn)}&jibun=${encodeURIComponent(j)}`).then((r) => r.json()).catch(() => null)
      .then((d) => { if (my === seq.current) setZ(d?.ok ? { ...d, dong: dn, jibun: j } : d?.code === 'DONG_NOT_FOUND' ? null : { err: ZERR[d?.code] || '지금은 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.' }); });
    fetchBuilding(`code=${code}&dong=${encodeURIComponent(dn)}&jibun=${encodeURIComponent(j)}`, { alive: () => my === seq.current, onRetry: () => setSt({ loading: true, again: true }) })
      .then((d) => {
        if (my !== seq.current) return;
        setSt(d?.ok ? { ok: true, rows: d.rows, total: d.total, at: `${dn} ${j}`, dong: dn, jibun: j } : { err: ERR[d?.code] || '건축물대장을 받지 못했어요. 잠시 뒤 다시 눌러 주세요.' });
      });
  };
  useEffect(() => { seq.current += 1; setSt(null); setZ(null); setDong(''); setJibun(''); }, [code]);
  useEffect(() => {
    if (!pick) return;
    setDong(pick.dong); setJibun(pick.jibun); look(pick.dong, pick.jibun);
    box.current?.scrollIntoView({ block: 'start' });
  }, [pick]);

  // 둘 다 끝나고 하나라도 확인됐으면 「내 매물 비교」에 담을 수 있다(방금 확인한 지번 기준, 입력칸을 고쳐도 안 섞이게).
  const seen = st?.loading || z?.loading ? null : st?.ok ? st : z?.ok ? z : null;
  const input = { width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '8px 10px', fontSize: 14, border: `1px solid ${PALETTE.border}`, borderRadius: 8, background: PALETTE.panel, color: PALETTE.textPrimary, marginTop: 3 };
  const lab = { fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 };
  const main = (st?.rows || []).filter((r) => r.main);
  const rows = main.length ? main : st?.rows || [];
  const line = (k, v) => (v ? <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, padding: '2px 0' }}><span style={{ color: PALETTE.textSecondary, flexShrink: 0 }}>{k}</span><strong style={{ textAlign: 'right', overflowWrap: 'anywhere' }}>{v}</strong></div> : null);
  const warn = (t) => <p style={{ fontSize: 12.5, color: '#B23A2E', fontWeight: 700, margin: '6px 0 0', lineHeight: 1.6 }} data-building-warn="1">⚠️ {t}</p>;

  return (
    <div ref={box} style={{ ...styles.card, scrollMarginTop: 70 }} className="ui-card" data-building-check="1">
      <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>🏠 이 빌라, 구역 안일까? 언제 지었을까?</h3>
      <p style={{ fontSize: 12, color: PALETTE.textSecondary, margin: '0 0 10px', lineHeight: 1.6 }}>{label} 안의 동과 지번을 넣으면 정비구역 안인지, 언제 지은 어떤 건물인지 찾아 드려요.</p>
      <form onSubmit={(e) => { e.preventDefault(); look(dong, jibun); }} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) auto', gap: 8, alignItems: 'end' }}>
        <label style={lab}>동
          <input value={dong} maxLength={20} onChange={(e) => setDong(e.target.value)} placeholder="예: 태평동" list="building-dongs" data-building-input="dong" style={input} />
          <datalist id="building-dongs">{dongs.map((d) => <option key={d} value={d} />)}</datalist>
        </label>
        <label style={lab}>지번
          <input value={jibun} maxLength={14} onChange={(e) => setJibun(e.target.value)} placeholder="예: 3740-9" data-building-input="jibun" style={input} />
        </label>
        <button type="submit" disabled={!!st?.loading && !st.again} data-building-go="1" style={{ border: 'none', background: PALETTE.accent, color: '#fff', borderRadius: 8, padding: '10px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', opacity: st?.loading && !st.again ? 0.5 : 1 }}>확인</button>
      </form>
      <ZoneBox z={z} isNewDong={newDongs.includes(z?.dong)} />
      {st?.loading && <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: '10px 0 0' }}>{st.again ? '정부 서버가 늦어서 건축물대장을 다시 묻고 있어요. 조금만 기다려 주세요…' : '건축물대장을 찾는 중…'}</p>}
      {st?.err && <p style={{ fontSize: 12.5, color: '#B23A2E', margin: '10px 0 0' }} data-building-error="1">{st.err}</p>}
      {st?.rows && (
        <div style={{ marginTop: 12 }} data-building-result="1">
          <strong style={{ fontSize: 13 }}>{label} {st.at}</strong>
          {rows.length === 0 && <p style={{ fontSize: 12.5, color: PALETTE.textSecondary, margin: '6px 0 0', lineHeight: 1.6 }}>이 지번으로 나온 건축물대장이 없어요. 지번이 다르거나, 대장이 없는 건물일 수 있어요.</p>}
          {rows.slice(0, 5).map((r, i) => {
            const age = ageYears(r.approved, today());
            const use = [r.purpose, r.purposeEtc].filter(Boolean).join(' · ');
            return (
              <div key={i} style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: '10px 12px', marginTop: 8 }}>
                <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }} data-building-age="1">{age == null ? '준공일 기록 없음' : `지은 지 ${age}년`}</div>
                {line('건물', [r.name, r.dongNm].filter(Boolean).join(' '))}
                {line('준공(사용승인)', r.approved && day(r.approved))}
                {line('구조', r.structure)}
                {line('층수', [r.floors && `지상 ${r.floors}층`, r.under && `지하 ${r.under}층`].filter(Boolean).join(' · '))}
                {line('세대', r.homes ? `${r.homes}세대` : r.families ? `${r.families}가구` : null)}
                {line('용도', use)}
                {isNotHome(r.purpose) === true
                  ? warn('건물의 주된 용도가 주택이 아니에요. 새 아파트를 받을 자격이 있는지 구청과 시행자에게 꼭 확인하세요.')
                  : hasShop(use) && warn('이 건물에는 근린생활시설(상가·사무소)로 허가받은 부분이 있어요. 사려는 호수가 주택인지 아래 「호수별 용도 보기」로 확인하세요.')}
              </div>
            );
          })}
          {rows.length > 0 && <UnitList code={code} dong={st.dong} jibun={st.jibun} />}
          <LotTrades code={code} dong={st.dong} jibun={st.jibun} />
          {rows.length > 5 && <p style={{ fontSize: 12, color: PALETTE.textMuted, margin: '8px 0 0' }}>이 지번에 건물이 {rows.length}동 있어서 5동만 보여 줘요.</p>}
        </div>
      )}
      {seen && onAdd && (
        <button type="button" data-building-add="1" onClick={() => onAdd({ code, dong: seen.dong, jibun: seen.jibun, check: checkOf(z, st) })}
          style={{ marginTop: 10, width: '100%', border: `1px solid ${PALETTE.accent}`, background: PALETTE.panel, color: PALETTE.accentDark, borderRadius: 8, padding: '10px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>📝 이 집을 내 매물 비교에 담기</button>
      )}
      <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '10px 0 0', lineHeight: 1.6 }}>
        정비구역은 브이월드 토지이용계획에서 확인한 참고 자료예요. 경계만 닿은 땅은 구역 안으로 치지 않아요. 위반건축물 여부는 여기에 나오지 않아요. 계약 전에 정부24에서 그 호수의 건축물대장을 떼어 보세요. 오래됐다고 재개발이 되거나 입주권이 나오는 건 아니에요.
      </p>
    </div>
  );
}
