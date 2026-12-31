import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { X } from 'lucide-react';
import LongCompare from './LongCompare';
import MarketCompare from './MarketCompare';
import PeriodBar from './PeriodBar';
import RedevCompare from './RedevCompare';
import { jeonseRatio } from '../lib/jeonse-ratio';
import { pyeongMedians } from '../lib/peer-compare';
import { REGION_GROUPS, SIDO_AGGREGATES } from '../lib/regions';
import { withNewName } from '../lib/region-rename';
import {
  PALETTE, LINE_COLORS, fmtPct, fmtArea, fmtManwon, fmtWon, labelFor,
} from '../lib/ui-helpers';

// 비교분석 탭. app/page.jsx 안에 있던 viewMode === 'compare' 블록을 그대로 옮긴 것으로,
// 로직은 바꾸지 않았다.
export default function CompareTab({
  pinnedComplexes, setPinnedComplexes, complexCompare, setSelectedApt, isRent,
  comparePickerValue, addRegionAndFetch, status,
  compareAKey, setCompareAKey, compareBKey, setCompareBKey, compareCKey, setCompareCKey,
  compareOptions, compareAResult, compareBResult, compareCResult,
  compareChartData, compareBarData, compareResultsList,
  styles,
  // v307: 시장분석 탭에 있던 단지 비교·지역 비교를 이 탭으로 옮겼다.
  compareSection = 'basket', setCompareSection = null,
  selected = [], removeRegion = null, advancedAnalytics = null, periodInfo = null, setAnaRange = null,
  starredApts = [], compareSeed = 0,
}) {
  // 비교함 단지의 전세가율(v189): 단지가 속한 구마다 최근 6개월 매매·전월세를 받아(서버가 저장해 둔다) 단지별로 계산한다.
  // v308: 비교함 장기 비교에 단지가 속한 구 평균도 함께 넣을지(단지가 지역보다 더 올랐는지 = 초과 성과를 바로 보게).
  // 첫 렌더는 서버와 같게 true로 두고, 마운트 뒤에 저장값을 읽는다(하이드레이션 안전). 저장은 사용자가 바꿀 때만.
  const [withRegions, setWithRegionsState] = useState(true);
  useEffect(() => {
    try { if (window.localStorage.getItem('apt-dashboard-compare-with-regions') === '0') setWithRegionsState(false); } catch (e) { /* 무시 */ }
  }, []);
  const setWithRegions = (v) => {
    setWithRegionsState(v);
    try { window.localStorage.setItem('apt-dashboard-compare-with-regions', v ? '1' : '0'); } catch (e) { /* 저장 못 해도 괜찮다 */ }
  };
  const pinnedKey = pinnedComplexes.map((p) => `${p.regionCode}|${p.dong}|${p.apt}`).join(',');
  const [ratioByKey, setRatioByKey] = useState({});
  useEffect(() => {
    const codes = [...new Set(pinnedComplexes.map((p) => p.regionCode))].filter((c) => c && !/000$/.test(String(c)));
    if (!codes.length) return undefined;
    const d = new Date();
    const end = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
    const s = new Date(d.getFullYear(), d.getMonth() - 5, 1);
    const start = `${s.getFullYear()}${String(s.getMonth() + 1).padStart(2, '0')}`;
    const rowsOf = (json, code) => (json?.months || []).flatMap((ym) => json?.data?.[`${code}_${ym}`] || []);
    let cancelled = false;
    Promise.all(codes.map((code) => Promise.all([
      fetch(`/api/trades?codes=${code}&start=${start}&end=${end}`).then((r) => r.json()),
      fetch(`/api/rents?codes=${code}&start=${start}&end=${end}`).then((r) => r.json()),
    ]).then(([t, r]) => [code, rowsOf(t, code), rowsOf(r, code)]).catch(() => [code, [], []])))
      .then((results) => {
        if (cancelled) return;
        const out = {};
        pinnedComplexes.forEach((p) => {
          const hit = results.find(([code]) => code === p.regionCode);
          if (!hit) return;
          const same = (x) => x.apt === p.apt && x.dong === p.dong;
          // v198: 같은 6개월 데이터로 34평(공급 33~35평) 매매·전세 중간값과 갭도 같이 낸다 — 평형이 섞인 "최근가" 대신 같은 평형끼리 비교.
          out[`${p.regionCode}|${p.dong}|${p.apt}`] = { ...jeonseRatio(hit[1].filter(same), hit[2].filter(same)), p34: pyeongMedians(hit[1].filter(same), hit[2].filter(same)) };
        });
        setRatioByKey(out);
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinnedKey]);
  // 34평 칸마다 담은 단지 중 가장 낮은 값(값이 있는 단지가 2개 이상일 때만 강조한다).
  const min34 = { count: {} };
  ['sale', 'jeonse', 'gap'].forEach((f) => {
    const vals = pinnedComplexes.map((p) => ratioByKey[`${p.regionCode}|${p.dong}|${p.apt}`]?.p34?.[f]).filter((v) => v != null);
    min34[f] = vals.length ? Math.min(...vals) : null;
    min34.count[f] = vals.length;
  });

  const regionPicker = (
    <select
      value={comparePickerValue}
      onChange={(e) => addRegionAndFetch(e.target.value)}
      style={{ ...styles.select, fontSize: 13 }}
    >
      <option value="">시/도 - 시/군/구 선택</option>
      {REGION_GROUPS.map((g) => {
        const agg = SIDO_AGGREGATES.find((a) => a.sido === g.sido);
        return (
          <optgroup key={g.sido} label={g.sido}>
            {agg && <option key={agg.code} value={agg.code}>{agg.name}</option>}
            {g.items.map((it) => (
              <option key={it.code} value={it.code}>{withNewName(it.code, it.name)}</option>
            ))}
          </optgroup>
        );
      })}
    </select>
  );
  const section = ['basket', 'complexes', 'regions', 'redev'].includes(compareSection) ? compareSection : 'basket';

  return (
    <div style={{ padding: '20px 20px 0' }}>
      {/* v307: 비교분석 안의 보기 전환 */}
      <div data-compare-sections="1" className="no-print" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {[['basket', '📌 비교함·장기 추이'], ['complexes', '🏢 단지 비교'], ['regions', '🗺️ 지역 비교'], ['redev', '🏚️ 재개발 vs 아파트']].map(([k, l]) => (
          <button
            key={k} type="button" data-compare-section={k}
            onClick={() => setCompareSection && setCompareSection(k)}
            style={{
              padding: '7px 13px', borderRadius: 999, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
              border: `1px solid ${section === k ? PALETTE.accent : PALETTE.border}`,
              background: section === k ? PALETTE.accent : PALETTE.panel, color: section === k ? '#fff' : PALETTE.textPrimary,
            }}
          >
            {l}
          </button>
        ))}
      </div>
      {section === 'redev' && <RedevCompare selected={selected} styles={styles} />}
      {section !== 'basket' && section !== 'redev' && advancedAnalytics && (
        <>
          <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card no-print">
            <label style={styles.label}>비교할 지역 추가</label>
            <div style={{ maxWidth: 320 }}>{regionPicker}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
              {selected.map((code) => (
                <span key={code} style={styles.chip}>
                  {labelFor(code)}
                  {removeRegion && <X size={11} style={{ cursor: 'pointer' }} onClick={() => removeRegion(code)} />}
                </span>
              ))}
              {selected.length === 0 && (
                <span style={{ fontSize: 12, color: PALETTE.textMuted }}>선택된 지역이 없어요. 위에서 지역을 추가해보세요.</span>
              )}
            </div>
            {status === 'loading' && <p style={{ fontSize: 11.5, color: PALETTE.textMuted, marginTop: 8 }}>불러오는 중...</p>}
          </div>
          {periodInfo && <PeriodBar info={periodInfo} onChange={setAnaRange} styles={styles} summary={`거래 ${advancedAnalytics.tx.length.toLocaleString()}건`} />}
          <div style={{ marginBottom: 12 }}>
            <MarketCompare
              view={section} rows={advancedAnalytics.rows} tx={advancedAnalytics.tx} isRent={isRent}
              selected={selected} pinnedComplexes={pinnedComplexes} setSelectedApt={setSelectedApt} styles={styles}
              starredApts={starredApts} compareSeed={compareSeed}
              periodStart={advancedAnalytics.cutoff} periodMonths={advancedAnalytics.periodMonths || 6}
            />
          </div>
        </>
      )}
      {section === 'basket' && (<>
      {pinnedComplexes.length > 0 && (
        <div style={{ ...styles.card, marginBottom: 16 }} className="ui-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
            <h2 style={{ ...styles.sectionTitle, margin: 0 }}>단지 비교 ({pinnedComplexes.length}/5)</h2>
            <button className="ui-btn" style={{ ...styles.btn, width: 'auto', padding: '5px 10px', fontSize: 11 }} onClick={() => setPinnedComplexes([])}>전체 비우기</button>
          </div>
          <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '4px 0 12px' }}>
            단지 상세 화면의 "📊 단지 비교에 추가"로 담은 단지들이에요. 현재 조회된 실거래 기준이라 평형이 섞여 있을 수 있어요.
            전세가율은 같은 단지의 최근 6개월 전세 평당 보증금 평균 ÷ 매매 평당가 평균이에요(평형 구성이 달라 근사치, 숫자에 마우스를 올리면 건수).
            34평 칸은 최근 6개월 34평(전용 약 84㎡) 거래의 중간값이라 같은 평형끼리 바로 비교돼요. 담은 단지 중 가장 낮은 값은 파란색.
          </p>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={styles.th}>단지</th>
                  <th style={styles.th}>최근가</th>
                  <th style={styles.th}>평당가</th>
                  <th style={styles.th}>변동률</th>
                  <th style={styles.th}>거래량</th>
                  <th style={styles.th}>면적</th>
                  <th style={styles.th}>준공</th>
                  <th style={styles.th}>전세가율</th>
                  <th style={styles.th}>34평 매매</th>
                  <th style={styles.th}>34평 전세</th>
                  <th style={styles.th}>34평 갭</th>
                  <th style={styles.th}></th>
                </tr>
              </thead>
              <tbody>
                {pinnedComplexes.map((p) => {
                  const row = complexCompare.find((c) => c.apt === p.apt && c.dong === p.dong && c.regionCode === p.regionCode);
                  const q = ratioByKey[`${p.regionCode}|${p.dong}|${p.apt}`];
                  const p34 = q?.p34;
                  const cell34 = (v, field, n) => {
                    if (!q) return <td style={styles.td}>…</td>;
                    const isMin = v != null && v === min34[field] && min34.count[field] > 1;
                    return <td style={{ ...styles.td, color: isMin ? PALETTE.down : PALETTE.textPrimary, fontWeight: isMin ? 800 : 500 }} title={n != null ? `최근 6개월 34평 ${n}건` : undefined}>{v != null ? fmtWon(v) : '-'}</td>;
                  };
                  return (
                    <tr key={`${p.regionCode}|${p.dong}|${p.apt}`}>
                      <td style={{ ...styles.td, color: PALETTE.accent, cursor: 'pointer' }} onClick={() => setSelectedApt(p)}>
                        {p.apt}<div style={{ fontSize: 10, color: PALETTE.textMuted }}>{labelFor(p.regionCode)} {p.dong}</div>
                      </td>
                      <td style={styles.td}>{row ? fmtManwon(isRent ? row.deposit : row.amount) : '-'}</td>
                      <td style={styles.td}>{row?.unitPrice != null ? fmtManwon(Math.round(row.unitPrice)) : '-'}</td>
                      <td style={{ ...styles.td, color: row?.change > 0 ? PALETTE.up : row?.change < 0 ? PALETTE.down : PALETTE.textPrimary }}>{row ? fmtPct(row.change) : '-'}</td>
                      <td style={styles.td}>{row ? `${row.count}건` : '조회된 실거래 없음'}</td>
                      <td style={styles.td}>{row?.area != null ? fmtArea(row.area) : '-'}</td>
                      <td style={styles.td}>{row?.buildYear ? `${row.buildYear}년` : '-'}</td>
                      <td style={styles.td} title={q ? `최근 6개월 매매 ${q.nSale}건 · 전세 ${q.nJeonse}건` : '불러오는 중'}>
                        {!q ? '…' : q.ratio != null ? `${q.ratio.toFixed(0)}%` : '-'}
                      </td>
                      {cell34(p34?.sale, 'sale', p34?.nSale)}
                      {cell34(p34?.jeonse, 'jeonse', p34?.nJeonse)}
                      {cell34(p34?.gap, 'gap', p34 ? `매매 ${p34.nSale}·전세 ${p34.nJeonse}` : null)}
                      <td style={styles.td}>
                        <X size={13} style={{ cursor: 'pointer', color: PALETTE.textMuted }} onClick={() => setPinnedComplexes((prev) => prev.filter((x) => !(x.apt === p.apt && x.dong === p.dong && x.regionCode === p.regionCode)))} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {/* 담은 단지들의 1~10년 평당가 추이(v189) — 아래 A/B/C를 다시 고르지 않아도 바로 비교된다.
              v308: 장기 투자 지표·종합 점수가 함께 나오고, 소속 구 평균을 기준선으로 넣을 수 있다. */}
          <div style={{ marginTop: 16 }}>
            <label data-compare-with-regions="1" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', marginBottom: 8 }}>
              <input type="checkbox" checked={withRegions} onChange={(e) => setWithRegions(e.target.checked)} />
              단지가 속한 구 평균도 함께 보기(지역보다 더 올랐는지 비교)
            </label>
            <LongCompare
              isRent={isRent}
              items={[
                ...pinnedComplexes.map((p) => ({ kind: 'apt', apt: p.apt, dong: p.dong, regionCode: p.regionCode, label: p.apt })),
                ...(withRegions
                  ? [...new Set(pinnedComplexes.map((p) => p.regionCode).filter((c) => c && !/000$/.test(String(c))))]
                    .map((code) => ({ kind: 'region', code, label: `${labelFor(code)} 평균` }))
                  : []),
              ]}
            />
          </div>
        </div>
      )}
      <div style={styles.card} className="ui-card">
        <h2 style={styles.sectionTitle}>비교분석</h2>
        <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: '-6px 0 14px' }}>
          지역이나 단지를 최대 3개까지 골라서 {isRent ? '전세보증금' : '매매가'} 평당가 추이를 나란히 비교해요.
          장기 시세 비교 아래의 "장기 투자 지표"에서 연평균 상승률·최대 낙폭·2021~23 하락기 방어력·회복률·변동성·거래량·전세가율과
          근거가 보이는 종합 점수를 함께 볼 수 있어요(점수를 누르면 항목별 계산).
        </p>

        <div style={{ marginBottom: 16 }}>
          <label style={styles.label}>비교할 지역 새로 추가 (여기서 바로 불러옵니다)</label>
          <select
            value={comparePickerValue}
            onChange={(e) => addRegionAndFetch(e.target.value)}
            style={{ ...styles.select, fontSize: 13 }}
          >
            <option value="">시/도 - 시/군/구 선택</option>
            {REGION_GROUPS.map((g) => {
              const agg = SIDO_AGGREGATES.find((a) => a.sido === g.sido);
              return (
                <optgroup key={g.sido} label={g.sido}>
                  {agg && <option key={agg.code} value={agg.code}>{agg.name}</option>}
                  {g.items.map((it) => (
                    <option key={it.code} value={it.code}>{withNewName(it.code, it.name)}</option>
                  ))}
                </optgroup>
              );
            })}
          </select>
          {status === 'loading' && (
            <p style={{ fontSize: 11.5, color: PALETTE.textMuted, marginTop: 4 }}>불러오는 중...</p>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 16 }}>
          {[
            { key: compareAKey, set: setCompareAKey, label: 'A' },
            { key: compareBKey, set: setCompareBKey, label: 'B' },
            { key: compareCKey, set: setCompareCKey, label: 'C' },
          ].map((slot) => (
            <div key={slot.label}>
              <label style={styles.label}>비교 대상 {slot.label}</label>
              <select
                value={slot.key}
                onChange={(e) => slot.set(e.target.value)}
                style={{ ...styles.select, fontSize: 13 }}
              >
                <option value="">선택 안 함</option>
                <optgroup label="지역">
                  {compareOptions.filter((o) => o.kind === 'region').map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </optgroup>
                <optgroup label="단지">
                  {compareOptions.filter((o) => o.kind === 'apt').map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </optgroup>
              </select>
            </div>
          ))}
        </div>

        {compareOptions.length === 0 && (
          <p style={{ fontSize: 12.5, color: PALETTE.textMuted }}>
            위에서 지역을 하나 추가해보세요. 불러온 지역과 그 안의 단지들이 비교 대상 선택지로 나와요.
          </p>
        )}

        {(compareAKey || compareBKey || compareCKey) && (
          <LongCompare
            isRent={isRent}
            items={[compareAKey, compareBKey, compareCKey].map((k) => compareOptions.find((o) => o.value === k)).filter(Boolean)}
          />
        )}

        {(compareAKey || compareBKey || compareCKey) && (
          <>
            <h3 style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px', color: PALETTE.textPrimary }}>조회 기간 비교 (왼쪽 조건 패널의 기간)</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
              {[
                { result: compareAResult, label: 'A' },
                { result: compareBResult, label: 'B' },
                { result: compareCResult, label: 'C' },
              ].map((slot) => (
                <div key={slot.label} style={{ ...styles.card, borderStyle: 'dashed' }}>
                  <div style={styles.kpiLabel}>{slot.result.label || slot.label} · 기간 등락률</div>
                  <div style={{ ...styles.kpiValue, fontSize: 18, color: slot.result.changePct > 0 ? PALETTE.up : slot.result.changePct < 0 ? PALETTE.down : PALETTE.textPrimary }}>
                    {slot.result.label ? fmtPct(slot.result.changePct) : '-'}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ width: '100%', height: 300, marginBottom: 20 }}>
              <ResponsiveContainer>
                <LineChart data={compareChartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={PALETTE.border} vertical={false} />
                  <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} />
                  <YAxis stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={48} />
                  <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                    labelStyle={{ color: PALETTE.textPrimary }} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  {[compareAResult, compareBResult, compareCResult].map((r, i) => (
                    r.label && (
                      <Line key={r.label} type="monotone" dataKey={r.label} stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={2} dot={{ r: 2 }} connectNulls />
                    )
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>

            <h3 style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px', color: PALETTE.textPrimary }}>
              최근 평당가 비교 (만원)
            </h3>
            <div style={{ width: '100%', height: 200, marginBottom: 20 }}>
              <ResponsiveContainer>
                <BarChart data={compareBarData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={PALETTE.border} vertical={false} />
                  <XAxis dataKey="name" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} />
                  <YAxis stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={48} />
                  <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                    labelStyle={{ color: PALETTE.textPrimary }} />
                  <Bar dataKey="평당가" radius={[4, 4, 0, 0]}>
                    {compareBarData.map((_, i) => <Cell key={i} fill={LINE_COLORS[i % LINE_COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <h3 style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px', color: PALETTE.textPrimary }}>
              요약 비교표
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={styles.th}>대상</th>
                    <th style={styles.th}>최근 평당가</th>
                    <th style={styles.th}>기간 등락률</th>
                    <th style={styles.th}>최고가</th>
                    <th style={styles.th}>최저가</th>
                    <th style={styles.th}>평균 전용면적</th>
                    <th style={styles.th}>거래건수</th>
                  </tr>
                </thead>
                <tbody>
                  {compareResultsList.map((r) => (
                    <tr key={r.label}>
                      <td style={styles.td}>{r.label}</td>
                      <td style={styles.td}>{r.latest != null ? fmtWon(r.latest) : '-'}</td>
                      <td style={{ ...styles.td, color: r.changePct > 0 ? PALETTE.up : r.changePct < 0 ? PALETTE.down : PALETTE.textPrimary }}>
                        {fmtPct(r.changePct)}
                      </td>
                      <td style={styles.td}>{fmtManwon(r.max)}</td>
                      <td style={styles.td}>{fmtManwon(r.min)}</td>
                      <td style={styles.td}>{fmtArea(r.avgArea)}</td>
                      <td style={styles.td}>{r.count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      </>)}
    </div>
  );
}
