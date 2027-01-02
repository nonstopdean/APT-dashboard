'use client';

import React, { useEffect, useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { PALETTE, fmtWon, labelFor, labelWithNew } from '../lib/ui-helpers';
import { median, highStats } from '../lib/daily-insights';

// v377: 일일 신고에서 수도권 밖 지역을 골랐을 때. 자료 /api/daily-local. scope = { code, label }, Row = DailyReport의 거래 한 줄
const md = (d) => (d ? `${Number(String(d).slice(4, 6))}월 ${Number(String(d).slice(6, 8))}일` : '');
const sig = (t) => `${t.c}|${t.g}|${t.a}|${t.ar}|${t.f}|${t.y}.${t.m}.${t.d}|${t.p}`;

export default function DailyLocal({ scope, onPickRegion, setSelectedApt, styles, Row }) {
  const [date, setDate] = useState('');
  const [d, setD] = useState(null);
  const [h, setH] = useState(null);
  const [n, setN] = useState(20);
  useEffect(() => { setDate(''); }, [scope.code]);
  useEffect(() => {
    let off = false; setD(null); setH(null); setN(20);
    const q = `code=${scope.code}${date ? `&date=${date}` : ''}`;
    fetch(`/api/daily-local?${q}`).then((r) => r.json()).catch(() => null).then((j) => {
      if (off) return; setD(j?.ok ? j : { err: true });
      if (j?.ok && j.scope.n === 1 && j.total > 0) fetch(`/api/daily-local?${q}&highs=1`).then((r) => r.json()).catch(() => null).then((x) => { if (!off) setH(x?.ok ? x : { err: true }); });
    });
    return () => { off = true; };
  }, [scope.code, date]);
  const open = (t) => () => setSelectedApt({ apt: t.a, dong: t.g, regionCode: t.c });
  const p = { fontSize: 13, color: PALETTE.textPrimary, margin: 0, lineHeight: 1.75 };
  const mute = { fontSize: 11.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 };
  const one = d?.scope?.n === 1;
  const hs = h?.highs?.length ? highStats(h.highs, Number(d.date.slice(0, 4))) : null;
  const series = (d?.series || []).map((x) => ({ day: `${Number(x.d.slice(4, 6))}/${Number(x.d.slice(6, 8))}${x.miss ? '*' : ''}`, 신고: x.n }));
  const highs = new Map((h?.highs || []).map((t) => [sig(t), t]));
  const table = (rows, name, rank) => (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }} data-daily-local-table={name}>
        <thead><tr>{[...(rank ? [''] : []), '단지', '전용·층', '거래가'].map((x) => <th key={x} style={styles.th}>{x}</th>)}</tr></thead>
        <tbody>{rows.map((t, i) => <Row key={i} t={t} rank={rank ? i + 1 : null} high={highs.has(sig(t))} onOpen={open(t)} styles={styles} />)}</tbody>
      </table>
    </div>
  );
  const first = d?.ok && !d.date;
  return (
    <>
      <div style={styles.card} className="ui-card" data-daily-local={scope.code}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <h2 style={{ ...styles.sectionTitle, margin: 0 }}>{scope.label} 일일 신고</h2>
          <span style={{ fontSize: 11.5, color: PALETTE.textMuted }}>아파트 매매 · 매일 오전 갱신</span>
          {d?.index?.length > 0 && <select aria-label="날짜" value={d.date || ''} onChange={(e) => setDate(e.target.value)} style={{ ...styles.select, width: 'auto', marginLeft: 'auto', fontSize: 12.5 }}>{d.index.map((x) => <option key={x} value={x}>{md(x)} 공개분</option>)}</select>}
        </div>
        {!d && <p style={p}>불러오는 중…</p>}
        {d?.err && <p style={{ ...p, color: '#B23A2E' }}>자료를 받지 못했어요. 잠시 뒤 다시 골라 주세요.</p>}
        {first && <p data-daily-local-first="1" style={p}>{d.scope.based === d.scope.n ? '비교할 기준을 잡아 뒀어요. 다음 날 오전부터 새로 공개된 거래가 나와요.' : `아직 기준을 잡는 중이에요(${d.scope.based}/${d.scope.n}곳). 기준을 잡은 다음 날부터 새로 공개된 거래가 나와요.`} 그동안은 「실거래 리포트」에서 이 지역의 최근 거래를 볼 수 있어요.</p>}
        {d?.ok && d.date && (
          <>
            <p data-daily-local-summary="1" style={p}>{md(d.date)} 새로 공개된 {scope.label} 아파트 매매 신고는 <b>{d.total.toLocaleString('ko-KR')}건</b>이에요.
              {d.trades[0] && <> 중간값은 <b>{fmtWon(median(d.trades.map((t) => t.p)))}</b>이고, 가장 비싼 거래는 <b>{!one && `${labelFor(d.trades[0].c)} `}{d.trades[0].a}</b> 전용 {Math.round(d.trades[0].ar)}㎡ <b>{fmtWon(d.trades[0].p)}</b>이에요.</>}
            </p>
            {d.total === 0 && !d.missing.length && <p data-daily-local-zero="1" style={{ ...mute, fontSize: 12.5 }}>새로 공개된 거래가 없는 날이에요. 주말과 공휴일 다음 날에는 이럴 수 있어요.</p>}
            {d.rent && <p data-daily-local-rent={d.rent.have} style={{ ...p, marginTop: 6 }}>{d.rent.have === 0
              ? '전월세 신고는 아직이에요. 매매를 다 받은 뒤 낮 동안 채워져요.'
              : <>전월세 신고는 <b>{d.rent.n.toLocaleString('ko-KR')}건</b>(전세 {d.rent.jeonse.toLocaleString('ko-KR')} · 월세 {(d.rent.n - d.rent.jeonse).toLocaleString('ko-KR')})이에요.{d.rent.medianJeonse != null && <> 전세 보증금 중간값은 <b>{fmtWon(d.rent.medianJeonse)}</b>이에요.</>}{d.rent.have < d.scope.n && ` ${d.scope.n - d.rent.have}곳은 아직 빠졌어요.`}</>}</p>}
            <p style={mute}>국토부 자료에 신고일이 없어서, {d.since ? `${md(d.since)}에 저장한 자료` : '전날 저장본'}와 비교해 새로 나타난 거래를 셌어요. 직거래와 취소된 거래는 뺐어요.
              {d.missing.length > 0 && ` ${d.missing.length}곳은 이날 자료가 아직 없어요(늦게 받거나 국토부 오류).`}{d.base.length > 0 && ` ${d.base.length}곳은 이날 기준만 잡았어요.`}</p>
          </>
        )}
      </div>
      {series.length >= 2 && (
        <div style={styles.card} className="ui-card" data-daily-local-trend={series.length}>
          <h2 style={styles.sectionTitle}>📈 날짜별 신고 건수</h2>
          <div style={{ width: '100%', height: 200 }}>
            <ResponsiveContainer>
              <BarChart data={series} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
                <CartesianGrid stroke={PALETTE.border} vertical={false} />
                <XAxis dataKey="day" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} />
                <YAxis stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={40} allowDecimals={false} />
                <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }} formatter={(v) => [`${Number(v).toLocaleString()}건`, '신고']} />
                <Bar dataKey="신고" fill="#2563EB" radius={[3, 3, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p style={mute}>새로 공개된 매매 신고예요. 주말·공휴일 다음 날은 적게 나와요.{d.series.some((x) => x.miss) && ' * 표시한 날은 일부 지역 자료가 빠졌어요.'}</p>
        </div>
      )}
      {d?.ok && d.total > 0 && (
        <>
          <div style={styles.card} className="ui-card" data-daily-local-highs={one ? (h ? (h.err ? 'error' : h.highs.length) : 'loading') : 'pick'}>
            <h2 style={styles.sectionTitle}>🔺 신고가{h?.highs ? ` ${h.highs.length}건` : ''}</h2>
            {!one && <p style={{ ...p, fontSize: 12.5 }}>아래 표에서 구·시·군 하나를 누르면 그곳의 신고가를 찾아 드려요.</p>}
            {one && !h && <p style={{ ...p, fontSize: 12.5 }}>최근 3년 거래와 비교하는 중… 처음 여는 지역은 10초쯤 걸려요.</p>}
            {h?.err && <p style={{ ...p, fontSize: 12.5, color: '#B23A2E' }}>지난 거래를 받지 못해 신고가를 못 찾았어요. 잠시 뒤 다시 열어 주세요.</p>}
            {h?.highs && (h.highs.length ? table(h.highs, 'highs') : <p style={{ ...p, fontSize: 12.5 }}>이날 신고가는 없어요.</p>)}
            {hs && (
              <ul data-daily-local-insight="1" style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 12.5, lineHeight: 1.8 }}>
                <li>신고 {d.total}건 중 신고가 {h.highs.length}건({Math.round((h.highs.length / d.total) * 1000) / 10}%). 이전 최고가보다 오른 폭의 중간값은 <b>{hs.medianGain}%</b>예요.</li>
                <li>1% 이하로 살짝 넘은 거래 {hs.within1}건 · 10% 이상 넘은 거래 {hs.over10}건 · 1년 넘게 깨지지 않던 기록 {hs.oldRecord1y}건</li>
                <li>전용 60㎡ 이하 {hs.area.small}건 · 60~85㎡ {hs.area.mid}건 · 85㎡ 초과 {hs.area.large}건</li>
              </ul>
            )}
            {h?.highs && <p style={mute}>{h.from.slice(0, 4)}년 {Number(h.from.slice(4))}월 이후 같은 단지·같은 면적의 앞선 거래와 비교했어요. 그보다 오래된 최고가는 모르고, 앞선 거래가 없는 집은 빠져요.{h.missing > 0 && ` ${h.missing}달 치는 받지 못해 빠졌어요.`}</p>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: one ? 'minmax(0, 1fr)' : 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 12 }}>
            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>💰 가격순 신고 거래</h2>
              {table(d.trades.slice(0, n), 'tops', true)}
              {d.trades.length > n && <button type="button" onClick={() => setN(n + 30)} style={{ width: '100%', marginTop: 8, border: 'none', borderRadius: 10, padding: 9, background: PALETTE.accentSoft, color: PALETTE.accentDark, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>더 보기 ({(d.trades.length - n).toLocaleString('ko-KR')}건 남음)</button>}
            </div>
            {!one && (
              <div style={styles.card} className="ui-card">
                <h2 style={styles.sectionTitle}>📍 지역별 신고 건수</h2>
                <table style={{ width: '100%', borderCollapse: 'collapse' }} data-daily-local-table="regions">
                  <thead><tr>{['지역', '신고'].map((x) => <th key={x} style={styles.th}>{x}</th>)}</tr></thead>
                  <tbody>{d.byRegion.map((g) => (
                    <tr key={g.code}><td style={styles.td}><button type="button" data-daily-local-region={g.code} onClick={() => onPickRegion({ code: g.code, label: labelWithNew(g.code) })} style={{ border: 'none', background: 'none', padding: 0, fontWeight: 700, fontSize: 'inherit', color: PALETTE.accentDark, cursor: 'pointer' }}>{labelWithNew(g.code)}</button></td><td style={styles.td}>{g.n}건</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
