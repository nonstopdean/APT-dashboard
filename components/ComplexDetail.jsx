import React from 'react';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { X } from 'lucide-react';
import { isRegulatedByCode } from '../lib/regions';
import {
  PALETTE, BLUE, LINE_COLORS, fmtPct, fmtArea, fmtManwon, fmtWon, calcAcquisitionTax, calcLoanEstimate, labelFor, slopeClass,
} from '../lib/ui-helpers';
import { isMetro } from '../lib/acq-tax';
import FloatingWindow from './FloatingWindow';
import DetailSections from './DetailSections';
import ComplexTradePanel from './ComplexTradePanel';
import JeonseSafety from './JeonseSafety';
import { supplyPyeong } from '../lib/pyeong';

// v277: 단지 링크 복사 — 이 주소를 열면 같은 단지 상세가 바로 열린다(page.jsx가 ?c=지역코드&d=동&a=단지명을 읽음)
export function complexShareUrl(apt) {
  if (typeof window === 'undefined' || !apt?.apt || !apt?.regionCode) return '';
  const q = new URLSearchParams({ c: String(apt.regionCode), d: String(apt.dong || ''), a: String(apt.apt) });
  return `${window.location.origin}/?${q.toString()}`;
}
function ShareLink({ apt }) {
  const [state, setState] = React.useState(''); // '' | 'ok' | 'fail'
  const copy = async () => {
    const url = complexShareUrl(apt);
    try {
      if (navigator.share && /Mobi|Android|iPhone/i.test(navigator.userAgent)) {
        await navigator.share({ title: `${apt.apt} 실거래가`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setState('ok');
    } catch (e) {
      // v278: 클립보드 권한이 막힌 창(앱 안 브라우저 등)에서는 예전 방식(숨긴 입력칸 + 복사 명령)으로 한 번 더
      let ok = false;
      try {
        const ta = document.createElement('textarea');
        ta.value = url; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e2) { ok = false; }
      setState(ok ? 'ok' : 'fail');
    }
    setTimeout(() => setState(''), 2500);
  };
  return (
    <button type="button" data-share-link="1" onClick={copy}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4, border: `1px solid ${PALETTE.border}`, borderRadius: 999,
        padding: '5px 11px', background: state === 'ok' ? '#E8F7EE' : '#fff', color: state === 'ok' ? '#15803D' : PALETTE.textSecondary,
        fontSize: 11.5, fontWeight: 700, cursor: 'pointer', marginBottom: 10,
      }}>
      {state === 'ok' ? '✓ 링크를 복사했어요' : state === 'fail' ? '복사하지 못했어요 — 주소창의 주소를 써 주세요' : '🔗 이 단지 링크 복사'}
    </button>
  );
}

// 단지 상세. app/page.jsx 안에 있던 ~600줄짜리 JSX를 그대로 옮긴 것으로, 로직은 바꾸지 않았다.
// selectedApt가 있을 때만 부모(page.jsx)가 이 컴포넌트를 렌더링한다.
// variant="panel"이면(지도 탭) 화면을 가리는 모달 대신, 지도는 계속 보이게 오른쪽에 붙는
// 패널로 뜬다. 그 외 탭에서는 기존처럼 가운데 모달로 뜬다.
export default function ComplexDetail({
  variant = 'modal',
  selectedApt, setSelectedApt,
  aptHistory, aptHistoryLoading, aptHistoryFullRange, aptHistoryFiltered, aptHistoryAreaOptions, loadFullAptHistory,
  aptSummary, aptTrendData, aptTrendByArea, aptVolumeData,
  isRent, isRatio, isRone,
  calcPriceInput, setCalcPriceInput,
  tradeUpCurrentPrice, setTradeUpCurrentPrice, tradeUpLoanBalance, setTradeUpLoanBalance,
  tradeUpTargetPrice, setTradeUpTargetPrice,
  terrainInfo, terrainLoading, winterSun,
  poiInfo, poiLoading,
  gongsiInfo, gongsiLoading,
  aptBasicInfo, nearestStationInfo, nearbySchools, schoolsLoading, locSummary,
  nearbyRadius, setNearbyRadius, nearbyComplexes, radiusSummary, peer34,
  similarComplexes,
  pinnedComplexes, setPinnedComplexes,
  isStarred = false, onToggleStar = null, dailyNews = null,
  setMapFocusKeys, setViewMode,
  aptJeonseInfo,
  alertFormOpen, setAlertFormOpen, alertDirection, setAlertDirection,
  alertTargetPrice, setAlertTargetPrice, alertSaving, submitAlert,
  historyAreaFilter, setHistoryAreaFilter, historyListLimit, setHistoryListLimit,
  trendViewMode, setTrendViewMode,
  styles,
  onPanelInsetChange,
  tradeEndpoint = '/api/trades', rentEndpoint = '/api/rents', // v241: 지도 탭 실거래가(매매/전월세 탭)용
}) {
  const isPanel = variant === 'panel';
  // v288: 단지 정보 맨 위 — ⭐ 관심 단지 넣기/빼기 + 🔗 링크 복사
  const bTopActions = (
    <div key="top-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {onToggleStar && (
        <button type="button" data-star-toggle={isStarred ? 'on' : 'off'} onClick={onToggleStar} aria-pressed={!!isStarred}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 4, borderRadius: 999, padding: '5px 11px', marginBottom: 10,
            border: `1px solid ${isStarred ? '#F5C542' : PALETTE.border}`, background: isStarred ? '#FFF7DB' : '#fff',
            color: isStarred ? '#9A6B00' : PALETTE.textSecondary, fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
          }}>
          {isStarred ? '★ 관심 단지' : '☆ 관심 단지에 담기'}
        </button>
      )}
      <ShareLink apt={selectedApt} />
    </div>
  );
  // ── 본문 덩어리: 내용은 원래 코드 그대로이고 이름만 붙였다. 모달은 예전 순서대로, 패널은 섹션으로 묶어서 조립한다. ──
  const bSubtitle = (
        <p style={{ fontSize: 12, color: PALETTE.textMuted, margin: '0 0 14px' }}>
          {labelFor(selectedApt.regionCode)} · 전체 기간(최대 20년) 실거래 내역 {aptHistoryLoading ? '불러오는 중...' : `${aptHistory.length}건`}
          {isRatio || isRone ? '' : ` (${isRent ? '전월세' : '매매'} 기준)`}
        </p>
  );

  // v224: 지도 탭 상세 창(폭 약 380px, 폰은 더 좁음)에서 5칸 고정이면 칸이 65px 남짓이라 글자가 칸 밖으로 넘쳤다.
  // 창(panel)에서는 칸이 110px보다 좁아지면 다음 줄로 넘긴다. 다른 탭 모달은 예전 5칸 그대로(규칙 5).
  const bSummaryCards = aptSummary && (
          <div style={{ display: 'grid', gridTemplateColumns: isPanel ? 'repeat(auto-fit, minmax(110px, 1fr))' : 'repeat(5, 1fr)', gap: 8, marginBottom: 14, overflowWrap: 'anywhere' }}>
            <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px' }}>
              {aptSummary.recentAvg == null && aptSummary.latest ? (
                <>
                  <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>최근 거래</div>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>{fmtWon(aptSummary.latest.price)}</div>
                  <div style={{ fontSize: 10, color: PALETTE.textMuted }}>{supplyPyeong(aptSummary.latest.area)}평 · {aptSummary.latest.date}</div>
                </>
              ) : (
                <>
                  <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>최근 3개월 평균</div>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>{aptSummary.recentAvg != null ? fmtWon(aptSummary.recentAvg) : '-'}</div>
                  <div style={{ fontSize: 10, color: PALETTE.textMuted }}>거래 {aptSummary.recentCount}건</div>
                </>
              )}
            </div>
            <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px' }} title={`최근 3개월 표본 ${aptSummary.recentSampleN}건, 1년 전 표본 ${aptSummary.yearAgoSampleN}건`}>
              <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>1년 전 대비</div>
              {aptSummary.yoyChange == null ? (
                <div style={{ fontSize: 15, fontWeight: 800, color: PALETTE.textMuted }}>-</div>
              ) : aptSummary.yoyLowSample ? (
                <div style={{ fontSize: 13, fontWeight: 700, color: PALETTE.textMuted }}>표본 부족</div>
              ) : (
                <div style={{ fontSize: 15, fontWeight: 800, color: aptSummary.yoyChange > 0 ? PALETTE.up : aptSummary.yoyChange < 0 ? PALETTE.down : PALETTE.textPrimary }}>
                  {fmtPct(aptSummary.yoyChange)}
                </div>
              )}
              <div style={{ fontSize: 10, color: PALETTE.textMuted }}>
                {aptSummary.yearAgoAvg != null
                  ? `1년 전 평균 ${fmtWon(aptSummary.yearAgoAvg)}${aptSummary.yoyLowSample ? ` (표본 ${aptSummary.recentSampleN}·${aptSummary.yearAgoSampleN}건)` : ''}`
                  : '비교 기준 없음'}
              </div>
            </div>
            <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px' }}>
              <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{aptHistoryFullRange ? '전체기간 최고가' : '최근 3년 최고가'}</div>
              <div style={{ fontSize: 15, fontWeight: 800 }}>{aptSummary.maxPrice != null ? fmtWon(aptSummary.maxPrice) : '-'}</div>
              <div style={{ fontSize: 10, color: PALETTE.textMuted }}>{aptSummary.maxLabel}</div>
            </div>
            <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px' }} title="최근 12개월 거래건수 ÷ 세대수 × 100. 세대수 대비 거래가 얼마나 활발한지 보는 참고 지표예요.">
              <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>거래회전율(최근 1년)</div>
              {(() => {
                // v218: 국토부 기본정보에 세대수가 없으면 입지 요약의 세대수(단지 식별정보)로 계산한다.
                const altHH = aptSummary.turnoverRate == null ? locSummary?.households : null;
                const rate = aptSummary.turnoverRate ?? (altHH ? (aptSummary.last12moCount / altHH) * 100 : null);
                const hhLabel = aptSummary.turnoverRate != null ? aptBasicInfo?.households : altHH?.toLocaleString();
                return (
                  <>
                    <div style={{ fontSize: 15, fontWeight: 800 }}>{rate != null ? `${rate.toFixed(1)}%` : '-'}</div>
                    <div style={{ fontSize: 10, color: PALETTE.textMuted }}>
                      {rate != null ? `거래 ${aptSummary.last12moCount}건 / 세대수 ${hhLabel}` : '세대수 정보 없음'}
                    </div>
                  </>
                );
              })()}
            </div>
            {aptJeonseInfo && aptSummary.recentAvg != null && (
              <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px' }} title="최근 12개월 이 단지 전세 거래 평균 ÷ 최근 3개월 매매 평균 × 100. 표본이 적으면 오차가 클 수 있어요.">
                <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>전세가율(최근 12개월)</div>
                <div style={{ fontSize: 15, fontWeight: 800 }}>{((aptJeonseInfo.avgDeposit / aptSummary.recentAvg) * 100).toFixed(1)}%</div>
                <div style={{ fontSize: 10, color: PALETTE.textMuted }}>
                  전세 {fmtWon(Math.round(aptJeonseInfo.avgDeposit))} · 표본 {aptJeonseInfo.count}건
                </div>
              </div>
            )}
          </div>
        );

  // v191: 월별 전세가율 추이(평당 기준). 매매·전세가 둘 다 있었던 달이 2개 이상일 때만 보여 준다.
  const jeonseTrendData = (aptJeonseInfo?.series || []).map((p) => ({
    label: `${p.ym.slice(2, 4)}.${p.ym.slice(4, 6)}`,
    전세가율: p.ratio != null ? Math.round(p.ratio * 10) / 10 : null,
    nSale: p.nSale, nJeonse: p.nJeonse,
  }));
  const bJeonseTrend = jeonseTrendData.filter((p) => p.전세가율 != null).length >= 2 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>전세가율 추이 (최근 12개월, 평당 기준)</div>
            <div style={{ height: 140 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={jeonseTrendData} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={PALETTE.border} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} domain={['auto', 'auto']} unit="%" />
                  <Tooltip
                    formatter={(v, n, item) => [`${v}% (매매 ${item?.payload?.nSale}·전세 ${item?.payload?.nJeonse}건)`, '전세가율']}
                  />
                  <Line type="monotone" dataKey="전세가율" stroke={PALETTE.accent} strokeWidth={2} dot={{ r: 2.5 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div style={{ fontSize: 10, color: PALETTE.textMuted }}>
              그 달에 매매·전세가 모두 있었던 달만 점이 찍혀요. 오르면 매매가와 전세가의 차이(갭)가 좁아진다는 뜻이에요. 평형 구성이 달라 근사치예요.
            </div>
          </div>
        );

  // v269: 전세 안전진단(하우스머치 참고) — 평형별 갭 자료(매매·전세 중간값)를 그대로 쓴다. 단지가 바뀌면 key로 새로 시작.
  const bJeonseSafety = (aptJeonseInfo?.gaps || []).length > 0 && (
    <JeonseSafety key={`${selectedApt?.regionCode}|${selectedApt?.dong}|${selectedApt?.apt}`} gaps={aptJeonseInfo.gaps} />
  );

  // v192: 평형별 갭 = 최근 12개월 매매가 중간값 − 전세 보증금 중간값. 매매·전세가 둘 다 있는 면적만.
  const gapCell = { padding: '5px 6px', textAlign: 'right', whiteSpace: 'nowrap' };
  const bGapTable = (aptJeonseInfo?.gaps || []).length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>평형별 갭 (최근 12개월 중간값)</div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                <thead>
                  <tr style={{ color: PALETTE.textMuted, borderBottom: `1px solid ${PALETTE.border}` }}>
                    <th style={{ ...gapCell, textAlign: 'left', fontWeight: 600 }}>전용면적</th>
                    <th style={{ ...gapCell, fontWeight: 600 }}>매매</th>
                    <th style={{ ...gapCell, fontWeight: 600 }}>전세</th>
                    <th style={{ ...gapCell, fontWeight: 600 }}>갭</th>
                    <th style={{ ...gapCell, fontWeight: 600 }}>전세가율</th>
                  </tr>
                </thead>
                <tbody>
                  {aptJeonseInfo.gaps.map((g) => (
                    <tr key={g.area} style={{ borderBottom: `1px solid ${PALETTE.border}` }} title={`매매 ${g.nSale}건 · 전세 ${g.nJeonse}건`}>
                      <td style={{ ...gapCell, textAlign: 'left' }}>{fmtArea(g.area)}</td>
                      <td style={gapCell}>{fmtWon(g.sale)}</td>
                      <td style={gapCell}>{fmtWon(g.jeonse)}</td>
                      <td style={{ ...gapCell, fontWeight: 800 }}>{fmtWon(g.gap)}</td>
                      <td style={{ ...gapCell, color: PALETTE.textSecondary }}>{g.ratio.toFixed(0)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ fontSize: 10, color: PALETTE.textMuted, marginTop: 3 }}>
              갭 = 매매가 − 전세 보증금. 전세를 끼고 살 때 필요한 돈의 대략적인 크기예요(세금·중개비 제외). 줄에 마우스를 대면 건수가 보여요.
            </div>
          </div>
        );

  // v202: 34평 갭 추이 — 각 달은 그 달 포함 최근 3개월 34평 매매 중간값 − 전세 중간값(억). 값이 있는 달이 3개 이상일 때만.
  const gapTrendData = (aptJeonseInfo?.gapTrend || []).map((p) => ({
    label: `${p.ym.slice(2, 4)}.${p.ym.slice(4, 6)}`,
    갭: p.gap != null ? Math.round(p.gap / 100) / 100 : null,
    sale: p.sale, jeonse: p.jeonse, nSale: p.nSale, nJeonse: p.nJeonse,
  }));
  const bGapTrend = gapTrendData.filter((p) => p.갭 != null).length >= 3 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>34평 갭 추이 (최근 12개월, 3개월 이동 구간)</div>
            <div style={{ height: 140 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={gapTrendData} margin={{ top: 6, right: 8, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={PALETTE.border} />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} domain={['auto', 'auto']} unit="억" />
                  <Tooltip
                    formatter={(v, n, item) => [`${v}억 (매매 ${fmtWon(item?.payload?.sale)} − 전세 ${fmtWon(item?.payload?.jeonse)}, ${item?.payload?.nSale}·${item?.payload?.nJeonse}건)`, '갭']}
                  />
                  <Line type="monotone" dataKey="갭" stroke={PALETTE.down} strokeWidth={2} dot={{ r: 2.5 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div style={{ fontSize: 10, color: PALETTE.textMuted }}>
              각 달은 그 달까지 최근 3개월 34평(전용 약 84㎡) 거래로 계산해요. 오르면 전세를 끼고 사는 데 드는 돈이 커지고 있다는 뜻이에요. 매매·전세가 다 있는 달만 점이 찍혀요.
            </div>
          </div>
        );

  const bSampleInfo = aptSummary && (
          <p style={{ fontSize: 9.5, color: PALETTE.textMuted, margin: '-8px 0 6px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span>
              기준일 {new Date().toLocaleDateString('ko-KR')} · 이 단지 거래 표본 {aptHistory.length}건({aptHistoryFullRange ? '최대 20년치' : '최근 3년치'}) · 국토교통부 실거래가 공개자료
            </span>
            {!aptHistoryFullRange && (
              <button
                onClick={loadFullAptHistory}
                disabled={aptHistoryLoading}
                style={{ border: `1px solid ${PALETTE.border}`, borderRadius: 6, padding: '2px 8px', fontSize: 9.5, background: 'transparent', color: PALETTE.accent, cursor: 'pointer' }}
              >
                {aptHistoryLoading ? '불러오는 중...' : '더 오래된 기록 불러오기(최대 20년)'}
              </button>
            )}
          </p>
        );

  const bVolumeBanner = aptSummary?.volumeChangePct != null && Math.abs(aptSummary.volumeChangePct) >= 20 && (
          <div style={{
            background: aptSummary.volumeChangePct > 0 ? 'rgba(239,68,68,0.08)' : 'rgba(59,111,224,0.08)',
            borderRadius: 8, padding: '9px 12px', marginBottom: 14, fontSize: 12,
          }}
          >
            {aptSummary.volumeChangePct > 0 ? '📈' : '📉'} 최근 3개월 거래 <b>{aptSummary.recentCount}건</b>, 이전 3개월 <b>{aptSummary.prev3moCount}건</b> — 거래량이{' '}
            <b style={{ color: aptSummary.volumeChangePct > 0 ? PALETTE.up : PALETTE.down }}>{fmtPct(aptSummary.volumeChangePct)}</b> 변했어요.
          </div>
        );

  const bAcqCalc = !isRent && !isRatio && !isRone && aptSummary?.recentAvg != null && (() => {
          const price = calcPriceInput !== '' ? parseFloat(calcPriceInput) * 10000 : aptSummary.recentAvg;
          const tax = calcAcquisitionTax(price);
          const loan = calcLoanEstimate(price, isRegulatedByCode(selectedApt.regionCode), isMetro(selectedApt.regionCode));
          return (
            <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 12, marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>취득세·대출 계산기 (참고용)</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <input
                    type="number"
                    placeholder={String(Math.round(aptSummary.recentAvg / 10000))}
                    value={calcPriceInput}
                    onChange={(e) => setCalcPriceInput(e.target.value)}
                    style={{
                      width: 80, padding: '4px 6px', borderRadius: 6, border: `1px solid ${PALETTE.border}`,
                      fontSize: 12, textAlign: 'right',
                    }}
                  />
                  <span style={{ fontSize: 11, color: PALETTE.textMuted }}>억원 기준</span>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>취득세 등 합계 (1주택 기준)</div>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>{tax ? fmtManwon(tax.total) : '-'}</div>
                  <div style={{ fontSize: 10, color: PALETTE.textMuted }}>취득세율 약 {tax ? tax.rate.toFixed(2) : '-'}%</div>
                </div>
                <div>
                  <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>추정 대출 가능액 (무주택 기준)</div>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>{loan ? fmtManwon(loan.maxLoan) : '-'}</div>
                  <div style={{ fontSize: 10, color: PALETTE.textMuted }}>LTV {loan ? Math.round(loan.ltv * 100) : '-'}% ({isRegulatedByCode(selectedApt.regionCode) ? '규제지역' : '비규제지역'}){loan?.capped ? ' · 금액 상한 적용' : ''}</div>
                </div>
              </div>
              <p style={{ fontSize: 9.5, color: PALETTE.textMuted, margin: '8px 0 0' }}>
                다주택 중과·생애최초 감면·DSR·소득 등은 반영되지 않은 단순 참고용 추정치예요. 실제 세액·대출한도는 세무사·은행 확인이 필요해요.
              </p>
            </div>
          );
        })();

  const bGongsiLoading = gongsiLoading && (
          <p style={{ fontSize: 11, color: PALETTE.textMuted, marginBottom: 10 }}>공시가격 조회 중...</p>
        );

  const bTerrainLoading = terrainLoading && (
          <p style={{ fontSize: 11, color: PALETTE.textMuted, marginBottom: 10 }}>지형·일조 정보 계산 중...</p>
        );

  const bTerrainSun = terrainInfo && winterSun && (
          <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 12, marginBottom: 14 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>⛰️ 경사도 · ☀️ 동지 일조 (참고용 근사치)</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {terrainInfo.center != null && <span style={styles.chip}>중심 고도 약 {Math.round(terrainInfo.center)}m</span>}
              {terrainInfo.slope != null && <span style={styles.chip}>경사 약 {terrainInfo.slope.toFixed(1)}° ({slopeClass(terrainInfo.slope)})</span>}
              {winterSun.facades.map((f) => (
                <span key={f.label} style={styles.chip}>{f.label} {f.hours.toFixed(1)}시간</span>
              ))}
            </div>
            <p style={{ fontSize: 9.5, color: PALETTE.textMuted, margin: '8px 0 0' }}>
              동지(12/21) 기준 일출 {winterSun.sunrise} · 일몰 {winterSun.sunset} · 정오 태양고도 약 {winterSun.noonAlt}°.
              일조시간은 단지 좌표의 천문 계산값이고, 경사도는 중심점에서 동·서·남·북 약 170m 지점 고도(Open-Meteo) 차이로 추정했어요.
              건물 배치·지형 음영은 반영되지 않은 근사치라 실제 일조와 다를 수 있어요.
            </p>
          </div>
        );

  const bPoiLoading = poiLoading && (
          <p style={{ fontSize: 11, color: PALETTE.textMuted, marginBottom: 10 }}>주변시설 조회 중...</p>
        );

  const bPoi = poiInfo?.results?.length > 0 && (
          <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 12, marginBottom: 14 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>🏪 반경 {poiInfo.radius}m 주변시설</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginTop: 8 }}>
              {poiInfo.results.map((r) => (
                <div key={r.code} title={r.sample?.join(', ')} style={{ background: PALETTE.panel, borderRadius: 8, padding: '8px 6px', textAlign: 'center' }}>
                  <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{r.label}</div>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>{r.count != null ? `${r.count}개` : '-'}</div>
                </div>
              ))}
            </div>
            <p style={{ fontSize: 9.5, color: PALETTE.textMuted, margin: '8px 0 0' }}>
              단지 좌표 기준 반경 {poiInfo.radius}m 이내 개수예요 (카카오맵 장소 검색). 실제 도보 접근성과는 차이가 있을 수 있어요.
            </p>
          </div>
        );

  const bGongsi = gongsiInfo?.rows?.length > 0 && (
          <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 12, marginBottom: 14 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>공동주택 공시가격 (브이월드)</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {gongsiInfo.rows.slice(0, 6).map((r, i) => (
                <span key={i} style={styles.chip}>
                  {r.dong ? `${String(r.dong).replace(/동$/, '')}동 ` : ''}{r.ho ? `${String(r.ho).replace(/호$/, '')}호` : ''} · {fmtWon(Math.round(r.price / 10000))} ({r.year}년)
                </span>
              ))}
            </div>
          </div>
        );

  const bSwapCalc = !isRent && !isRatio && !isRone && aptSummary?.recentAvg != null && (
          <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 12, marginBottom: 14 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>🔄 갈아타기 계산기 (참고용)</span>
            <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '4px 0 10px' }}>
              목표가는 기본으로 이 단지의 최근 평균가가 들어있지만, 직접 고치면 다른 단지 가격으로도 계산할 수 있어요.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: 10.5, color: PALETTE.textMuted }}>현재 집 예상 매도가(억원)</label>
                <input
                  type="number" placeholder="예: 6.5" value={tradeUpCurrentPrice}
                  onChange={(e) => setTradeUpCurrentPrice(e.target.value)}
                  style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: `1px solid ${PALETTE.border}`, fontSize: 12, marginTop: 3 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 10.5, color: PALETTE.textMuted }}>대출 잔액(억원)</label>
                <input
                  type="number" placeholder="예: 2" value={tradeUpLoanBalance}
                  onChange={(e) => setTradeUpLoanBalance(e.target.value)}
                  style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: `1px solid ${PALETTE.border}`, fontSize: 12, marginTop: 3 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 10.5, color: PALETTE.textMuted }}>목표 단지 가격(억원)</label>
                <input
                  type="number" placeholder={(aptSummary.recentAvg / 10000).toFixed(2)} value={tradeUpTargetPrice}
                  onChange={(e) => setTradeUpTargetPrice(e.target.value)}
                  style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: `1px solid ${PALETTE.border}`, fontSize: 12, marginTop: 3 }}
                />
              </div>
            </div>
            {tradeUpCurrentPrice && (() => {
              const targetPrice = tradeUpTargetPrice ? parseFloat(tradeUpTargetPrice) * 10000 : aptSummary.recentAvg; // 만원
              const currentPrice = parseFloat(tradeUpCurrentPrice) * 10000;
              const loanBalance = tradeUpLoanBalance ? parseFloat(tradeUpLoanBalance) * 10000 : 0;
              const sellCost = currentPrice * 0.005; // 중개보수 등 대략 0.5% 참고치
              const targetTax = calcAcquisitionTax(targetPrice);
              const usable = currentPrice - loanBalance - sellCost;
              const needed = targetPrice + (targetTax?.total || 0) - usable;
              return (
                <div style={{ background: PALETTE.panel, borderRadius: 8, padding: 10, fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0' }}><span>현재 집 매도가</span><span>{fmtManwon(currentPrice)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', color: PALETTE.down }}><span>− 대출 잔액</span><span>{fmtManwon(loanBalance)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', color: PALETTE.down }}><span>− 매도 중개보수(추정)</span><span>{fmtManwon(sellCost)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderTop: `1px solid ${PALETTE.border}`, fontWeight: 700 }}><span>실제 사용 가능 자금</span><span>{fmtManwon(usable)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', marginTop: 6 }}><span>목표 필요자금(가격+취득세)</span><span>{fmtManwon(targetPrice + (targetTax?.total || 0))}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderTop: `1px solid ${PALETTE.border}`, fontWeight: 800, color: needed > 0 ? PALETTE.down : PALETTE.up }}>
                    <span>{needed > 0 ? '추가로 필요한 자금' : '남는 자금'}</span><span>{fmtManwon(Math.abs(needed))}</span>
                  </div>
                </div>
              );
            })()}
            <p style={{ fontSize: 9.5, color: PALETTE.textMuted, margin: '8px 0 0' }}>
              중개보수·이사비·법무비 등은 대략치예요. 실제 자금 계획은 은행·중개사 확인이 필요해요.
            </p>
          </div>
        );

  // v216: 입지 요약 — 목록과 같은 좌표 규칙(정확한 위치 > 동 중심점)으로 가장 가까운 역·초등학교 거리와 세대수를 한 줄에.
  const locParts = locSummary ? [
    locSummary.station && `🚇 ${locSummary.station.name.endsWith('역') ? locSummary.station.name : `${locSummary.station.name}역`} ${locSummary.station.m.toLocaleString()}m`,
    locSummary.school && `🏫 ${locSummary.school.name} ${locSummary.school.m.toLocaleString()}m`,
    locSummary.households && `🏢 ${locSummary.households.toLocaleString()}세대`,
  ].filter(Boolean) : [];
  const locApprox = locSummary && ((locSummary.station && !locSummary.station.exact) || (locSummary.school && !locSummary.school.exact));
  const bLocSummary = locParts.length > 0 && (
          <div
            style={{ fontSize: 12, color: PALETTE.textSecondary, background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px', marginBottom: 10, lineHeight: 1.6 }}
            title="직선거리예요(걷는 길·학구는 다를 수 있어요)."
          >
            <b style={{ color: PALETTE.textPrimary, marginRight: 6 }}>입지</b>
            {locParts.join(' · ')}
            {locApprox && <span style={{ color: PALETTE.textMuted }}> (동 중심 기준)</span>}
            {locSummary.schoolLoading && <span style={{ color: PALETTE.textMuted }}> · 초등학교 찾는 중…</span>}
          </div>
        );

  const bBasicInfo = (aptBasicInfo || nearestStationInfo || isRegulatedByCode(selectedApt.regionCode)) && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {isRegulatedByCode(selectedApt.regionCode) && (
              <span style={{ ...styles.chip, background: 'rgba(239,68,68,0.12)', borderColor: PALETTE.accent }}>
                규제지역(투기과열지구·조정대상지역)
              </span>
            )}
            {aptBasicInfo?.households && <span style={styles.chip}>세대수 {aptBasicInfo.households}</span>}
            {aptBasicInfo?.dongCount && <span style={styles.chip}>{aptBasicInfo.dongCount}개동</span>}
            {aptBasicInfo?.useDate && <span style={styles.chip}>준공 {String(aptBasicInfo.useDate).slice(0, 4)}년</span>}
            {aptBasicInfo?.useDate && (() => {
              const buildY = parseInt(String(aptBasicInfo.useDate).slice(0, 4), 10);
              if (!Number.isFinite(buildY)) return null;
              const age = new Date().getFullYear() - buildY;
              const label = age <= 5 ? '신축' : age <= 10 ? '준신축' : age <= 20 ? '구축' : '노후단지';
              const color = age <= 5 ? PALETTE.up : age <= 10 ? PALETTE.accent : age <= 20 ? PALETTE.textSecondary : PALETTE.down;
              return <span style={{ ...styles.chip, color, borderColor: color }}>{label} (준공 {age}년차)</span>;
            })()}
            {aptBasicInfo?.builder && <span style={styles.chip}>시공 {aptBasicInfo.builder}</span>}
            {nearestStationInfo && (
              <span style={styles.chip}>
                {nearestStationInfo.name}역({nearestStationInfo.line}) 도보 {nearestStationInfo.walkMin}분
              </span>
            )}
          </div>
        );

  const bCompareBtn = (
        <div style={{ marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(() => {
            const isPinned = pinnedComplexes.some((p) => p.apt === selectedApt.apt && p.dong === selectedApt.dong && p.regionCode === selectedApt.regionCode);
            return (
              <button
                className="ui-btn"
                style={{ ...styles.btn, width: 'auto', padding: '7px 12px', fontSize: 12, background: isPinned ? PALETTE.accentDark : undefined }}
                disabled={!isPinned && pinnedComplexes.length >= 5}
                onClick={() => {
                  const key = { apt: selectedApt.apt, dong: selectedApt.dong, regionCode: selectedApt.regionCode };
                  setPinnedComplexes((prev) => (isPinned
                    ? prev.filter((p) => !(p.apt === key.apt && p.dong === key.dong && p.regionCode === key.regionCode))
                    : prev.length >= 5 ? prev : [...prev, key]));
                }}
              >
                {isPinned ? '✓ 비교 목록에 있음' : `📊 단지 비교에 추가 (${pinnedComplexes.length}/5)`}
              </button>
            );
          })()}
        </div>
  );

  const bAlert = (
        <div style={{ marginBottom: 14 }}>
          {!alertFormOpen ? (
            <button className="ui-btn" style={{ ...styles.btn, width: 'auto', padding: '7px 12px', fontSize: 12 }} onClick={() => setAlertFormOpen(true)}>
              🔔 이 단지 가격 알림 등록
            </button>
          ) : (
            <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 10, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <select value={alertDirection} onChange={(e) => setAlertDirection(e.target.value)} style={{ ...styles.select, width: 'auto', fontSize: 12 }}>
                <option value="below">이하로 떨어지면</option>
                <option value="above">이상으로 오르면</option>
              </select>
              <input
                type="number"
                placeholder="목표가(억원)"
                value={alertTargetPrice}
                onChange={(e) => setAlertTargetPrice(e.target.value)}
                style={{ width: 100, padding: '6px 8px', borderRadius: 6, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
              />
              <button className="ui-btn" style={{ ...styles.btn, width: 'auto', padding: '6px 12px', fontSize: 12 }} onClick={submitAlert} disabled={alertSaving}>
                {alertSaving ? '등록 중...' : '등록'}
              </button>
              <span style={{ fontSize: 11, color: PALETTE.textMuted, cursor: 'pointer' }} onClick={() => setAlertFormOpen(false)}>취소</span>
            </div>
          )}
          <p style={{ fontSize: 9.5, color: PALETTE.textMuted, margin: '4px 0 0' }}>
            등록한 알림은 "즐겨찾기" 탭에서 관리할 수 있어요. 매일 자동으로 확인해서 조건을 만족하면 알려드려요.
          </p>
        </div>
  );

  const bSchoolsLoading = schoolsLoading && nearbySchools.length === 0 && (
          <p style={{ fontSize: 11, color: PALETTE.textMuted, marginBottom: 10 }}>인근 학교 찾는 중...</p>
        );

  const bSchools = nearbySchools.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {nearbySchools.map((s) => (
              <span key={s.name} style={styles.chip}>{s.name} ({s.kind}{s.foundType ? `·${s.foundType}` : ''})</span>
            ))}
          </div>
        );

  const bAreaChips = aptHistoryAreaOptions.length > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, color: PALETTE.textMuted }} title="공급면적 기준 평형(추정). 괄호 안은 전용면적이에요.">평형</span>
            <button
              onClick={() => { setHistoryAreaFilter('all'); setHistoryListLimit(30); }}
              style={{
                border: `1px solid ${historyAreaFilter === 'all' ? PALETTE.accent : PALETTE.border}`,
                background: historyAreaFilter === 'all' ? PALETTE.accentSoft : 'transparent',
                color: historyAreaFilter === 'all' ? PALETTE.accentDark : PALETTE.textSecondary,
                borderRadius: 8, padding: '3px 8px', fontSize: 11, cursor: 'pointer',
              }}
            >
              전체
            </button>
            {aptHistoryAreaOptions.map((o) => (
              <button
                key={o.value}
                onClick={() => { setHistoryAreaFilter(o.value); setHistoryListLimit(30); }}
                style={{
                  border: `1px solid ${historyAreaFilter === o.value ? PALETTE.accent : PALETTE.border}`,
                  background: historyAreaFilter === o.value ? PALETTE.accentSoft : 'transparent',
                  color: historyAreaFilter === o.value ? PALETTE.accentDark : PALETTE.textSecondary,
                  borderRadius: 8, padding: '3px 8px', fontSize: 11, cursor: 'pointer',
                }}
              >
                {o.label} ({o.count})
              </button>
            ))}
          </div>
        );

  const bTrendToggle = aptHistoryAreaOptions.length > 1 && (
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            {[['single', '고른 평형만'], ['compare', '평형별 겹쳐보기']].map(([k, l]) => (
              <button
                key={k}
                onClick={() => setTrendViewMode(k)}
                style={{
                  border: `1px solid ${trendViewMode === k ? PALETTE.accent : PALETTE.border}`,
                  background: trendViewMode === k ? PALETTE.accentSoft : 'transparent',
                  color: trendViewMode === k ? PALETTE.accentDark : PALETTE.textSecondary,
                  borderRadius: 8, padding: '4px 10px', fontSize: 11.5, cursor: 'pointer',
                }}
              >
                {l}
              </button>
            ))}
          </div>
        );

  const bTrendSingle = trendViewMode === 'single' && aptTrendData.length > 1 && (
          <div style={{ width: '100%', height: 160, marginBottom: 16 }}>
            <ResponsiveContainer>
              <LineChart data={aptTrendData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={PALETTE.border} vertical={false} />
                <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={10} tickLine={false} />
                <YAxis stroke={PALETTE.textMuted} fontSize={10} tickLine={false} width={46} />
                <Tooltip
                  contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                  labelStyle={{ color: PALETTE.textPrimary }}
                  formatter={(v) => `${v.toLocaleString()}만원`}
                />
                <Line type="monotone" dataKey="가격" stroke={PALETTE.accent} strokeWidth={2} dot={{ r: 3 }} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        );

  const bTrendCompare = trendViewMode === 'compare' && aptTrendByArea.data.length > 1 && (
          <div style={{ width: '100%', height: 180, marginBottom: 16 }}>
            <ResponsiveContainer>
              <LineChart data={aptTrendByArea.data} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={PALETTE.border} vertical={false} />
                <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={10} tickLine={false} />
                <YAxis stroke={PALETTE.textMuted} fontSize={10} tickLine={false} width={46} />
                <Tooltip
                  contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                  labelStyle={{ color: PALETTE.textPrimary }}
                  formatter={(v) => (v == null ? '-' : `${v.toLocaleString()}만원`)}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {aptTrendByArea.seriesKeys.map((k, i) => (
                  <Line key={k} type="monotone" dataKey={k} stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={2} dot={{ r: 2 }} connectNulls />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        );

  const bVolumeChart = aptVolumeData.length > 1 && (
          <div style={{ width: '100%', height: 90, marginBottom: 16 }}>
            <ResponsiveContainer>
              <BarChart data={aptVolumeData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={10} tickLine={false} />
                <YAxis stroke={PALETTE.textMuted} fontSize={10} tickLine={false} width={30} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                  labelStyle={{ color: PALETTE.textPrimary }}
                  formatter={(v) => `${v}건`}
                />
                <Bar dataKey="건수" fill={PALETTE.down} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '2px 0 0', textAlign: 'center' }}>월별 거래건수</p>
          </div>
        );

  // v197: 주변 34평 시세 — 아래 "주변 단지 비교"와 같은 반경 안 단지들의 조회 기간 34평 거래 중간값을 막대로 비교한다.
  const peerTop = peer34 ? peer34.rows.slice(0, 10) : [];
  const peerRows = peer34 && peer34.self && !peerTop.includes(peer34.self) ? [...peerTop, peer34.self] : peerTop;
  const peerMax = peerRows.reduce((m, r) => Math.max(m, r.median), 0);
  const bPeer34 = peer34 && peer34.rows.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>주변 34평 {isRent ? '전세' : '시세'}</span>
              <div style={{ display: 'flex', gap: 4 }}>
                {[[500, '500m'], [1000, '1km'], [2000, '2km']].map(([r, l]) => (
                  <button
                    key={r}
                    onClick={() => setNearbyRadius(r)}
                    style={{
                      border: `1px solid ${nearbyRadius === r ? PALETTE.accent : PALETTE.border}`,
                      background: nearbyRadius === r ? PALETTE.accentSoft : 'transparent',
                      color: nearbyRadius === r ? PALETTE.accentDark : PALETTE.textSecondary,
                      borderRadius: 8, padding: '3px 9px', fontSize: 11, cursor: 'pointer',
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ fontSize: 11.5, marginBottom: 6, lineHeight: 1.5 }}>
              {!peer34.self ? (
                '이 단지는 조회 기간에 34평 거래가 없어서, 주변 단지 34평 시세만 보여 줘요.'
              ) : peer34.peerCount === 0 ? (
                <>이 단지 34평 <b>{fmtWon(peer34.self.median)}</b> · 이 반경 안에 34평 거래가 있는 다른 단지가 없어요. 반경을 넓혀 보세요.</>
              ) : (
                <>
                  이 단지 34평 <b>{fmtWon(peer34.self.median)}</b> · 반경 안 {peer34.rows.length}개 단지 중 <b>{peer34.rank}번째</b>로 비싸요 ·
                  주변 중간값 {fmtWon(peer34.peerMedian)} 대비{' '}
                  <b style={{ color: peer34.diffPct > 0 ? PALETTE.up : peer34.diffPct < 0 ? PALETTE.down : PALETTE.textPrimary }}>{fmtPct(peer34.diffPct)}</b>
                </>
              )}
            </div>
            {peerRows.map((r) => (
              <div key={r.key} title={`${r.n}건 · ${r.self ? '이 단지' : r.distance < 50 ? `같은 동(${r.dong})` : `약 ${Math.round(r.distance).toLocaleString()}m`}`} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, marginBottom: 3 }}>
                <span style={{ width: '36%', flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: r.self ? 800 : 500 }}>
                  {peer34.rows.indexOf(r) + 1}. {r.apt}
                </span>
                <span style={{ flex: 1, height: 8, background: PALETTE.panelAlt, borderRadius: 4, overflow: 'hidden' }}>
                  <span style={{ display: 'block', height: '100%', width: `${peerMax ? (r.median / peerMax) * 100 : 0}%`, background: r.self ? PALETTE.accent : PALETTE.borderStrong, borderRadius: 4 }} />
                </span>
                <span style={{ width: 52, flexShrink: 0, textAlign: 'right', fontWeight: r.self ? 800 : 600 }}>{fmtWon(r.median)}</span>
              </div>
            ))}
            <div style={{ fontSize: 10, color: PALETTE.textMuted, marginTop: 3 }}>
              조회 기간의 34평(공급 33~35평, 전용 약 84㎡) 거래 중간값이에요. 줄에 마우스를 대면 건수·거리가 보여요. 위치를 못 찾은 단지는 동 중심 기준이라 거리가 근사치예요.
            </div>
          </div>
        );

  const bRadiusSummary = radiusSummary && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 }}>
            {radiusSummary.map((r) => (
              <div key={r.radius} style={{ background: PALETTE.panelAlt, borderRadius: 8, padding: '8px 10px', textAlign: 'center' }}>
                <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{r.radius < 1000 ? `${r.radius}m` : `${r.radius / 1000}km`} 이내</div>
                <div style={{ fontSize: 13, fontWeight: 800, marginTop: 2 }}>단지 {r.count}개</div>
                <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{r.avg != null ? `평균 ${fmtManwon(Math.round(r.avg))}` : '가격정보 없음'}</div>
              </div>
            ))}
          </div>
        );

  const bRadiusCard = (
        <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 12, marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700 }}>주변 단지 비교</span>
            <div style={{ display: 'flex', gap: 4 }}>
              {[[500, '500m'], [1000, '1km'], [2000, '2km']].map(([r, l]) => (
                <button
                  key={r}
                  onClick={() => setNearbyRadius(r)}
                  style={{
                    border: `1px solid ${nearbyRadius === r ? PALETTE.accent : PALETTE.border}`,
                    background: nearbyRadius === r ? PALETTE.accentSoft : 'transparent',
                    color: nearbyRadius === r ? PALETTE.accentDark : PALETTE.textSecondary,
                    borderRadius: 8, padding: '3px 9px', fontSize: 11, cursor: 'pointer',
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          {nearbyComplexes.length === 0 ? (
            <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: 0 }}>이 반경 안에 좌표가 확인된 다른 단지가 없어요. 반경을 넓혀보세요.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={{ ...styles.th, fontSize: 10.5 }}>단지</th>
                    <th style={{ ...styles.th, fontSize: 10.5 }}>거리</th>
                    <th style={{ ...styles.th, fontSize: 10.5 }}>최근 거래가</th>
                    <th style={{ ...styles.th, fontSize: 10.5 }}>평당가</th>
                  </tr>
                </thead>
                <tbody>
                  {nearbyComplexes.map((c) => (
                    <tr key={c.key} style={{ cursor: 'pointer' }} onClick={() => setSelectedApt({ apt: c.apt, dong: c.dong, regionCode: c.regionCode, lat: c.lat, lng: c.lng })}>
                      <td style={{ ...styles.td, fontSize: 11.5, color: PALETTE.accent }}>{c.apt}<div style={{ fontSize: 9.5, color: PALETTE.textMuted }}>{c.dong}</div></td>
                      <td style={{ ...styles.td, fontSize: 11.5 }}>{c.distance < 1000 ? `${Math.round(c.distance)}m` : `${(c.distance / 1000).toFixed(1)}km`}</td>
                      <td style={{ ...styles.td, fontSize: 11.5 }}>{c.latestPrice != null ? fmtWon(c.latestPrice) : '-'}</td>
                      <td style={{ ...styles.td, fontSize: 11.5 }}>{c.latestPyeong != null ? fmtManwon(Math.round(c.latestPyeong)) : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p style={{ fontSize: 9.5, color: PALETTE.textMuted, margin: '8px 0 0' }}>
            동 중심좌표 기준 거리라 실제 위치와 다소 차이가 있을 수 있어요.
          </p>
        </div>
  );

  const bSimilar = similarComplexes.length > 0 && (
          <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 12, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12.5, fontWeight: 700 }}>비교 조건이 유사한 단지</span>
              <button
                className="ui-btn"
                style={{ ...styles.btn, width: 'auto', padding: '4px 9px', fontSize: 10.5 }}
                onClick={() => {
                  const keys = new Set(similarComplexes.map((c) => `${c.regionCode}|${c.dong}|${c.apt}`));
                  keys.add(`${selectedApt.regionCode}|${selectedApt.dong}|${selectedApt.apt}`);
                  setMapFocusKeys(keys);
                  setSelectedApt(null);
                  setViewMode('map');
                }}
              >
                🗺️ 지도에서 보기
              </button>
            </div>
            <p style={{ fontSize: 10, color: PALETTE.textMuted, margin: '4px 0 8px' }}>
              평형(±5평)·가격·거리를 종합해 가까운 순이에요. 준공연도·세대수는 아직 전체 비교에 못 써요(지금 보는 단지에만 있어요).
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 8 }}>
              {similarComplexes.map((c) => (
                <div
                  key={`${c.regionCode}|${c.dong}|${c.apt}`}
                  onClick={() => setSelectedApt({ apt: c.apt, dong: c.dong, regionCode: c.regionCode })}
                  style={{ background: PALETTE.panel, borderRadius: 8, padding: 9, cursor: 'pointer', border: `1px solid ${PALETTE.border}` }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.apt}</div>
                  <div style={{ fontSize: 10, color: PALETTE.textMuted, margin: '2px 0' }}>{fmtArea(c.area)} · {labelFor(c.regionCode)}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <b style={{ fontSize: 12 }}>{fmtManwon(Math.round(c.unitPrice))}/평</b>
                    <span style={{ fontSize: 10, color: c.priceDiffPct > 0 ? PALETTE.up : c.priceDiffPct < 0 ? PALETTE.down : PALETTE.textMuted }}>
                      {fmtPct(c.priceDiffPct)}
                    </span>
                  </div>
                  <div style={{ fontSize: 9.5, color: PALETTE.textMuted, marginTop: 3 }}>
                    {c.distance != null && `${c.distance < 1000 ? `${Math.round(c.distance)}m` : `${(c.distance / 1000).toFixed(1)}km`} · `}
                    평형 {c.pyeongDiff > 0 ? '+' : ''}{c.pyeongDiff.toFixed(0)}평
                  </div>
                </div>
              ))}
            </div>
          </div>
        );

  const bHistory = (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ ...styles.th, width: 60 }}>동</th>
                <th style={{ ...styles.th, width: 90 }}>계약일</th>
                <th style={{ ...styles.th, width: 130 }}>전용면적</th>
                <th style={{ ...styles.th, width: 50 }}>층</th>
                {isRent ? (
                  <>
                    <th style={{ ...styles.th, width: 55 }}>구분</th>
                    <th style={{ ...styles.th, width: 110 }}>보증금</th>
                    <th style={{ ...styles.th, width: 90 }}>월세</th>
                  </>
                ) : (
                  <th style={{ ...styles.th, width: 120 }}>거래금액</th>
                )}
              </tr>
            </thead>
            <tbody>
              {aptHistoryFiltered.slice(0, historyListLimit).map((t, i) => (
                <tr key={i}>
                  <td style={styles.td}>{t.aptDong ? `${t.aptDong}동` : '-'}</td>
                  <td style={styles.td}>{t.year}.{t.month}.{t.day}</td>
                  <td style={styles.td}>{fmtArea(t.area)}</td>
                  <td style={styles.td}>{t.floor}층</td>
                  {isRent ? (
                    <>
                      <td style={styles.td}>{t.isJeonse ? '전세' : '월세'}</td>
                      <td style={styles.td}>{fmtWon(t.deposit)}</td>
                      <td style={styles.td}>{t.isJeonse ? '-' : `${t.monthlyRent.toLocaleString()}만원`}</td>
                    </>
                  ) : (
                    <td style={styles.td}>{fmtWon(t.amount)}</td>
                  )}
                </tr>
              ))}
              {aptHistoryFiltered.length === 0 && (
                <tr><td style={styles.td} colSpan={isRent ? 7 : 5}>표시할 거래 내역이 없습니다.</td></tr>
              )}
            </tbody>
          </table>
          {aptHistoryFiltered.length > historyListLimit && (
            <div style={{ textAlign: 'center', marginTop: 10 }}>
              <button
                className="ui-btn"
                style={{ ...styles.btn, width: 'auto', padding: '7px 16px', fontSize: 12 }}
                onClick={() => setHistoryListLimit((n) => n + 30)}
              >
                더보기 ({aptHistoryFiltered.length - historyListLimit}건 더 있음)
              </button>
            </div>
          )}
        </div>
  );

  // 모달(다른 탭): 예전 순서 그대로.
  const detailBody = (
    <>
      {bSubtitle}
      {bSummaryCards}
      {bSampleInfo}
      {bJeonseTrend}
      {bGapTable}
      {bGapTrend}
      {bVolumeBanner}
      {bAcqCalc}
      {bGongsiLoading}
      {bTerrainLoading}
      {bTerrainSun}
      {bPoiLoading}
      {bPoi}
      {bGongsi}
      {bSwapCalc}
      {bBasicInfo}
      {bCompareBtn}
      {bAlert}
      {bSchoolsLoading}
      {bSchools}
      {bAreaChips}
      {bTrendToggle}
      {bTrendSingle}
      {bTrendCompare}
      {bVolumeChart}
      {bPeer34}
      {bRadiusSummary}
      {bRadiusCard}
      {bSimilar}
      {bHistory}
    </>
  );

  // 패널(지도 탭)에서는 같은 덩어리를 주제별 섹션으로 묶는다. (내용은 위와 같고 배치만 다르다)
  const yoyText = (() => {
    if (!aptSummary || aptSummary.yoyChange == null) return <span style={{ color: PALETTE.textMuted }}>-</span>;
    if (aptSummary.yoyLowSample) return <span style={{ color: PALETTE.textMuted }}>표본 부족</span>;
    return (
      <b style={{ color: aptSummary.yoyChange > 0 ? PALETTE.up : aptSummary.yoyChange < 0 ? PALETTE.down : PALETTE.textPrimary }}>
        {fmtPct(aptSummary.yoyChange)}
      </b>
    );
  })();
  const summaryLine = aptSummary ? (
    <>
      {aptSummary.recentAvg != null || !aptSummary.latest ? (
        <>
          <span style={{ color: PALETTE.textMuted }}>최근 3개월 평균 </span>
          <b>{aptSummary.recentAvg != null ? fmtWon(aptSummary.recentAvg) : '-'}</b>
        </>
      ) : (
        // v285: 최근 3개월 거래가 없으면 가장 최근 거래(평형·날짜)로
        <>
          <span style={{ color: PALETTE.textMuted }}>최근 거래 </span>
          <b data-summary-latest="1">{fmtWon(aptSummary.latest.price)}</b>
          <span style={{ color: PALETTE.textMuted, fontSize: '0.92em' }}> ({supplyPyeong(aptSummary.latest.area)}평 · {aptSummary.latest.date})</span>
        </>
      )}
      <span style={{ color: PALETTE.textMuted }}> · 1년 전 대비 </span>
      {yoyText}
      <span style={{ color: PALETTE.textMuted }}> · 최고가 </span>
      <b>{aptSummary.maxPrice != null ? fmtWon(aptSummary.maxPrice) : '-'}</b>
    </>
  ) : (aptHistoryLoading ? <span style={{ color: PALETTE.textMuted }}>거래 내역 불러오는 중...</span> : null);

  // v241: 지도 탭 단지 상세 맨 위 — 세대수·동수·준공·시공사를 한눈에(아실·호갱노노처럼).
  const hhRaw = aptBasicInfo?.households ?? locSummary?.households ?? null;
  const hhNum = Number(String(hhRaw ?? '').replace(/,/g, ''));
  const useY = parseInt(String(aptBasicInfo?.useDate || '').slice(0, 4), 10);
  const tradeBuildY = parseInt(String(aptHistory.find((t) => t.buildYear)?.buildYear || ''), 10);
  const builtY = Number.isFinite(useY) ? useY : Number.isFinite(tradeBuildY) ? tradeBuildY : null;
  const builtAge = builtY ? new Date().getFullYear() - builtY : null;
  const infoTiles = [
    ['세대수', Number.isFinite(hhNum) && hhNum > 0 ? `${hhNum.toLocaleString()}세대` : null],
    ['동수', aptBasicInfo?.dongCount ? `${aptBasicInfo.dongCount}개동` : null, aptBasicInfo?.raw?.kaptTopFloor ? `최고 ${aptBasicInfo.raw.kaptTopFloor}층` : null],
    ['준공', builtY ? `${builtY}년` : null, builtAge != null ? `${builtAge}년차 · ${builtAge <= 5 ? '신축' : builtAge <= 10 ? '준신축' : builtAge <= 20 ? '구축' : '노후'}` : null],
    ['시공사', aptBasicInfo?.builder || null],
  ];
  // v242: 푸른 그라데이션 카드 — 단지 이름·주소, 핵심 4칸, 역·학교·규제 칩을 한 장에.
  const heroChip = { display: 'inline-flex', alignItems: 'center', gap: 4, background: 'rgba(255,255,255,0.16)', color: '#fff', borderRadius: 999, padding: '4px 10px', fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap' };
  const heroTiles = infoTiles.filter(([, val]) => val || aptHistoryLoading); // 자료에 없는 칸은 다 불러온 뒤엔 뺀다
  const bComplexInfo = (
    <div
      data-complex-info="1"
      style={{
        background: `linear-gradient(135deg, ${BLUE.deep} 0%, ${BLUE.primary} 100%)`, color: '#fff', borderRadius: 16,
        padding: '14px 14px 12px', marginBottom: 12, boxShadow: '0 10px 24px rgba(37,99,235,0.25)',
      }}
    >
      <div style={{ fontSize: 11.5, opacity: 0.8 }}>{labelFor(selectedApt.regionCode)} {selectedApt.dong}</div>
      <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: '-0.02em', margin: '1px 0 10px' }}>{selectedApt.apt}</div>
      {heroTiles.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(heroTiles.length, 2)}, minmax(0, 1fr))`, gap: 6 }}>
          {heroTiles.map(([k, val, sub]) => (
            <div key={k} style={{ background: 'rgba(255,255,255,0.12)', borderRadius: 12, padding: '9px 11px', minWidth: 0 }}>
              <div style={{ fontSize: 10.5, opacity: 0.75, fontWeight: 600 }}>{k}</div>
              <div style={{ fontSize: 15.5, fontWeight: 800, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={val || ''}>
                {val || <span style={{ opacity: 0.6, fontWeight: 500, fontSize: 12 }}>…</span>}
              </div>
              {sub && <div style={{ fontSize: 10.5, opacity: 0.8 }}>{sub}</div>}
            </div>
          ))}
        </div>
      )}
      {(locParts.length > 0 || isRegulatedByCode(selectedApt.regionCode) || nearestStationInfo) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
          {isRegulatedByCode(selectedApt.regionCode) && <span style={{ ...heroChip, background: 'rgba(255,255,255,0.92)', color: BLUE.deep }}>규제지역</span>}
          {nearestStationInfo && <span style={heroChip}>🚇 {nearestStationInfo.name}역 도보 {nearestStationInfo.walkMin}분</span>}
          {locParts.filter((p) => !p.startsWith('🏢') && !(nearestStationInfo && p.startsWith('🚇'))).map((p) => <span key={p} style={heroChip}>{p}</span>)}
        </div>
      )}
    </div>
  );

  const panelBody = (
    <>
      <DetailSections
        summaryLine={summaryLine}
        sections={[
          { id: 'info', title: '단지 정보', defaultOpen: true, blocks: [bTopActions, bComplexInfo, bGongsiLoading, bGongsi] },
          {
            id: 'trade',
            title: '실거래가',
            defaultOpen: true,
            blocks: [(
              <ComplexTradePanel
                key="trade"
                selectedApt={selectedApt}
                aptHistory={aptHistory}
                aptHistoryLoading={aptHistoryLoading}
                aptHistoryFullRange={aptHistoryFullRange}
                loadFullAptHistory={loadFullAptHistory}
                isRent={isRent}
                tradeEndpoint={tradeEndpoint}
                rentEndpoint={rentEndpoint}
                dailyNews={dailyNews}
              />
            )],
          },
          { id: 'summary', title: '시세 요약', defaultOpen: true, blocks: [bSummaryCards, bJeonseTrend, bGapTable, bGapTrend, bVolumeBanner, bVolumeChart, bCompareBtn, bAlert] },
          { id: 'location', title: '입지', defaultOpen: true, blocks: [bTerrainLoading, bTerrainSun, bPoiLoading, bPoi, bSchoolsLoading, bSchools] },
          { id: 'nearby', title: '주변·비교', defaultOpen: true, blocks: [bPeer34, bRadiusSummary, bRadiusCard, bSimilar] },
          { id: 'safety', title: '전세 안전진단', defaultOpen: true, blocks: [bJeonseSafety] },
          { id: 'calc', title: '계산기', defaultOpen: false, blocks: [bAcqCalc, bSwapCalc] },
        ]}
      />
    </>
  );

  if (isPanel) {
    return (
      <FloatingWindow
        title={`${selectedApt.apt} (${selectedApt.dong})`}
        onClose={() => setSelectedApt(null)}
        onInsetChange={onPanelInsetChange}
      >
        {panelBody}
      </FloatingWindow>
    );
  }

  return (
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(30,28,24,0.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 16,
      }}
      onClick={() => setSelectedApt(null)}
    >
      <div
        style={{
          background: PALETTE.panel, borderRadius: 18, padding: 20, width: '100%', maxWidth: 640,
          maxHeight: '80vh', overflowY: 'auto', border: `1px solid ${PALETTE.border}`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, letterSpacing: '-0.01em', margin: 0 }}>
            {selectedApt.apt} ({selectedApt.dong})
          </h2>
          <X size={18} style={{ cursor: 'pointer', color: PALETTE.textMuted }} onClick={() => setSelectedApt(null)} />
        </div>
        <div style={{ marginTop: 6 }}>{bTopActions}</div>
        {detailBody}
      </div>
    </div>
  );
}
