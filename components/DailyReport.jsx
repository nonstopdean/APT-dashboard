'use client';

import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from 'recharts';
import {
  PALETTE, fmtPct, fmtWon, fmtManwon, labelFor, labelWithNew,
} from '../lib/ui-helpers';
import { supplyPyeong } from '../lib/pyeong';
import { REGION_GROUPS, SIDO_AGGREGATES } from '../lib/regions';
import { CAPITAL_SIDOS } from '../lib/daily-report';
import { scopeOf } from '../lib/daily-local';
import RegionSearch from './RegionSearch';
import DailyLocal from './DailyLocal';
import { dailyInsights, rentScope } from '../lib/daily-insights';

// v250: 시장분석 "일일 신고" — 매일 아침 크론(app/api/daily-snapshot)이 저장한 수도권 리포트를 보여준다(블로그식).
// 지역 선택과 상관없이 수도권(서울·인천·경기) 전체. 새로 공개된 거래 = 그날 신고분.

const pill = (on) => ({
  border: 'none', borderRadius: 999, padding: '6px 12px', fontSize: 12, cursor: 'pointer', whiteSpace: 'nowrap',
  background: on ? PALETTE.accent : PALETTE.accentSoft, color: on ? '#fff' : PALETTE.accentDark, fontWeight: 700,
});
const tag = { display: 'inline-block', fontSize: 10, fontWeight: 700, color: '#fff', background: PALETTE.up, borderRadius: 4, padding: '1px 5px', marginLeft: 4, verticalAlign: 'middle' };
const fmtDate = (d) => (d ? `${Number(String(d).slice(4, 6))}월 ${Number(String(d).slice(6, 8))}일` : '-');
const fmtD8 = (n) => { const s = String(n || ''); return s.length === 8 ? `${s.slice(0, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}` : '-'; };
// v295: YYYYMMDD 두 날짜 사이 일수(b - a). 국토부 장애 뒤 리포트는 여러 날치가 한꺼번에 잡혀 이걸로 알린다.
const dayGap = (a, b) => {
  const toT = (s) => { const x = String(s || ''); return x.length === 8 ? Date.UTC(+x.slice(0, 4), +x.slice(4, 6) - 1, +x.slice(6, 8)) : NaN; };
  const g = Math.round((toT(b) - toT(a)) / 86400000);
  return Number.isFinite(g) ? g : null;
};
const ymdOf = (t) => `${t.y}.${String(t.m).padStart(2, '0')}.${String(t.d).padStart(2, '0')}`;
// v263: 지역 필터 — 지역코드 앞 두 자리로 시·도(11 서울, 28 인천, 41 경기)
const SIDO_PREFIX = { 서울: '11', 인천: '28', 경기: '41' };
export const passDailyFilter = (code, sido, region) => {
  const c = String(code || '');
  if (region) return c === region || (/0$/.test(region) && c.slice(0, 4) === region.slice(0, 4)); // 수원시(41110)를 고르면 그 안의 구까지
  if (sido && SIDO_PREFIX[sido]) return c.startsWith(SIDO_PREFIX[sido]);
  return true;
};

// v377: 고른 지역 기억 — { on: 지금 보는 것(null이면 수도권), picks: 최근 고른 것 }
const SCOPE_KEY = 'apt-dashboard-daily-scope';
const okPick = (x) => x && typeof x.label === 'string' && scopeOf(REGION_GROUPS, x.code) ? { code: String(x.code), label: x.label.slice(0, 40) } : null;
const LOCAL_SIDOS = SIDO_AGGREGATES.filter((a) => !CAPITAL_SIDOS.includes(a.sido));

function Row({ t, rank, high, onOpen, styles }) {
  return (
    <tr>
      {rank != null && <td style={{ ...styles.td, fontWeight: 800, color: PALETTE.textMuted, width: 28 }}>{rank}</td>}
      <td style={styles.td}>
        <span style={{ fontSize: 11, color: PALETTE.textMuted }}>{labelFor(t.c)}</span>
        <div style={{ cursor: 'pointer', fontWeight: 700, color: PALETTE.accentDark }} onClick={onOpen}>{t.a}{high && <span style={tag}>신고가</span>}</div>
        <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{t.g}{t.by ? ` · ${t.by}년` : ''}</div>
      </td>
      <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>
        {Math.round(t.ar)}㎡({supplyPyeong(t.ar)}평)
        <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{t.f}층 · 계약 {ymdOf(t)}</div>
      </td>
      <td style={{ ...styles.td, whiteSpace: 'nowrap' }}>
        <b style={{ fontSize: 13.5 }}>{fmtWon(t.p)}</b>
        <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>평당 {t.u ? fmtManwon(t.u) : '-'}</div>
        {t.pm && <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>이전 최고 {fmtWon(t.pm)} ({fmtD8(t.pd)}) <b style={{ color: PALETTE.up }}>{fmtPct(((t.p - t.pm) / t.pm) * 100)}</b></div>}
      </td>
    </tr>
  );
}

export default function DailyReport({ setSelectedApt, styles }) {
  const [date, setDate] = useState('');
  const [data, setData] = useState({ loading: true, index: [], report: null, stats: [], error: '' });
  const [highLimit, setHighLimit] = useState(15);
  const [sidoF, setSidoF] = useState(''); // v263: '' | 서울 | 인천 | 경기
  const [regionF, setRegionF] = useState(''); // v263: 지역코드(지역 표에서 누름)

  const [scope, setScope] = useState({ on: null, picks: [] });
  // 수도권 안이면 아래 리포트를 거르고, 밖이면 DailyLocal로 바꿔 보여 준다
  const applyPick = (x) => {
    const s = x && scopeOf(REGION_GROUPS, x.code); setHighLimit(15);
    setSidoF(s?.capital && s.whole ? { 서울특별시: '서울', 인천광역시: '인천', 경기도: '경기' }[s.sido] : '');
    setRegionF(s?.capital && !s.whole ? x.code : '');
  };
  const saveScope = (next) => { setScope(next); try { localStorage.setItem(SCOPE_KEY, JSON.stringify(next)); } catch { /* 저장 못 함 */ } };
  const pickScope = (x) => { const on = x ? { code: x.code, label: x.label } : null; applyPick(on); saveScope({ on, picks: on ? (scope.picks.some((p) => p.code === on.code) ? scope.picks : [on, ...scope.picks].slice(0, 8)) : scope.picks }); };
  const dropPick = (code) => { const gone = scope.on?.code === code; if (gone) applyPick(null); saveScope({ on: gone ? null : scope.on, picks: scope.picks.filter((p) => p.code !== code) }); };
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(SCOPE_KEY) || 'null'); const picks = (Array.isArray(v?.picks) ? v.picks : []).map(okPick).filter(Boolean).slice(0, 8); const on = okPick(v?.on); setScope({ on, picks }); if (on) applyPick(on); } catch { /* 없음 */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const local = scope.on && !scopeOf(REGION_GROUPS, scope.on.code)?.capital ? scope.on : null;

  useEffect(() => {
    let cancelled = false;
    setData((d) => ({ ...d, loading: true }));
    fetch(`/api/daily-report${date ? `?date=${date}` : ''}`)
      .then((r) => r.json())
      .then((j) => { if (!cancelled) setData({ loading: false, index: j.index || [], report: j.report || null, rent: j.rent || null, stats: Array.isArray(j.stats) ? j.stats : [], backfillNow: j.backfill || null, error: j.error || '' }); })
      .catch(() => { if (!cancelled) setData({ loading: false, index: [], report: null, stats: [], error: '불러오지 못했어요.' }); });
    return () => { cancelled = true; };
  }, [date]);

  const r = data.report;
  const open = (t) => () => setSelectedApt({ apt: t.a, dong: t.g, regionCode: t.c });
  const highSet = new Set((r?.highs || []).map((h) => `${h.c}|${h.a}|${h.ar}|${h.f}|${h.y}${h.m}${h.d}|${h.p}`));
  const isHigh = (t) => highSet.has(`${t.c}|${t.a}|${t.ar}|${t.f}|${t.y}${t.m}${t.d}|${t.p}`);
  const pass = (t) => passDailyFilter(t.c, sidoF, regionF);
  const fHighs = r ? (r.highs || []).filter(pass) : [];
  const fTrades = r ? (r.trades || []).filter(pass) : [];
  const fRegions = r ? (r.byRegion || []).filter((g) => passDailyFilter(g.code, sidoF, '')) : [];
  const filtered = Boolean(sidoF || regionF);
  const inRegion = (r?.byRegion || []).filter((g) => passDailyFilter(g.code, '', regionF));
  const fTotal = regionF ? inRegion.reduce((s, g) => s + g.n, 0)
    : (sidoF ? (r?.bySido?.[sidoF] || 0) : (r?.total || 0));
  const fHighCount = regionF ? inRegion.reduce((s, g) => s + (g.h || 0), 0)
    : (sidoF ? fRegions.reduce((s, g) => s + (g.h || 0), 0) : (r?.highCount || 0));
  const tops = fTrades.slice(0, 20);
  // v310: 오늘 숫자 읽기 — 지역 필터를 따른다(권역 비율은 필터와 무관하게 수도권 전체 표에서)
  const ins = r && r.total > 0 ? dailyInsights({
    trades: fTrades, highs: fHighs, byRegion: r.byRegion || [], total: fTotal, highCount: fHighCount,
    year: Number(String(r.date).slice(0, 4)), rent: rentScope(data.rent, sidoF, regionF),
  }) : null;
  const rentReady = data.rent && (data.rent.total > 0 || !(data.rent.baseline || []).length);
  const topHigh = r ? [...(r.byRegion || [])].filter((g) => g.h > 0).sort((a, b) => b.h - a.h)[0] : null;
  // v257: 날짜별 추이(최근 30일, 오래된 날부터)
  // v271: 국토부 장애로 전부 실패한 날(신고 0·실패 있음)은 추이에서 뺀다(0으로 보이면 거래가 없던 날로 오해)
  // v295: 비교 기준 날짜 — 리포트에 since가 있으면 그것, 없으면(12/3 이전 저장분) 그 앞 정상 리포트 날짜
  const okStats = [...(data.stats || [])].filter((s) => !(s.t === 0 && s.f > 0));
  const sinceOf = (d, sn) => sn || okStats.find((s) => String(s.d) < String(d))?.d || null;
  const rSince = r ? sinceOf(r.date, r.since) : null;
  const rGap = r && rSince ? dayGap(rSince, r.date) : null;
  const series = okStats.slice(0, 30).reverse().map((s) => ({
    day: `${Number(String(s.d).slice(4, 6))}/${Number(String(s.d).slice(6, 8))}${(() => { const g = dayGap(sinceOf(s.d, s.sn), s.d); return g > 1 ? `(${g}일치)` : ''; })()}`,
    서울: s.s?.서울 || 0, 인천: s.s?.인천 || 0, 경기: s.s?.경기 || 0, 신고가: s.h || 0, 합계: s.t || 0,
  }));

  return (
    <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'minmax(0, 1fr)' }} data-daily-report="1">
      <div style={styles.card} className="ui-card no-print" data-daily-scope={scope.on?.code || 'capital'}>
        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>어느 지역을 볼까요?</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          <button type="button" data-daily-pick="capital" onClick={() => pickScope(null)} style={pill(!scope.on)}>수도권 전체</button>
          {scope.picks.map((x) => (
            <span key={x.code} style={{ ...pill(scope.on?.code === x.code), display: 'inline-flex', alignItems: 'center', gap: 2, padding: '0 4px 0 12px' }}>
              <button type="button" data-daily-pick={x.code} onClick={() => pickScope(x)} style={{ border: 'none', background: 'none', color: 'inherit', font: 'inherit', padding: '6px 0', cursor: 'pointer' }}>{x.label}</button>
              <button type="button" aria-label={`${x.label} 빼기`} data-daily-drop={x.code} onClick={() => dropPick(x.code)} style={{ border: 'none', background: 'none', color: 'inherit', font: 'inherit', padding: '6px 8px', cursor: 'pointer' }}>✕</button>
            </span>
          ))}
          <select aria-label="다른 시·도" data-daily-sido-select="1" value="" onChange={(e) => { const a = LOCAL_SIDOS.find((x) => x.code === e.target.value); if (a) pickScope({ code: a.code, label: a.name }); }} style={{ ...styles.select, width: 'auto', fontSize: 12, padding: '5px 8px' }}>
            <option value="">다른 시·도 고르기</option>{LOCAL_SIDOS.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
          </select>
        </div>
        <RegionSearch onPick={pickScope} styles={styles} />
      </div>
      {local && <DailyLocal scope={local} onPickRegion={pickScope} setSelectedApt={setSelectedApt} styles={styles} Row={Row} />}
      {!local && <>
      <div style={styles.card} className="ui-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <h2 style={{ ...styles.sectionTitle, margin: 0 }}>수도권 일일 신고</h2>
          <span style={{ fontSize: 11.5, color: PALETTE.textMuted }}>서울·인천·경기 아파트 매매 · 매일 아침 8시 갱신</span>
          <a href={`/today?city=성남${r?.date ? `&date=${r.date}` : ''}`} data-daily-today-link="1" style={{ fontSize: 12.5, fontWeight: 700, color: PALETTE.accent, textDecoration: 'none' }}>📍 시·군별 카드로 보기 ›</a>
          {data.index.length > 0 && (
            <select value={r?.date || ''} onChange={(e) => setDate(e.target.value)} style={{ ...styles.select, width: 'auto', marginLeft: 'auto', fontSize: 12.5 }} data-daily-date="1">
              {data.index.map((d) => <option key={d} value={d}>{fmtDate(d)} 공개분</option>)}
            </select>
          )}
        </div>
        {data.loading ? (
          <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: 0 }}>불러오는 중…</p>
        ) : !r ? (
          <p style={{ fontSize: 13, color: PALETTE.textMuted, margin: 0, lineHeight: 1.7 }}>
            아직 쌓인 리포트가 없어요. 매일 아침 8시에 자동으로 저장되고, 첫날은 기준만 잡아서 둘째 날부터 "그날 신고된 거래"가 나와요.
          </p>
        ) : r.total === 0 && (r.failed?.length || 0) > 0 && !r.baseline?.length ? (
          <p data-daily-molit-down="1" style={{ fontSize: 13, color: PALETTE.textMuted, margin: 0, lineHeight: 1.7 }}>
            {fmtDate(r.date)}은 국토부 실거래 서버가 응답하지 않아 자료를 받지 못했어요({r.failed.length}개 지역). 이 날 신고분은 다음 날 리포트에 함께 잡혀요.
          </p>
        ) : r.total === 0 && r.baseline?.length ? (
          <p style={{ fontSize: 13, color: PALETTE.textMuted, margin: 0, lineHeight: 1.7 }}>
            {fmtDate(r.date)}은 첫 기준을 잡은 날이에요({r.baseline.length}개 지역). 다음 날부터 새로 신고된 거래가 나와요.
          </p>
        ) : (
          <>
            <p data-daily-summary="1" style={{ fontSize: 13.5, lineHeight: 1.75, margin: 0 }}>
              {fmtDate(r.date)} 새로 공개된 수도권 아파트 매매 신고는 <b>{r.total.toLocaleString()}건</b>
              ({['서울', '인천', '경기'].map((s) => `${s} ${(r.bySido?.[s] || 0).toLocaleString()}`).join(' · ')})이에요.
              {' '}이 가운데 같은 단지·같은 면적의 기록된 최고가를 넘긴 <b style={{ color: PALETTE.up }}>신고가는 {r.highCount}건</b>이에요.
              {topHigh && <> 신고가는 <b>{labelFor(topHigh.code)}</b>에서 {topHigh.h}건으로 가장 많았어요.</>}
              {r.trades?.[0] && <> 가장 비싸게 신고된 거래는 <b>{labelFor(r.trades[0].c)} {r.trades[0].a}</b> 전용 {Math.round(r.trades[0].ar)}㎡ <b>{fmtWon(r.trades[0].p)}</b>이에요.</>}
            </p>
            {rGap > 1 && (
              <p data-daily-gap="1" style={{ fontSize: 12, lineHeight: 1.6, margin: '8px 0 0', padding: '8px 10px', borderRadius: 8, background: '#FFF7E0', color: '#7A5200' }}>
                ⚠️ 이 리포트는 <b>{fmtDate(rSince)} 리포트 이후 {rGap}일 동안</b> 공개된 신고를 한꺼번에 센 거예요(그사이 국토부 서버 장애 등으로 리포트를 만들지 못했어요). 하루 신고량으로 보면 실제보다 많아 보여요.
              </p>
            )}
            <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 }}>
              국토부 자료에 신고일이 없어 매일 전날 저장본과 비교해 새로 나타난 거래를 셌어요.
              {r.backfill && r.backfill.total > 0 && r.backfill.done < r.backfill.total
                ? ` 신고가 비교용 최고가 기록을 2006년까지 매일 새벽 조금씩 채우는 중이에요(${Math.round((r.backfill.done / r.backfill.total) * 100)}%${r.backfill.reachedYm ? `, ${r.backfill.reachedYm.slice(0, 4)}.${r.backfill.reachedYm.slice(4)}까지` : ''}). 다 채우기 전엔 신고가가 실제보다 많이 잡힐 수 있어요.`
                : r.backfill && r.backfill.total > 0 ? ' 신고가는 2006년 이후 최고가와 비교했어요.' : ' 신고가는 이 기능을 시작한 뒤 쌓은 최고가 기준이라 처음 몇 주는 실제보다 많이 잡힐 수 있어요.'}
              {/* v262: 새벽 채우기 작업이 그 뒤로 더 채웠으면 지금 진행률도 */}
              {data.backfillNow && r.backfill && data.backfillNow.total > 0 && data.backfillNow.done > r.backfill.done
                && ` (지금은 ${Math.min(100, Math.round((data.backfillNow.done / data.backfillNow.total) * 100))}%까지 채웠어요. 다음 리포트부터 반영돼요.)`}
              {r.failed?.length > 0 && ` 오늘 ${r.failed.length}개 지역은 국토부 응답 오류로 빠졌어요(내일 함께 반영).`}
            </p>
          </>
        )}
        {data.error && <p style={{ fontSize: 11.5, color: '#B23A2E', margin: '8px 0 0' }}>{data.error}</p>}
      </div>

      {ins && (
        <div style={styles.card} className="ui-card" data-daily-insights="1">
          <h2 style={styles.sectionTitle}>🔎 오늘 숫자 읽기{filtered && <span style={{ fontSize: 12, fontWeight: 600, color: PALETTE.textMuted }}> · {regionF ? labelFor(regionF) : sidoF}</span>}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginBottom: 10 }}>
            {[
              ['매매 신고', `${ins.total.toLocaleString()}건`, ins.highRatio != null ? `신고가 ${ins.highCount}건 (${ins.highRatio}%)` : ''],
              ['매매 중간값', ins.medianSale != null ? fmtWon(ins.medianSale) : '-', ins.medianSalePartial ? '가격 상위 1,500건 기준' : '그날 신고분'],
              ['전월세 신고', ins.rent ? `${ins.rent.n.toLocaleString()}건` : '-', ins.rent ? `전세 ${ins.rent.jeonse.toLocaleString()} · 월세 ${ins.rent.wolse.toLocaleString()}` : (data.rent ? '기준만 잡은 날' : '집계 없음')],
              ['전세 중간값', ins.rent?.medianJeonse != null ? fmtWon(ins.rent.medianJeonse) : '-', ins.rent?.ratio != null ? `매매 중간값의 ${ins.rent.ratio}%` : ''],
            ].map(([k, v, sub]) => (
              <div key={k} style={{ background: PALETTE.accentSoft, borderRadius: 10, padding: '8px 10px', minWidth: 0 }}>
                <div style={{ fontSize: 11, color: PALETTE.textMuted }}>{k}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: PALETTE.accentDark }}>{v}</div>
                {sub && <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{sub}</div>}
              </div>
            ))}
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, lineHeight: 1.8 }}>
            {!filtered && (
              <li data-insight="sido">권역별 신고가 비율: {['서울', '인천', '경기'].map((s) => `${s} ${ins.sido[s].h}/${ins.sido[s].n}건${ins.sido[s].ratio != null ? ` (${ins.sido[s].ratio}%)` : ''}`).join(' · ')}</li>
            )}
            {ins.high.n > 0 && (
              <li data-insight="gain">신고가 상승폭 중간값 <b>{ins.high.medianGain}%</b> — 이전 최고가를 1% 이하로 넘은 게 <b>{ins.high.within1}건</b>(사실상 보합), 10% 이상 넘은 게 {ins.high.over10}건.
                {ins.high.biggest && <> 가장 크게 넘은 건 {labelFor(ins.high.biggest.c)} {ins.high.biggest.a} {Math.round(ins.high.biggest.ar)}㎡ {fmtWon(ins.high.biggest.pm)} → {fmtWon(ins.high.biggest.p)} (+{ins.high.biggest.gain}%).</>}
              </li>
            )}
            {ins.high.n > 0 && (
              <li data-insight="old">이전 최고가가 1년 넘게 깨지지 않던 신고가 <b>{ins.high.oldRecord1y}건</b>, 3년 넘은 기록 경신 {ins.high.oldRecord3y}건 <span style={{ color: PALETTE.textMuted }}>(최고가 기록을 2006년까지 채우는 중이라 그동안은 오래된 기록 경신이 적게 잡혀요)</span></li>
            )}
            {ins.high.n > 0 && (
              <li data-insight="area">신고가 면적: 전용 60㎡ 이하 {ins.high.area.small}건 · 60~85㎡ {ins.high.area.mid}건 · 85㎡ 초과 {ins.high.area.large}건
                {ins.high.age.known > 0 && <> / 연식: 준공 10년 이내 {ins.high.age.newer}건 · 30년 넘은 단지 {ins.high.age.older}건</>}
              </li>
            )}
          </ul>
          <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 }}>
            중간값은 그날 새로 공개된 신고끼리 비교한 값이라 지역·평형 구성에 따라 크게 움직여요(하루 숫자로 시세가 올랐다·내렸다고 보지 마세요). 전세 중간값 비율은 서로 다른 집끼리의 비교라 전세가율이 아니에요.
            {ins.highsPartial && ' 신고가가 300건을 넘어 위 신고가 숫자는 가격 상위 300건 기준이에요.'}
            {!rentReady && data.rent && ' 전월세는 이날 기준만 잡아서 다음 날부터 나와요.'}
            {!data.rent && ' 전월세 집계는 v310부터 매일 아침 8시 20분에 쌓여요.'}
          </p>
        </div>
      )}

      {series.length >= 2 && (
        <div style={styles.card} className="ui-card" data-daily-trend="1">
          <h2 style={styles.sectionTitle}>📈 날짜별 신고 건수</h2>
          <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '-4px 0 8px' }}>막대 = 시도별 새로 공개된 매매 신고, 선 = 그날 신고가 건수(오른쪽 축). 주말·공휴일 다음 날은 적게 나와요.</p>
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <ComposedChart data={series} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
                <CartesianGrid stroke={PALETTE.border} vertical={false} />
                <XAxis dataKey="day" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} />
                <YAxis yAxisId="n" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={40} />
                <YAxis yAxisId="h" orientation="right" stroke={PALETTE.up} fontSize={11} tickLine={false} width={30} allowDecimals={false} />
                <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                  formatter={(v, n) => [`${Number(v).toLocaleString()}건`, n]} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="n" dataKey="서울" stackId="a" fill="#1D4ED8" />
                <Bar yAxisId="n" dataKey="경기" stackId="a" fill="#60A5FA" />
                <Bar yAxisId="n" dataKey="인천" stackId="a" fill="#93C5FD" radius={[3, 3, 0, 0]} />
                <Line yAxisId="h" type="monotone" dataKey="신고가" stroke={PALETTE.up} strokeWidth={2} dot={{ r: 2 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {r && r.total > 0 && (
        <>
          {/* v263: 지역 필터 — 시·도 알약 + 지역 표에서 구·시를 누르면 그 지역만 */}
          <div style={{ ...styles.card, padding: '10px 14px' }} className="ui-card" data-daily-filter="1">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: PALETTE.textSecondary, marginRight: 2 }}>지역</span>
              {['', '서울', '인천', '경기'].map((s) => (
                <button key={s || 'all'} type="button" data-daily-sido={s || 'all'}
                  onClick={() => { if (scope.on) saveScope({ ...scope, on: null }); setSidoF(s); setRegionF(''); setHighLimit(15); }}
                  style={pill(!regionF && sidoF === s)}>
                  {s || '수도권 전체'}
                </button>
              ))}
              {regionF && (
                <button type="button" onClick={() => { if (scope.on) saveScope({ ...scope, on: null }); setRegionF(''); setHighLimit(15); }} style={pill(true)} data-daily-region-chip="1">
                  {labelWithNew(regionF)} ✕
                </button>
              )}
              <span style={{ fontSize: 11.5, color: PALETTE.textMuted, marginLeft: 'auto' }}>
                {filtered ? `신고 ${fTotal.toLocaleString()}건 · 신고가 ${fHighCount}건` : '아래 지역 표에서 구·시를 누르면 그 지역만 봐요'}
              </span>
            </div>
          </div>
          <div style={styles.card} className="ui-card">
            <h2 style={styles.sectionTitle}>🔺 신고가 {filtered ? fHighCount : r.highCount}건{filtered && <span style={{ fontSize: 12, fontWeight: 600, color: PALETTE.textMuted }}> · {regionF ? labelFor(regionF) : sidoF}</span>}</h2>
            {fHighs.length === 0 ? <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: 0 }}>{filtered ? '이 지역엔 이날 신고가가 없어요.' : '이날 신고가는 없어요.'}</p> : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }} data-daily-table="highs">
                  <thead><tr>{['단지', '전용·층', '거래가'].map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr></thead>
                  <tbody>{fHighs.slice(0, highLimit).map((t, i) => <Row key={i} t={t} high onOpen={open(t)} styles={styles} />)}</tbody>
                </table>
                {fHighs.length > highLimit && (
                  <button type="button" onClick={() => setHighLimit((n) => n + 20)} style={{ ...pill(false), width: '100%', marginTop: 8, borderRadius: 10, padding: '9px 0' }}>
                    더 보기 ({fHighs.length - highLimit}건 남음)
                  </button>
                )}
              </div>
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12 }}>
            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>💰 가격순 신고 거래</h2>
              {tops.length === 0 && <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: 0 }}>이 지역엔 이날 새로 공개된 거래가 없어요.</p>}
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }} data-daily-table="tops">
                  <thead><tr>{['', '단지', '전용·층', '거래가'].map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr></thead>
                  <tbody>{tops.map((t, i) => <Row key={i} rank={i + 1} t={t} high={isHigh(t)} onOpen={open(t)} styles={styles} />)}</tbody>
                </table>
              </div>
            </div>
            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>📍 지역별 신고 건수</h2>
              <table style={{ width: '100%', borderCollapse: 'collapse' }} data-daily-table="regions">
                <thead><tr>{['지역', '신고', '신고가'].map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr></thead>
                <tbody>
                  {fRegions.slice(0, sidoF ? 60 : 25).map((g) => (
                    <tr key={g.code} data-daily-region={g.code} style={{ cursor: 'pointer', background: regionF === g.code ? PALETTE.accentSoft : undefined }}
                      onClick={() => { if (scope.on) saveScope({ ...scope, on: null }); setRegionF(regionF === g.code ? '' : g.code); setHighLimit(15); }}>
                      <td style={{ ...styles.td, fontWeight: 700, color: regionF === g.code ? PALETTE.accentDark : undefined }}>{labelWithNew(g.code)}</td>
                      <td style={styles.td}>{g.n}건</td>
                      <td style={{ ...styles.td, color: g.h ? PALETTE.up : PALETTE.textMuted }}>{g.h}건</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      </>}
    </div>
  );
}
