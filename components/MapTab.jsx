import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import NaverChoropleth from './NaverChoropleth';
import KakaoChoropleth from './KakaoChoropleth';
import PinnedCompareDrawer from './PinnedCompareDrawer';
import RecentTradesFeed from './RecentTradesFeed';
import { useRedevMap, RedevCard, RedevStatus } from './RedevLayer';
import MapFloatPanel, { useContainerBox, useDragPos, clampPos } from './MapFloatPanel';
import { ymdShort } from '../lib/peak-drop';
import { classifyListOnly } from '../lib/complex-match';
import { uniqueRegionLabel } from '../lib/regions';
import { PALETTE, fmtWon, fmtArea, fmtPct, monthLabel, APP_BUILD } from '../lib/ui-helpers';
import { pinnedKeyOf } from '../lib/compare-grid';
import { changeCap, changeColor, formatChange, lastCompleteYm } from '../lib/market-change';
import { SIGNALS, signalColor, signalLabel } from '../lib/market-signal';

const PIN_PRICE_KEY = 'apt-dashboard-pin-price';
const GAP_FILTER_KEY = 'apt-dashboard-gap-filters'; // v215
const NO_VALUES = []; // v269: 시세 표시를 껐을 때 색칠 값(참조가 늘 같아야 지도가 다시 그리지 않는다)
const PIN_PRICE_MODES = [['deal', '최근 거래'], ['p34', '34평'], ['unit', '평당가']];
// v237: 거래 건수 비교에 쓰는 마지막 달(신고 기한이 끝난 달)을 "2026.09"처럼.
const fmtCompleteYm = () => { const ym = lastCompleteYm(); return `${Math.floor(ym / 100)}.${String(ym % 100).padStart(2, '0')}`; };

// 지도 탭 전체(왼쪽 패널 + 지도 + 툴바 + 단지 탐색 패널). app/page.jsx 안에 있던
// viewMode === 'map' 블록과 renderSeoulMap()을 그대로 옮긴 것으로, 로직은 바꾸지 않았다.
export default function MapTab({
  selectedApt,
  pinnedComplexes, setPinnedComplexes, complexCompare,
  panelOpen, setPanelOpen, sidebarInner, styles,
  mapError, seoulMapData, addRegionAndFetch, focusLatLng,
  mapFocusMatches, budgetMatches, priceMoveMatches, mapComplexes,
  setSelectedApt, dongMapData, setMapZoomTier, setMapViewportBounds, setVisibleMarkerCount, visibleStations,
  schoolLayerOn, setSchoolLayerOn, visibleSchoolLocations, schoolLocationsLoading,
  geocodeStats, setGeocodeStats, mapZoomTier, detailInset = 420, setViewMode,
  dealType, setDealTypeSafe, isRone, isRatio, isRent,
  mapColorMode, setMapColorMode,
  budgetSearchOpen, setBudgetSearchOpen, budgetAmount, setBudgetAmount,
  dongLayerOn, setDongLayerOn,
  subwayLayerOn, setSubwayLayerOn,
  priceMoveFilter, setPriceMoveFilter,
  setMapFocusKeys,
  selected, allTx, visibleMarkerCount,
  months, timelineMonth, setTimelineMonth,
  mapPanelMinimized, setMapPanelMinimized,
  mapViewportBounds, mapPanelList,
  mapComplexCoordByKey, codeToLatLng, setFocusLatLng,
  unitSizeFilter, setUnitSizeFilter, buildYearFilter, setBuildYearFilter,
  complexGapList, setGapListOn, browseRegionCount = 0,
  peakDropList = null, peakProgress = null, setPeakListOn,
  stationInfoOf, listStation = 'all', setListStation, listGeoTick = 0,
  schoolInfoOf, listSchool = 'all', setListSchool, elemSchools = null,
  householdsOf, listHH = 'all', setListHH, hhData = null,
  setSchoolWanted, setHhWanted, setPanelCover, onPickComplex, areaBubbles, dailyPill = null,
  marketLayerOn = true, toggleMarketLayer = null, molitIssueAt = 0,
}) {
  const [layerPanelOpen, setLayerPanelOpen] = useState(false);
  const [molitDismissed, setMolitDismissed] = useState(0); // v273: 닫은 장애 안내(그 시각)
  // v222: 주소 끝에 ?map=kakao를 붙이면 네이버 키가 있어도 카카오 대체 지도로 본다(대체 지도 확인용).
  // 첫 렌더는 서버와 같게(네이버) 그리고, 화면에 붙은 뒤에 바꾼다(하이드레이션 불일치 방지).
  const [forceKakao, setForceKakao] = useState(false);
  const redevMap = useRedevMap(mapViewportBounds); // v356: 재개발 구역
  useEffect(() => {
    try { if (new URLSearchParams(window.location.search).get('map') === 'kakao' && process.env.NEXT_PUBLIC_KAKAO_MAP_KEY) setForceKakao(true); } catch (e) { /* 무시 */ }
  }, []);
  // v221: "목록만" 단지(단지 목록에는 있지만 조회 기간 거래가 없는 단지) 핀을 끌 수 있게 — 가격 없는 핀이 많아 지도가 복잡했다.
  // 기본은 예전처럼 보임. 고른 값은 기억한다. 비교함(★) 단지는 끄더라도 남긴다.
  const [showListOnly, setShowListOnly] = useState(true);
  useEffect(() => {
    try { if (window.localStorage.getItem('apt-dashboard-listonly-pins') === '0') setShowListOnly(false); } catch (e) { /* 무시 */ }
  }, []);
  const toggleListOnly = () => setShowListOnly((v) => {
    try { window.localStorage.setItem('apt-dashboard-listonly-pins', v ? '0' : '1'); } catch (e) { /* 무시 */ }
    return !v;
  });
  const [listOnlyOpen, setListOnlyOpen] = useState(false);
  const [panelView, setPanelView] = useState('complexes'); // 오른쪽 패널: 'complexes'(단지) | 'trades'(최근 거래·신고가) | 'gap'(34평 갭 순위, v200)
  // v201: 갭 순위 조건 — 준공 연식(년 이내, 'all'이면 전체)·34평 매매 최소 건수.
  const [gapAge, setGapAge] = useState('all');
  const [gapMinN, setGapMinN] = useState(2);
  const [gapStation, setGapStation] = useState('all'); // v204: 가장 가까운 지하철역까지 직선거리(m) 이내, 'all'이면 전체
  // v214: 초등학교 거리·세대수 조건(단지 탭과 같은 자료를 쓰되 조건은 따로). 학교 위치·세대수는 받기 전엔 거르지 않는다.
  const [gapSchool, setGapSchool] = useState('all'); // 'all' | '300' | '500' (m 이내)
  const [gapHH, setGapHH] = useState('all'); // 'all' | '300' | '500' | '1000' (세대 이상)
  const gapRows = useMemo(() => {
    if (!complexGapList) return null;
    const thisYear = new Date().getFullYear();
    return complexGapList.filter((g) => {
      if (g.nSale < gapMinN) return false;
      if (gapAge !== 'all' && !(g.buildYear && thisYear - g.buildYear <= Number(gapAge))) return false;
      if (gapStation !== 'all' && !(g.stationM != null && g.stationM <= Number(gapStation))) return false;
      if (gapSchool !== 'all' && schoolInfoOf && elemSchools) {
        const sc = schoolInfoOf(g.regionCode, g.dong, g.apt);
        if (sc == null || sc.m > Number(gapSchool)) return false;
      }
      if (gapHH !== 'all' && householdsOf) {
        const h = householdsOf(g.regionCode, g.dong, g.apt);
        if (h !== undefined && (h == null || h < Number(gapHH))) return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complexGapList, gapAge, gapMinN, gapStation, gapSchool, gapHH, elemSchools, hhData]);
  // v215: 갭 순위 조건을 이 브라우저에 기억한다(localStorage apt-dashboard-gap-filters). 저장 effect의 첫 실행은 건너뛴다.
  const gapFilterSaveRef = useRef(false);
  useEffect(() => {
    try {
      const v = JSON.parse(window.localStorage.getItem(GAP_FILTER_KEY) || 'null');
      if (v && typeof v === 'object') {
        if (['all', '10', '15', '20'].includes(v.age)) setGapAge(v.age);
        if ([2, 5, 10].includes(v.minN)) setGapMinN(v.minN);
        if (['all', '500', '1000'].includes(v.station)) setGapStation(v.station);
        if (['all', '300', '500'].includes(v.school)) setGapSchool(v.school);
        if (['all', '300', '500', '1000'].includes(v.hh)) setGapHH(v.hh);
      }
    } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
  }, []);
  useEffect(() => {
    if (!gapFilterSaveRef.current) { gapFilterSaveRef.current = true; return; }
    try {
      window.localStorage.setItem(GAP_FILTER_KEY, JSON.stringify({ age: gapAge, minN: gapMinN, station: gapStation, school: gapSchool, hh: gapHH }));
    } catch (e) { /* 저장 실패는 무시 */ }
  }, [gapAge, gapMinN, gapStation, gapSchool, gapHH]);
  const gapFilterOn = gapAge !== 'all' || gapMinN !== 2 || gapStation !== 'all' || gapSchool !== 'all' || gapHH !== 'all';
  const resetGapFilters = () => { setGapAge('all'); setGapMinN(2); setGapStation('all'); setGapSchool('all'); setGapHH('all'); };
  // 갭 순위 탭에서 학교·세대수 조건을 켜면 page.jsx가 그 자료를 받도록 알린다.
  useEffect(() => {
    if (setSchoolWanted) setSchoolWanted(panelView === 'gap' && gapSchool !== 'all');
    if (setHhWanted) setHhWanted(panelView === 'gap' && gapHH !== 'all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelView, gapSchool, gapHH]);
  // 갭 순위 탭을 열었을 때만 page.jsx가 전월세를 받아 계산한다. 매매가 아니면 탭이 없으므로 단지 탭으로 돌린다.
  useEffect(() => {
    if ((panelView === 'gap' || panelView === 'peak') && dealType !== 'trade') { setPanelView('complexes'); return; }
    if (setGapListOn) setGapListOn(panelView === 'gap');
    if (setPeakListOn) setPeakListOn(panelView === 'peak'); // v225: 전고점 탭을 열 때만 8년치 매매를 받는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelView, dealType]);
  // v225: 전고점 대비 조건 — 평형(공급 평 기준), 최근 거래 시점, 받은 기간 전체 거래 수, 정렬(많이 내린 순 / 전고점에 가까운 순).
  const [peakSize, setPeakSize] = useState('all'); // 'all' | 'u20' | '20s' | '30s' | '40p'
  const [peakRecent, setPeakRecent] = useState('12'); // '12' | '6' (개월 안에 거래가 있는 평형만)
  const [peakMinN, setPeakMinN] = useState(3);
  const [peakSort, setPeakSort] = useState('drop'); // 'drop' | 'near'
  const peakRows = useMemo(() => {
    if (!peakDropList) return null;
    const d = new Date();
    const cut = new Date(d.getFullYear(), d.getMonth() - (Number(peakRecent) - 1), 1);
    const cutYmd = cut.getFullYear() * 10000 + (cut.getMonth() + 1) * 100 + 1;
    const sizeOk = (p) => (peakSize === 'all' ? true : peakSize === 'u20' ? p < 20 : peakSize === '20s' ? p >= 20 && p < 30 : peakSize === '30s' ? p >= 30 && p < 40 : p >= 40);
    const rows = peakDropList.filter((r) => r.latestDate >= cutYmd && r.n >= peakMinN && sizeOk(r.pyeong));
    return peakSort === 'near' ? [...rows].sort((a, b) => b.dropPct - a.dropPct) : rows;
  }, [peakDropList, peakSize, peakRecent, peakMinN, peakSort]);
  // 숫자 원을 누르면 그 안의 단지 목록을 오른쪽 패널에 보여준다(갈라질 수 있으면 지도도 확대된다).
  const [clusterKeys, setClusterKeys] = useState(null); // Set<string> | null
  const clusterRows = useMemo(() => {
    if (!clusterKeys) return null;
    const rows = mapComplexes.filter((c) => clusterKeys.has(c.key));
    return rows.length ? rows : null;
  }, [clusterKeys, mapComplexes]);
  // 지도 위 검색(v184): 단지명·동으로 핀과 목록을 좁힌다(띄어쓰기·대소문자 무시). 목록은 화면 범위와 상관없이
  // 조회한 지역 전체에서 찾는다. 검색어가 없으면 원래 배열을 그대로 넘긴다(참조가 바뀌면 지도가 마커를 다시 그린다, 규칙 3).
  const [mapKeyword, setMapKeyword] = useState('');
  const kwNorm = mapKeyword.replace(/\s+/g, '').toLowerCase();
  const matchKw = useCallback((c) => (
    String(c.apt || '').replace(/\s+/g, '').toLowerCase().includes(kwNorm) || String(c.dong || '').includes(kwNorm)
  ), [kwNorm]);
  // 핀 가격 기준(v196): 평형이 섞인 "최근 거래" 대신 34평 기준이나 평당가로 단지끼리 바로 비교할 수 있게. 고른 값은 이 브라우저에 기억한다.
  const [pinPriceMode, setPinPriceMode] = useState('deal');
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(PIN_PRICE_KEY);
      if (PIN_PRICE_MODES.some(([k]) => k === saved)) setPinPriceMode(saved);
    } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
  }, []);
  const choosePinPriceMode = (k) => {
    setPinPriceMode(k);
    try { window.localStorage.setItem(PIN_PRICE_KEY, k); } catch (e) { /* 저장 실패는 무시 */ }
  };
  const pinBase = mapFocusMatches || budgetMatches || priceMoveMatches || mapComplexes;
  // v207: 역 거리 조건. "현재 화면" 목록은 page.jsx가 이미 걸러서 주고, 검색·묶음·예산 목록은 여기서 거른다.
  // v211: 초등학교 거리 조건도 같이 본다(학교 위치를 받기 전엔 거르지 않는다).
  const stationOn = listStation !== 'all' && !!stationInfoOf;
  const schoolOn = listSchool !== 'all' && !!schoolInfoOf && !!elemSchools;
  const hhOn = listHH !== 'all' && !!householdsOf; // v212: 세대수 이상
  const locOn = stationOn || schoolOn || hhOn;
  const nearStation = (c) => {
    if (stationOn) {
      const st = stationInfoOf(c.regionCode, c.dong, c.apt);
      if (st == null || st.m > Number(listStation)) return false;
    }
    if (schoolOn) {
      const sc = schoolInfoOf(c.regionCode, c.dong, c.apt);
      if (sc == null || sc.m > Number(listSchool)) return false;
    }
    if (hhOn) {
      const h = householdsOf(c.regionCode, c.dong, c.apt);
      if (h !== undefined && (h == null || h < Number(listHH))) return false; // 그 구를 아직 안 받았으면 거르지 않는다
    }
    return true;
  };
  const kwRows = useMemo(
    () => (kwNorm ? complexCompare.filter((c) => matchKw(c) && nearStation(c)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [complexCompare, kwNorm, matchKw, listStation, listSchool, elemSchools, listHH, hhData],
  );
  // v238: 오른쪽 목록에 실제로 보여줄 전체 줄과, 그중 그릴 개수(20개씩). 목록 종류가 바뀌면 다시 20개부터.
  const listBase = useMemo(
    () => (kwRows || (clusterRows || budgetMatches)?.filter(nearStation) || mapPanelList || []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kwRows, clusterRows, budgetMatches, mapPanelList, listStation, listSchool, listHH],
  );
  // v305: 최근 일일 신고에 새 거래가 잡힌 단지(🆕·🔺)만 보기
  const [freshOnly, setFreshOnly] = useState(false);
  const isFreshRow = (c) => {
    const k = mapComplexCoordByKey.get(`${c.regionCode}|${c.dong}|${c.apt}`);
    return Boolean(k && (k.fresh || k.newHigh));
  };
  const freshCount = useMemo(() => listBase.filter(isFreshRow).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listBase, mapComplexCoordByKey]);
  const listAll = useMemo(() => (freshOnly ? listBase.filter(isFreshRow) : listBase),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listBase, freshOnly, mapComplexCoordByKey]);
  const [listLimit, setListLimit] = useState(20);
  useEffect(() => { setListLimit(20); }, [kwRows, clusterRows, budgetMatches, mapPanelList, freshOnly]);
  // 예: "역 500m·초교 300m 이내·500세대 이상"
  const distLabel = [stationOn && `역 ${listStation === '500' ? '500m' : '1km'}`, schoolOn && `초교 ${listSchool}m`].filter(Boolean).join('·');
  const locLabel = [distLabel && `${distLabel} 이내`, hhOn && `${Number(listHH).toLocaleString()}세대 이상`].filter(Boolean).join('·');
  const chipStyle = (on) => ({
    flexShrink: 0, border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, borderRadius: 999, padding: '5px 10px', whiteSpace: 'nowrap',
    background: on ? PALETTE.accent : '#fff', color: on ? '#fff' : PALETTE.textSecondary, fontSize: 11.5, fontWeight: on ? 700 : 500, cursor: 'pointer',
  });
  // v229: 지도 위 가로 필터 바(아실·네이버부동산처럼) — 버튼마다 지금 값이 적혀 있고, 누르면 아래에 고르는 창이 뜬다.
  // 고르는 창은 body에 붙여(portal) 가로 스크롤 줄에 잘리지 않게 하고, 바깥을 누르면 닫는다.
  const [openFilter, setOpenFilter] = useState(null); // { id, left, top } | null
  const [budgetDraft, setBudgetDraft] = useState('');
  const filterPopRef = useRef(null);
  useEffect(() => {
    if (!openFilter) return undefined;
    const onDown = (e) => {
      if (filterPopRef.current?.contains(e.target) || e.target.closest?.('[data-filter-btn]')) return;
      setOpenFilter(null);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpenFilter(null); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openFilter]);
  const toggleFilter = (id) => (e) => {
    if (openFilter?.id === id) { setOpenFilter(null); return; }
    const r = e.currentTarget.getBoundingClientRect();
    if (id === 'price' || id === 'all') setBudgetDraft(budgetSearchOpen ? String(budgetAmount || '') : '');
    const w = id === 'all' ? 324 : 228; // v306: 모든 조건 창은 더 넓다
    setOpenFilter({ id, left: Math.max(8, Math.min(r.left, window.innerWidth - w)), top: r.bottom + 6 });
  };
  const SIZE_OPTS = [['all', '전체'], ['u20', '20평 미만'], ['20s', '20평대'], ['30s', '30평대'], ['40s', '40평대'], ['50p', '50평 이상'],
    ['sqm59', '전용 59㎡ (±2)'], ['sqm74', '전용 74㎡ (±2)'], ['sqm84', '전용 84㎡ (±2)'], ['sqm101', '전용 101㎡ (±2)']]; // v230: 왼쪽 패널에만 있던 정확 면적
  const AGE_OPTS = [['all', '전체'], ['5', '5년 이내'], ['10', '10년 이내'], ['15', '15년 이내'], ['20', '20년 이내'], ['20p', '20년 초과']];
  const HH_OPTS = [['all', '전체'], ['300', '300세대 이상'], ['500', '500세대 이상'], ['1000', '1,000세대 이상']];
  const STATION_OPTS = [['all', '전체'], ['500', '역 500m 이내'], ['1000', '역 1km 이내']];
  const SCHOOL_OPTS = [['all', '전체'], ['300', '초교 300m 이내'], ['500', '초교 500m 이내']];
  const PRICE_PRESETS = [3, 5, 7, 10, 15, 20];
  const optLabel = (opts, v) => opts.find(([k]) => k === v)?.[1];
  const sizeLabel = unitSizeFilter === 'all' ? null : (optLabel(SIZE_OPTS, unitSizeFilter) || String(unitSizeFilter).replace(/^sqm(\d+)$/, '$1㎡'));
  const priceOn = budgetSearchOpen && Number(budgetAmount) > 0;
  const filterButtons = [
    !isRone && !isRatio && setUnitSizeFilter && { id: 'size', name: '평형', value: sizeLabel, opts: SIZE_OPTS, cur: unitSizeFilter, set: setUnitSizeFilter },
    (dealType === 'trade' || dealType === 'silv') && setBuildYearFilter && { id: 'age', name: '연식', value: buildYearFilter === 'all' ? null : optLabel(AGE_OPTS, buildYearFilter), opts: AGE_OPTS, cur: buildYearFilter, set: setBuildYearFilter },
    !isRone && !isRatio && setBudgetSearchOpen && { id: 'price', name: isRent ? '보증금' : '가격', value: priceOn ? `${budgetAmount}억 이하` : null },
    setListHH && { id: 'hh', name: '세대수', value: listHH === 'all' ? null : optLabel(HH_OPTS, listHH), opts: HH_OPTS, cur: listHH, set: setListHH },
    setListStation && { id: 'station', name: '역세권', value: listStation === 'all' ? null : optLabel(STATION_OPTS, listStation), opts: STATION_OPTS, cur: listStation, set: setListStation },
    setListSchool && { id: 'school', name: '초등학교', value: listSchool === 'all' ? null : optLabel(SCHOOL_OPTS, listSchool), opts: SCHOOL_OPTS, cur: listSchool, set: setListSchool },
    !isRone && !isRatio && { id: 'pin', name: '핀 가격', value: optLabel(PIN_PRICE_MODES, pinPriceMode), opts: PIN_PRICE_MODES, cur: pinPriceMode, set: choosePinPriceMode, display: true },
  ].filter(Boolean);
  const anyFilterOn = filterButtons.some((b) => !b.display && b.value);
  const resetFilters = () => {
    if (setUnitSizeFilter) setUnitSizeFilter('all');
    if (setBuildYearFilter) setBuildYearFilter('all');
    if (setBudgetSearchOpen) setBudgetSearchOpen(false);
    if (setListHH) setListHH('all');
    if (setListStation) setListStation('all');
    if (setListSchool) setListSchool('all');
    setOpenFilter(null);
  };
  const applyBudget = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) { setBudgetSearchOpen(false); setOpenFilter(null); return; }
    setBudgetAmount(String(n));
    setBudgetSearchOpen(true);
    setOpenFilter(null);
  };
  const openBtn = openFilter ? filterButtons.find((b) => b.id === openFilter.id) : null;

  // "목록만" 진단은 펼쳤을 때만 계산한다 (단지가 수백 개라 평소엔 돌릴 필요가 없다).
  const listOnlyReport = useMemo(
    () => (listOnlyOpen ? classifyListOnly(mapComplexes) : null),
    [listOnlyOpen, mapComplexes],
  );

  // 비교함에 담은 단지 키(지도에서 ★로 강조). pinnedComplexes가 바뀔 때만 새 Set을 만들어 지도가 불필요하게 다시 그려지지 않게 한다.
  const pinnedKeys = useMemo(() => new Set((pinnedComplexes || []).map(pinnedKeyOf)), [pinnedComplexes]);
  // 지도 핀: 검색어와 역 거리 조건(v209)으로 거른다. 비교함 단지(★)는 조건과 상관없이 남긴다.
  // 조건이 없으면 원래 배열을 그대로 넘긴다(참조가 바뀌면 지도가 마커를 다시 그린다, 규칙 3).
  // 정확한 좌표를 새로 받으면(listGeoTick) 다시 거른다.
  const pinComplexes = useMemo(() => {
    if (!kwNorm && !locOn && showListOnly) return pinBase;
    return pinBase.filter((c) => (showListOnly || c.latestPrice != null || pinnedKeys.has(c.key))
      && (!kwNorm || matchKw(c)) && (pinnedKeys.has(c.key) || nearStation(c)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinBase, kwNorm, matchKw, listStation, listSchool, elemSchools, listHH, hhData, listGeoTick, pinnedKeys, showListOnly]);
  // 비교함 → "지도에서 이 단지들만 보기": 기존 "비교 목록만 보는 중" 필터를 쓰고, 좌표를 아는 첫 단지로 지도를 옮긴다.
  const focusPinnedOnMap = (keys) => {
    setMapFocusKeys(new Set(keys));
    const first = keys.map((k) => mapComplexCoordByKey.get(k)).find((c) => c && c.lat != null && c.lng != null);
    if (first) setFocusLatLng({ lat: first.lat, lng: first.lng });
  };

  // 위쪽 도구줄(거래유형·예산·레이어 + 상태 카드)의 실제 높이. 오른쪽 "단지 탐색" 패널을 그 바로 아래에 놓아서
  // 카드가 길어져도 패널 머리글을 덮지 않게 한다. (예전엔 패널 top이 72px로 고정이라 카드가 5~6줄이면 겹쳤다)
  const [topRowH, setTopRowH] = useState(0);
  const topRowObserverRef = useRef(null);
  const topRowRef = useCallback((el) => {
    if (topRowObserverRef.current) { topRowObserverRef.current.disconnect(); topRowObserverRef.current = null; }
    if (!el) return;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      setTopRowH((prev) => (prev === h ? prev : h));
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      topRowObserverRef.current = new ResizeObserver(measure);
      topRowObserverRef.current.observe(el);
    }
  }, []);
  // 지도 영역이 좁을 때(작은 노트북·태블릿·창 나눔, 약 720~1100px 화면)는 떠 있는 카드와 목록이 지도를 거의 다 가렸다
  // (v169 실측: 800px 창에서 보이는 지도 폭 70~80px). 지도 폭을 재서 좁으면 카드는 요약만, 목록은 접힌 채로 시작한다.
  // 720px 이하는 page.jsx의 모바일 CSS가 따로 처리한다.
  const [mapW, setMapW] = useState(0);
  const mapObserverRef = useRef(null);
  const mapAreaRef = useCallback((el) => {
    if (mapObserverRef.current) { mapObserverRef.current.disconnect(); mapObserverRef.current = null; }
    mapElRef.current = el;
    if (!el) return;
    const measure = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      setMapW((prev) => (prev === w ? prev : w));
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      mapObserverRef.current = new ResizeObserver(measure);
      mapObserverRef.current.observe(el);
    }
  }, []);
  const compact = mapW > 0 && mapW < 820;
  // v219: 목록 창이 지도를 가린 만큼 "현재 화면" 목록 범위를 줄이도록 page.jsx에 알린다.
  // 오른쪽에 떠 있으면 가리지 않은 가로 비율(lng), 폰처럼 아래 시트면 세로 비율(lat). 접혀 있으면 null.
  // 렌더마다 재되 값이 같으면 상태를 바꾸지 않는다(소수 둘째 자리까지).
  const mapElRef = useRef(null);
  const panelElRef = useRef(null);
  // v221: 목록 창을 끌어 옮길 수 있게 됐으므로(넓은 화면) 어느 쪽에 있든 가리지 않은 가장 넓은 쪽(왼·오른·위·아래)을 고른다.
  // { side, frac }: 지도에서 그 쪽 frac 비율만 "현재 화면"으로 본다(page.jsx mapPanelList).
  useEffect(() => {
    if (!setPanelCover) return;
    let cover = null;
    const m = mapElRef.current && mapElRef.current.getBoundingClientRect();
    const p = panelElRef.current && panelElRef.current.getBoundingClientRect();
    if (m && p && !mapPanelMinimized && m.width > 0 && m.height > 0
      && p.right > m.left && p.left < m.right && p.bottom > m.top && p.top < m.bottom) {
      const sides = [
        ['left', (p.left - m.left) / m.width], ['right', (m.right - p.right) / m.width],
        ['top', (p.top - m.top) / m.height], ['bottom', (m.bottom - p.bottom) / m.height],
      ].sort((a, b) => b[1] - a[1]);
      const [side, f] = sides[0];
      if (f < 0.95) cover = { side, frac: Math.round(Math.max(0.2, Math.min(1, f)) * 100) / 100 };
    }
    setPanelCover((prev) => (JSON.stringify(prev) === JSON.stringify(cover) ? prev : cover));
  });
  // v221: 지도 위 창 위치 조절. 지도 영역 크기, 목록 창을 옮긴 위치(넓은 화면만 — 폰은 아래 시트 고정).
  const mapBox = useContainerBox(mapElRef);
  const listDrag = useDragPos('apt-dashboard-float:list', mapBox);
  // 첫 렌더(서버와 같아야 함)에는 mapW가 0이라 false — 잰 뒤에 폰이면 true(하이드레이션 불일치 방지).
  const phoneWide = mapW > 0 && typeof window !== 'undefined' && window.innerWidth <= 720;
  const listW = compact ? 260 : 292;
  const listPos = !phoneWide && listDrag.pos && mapBox.w > 0 ? clampPos(listDrag.pos, mapBox, listW) : null;
  const startListDrag = (e) => {
    const m = mapElRef.current && mapElRef.current.getBoundingClientRect();
    const p = panelElRef.current && panelElRef.current.getBoundingClientRect();
    if (!m || !p) return;
    listDrag.startDrag(e, listPos || { x: p.left - m.left, y: p.top - m.top }, listW);
  };
  // 상태 카드: 접기(요약만)·닫기. 닫으면 도구줄에 작은 "ℹ️ 상태" 버튼으로 다시 연다(기억함).
  // v238: 상태 카드는 기본으로 접어 둔다(지도 위 도구줄을 한 줄로 — "ℹ️ 상태"를 누르면 열림, 연 사람은 기억).
  const [statusHidden, setStatusHidden] = useState(true);
  useEffect(() => {
    try { if (window.localStorage.getItem('apt-dashboard-status-hidden') === '0') setStatusHidden(false); } catch (e) { /* 무시 */ }
  }, []);
  const hideStatus = (v) => {
    setStatusHidden(v);
    try { window.localStorage.setItem('apt-dashboard-status-hidden', v ? '1' : '0'); } catch (e) { /* 무시 */ }
  };
  const [statusOpen, setStatusOpen] = useState(null); // null = 기본(넓으면 펼침·좁으면 접힘), true/false = 사용자가 고름
  const statusDetail = statusOpen == null ? !compact : statusOpen;
  // 좁아지는 순간 한 번만 목록을 접는다(사용자가 다시 펼치면 그대로 둔다). v186부터 폰도 접힌 채 시작해
  // 지도를 넓게 보여주고, 아래쪽 "단지 탐색 N개 · 목록 열기" 막대로 연다.
  const autoMinimizedRef = useRef(false);
  useEffect(() => {
    if (compact && !autoMinimizedRef.current && typeof window !== 'undefined') {
      autoMinimizedRef.current = true;
      setMapPanelMinimized(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);
  // 1100px 미만(중간 폭·폰)에서는 처음 들어올 때 필터 패널을 접어서 지도를 넓게 보여준다.
  // 폰(720px 이하)은 패널이 위 58%를 차지해 지도가 거의 안 보였다(v172 실측) — 위쪽 "조건 설정" 막대로 다시 펼친다.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window.innerWidth;
    if (w < 1100 && panelOpen) setPanelOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const renderSeoulMap = () => {
    const heroWrap = (content) => (
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>{content}</div>
    );
    const emptyState = (msg) => heroWrap(
      <div style={{
        width: '100%', height: '100%', background: PALETTE.bg,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: PALETTE.textMuted, fontSize: 13, textAlign: 'center', padding: 20,
      }}>
        {msg}
      </div>,
    );
    if (mapError) return emptyState(mapError);
    if (!seoulMapData) return emptyState('지도 불러오는 중...');

    const pathGen = null; // SVG 폴백에서만 쓰이며 아래에서 필요 시 다시 만든다.
    // 가격변동 모드: 0을 가운데로 빨강(상승) ↔ 파랑(하락). 구와 동 값을 함께 보고 가장 진한 색의 기준(%)을 정한다.
    const isChangeMode = mapColorMode === 'change' || mapColorMode === 'volchange';
    const changeCapValue = isChangeMode
      ? changeCap(
        [...(seoulMapData.values || []), ...((dongMapData && dongMapData.values) || [])],
        mapColorMode === 'volchange' ? { min: 20, max: 100 } : undefined, // 거래량은 가격보다 훨씬 크게 출렁인다
      )
      : null;
    const colorFor = (value) => {
      if (value == null) return PALETTE.panelAlt;
      if (isChangeMode) return changeColor(value, changeCapValue) || PALETTE.panelAlt;
      if (mapColorMode === 'signal') return signalColor(value) || PALETTE.panelAlt; // v235: 신호마다 정해진 색
      const { min, max } = seoulMapData;
      const t = max > min ? (value - min) / (max - min) : 0.5;
      const from = [239, 244, 251]; // v243: 푸른 톤(연파랑 → 진파랑)
      const to = [29, 78, 216];
      const mix = from.map((c, i) => Math.round(c + (to[i] - c) * t));
      return `rgb(${mix.join(',')})`;
    };

    // v269: 시세 표시를 끄면(기본) 기본 "가격" 색칠은 그리지 않는다. 레이어 창에서 다른 색칠(가격변동·시장 신호 등)을 고르면 그건 보인다.
    const showFill = marketLayerOn || mapColorMode !== 'price';
    return heroWrap(
      <>
        {process.env.NEXT_PUBLIC_NAVER_MAP_KEY_ID && !forceKakao ? (
          <NaverChoropleth
            features={seoulMapData.features}
            values={showFill ? seoulMapData.values : NO_VALUES}
            colorFor={colorFor}
            valueFormat={mapColorMode === 'change' || mapColorMode === 'volchange' ? formatChange : mapColorMode === 'gap' ? fmtWon : mapColorMode === 'signal' ? signalLabel : undefined}
            valueNotes={seoulMapData.notes}
            dongValueNotes={dongMapData?.notes}
            borderColor={PALETTE.border}
            onSelect={(code) => addRegionAndFetch(code)}
            focusLatLng={focusLatLng}
            complexes={pinComplexes}
            onComplexSelect={(c) => setSelectedApt({ apt: c.apt, dong: c.dong, regionCode: c.regionCode, lat: c.lat, lng: c.lng })}
            // v270: 색칠을 안 할 땐 동 경계 도형(수백 개)을 지도에 만들지 않는다 — 확대·이동할 때마다 다시 그려져 무거웠다.
            //       핀 위치(동 중심점)는 page.jsx가 경계 자료로 따로 계산하므로 영향 없다.
            dongFeatures={showFill ? dongMapData?.features : null}
            dongValues={showFill ? dongMapData?.values : NO_VALUES}
            onZoomTierChange={setMapZoomTier}
            onViewportChange={setMapViewportBounds}
            onVisibleMarkerCount={setVisibleMarkerCount}
            onGeocodeStats={setGeocodeStats}
            onClusterOpen={(keys) => { setClusterKeys(new Set(keys)); setPanelView('complexes'); setMapPanelMinimized(false); }}
            pinnedKeys={pinnedKeys}
            pinPriceMode={pinPriceMode}
            stations={visibleStations}
            schools={visibleSchoolLocations}
            areaBubbles={areaBubbles}
            redev={redevMap.layer}
            height="100%"
          />
        ) : process.env.NEXT_PUBLIC_KAKAO_MAP_KEY ? (
          <KakaoChoropleth
            features={seoulMapData.features}
            values={seoulMapData.values}
            colorFor={colorFor}
            borderColor={PALETTE.border}
            onSelect={(code) => addRegionAndFetch(code)}
            focusLatLng={focusLatLng}
            complexes={pinComplexes}
            onComplexSelect={(c) => setSelectedApt({ apt: c.apt, dong: c.dong, regionCode: c.regionCode, lat: c.lat, lng: c.lng })}
            dongFeatures={dongMapData?.features}
            dongValues={dongMapData?.values}
            onZoomTierChange={setMapZoomTier}
            onViewportChange={setMapViewportBounds}
            onVisibleMarkerCount={setVisibleMarkerCount}
            pinnedKeys={pinnedKeys}
            pinPriceMode={pinPriceMode}
            stations={visibleStations}
            schools={visibleSchoolLocations}
            height="100%"
          />
        ) : (
          <svg viewBox="0 0 560 480" preserveAspectRatio="xMidYMid meet" style={{ width: '100%', height: '100%', display: 'block', background: PALETTE.bg }}>
            {seoulMapData.features.map((f, idx) => {
              const value = seoulMapData.values[idx];
              return (
                <path
                  key={f.name + idx}
                  d={pathGen ? pathGen(f.feature) : ''}
                  fill={colorFor(value)}
                  stroke={PALETTE.border}
                  strokeWidth={0.75}
                  style={{ cursor: f.code ? 'pointer' : 'default' }}
                  onClick={() => f.code && addRegionAndFetch(f.code)}
                >
                  <title>{f.name}{value != null ? `: ${Math.round(value).toLocaleString()}` : ' (데이터 없음)'}</title>
                </path>
              );
            })}
          </svg>
        )}
        {/* v276: 색칠을 안 할 때(시세 꺼짐)는 범례도 숨긴다 — 폰에서 아래 목록 막대와 겹쳤다 */}
        {showFill && seoulMapData.max > seoulMapData.min && (
          <div style={{
            position: 'absolute', left: 16, bottom: 16, zIndex: 20,
            background: 'rgba(255,255,255,0.94)', border: `1px solid ${PALETTE.border}`, borderRadius: 8,
            padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 6,
            fontSize: 10.5, color: PALETTE.textSecondary, boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
          }}>
            <span>낮음</span>
            <div style={{
              width: 90, height: 8, borderRadius: 4,
              background: `linear-gradient(90deg, rgb(239,244,251), rgb(29,78,216))`,
            }} />
            <span>높음</span>
          </div>
        )}
      </>,
    );
  };

  return (
    <div className="hero-wrap" style={{ display: 'flex', width: '100%', height: '100vh', overflow: 'hidden' }}>
      {panelOpen ? (
        <>
        <aside
          style={{
            ...styles.sidebar,
            width: 300, flexShrink: 0, height: '100%', minHeight: 0, overflowY: 'auto',
            borderRight: `1px solid ${PALETTE.border}`,
          }}
          className="dash-sidebar-fixed"
        >
          {sidebarInner}
        </aside>
          {/* 폰에서만 보인다(page.jsx 모바일 CSS). 예전엔 폰에서 패널을 접을 방법이 없었다. */}
          <button className="panel-collapse-mobile" onClick={() => setPanelOpen(false)} style={{ display: 'none' }}>
            지도 크게 보기 ▴
          </button>
        </>
      ) : (
        <button
          className="panel-expand-btn"
          onClick={() => setPanelOpen(true)}
          style={{
            width: 28, flexShrink: 0, height: '100%', border: 'none', borderRight: `1px solid ${PALETTE.border}`,
            background: PALETTE.panel, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          aria-label="패널 펼치기"
        >
          <ChevronRight size={16} color={PALETTE.textMuted} />
          {/* v239: 지도 탭 왼쪽 패널은 이제 검색 패널(조회 기간·지역은 대시보드 탭) — 폰에서 보이는 이름도 맞춘다 */}
          <span className="panel-expand-label" style={{ display: 'none' }}>🔍 단지·지역 검색</span>
        </button>
      )}

      <div ref={mapAreaRef} style={{ position: 'relative', flex: 1, touchAction: 'none', minWidth: 0 }}>
        {renderSeoulMap()}

        <PinnedCompareDrawer
          pinnedComplexes={pinnedComplexes} setPinnedComplexes={setPinnedComplexes}
          complexCompare={complexCompare} setSelectedApt={setSelectedApt} isRent={isRent}
          onFocusMap={focusPinnedOnMap}
          onOpenCompareTab={setViewMode ? () => setViewMode('compare') : undefined}
        />

        {/* v306: 지도 왼쪽 위 한 줄(세로) — NEW 신규 실거래 알약 · 핀 가격(총액/34평/평당) · 역·학교·시세 도구를 한 칸에 쌓는다.
            예전엔 셋이 따로 top 값을 계산해 놓여서 알약·도구가 서로·목록 창과 겹쳤다. 도구줄 높이(topRowH) 바로 아래부터. */}
        {(() => {
          const pinRailOn = mapZoomTier === 'near' && !isRone && !isRatio;
          const tools = [
            ['subway', '🚇', '역', subwayLayerOn, () => setSubwayLayerOn((v) => !v), '지하철역 표시'],
            ['school', '🏫', '학교', schoolLayerOn, () => setSchoolLayerOn((v) => !v), schoolLocationsLoading ? '학교 위치 불러오는 중' : '초·중학교 표시'],
            ...(process.env.NEXT_PUBLIC_NAVER_MAP_KEY_ID && !forceKakao ? [['redev', '🏚️', '재개발', redevMap.on, redevMap.toggle, '재개발·재건축 정비구역 표시(토지이용계획 필지 기준)']] : []),
            ...(toggleMarketLayer ? [['market', '📊', '시세', marketLayerOn, toggleMarketLayer, '지역 평균 시세 말풍선·색칠(켜면 지도가 조금 무거워져요)']] : []),
          ];
          const card = {
            pointerEvents: 'auto', display: 'flex', flexDirection: 'column', gap: 2, padding: 3,
            background: 'rgba(255,255,255,0.97)', border: `1px solid ${PALETTE.border}`, borderRadius: 10, boxShadow: '0 3px 12px rgba(15,30,61,0.14)',
          };
          return (
            <div data-map-left-stack="1" style={{
              position: 'absolute', left: 14, top: 14 + (topRowH || 44) + 8, zIndex: 19, pointerEvents: 'none',
              display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8,
              maxWidth: `calc(100% - 28px - ${selectedApt ? detailInset : 0}px)`,
            }}>
              {/* v268: 밸류맵의 "OO동 신규 실거래" 알약처럼 — 지금 화면에 걸친 구·시의 최근 일일 신고. 누르면 왼쪽에 그 거래 목록 */}
              {dailyPill && dailyPill.n > 0 && (
                <button type="button" data-daily-pill="1" onClick={dailyPill.onClick}
                  title="국토부에 새로 공개된(그날 신고된) 매매 거래예요. 누르면 왼쪽에 그 거래 목록이 나와요."
                  style={{
                    pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 6, border: `1px solid ${PALETTE.border}`, borderRadius: 999,
                    padding: '6px 12px 6px 7px', background: 'rgba(255,255,255,0.97)', boxShadow: '0 4px 16px rgba(15,30,61,0.18)',
                    cursor: 'pointer', fontSize: 12, color: PALETTE.textPrimary, whiteSpace: 'nowrap', maxWidth: 'min(380px, 100%)', overflow: 'hidden', textOverflow: 'ellipsis',
                  }}>
                  <span style={{ fontSize: 10, fontWeight: 800, color: '#fff', background: PALETTE.up, borderRadius: 999, padding: '3px 7px', flexShrink: 0 }}>NEW</span>
                  <b style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{dailyPill.label} 신규 실거래 {dailyPill.n.toLocaleString()}건</b>
                  {dailyPill.h > 0 && <span style={{ color: PALETTE.up, fontWeight: 700, flexShrink: 0 }}>· 신고가 {dailyPill.h}</span>}
                  <span style={{ color: PALETTE.textMuted, fontSize: 11, flexShrink: 0 }}>({dailyPill.dateLabel}) ›</span>
                </button>
              )}
              {/* v267: 핀 가격 기준(총액/34평/평당가) — 필터의 "핀 가격"과 같은 값 */}
              {pinRailOn && (
                <div data-pin-mode-rail="1" style={card}>
                  {[['deal', '총액'], ['p34', '34평'], ['unit', '평당']].map(([k, l]) => (
                    <button key={k} type="button" data-pin-mode={k} onClick={() => choosePinPriceMode(k)}
                      title={PIN_PRICE_MODES.find(([kk]) => kk === k)?.[1]}
                      style={{
                        border: 'none', borderRadius: 7, padding: '6px 8px', fontSize: 11, fontWeight: 800, cursor: 'pointer', minWidth: 40,
                        background: pinPriceMode === k ? PALETTE.accent : 'transparent', color: pinPriceMode === k ? '#fff' : PALETTE.textSecondary,
                      }}>
                      {l}
                    </button>
                  ))}
                </div>
              )}
              {/* v274: 지하철역·학교·시세를 레이어 창을 열지 않고 바로 켜고 끈다 */}
              <div data-quick-tools="1" style={card}>
                {tools.map(([id, icon, label, on, toggle, title]) => (
                  <button key={id} type="button" data-quick-tool={id} data-on={on ? '1' : '0'} onClick={toggle} title={title}
                    style={{
                      border: 'none', borderRadius: 7, padding: '5px 4px', cursor: 'pointer', minWidth: 40, lineHeight: 1.1,
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1,
                      background: on ? PALETTE.accentSoft : 'transparent', color: on ? PALETTE.accentDark : PALETTE.textSecondary,
                    }}>
                    <span style={{ fontSize: 14 }}>{icon}</span>
                    <span style={{ fontSize: 10, fontWeight: 800 }}>{label}</span>
                  </button>
                ))}
              </div>
              {redevMap.on && <RedevStatus map={redevMap} />}
            </div>
          );
        })()}
        {redevMap.on && <RedevCard map={redevMap} right={selectedApt ? detailInset : 0} />}

        {/* v273: 국토부 실거래 서버 장애 안내(최근 5분 안에 주변 구 자료에서 오류를 봤을 때). 닫기 가능 */}
        {molitIssueAt > 0 && Date.now() - molitIssueAt < 300000 && molitIssueAt !== molitDismissed && (
          <div data-molit-issue="1" role="status" style={{
            // v276: 좌우 14px 안쪽에서 가운데 정렬(최대 520px) — 예전엔 left:50%라 폰에서 폭이 절반으로 줄어 5줄로 길쭉했다
            position: 'absolute', left: 14, right: 14, marginLeft: 'auto', marginRight: 'auto', width: 'fit-content', maxWidth: 520, bottom: 132, zIndex: 22,
            display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 10,
            background: '#FFF7E6', border: '1px solid #F5C97A', color: '#7A4B00', fontSize: 12, boxShadow: '0 4px 14px rgba(0,0,0,0.12)',
          }}>
            <span>⚠️ 국토부 실거래 서버가 응답하지 않아 일부 지역 단지·가격이 안 보일 수 있어요. 잠시 뒤 자동으로 다시 받아요.</span>
            <button type="button" onClick={() => setMolitDismissed(molitIssueAt)} aria-label="안내 닫기"
              style={{ border: 'none', background: 'transparent', color: '#7A4B00', cursor: 'pointer', fontSize: 14, flexShrink: 0 }}>✕</button>
          </div>
        )}

        {/* 지도 위 탐색 도구: 거래유형을 사이드바로 안 가고 바로 바꿀 수 있게 */}
        <div className="map-portal-toolbar" ref={topRowRef} style={{
          position: 'absolute', top: 14, left: 14, right: 14 + (selectedApt ? detailInset : 0), zIndex: 20,
          // 자리가 모자라면 상태 카드가 다음 줄로 내려오게 한다 (예전엔 한 줄에 억지로 두어서 카드가 오른쪽으로 삐져나가
          // 상세 창 밑에 가려졌다).
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, pointerEvents: 'none', transition: 'right 0.15s ease',
        }}>
          {/* v238: 거래 유형(매매·전월세…)·필터·레이어를 지도 위 한 줄(아래 map-filter-row)로 합쳤다. 단지·지역 검색은 왼쪽 검색 패널로. */}
          {statusHidden ? (
            <button
              className="portal-pill map-status-reopen"
              onClick={() => hideStatus(false)}
              title="지역·거래 건수와 위치 찾기 상태 카드를 다시 열어요"
              style={{
                marginLeft: 'auto', pointerEvents: 'auto', border: `1px solid ${PALETTE.border}`, borderRadius: 12,
                padding: '9px 12px', background: 'rgba(255,255,255,0.96)', boxShadow: '0 4px 18px rgba(0,0,0,0.10)',
                fontSize: 12, fontWeight: 700, color: PALETTE.textPrimary, whiteSpace: 'nowrap', cursor: 'pointer',
              }}
            >
              ℹ️ 상태
            </button>
          ) : (
          <div className="map-status-card" style={{
            marginLeft: 'auto', pointerEvents: 'auto', background: 'rgba(255,255,255,0.96)',
            border: `1px solid ${PALETTE.border}`, borderRadius: 12, padding: '9px 12px',
            boxShadow: '0 4px 18px rgba(0,0,0,0.10)', fontSize: 11.5,
            // 긴 진단 줄이 잘리거나 가려지지 않게 줄바꿈을 허용하고, 컨테이너 폭을 넘지 않게 한다.
            whiteSpace: 'normal', overflowWrap: 'anywhere', maxWidth: '100%', boxSizing: 'border-box',
          }}>
            {/* v221: 상태 카드 닫기(도구줄의 "ℹ️ 상태"로 다시 열기) */}
            <span
              onClick={() => hideStatus(true)}
              title="상태 카드 닫기"
              style={{ float: 'right', marginLeft: 8, cursor: 'pointer', color: PALETTE.textMuted, fontSize: 12, lineHeight: 1 }}
            >
              ✕
            </span>
            {mapFocusMatches ? (
              <>
                <b>{mapFocusMatches.length.toLocaleString()}</b>개 단지 · 비교 목록만 보는 중{' '}
                <span style={{ cursor: 'pointer', color: PALETTE.accent, textDecoration: 'underline' }} onClick={() => setMapFocusKeys(null)}>전체 보기</span>
              </>
            ) : budgetMatches ? (
              <><b>{budgetMatches.length.toLocaleString()}</b>개 단지가 예산 이내</>
            ) : priceMoveMatches ? (
              <><b>{priceMoveMatches.length.toLocaleString()}</b>개 단지 · {priceMoveFilter === 'high' ? '신고가 후보(변동률 +5%↑)' : '하락 후보(변동률 -5%↓)'}</>
            ) : (
              <>
                <b>{selected.length}</b>개 지역 · <b>{allTx.length.toLocaleString()}</b>건 조회
                {browseRegionCount > 0 && (
                  <span title="지도로 보고 있는 주변 구를 자동으로 불러와 핀만 보여 줘요. 대시보드·순위는 선택한 지역 기준이에요.">
                    {' '}· 주변 <b>{browseRegionCount}</b>곳 자동 표시
                  </span>
                )}
                {/* v221: 넓은 화면에서도 자세한 줄을 접을 수 있게(예전엔 좁은 화면만). 처음엔 넓으면 펼침, 좁으면 접힘. */}
                {mapComplexes.length > 0 && (
                  <span
                    style={{ marginLeft: 6, cursor: 'pointer', color: PALETTE.accent, fontSize: 10.5 }}
                    onClick={() => setStatusOpen(!statusDetail)}
                  >
                    {statusDetail ? '접기 ▴' : '자세히 ▾'}
                  </span>
                )}
                {!statusDetail && mapZoomTier !== 'near' && mapComplexes.length > 0 && (
                  <div style={{ fontSize: 10, color: PALETTE.accent, marginTop: 2 }}>단지 마커는 지도를 더 확대하면 보여요</div>
                )}
                {statusDetail && mapComplexes.length > 0 && (() => {
                  const withTrade = mapComplexes.filter((c) => c.latestPrice != null).length;
                  // 지역을 바꾼 직후에는 이전 지역의 통계가 남아 있을 수 있어서, 단지 수가 맞을 때만 보여준다.
                  const gs = geocodeStats && geocodeStats.total === mapComplexes.length ? geocodeStats : null;
                  return (
                    <div style={{ fontSize: 10, color: PALETTE.textMuted, marginTop: 2, lineHeight: 1.5 }}>
                      <div title="거래: 조회 기간에 거래가 있는 단지 · 목록만: 단지 목록에는 있지만 이 기간 거래가 없는 단지 (표기가 많이 달라 합치지 못한 같은 단지가 섞여 있을 수 있어요) · 합침: 거래 단지와 이름이 사실상 같아 중복으로 보고 합친 수">
                        단지 {mapComplexes.length}개 (거래 {withTrade} · 목록만 {mapComplexes.length - withTrade})
                        {mapComplexes.mergedByName > 0 && ` · 이름 같아 합침 ${mapComplexes.mergedByName}`}
                        {visibleMarkerCount != null && ` · 화면표시 ${visibleMarkerCount}개`}
                      </div>
                      {mapComplexes.length - withTrade > 0 && (
                        <div>
                          <span
                            style={{ cursor: 'pointer', textDecoration: 'underline', color: PALETTE.textSecondary }}
                            onClick={() => setListOnlyOpen((v) => !v)}
                          >
                            {listOnlyOpen ? '▾ 목록만 단지 살펴보기 접기' : '▸ 목록만 단지, 왜 많을까? 살펴보기'}
                          </span>
                          {listOnlyReport && (
                            <div style={{ marginTop: 3, padding: '6px 8px', background: PALETTE.panelAlt, borderRadius: 6 }}>
                              <div>목록만 {listOnlyReport.listOnly}개를 이름으로 비교했어요</div>
                              <div>· 같은 동에 비슷한 이름의 거래 단지가 있음: <b>{listOnlyReport.sameDong}</b>개 (같은 단지일 수 있어요)</div>
                              <div>· 다른 동에만 비슷한 이름이 있음: <b>{listOnlyReport.otherDong}</b>개</div>
                              <div>· 비슷한 이름이 없음: <b>{listOnlyReport.none}</b>개 (이 기간 거래가 정말 없는 단지로 보여요)</div>
                              {listOnlyReport.samples.length > 0 && (
                                <div style={{ marginTop: 4 }}>
                                  <div style={{ color: PALETTE.textSecondary }}>같은 동 후보 예시 (목록 이름 ↔ 거래 이름)</div>
                                  {listOnlyReport.samples.map((m) => (
                                    <div key={`${m.dong}|${m.list}|${m.trade}`}>{m.dong} · {m.list} ↔ {m.trade}</div>
                                  ))}
                                </div>
                              )}
                              <div style={{ marginTop: 4, color: PALETTE.textMuted }}>
                                번호가 다르면(6단지/7단지, 1차/2차) 다른 단지로 봤어요. 이 숫자는 같은 단지라고 단정한 게 아니라 "비슷해 보이는 후보"예요.
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                      {gs && (
                        <div title="정확: 카카오·저장된 실제 위치 · 동 중심: 같은 동 단지는 한 점에 겹쳐 보여요 · 못 찾음: 위치를 못 찾아 표시하지 않아요 · 대기: 아직 위치 검색 전(확대해서 보이면 찾아요)">
                          위치 정확 {gs.exact} · 동 중심 {gs.approx} · 못 찾음 {gs.failed} · 대기 {gs.pending}
                        </div>
                      )}
                      {gs && gs.server && gs.server.asked > 0 && (
                        <div title="다른 방문자나 예열로 이미 서버에 저장된 위치를 찾은 비율이에요. 예열과 '기존 좌표 변환'을 한 뒤에 이 비율이 올라가야 해요. (이번 접속에서 처음 물어본 단지 기준)">
                          서버 저장분: 조회 {gs.server.asked} → 적중 {gs.server.hit} ({Math.round((gs.server.hit / gs.server.asked) * 100)}%)
                        </div>
                      )}
                      {gs && gs.refine && (gs.refine.attempted > 0 || gs.refine.sdkFail > 0 || gs.kakao.calls > 0) && (
                        <div title="동 중심에 겹쳐 있는 단지의 정확한 위치를 카카오에서 찾는 중이에요. 결과없음: 검색 결과가 없음 · 지역불일치: 결과는 있었지만 시·도/시군구가 맞지 않아 버림 · 오류: 카카오 응답 오류">
                          위치 다듬기: 시도 {gs.refine.attempted} · 이동 {gs.refine.moved}
                          {` · 카카오 ${gs.kakao.calls}회(채택 ${gs.kakao.picked}${gs.kakao.addr ? `(지번 ${gs.kakao.addr})` : ''} · 결과없음 ${gs.kakao.zero} · 지역불일치 ${gs.kakao.rejected} · 오류 ${gs.kakao.error}${gs.kakao.lastError ? `:${gs.kakao.lastError}` : ''})`}
                          {gs.refine.far > 0 && ` · 동에서 멀어 버림 ${gs.refine.far}`}
                        </div>
                      )}
                      {gs && gs.refine && gs.refine.sdkFail > 0 && (
                        <div style={{ color: '#B23A2E' }}>카카오 지도 SDK를 불러오지 못했어요 (카카오 개발자 콘솔의 웹 도메인 등록을 확인해주세요)</div>
                      )}
                      {mapZoomTier !== 'near' && (
                        <div style={{ color: PALETTE.accent }}>단지 마커는 지도를 더 확대하면 보여요</div>
                      )}
                      <div style={{ opacity: 0.6 }}>빌드 {APP_BUILD}</div>
                    </div>
                  );
                })()}
              </>
            )}
          </div>
          )}
          {/* 지도 위 검색·필터(v184): 단지명·동 검색 + 평형·연식. 평형·연식은 왼쪽 조건 패널과 같은 값을 바꾼다.
              넓은 화면에서는 오른쪽 단지 목록 창과 안 겹치게 폭을 줄이고, 폰은 page.jsx CSS에서 전체 폭. */}
          {/* v229: 가로 필터 바 — 단지 검색(불러온 단지 + 전국) + 평형·연식·가격·세대수·역세권·초등학교·핀 가격 버튼.
              버튼을 누르면 아래에 고르는 창(portal). 예전 칩 줄(v184)과 💰 예산 버튼을 대신한다. */}
          <div style={{ order: -1, flex: '1 1 0', minWidth: 0, maxWidth: '100%', display: 'flex', pointerEvents: 'none' }}>
            <div className="map-filter-row" style={{
              pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, maxWidth: 'min(980px, 100%)', scrollbarWidth: 'thin',
              overflowX: 'auto', background: 'rgba(255,255,255,0.96)', border: `1px solid ${PALETTE.border}`,
              borderRadius: 12, padding: '5px 8px', boxShadow: '0 4px 18px rgba(0,0,0,0.10)', backdropFilter: 'blur(8px)',
            }}>
              <div style={{ display: 'flex', flexShrink: 0, background: PALETTE.panelAlt, borderRadius: 9, padding: 2 }}>
                {[['trade', '매매'], ['rent', '전월세'], ['silv', '분양권'], ['rone', '시세동향'], ['ratio', '전세가율']].map(([key, label]) => (
                  <button key={key} type="button" className="portal-pill" data-deal-pill={key} onClick={() => setDealTypeSafe(key)} style={{
                    border: 'none', borderRadius: 7, padding: '6px 10px', whiteSpace: 'nowrap',
                    background: dealType === key ? PALETTE.accent : 'transparent',
                    color: dealType === key ? '#fff' : PALETTE.textSecondary,
                    fontSize: 12, fontWeight: dealType === key ? 700 : 500, cursor: 'pointer',
                  }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span style={{ width: 1, alignSelf: 'stretch', background: PALETTE.border, flexShrink: 0, margin: '2px 2px' }} />
              {/* v306: 필터 7개(평형·연식·가격·세대수·역세권·초등학교)를 버튼 하나로 — 줄이 옆으로 넘쳐 레이어 버튼이 다른 버튼을 덮던 문제.
                  누르면 한 창에 모든 조건이 나온다. 켠 조건 수를 버튼에 적는다. 핀 가격은 지도 왼쪽 세로 토글로. 시세 켜기도 왼쪽 도구로. */}
              {(() => {
                const onList = filterButtons.filter((b) => !b.display && b.value);
                const isOpen = openFilter?.id === 'all';
                const on = onList.length > 0;
                return (
                  <button
                    type="button"
                    data-filter-btn="all"
                    onClick={toggleFilter('all')}
                    title={on ? `켠 조건: ${onList.map((b) => `${b.name} ${b.value}`).join(', ')}` : '평형·연식·가격·세대수·역세권·초등학교 조건'}
                    style={{
                      flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap', cursor: 'pointer',
                      border: `1px solid ${on || isOpen ? PALETTE.accent : PALETTE.border}`, borderRadius: 8, padding: '6px 10px',
                      background: on ? PALETTE.accentSoft : '#fff', color: on ? PALETTE.accent : PALETTE.textPrimary, fontSize: 12, fontWeight: 700,
                    }}
                  >
                    ⚙️ 필터{on ? ` ${onList.length}` : ''}
                    <span style={{ fontSize: 9, color: PALETTE.textMuted, transform: isOpen ? 'rotate(180deg)' : 'none' }}>▼</span>
                  </button>
                );
              })()}
              {anyFilterOn && (
                <button type="button" onClick={resetFilters} style={{ flexShrink: 0, border: 'none', background: 'transparent', color: PALETTE.textMuted, fontSize: 11.5, cursor: 'pointer', whiteSpace: 'nowrap', padding: '6px 4px' }}>
                  ↺ 초기화
                </button>
              )}
              <button
                type="button"
                className="portal-pill"
                data-layer-btn="1"
                onClick={() => setLayerPanelOpen((v) => !v)}
                style={{
                  flexShrink: 0, marginLeft: 'auto', border: `1px solid ${layerPanelOpen ? PALETTE.accent : PALETTE.border}`, borderRadius: 8,
                  padding: '6px 10px', background: layerPanelOpen ? PALETTE.accentSoft : '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                  color: layerPanelOpen ? PALETTE.accent : PALETTE.textPrimary, whiteSpace: 'nowrap',
                }}
              >
                🗂️ 레이어
              </button>
            </div>
          </div>
          {openFilter?.id === 'all' && typeof document !== 'undefined' && createPortal(
            // v306: 모든 조건을 한 창에 — 조건마다 칩, 가격은 프리셋+직접 입력. 칩을 눌러도 창은 열어 둔다(여러 조건을 이어 고르게).
            <div
              ref={filterPopRef}
              data-filter-panel="1"
              style={{
                position: 'fixed', left: openFilter.left, top: openFilter.top, width: 316, maxWidth: 'calc(100vw - 16px)',
                maxHeight: `calc(100vh - ${Math.round(openFilter.top) + 12}px)`, overflowY: 'auto', zIndex: 400, background: '#fff', borderRadius: 12,
                border: `1px solid ${PALETTE.border}`, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: '10px 12px', fontSize: 12.5, color: PALETTE.textPrimary, boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
                <b style={{ fontSize: 13 }}>⚙️ 필터</b>
                {anyFilterOn && (
                  <button type="button" onClick={resetFilters} style={{ marginLeft: 8, border: 'none', background: 'transparent', color: PALETTE.accent, fontSize: 11.5, cursor: 'pointer', padding: 0 }}>↺ 모두 해제</button>
                )}
                <button type="button" aria-label="필터 닫기" onClick={() => setOpenFilter(null)} style={{ marginLeft: 'auto', border: 'none', background: 'transparent', color: PALETTE.textMuted, fontSize: 15, cursor: 'pointer', padding: 0 }}>✕</button>
              </div>
              {filterButtons.filter((b) => !b.display).map((b) => (
                <div key={b.id} data-filter-section={b.id} style={{ padding: '8px 0', borderTop: `1px solid ${PALETTE.border}` }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.textSecondary, marginBottom: 6 }}>
                    {b.name}
                    {b.id === 'hh' && <span style={{ fontWeight: 400, color: PALETTE.textMuted }}> · 단지 식별정보 기준</span>}
                    {(b.id === 'station' || b.id === 'school') && <span style={{ fontWeight: 400, color: PALETTE.textMuted }}> · 직선거리</span>}
                    {b.id === 'size' && <span style={{ fontWeight: 400, color: PALETTE.textMuted }}> · 공급면적 추정(84㎡ ≈ 34평)</span>}
                  </div>
                  {b.id === 'price' ? (
                    <>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        <button type="button" onClick={() => { setBudgetSearchOpen(false); }} style={chipStyle(!priceOn)}>전체</button>
                        {PRICE_PRESETS.map((n) => (
                          <button key={n} type="button" onClick={() => { setBudgetAmount(String(n)); setBudgetSearchOpen(true); }} style={chipStyle(priceOn && Number(budgetAmount) === n)}>{n}억 이하</button>
                        ))}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                        <input
                          type="number" min="0" step="0.5" placeholder="직접 입력" value={budgetDraft}
                          onChange={(e) => setBudgetDraft(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') { const n = Number(budgetDraft); if (n > 0) { setBudgetAmount(String(n)); setBudgetSearchOpen(true); } } }}
                          style={{ width: 80, padding: '5px 7px', borderRadius: 6, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                        />
                        <span style={{ fontSize: 11.5, color: PALETTE.textMuted }}>억 이하</span>
                        <button type="button" onClick={() => { const n = Number(budgetDraft); if (n > 0) { setBudgetAmount(String(n)); setBudgetSearchOpen(true); } }} style={{ marginLeft: 'auto', ...chipStyle(true) }}>적용</button>
                      </div>
                    </>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {b.opts.map(([k, l]) => (
                        <button key={k} type="button" data-filter-opt={`${b.id}:${k}`} onClick={() => b.set(k)} style={chipStyle(b.cur === k)}>{l}</button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <div style={{ borderTop: `1px solid ${PALETTE.border}`, paddingTop: 8, fontSize: 10.5, color: PALETTE.textMuted, lineHeight: 1.45 }}>
                고른 조건에 맞는 단지만 지도와 목록에 남아요. 핀 가격(총액·34평·평당)은 지도 왼쪽 세로 버튼에서 바꿔요.
              </div>
            </div>,
            document.body,
          )}
          {openFilter && openBtn && typeof document !== 'undefined' && createPortal(
            <div
              ref={filterPopRef}
              style={{
                position: 'fixed', left: openFilter.left, top: openFilter.top, width: 220, zIndex: 400, background: '#fff', borderRadius: 10,
                border: `1px solid ${PALETTE.border}`, boxShadow: '0 8px 24px rgba(0,0,0,0.18)', padding: 8, fontSize: 12.5, color: PALETTE.textPrimary,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: PALETTE.textMuted, padding: '2px 4px 6px' }}>
                {openBtn.name}
                {openBtn.id === 'hh' && <span style={{ fontWeight: 400 }}> · 단지 식별정보 기준</span>}
                {(openBtn.id === 'station' || openBtn.id === 'school') && <span style={{ fontWeight: 400 }}> · 직선거리</span>}
              </div>
              {openBtn.id === 'price' ? (
                <>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    <button type="button" onClick={() => applyBudget(0)} style={chipStyle(!priceOn)}>전체</button>
                    {PRICE_PRESETS.map((n) => (
                      <button key={n} type="button" onClick={() => applyBudget(n)} style={chipStyle(priceOn && Number(budgetAmount) === n)}>{n}억 이하</button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
                    <input
                      type="number" min="0" step="0.5" placeholder="직접 입력" value={budgetDraft}
                      onChange={(e) => setBudgetDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') applyBudget(budgetDraft); }}
                      style={{ width: 80, padding: '6px 7px', borderRadius: 6, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                    />
                    <span style={{ fontSize: 11.5, color: PALETTE.textMuted }}>억 이하</span>
                    <button type="button" onClick={() => applyBudget(budgetDraft)} style={{ marginLeft: 'auto', ...chipStyle(true) }}>적용</button>
                  </div>
                  <div style={{ marginTop: 6, fontSize: 10.5, color: PALETTE.textMuted, lineHeight: 1.45 }}>
                    최근 {isRent ? '전세 보증금' : '거래가'}이 이 금액 이하인 단지만 지도와 목록에 남겨요.
                  </div>
                </>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {openBtn.opts.map(([k, l]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => { openBtn.set(k); setOpenFilter(null); }}
                      style={{
                        textAlign: 'left', border: 'none', borderRadius: 6, padding: '7px 8px', cursor: 'pointer', fontSize: 12.5,
                        background: openBtn.cur === k ? PALETTE.accentSoft : 'transparent', color: openBtn.cur === k ? PALETTE.accent : PALETTE.textPrimary,
                        fontWeight: openBtn.cur === k ? 700 : 400,
                      }}
                    >
                      {openBtn.cur === k ? '✓ ' : ''}{l}
                    </button>
                  ))}
                  {openBtn.id === 'pin' && (
                    <div style={{ marginTop: 4, fontSize: 10.5, color: PALETTE.textMuted, lineHeight: 1.45 }}>핀에 적을 가격이에요. 34평은 공급 33~35평(전용 약 84㎡) 거래만 봐요.</div>
                  )}
                  {openBtn.id === 'size' && (
                    <div style={{ marginTop: 4, fontSize: 10.5, color: PALETTE.textMuted, lineHeight: 1.45 }}>공급면적 기준 추정 평형이에요(84㎡ ≈ 34평).</div>
                  )}
                </div>
              )}
            </div>,
            document.body,
          )}
        </div>
        {/* v221: 레이어 창은 도구줄 아래로 펼치던 드롭다운이라 지도가 낮으면 아래가 잘렸다 → 지도 위 작은 창으로 띄워
            끌어 옮기고·접고·닫을 수 있게 하고, 본문은 지도 높이 안에서 스크롤한다(components/MapFloatPanel.jsx). */}
        {layerPanelOpen && (
          <MapFloatPanel
            id="layer" title="🗂️ 레이어" containerRef={mapElRef} width={240}
            defaultPos={{ x: 14, y: 14 + topRowH + 8 }}
            onClose={() => setLayerPanelOpen(false)}
          >
            {!isRone && !isRatio && (
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginBottom: 4 }}>색칠 기준</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {[['price', '가격'], ['volume', '거래량'], ['change', '가격변동'], ['volchange', '거래량변동'], ['signal', '시장 신호'], ...(dealType === 'trade' ? [['gap', '34평 갭']] : [])].map(([key, label]) => (
                    <button key={key} onClick={() => setMapColorMode(key)} style={{
                      flex: '1 1 calc(50% - 4px)', whiteSpace: 'nowrap', border: `1px solid ${mapColorMode === key ? PALETTE.textPrimary : PALETTE.border}`, borderRadius: 8, padding: '6px 0',
                      background: mapColorMode === key ? PALETTE.textPrimary : 'transparent',
                      color: mapColorMode === key ? '#fff' : PALETTE.textSecondary,
                      fontSize: 11.5, fontWeight: mapColorMode === key ? 700 : 500, cursor: 'pointer',
                    }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {(mapColorMode === 'change' || mapColorMode === 'volchange') && (
                  <div data-change-help="1" style={{ marginTop: 6, fontSize: 10, lineHeight: 1.5, color: PALETTE.textMuted }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginBottom: 3 }}>
                      <span style={{ width: 34, height: 7, borderRadius: 4, background: `linear-gradient(90deg, ${changeColor(-100, 1)}, ${changeColor(0, 1)}, ${changeColor(100, 1)})` }} />
                      <span>하락 ← → 상승</span>
                    </div>
                    {mapColorMode === 'volchange'
                      ? `조회 기간의 앞 절반 → 뒤 절반 거래 건수 변화예요. 신고 기한(계약 후 30일)이 안 지나 거래가 덜 잡힌 최근 달은 빼요(지금은 ${fmtCompleteYm()}까지). 앞 기간이 5건 미만인 곳은 %가 크게 부풀려져서 회색으로 두었어요. 거래가 사라지면 -100%예요.`
                      : '조회 기간의 앞 절반 → 뒤 절반 평균 평당가 변화예요. 거래된 단지 구성에 따라 실제 시세와 다를 수 있고, 표본이 적은 곳(각 기간 3건 미만)은 회색이에요.'}
                    {' '}마우스를 올리면 근거가 되는 건수가 나와요.
                  </div>
                )}
                {mapColorMode === 'gap' && (
                  <div style={{ marginTop: 6, fontSize: 10, lineHeight: 1.5, color: PALETTE.textMuted }}>
                    조회 기간 34평(전용 약 84㎡) 매매 중간값 − 전세 중간값이에요. 진할수록 전세를 끼고 살 때 필요한 돈(갭)이 커요.
                    34평 매매·전세가 각각 2건 미만인 곳은 회색. 마우스를 올리면 매매·전세 값과 건수가 나와요.
                  </div>
                )}
                {mapColorMode === 'signal' && (
                  <div data-signal-help="1" style={{ marginTop: 6, fontSize: 10, lineHeight: 1.5, color: PALETTE.textMuted }}>
                    {SIGNALS.map((s) => (
                      <div key={s.key} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span style={{ width: 12, height: 9, borderRadius: 2, background: s.color, flexShrink: 0 }} />
                        <b style={{ color: PALETTE.textSecondary }}>{s.label}</b>
                        <span>{s.desc}</span>
                      </div>
                    ))}
                    <div style={{ marginTop: 4 }}>
                      조회 기간 앞 절반 → 뒤 절반 비교(가격 ±1%, 거래량 ±10% 기준). 신고 기한(30일)이 안 지나 거래가 덜 잡힌 최근 달은 빼요(지금은 {fmtCompleteYm()}까지). 표본이 적은 곳은 회색. 마우스를 올리면 가격·거래 변화와 건수가 나와요.
                      투자 판단 근거가 아니라 흐름을 보는 참고용이에요.
                    </div>
                  </div>
                )}
              </div>
            )}
            <div
              onClick={() => setDongLayerOn((v) => !v)}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 2px', cursor: 'pointer' }}
              title="끄면 동 경계·색칠을 아예 안 그려서 단지 마커 표시에 더 집중해요"
            >
              <span style={{ fontSize: 12 }}>🗺️ 동 경계·색칠</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: dongLayerOn ? PALETTE.accent : PALETTE.textMuted }}>{dongLayerOn ? '켜짐' : '꺼짐'}</span>
            </div>
            <div
              onClick={() => setSubwayLayerOn((v) => !v)}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 2px', cursor: 'pointer' }}
              title="화면에 보이는 범위의 지하철역을 지도에 표시해요"
            >
              <span style={{ fontSize: 12 }}>🚇 지하철역</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: subwayLayerOn ? PALETTE.accent : PALETTE.textMuted }}>{subwayLayerOn ? '켜짐' : '꺼짐'}</span>
            </div>
            <div
              onClick={() => setSchoolLayerOn((v) => !v)}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 2px', cursor: 'pointer' }}
              title="화면에 보이는 범위의 초·중학교를 지도에 표시해요"
            >
              <span style={{ fontSize: 12 }}>🏫 학교{schoolLocationsLoading ? ' (불러오는 중)' : ''}</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: schoolLayerOn ? PALETTE.accent : PALETTE.textMuted }}>{schoolLayerOn ? '켜짐' : '꺼짐'}</span>
            </div>
            <div
              onClick={toggleListOnly}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 2px', cursor: 'pointer' }}
              title="단지 목록에는 있지만 조회 기간에 거래가 없는 단지(가격 없는 핀)를 지도에 보일지 골라요. 비교함 단지는 항상 보여요."
            >
              <span style={{ fontSize: 12 }}>🏢 거래 없는 단지</span>
              <span style={{ fontSize: 11, fontWeight: 700, color: showListOnly ? PALETTE.accent : PALETTE.textMuted }}>{showListOnly ? '켜짐' : '꺼짐'}</span>
            </div>
            {!isRent && !isRatio && !isRone && (
              <div style={{ marginTop: 6, paddingTop: 8, borderTop: `1px solid ${PALETTE.border}` }}>
                <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginBottom: 4 }}>단지 필터</div>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[['all', '전체'], ['high', '📈 신고가'], ['drop', '📉 하락']].map(([k, l]) => (
                    <button
                      key={k}
                      onClick={() => setPriceMoveFilter(k)}
                      style={{
                        flex: 1, border: `1px solid ${priceMoveFilter === k ? PALETTE.textPrimary : PALETTE.border}`, borderRadius: 8, padding: '6px 0',
                        background: priceMoveFilter === k ? PALETTE.textPrimary : 'transparent',
                        color: priceMoveFilter === k ? '#fff' : PALETTE.textSecondary,
                        fontSize: 11, fontWeight: priceMoveFilter === k ? 700 : 500, cursor: 'pointer',
                      }}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </MapFloatPanel>
        )}

        {/* 부동산 타임머신: 조회 기간 안에서 특정 월로 되돌려서 그 시점의 가격 색칠을 본다 */}
        {!isRone && !isRatio && !budgetMatches && months.length > 1 && (
          <div className="map-timeline" style={{
            // 펼친 단지 목록(오른쪽, 바닥까지)과 겹치지 않게 그 폭만큼 비켜선다(v187). 폰은 page.jsx CSS가 위치를 정한다.
            position: 'absolute', bottom: 14, zIndex: 20,
            // v221: 목록 창을 옮겼으면 그 창이 있는 쪽(지도 왼쪽 절반이면 왼쪽)만큼 비켜선다.
            ...(() => {
              if (selectedApt) return { left: 14, right: 14 + detailInset };
              if (!(allTx.length > 0) || mapPanelMinimized) return { left: 14, right: 14 };
              if (!listPos) return { left: 14, right: 14 + listW + 10 };
              return listPos.x + listW / 2 < mapBox.w / 2
                ? { left: listPos.x + listW + 10, right: 14 }
                : { left: 14, right: Math.max(14, mapBox.w - listPos.x + 10) };
            })(),
            display: 'flex', alignItems: 'center', gap: 10, pointerEvents: 'auto',
            background: 'rgba(255,255,255,0.96)', border: `1px solid ${PALETTE.border}`,
            borderRadius: 12, padding: '8px 14px', boxShadow: '0 4px 18px rgba(0,0,0,0.10)',
            backdropFilter: 'blur(8px)', transition: 'right 0.15s ease',
          }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}>🕰️ 타임머신</span>
            <input
              type="range"
              min={0}
              max={months.length - 1}
              step={1}
              value={timelineMonth ? months.indexOf(timelineMonth) : months.length - 1}
              onChange={(e) => {
                const idx = parseInt(e.target.value, 10);
                setTimelineMonth(idx === months.length - 1 ? null : months[idx]);
              }}
              style={{ flex: 1, minWidth: 80 }}
            />
            <span style={{ fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap', minWidth: 60, textAlign: 'right' }}>
              {monthLabel(timelineMonth || months[months.length - 1])}{!timelineMonth && ' (최신)'}
            </span>
          </div>
        )}

        {/* 처음 온 사람(지역 0개)에게 무엇을 해야 하는지 알려준다. 예전엔 빈 지도만 보여서, 구를 누르면 된다는 걸 알 수 없었다. */}
        {/* v230: 지도를 움직이면 화면 안 단지를 자동으로 불러오므로, 단지가 하나도 없을 때(멀리 보고 있거나 불러오는 중)만 보인다. */}
        {selected.length === 0 && allTx.length === 0 && mapComplexes.length === 0 && !mapError && (
          <div className="map-empty-guide" style={{
            position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: 21,
            width: 'min(340px, calc(100% - 32px))', boxSizing: 'border-box',
            background: 'rgba(255,255,255,0.97)', border: `1px solid ${PALETTE.border}`, borderRadius: 14,
            boxShadow: '0 8px 28px rgba(0,0,0,0.14)', padding: '16px 16px 14px', textAlign: 'center',
          }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>{mapZoomTier !== 'far' ? '주변 단지를 불러오는 중…' : '어디 단지를 볼까요?'}</div>
            <div style={{ fontSize: 12, color: PALETTE.textMuted, lineHeight: 1.5, marginBottom: 12 }}>
              지도를 확대하면 화면 안 단지가 바로 나와요. 위 검색창에 단지 이름(예: 헬리오시티)을 적어도 돼요.
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
              {[['11680', '강남구'], ['11650', '서초구'], ['11710', '송파구'], ['11440', '마포구'],
                ['11200', '성동구'], ['41135', '분당구'], ['41117', '수원 영통'], ['26350', '해운대구']].map(([code, label]) => (
                <button key={code} onClick={() => addRegionAndFetch(code)} style={{
                  border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, borderRadius: 999,
                  padding: '7px 12px', fontSize: 12.5, cursor: 'pointer', color: PALETTE.textPrimary,
                }}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 지도 위 단지 탐색 패널: 실거래가가 있는 단지를 바로 선택 */}
        {/* 단지 상세 패널이 오른쪽에 떠 있을 때는 겹치지 않게 숨긴다. */}
        {/* v230: 지역을 고르지 않아도 지도를 움직여 불러온 주변 단지가 있으면 목록을 보여준다(단지 중심). */}
        {(allTx.length > 0 || mapPanelList.length > 0) && !selectedApt && (
          <div ref={panelElRef} className={`map-complex-panel${mapPanelMinimized ? ' is-min' : ''}`} style={{
            // 도구줄(카드 포함) 바로 아래. 아직 못 쟀거나 한 줄뿐이면 예전 값(72)을 유지한다.
            // v221: 머리글의 손잡이로 끌어 옮기면(넓은 화면만) 그 자리에 놓고, 높이는 지도 바닥까지.
            ...(listPos
              ? {
                position: 'absolute', left: listPos.x, top: listPos.y, width: listW, zIndex: 19,
                height: mapPanelMinimized ? 'auto' : Math.max(160, mapBox.h - listPos.y - 18),
              }
              : {
                position: 'absolute', top: Math.max(72, 14 + topRowH + 8), right: 14, width: listW, zIndex: 19,
                bottom: mapPanelMinimized ? 'auto' : 18,
              }),
            background: 'rgba(255,255,255,0.97)', border: `1px solid ${PALETTE.border}`,
            borderRadius: 14, boxShadow: '0 8px 28px rgba(0,0,0,0.12)', overflow: 'hidden',
            backdropFilter: 'blur(10px)',
          }}
          >
            <div
              style={{
                padding: '14px 14px 10px', borderBottom: mapPanelMinimized ? 'none' : `1px solid ${PALETTE.border}`,
                display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', cursor: 'pointer',
              }}
              onClick={() => setMapPanelMinimized((v) => !v)}
            >
              <div>
                <div style={{ fontSize: 14, fontWeight: 800 }}>
                  단지 탐색
                  {mapPanelMinimized && (
                    <span style={{ marginLeft: 6, fontSize: 11.5, fontWeight: 600, color: PALETTE.textMuted }}>
                      {(mapPanelList.total ?? complexCompare.length).toLocaleString()}개{locOn ? ` · ${locLabel}` : ''}
                    </span>
                  )}
                </div>
                {!mapPanelMinimized && (
                  <div style={{ fontSize: 11, color: PALETTE.textMuted, marginTop: 3 }}>
                    최근 거래가 있는 단지를 선택하면 상세정보를 확인할 수 있어요.
                  </div>
                )}
              </div>
              {/* 화살표만으로는 누르는 곳인지 알기 어려워서 글자로 보여준다(v186). */}
              <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, marginLeft: 8 }}>
                {/* v221: 넓은 화면에서는 손잡이(⠿)를 끌어 목록 창을 옮기고, ↺로 원래 자리(오른쪽)로 */}
                {!phoneWide && (
                  <span
                    className="list-drag-grip"
                    onPointerDown={startListDrag}
                    onClick={(e) => e.stopPropagation()}
                    title="끌어서 목록 창 옮기기"
                    style={{ cursor: 'grab', touchAction: 'none', userSelect: 'none', color: PALETTE.textMuted, fontSize: 14, lineHeight: 1, padding: '0 2px' }}
                  >
                    ⠿
                  </span>
                )}
                {listPos && (
                  <span
                    onClick={(e) => { e.stopPropagation(); listDrag.setPos(null); }}
                    title="목록 창을 원래 자리(오른쪽)로"
                    style={{ cursor: 'pointer', color: PALETTE.textMuted, fontSize: 13, lineHeight: 1 }}
                  >
                    ↺
                  </span>
                )}
                <span style={{ fontSize: 11.5, fontWeight: 700, color: PALETTE.accent, whiteSpace: 'nowrap' }}>
                  {mapPanelMinimized ? '목록 열기' : '접기'}
                </span>
              </span>
            </div>
            {!mapPanelMinimized && (
              <div style={{ display: 'flex', borderBottom: `1px solid ${PALETTE.border}` }}>
                {/* v225: 탭이 4개가 되어 이름을 줄였다(마우스를 올리면 원래 이름) */}
                {[['complexes', '단지', '단지'], ['trades', '최근거래', '최근 거래·신고가'], ...(dealType === 'trade' ? [['gap', '갭 순위', '34평 갭 순위'], ['peak', '전고점', '전고점 대비 (최고가 대비 지금 가격)']] : [])].map(([k, l, full]) => (
                  <button key={k} title={full} onClick={() => setPanelView(k)} style={{
                    flex: 1, border: 'none', background: 'transparent', padding: '8px 0', fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap',
                    fontWeight: panelView === k ? 800 : 500, color: panelView === k ? PALETTE.accent : PALETTE.textMuted,
                    borderBottom: panelView === k ? `2px solid ${PALETTE.accent}` : '2px solid transparent',
                  }}>{l}</button>
                ))}
              </div>
            )}
            {!mapPanelMinimized && (
            <div style={{ overflowY: 'auto', height: 'calc(100% - 98px)' }}>
              {panelView === 'trades' ? (
                <RecentTradesFeed
                  codes={selected}
                  isTrade={dealType === 'trade'}
                  onPick={(r) => {
                    const coord = mapComplexCoordByKey.get(`${r.regionCode}|${r.dong}|${r.apt}`) || codeToLatLng[r.regionCode];
                    setSelectedApt({ apt: r.apt, dong: r.dong, regionCode: r.regionCode, lat: coord?.lat, lng: coord?.lng });
                    if (coord) setFocusLatLng(coord);
                  }}
                />
              ) : panelView === 'peak' ? (
                <>
                  {/* v225: 전고점 대비 — 단지·평형별 받은 기간(최근 8년) 최고가와 가장 최근 거래가 비교 */}
                  <div style={{ padding: '8px 14px', borderBottom: `1px solid ${PALETTE.border}`, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {[
                      ['평형', peakSize, setPeakSize, [['all', '전체'], ['u20', '~20평'], ['20s', '20평대'], ['30s', '30평대'], ['40p', '40평+']]],
                      ['최근 거래', peakRecent, setPeakRecent, [['12', '1년 안'], ['6', '6개월 안']]],
                      ['거래 수', peakMinN, setPeakMinN, [[3, '3건+'], [5, '5건+'], [10, '10건+']]],
                      ['정렬', peakSort, setPeakSort, [['drop', '많이 내린 순'], ['near', '전고점 가까운 순']]],
                    ].map(([label, val, set, opts]) => (
                      <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 10.5, color: PALETTE.textMuted, width: 52, flexShrink: 0 }}>{label}</span>
                        {opts.map(([k, l]) => (
                          <button key={k} onClick={() => set(k)} style={{ ...chipStyle(val === k), padding: '3px 8px', fontSize: 10.5 }}>{l}</button>
                        ))}
                      </div>
                    ))}
                  </div>
                  <div style={{ padding: '8px 14px', fontSize: 10.5, color: PALETTE.textMuted, borderBottom: `1px solid ${PALETTE.border}`, lineHeight: 1.5 }}>
                    {!peakProgress
                      ? '구 단위로 지역을 고르면 볼 수 있어요(시·도 전체는 제외, 최대 3곳).'
                      : !peakProgress.ready
                        ? `최근 ${peakProgress.years}년 매매를 불러오는 중… (${peakProgress.done}/${peakProgress.total}) — 처음엔 구마다 수십 초 걸려요.`
                        : `최근 ${peakProgress.years}년 안 최고가 대비 가장 최근 거래가예요. 단지·평형(전용 ㎡)별 ${peakRows.length.toLocaleString()}개${peakRows.length > 80 ? ' · 80개까지 표시' : ''}. 층·향에 따라 한 건 가격이 튈 수 있어요.${peakProgress.failed ? ` (일부 기간 ${peakProgress.failed}곳을 못 받아 빠졌을 수 있어요)` : ''}`}
                  </div>
                  {peakRows && peakRows.length === 0 && (
                    <div style={{ padding: '14px', fontSize: 11.5, color: PALETTE.textMuted }}>조건에 맞는 단지가 없어요. 조건을 넓혀 보세요.</div>
                  )}
                  {(peakRows || []).slice(0, 80).map((r, i) => {
                    const coord = mapComplexCoordByKey.get(r.key) || codeToLatLng[r.regionCode];
                    const pct = Math.round(r.dropPct * 10) / 10;
                    return (
                      <button
                        key={`${r.key}|${r.area}`}
                        data-peak-row="1"
                        onClick={() => {
                          setSelectedApt({ apt: r.apt, dong: r.dong, regionCode: r.regionCode, lat: coord?.lat, lng: coord?.lng });
                          if (coord) setFocusLatLng(coord);
                        }}
                        style={{ width: '100%', textAlign: 'left', border: 'none', borderBottom: `1px solid ${PALETTE.border}`, background: 'transparent', padding: '10px 14px', cursor: 'pointer' }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i + 1}. {r.apt}</div>
                            <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 3 }}>{r.pyeong}평({r.area}㎡) · {r.dong}{r.buildYear ? ` · ${r.buildYear}년` : ''} · {r.n}건</div>
                            <div style={{ fontSize: 10.5, color: PALETTE.textSecondary, marginTop: 2 }}>
                              최고 {fmtWon(r.peak)}({ymdShort(r.peakDate)}) → 최근 {fmtWon(r.latest)}({ymdShort(r.latestDate)})
                            </div>
                          </div>
                          <div style={{ flexShrink: 0, textAlign: 'right' }}>
                            <div style={{ fontSize: 13, fontWeight: 800, color: pct < 0 ? PALETTE.down : PALETTE.up }}>{pct === 0 ? '전고점' : `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`}</div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </>
              ) : panelView === 'gap' ? (
                <>
                  <div style={{ padding: '8px 14px', borderBottom: `1px solid ${PALETTE.border}`, display: 'flex', flexDirection: 'column', gap: 5 }}>
                    {[
                      ['준공', gapAge, setGapAge, [['all', '전체'], ['10', '10년 이내'], ['15', '15년 이내'], ['20', '20년 이내']]],
                      ['34평 매매', gapMinN, setGapMinN, [[2, '2건+'], [5, '5건+'], [10, '10건+']]],
                      ['역 거리', gapStation, setGapStation, [['all', '전체'], ['500', '500m 이내'], ['1000', '1km 이내']]],
                      ['초등학교', gapSchool, setGapSchool, [['all', '전체'], ['300', '300m 이내'], ['500', '500m 이내']]],
                      ['세대수', gapHH, setGapHH, [['all', '전체'], ['300', '300+'], ['500', '500+'], ['1000', '1000+']]],
                    ].map(([label, val, set, opts]) => (
                      <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 10.5, color: PALETTE.textMuted, width: 52, flexShrink: 0 }}>{label}</span>
                        {opts.map(([k, l]) => (
                          <button key={k} onClick={() => set(k)} style={{ ...chipStyle(val === k), padding: '3px 8px', fontSize: 10.5 }}>{l}</button>
                        ))}
                      </div>
                    ))}
                    {gapFilterOn && (
                      <span style={{ alignSelf: 'flex-end', fontSize: 10.5, color: PALETTE.accent, textDecoration: 'underline', cursor: 'pointer' }} onClick={resetGapFilters}>조건 모두 해제</span>
                    )}
                  </div>
                  <div style={{ padding: '8px 14px', fontSize: 10.5, color: PALETTE.textMuted, borderBottom: `1px solid ${PALETTE.border}`, lineHeight: 1.5 }}>
                    {!gapRows
                      ? '34평 매매·전세 거래를 불러오는 중…'
                      : `조회 지역·기간의 34평(전용 약 84㎡) 갭이 작은 순 ${gapRows.length}개 단지예요${gapRows.length < complexGapList.length ? `(조건 전 ${complexGapList.length}개)` : ''}${gapRows.length > 60 ? ' · 60개까지 표시' : ''}. 갭 = 매매 중간값 − 전세 중간값, 매매·전세 각 2건 이상인 단지만.${gapSchool !== 'all' && !elemSchools ? ' (학교 위치 불러오는 중…)' : ''}${gapHH !== 'all' && hhData && Object.keys(hhData).length === 0 ? ' (세대수 불러오는 중…)' : ''}`}
                  </div>
                  {gapRows && gapRows.length === 0 && (
                    <div style={{ padding: '14px', fontSize: 11.5, color: PALETTE.textMuted }}>조건에 맞는 단지가 없어요. 조건을 넓히거나 기간을 늘려 보세요.</div>
                  )}
                  {(gapRows || []).slice(0, 60).map((g, i) => {
                    const coord = mapComplexCoordByKey.get(g.key) || codeToLatLng[g.regionCode];
                    const gsc = schoolInfoOf ? schoolInfoOf(g.regionCode, g.dong, g.apt) : null; // v214 (학교 위치를 받았을 때만)
                    const ghh = householdsOf ? householdsOf(g.regionCode, g.dong, g.apt) : null; // v214 (세대수를 받았을 때만)
                    return (
                      <button
                        key={g.key}
                        onClick={() => {
                          setSelectedApt({ apt: g.apt, dong: g.dong, regionCode: g.regionCode, lat: coord?.lat, lng: coord?.lng });
                          if (coord) setFocusLatLng(coord);
                        }}
                        style={{ width: '100%', textAlign: 'left', border: 'none', borderBottom: `1px solid ${PALETTE.border}`, background: 'transparent', padding: '10px 14px', cursor: 'pointer' }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i + 1}. {g.apt}</div>
                            <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 3 }}>{uniqueRegionLabel(g.regionCode)} {g.dong}{g.buildYear ? ` · ${g.buildYear}년` : ''} · 매매 {g.nSale}·전세 {g.nJeonse}건{ghh ? ` · ${ghh.toLocaleString()}세대` : ''}</div>
                            {g.stationName && (
                              <div style={{ fontSize: 10.5, color: PALETTE.textSecondary, marginTop: 2 }} title="가장 가까운 지하철역까지 직선거리예요(걷는 길은 더 길 수 있어요).">
                                🚇 {g.stationName.endsWith('역') ? g.stationName : `${g.stationName}역`} {g.stationM.toLocaleString()}m{g.stationExact ? '' : ' (동 중심 기준)'}
                              </div>
                            )}
                            {gsc && (
                              <div style={{ fontSize: 10.5, color: PALETTE.textSecondary, marginTop: 2 }} title="가장 가까운 초등학교까지 직선거리예요(학구·통학로는 다를 수 있어요).">
                                🏫 {gsc.name} {gsc.m.toLocaleString()}m{gsc.exact ? '' : ' (동 중심 기준)'}
                              </div>
                            )}
                          </div>
                          <div style={{ flexShrink: 0, textAlign: 'right' }}>
                            <div style={{ fontSize: 12.5, fontWeight: 800 }}>갭 {fmtWon(g.gap)}</div>
                            <div style={{ fontSize: 10, color: PALETTE.textSecondary, marginTop: 2 }}>매매 {fmtWon(g.sale)} · 전세 {fmtWon(g.jeonse)}</div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </>
              ) : (<>
              {setListStation && (
                <div style={{ padding: '6px 14px', borderBottom: `1px solid ${PALETTE.border}`, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 10.5, color: PALETTE.textMuted, width: 52, flexShrink: 0 }}>역 거리</span>
                  {[['all', '전체'], ['500', '500m 이내'], ['1000', '1km 이내']].map(([k, l]) => (
                    <button key={k} onClick={() => setListStation(k)} style={{ ...chipStyle(listStation === k), padding: '3px 8px', fontSize: 10.5 }}>{l}</button>
                  ))}
                </div>
              )}
              {setListSchool && (
                <div style={{ padding: '6px 14px', borderBottom: `1px solid ${PALETTE.border}`, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 10.5, color: PALETTE.textMuted, width: 52, flexShrink: 0 }}>초등학교</span>
                  {[['all', '전체'], ['300', '300m 이내'], ['500', '500m 이내']].map(([k, l]) => (
                    <button key={k} onClick={() => setListSchool(k)} style={{ ...chipStyle(listSchool === k), padding: '3px 8px', fontSize: 10.5 }}>{l}</button>
                  ))}
                  {listSchool !== 'all' && !elemSchools && <span style={{ fontSize: 10, color: PALETTE.textMuted }}>학교 위치 불러오는 중…</span>}
                </div>
              )}
              {setListHH && (
                <div style={{ padding: '6px 14px', borderBottom: `1px solid ${PALETTE.border}`, display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 10.5, color: PALETTE.textMuted, width: 52, flexShrink: 0 }}>세대수</span>
                  {[['all', '전체'], ['300', '300+'], ['500', '500+'], ['1000', '1000+']].map(([k, l]) => (
                    <button key={k} onClick={() => setListHH(k)} style={{ ...chipStyle(listHH === k), padding: '3px 8px', fontSize: 10.5 }}>{l}</button>
                  ))}
                  {listHH !== 'all' && hhData && Object.keys(hhData).length === 0 && <span style={{ fontSize: 10, color: PALETTE.textMuted }}>세대수 불러오는 중…</span>}
                  {(listStation !== 'all' || listSchool !== 'all' || listHH !== 'all') && (
                    <span
                      style={{ marginLeft: 'auto', fontSize: 10.5, color: PALETTE.accent, textDecoration: 'underline', cursor: 'pointer' }}
                      onClick={() => { if (setListStation) setListStation('all'); if (setListSchool) setListSchool('all'); setListHH('all'); }}
                    >
                      조건 모두 해제
                    </span>
                  )}
                </div>
              )}
              {kwRows && (
                <div style={{ padding: '8px 14px', fontSize: 10.5, color: PALETTE.textMuted, borderBottom: `1px solid ${PALETTE.border}`, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>"{mapKeyword.trim()}" 검색 결과 {kwRows.length}개{kwRows.length > 60 ? ' (60개까지 표시)' : ''}</span>
                  <span style={{ cursor: 'pointer', color: PALETTE.accent, textDecoration: 'underline', flexShrink: 0 }} onClick={() => setMapKeyword('')}>검색 지우기</span>
                </div>
              )}
              {!kwRows && clusterRows && (
                <div style={{ padding: '8px 14px', fontSize: 10.5, color: PALETTE.textMuted, borderBottom: `1px solid ${PALETTE.border}`, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>누른 묶음의 단지 {clusterRows.length}개{locOn ? ` · ${locLabel} ${clusterRows.filter(nearStation).length}개` : ''}</span>
                  <span style={{ cursor: 'pointer', color: PALETTE.accent, textDecoration: 'underline', flexShrink: 0 }} onClick={() => setClusterKeys(null)}>전체 보기</span>
                </div>
              )}
              {!kwRows && !clusterRows && budgetMatches && (
                // 예산 필터가 켜져 있으면 목록이 그 조건으로 걸러진다는 걸 머리글로 알려주고, 바로 끌 수 있게 한다.
                // (0개일 때 아무 설명이 없으면 "고장 났다"로 보이기 쉽다 — 예: 이전 검색의 "8억 이하"가 남아 있는 경우)
                <div data-budget-header="1" style={{ padding: '8px 14px', fontSize: 10.5, color: PALETTE.textMuted, borderBottom: `1px solid ${PALETTE.border}`, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>
                    {budgetMatches.length === 0
                      ? `예산 ${budgetAmount}억 이하인 단지가 없어요`
                      : `예산 ${budgetAmount}억 이하 단지 ${budgetMatches.length}개${locOn ? ` · ${locLabel} ${budgetMatches.filter(nearStation).length}개` : ''}`}
                  </span>
                  <span
                    data-budget-clear="1"
                    style={{ cursor: 'pointer', color: PALETTE.accent, textDecoration: 'underline', flexShrink: 0 }}
                    onClick={() => { setBudgetAmount(''); setBudgetSearchOpen(false); }}
                  >
                    예산 조건 해제
                  </span>
                </div>
              )}
              {!kwRows && !clusterRows && !budgetMatches && mapViewportBounds && (
                <div style={{ padding: '8px 14px', fontSize: 10.5, color: PALETTE.textMuted, borderBottom: `1px solid ${PALETTE.border}` }}>
                  현재 화면의 거래 있는 단지{locOn ? `(${locLabel})` : ''} {mapPanelList.total ?? mapPanelList.length}개{(mapPanelList.total ?? 0) > mapPanelList.length ? ` (${mapPanelList.length}개까지 표시)` : ''}
                </div>
              )}
              {(freshCount > 0 || freshOnly) && (
                <div data-fresh-filter="1" style={{ padding: '6px 14px', borderBottom: `1px solid ${PALETTE.border}`, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button" data-fresh-only={freshOnly ? '1' : '0'} onClick={() => setFreshOnly((v) => !v)}
                    title="가장 최근 수도권 일일 신고에 새 매매 거래가 공개된 단지만 보여요"
                    style={{ ...chipStyle(freshOnly), padding: '3px 9px', fontSize: 10.5 }}
                  >
                    🆕 새 신고 단지만 {freshCount}
                  </button>
                  {freshOnly && <span style={{ fontSize: 10, color: PALETTE.textMuted }}>최근 일일 신고 기준</span>}
                </div>
              )}
              {/* v238: 목록은 20개씩만 그린다("더 보기"로 20개씩 추가). 예전엔 화면 속 단지 400여 개를 한 번에 그리면서 줄마다
                  가까운 역·초등학교 거리까지 계산해 지도가 느려졌다. 역·학교·세대수는 단지를 누르면 상세에서 본다. */}
              {listAll.slice(0, listLimit).map((c, i) => {
                const coord = mapComplexCoordByKey.get(`${c.regionCode}|${c.dong}|${c.apt}`) || codeToLatLng[c.regionCode];
                const priceVal = c.latestPrice ?? (isRent ? c.deposit : c.amount);
                const areaVal = c.latestArea ?? c.area;
                // 평당가·신축·등락률(v182). 묶음/예산 목록 행에는 준공연도·등락률이 없어서 있는 것만 보인다.
                const ppp = c.unitPrice ?? c.latestPyeong;
                const built = Number(c.buildYear);
                const isNew = built > 0 && new Date().getFullYear() - built <= 5;
                const showChange = c.change != null && c.count >= 2;
                const st = null;
                const sc = null;
                const hh = null;
                return (
                  <button
                    key={`${c.regionCode}|${c.dong}|${c.apt}|${i}`}
                    onClick={() => {
                      setSelectedApt({ apt: c.apt, dong: c.dong, regionCode: c.regionCode, lat: coord?.lat, lng: coord?.lng });
                      if (coord) setFocusLatLng(coord);
                    }}
                    style={{
                      width: '100%', textAlign: 'left', border: 'none', borderBottom: `1px solid ${PALETTE.border}`,
                      background: 'transparent', padding: '11px 14px', cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.apt}</span>
                          {isNew && <span style={{ flexShrink: 0, fontSize: 9.5, fontWeight: 800, color: PALETTE.accent, background: '#FDECEC', borderRadius: 4, padding: '1px 4px' }}>신축</span>}
                          {/* v227: 동별 대장 아파트(같은 동 34평 매매 중간값 1위) */}
                          {coord && coord.leader && <span title="같은 동에서 조회 기간 34평 매매 중간값이 가장 높은 단지예요" style={{ flexShrink: 0, fontSize: 9.5, fontWeight: 800, color: '#8A6100', background: '#FFF4D6', borderRadius: 4, padding: '1px 4px' }}>👑 대장</span>}
                          {/* v264: 최근 일일 신고 리포트의 신고가 단지 */}
                          {coord && coord.newHigh && (
                            <span title={`최근 일일 신고에서 신고가: 전용 ${Math.round(coord.newHigh.ar)}㎡ ${(coord.newHigh.p / 10000).toFixed(2)}억${coord.newHigh.pm ? ` (이전 최고 ${(coord.newHigh.pm / 10000).toFixed(2)}억)` : ''}`}
                              style={{ flexShrink: 0, fontSize: 9.5, fontWeight: 800, color: '#fff', background: PALETTE.up, borderRadius: 4, padding: '1px 4px' }}>🔺 신고가</span>
                          )}
                          {/* v305: 최근 일일 신고에 새 거래(신고가 아님) */}
                          {coord && !coord.newHigh && coord.fresh > 0 && (
                            <span data-list-fresh="1" title={`최근 일일 신고에서 새로 공개된 매매 ${coord.fresh}건`}
                              style={{ flexShrink: 0, fontSize: 9.5, fontWeight: 800, color: '#fff', background: PALETTE.accent, borderRadius: 4, padding: '1px 4px' }}>NEW {coord.fresh}</span>
                          )}
                        </div>
                        <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 3 }}>{uniqueRegionLabel(c.regionCode)} {c.dong}{built > 0 ? ` · ${built}년` : ''}{c.count != null ? ` · ${c.count}건` : ''}{hh ? ` · ${hh.toLocaleString()}세대` : ''}</div>
                        {st && (
                          <div style={{ fontSize: 10.5, color: PALETTE.textSecondary, marginTop: 2 }} title="가장 가까운 지하철역까지 직선거리예요(걷는 길은 더 길 수 있어요).">
                            🚇 {st.name.endsWith('역') ? st.name : `${st.name}역`} {st.m.toLocaleString()}m{st.exact ? '' : ' (동 중심 기준)'}
                          </div>
                        )}
                        {sc && (
                          <div style={{ fontSize: 10.5, color: PALETTE.textSecondary, marginTop: 2 }} title="가장 가까운 초등학교까지 직선거리예요(학구·통학로는 다를 수 있어요).">
                            🏫 {sc.name} {sc.m.toLocaleString()}m{sc.exact ? '' : ' (동 중심 기준)'}
                          </div>
                        )}
                      </div>
                      <div style={{ flexShrink: 0, textAlign: 'right' }}>
                        <div style={{ fontSize: 12.5, fontWeight: 800 }}>{priceVal != null ? fmtWon(priceVal) : '-'}</div>
                        {ppp != null && <div style={{ fontSize: 10, color: PALETTE.textSecondary, marginTop: 2 }}>평당 {fmtWon(ppp)}</div>}
                        <div style={{ fontSize: 10, color: PALETTE.textMuted, marginTop: 2 }}>
                          {areaVal != null ? fmtArea(areaVal) : ''}
                          {showChange && <span style={{ marginLeft: 4, fontWeight: 700, color: c.change > 0 ? PALETTE.up : c.change < 0 ? PALETTE.down : PALETTE.textMuted }}>{fmtPct(c.change)}</span>}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
              {listAll.length > listLimit && (
                <button
                  type="button"
                  data-list-more="1"
                  onClick={() => setListLimit((n) => n + 20)}
                  style={{ width: '100%', border: 'none', background: PALETTE.panelAlt, padding: '10px 14px', fontSize: 12, fontWeight: 700, color: PALETTE.textSecondary, cursor: 'pointer' }}
                >
                  20개 더 보기 (남은 {listAll.length - listLimit}개)
                </button>
              )}
              </>)}
            </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
