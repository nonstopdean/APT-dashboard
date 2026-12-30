'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { REDEV_KNOWN, REDEV_PINS, REDEV_STAGES, REDEV_UPDATED } from '../lib/redev-zones';
import { MAX_TILES, buildZones, nameZones, noticesOf, tileCount, tileRange, waitingPins } from '../lib/redev-map';

// v356: 지도 위 재개발 구역. 기본 꺼짐(지도 속도), 켤 때만 지금 화면의 칸을 /api/redev-map에서 받는다.
const KEY = 'apt-dashboard-redev-layer';
const RED = '#7C3AED'; const OTHER = '#C2570C';
const ymd = (s) => (s ? `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}` : '');

export function useRedevMap(bounds) {
  const [on, setOn] = useState(false);
  const [sel, setSel] = useState(null);
  const [data, setData] = useState({ tiles: {}, n: 0 });
  const [state, setState] = useState({ s: 'idle' }); // idle | load | wide | far | pause | err | ok
  const [items, setItems] = useState(null);
  const cache = useRef({});
  useEffect(() => { try { if (localStorage.getItem(KEY) === '1') setOn(true); } catch (e) { /* 저장 못 읽으면 끔 */ } }, []);
  const toggle = useCallback(() => setOn((v) => { try { localStorage.setItem(KEY, v ? '0' : '1'); } catch (e) { /* 이번만 */ } return !v; }), []);

  const r = bounds ? tileRange(bounds) : null;
  const rk = r ? [r.y0, r.x0, r.y1, r.x1].join() : '';
  useEffect(() => {
    if (!on || !rk) return undefined;
    const [y0, x0, y1, x1] = rk.split(',').map(Number);
    if (tileCount({ y0, x0, y1, x1 }) > MAX_TILES) { setState({ s: 'far' }); return undefined; }
    let stop = false;
    const timer = setTimeout(async () => {
      setState({ s: 'load' });
      for (let i = 0; i < 14 && !stop; i += 1) {
        let d = null;
        // eslint-disable-next-line no-await-in-loop
        try { d = await (await fetch(`/api/redev-map?b=${rk}`)).json(); } catch (e) { d = null; }
        if (stop) return;
        if (!d?.ok) { setState({ s: 'err' }); return; }
        Object.assign(cache.current, d.tiles);
        // 화면 둘레(8칸)까지의 받은 칸만 그린다
        const near = Object.fromEntries(Object.entries(cache.current).filter(([k]) => { const [y, x] = k.split('_').map(Number); return y >= y0 - 8 && y <= y1 + 8 && x >= x0 - 8 && x <= x1 + 8; }));
        setData({ tiles: near, n: Date.now() });
        if (!d.left) { setState({ s: 'ok' }); return; }
        if (d.wide || d.paused || !d.asked) { setState({ s: d.wide ? 'wide' : d.paused ? 'pause' : 'err' }); return; }
        setState({ s: 'load', left: d.left });
      }
    }, 500);
    return () => { stop = true; clearTimeout(timer); };
  }, [on, rk]);

  const zones = useMemo(() => (on ? nameZones(buildZones(data.tiles), REDEV_KNOWN).filter((z) => z.kind === 1 || z.area > 1500).map((z) => {
    const k = z.known[0];
    return { ...z, color: z.kind === 1 ? RED : OTHER, title: z.known.map((x) => x.name).join(' · ') || z.name, label: k ? `${z.known.map((x) => x.name).join('·')} · ${k.stageLabel}` : z.name };
  }) : []), [on, data]);
  const pins = useMemo(() => {
    if (!on || !rk) return [];
    const [y0, x0, y1, x1] = rk.split(',').map(Number);
    return waitingPins(zones, REDEV_PINS).filter((p) => p.at[0] >= y0 * 0.0025 && p.at[0] <= (y1 + 1) * 0.0025 && p.at[1] >= x0 * 0.003 && p.at[1] <= (x1 + 1) * 0.003)
      .map((p) => ({ ...p, id: `p:${p.nm}`, color: RED }));
  }, [on, zones, rk]);
  const layer = useMemo(() => (on ? { zones, pins, sel, onPick: setSel } : null), [on, zones, pins, sel]);
  const picked = sel ? zones.find((z) => z.id === sel) || pins.find((p) => p.id === sel) || null : null;

  // 성남(수정·중원·분당) 구역을 누르면 시청 고시를 한 번 받아 붙인다
  const seongnam = !!picked && (picked.nm || /^4113/.test(picked.sgg || ''));
  useEffect(() => {
    if (!seongnam || items) return;
    fetch('/api/policy-news?source=seongnam&days=365').then((x) => x.json()).then((d) => setItems(d.items || [])).catch(() => setItems([]));
  }, [seongnam, items]);
  return { on, toggle, state, layer, picked, clear: () => setSel(null), items: seongnam ? items : [], seongnam };
}

export function RedevStatus({ map }) {
  const { s, left } = map.state;
  const text = { load: left ? `구역 불러오는 중… ${left}칸 남음` : '구역 불러오는 중…', far: '더 확대하면 재개발 구역이 보여요', wide: '더 확대하면 빈 곳도 불러와요', pause: '정부 지도 서버가 쉬는 중이에요. 15분쯤 뒤 다시 돼요', err: '일부를 못 받았어요. 지도를 조금 움직여 보세요' }[s];
  return (
    <div data-redev-status={s} style={{ pointerEvents: 'none', background: 'rgba(255,255,255,0.96)', border: `1px solid ${PALETTE.border}`, borderRadius: 8, padding: '5px 8px', fontSize: 11, lineHeight: 1.6, color: PALETTE.textSecondary, maxWidth: 190 }}>
      <span style={{ color: RED }}>■</span> 재개발·재건축 <span style={{ color: OTHER }}>■</span> 소규모·공공
      {text && <div style={{ fontWeight: 700 }}>{text}</div>}
    </div>
  );
}

export function RedevCard({ map, right = 0 }) {
  const z = map.picked;
  if (!z) return null;
  const pin = !!z.addr; const known = z.known || [];
  const keys = pin ? z.keys : known.flatMap((k) => k.keys || []);
  const notes = map.items ? noticesOf(keys, z.dongs, map.items).slice(0, 4) : null;
  const small = { fontSize: 11, color: PALETTE.textMuted, lineHeight: 1.55 };
  const head = { fontSize: 12, fontWeight: 800, margin: '10px 0 3px', color: PALETTE.textPrimary };
  const type = pin ? '정비구역(새로 지정)' : z.kind === 2 ? z.type : z.expected && !known.some((k) => k.stage > 0) ? '정비예정구역으로 적힌 곳' : '정비구역';
  return (
    <div data-redev-card="1" className="redev-card" style={{ position: 'absolute', left: 14, bottom: 90, zIndex: 30, width: 'min(330px, calc(100% - 28px))', maxHeight: 'min(52%, 420px)', overflowY: 'auto', boxSizing: 'border-box', background: '#fff', border: `1px solid ${PALETTE.border}`, borderTop: `4px solid ${z.color}`, borderRadius: 12, padding: '10px 14px 12px', boxShadow: '0 8px 28px rgba(15,30,61,0.22)', marginRight: right, overflowWrap: 'anywhere' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ fontSize: 15 }}>{pin ? z.name : z.title || `${z.dongs[0] || ''} 이름이 안 적힌 구역`}</strong>
          <div style={{ fontSize: 12, color: z.color, fontWeight: 700 }}>{type}</div>
        </div>
        <button type="button" onClick={map.clear} aria-label="구역 정보 닫기" style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: 16, padding: 4 }}>✕</button>
      </div>
      <div style={{ fontSize: 12.5, marginTop: 4 }}>
        {pin ? `${z.addr} · ${z.size}(언론 보도)` : `${z.dongs.slice(0, 3).join('·')} · 지도에 그려진 넓이 약 ${(Math.round(z.area / 100) * 100).toLocaleString()}㎡${z.partial ? ' (화면 밖으로 더 이어져요)' : ''}`}
      </div>
      {pin && <div style={{ ...small, color: '#92400E', marginTop: 4 }}>2026.08.31 성남시 {z.no}로 지정됐지만, 정부 토지이용 지도에 경계가 아직 안 올라와 대표 지번에 표시했어요. 경계가 올라오면 자동으로 바뀌어요.</div>}
      {!pin && z.kind === 1 && z.expected && !known.length && <div style={{ ...small, color: '#92400E', marginTop: 4 }}>아직 지정 전이거나, 이미 다 지은 단지일 수 있어요. 진행 단계는 구청·시청에 확인하세요.</div>}
      {known.map((k) => (
        <div key={k.id} data-redev-known={k.id}>
          <div style={head}>{k.name} · 지금 {k.stageLabel} ({k.stage + 1}/{REDEV_STAGES.length}단계)</div>
          <div style={{ display: 'flex', gap: 2, marginBottom: 4 }}>{REDEV_STAGES.map((s, i) => <span key={s} title={s} style={{ flex: 1, height: 5, borderRadius: 3, background: i <= k.stage ? z.color : PALETTE.border }} />)}</div>
          {k.events.slice(-3).map(([d, t, g]) => <div key={d + t} style={{ fontSize: 12, lineHeight: 1.5 }}><b>{d}</b> {t} <span style={small}>({g})</span></div>)}
        </div>
      ))}
      {map.seongnam && (
        <div data-redev-notices="1">
          <div style={head}>📢 성남시청 최근 고시</div>
          {notes === null ? <div style={small}>불러오는 중…</div> : !notes.length ? <div style={small}>이 사이트가 모아 둔 고시(2026년 10월부터) 중에는 없어요.</div> : notes.map((x) => (
            <a key={x.id} href={x.url} target="_blank" rel="noreferrer" style={{ display: 'block', fontSize: 12, lineHeight: 1.5, color: PALETTE.accentDark, marginBottom: 3 }}>{x.date.replace(/-/g, '.')} {x.title}{!x.same && <span style={small}> (같은 동의 고시, 이 구역 것이 아닐 수 있어요)</span>}</a>
          ))}
        </div>
      )}
      <div style={{ ...small, marginTop: 8 }}>
        {!pin && `경계: 브이월드 토지이용계획 필지를 모아 그린 것(${ymd(z.reg)} 자료)이라 고시 도면과 조금 달라요. `}{known.length > 0 && `단계: ${REDEV_UPDATED}에 정리한 내용. `}계약 전에는 토지이음과 시청에서 꼭 확인하세요.
      </div>
    </div>
  );
}
