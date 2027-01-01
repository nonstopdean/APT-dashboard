import React from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
} from 'recharts';
import { X } from 'lucide-react';
import { REGION_GROUPS, SIDO_AGGREGATES } from '../lib/regions';
import { withNewName } from '../lib/region-rename';
import {
  PALETTE, fmtPct, fmtManwon, fmtWon, labelFor, monthLabel,
} from '../lib/ui-helpers';
import TradeReport from './TradeReport';
import PeriodBar from './PeriodBar';
import RegionSearch from './RegionSearch';
import DailyReport from './DailyReport';
import WeeklyMarket from './WeeklyMarket';
import RegionBrief from './RegionBrief';
import CandidateCompare from './CandidateCompare';
import PolicyNews from './PolicyNews';
import PublicSale from './PublicSale'; // v370
import BuyPick from './BuyPick'; // v360: 유료 AI 비서(Assistant.jsx, v358)는 코드만 두고 화면에서 뺐다

// v307: 시장분석센터 한 탭에 12개 보기가 몰려 있던 것을 탭 3개로 나눴다. 단지·지역 비교는 비교분석 탭(CompareTab)으로.
const SECTION_META = {
  pick: { icon: '🎯', title: '매수 추천', desc: '가진 돈과 조건을 넣으면 대출·세금까지 계산해 살 수 있는 지역과 아파트를 점수 순으로 보여 줍니다(지역 선택과 무관, 무료).' }, // v360
  market: { icon: '📈', title: '시장지표', desc: '조회한 지역 실거래로 가격·거래량·모멘텀·신고가·고점 대비 하락폭을 봅니다.' },
  onbid: { icon: '🔨', title: '경·공매', desc: '온비드 공매 물건을 지역별로 보고, 법원 경매 물건을 담아 관리합니다.' }, // v370
  brief: { icon: '📋', title: '지역 리포트', desc: '지역 하나의 지금 분위기(부동산원 주간·월간, 실거래 12개월, 신고가, 규제, 재개발 진행)를 한 장으로 봅니다(지역 선택과 무관).' }, // v316
  candidates: { icon: '🧭', title: '후보 비교', desc: '매수 후보 지역(성남 원도심·경기 규제/비규제·서울 재개발 축·부산, 직접 추가한 지역)을 부동산원 주간·월간, 실거래 거래량·평당가·신고가 비율, 84형 가격, 규제로 한 표에 놓고 봅니다(지역 선택과 무관).' }, // v318
  policy: { icon: '🏛️', title: '정책·대출 소식', desc: '국토부·재정경제부·금융위 보도자료와 성남시 고시공고 중 부동산 관련만 모아 대출·세제·규제·공급·정비로 나눠 봅니다(지역 선택과 무관).' }, // v325
  weekly: { icon: '📰', title: '주간 시황', desc: '한국부동산원 주간 아파트값으로 전국·관심 지역 흐름을 기사처럼 정리합니다(지역 선택과 무관).' }, // v314
  daily: { icon: '🗓️', title: '일일 신고', desc: '매일 새로 공개된 아파트 매매 신고를 봅니다. 수도권이 기본이고, 전국 어느 지역이든 골라 볼 수 있어요.' },
  report: { icon: '🧾', title: '실거래 리포트', desc: '불러온 기간 전체 거래에서 신고가·주요 거래를 블로그 글처럼 정리합니다.' },
};
const METRIC_VIEWS = [['overview', '요약'], ['intensity', '시장강도'], ['compare', '가격비교'], ['momentum', '상승 모멘텀'], ['volume', '거래량'], ['highs', '신고가·하락'], ['distribution', '가격분포'], ['signals', '시장신호']];

// 시장분석 탭들. app/page.jsx 안에 있던 viewMode === 'market' 블록을 옮긴 것.
export default function MarketTab({
  comparePickerValue, addRegionAndFetch, selected, removeRegion, status,
  periodInfo, setAnaRange, advancedAnalytics,
  analyticsView, setAnalyticsView, marketIntensity, ratioKpis,
  setSelectedApt, marketSignals,
  styles,
  isRent = false, pinnedComplexes = [], // v247: 단지·지역 비교용
  starredApts = [], compareSeed = 0, // v293: 관심 단지 → 단지 비교
  allTx = [], // v249: 실거래 리포트(불러온 기간 전체)
  section = 'market', setViewMode = null, onOpenCompare = null, // v307: 탭 분리 — market(시장지표)|daily(일일 신고)|report(실거래 리포트)
}) {
  const meta = SECTION_META[section] || SECTION_META.market;
  // v307: 예전에 한 탭 안의 버튼이던 보기가 남아 있으면(단지·지역 비교 등) 요약으로 돌린다.
  const view = METRIC_VIEWS.some(([k]) => k === analyticsView) ? analyticsView : 'overview';
  return (
    <div style={{ padding: '20px 20px 44px', maxWidth: 1400, margin: '0 auto' }}>
      {/* v307: 시장 관련 탭끼리 바로 오가는 줄(단지·지역 비교는 비교분석 탭으로 옮겼다) */}
      <div data-market-sections="1" className="no-print" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {Object.entries(SECTION_META).map(([k, m]) => (
          <button
            key={k} type="button" data-market-section={k}
            onClick={() => setViewMode && setViewMode(k)}
            style={{
              padding: '7px 13px', borderRadius: 999, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
              border: `1px solid ${section === k ? PALETTE.accent : PALETTE.border}`,
              background: section === k ? PALETTE.accent : PALETTE.panel, color: section === k ? '#fff' : PALETTE.textPrimary,
            }}
          >
            {m.icon} {m.title}
          </button>
        ))}
        {onOpenCompare && (
          <>
            <button type="button" data-market-section="complexes" onClick={() => onOpenCompare('complexes')}
              style={{ padding: '7px 13px', borderRadius: 999, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', border: `1px dashed ${PALETTE.borderStrong}`, background: PALETTE.panel, color: PALETTE.textSecondary }}>
              ⚖️ 단지 비교 →
            </button>
            <button type="button" data-market-section="regions" onClick={() => onOpenCompare('regions')}
              style={{ padding: '7px 13px', borderRadius: 999, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', border: `1px dashed ${PALETTE.borderStrong}`, background: PALETTE.panel, color: PALETTE.textSecondary }}>
              🗺️ 지역 비교 →
            </button>
          </>
        )}
      </div>
      <div style={{ marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 className="dash-title" style={{ ...styles.sectionTitle, fontSize: 26, marginBottom: 5 }}>{meta.title}</h1>
          <p style={{ fontSize: 12, color: PALETTE.textMuted, margin: 0 }}>{meta.desc}</p>
        </div>
        <button className="ui-btn no-print" style={{ ...styles.btn, width: 'auto', padding: '8px 14px', fontSize: 12.5 }} onClick={() => window.print()}>
          📄 PDF로 내보내기
        </button>
      </div>
      {section === 'daily' && (
        <div style={{ marginBottom: 12 }}>
          <DailyReport setSelectedApt={setSelectedApt} styles={styles} />
        </div>
      )}
      {section === 'pick' && <BuyPick styles={styles} onOpenOnbid={setViewMode ? () => { setViewMode('onbid'); window.scrollTo(0, 0); } : null} />}
      {section === 'onbid' && <PublicSale styles={styles} />}
      {section === 'policy' && (
        <div style={{ marginBottom: 12 }}>
          <PolicyNews styles={styles} />
        </div>
      )}
      {section !== 'pick' && section !== 'onbid' && section !== 'daily' && section !== 'brief' && section !== 'candidates' && section !== 'policy' && section !== 'weekly' && (
      <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card no-print">
        <label style={styles.label}>분석할 지역 추가</label>
        <select
          value={comparePickerValue}
          onChange={(e) => addRegionAndFetch(e.target.value)}
          style={{ ...styles.select, fontSize: 13, maxWidth: 320 }}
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
        <div style={{ marginTop: 8 }}><RegionSearch onPick={(h) => addRegionAndFetch(h.code)} placeholder="이름으로 찾아 추가 (예: 부산, 해운대, 대전 유성)" styles={styles} /></div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {selected.map((code) => (
            <span key={code} style={styles.chip}>
              {labelFor(code)}
              <X size={11} style={{ cursor: 'pointer' }} onClick={() => removeRegion(code)} />
            </span>
          ))}
          {selected.length === 0 && (
            <span style={{ fontSize: 12, color: PALETTE.textMuted }}>선택된 지역이 없어요. 위에서 지역을 추가해보세요.</span>
          )}
        </div>
        {status === 'loading' && (
          <p style={{ fontSize: 11.5, color: PALETTE.textMuted, marginTop: 8 }}>불러오는 중...</p>
        )}
      </div>
      )}
      {section === 'candidates' && (
        <CandidateCompare styles={styles} onOpenBrief={() => setViewMode && setViewMode('brief')} />
      )}
      {section === 'brief' && (
        <div style={{ marginBottom: 12 }}>
          <RegionBrief styles={styles} />
        </div>
      )}
      {section === 'weekly' && (
        <div style={{ marginBottom: 12 }}>
          <WeeklyMarket styles={styles} />
        </div>
      )}
      {/* v249: 실거래 리포트(블로그식) — 분석기간 거래 전체로 신고가를 본다(v359) */}
      {section === 'report' && (
        <div style={{ marginBottom: 12 }}>
          <PeriodBar info={periodInfo} onChange={setAnaRange} styles={styles} summary={`거래 ${allTx.length.toLocaleString()}건`} />
          <TradeReport tx={allTx} isRent={isRent} setSelectedApt={setSelectedApt} styles={styles} />
        </div>
      )}
      {section === 'market' && (
      <>
      <PeriodBar info={periodInfo} onChange={setAnaRange} styles={styles} summary={`거래 ${advancedAnalytics.tx.length.toLocaleString()}건 · ${advancedAnalytics.rows.length.toLocaleString()}개 단지`} />
      {/* v221: 폰에서 5칸이 한 줄이라 숫자가 카드 밖으로 넘쳤다 → 칸이 130px보다 좁아지면 다음 줄로 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, marginBottom: 12 }}>
        {[
          ['평균 최근가', advancedAnalytics.rows.length ? fmtWon(advancedAnalytics.rows.reduce((s, r) => s + r.latest, 0) / advancedAnalytics.rows.length) : '-'],
          ['거래량', `${advancedAnalytics.tx.length.toLocaleString()}건`],
          ['신고가 단지', `${advancedAnalytics.highs.length}개`],
          ['상승 모멘텀', advancedAnalytics.momentum[0] ? fmtPct(advancedAnalytics.momentum[0].mom) : '-'],
          ['최대 하락폭', advancedAnalytics.drawdowns[0] ? fmtPct(advancedAnalytics.drawdowns[0].drawdown) : '-'],
        ].map(([l, v]) => (
          <div key={l} style={styles.card} className="ui-card"><div style={styles.kpiLabel}>{l}</div><div style={{ ...styles.kpiValue, fontSize: 20 }}>{v}</div></div>
        ))}
      </div>
      <div style={{ ...styles.card, marginBottom: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }} className="ui-card no-print">
        {METRIC_VIEWS.map(([k, l]) => (
          <button key={k} className="portal-pill" data-metric-view={k} onClick={() => setAnalyticsView(k)} style={{ background: view === k ? PALETTE.textPrimary : PALETTE.panelAlt, color: view === k ? '#fff' : PALETTE.textPrimary }}>{l}</button>
        ))}
      </div>
      {view === 'intensity' && (
        <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card">
          <h2 style={styles.sectionTitle}>시장강도</h2>
          <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: '-6px 0 14px' }}>
            가격·거래량·전세가율을 하나의 점수로 합치지 않고 각각 따로 보여줘요. 기간을 반으로 나눠 전반기·후반기를 비교해요.
          </p>
          {!marketIntensity ? (
            <p style={{ fontSize: 13, color: PALETTE.textMuted }}>비교할 만큼 거래가 충분하지 않아요. 분석기간을 늘려보세요.</p>
          ) : (
            <>
              <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '0 0 10px' }}>{marketIntensity.periodLabel} 전반기 vs 후반기</p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 14 }}>
                <div style={styles.card}>
                  <div style={styles.kpiLabel}>가격 변화</div>
                  <div style={{ ...styles.kpiValue, fontSize: 20, color: marketIntensity.priceChangePct > 0 ? PALETTE.up : marketIntensity.priceChangePct < 0 ? PALETTE.down : PALETTE.textPrimary }}>
                    {marketIntensity.priceChangePct != null ? fmtPct(marketIntensity.priceChangePct) : '-'}
                  </div>
                </div>
                <div style={styles.card}>
                  <div style={styles.kpiLabel}>거래량 변화</div>
                  <div style={{ ...styles.kpiValue, fontSize: 20, color: marketIntensity.volumeChangePct > 0 ? PALETTE.up : marketIntensity.volumeChangePct < 0 ? PALETTE.down : PALETTE.textPrimary }}>
                    {marketIntensity.volumeChangePct != null ? fmtPct(marketIntensity.volumeChangePct) : '-'}
                  </div>
                  <div style={{ fontSize: 10, color: PALETTE.textMuted, marginTop: 2 }}>
                    {marketIntensity.firstHalfCount}건 → {marketIntensity.secondHalfCount}건
                  </div>
                </div>
                <div style={styles.card}>
                  <div style={styles.kpiLabel}>전세가율(평균)</div>
                  <div style={{ ...styles.kpiValue, fontSize: 20 }}>
                    {ratioKpis.avg != null ? `${ratioKpis.avg.toFixed(1)}%` : '-'}
                  </div>
                  {ratioKpis.avg == null && (
                    <div style={{ fontSize: 9.5, color: PALETTE.textMuted, marginTop: 2 }}>"전세가율" 거래유형으로 조회하면 나와요</div>
                  )}
                </div>
              </div>
              <p style={{ fontSize: 10, color: PALETTE.textMuted }}>
                입주물량·인구 추이는 "대시보드" 탭에서, 신고가·모멘텀은 이 탭의 다른 메뉴에서 같은 기간 기준으로 바로 볼 수 있어요.
              </p>
            </>
          )}
        </div>
      )}
      {view === 'overview' && (
        <>
          <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card">
            <h2 style={styles.sectionTitle}>월별 거래량</h2>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={advancedAnalytics.monthSeries}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="ym" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="건수" fill={PALETTE.accent} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>최근 상승 모멘텀</h2>
              {advancedAnalytics.momentum.slice(0, 8).map((r) => (
                <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 0', borderBottom: `1px solid ${PALETTE.border}`, cursor: 'pointer' }} onClick={() => setSelectedApt({ apt: r.apt, dong: r.dong, regionCode: r.regionCode })}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{r.apt}<small style={{ display: 'block', color: PALETTE.textMuted, fontWeight: 400 }}>{r.dong}{r.area ? ` · ${Math.round(r.area)}㎡` : ''}</small></span>
                  <b style={{ color: r.mom >= 0 ? PALETTE.up : PALETTE.down }}>{fmtPct(r.mom)}</b>
                </div>
              ))}
            </div>
            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>고점 대비 하락</h2>
              {advancedAnalytics.drawdowns.slice(0, 8).map((r) => (
                <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 0', borderBottom: `1px solid ${PALETTE.border}`, cursor: 'pointer' }} onClick={() => setSelectedApt({ apt: r.apt, dong: r.dong, regionCode: r.regionCode })}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{r.apt}<small style={{ display: 'block', color: PALETTE.textMuted, fontWeight: 400 }}>{r.dong}{r.area ? ` · ${Math.round(r.area)}㎡` : ''}</small></span>
                  <b style={{ color: PALETTE.down }}>{fmtPct(r.drawdown)}</b>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
      {view === 'compare' && (
        <div style={styles.card} className="ui-card">
          <h2 style={styles.sectionTitle}>단지 가격비교</h2>
          <p style={{ fontSize: 11, color: PALETTE.textMuted }}>최근 거래가와 기간 변동, 거래량을 동시에 비교합니다.</p>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['단지', '최근가', '평당가', '변동률', '거래량', '고점대비'].map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr></thead>
              <tbody>
                {advancedAnalytics.rows.slice().sort((a, b) => (b.unitPrice ?? b.latest) - (a.unitPrice ?? a.latest)).slice(0, 80).map((r) => (
                  <tr key={r.key}>
                    <td style={{ ...styles.td, color: PALETTE.accent, cursor: 'pointer' }} onClick={() => setSelectedApt({ apt: r.apt, dong: r.dong, regionCode: r.regionCode })}>{r.apt}<div style={{ fontSize: 10, color: PALETTE.textMuted }}>{r.dong}</div></td>
                    <td style={styles.td}>{fmtWon(r.latest)}</td>
                    <td style={styles.td}>{r.unitPrice ? fmtManwon(r.unitPrice) : '-'}</td>
                    <td style={{ ...styles.td, color: r.change >= 0 ? PALETTE.up : PALETTE.down }}>{fmtPct(r.change)}</td>
                    <td style={styles.td}>{r.volume}건</td>
                    <td style={{ ...styles.td, color: r.drawdown < 0 ? PALETTE.down : PALETTE.textSecondary }}>{fmtPct(r.drawdown)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {view === 'momentum' && (
        <div style={styles.card} className="ui-card">
          <h2 style={styles.sectionTitle}>최근 거래 모멘텀</h2>
          <p style={{ fontSize: 11, color: PALETTE.textMuted }}>선택 기간 내 마지막 두 거래의 가격 차이를 계산한 지표입니다. 같은 면적(±2㎡) 거래끼리만 비교하고, 그 거래가 3건 이상인 단지만 보여줘요.</p>
          {advancedAnalytics.momentum.map((r, i) => (
            <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0,1fr) auto auto', gap: 8, padding: '11px 0', borderBottom: `1px solid ${PALETTE.border}`, alignItems: 'center' }}>
              <b>{i + 1}</b>
              <span style={{ fontSize: 12, fontWeight: 700, cursor: 'pointer' }} onClick={() => setSelectedApt({ apt: r.apt, dong: r.dong, regionCode: r.regionCode })}>
                {r.apt}
                <small style={{ display: 'block', fontWeight: 400, color: PALETTE.textMuted }}>
                  {r.dong}{r.area ? ` · ${Math.round(r.area)}㎡` : ''} · 표본 {r.sameN ?? r.volume}건{(r.sameN ?? r.volume) <= 2 && <span style={{ color: PALETTE.down }}> · 표본 적음</span>}
                </small>
              </span>
              <span>{fmtWon(r.latest)}</span>
              <b style={{ color: r.mom >= 0 ? PALETTE.up : PALETTE.down }}>{fmtPct(r.mom)}</b>
            </div>
          ))}
        </div>
      )}
      {view === 'volume' && (
        <div style={styles.card} className="ui-card">
          <h2 style={styles.sectionTitle}>거래량 상위 단지</h2>
          {advancedAnalytics.volumeLeaders.map((r, i) => (
            <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '28px minmax(0,1fr) auto auto', gap: 8, padding: '11px 0', borderBottom: `1px solid ${PALETTE.border}` }}>
              <b>{i + 1}</b>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{r.apt}<small style={{ display: 'block', fontWeight: 400, color: PALETTE.textMuted }}>{r.dong}</small></span>
              <span>{r.volume}건</span>
              <span>{fmtWon(r.latest)}</span>
            </div>
          ))}
        </div>
      )}
      {view === 'distribution' && (() => {
        const vals = advancedAnalytics.rows.map((r) => r.latest).filter((v) => Number.isFinite(v));
        if (!vals.length) return <div style={styles.card} className="ui-card">가격분포를 계산할 데이터가 없습니다.</div>;
        const min = Math.floor(Math.min(...vals) / 10000) * 10000;
        const max = Math.ceil(Math.max(...vals) / 10000) * 10000;
        const step = 10000;
        const bins = [];
        for (let lo = min; lo <= max; lo += step) {
          const hi = lo + step;
          bins.push({ label: `${(lo / 10000).toFixed(0)}억`, count: vals.filter((v) => v >= lo && v < hi).length });
        }
        const top = Math.max(...bins.map((b) => b.count), 1);
        return (
          <div style={styles.card} className="ui-card">
            <h2 style={styles.sectionTitle}>최근 거래가격 분포</h2>
            <p style={{ fontSize: 11, color: PALETTE.textMuted }}>현재 조회된 단지의 최근 거래가격을 1억원 구간으로 나눠 분포를 보여줍니다.</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(110px,1fr))', gap: 8, alignItems: 'end' }}>
              {bins.map((b) => (
                <div key={b.label} style={{ textAlign: 'center' }}>
                  <div style={{ height: 110, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
                    <div title={`${b.count}건`} style={{ width: '55%', height: `${Math.max(4, (b.count / top) * 100)}%`, background: PALETTE.accent, borderRadius: '5px 5px 0 0' }} />
                  </div>
                  <b style={{ fontSize: 11 }}>{b.label}</b>
                  <div style={{ fontSize: 10, color: PALETTE.textMuted }}>{b.count}개</div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
      {view === 'highs' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 }}>
          <div style={styles.card} className="ui-card">
            <h2 style={styles.sectionTitle}>신고가 후보</h2>
            <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '-4px 0 8px' }}>기간 내 마지막 거래가 같은 면적에서 가장 비쌌던 거래일 때예요(같은 면적 거래 3건 이상인 단지만).</p>
            {advancedAnalytics.highs.map((r) => (
              <div key={r.key} style={{ padding: '10px 0', borderBottom: `1px solid ${PALETTE.border}` }}>
                <b>{r.apt}</b><span style={{ float: 'right', color: PALETTE.up }}>{fmtWon(r.latest)}</span>
                <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>
                  {r.dong}{r.area ? ` · ${Math.round(r.area)}㎡` : ''} · 최고가 갱신 · 표본 {r.sameN ?? r.volume}건{(r.sameN ?? r.volume) <= 2 && <span style={{ color: PALETTE.down }}> · 표본 적음</span>}
                </div>
              </div>
            ))}
          </div>
          <div style={styles.card} className="ui-card">
            <h2 style={styles.sectionTitle}>고점 대비 하락폭</h2>
            <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '-4px 0 8px' }}>같은 면적 거래끼리 비교하고, 3건 이상인 단지만 보여줘요.</p>
            {advancedAnalytics.drawdowns.map((r) => (
              <div key={r.key} style={{ padding: '10px 0', borderBottom: `1px solid ${PALETTE.border}` }}>
                <b>{r.apt}</b><span style={{ float: 'right', color: PALETTE.down }}>{fmtPct(r.drawdown)}</span>
                <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>
                  {r.dong}{r.area ? ` · ${Math.round(r.area)}㎡` : ''} · 현재 {fmtWon(r.latest)} / 고점 {fmtWon(r.high)} · 표본 {r.sameN ?? r.volume}건{(r.sameN ?? r.volume) <= 2 && <span style={{ color: PALETTE.down }}> · 표본 적음</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {view === 'signals' && (
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ ...styles.card, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }} className="ui-card">
            {[['최근 거래량', `${marketSignals.recent.toLocaleString()}건`], ['이전 구간', `${marketSignals.prev.toLocaleString()}건`], ['거래량 변화', fmtPct(marketSignals.volumeChange)], ['가격 중앙값', fmtWon(marketSignals.median)]].map(([label, value]) => (
              <div key={label} style={{ padding: 12, background: PALETTE.panelAlt, borderRadius: 8 }}><div style={styles.kpiLabel}>{label}</div><div style={{ fontSize: 18, fontWeight: 800 }}>{value}</div></div>
            ))}
          </div>
          <div style={{ ...styles.card, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }} className="ui-card">
            <div>
              <h2 style={styles.sectionTitle}>가격 분포 범위</h2>
              <p style={{ fontSize: 11, color: PALETTE.textMuted }}>분석기간 거래가격의 25~75 분위 범위입니다.</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginTop: 16 }}><b>25% {fmtWon(marketSignals.p25)}</b><b>중앙값 {fmtWon(marketSignals.median)}</b><b>75% {fmtWon(marketSignals.p75)}</b></div>
              <div style={{ height: 12, background: PALETTE.border, borderRadius: 8, marginTop: 8 }}><div style={{ width: '50%', margin: '0 auto', height: '100%', background: PALETTE.textPrimary, opacity: 0.18, borderRadius: 8 }} /></div>
            </div>
            <div>
              <h2 style={styles.sectionTitle}>최근 흐름</h2>
              <p style={{ fontSize: 11, color: PALETTE.textMuted }}>최근 구간과 이전 구간의 거래활동 및 최근 월 중앙가격 변화입니다.</p>
              <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>거래량 변화</span><b style={{ color: (marketSignals.volumeChange ?? 0) >= 0 ? PALETTE.up : PALETTE.down }}>{fmtPct(marketSignals.volumeChange)}</b></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>최근 월 중앙가격</span><b style={{ color: (marketSignals.monthlyPriceChange ?? 0) >= 0 ? PALETTE.up : PALETTE.down }}>{fmtPct(marketSignals.monthlyPriceChange)}</b></div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>25~75 분위 스프레드</span><b>{fmtPct(marketSignals.spread)}</b></div>
              </div>
            </div>
          </div>
          <div style={styles.card} className="ui-card">
            <h2 style={styles.sectionTitle}>월별 중앙가격 · 거래량</h2>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={marketSignals.monthly.map((r) => ({ ...r, ym: monthLabel(r.ym), 중앙가격: r.median }))}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="ym" />
                <YAxis yAxisId="p" />
                <YAxis yAxisId="v" orientation="right" />
                <Tooltip />
                <Bar yAxisId="v" dataKey="count" fill={PALETTE.accent} opacity={0.25} />
                <Line yAxisId="p" type="monotone" dataKey="중앙가격" stroke={PALETTE.textPrimary} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      </>
      )}
      <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 12 }}>※ 모든 지표는 현재 화면에서 조회된 실거래를 기반으로 한 파생지표입니다. 면적·층·동일 평형 여부를 완전히 보정하지 않은 값은 참고용으로 표시합니다.</div>
    </div>
  );
}
