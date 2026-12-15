import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { PALETTE, LINE_COLORS, fmtPct } from '../lib/ui-helpers';
import {
  LONG_PERIODS, AREA_BUCKETS, ymShiftLC, buildLongSeries, summarizeLongSeries, bucketLabel,
  investMetrics, monthlyCounts, SCORE_RULES, MIN_SCORE_PARTS, excessOver, yearlyReturns, yearlySummary, sameComplexYearly, entryYearReturns,
} from '../lib/long-compare';
import { lastCompleteYm } from '../lib/market-change';
import { jeonseRatio } from '../lib/jeonse-ratio';

// 비교분석 탭의 "장기 시세 비교". 위에서 고른 비교 대상(A/B/C)을 화면 조회 기간과 상관없이
// 1~10년치 실거래로 다시 받아, 같은 평형대끼리 평균 평당가 추이를 겹쳐 본다(호갱노노·아실의 과거 시세 비교).
// 지역(구)마다 한 번만 받고, 단지는 그 안에서 걸러낸다. 지난 달 자료는 서버가 30일 저장한다(lib/molit.js).
const nowYm = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const isSidoAggregate = (code) => /000$/.test(String(code || ''));

export default function LongCompare({ items, isRent }) {
  const [periodKey, setPeriodKey] = useState('3y');
  const [areaKey, setAreaKey] = useState('mid');
  const [rowsByCode, setRowsByCode] = useState({}); // `${endpoint}|${code}|${months}` -> rows
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [missByKey, setMissByKey] = useState({}); // v321: cacheKey -> Set('YYYYMM') 끝내 못 받은 달
  // v308: 전세가율용 최근 12개월 반대쪽 자료(매매 모드면 전월세, 전월세 모드면 매매). key -> rows
  const [otherRows, setOtherRows] = useState({});
  const otherInflight = useRef(new Set());

  const period = LONG_PERIODS.find((p) => p.key === periodKey) || LONG_PERIODS[1];
  const endYm = nowYm();
  const startYm = ymShiftLC(endYm, -(period.months - 1));
  const unit = period.months >= 60 ? 'quarter' : 'month';
  const endpoint = isRent ? '/api/rents' : '/api/trades';
  const valueOf = (r) => (isRent ? (r.isJeonse ? r.depositPerPyeong : null) : r.pricePerPyeong);

  const active = (items || []).filter((it) => it && it.label);
  const codeOf = (it) => (it.kind === 'region' ? it.code : it.regionCode);
  const codes = [...new Set(active.map(codeOf).filter((c) => c && !isSidoAggregate(c)))];
  const cacheKey = (code) => `${endpoint}|${code}|${period.months}`;
  const codesKey = codes.join(',');

  useEffect(() => {
    const missing = codes.filter((c) => !rowsByCode[cacheKey(c)]);
    if (!missing.length) return undefined;
    let cancelled = false;
    setLoading(true);
    setError('');
    // v321: 서버가 끝내 못 받은 달(json.failed)은 2초 뒤 그 구간만 한 번 더 받고, 그래도 못 받으면 "모름"으로 둔다
    //       (예전엔 0건으로 섞여 거래량 변화·점수가 열 때마다 달라졌다: 송파구 74.7점 → 83.1점).
    const take = (code, json, yms) => yms.flatMap((ym) => json?.data?.[`${code}_${ym}`] || []);
    const failedOf = (code, json) => new Set((json?.failed || []).filter((k) => k.startsWith(`${code}_`)).map((k) => k.slice(code.length + 1)));
    Promise.all(missing.map((code) => fetch(`${endpoint}?codes=${code}&start=${startYm}&end=${endYm}`)
      .then((res) => res.json())
      .then(async (json) => {
        let miss = failedOf(code, json);
        const rows = take(code, json, (json?.months || []).filter((ym) => !miss.has(ym)));
        if (miss.size) {
          const span = [...miss].sort();
          try {
            await new Promise((r) => { setTimeout(r, 2000); });
            const j2 = await fetch(`${endpoint}?codes=${code}&start=${span[0]}&end=${span[span.length - 1]}`).then((res) => res.json());
            const miss2 = failedOf(code, j2);
            const got = span.filter((ym) => !miss2.has(ym) && (j2?.months || []).includes(ym));
            rows.push(...take(code, j2, got));
            miss = new Set(span.filter((ym) => !got.includes(ym)));
          } catch (e) { /* 그대로 "모름" */ }
        }
        let msg = '';
        if (miss.size) msg = `국토부 요청 한도로 ${miss.size}개월 자료를 받지 못했어요. 그 달은 0건이 아니라 '모름'으로 두고 계산해요(잠시 뒤 다시 열면 채워져요).`;
        else if (json?.error && !Array.isArray(json?.failed)) msg = '일부 기간을 불러오지 못했어요';
        return [code, rows, msg, miss];
      })
      .catch(() => [code, null, '불러오지 못했어요', null])))
      .then((results) => {
        if (cancelled) return;
        setRowsByCode((prev) => {
          const next = { ...prev };
          results.forEach(([code, rows]) => { if (rows) next[cacheKey(code)] = rows; });
          return next;
        });
        setMissByKey((prev) => {
          const next = { ...prev };
          results.forEach(([code, rows, , miss]) => { if (rows) next[cacheKey(code)] = miss && miss.size ? miss : null; });
          return next;
        });
        const msg = results.map((r) => r[2]).find(Boolean);
        if (msg) setError(msg);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codesKey, endpoint, period.months]);

  // v308: 전세가율 = 최근 12개월 같은 평형대 전세 평당 보증금 평균 ÷ 매매 평당가 평균. 화면 기간이 몇 년이든 12개월만 따로 받는다.
  // 지역은 구 전체, 단지는 ?apt=&dong=(lib/api-filter.js)으로 그 단지만 받아 가볍게.
  const otherEndpoint = isRent ? '/api/trades' : '/api/rents';
  const recentStart = ymShiftLC(endYm, -11);
  const otherKeyOf = (it) => (it.kind === 'region' ? `${otherEndpoint}|${it.code}` : `${otherEndpoint}|${it.regionCode}|${it.dong}|${it.apt}`);
  const otherWanted = active.filter((it) => !isSidoAggregate(codeOf(it)) && codeOf(it));
  const otherWantedKey = otherWanted.map(otherKeyOf).join(',');
  useEffect(() => {
    if (loading) return undefined; // 장기 자료를 먼저 받고 나서
    // 받는 중인 것은 다시 보내지 않는다(기간을 바꿔 loading이 바뀌어도 결과는 키별로 그대로 쓴다).
    const missing = otherWanted.filter((it) => !otherRows[otherKeyOf(it)] && !otherInflight.current.has(otherKeyOf(it)));
    if (!missing.length) return undefined;
    missing.forEach((it) => otherInflight.current.add(otherKeyOf(it)));
    Promise.all(missing.map((it) => {
      const code = codeOf(it);
      const q = it.kind === 'region' ? '' : `&apt=${encodeURIComponent(it.apt)}&dong=${encodeURIComponent(it.dong || '')}`;
      return fetch(`${otherEndpoint}?codes=${code}&start=${recentStart}&end=${endYm}${q}`)
        .then((res) => res.json())
        .then((json) => [otherKeyOf(it), (json?.months || []).flatMap((ym) => json?.data?.[`${code}_${ym}`] || [])])
        .catch(() => [otherKeyOf(it), []]);
    })).then((results) => {
      results.forEach(([k]) => otherInflight.current.delete(k));
      setOtherRows((prev) => {
        const next = { ...prev };
        results.forEach(([k, rows]) => { next[k] = rows; });
        return next;
      });
    });
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otherWantedKey, otherEndpoint, loading]);
  const completeYm = String(lastCompleteYm());

  const seriesList = useMemo(() => active.map((it) => {
    const code = codeOf(it);
    if (isSidoAggregate(code)) return { label: it.label, unsupported: true, series: [], sum: summarizeLongSeries([]) };
    const all = rowsByCode[cacheKey(code)] || [];
    const rows = it.kind === 'region' ? all : all.filter((r) => r.apt === it.apt && r.dong === it.dong);
    const series = buildLongSeries(rows, { startYm, endYm, unit, areaKey, valueOf, minN: it.kind === 'region' ? 10 : 1 });
    // v308 투자 지표: 거래량(같은 평형대 달별 건수), 전세가율(최근 12개월 같은 평형대)
    const loaded = !!rowsByCode[cacheKey(code)];
    const counts = monthlyCounts(rows, { startYm, endYm, areaKey });
    const area = AREA_BUCKETS.find((a) => a.key === areaKey) || AREA_BUCKETS[0];
    const inArea = (r) => Number.isFinite(r.area) && area.test(r.area);
    const recentYm = (r) => `${r.year}${String(r.month).padStart(2, '0')}` >= recentStart;
    const other = otherRows[otherKeyOf(it)];
    let jr = null;
    if (other && loaded) {
      const mine = rows.filter((r) => inArea(r) && recentYm(r));
      const theirs = other.filter(inArea);
      jr = isRent ? jeonseRatio(theirs, mine) : jeonseRatio(mine, theirs);
    }
    const metrics = loaded ? investMetrics(series, {
      unit, counts, completeYm, jeonseRatio: jr?.ratio ?? null, missing: missByKey[cacheKey(code)] || null,
    }) : null;
    // v323: 구는 "같은 단지 기준" 연도별 상승률도(구성 효과 없는 비교)
    const sameYearly = it.kind === 'region' && loaded
      ? sameComplexYearly(rows, { areaKey, valueOf, startYm, endYm, partialYear: String(new Date().getFullYear()) })
      : null;
    return { label: it.label, kind: it.kind, code, series, sum: summarizeLongSeries(series), metrics, jr, jrLoading: loaded && !other, sameYearly };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [items, rowsByCode, missByKey, otherRows, startYm, endYm, unit, areaKey, isRent, endpoint, period.months, completeYm]);
  // v310: 단지는 같은 목록에 소속 구 평균이 있으면 그 구 대비 초과 상승률(연, %p)을 붙인다(lib excessOver, 겹친 구간만).
  const metricList = useMemo(() => seriesList.map((s) => {
    if (s.kind === 'region' || !s.metrics) return s;
    const bench = seriesList.find((x) => x.kind === 'region' && x.code === s.code && !x.unsupported);
    if (!bench) return s;
    return { ...s, benchLabel: bench.label, metrics: { ...s.metrics, excess: excessOver(s.series, bench.series) } };
  }), [seriesList]);

  const chartData = useMemo(() => {
    const base = seriesList.find((s) => s.series.length)?.series || [];
    return base.map((pt, i) => {
      const row = { b: bucketLabel(pt.bucket) };
      seriesList.forEach((s) => { row[s.label] = s.series[i]?.value != null ? Math.round(s.series[i].value) : null; });
      return row;
    });
  }, [seriesList]);

  if (!active.length) return null;

  const chip = (on) => ({
    border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel,
    color: on ? '#fff' : PALETTE.textPrimary, borderRadius: 999, padding: '5px 11px', fontSize: 12, cursor: 'pointer',
  });
  const fmtEok = (v) => (v == null ? '-' : `${(v / 10000).toFixed(2)}억`);

  return (
    <div style={{ marginBottom: 22 }}>
      <h3 style={{ fontSize: 14, fontWeight: 800, margin: '0 0 4px', color: PALETTE.textPrimary }}>장기 시세 비교</h3>
      <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: '0 0 10px' }}>
        같은 평형대끼리 {isRent ? '전세 평당 보증금' : '평당 매매가'} 평균을 비교해요. 처음 불러올 때는 기간이 길수록 10~20초 걸릴 수 있어요.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
        {LONG_PERIODS.map((p) => <button key={p.key} style={chip(p.key === periodKey)} onClick={() => setPeriodKey(p.key)}>{p.label}</button>)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
        {AREA_BUCKETS.map((a) => <button key={a.key} style={chip(a.key === areaKey)} onClick={() => setAreaKey(a.key)}>{a.label}</button>)}
      </div>
      {loading && <div style={{ fontSize: 12, color: PALETTE.textMuted, marginBottom: 8 }}>{period.label}치 실거래를 불러오는 중...</div>}
      {error && <div style={{ fontSize: 12, color: '#B23A2E', marginBottom: 8 }}>{error}</div>}
      <div style={{ width: '100%', height: 300, marginBottom: 12 }}>
        <ResponsiveContainer>
          <LineChart data={chartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={PALETTE.border} vertical={false} />
            <XAxis dataKey="b" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} minTickGap={16} />
            <YAxis stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={52} tickFormatter={(v) => `${(v / 10000).toFixed(1)}억`} />
            <Tooltip
              contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
              formatter={(v) => [v == null ? '-' : `평당 ${fmtEok(v)}`]}
            />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {seriesList.map((s, i) => (
              <Line key={s.label} type="monotone" dataKey={s.label} stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={2} dot={{ r: 1.5 }} connectNulls />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ color: PALETTE.textMuted, textAlign: 'left' }}>
              <th style={{ padding: '6px 4px' }}>대상</th>
              <th style={{ padding: '6px 4px' }}>최근 평당가</th>
              <th style={{ padding: '6px 4px' }}>{period.label} 등락률</th>
              <th style={{ padding: '6px 4px' }}>최고 평당가(시점)</th>
              <th style={{ padding: '6px 4px' }}>거래</th>
            </tr>
          </thead>
          <tbody>
            {seriesList.map((s, i) => (
              <tr key={s.label} style={{ borderTop: `1px solid ${PALETTE.border}` }}>
                <td style={{ padding: '6px 4px', color: LINE_COLORS[i % LINE_COLORS.length], fontWeight: 700 }}>{s.label}</td>
                {s.unsupported ? (
                  <td colSpan={4} style={{ padding: '6px 4px', color: PALETTE.textMuted }}>시·도 전체는 장기 비교에서 빠져요(호출이 너무 많아요). 구·시를 골라주세요.</td>
                ) : (
                  <>
                    <td style={{ padding: '6px 4px' }}>{fmtEok(s.sum.latest)}{s.sum.latestBucket ? ` (${bucketLabel(s.sum.latestBucket)})` : ''}</td>
                    <td style={{ padding: '6px 4px', color: s.sum.changePct > 0 ? PALETTE.up : s.sum.changePct < 0 ? PALETTE.down : PALETTE.textPrimary }}>
                      {s.sum.changePct != null ? fmtPct(s.sum.changePct) : '-'}
                      {s.sum.firstBucket && s.series[0] && s.sum.firstBucket !== s.series[0].bucket && (
                        <span style={{ color: PALETTE.textMuted, fontSize: 10.5 }}> ({bucketLabel(s.sum.firstBucket)}부터)</span>
                      )}
                    </td>
                    <td style={{ padding: '6px 4px' }}>{s.sum.peak ? `${fmtEok(s.sum.peak.value)} (${bucketLabel(s.sum.peak.bucket)})` : '-'}</td>
                    <td style={{ padding: '6px 4px' }}>{s.sum.count ? `${s.sum.count.toLocaleString()}건` : (loading ? '…' : '이 평형 거래 없음')}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <InvestMetrics
        seriesList={metricList} periodLabel={period.label} periodKey={periodKey} areaLabel={AREA_BUCKETS.find((a) => a.key === areaKey)?.label}
        loading={loading} completeYm={completeYm} onPick10y={() => setPeriodKey('10y')}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// v308: 장기 투자 지표 — 위 그래프와 같은 시계열(같은 평형대 평균 평당가)로 계산한 숫자와, 근거가 보이는 종합 점수.
const ymLabel = (ym) => `${String(ym).slice(2, 4)}.${String(ym).slice(4, 6)}`;
const signColor = (v) => (v > 0 ? PALETTE.up : v < 0 ? PALETTE.down : PALETTE.textPrimary);
const scoreColor = (v) => (v == null ? PALETTE.textMuted : v >= 65 ? '#1D4ED8' : v >= 45 ? PALETTE.textPrimary : '#B23A2E');

// 열마다 "좋은 쪽"(큰 값/작은 값) — 값이 있는 대상이 2개 이상일 때 가장 좋은 칸을 굵게.
const METRIC_COLS = [
  { key: 'score', label: '종합 점수', get: (m) => m?.score?.score, better: 'high', fmt: (v) => `${v.toFixed(1)}점` }, // v320: 위 1위 요약 줄과 같은 소수 첫째 자리
  { key: 'cagr', label: '연평균 상승률', get: (m) => m?.cagr?.cagr, better: 'high', fmt: fmtPct, signed: true, tip: '처음→마지막 구간 사이를 해마다 같은 비율로 올랐다고 볼 때의 연 상승률(1년 미만이면 -)' },
  { key: 'excess', label: '구 평균 대비(연)', get: (m) => m?.excess?.excess, better: 'high', fmt: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%p`, signed: true, optional: true, tip: '단지 연평균 상승률 − 소속 구 평균 연평균 상승률. 둘 다 값이 있는 같은 구간만 비교(1년 이상)' },
  { key: 'chg', label: '기간 등락률', get: (m) => m?.cagr?.changePct, better: 'high', fmt: fmtPct, signed: true },
  { key: 'mdd', label: '최대 낙폭', get: (m) => m?.drawdown?.mdd, better: 'high', fmt: fmtPct, signed: true, tip: '기간 중 그때까지의 최고 구간 대비 가장 크게 떨어진 비율' },
  { key: 'fromPeak', label: '고점 대비 현재', get: (m) => m?.drawdown?.fromPeakNow, better: 'high', fmt: fmtPct, signed: true },
  { key: 'drop', label: '21~23 하락기 낙폭', get: (m) => (m?.downturn?.covered ? m.downturn.drop : null), better: 'high', fmt: fmtPct, signed: true, tip: '2021.01~2022.06 최고 구간 → 그 뒤 2023.12까지 최저 구간. 0에 가까울수록 잘 버텼다' },
  { key: 'rec', label: '회복률', get: (m) => (m?.downturn?.covered ? m.downturn.recovery : null), better: 'high', fmt: (v) => `${v.toFixed(0)}%`, tip: '(지금 − 하락기 저점) ÷ (고점 − 저점). 전고점을 넘었으면 "회복 · 전고점 +N%"로 보여요' },
  { key: 'vol', label: '변동성(연)', get: (m) => m?.volatility, better: 'low', fmt: (v) => `${v.toFixed(1)}%`, tip: '이웃한 구간 등락률의 표준편차를 1년 단위로 환산. 낮을수록 안정적' },
  { key: 'volm', label: '거래량 변화', get: (m) => m?.volume?.changePct, better: 'high', fmt: fmtPct, signed: true },
  { key: 'jr', label: '전세가율', get: (m) => m?.jeonseRatio, better: 'high', fmt: (v) => `${v.toFixed(0)}%`, tip: '최근 12개월 같은 평형대 전세 평당 보증금 평균 ÷ 매매 평당가 평균' },
];

function InvestMetrics({ seriesList, periodLabel, periodKey, areaLabel, loading, completeYm, onPick10y }) {
  const [openIdx, setOpenIdx] = useState(null);
  const list = seriesList.filter((s) => !s.unsupported);
  if (!list.length) return null;
  const cols = METRIC_COLS.filter((c) => !c.optional || list.some((s) => Number.isFinite(c.get(s.metrics))));
  const best = {};
  METRIC_COLS.forEach((c) => {
    const vals = list.map((s) => c.get(s.metrics)).filter((v) => Number.isFinite(v));
    if (vals.length < 2 || vals.every((v) => v === vals[0])) return; // 모두 같으면 강조하지 않는다
    best[c.key] = c.better === 'low' ? Math.min(...vals) : Math.max(...vals);
  });
  const anyDownturn = list.some((s) => s.metrics?.downturn?.covered);
  const scored = list.map((s, i) => ({ s, i, v: s.metrics?.score?.score })).filter((x) => Number.isFinite(x.v)).sort((a, b) => b.v - a.v);
  const leader = scored.length >= 2 ? scored[0] : null;
  const leadsIn = leader ? METRIC_COLS.filter((c) => c.key !== 'score' && best[c.key] != null && c.get(leader.s.metrics) === best[c.key]).map((c) => c.label) : [];

  // 연도별 거래량(같은 평형대) 막대
  const years = [...new Set(list.flatMap((s) => (s.metrics?.volume?.yearly || []).map((y) => y.year)))].sort();
  const volData = years.map((y) => {
    const row = { y: `${y.slice(2)}년` };
    list.forEach((s) => { row[s.label] = (s.metrics?.volume?.yearly || []).find((x) => x.year === y)?.n ?? 0; });
    return row;
  });
  const colorOf = (s) => LINE_COLORS[seriesList.indexOf(s) % LINE_COLORS.length];
  const th = { padding: '6px 5px', whiteSpace: 'nowrap', fontWeight: 700 };
  const td = { padding: '6px 5px', whiteSpace: 'nowrap' };

  return (
    <div data-invest-metrics="1" style={{ marginTop: 18 }}>
      <h3 style={{ fontSize: 14, fontWeight: 800, margin: '0 0 4px', color: PALETTE.textPrimary }}>장기 투자 지표 · 종합 점수</h3>
      <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: '0 0 8px', lineHeight: 1.55 }}>
        위 그래프와 같은 자료({areaLabel} · {periodLabel} · 구간 평균 평당가)로 계산했어요. 같은 단지라도 그 구간에 어떤 층·동이 팔렸는지에 따라 값이 흔들려서,
        거래가 적은 단지는 낙폭·변동성이 크게 보일 수 있어요(5·10년 분기 보기가 더 안정적). 거래량은 신고가 끝난 {ymLabel(completeYm)}까지 최근 12개월 vs 그 앞 12개월이에요.
      </p>
      {!anyDownturn && (
        <div style={{ fontSize: 12, background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, borderRadius: 8, padding: '8px 10px', marginBottom: 10 }}>
          2021~23 하락기 방어력·회복률은 2021년 1월부터 자료가 있어야 계산돼요{periodKey !== '10y' ? ' — ' : '.'}
          {periodKey !== '10y' && (
            <button type="button" data-invest-10y="1" onClick={onPick10y} style={{ border: 'none', background: 'none', color: PALETTE.accent, fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 12 }}>
              10년으로 보기
            </button>
          )}
          {periodKey !== '10y' && ' (그전까지 방어 점수는 기간 최대 낙폭으로 대신해요)'}
        </div>
      )}
      {leader && (
        <div data-invest-leader="1" style={{ fontSize: 12.5, marginBottom: 10, lineHeight: 1.6 }}>
          종합 점수 1위는 <b style={{ color: colorOf(leader.s) }}>{leader.s.label}</b> {leader.v.toFixed(1)}점
          {scored[1] && <> (2위 {scored[1].s.label} {scored[1].v.toFixed(1)}점)</>}
          {leadsIn.length > 0 && <> · 앞선 항목: {leadsIn.join(', ')}</>}
          <span style={{ color: PALETTE.textMuted }}> — 과거 실거래 기준이라 앞으로의 수익을 보장하지 않아요.</span>
        </div>
      )}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ color: PALETTE.textMuted, textAlign: 'left' }}>
              <th style={th}>대상</th>
              {cols.map((c) => <th key={c.key} style={th} title={c.tip}>{c.label}{c.tip ? ' ⓘ' : ''}</th>)}
            </tr>
          </thead>
          <tbody>
            {list.map((s, i) => {
              const m = s.metrics;
              return (
                <tr key={s.label} data-invest-row={s.label} style={{ borderTop: `1px solid ${PALETTE.border}` }}>
                  <td style={{ ...td, color: colorOf(s), fontWeight: 700 }}>{s.label}</td>
                  {cols.map((c) => {
                    const v = c.get(m);
                    const has = Number.isFinite(v);
                    const isBest = has && best[c.key] != null && v === best[c.key];
                    let title;
                    if (c.key === 'mdd' && m?.drawdown?.mdd < 0) title = `${bucketLabel(m.drawdown.peakBucket)} → ${bucketLabel(m.drawdown.troughBucket)}`;
                    if (c.key === 'fromPeak' && m?.drawdown?.topBucket) title = `기간 최고 ${bucketLabel(m.drawdown.topBucket)}`;
                    if (c.key === 'drop' && m?.downturn?.covered) title = m.downturn.troughBucket ? `고점 ${bucketLabel(m.downturn.peakBucket)} → 저점 ${bucketLabel(m.downturn.troughBucket)}` : `고점 ${bucketLabel(m.downturn.peakBucket)} 뒤로 더 낮은 구간이 없어요`;
                    // v320: 구 평균은 구간마다 팔린 단지 구성이 달라(하락기엔 싼 단지 거래가 줄어) 낙폭이 실제보다 작게 보일 수 있다
                    if ((c.key === 'drop' || c.key === 'mdd') && s.kind === 'region' && title) title += ' · 구 평균은 그 구간에 팔린 단지 구성이 달라 낙폭이 단지보다 작게 보일 수 있어요';
                    if (c.key === 'volm' && m?.volume) title = `최근 12개월 ${m.volume.recent}건 · 그 앞 12개월 ${m.volume.prev}건`;
                    if (c.key === 'volm' && m?.volume?.gaps) title = `비교하는 24개월 중 ${m.volume.gaps}개월 자료를 받지 못해 변화율을 내지 않았어요(점수에서도 뺌)`;
                    if (c.key === 'jr' && s.jr) title = `매매 ${s.jr.nSale}건 · 전세 ${s.jr.nJeonse}건`;
                    if (c.key === 'excess' && m?.excess) title = `${s.benchLabel} 대비 · ${bucketLabel(m.excess.fromBucket)} → ${bucketLabel(m.excess.toBucket)} · 단지 ${fmtPct(m.excess.mine)} / 구 ${fmtPct(m.excess.base)} (연)`;
                    if (c.key === 'cagr' && m?.cagr?.firstBucket) title = `${bucketLabel(m.cagr.firstBucket)} → ${bucketLabel(m.cagr.lastBucket)} (${m.cagr.years.toFixed(1)}년)`;
                    let text = has ? c.fmt(v) : '-';
                    if (!m) text = loading ? '…' : '-';
                    if (c.key === 'jr' && !has && s.jrLoading) text = '…';
                    if (c.key === 'rec' && m?.downturn?.covered && m.downturn.recovery == null) text = '하락 없음';
                    // v320: 회복률 370%처럼 읽기 어려운 값 → 전고점을 넘었으면 "회복 · 전고점 +N%"(지금 ÷ 하락기 고점 − 1)
                    if (c.key === 'rec' && has && m?.downturn?.peakValue > 0 && m.downturn.troughValue != null) {
                      const { peakValue: pk, troughValue: tr } = m.downturn;
                      const now = tr + (v / 100) * (pk - tr);
                      const overPk = (now / pk - 1) * 100;
                      if (v >= 100) text = `회복 · 전고점 +${overPk.toFixed(0)}%`;
                      title = `하락기 고점 ${bucketLabel(m.downturn.peakBucket)} → 저점 ${bucketLabel(m.downturn.troughBucket)} · 회복률 ${v.toFixed(0)}% · 지금은 전고점 ${overPk >= 0 ? '+' : ''}${overPk.toFixed(1)}%`;
                    }
                    if (c.key === 'volm' && m?.volume && !has) text = m.volume.gaps ? '자료 부족' : `${m.volume.recent}건`;
                    if (c.key === 'excess' && !has && s.kind === 'region' && m) text = '기준';
                    if (c.key === 'score') {
                      return (
                        <td key={c.key} style={td}>
                          <button
                            type="button" data-invest-score={s.label} onClick={() => setOpenIdx(openIdx === i ? null : i)}
                            style={{ border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, borderRadius: 6, padding: '2px 7px', cursor: 'pointer', fontSize: 12, fontWeight: 800, color: scoreColor(v) }}
                            title="눌러서 점수 근거 보기"
                          >
                            {has ? c.fmt(v) : (m ? '근거 부족' : text)} ▾
                          </button>
                        </td>
                      );
                    }
                    return (
                      <td key={c.key} title={title} style={{ ...td, color: has && c.signed ? signColor(v) : PALETTE.textPrimary, fontWeight: isBest ? 800 : 400, textDecoration: isBest ? 'underline' : 'none', textUnderlineOffset: 3 }}>
                        {text}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 4 }}>밑줄 굵은 글씨 = 비교 대상 중 가장 좋은 값. 칸에 마우스를 올리면 시점·건수가 보여요.</div>

      {openIdx != null && list[openIdx] && <ScoreBreakdown s={list[openIdx]} color={colorOf(list[openIdx])} />}

      <YearlyReturnsTable list={list} colorOf={colorOf} areaLabel={areaLabel} />
      <EntryYearTable list={list} colorOf={colorOf} areaLabel={areaLabel} />

      {volData.length > 1 && (
        <>
          <h4 style={{ fontSize: 12.5, fontWeight: 700, margin: '14px 0 6px', color: PALETTE.textPrimary }}>연도별 거래량 ({areaLabel})</h4>
          <div style={{ width: '100%', height: 180 }}>
            <ResponsiveContainer>
              <BarChart data={volData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={PALETTE.border} vertical={false} />
                <XAxis dataKey="y" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} />
                <YAxis stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={44} />
                <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }} formatter={(v, n) => [`${Number(v).toLocaleString()}건`, n]} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {list.map((s) => <Bar key={s.label} dataKey={s.label} fill={colorOf(s)} radius={[3, 3, 0, 0]} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>올해는 아직 진행 중이고 최근 한 달은 신고가 덜 끝나 적게 보여요.</div>
        </>
      )}
    </div>
  );
}

// v322: 연도별 상승률 — 해마다 그해 평균 평당가가 전년보다 몇 % 올랐나(lib yearlyReturns).
// 꾸준히 오른 곳인지, 한두 해에 몰려 오른 곳인지 보는 표. 그해 거래가 적으면(지역 20건·단지 3건 미만) 빈칸.
function YearlyReturnsTable({ list, colorOf, areaLabel }) {
  const thisYear = String(new Date().getFullYear());
  const rows = [];
  list.forEach((s) => {
    const yr = yearlyReturns(s.series, { minN: s.kind === 'region' ? 20 : 3, partialYear: thisYear });
    rows.push({ s, key: s.label, label: s.label, yr, map: new Map(yr.map((r) => [r.year, r])), sum: yearlySummary(yr) });
    // v323: 구는 바로 아래에 "같은 단지 기준"(단지별 전년 대비의 중간값) 줄을 붙인다
    if (s.sameYearly && s.sameYearly.some((r) => Number.isFinite(r.chg))) {
      const sy = s.sameYearly;
      rows.push({ s, key: `${s.label}|same`, label: '└ 같은 단지 기준', same: true, yr: sy, map: new Map(sy.map((r) => [r.year, r])), sum: yearlySummary(sy) });
    }
  });
  const years = [...new Set(rows.flatMap((r) => r.yr.filter((x) => Number.isFinite(x.chg)).map((x) => x.year)))].sort();
  if (years.length < 2) return null;
  // 해마다 가장 많이 오른 대상(값 있는 대상 2개 이상일 때만, "같은 단지 기준" 줄은 비교에서 뺌)
  const bestOf = {};
  years.forEach((y) => {
    const vals = rows.filter((r) => !r.same).map((r) => r.map.get(y)?.chg).filter((v) => Number.isFinite(v));
    if (vals.length >= 2 && !vals.every((v) => v === vals[0])) bestOf[y] = Math.max(...vals);
  });
  const cellBg = (v) => {
    if (!Number.isFinite(v)) return 'transparent';
    const a = Math.min(Math.abs(v) / 20, 1) * 0.28 + 0.04;
    return v > 0 ? `rgba(220,38,38,${a.toFixed(3)})` : v < 0 ? `rgba(37,99,235,${a.toFixed(3)})` : 'transparent';
  };
  const th = { padding: '6px 5px', whiteSpace: 'nowrap', fontWeight: 700 };
  const td = { padding: '6px 5px', whiteSpace: 'nowrap', textAlign: 'right' };
  return (
    <div data-yearly-returns="1" style={{ marginTop: 16 }}>
      <h4 style={{ fontSize: 12.5, fontWeight: 700, margin: '0 0 4px', color: PALETTE.textPrimary }}>연도별 상승률 ({areaLabel} · 그해 평균 평당가의 전년 대비)</h4>
      <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '0 0 6px', lineHeight: 1.5 }}>
        꾸준히 오른 곳인지, 한두 해에 몰려 오른 곳인지 볼 수 있어요. 그해 거래가 적으면(구 20건·단지 3건 미만) 빈칸이에요. {thisYear}년은 아직 진행 중이라 요약에서 뺐어요.
        구 평균은 그해 어떤 단지가 많이 팔렸나에 따라 흔들려서, 구 아래에 <b>같은 단지 기준</b>(단지마다 전년 대비 등락률의 중간값)을 함께 보여요.
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ color: PALETTE.textMuted, textAlign: 'left' }}>
              <th style={th}>대상</th>
              {years.map((y) => <th key={y} style={{ ...th, textAlign: 'right' }}>{y.slice(2)}년{y === thisYear ? '*' : ''}</th>)}
              <th style={{ ...th, textAlign: 'right' }} title="전년보다 오른 해 / 비교한 해(진행 중인 해 제외)">오른 해</th>
              <th style={th}>최고 · 최저 해</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, key, label, same, map, sum }) => (
              <tr key={key} data-yearly-row={key} style={{ borderTop: same ? 'none' : `1px solid ${PALETTE.border}` }}>
                <td
                  style={{ ...td, textAlign: 'left', color: same ? PALETTE.textMuted : colorOf(s), fontWeight: same ? 500 : 700, fontSize: same ? 11.5 : 12 }}
                  title={same ? '두 해 모두 거래가 3건 이상인 단지마다 전년 대비 등락률을 구해 그 중간값. 그해 어떤 단지가 많이 팔렸나에 덜 흔들려요' : undefined}
                >
                  {label}{same ? ' ⓘ' : ''}
                </td>
                {years.map((y) => {
                  const r = map.get(y);
                  const v = r?.chg;
                  const has = Number.isFinite(v);
                  const isBest = has && !same && bestOf[y] === v;
                  let title = r && r.avg != null ? `${y}년 평균 평당 ${(r.avg / 10000).toFixed(2)}억 · 거래 ${r.n.toLocaleString()}건${r.partial ? ' · 진행 중' : ''}` : '그해 거래가 적거나 전년 자료가 없어요';
                  if (same) title = r ? `${y - 1}·${y}년 모두 3건 이상 거래된 단지 ${r.nComplex}곳의 중간값 · 오른 단지 ${r.up}곳${r.partial ? ' · 진행 중' : ''}${has ? '' : ' (5곳 미만이라 빈칸)'}` : '비교할 단지가 없어요';
                  return (
                    <td
                      key={y}
                      title={title}
                      style={{ ...td, background: cellBg(v), color: has ? signColor(v) : PALETTE.textMuted, fontWeight: isBest ? 800 : 400, textDecoration: isBest ? 'underline' : 'none', textUnderlineOffset: 3, fontStyle: r?.partial ? 'italic' : 'normal' }}
                    >
                      {has ? fmtPct(v) : '-'}
                    </td>
                  );
                })}
                <td style={td}>{sum ? `${sum.up}/${sum.total}` : '-'}</td>
                <td style={{ ...td, textAlign: 'left', fontSize: 11.5 }}>
                  {sum ? (
                    <>
                      <span style={{ color: signColor(sum.best.chg) }}>{sum.best.year.slice(2)}년 {fmtPct(sum.best.chg)}</span>
                      {' · '}
                      <span style={{ color: signColor(sum.worst.chg) }}>{sum.worst.year.slice(2)}년 {fmtPct(sum.worst.chg)}</span>
                    </>
                  ) : '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 4 }}>밑줄 굵은 글씨 = 그해 가장 많이 오른 곳 · *표시는 진행 중인 해. 칸에 마우스를 올리면 그해 평균과 거래 수가 보여요.</div>
    </div>
  );
}

// v324: 매수 연도별 지금까지 수익률 — "그해 평균가에 샀다면 지금(마지막 해 평균)까지 연 몇 %"를 대상끼리 나란히.
// 언제 샀느냐(시점)를 바꿔도 같은 대상이 앞서는지 보는 표. 값은 연도별 상승률 표와 같은 그해 평균(lib entryYearReturns).
function EntryYearTable({ list, colorOf, areaLabel }) {
  const thisYear = String(new Date().getFullYear());
  const cols = list.map((s) => {
    const yr = yearlyReturns(s.series, { minN: s.kind === 'region' ? 20 : 3, partialYear: thisYear });
    const e = entryYearReturns(yr);
    return { s, e, map: new Map(e.rows.map((r) => [r.year, r])) };
  }).filter((c) => c.e.rows.length);
  if (cols.length < 1) return null;
  const years = [...new Set(cols.flatMap((c) => c.e.rows.map((r) => r.year)))].sort();
  if (years.length < 2) return null;
  const toYears = [...new Set(cols.map((c) => c.e.toYear))];
  // 매수 연도마다 연평균이 가장 높은 대상(2개 이상 값이 있을 때)
  const winners = {};
  years.forEach((y) => {
    const vals = cols.map((c) => ({ c, v: c.map.get(y)?.cagr })).filter((x) => Number.isFinite(x.v));
    if (vals.length >= 2) winners[y] = vals.reduce((a, b) => (b.v > a.v ? b : a)).c.s.label;
  });
  const winCount = {};
  Object.values(winners).forEach((l) => { winCount[l] = (winCount[l] || 0) + 1; });
  const compared = Object.keys(winners).length;
  const top = Object.entries(winCount).sort((a, b) => b[1] - a[1])[0];
  const th = { padding: '6px 5px', whiteSpace: 'nowrap', fontWeight: 700, textAlign: 'right' };
  const td = { padding: '6px 5px', whiteSpace: 'nowrap', textAlign: 'right' };
  return (
    <div data-entry-years="1" style={{ marginTop: 16 }}>
      <h4 style={{ fontSize: 12.5, fontWeight: 700, margin: '0 0 4px', color: PALETTE.textPrimary }}>매수 연도별 지금까지 수익률 ({areaLabel})</h4>
      <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '0 0 6px', lineHeight: 1.5 }}>
        그해 평균 평당가에 샀다면 {toYears.length === 1 ? `${toYears[0].slice(2)}년` : '마지막 해'} 평균까지 연 몇 %였는지예요(괄호는 누적). 언제 샀느냐를 바꿔도 같은 곳이 앞서는지 볼 수 있어요.
        {toYears.includes(thisYear) ? ` ${thisYear}년은 진행 중인 해의 평균이에요.` : ''} 세금·수수료·대출 이자는 빠져 있어요.
      </p>
      {top && compared >= 2 && (
        <div data-entry-summary="1" style={{ fontSize: 12.5, marginBottom: 6 }}>
          매수 연도 {compared}개 중 <b>{top[0]}</b>이(가) {top[1]}번 가장 높았어요.
        </div>
      )}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ color: PALETTE.textMuted }}>
              <th style={{ ...th, textAlign: 'left' }}>매수 연도</th>
              {cols.map((c) => <th key={c.s.label} style={{ ...th, color: colorOf(c.s) }}>{c.s.label}{toYears.length > 1 ? ` (→${c.e.toYear.slice(2)}년)` : ''}</th>)}
            </tr>
          </thead>
          <tbody>
            {years.map((y) => (
              <tr key={y} data-entry-row={y} style={{ borderTop: `1px solid ${PALETTE.border}` }}>
                <td style={{ ...td, textAlign: 'left', fontWeight: 700 }}>{y.slice(2)}년</td>
                {cols.map((c) => {
                  const r = c.map.get(y);
                  const has = r && Number.isFinite(r.cagr);
                  const win = winners[y] === c.s.label;
                  return (
                    <td
                      key={c.s.label}
                      title={has ? `${y}년 → ${c.e.toYear}년 (${r.years}년) · 누적 ${fmtPct(r.total)} · 연 ${fmtPct(r.cagr)}` : '그해 평균이 없어요'}
                      style={{ ...td, color: has ? signColor(r.cagr) : PALETTE.textMuted, fontWeight: win ? 800 : 400, textDecoration: win ? 'underline' : 'none', textUnderlineOffset: 3 }}
                    >
                      {has ? <>연 {fmtPct(r.cagr)} <span style={{ fontSize: 10.5, color: PALETTE.textMuted }}>({fmtPct(r.total)})</span></> : '-'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 4 }}>밑줄 굵은 글씨 = 그해 샀을 때 연평균이 가장 높은 곳. 과거 실거래 평균 기준이라 앞으로의 수익을 보장하지 않아요.</div>
    </div>
  );
}

// 점수 근거: 항목마다 값 → 점수(0~100) × 비중 = 기여. 기준 구간도 함께 보여 준다.
function ScoreBreakdown({ s, color }) {
  const sc = s.metrics?.score;
  if (!sc) return null;
  const m = s.metrics;
  const noteOf = (k) => {
    if (k === 'defense') return m.defenseFrom === 'mdd' ? '하락기 자료가 없어 기간 최대 낙폭으로 대신' : '2021~23 하락기 낙폭';
    if (k === 'recovery' && m.downturn?.covered && m.downturn.recovery == null) return '하락기에 떨어지지 않아 뺌(방어 점수에 이미 반영)';
    return '';
  };
  return (
    <div data-invest-breakdown={s.label} style={{ marginTop: 10, border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: '10px 12px', background: PALETTE.panelAlt }}>
      <div style={{ fontSize: 12.5, fontWeight: 800, marginBottom: 6 }}>
        <span style={{ color }}>{s.label}</span> 종합 점수 {sc.score != null ? `${sc.score.toFixed(1)}점` : '— 근거 부족'}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
          <thead>
            <tr style={{ color: PALETTE.textMuted, textAlign: 'left' }}>
              <th style={{ padding: '4px' }}>항목</th><th style={{ padding: '4px' }}>값</th><th style={{ padding: '4px' }}>기준(0점 → 100점)</th>
              <th style={{ padding: '4px' }}>점수</th><th style={{ padding: '4px' }}>비중</th><th style={{ padding: '4px' }}>기여</th>
            </tr>
          </thead>
          <tbody>
            {SCORE_RULES.map((r) => {
              const p = sc.parts.find((x) => x.key === r.key);
              return (
                <tr key={r.key} style={{ borderTop: `1px solid ${PALETTE.border}`, color: p ? PALETTE.textPrimary : PALETTE.textMuted }}>
                  <td style={{ padding: '4px' }}>{r.label}{noteOf(r.key) && <div style={{ fontSize: 10, color: PALETTE.textMuted }}>{noteOf(r.key)}</div>}</td>
                  <td style={{ padding: '4px' }}>{p ? `${p.value > 0 && r.key !== 'jeonse' && r.key !== 'recovery' && r.key !== 'stability' ? '+' : ''}${p.value.toFixed(1)}%` : '자료 없음'}</td>
                  <td style={{ padding: '4px', whiteSpace: 'nowrap' }}>{r.lo}% → {r.hi}%</td>
                  <td style={{ padding: '4px', minWidth: 90 }}>
                    {p ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <div style={{ width: 50, height: 6, background: PALETTE.border, borderRadius: 3 }}>
                          <div style={{ width: `${p.points}%`, height: 6, background: color, borderRadius: 3 }} />
                        </div>
                        {p.points.toFixed(0)}
                      </div>
                    ) : '-'}
                  </td>
                  <td style={{ padding: '4px' }}>{p ? `${p.share.toFixed(0)}%` : `(${r.weight}%)`}</td>
                  <td style={{ padding: '4px', fontWeight: 700 }}>{p ? p.contrib.toFixed(1) : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 6, lineHeight: 1.5 }}>
        점수 = Σ(항목 점수 × 비중). 기준 구간은 비교 대상끼리의 순위가 아니라 고정값이라 하나만 봐도 같은 점수예요. 자료가 없는 항목은 빼고 남은 비중으로 다시 나눠요
        {sc.missing.length > 0 && ` (빠진 항목: ${sc.missing.join(', ')})`}. 항목이 {MIN_SCORE_PARTS}개 미만이면 점수를 내지 않아요.
        전세가율은 높을수록 실수요 받침이 크고 갭이 작다는 뜻으로 가점이지만, 80%를 넘으면 깡통전세 위험도 함께 커져요.
      </div>
    </div>
  );
}
