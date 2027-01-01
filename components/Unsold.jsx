'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { PALETTE, fmtYm } from '../lib/ui-helpers';
import { changeOf, nationOf } from '../lib/unsold';

// v369: 분양정보 → 미분양. 자료는 /api/unsold(국토교통부 통계, 월 1회).
const n0 = (v) => (v == null ? '-' : v.toLocaleString('ko-KR'));
function Diff({ v }) {
  if (v == null) return <span style={{ color: PALETTE.textMuted }}>-</span>;
  return <span style={{ color: v > 0 ? PALETTE.up : v < 0 ? PALETTE.down : PALETTE.textMuted }}>{v === 0 ? '그대로' : `${v > 0 ? '▲' : '▼'}${n0(Math.abs(v))}`}</span>;
}
const SORTS = [['all', '많은 순'], ['up', '1년 새 늘어난 순'], ['down', '1년 새 줄어든 순'], ['done', '준공 후 많은 순']];

export default function Unsold({ sido, styles }) {
  const [d, setD] = useState(null);
  const [nat, setNat] = useState(false);
  const [sort, setSort] = useState('all');
  const [pick, setPick] = useState(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let off = false;
    fetch('/api/unsold').then((r) => r.json()).then((j) => { if (!off) setD(j?.ok ? j : { error: true }); }).catch(() => { if (!off) setD({ error: true }); });
    return () => { off = true; };
  }, []);
  useEffect(() => { setPick(null); setMore(false); setNat(false); }, [sido]);
  const rows = useMemo(() => {
    const list = (d?.areas || []).filter((x) => x.name && (nat || x.sido === sido)).map((x) => ({ ...x, key: `${x.sido}|${x.name}`, y: changeOf(x.all, 12), q: changeOf(x.all, 3) }));
    const by = { all: (x) => x.all.at(-1), up: (x) => x.y ?? -1e9, down: (x) => (x.y == null ? -1e9 : -x.y), done: (x) => x.done.at(-1) ?? -1 }[sort];
    return list.sort((a, b) => by(b) - by(a) || b.all.at(-1) - a.all.at(-1));
  }, [d, nat, sido, sort]);
  if (!d) return <p style={{ fontSize: 12, color: PALETTE.textMuted }}>미분양 자료 불러오는 중…</p>;
  if (d.error) return <p style={{ fontSize: 12, color: '#B23A2E' }}>미분양 자료를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</p>;
  const whole = nat ? nationOf(d) : d.areas.find((x) => x.sido === sido && !x.name);
  const row = rows.find((x) => x.key === pick);
  const cur = row || whole;
  const title = row ? `${nat ? `${row.sido} ` : ''}${row.label}` : nat ? '전국' : `${sido} 전체`;
  const chart = cur ? d.months.map((m, i) => ({ m: `${m.slice(2, 4)}.${m.slice(4)}`, 미분양: cur.all[i], '준공 후 미분양': cur.done[i] })) : [];
  const shown = more ? rows : rows.slice(0, 20);
  const right = { textAlign: 'right' };
  return (
    <div data-unsold="1">
      <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '-6px 0 10px', lineHeight: 1.6 }}>
        {fmtYm(d.ym)} 말 기준, {d.source}이에요. 한 달에 한 번, 두 달쯤 늦게 나와요. 구가 여러 개인 시(성남·수원 등)는 시 전체 숫자만 있어요.
        「준공 후」는 다 지었는데도 안 팔린 집이라, 많으면 그 지역에 집이 남는다는 뜻으로 봐요.
      </p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ ...styles.toggleBtn(!nat), padding: '6px 12px', fontSize: 12 }} onClick={() => { setNat(false); setPick(null); }}>{sido}만</div>
        <div data-unsold-nation="1" style={{ ...styles.toggleBtn(nat), padding: '6px 12px', fontSize: 12 }} onClick={() => { setNat(true); setPick(null); }}>전국</div>
        <select aria-label="정렬" value={sort} onChange={(e) => setSort(e.target.value)} style={{ ...styles.select, width: 'auto', fontSize: 12 }}>
          {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {cur && (
        <>
          <div data-unsold-head="1" style={{ fontSize: 13, marginBottom: 6, lineHeight: 1.7 }}>
            <b>{title}</b> 미분양 <b style={{ color: PALETTE.accent }}>{n0(cur.all.at(-1))}호</b> · 1년 전보다 <Diff v={changeOf(cur.all, 12)} /> · 준공 후 <b>{n0(cur.done.at(-1))}호</b> (1년 전보다 <Diff v={changeOf(cur.done, 12)} />)
            {row && <span onClick={() => setPick(null)} style={{ marginLeft: 8, fontSize: 11, color: PALETTE.accent, cursor: 'pointer' }}>전체 보기</span>}
          </div>
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <LineChart data={chart} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={PALETTE.border} vertical={false} />
                <XAxis dataKey="m" stroke={PALETTE.textMuted} fontSize={10.5} tickLine={false} interval="preserveStartEnd" />
                <YAxis stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={50} allowDecimals={false} tickFormatter={n0} />
                <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }} formatter={(v, k) => [`${n0(v)}호`, k]} />
                <Legend wrapperStyle={{ fontSize: 11.5 }} />
                <Line type="linear" dataKey="미분양" stroke="#2563EB" strokeWidth={2} dot={false} isAnimationActive={false} />
                <Line type="linear" dataKey="준공 후 미분양" stroke="#D97706" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
      {rows.length > 0 && (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <div style={{ fontSize: 11, color: PALETTE.textMuted, marginBottom: 4 }}>줄을 누르면 위 그래프가 그 지역으로 바뀌어요.</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={styles.th}>지역</th>{['미분양', '3개월 전보다', '1년 전보다', '준공 후'].map((h) => <th key={h} style={{ ...styles.th, ...right }}>{h}</th>)}</tr></thead>
            <tbody>
              {shown.map((x) => (
                <tr key={x.key} data-unsold-row={x.key} onClick={() => setPick(pick === x.key ? null : x.key)} style={{ cursor: 'pointer', background: pick === x.key ? PALETTE.accentSoft : undefined }}>
                  <td style={{ ...styles.td, fontWeight: 700, whiteSpace: 'normal' }}>{nat ? `${x.sido} ` : ''}{x.label}</td>
                  <td style={{ ...styles.td, ...right, fontWeight: 700 }}>{n0(x.all.at(-1))}</td>
                  <td style={{ ...styles.td, ...right }}><Diff v={x.q} /></td>
                  <td style={{ ...styles.td, ...right }}><Diff v={x.y} /></td>
                  <td style={{ ...styles.td, ...right }}>{n0(x.done.at(-1))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!more && rows.length > shown.length && <button type="button" onClick={() => setMore(true)} style={{ marginTop: 8, width: '100%', padding: 9, border: `1px solid ${PALETTE.border}`, borderRadius: 8, background: PALETTE.accentSoft, color: PALETTE.accentDark, fontSize: 12.5, cursor: 'pointer' }}>{rows.length - shown.length}곳 더 보기</button>}
        </div>
      )}
    </div>
  );
}
