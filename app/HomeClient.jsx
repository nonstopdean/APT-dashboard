'use client';

import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import * as topojson from 'topojson-client';
import { geoMercator, geoPath } from 'd3-geo';
import KakaoChoropleth from '../components/KakaoChoropleth';
import NaverChoropleth from '../components/NaverChoropleth';
import {
  ResponsiveContainer, LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { RefreshCw, TrendingUp, TrendingDown, AlertCircle, X, Building2, ChevronLeft, ChevronRight, Home as HomeIcon, Map as MapIcon, LayoutDashboard, GitCompare, Menu } from 'lucide-react';
import { REGION_GROUPS, regionLabel, SIDO_AGGREGATES, isSidoAggregate, expandRegionCode, isRegulatedByCode } from '../lib/regions';
import { withNewName } from '../lib/region-rename';
import { searchRegions } from '../lib/region-search';
import { fetchDongGeoForSido, normalizeDongName } from '../lib/dong-geo';
import { indexHouseholds, findHouseholds } from '../lib/household-match';
import { nearestStation, allStations } from '../lib/subway';
import { SIDO_REGIONS, roneRegionLabel } from '../lib/rone-regions';
import { parseSearchQuery } from '../lib/search-parse';
import { buildDaily, latestDate, localToLoad, fetchDailyWeek, isCapitalCode } from '../lib/daily-map';
import { complexIdentity } from '../lib/complex-name';
import { normalizeComplexName, findKaptMatch } from '../lib/complex-match';
import { buildChangeIndex, changeNote, lastCompleteYm } from '../lib/market-change';
import MapSearchPanel from '../components/MapSearchPanel';
import { combineSignals, signalNote } from '../lib/market-signal';
import { resolveMarkerCoord } from '../lib/geocode-pick';
import { geocodeCache, fetchServerGeocodeCache } from '../lib/geocodeCache';
import { jeonseRatioSeries, gapByArea } from '../lib/jeonse-ratio';
import { supplyPyeong } from '../lib/pyeong';
import { peerPriceCompare, gapIndex, gapSeries, dongLeaders } from '../lib/peer-compare';
import { peakDropRows } from '../lib/peak-drop';
import { matchSearchedComplex, localComplexMatches } from '../lib/complex-search';
import { sidoBubbles, sggBubbles, dongBubbles } from '../lib/area-bubbles';
import ComplexSuggest from '../components/ComplexSuggest';
import ComplexDetail from '../components/ComplexDetail';
import MapTab from '../components/MapTab';
import usePeriodData from '../components/usePeriodData';
import { collectTx } from '../lib/period';
import CompareTab from '../components/CompareTab';
import SubscriptionsTab from '../components/SubscriptionsTab';
import AnalyticsTab from '../components/AnalyticsTab';
import MarketTab from '../components/MarketTab';
import FavoritesTab from '../components/FavoritesTab';
import {
  LINE_COLORS, PALETTE, fmtPct, fmtArea, fmtManwon, calcAcquisitionTax, calcLoanEstimate, slopeClass, labelFor,
  fmtWon, monthLabel, SIDO_SHORT_NAMES, LISTING_STATUSES, VISIT_CHECK_ITEMS, VISIT_RATINGS, HEADER_HEIGHT,
  fmtYm, TD_WRAP,
} from '../lib/ui-helpers';

const RONE_ONLY_EXTRA = SIDO_REGIONS.filter((r) => ['90001', '90002', '90003'].includes(r.code));
const UNIT_FILTER_LABELS = {
  u20: '20평 미만', '20s': '20평대', '30s': '30평대', '40s': '40평대', '50p': '50평 이상',
  sqm59: '59㎡', sqm74: '74㎡', sqm84: '84㎡', sqm101: '101㎡',
};

const DEFAULT_SELECTED = [];
// 폰 하단 탭바의 "더보기"에 들어가는 탭(나머지 홈·지도·대시보드·비교는 탭바에 바로 있다).
const MORE_TABS = [
  { key: 'subscriptions', label: '분양정보' },
  { key: 'analytics', label: '순위·통계' },
  // v307: 시장분석 한 탭에 몰려 있던 기능을 시장지표·일일 신고·실거래 리포트로 나눴다(단지·지역 비교는 비교분석 탭으로).
  { key: 'pick', label: '🎯 매수 추천' }, // v360(유료 AI 비서 v358은 메뉴에서 숨김)
  { key: 'onbid', label: '🔨 경·공매' }, // v370, v382
  { key: 'market', label: '시장지표' },
  { key: 'brief', label: '지역 리포트' }, // v316
  { key: 'candidates', label: '후보 비교' }, // v318
  { key: 'policy', label: '정책·대출 소식' }, // v325
  { key: 'weekly', label: '주간 시황' }, // v314
  { key: 'daily', label: '일일 신고' },
  { key: 'report', label: '실거래 리포트' },
  { key: 'favorites', label: '즐겨찾기' },
];
const MARKET_MODES = ['pick', 'onbid', 'market', 'brief', 'candidates', 'policy', 'weekly', 'daily', 'report'];
const SIDO_FULL_TO_SHORT = {
  서울특별시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주',
  대전광역시: '대전', 울산광역시: '울산', 세종특별자치시: '세종', 경기도: '경기', 강원특별자치도: '강원',
  충청북도: '충북', 충청남도: '충남', 전북특별자치도: '전북', 전라남도: '전남', 경상북도: '경북',
  경상남도: '경남', 제주특별자치도: '제주',
};
// v221: 조건 패널의 시·도 버튼 이름. 예전엔 끝의 '도'까지 지워서 "경상북"·"충청남"처럼 보였다.
// 시는 짧게(서울·부산), 도는 '도'까지(경기도·경상북도), 특별자치도는 흔히 쓰는 이름(강원도·전라북도·제주도). 정식 이름은 title로.
const SIDO_BUTTON_LABEL = {
  강원특별자치도: '강원도', 전북특별자치도: '전라북도', 제주특별자치도: '제주도',
};
const sidoButtonLabel = (sido) => SIDO_BUTTON_LABEL[sido] || sido.replace(/특별자치시$|광역시$|특별시$/, '');

const ACCENT_TEXT = '#FFFFFF';

// 국토부 API는 전용면적(㎡)만 제공하고 공급면적은 주지 않아서 (건물마다 비율이 달라 정확한
// 환산이 불가능), 평 단위 전용면적만 정수로 보여준다.
function fmtPyeong(area) {
  if (area == null || Number.isNaN(area)) return '-';
  return `${Math.round(area / 3.3058)}평`;
}

// 억 단위로 안 바꾸고 항상 만원 단위 그대로 보여준다.
// 두 좌표 사이의 실제 거리(미터)를 계산한다 — 주변 단지 비교에 사용.
function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// 동지(12/21) 하루 동안 각 방향(향) 창면이 직사광을 받는 시간을 천문 계산으로 구한다.
// 대기굴절·지형 음영은 무시한 근사치라서 ±10분 내외 오차가 있고, 건물 배치는 반영되지 않는다.
function computeWinterSun(latDeg, lngDeg) {
  const rad = Math.PI / 180;
  const lat = latDeg * rad;
  const decl = -23.44 * rad;
  const H0 = Math.acos(Math.max(-1, Math.min(1, -Math.tan(lat) * Math.tan(decl)))) / rad; // 일출/일몰 시각각
  const noon = 12 + (135 - lngDeg) * 4 / 60; // KST 기준 태양정중시각 (한국 표준자오선 135°E)
  const fmtHm = (h) => {
    let m = Math.round(h * 60);
    const hh = Math.floor(m / 60);
    m %= 60;
    return `${String(hh).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };
  const noonAlt = 90 - Math.abs(latDeg - decl / rad);
  const facades = [['남향', 180], ['남동향', 135], ['동향', 90], ['남서향', 225], ['서향', 270]].map(([label, D]) => {
    let cnt = 0;
    const step = 1 / 6; // 10분 간격
    for (let t = noon - H0 / 15; t <= noon + H0 / 15; t += step) {
      const H = (t - noon) * 15 * rad;
      const sinAlt = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H);
      if (sinAlt <= 0) continue;
      const A = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat));
      const az = (180 + A / rad + 360) % 360; // 북쪽 기준 시계방향 방위각
      if (Math.abs(az - D) < 90) cnt += 1;
    }
    return { label, hours: Math.round(cnt * step * 10) / 10 };
  });
  return {
    sunrise: fmtHm(noon - H0 / 15),
    sunset: fmtHm(noon + H0 / 15),
    noonAlt: Math.round(noonAlt),
    facades,
  };
}

// 취득세 대략 계산 (1주택자 기준 표준세율 근사치 + 지방교육세 등). 다주택자 중과, 생애최초 감면 등은
// 반영하지 않은 단순 참고용 수치이며, 실제 세액은 취득 시점 법령과 세무사 확인이 필요하다.
// 대출 가능액 대략 추정 (LTV만 반영한 단순 근사치, DSR/DTI·소득·기존대출 등은 미반영).
// z-score를 저평가/고평가 라벨로 바꾼다. 공식 시세 평가가 아니라, 지금 조회된 데이터
// 안에서 비슷한 지역·평형 대비 상대적으로 어디쯤인지 보여주는 참고용 점수임을 항상 명시한다.
// 표준정규분포 누적확률(대략치) — z-score를 "비교군 안에서 하위/상위 몇 %인지"로 바꿔서 보여준다.
function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  let p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  if (z > 0) p = 1 - p;
  return p;
}

// z-score를 "저평가/고평가" 같은 투자 판단성 단어 대신, 비교군 안에서의 상대적 위치(백분위)로
// 표현한다 — 공식 시세 평가가 아니라 지금 조회된 데이터 안에서의 통계적 위치일 뿐이라서다.
function valuationLabel(z) {
  if (z == null) return null;
  const pct = Math.round(normalCdf(z) * 100);
  // v244: 오름(빨강)·내림(파랑) 색과 헷갈리지 않게 — 상위는 남색, 하위는 회색(위치일 뿐 방향이 아니라서)
  if (z <= -1) return { text: `하위 ${pct}%`, color: '#55657F', bg: '#EEF2F7', extreme: z <= -2 };
  if (z >= 1) return { text: `상위 ${100 - pct}%`, color: '#1E3A8A', bg: 'rgba(30,58,138,0.10)', extreme: z >= 2 };
  return null;
}

function ZBadge({ z }) {
  const v = valuationLabel(z);
  if (!v) return <span style={{ fontSize: 10.5, color: '#9a9488' }}>-</span>;
  return (
    <span style={{ fontSize: 10.5, fontWeight: 700, color: v.color, background: v.bg, borderRadius: 6, padding: '2px 6px', whiteSpace: 'nowrap' }} title={`같은 지역·비슷한 평형 단지들과 비교했을 때 평당가 ${v.text} 위치(z=${z.toFixed(2)}). 저평가/고평가 판단이 아닌 통계적 위치일 뿐이며, 공식 시세평가가 아닙니다.`}>
      {v.text}
    </span>
  );
}

function Sparkline({ points }) {
  if (!points || points.length < 2) return <span style={{ fontSize: 10, color: '#9a9488' }}>-</span>;
  const w = 70; const h = 22;
  const min = Math.min(...points); const max = Math.max(...points);
  const range = max - min || 1;
  const step = w / (points.length - 1);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${(i * step).toFixed(1)} ${(h - ((p - min) / range) * h).toFixed(1)}`).join(' ');
  const up = points[points.length - 1] >= points[0];
  return (
    <svg width={w} height={h} aria-label={`최근 ${points.length}개월 평당가 추이`}>
      <path d={path} fill="none" stroke={up ? '#B23A2E' : '#3B6FE0'} strokeWidth="1.5" />
    </svg>
  );
}

// 층 분포를 "저층 n / 중층 n / 고층 n" 형태로 줄여서 보여준다 (단지 비교 표용).
function floorDistLabel(floorDist) {
  if (!floorDist) return '-';
  const parts = [];
  if (floorDist.low) parts.push(`저 ${floorDist.low}`);
  if (floorDist.mid) parts.push(`중 ${floorDist.mid}`);
  if (floorDist.high) parts.push(`고 ${floorDist.high}`);
  return parts.length ? parts.join(' / ') : '-';
}

// KOSTAT 지도 데이터의 시/도 코드(앞 2자리) -> 시/도 이름. 우리 REGION_GROUPS와 이름이 다른
// (개편된) 시/도는 별칭으로 연결한다.
const KOSTAT_SIDO_CODE_TO_NAME = {
  '11': '서울특별시', '21': '부산광역시', '22': '대구광역시', '23': '인천광역시',
  '24': '광주광역시', '25': '대전광역시', '26': '울산광역시', '29': '세종특별자치시',
  '31': '경기도', '32': '강원도', '33': '충청북도', '34': '충청남도',
  '35': '전라북도', '36': '전라남도', '37': '경상북도', '38': '경상남도', '39': '제주특별자치도',
};
const SIDO_NAME_ALIAS = { '강원도': '강원특별자치도', '전라북도': '전북특별자치도' };

function ymNow() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function ymShift(ym, delta) {
  const y = parseInt(ym.slice(0, 4), 10);
  const m = parseInt(ym.slice(4, 6), 10);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const currentYear = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: currentYear - 2005 + 1 }, (_, i) => String(2005 + i)).reverse();
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));

// v230: 평형·연식 조건 — 고른 지역의 거래(allTx)와 지도를 움직일 때 자동으로 불러온 주변 구 거래(browseTx)에 똑같이 쓴다.
function passesSizeAge(t, unitSizeFilter, buildYearFilter, thisYear) {
  if (unitSizeFilter !== 'all') {
    const p = supplyPyeong(t.area); // v193: 평형대는 공급면적 기준(추정) — 84㎡ = 34평 = 30평대
    const a = t.area;
    if (unitSizeFilter === 'u20' && !(p < 20)) return false;
    if (unitSizeFilter === '20s' && !(p >= 20 && p < 30)) return false;
    if (unitSizeFilter === '30s' && !(p >= 30 && p < 40)) return false;
    if (unitSizeFilter === '40s' && !(p >= 40 && p < 50)) return false;
    if (unitSizeFilter === '50p' && !(p >= 50)) return false;
    // 정확한 전용면적(㎡) 기준 — 같은 평형끼리 비교할 때는 "30평대"보다 이게 더 정확하다.
    // 실거래가는 84.97㎡처럼 딱 떨어지지 않는 경우가 많아 ±2㎡ 오차를 허용한다.
    if (unitSizeFilter.startsWith('sqm')) {
      if (a == null) return false;
      const target = parseInt(unitSizeFilter.slice(3), 10);
      if (Math.abs(a - target) > 2) return false;
    } else if (p == null) return false;
  }
  if (buildYearFilter !== 'all') {
    if (!t.buildYear) return false;
    const age = thisYear - t.buildYear;
    if (buildYearFilter === '5' && !(age <= 5)) return false;
    if (buildYearFilter === '10' && !(age <= 10)) return false;
    if (buildYearFilter === '15' && !(age <= 15)) return false;
    if (buildYearFilter === '20' && !(age <= 20)) return false;
    if (buildYearFilter === '20p' && !(age > 20)) return false;
  }
  return true;
}

const ymdOf = (t) => `${t.year}${String(t.month).padStart(2, '0')}${String(t.day).padStart(2, '0')}`;

// v230: 거래 → 단지별 한 줄(가장 최근 거래 + 건수·평당가·기간 등락률·층 분포). 평당가가 없는 단지는 뺀다. 정렬은 sortComplexRows.
function groupComplexRows(txs, isRent) {
  const groups = {};
  txs.forEach((t) => {
    const key = `${t.regionCode}|${t.dong}|${t.apt}`;
    if (!groups[key]) groups[key] = [];
    groups[key].push(t);
  });
  return Object.values(groups).map((rows) => {
    rows.sort((a, b) => ymdOf(b).localeCompare(ymdOf(a)));
    const latest = rows[0];
    const earliest = rows[rows.length - 1];
    const unitPrice = isRent ? (latest.isJeonse ? latest.depositPerPyeong : null) : latest.pricePerPyeong;
    const earliestUnitPrice = isRent ? (earliest.isJeonse ? earliest.depositPerPyeong : null) : earliest.pricePerPyeong;
    const change = unitPrice && earliestUnitPrice ? ((unitPrice - earliestUnitPrice) / earliestUnitPrice) * 100 : null;
    const floorDist = { low: 0, mid: 0, high: 0 };
    rows.forEach((r) => {
      const f = parseInt(r.floor, 10);
      if (!Number.isFinite(f)) return;
      if (f <= 10) floorDist.low += 1;
      else if (f <= 20) floorDist.mid += 1;
      else floorDist.high += 1;
    });
    return { ...latest, count: rows.length, unitPrice, change, floorDist };
  }).filter((r) => r.unitPrice != null);
}

// 'price'(평당가 낮은 순) | 'change'(등락률 높은 순) | 'recent'(최근 거래 순). 받은 배열을 그대로 정렬해 돌려준다.
function sortComplexRows(list, complexSort) {
  if (complexSort === 'change') return list.sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  if (complexSort === 'recent') return list.sort((a, b) => ymdOf(b).localeCompare(ymdOf(a)));
  return list.sort((a, b) => a.unitPrice - b.unitPrice);
}

export default function HomeClient() {
  const [dealType, setDealType] = useState('trade');
  const [unitSizeFilter, setUnitSizeFilter] = useState('all');
  const [buildYearFilter, setBuildYearFilter] = useState('all');
  const [propertyType, setPropertyType] = useState('apt'); // 'apt' | 'offi' (매매/전월세에만 적용)
  const isRent = dealType === 'rent';
  const isRone = dealType === 'rone';
  const isRatio = dealType === 'ratio';
  const isSilv = dealType === 'silv';
  const [panelOpen, setPanelOpen] = useState(true);
  const [viewMode, setViewMode] = useState('map'); // 'normal' | 'map' — 지도를 기본 화면으로
  const [startYm, setStartYm] = useState(ymShift(ymNow(), -5));
  const [endYm, setEndYm] = useState(ymNow());
  const [selected, setSelected] = useState(DEFAULT_SELECTED);
  const [status, setStatus] = useState('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [rawByRegionMonth, setRawByRegionMonth] = useState({});
  const [months, setMonths] = useState([]);
  const [fetchedAt, setFetchedAt] = useState(null);

  const [roneSeries, setRoneSeries] = useState({});
  const [roneMonths, setRoneMonths] = useState([]);
  const [roneUnmapped, setRoneUnmapped] = useState([]);

  const [saleRaw, setSaleRaw] = useState({});
  const [jeonseRaw, setJeonseRaw] = useState({});

  const setDealTypeSafe = (next) => {
    if (next !== 'rone') {
      setSelected((prev) => prev.filter((c) => !RONE_ONLY_EXTRA.some((r) => r.code === c)));
    }
    setDealType(next);
  };

  const [favorites, setFavorites] = useState([]);
  const [favName, setFavName] = useState('');
  const [mapFeatures, setMapFeatures] = useState(null);
  const [mapError, setMapError] = useState('');
  const [selectedApt, setSelectedApt] = useState(null);
  const [calcPriceInput, setCalcPriceInput] = useState('');
  const [nearbyRadius, setNearbyRadius] = useState(1000); // meters
  const [pinnedComplexes, setPinnedComplexes] = useState([]); // [{apt, dong, regionCode}] 최대 5개
  // 비교함은 이 기기에 저장해 다음 방문에도 남긴다(v190, "홈"으로 초기화해도 유지). 첫 렌더의 빈 배열이 저장값을
  // 덮어쓰지 않도록 저장 effect의 첫 실행은 건너뛴다(읽기 effect가 같은 렌더에서 먼저 돈다).
  const PINNED_KEY = 'apt-dashboard-pinned';
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(PINNED_KEY) || '[]');
      const ok = Array.isArray(saved)
        ? saved.filter((p) => p && typeof p.apt === 'string' && typeof p.dong === 'string' && /^\d{5}$/.test(String(p.regionCode))).slice(0, 5)
        : [];
      if (ok.length) setPinnedComplexes(ok.map((p) => ({ apt: p.apt, dong: p.dong, regionCode: String(p.regionCode) })));
    } catch (e) { /* 저장값이 깨졌거나 저장소를 못 쓰면 무시한다 */ }
  }, []);
  const pinnedSaveSkipRef = useRef(true);
  useEffect(() => {
    if (pinnedSaveSkipRef.current) { pinnedSaveSkipRef.current = false; return; }
    try { window.localStorage.setItem(PINNED_KEY, JSON.stringify(pinnedComplexes)); } catch (e) { /* 저장 실패는 조용히 무시 */ }
  }, [pinnedComplexes]);
  const [userAlerts, setUserAlerts] = useState([]);
  const [scenario, setScenario] = useState({ price: '', cash: '', rate: '4.0', years: '30', listingId: '' });
  const [myListings, setMyListings] = useState([]); // 사용자가 직접 기록한 매물 호가 (localStorage)
  const [listingForm, setListingForm] = useState({ apt: '', dong: '', area: '', floor: '', price: '', memo: '', status: '관심' });
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('myListings') || '[]');
      if (Array.isArray(saved)) setMyListings(saved);
    } catch (e) { /* 저장된 값이 손상된 경우 무시 */ }
  }, []);
  const saveListings = (next) => {
    setMyListings(next);
    try { localStorage.setItem('myListings', JSON.stringify(next)); } catch (e) { /* 저장 실패는 조용히 무시 */ }
  };
  const addListing = () => {
    if (!listingForm.apt || !listingForm.price) return;
    const today = new Date().toISOString().slice(0, 10);
    const entry = { ...listingForm, id: `${Date.now()}`, checkedAt: today, history: [{ status: listingForm.status, date: today }] };
    saveListings([entry, ...myListings]);
    setListingForm({ apt: '', dong: '', area: '', floor: '', price: '', memo: '', status: '관심' });
  };
  const removeListing = (id) => saveListings(myListings.filter((l) => l.id !== id));
  const updateListingStatus = (id, status) => {
    const today = new Date().toISOString().slice(0, 10);
    saveListings(myListings.map((l) => (
      l.id === id && l.status !== status
        ? { ...l, status, history: [...(l.history || []), { status, date: today }] }
        : l
    )));
  };

  // 현장답사 체크리스트 — 온라인 통계에 없는 방문 확인 정보를 이 기기에만 저장한다.
  const [myVisits, setMyVisits] = useState([]);
  const [visitForm, setVisitForm] = useState({
    apt: '', dong: '', memo: '', checks: Object.fromEntries(VISIT_CHECK_ITEMS.map((k) => [k, ''])),
  });
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('myVisits') || '[]');
      if (Array.isArray(saved)) setMyVisits(saved);
    } catch (e) { /* 저장된 값이 손상된 경우 무시 */ }
  }, []);
  const saveVisits = (next) => {
    setMyVisits(next);
    try { localStorage.setItem('myVisits', JSON.stringify(next)); } catch (e) { /* 저장 실패는 조용히 무시 */ }
  };
  const addVisit = () => {
    if (!visitForm.apt) return;
    const entry = { ...visitForm, id: `${Date.now()}`, visitedAt: new Date().toISOString().slice(0, 10) };
    saveVisits([entry, ...myVisits]);
    setVisitForm({ apt: '', dong: '', memo: '', checks: Object.fromEntries(VISIT_CHECK_ITEMS.map((k) => [k, ''])) });
  };
  const removeVisit = (id) => saveVisits(myVisits.filter((v) => v.id !== id));

  const [alertFormOpen, setAlertFormOpen] = useState(false);
  const [alertTargetPrice, setAlertTargetPrice] = useState('');
  const [alertDirection, setAlertDirection] = useState('below');
  const [alertSaving, setAlertSaving] = useState(false);

  // v256: 알림 지우기 열쇠(id → 열쇠)는 이 브라우저에만 둔다. 저장소가 막혀 있으면 이번 방문 동안만 기억.
  const ALERT_KEYS_LS = 'dogaeng.alertKeys';
  const [alertKeys, setAlertKeys] = useState({});
  useEffect(() => {
    try { setAlertKeys(JSON.parse(window.localStorage.getItem(ALERT_KEYS_LS) || '{}') || {}); } catch (e) { /* 저장소 막힘 */ }
  }, []);
  const writeAlertKeys = (next) => {
    setAlertKeys(next);
    try { window.localStorage.setItem(ALERT_KEYS_LS, JSON.stringify(next)); } catch (e) { /* 저장소 막힘 */ }
  };
  const saveAlertKey = (id, key) => writeAlertKeys({ ...alertKeys, [id]: key });
  const dropAlertKey = (id) => { const next = { ...alertKeys }; delete next[id]; writeAlertKeys(next); };

  const loadUserAlerts = () => {
    fetch('/api/user-alerts').then((res) => res.json()).then((json) => setUserAlerts(json?.alerts || [])).catch(() => {});
  };

  useEffect(() => { if (viewMode === 'favorites') loadUserAlerts(); }, [viewMode]);

  const submitAlert = async () => {
    const price = parseFloat(alertTargetPrice);
    if (!price || !selectedApt) return;
    setAlertSaving(true);
    try {
      const res = await fetch('/api/user-alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apt: selectedApt.apt, dong: selectedApt.dong, regionCode: selectedApt.regionCode,
          regionName: labelFor(selectedApt.regionCode), targetPrice: Math.round(price * 10000), direction: alertDirection,
        }),
      });
      // v255: 서버가 거절하면(개수 제한·형식 오류) 이유를 알려준다(예전엔 조용히 창만 닫혔다)
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        window.alert(j.error || '알림을 저장하지 못했어요. 잠시 뒤 다시 시도해주세요.');
        return;
      }
      // v256: 이 브라우저에서 등록한 알림의 지우기 열쇠를 보관(다른 사람은 못 지우게)
      if (j.delKey && j.alert?.id) saveAlertKey(j.alert.id, j.delKey);
      setAlertFormOpen(false);
      setAlertTargetPrice('');
      loadUserAlerts();
    } catch (e) {
      // 조용히 실패 — 다시 시도하면 된다
    } finally {
      setAlertSaving(false);
    }
  };

  const removeUserAlert = async (id) => {
    const key = alertKeys[id];
    const res = await fetch(`/api/user-alerts?id=${encodeURIComponent(id)}`, {
      method: 'DELETE', headers: key ? { 'x-alert-key': key } : {},
    }).catch(() => null);
    if (res && !res.ok) {
      const j = await res.json().catch(() => ({}));
      window.alert(j.error || '알림을 지우지 못했어요.');
    } else if (res) {
      dropAlertKey(id);
    }
    loadUserAlerts();
  };

  const [aptBasicInfo, setAptBasicInfo] = useState(null);
  const [nearbySchools, setNearbySchools] = useState([]);
  const [schoolsLoading, setSchoolsLoading] = useState(false);
  // v229: 분양 정보는 분양정보 탭에서만 받는다(예전엔 지역을 고를 때마다 대시보드용으로 미리 받았다).
  const [subsTabSido, setSubsTabSido] = useState('서울');
  const [subsTabRows, setSubsTabRows] = useState([]);
  const [subsTabLoading, setSubsTabLoading] = useState(false);
  const [subsSubView, setSubsSubView] = useState('list'); // 'list' | 'supply'

  const supplyByMonth = useMemo(() => {
    const byMonth = {};
    subsTabRows.forEach((s) => {
      const ym = (s.moveInMonth || '').trim();
      if (!ym) return;
      const units = parseInt(s.totalUnits, 10);
      if (!Number.isFinite(units)) return;
      byMonth[ym] = (byMonth[ym] || 0) + units;
    });
    return Object.keys(byMonth).sort().map((ym) => ({ ym, 세대수: byMonth[ym] }));
  }, [subsTabRows]);

  const currentSidoShort = useMemo(() => {
    if (selected.length === 0) return null;
    const firstCode = selected[0];
    for (const g of REGION_GROUPS) {
      if (g.items.some((it) => it.code === firstCode) || SIDO_AGGREGATES.some((a) => a.code === firstCode && a.sido === g.sido)) {
        return SIDO_FULL_TO_SHORT[g.sido] || g.sido;
      }
    }
    return null;
  }, [selected]);

  const currentSidoFull = useMemo(() => {
    if (selected.length === 0) return null;
    const firstCode = selected[0];
    for (const g of REGION_GROUPS) {
      if (g.items.some((it) => it.code === firstCode) || SIDO_AGGREGATES.some((a) => a.code === firstCode && a.sido === g.sido)) {
        return g.sido;
      }
    }
    return null;
  }, [selected]);

  const subsCacheRef = useRef({}); // sido -> rows

  useEffect(() => {
    if (viewMode !== 'subscriptions') return undefined;
    const cached = subsCacheRef.current[subsTabSido];
    if (cached) {
      setSubsTabRows(cached);
      return undefined;
    }
    let cancelled = false;
    setSubsTabLoading(true);
    const fromDate = ymShift(ymNow(), -12).replace(/(\d{4})(\d{2})/, '$1-$2-01');
    fetch(`/api/subscriptions?sido=${encodeURIComponent(subsTabSido)}&from=${fromDate}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        const rows = json?.rows || [];
        subsCacheRef.current[subsTabSido] = rows;
        setSubsTabRows(rows);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setSubsTabLoading(false); });
    return () => { cancelled = true; };
  }, [viewMode, subsTabSido]);

  const [populationRows, setPopulationRows] = useState([]);
  const [populationLoading, setPopulationLoading] = useState(false);
  const populationCacheRef = useRef({}); // sido -> rows

  useEffect(() => {
    setPopulationRows([]);
    if (!currentSidoShort) return undefined;
    const cached = populationCacheRef.current[currentSidoShort];
    if (cached) {
      setPopulationRows(cached);
      return undefined;
    }
    let cancelled = false;
    setPopulationLoading(true);
    fetch(`/api/population?sido=${encodeURIComponent(currentSidoShort)}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        const rows = json?.rows || [];
        populationCacheRef.current[currentSidoShort] = rows;
        setPopulationRows(rows);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setPopulationLoading(false); });
    return () => { cancelled = true; };
  }, [currentSidoShort]);

  const [migrationRows, setMigrationRows] = useState([]);
  const [migrationLoading, setMigrationLoading] = useState(false);
  const migrationCacheRef = useRef({}); // sido -> rows

  useEffect(() => {
    setMigrationRows([]);
    if (!currentSidoShort) return undefined;
    const cached = migrationCacheRef.current[currentSidoShort];
    if (cached) {
      setMigrationRows(cached);
      return undefined;
    }
    let cancelled = false;
    setMigrationLoading(true);
    fetch(`/api/migration?sido=${encodeURIComponent(currentSidoShort)}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        const rows = json?.rows || [];
        migrationCacheRef.current[currentSidoShort] = rows;
        setMigrationRows(rows);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setMigrationLoading(false); });
    return () => { cancelled = true; };
  }, [currentSidoShort]);

  const aptListCacheRef = useRef({}); // regionCode -> [{kaptCode, kaptName}]

  useEffect(() => {
    setNearbySchools([]);
    if (!selectedApt?.dong) return undefined;
    let cancelled = false;
    setSchoolsLoading(true);
    fetch(`/api/schools?keyword=${encodeURIComponent(selectedApt.dong)}`)
      .then((res) => res.json())
      .then((json) => { if (!cancelled) setNearbySchools(json?.schools || []); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setSchoolsLoading(false); });
    return () => { cancelled = true; };
  }, [selectedApt]);

  useEffect(() => {
    let cancelled = false;
    setAptBasicInfo(null);
    if (!selectedApt) return undefined;

    async function run() {
      try {
        let list = aptListCacheRef.current[selectedApt.regionCode];
        if (!list) {
          const res = await fetch(`/api/apt-list?codes=${selectedApt.regionCode}`);
          const json = await res.json();
          list = json?.data?.[selectedApt.regionCode] || [];
          aptListCacheRef.current[selectedApt.regionCode] = list;
        }
        if (cancelled) return;
        // v244: "헬리오시티" ↔ "헬리오시티아파트"처럼 꼬리말이 달라도 찾게(lib/complex-match.js)
        const match = findKaptMatch(list, selectedApt.apt, selectedApt.dong);

        if (match) {
          const infoRes = await fetch(`/api/apt-basic?kaptCode=${match.kaptCode}`);
          const infoJson = await infoRes.json();
          if (!cancelled && infoJson?.info) {
            setAptBasicInfo(infoJson.info);
            return;
          }
        }

        // 국토부 기본정보로 못 찾았으면, 한국부동산원 단지 식별정보를 주소로 보조 검색해본다.
        const addrQuery = `${regionLabel(selectedApt.regionCode)} ${selectedApt.dong}`;
        const idRes = await fetch(`/api/apt-identity?q=${encodeURIComponent(addrQuery)}`);
        const idJson = await idRes.json();
        const rows = idJson?.rows || [];
        const idMatch = rows.find((r) => [r.nameKb, r.nameBldg, r.nameRoad].some(
          (n) => n && n.replace(/\s/g, '').includes(selectedApt.apt.replace(/\s/g, '')),
        ));
        if (!cancelled && idMatch) {
          setAptBasicInfo({
            households: idMatch.households,
            dongCount: idMatch.dongCount,
            useDate: idMatch.useDate,
            builder: null,
          });
        }
      } catch (e) {
        // 조용히 실패 — 모달의 나머지 정보는 그대로 보여준다
      }
    }
    run();
    return () => { cancelled = true; };
  }, [selectedApt]);


  useEffect(() => {
    if (viewMode !== 'map' || mapFeatures) return undefined;
    let cancelled = false;
    fetch('https://cdn.jsdelivr.net/gh/southkorea/southkorea-maps@master/kostat/2018/json/skorea-municipalities-2018-topo-simple.json')
      .then((r) => r.json())
      .then((topology) => {
        if (cancelled) return;
        const key = Object.keys(topology.objects)[0];
        const geo = topojson.feature(topology, topology.objects[key]);

        // 이름 -> 코드 조회를 시/도별로 나눠서, 같은 이름의 구(중구/서구/남구 등)가 다른
        // 도시에 있어도 헷갈리지 않게 한다.
        const matched = geo.features.map((f) => {
          const featureName = (f.properties.name || '').trim();
          const kostatCode = f.properties.code || '';
          const rawSidoName = KOSTAT_SIDO_CODE_TO_NAME[kostatCode.slice(0, 2)];
          const sidoName = SIDO_NAME_ALIAS[rawSidoName] || rawSidoName;
          const group = sidoName ? REGION_GROUPS.find((g) => g.sido === sidoName) : null;
          const codes = [];
          if (group) {
            const exact = group.items.find((it) => it.name.trim() === featureName);
            if (exact) {
              codes.push(exact.code);
            } else if (group.items.length === 1) {
              // v232: 지역이 하나뿐인 시·도(세종)는 지도 이름("세종시")이 목록 이름("세종특별자치시")과 달라도 그 지역이다.
              codes.push(group.items[0].code);
            } else {
              // 일부 구 지도 데이터는 상위 시 이름 없이 구 이름만 붙어 있다
              // (예: "성남시 분당구"가 아니라 "분당구"). 그런 경우를 대비한 보조 매칭.
              const suffixMatch = group.items.find((it) => it.name.trim().endsWith(` ${featureName}`));
              if (suffixMatch) codes.push(suffixMatch.code);
            }
            // 이 지도 데이터는 2018년 기준이라, 그 이후 구로 나뉜 도시(예: 화성시 동탄구)는
            // 지도엔 통합된 폴리곤 하나만 있다. 그런 하위 지역 코드도 같이 묶어둔다.
            group.items
              .filter((it) => it.name.trim().startsWith(`${featureName} `))
              .forEach((it) => codes.push(it.code));
          }
          return { feature: f, name: featureName, codes };
        });
        setMapFeatures(matched);
      })
      .catch(() => { if (!cancelled) setMapError('지도 데이터를 불러오지 못했습니다.'); });
    return () => { cancelled = true; };
  }, [viewMode, mapFeatures]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem('apt-dashboard-favorites');
      if (raw) setFavorites(JSON.parse(raw));
    } catch (e) {
      // 저장된 값이 없거나 읽기 실패 시 무시
    }
  }, []);

  // v275: 최근 본 단지(이 브라우저에 최대 10개). 단지 상세를 열 때마다 맨 앞에 넣고, 왼쪽 검색 패널에서 다시 연다.
  const RECENT_VIEW_KEY = 'apt-dashboard-recent-views';
  const [recentViews, setRecentViews] = useState([]);
  useEffect(() => {
    try {
      const raw = JSON.parse(window.localStorage.getItem(RECENT_VIEW_KEY) || '[]');
      if (Array.isArray(raw)) setRecentViews(raw.filter((r) => r && r.apt && r.regionCode).slice(0, 10));
    } catch (e) { /* 없거나 깨졌으면 빈 목록 */ }
  }, []);
  useEffect(() => {
    if (!selectedApt?.apt || !selectedApt?.regionCode) return;
    const item = {
      apt: String(selectedApt.apt), dong: String(selectedApt.dong || ''), regionCode: String(selectedApt.regionCode),
      lat: Number.isFinite(selectedApt.lat) ? selectedApt.lat : null, lng: Number.isFinite(selectedApt.lng) ? selectedApt.lng : null,
    };
    const id = `${item.regionCode}|${item.dong}|${item.apt}`;
    setRecentViews((prev) => {
      const old = prev.find((r) => `${r.regionCode}|${r.dong}|${r.apt}` === id);
      if (item.lat == null && old?.lat != null) { item.lat = old.lat; item.lng = old.lng; } // 좌표 없이 열려도 예전 좌표 유지
      const next = [item, ...prev.filter((r) => `${r.regionCode}|${r.dong}|${r.apt}` !== id)].slice(0, 10);
      try { window.localStorage.setItem(RECENT_VIEW_KEY, JSON.stringify(next)); } catch (e) { /* 저장 실패 무시 */ }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedApt?.apt, selectedApt?.dong, selectedApt?.regionCode]);
  // v348: 내 매물 옮기기 링크(#homes=…)로 열면 비교 → 재개발 vs 아파트로. 내용은 MyHomes가 읽고 지운다.
  useEffect(() => {
    const go = () => { if (window.location.hash.startsWith('#homes=')) { setCompareSection('redev'); setViewMode('compare'); } else if (window.location.hash.startsWith('#sale=')) setViewMode('onbid'); }; // v383: 경·공매 옮기기 링크
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, []);
  // v277: 단지 공유 링크(?c=지역코드&d=동&a=단지명). 처음 열 때 있으면 그 단지 상세를 열고(서버 저장 좌표가 있으면 그 위치로),
  //       단지 상세를 열고 닫을 때마다 주소창 주소를 바꿔 둔다(뒤로 가기 기록은 남기지 않음, 다른 주소 값은 그대로).
  const deepLinkDoneRef = useRef(false);
  useEffect(() => {
    if (deepLinkDoneRef.current) return;
    deepLinkDoneRef.current = true;
    try {
      const q = new URLSearchParams(window.location.search);
      const c = q.get('c'); const a = q.get('a'); const d = q.get('d') || '';
      if (!c || !a || !/^\d{5}$/.test(c)) return;
      setViewMode('map');
      setSelectedApt({ apt: a, dong: d, regionCode: c });
      fetchServerGeocodeCache([`${c}|${d}|${a}`]).then((hits) => {
        const coord = hits?.[`${c}|${d}|${a}`];
        // 첫 화면 이동(기억한 지역)보다 늦게 가도록 조금 기다린다
        if (coord && Number.isFinite(coord.lat)) setTimeout(() => setFocusLatLng({ lat: coord.lat, lng: coord.lng, zoom: 16, instant: true }), 1200);
      }).catch(() => {});
    } catch (e) { /* 주소를 못 읽으면 평소처럼 */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!deepLinkDoneRef.current) return;
    try {
      const url = new URL(window.location.href);
      if (selectedApt?.apt && selectedApt?.regionCode) {
        url.searchParams.set('c', String(selectedApt.regionCode));
        url.searchParams.set('d', String(selectedApt.dong || ''));
        url.searchParams.set('a', String(selectedApt.apt));
      } else {
        ['c', 'd', 'a'].forEach((k) => url.searchParams.delete(k));
      }
      if (url.toString() !== window.location.href) window.history.replaceState(window.history.state, '', url.toString());
    } catch (e) { /* 무시 */ }
  }, [selectedApt?.apt, selectedApt?.dong, selectedApt?.regionCode]);

  const clearRecentViews = () => {
    setRecentViews([]);
    try { window.localStorage.removeItem(RECENT_VIEW_KEY); } catch (e) { /* 무시 */ }
  };

  // v288: 관심 단지 ⭐(이 브라우저에 최대 30개). 단지 상세의 별 버튼으로 넣고 빼며, 지도 왼쪽 패널에서 다시 연다.
  //       비교함(pinnedComplexes, 최대 5개)과 달리 오래 두고 보는 목록이다.
  const STAR_KEY = 'apt-dashboard-starred';
  const [starredApts, setStarredApts] = useState([]);
  useEffect(() => {
    try {
      const raw = JSON.parse(window.localStorage.getItem(STAR_KEY) || '[]');
      if (Array.isArray(raw)) setStarredApts(raw.filter((r) => r && r.apt && r.regionCode).slice(0, 30));
    } catch (e) { /* 없거나 깨졌으면 빈 목록 */ }
  }, []);
  const starIdOf = (a) => `${a?.regionCode}|${a?.dong || ''}|${a?.apt}`;
  const isStarredApt = (a) => !!a?.apt && starredApts.some((r) => starIdOf(r) === starIdOf(a));
  const toggleStarApt = (a) => {
    if (!a?.apt || !a?.regionCode) return;
    const id = starIdOf(a);
    setStarredApts((prev) => {
      let next;
      if (prev.some((r) => starIdOf(r) === id)) next = prev.filter((r) => starIdOf(r) !== id);
      else {
        const seen = recentViews.find((r) => starIdOf(r) === id); // 좌표가 없으면 최근 본 단지의 좌표라도
        const lat = Number.isFinite(a.lat) ? a.lat : (seen?.lat ?? null);
        const lng = Number.isFinite(a.lng) ? a.lng : (seen?.lng ?? null);
        next = [{ apt: String(a.apt), dong: String(a.dong || ''), regionCode: String(a.regionCode), lat, lng }, ...prev].slice(0, 30);
      }
      try { window.localStorage.setItem(STAR_KEY, JSON.stringify(next)); } catch (e) { /* 저장 실패 무시 */ }
      return next;
    });
  };

  const persistFavorites = (next) => {
    setFavorites(next);
    try {
      window.localStorage.setItem('apt-dashboard-favorites', JSON.stringify(next));
    } catch (e) {
      // 저장 실패는 조용히 무시 (예: 저장공간 초과)
    }
  };

  const saveFavorite = () => {
    const name = favName.trim();
    if (!name) return;
    const next = [...favorites.filter((f) => f.name !== name), {
      name, dealType, startYm, endYm, selected: [...selected],
    }];
    persistFavorites(next);
    setFavName('');
  };

  const applyFavorite = (fav) => {
    setDealTypeSafe(fav.dealType);
    if (fav.startYm && fav.endYm) {
      setStartYm(fav.startYm);
      setEndYm(fav.endYm);
    }
    setSelected(fav.selected);
  };

  const removeFavorite = (name) => {
    persistFavorites(favorites.filter((f) => f.name !== name));
  };

  const addRegion = (code) => {
    if (!code) return;
    setSelected((prev) => (prev.includes(code) ? prev : [...prev, code]));
  };
  const removeRegion = (code) => {
    setSelected((prev) => prev.filter((c) => c !== code));
  };
  const [comparePickerValue, setComparePickerValue] = useState('');
  const addRegionAndFetch = (code) => {
    if (!code) return;
    setComparePickerValue('');
    if (codeToLatLng[code]) setFocusLatLng(codeToLatLng[code]);
    if (selected.includes(code)) return;
    const next = [...selected, code];
    setSelected(next);
    handleFetch(next);
  };

  const fetchCacheRef = useRef({});

  const handleFetch = async (codesOverride) => {
    const codesToUse = codesOverride || selected;
    setErrorMsg('');
    if (codesToUse.length === 0) {
      setErrorMsg('지역을 하나 이상 선택해주세요.');
      return;
    }
    if (startYm > endYm) {
      setErrorMsg('시작월이 종료월보다 이후입니다.');
      return;
    }

    const cacheKey = `${dealType}|${propertyType}|${[...codesToUse].sort().join(',')}|${startYm}|${endYm}`;
    const cached = fetchCacheRef.current[cacheKey];
    if (cached) {
      // 같은 조건을 이미 조회한 적 있으면, 네트워크 요청 없이 그 결과를 그대로 다시 쓴다
      // (재조회 버튼을 눌러도 즉시 반응하도록).
      cached.apply();
      setFetchedAt(new Date(cached.fetchedAt));
      setStatus('done');
      return;
    }

    setStatus('loading');
    try {
      if (dealType === 'rone') {
        const res = await fetch(`/api/rone?codes=${codesToUse.join(',')}&start=${startYm}&end=${endYm}`);
        const json = await res.json();
        if (!res.ok) {
          setErrorMsg(json.error || `요청 실패 (HTTP ${res.status})`);
          setStatus('error');
          return;
        }
        setRoneSeries(json.data);
        setRoneMonths(json.months);
        setRoneUnmapped(json.unmapped || []);
        setFetchedAt(new Date(json.fetchedAt));
        if (json.error) setErrorMsg(`일부 항목에서 오류: ${json.error}`);
        setStatus('done');
        fetchCacheRef.current[cacheKey] = {
          fetchedAt: json.fetchedAt,
          apply: () => {
            setRoneSeries(json.data);
            setRoneMonths(json.months);
            setRoneUnmapped(json.unmapped || []);
          },
        };
        return;
      }
      if (dealType === 'ratio') {
        const saleEp = propertyType === 'offi' ? '/api/offi-trades' : '/api/trades';
        const rentEp = propertyType === 'offi' ? '/api/offi-rents' : '/api/rents';
        const [saleRes, rentRes] = await Promise.all([
          fetch(`${saleEp}?codes=${codesToUse.join(',')}&start=${startYm}&end=${endYm}`),
          fetch(`${rentEp}?codes=${codesToUse.join(',')}&start=${startYm}&end=${endYm}`),
        ]);
        const [saleJson, rentJson] = await Promise.all([saleRes.json(), rentRes.json()]);
        if (!saleRes.ok || !rentRes.ok) {
          setErrorMsg(saleJson.error || rentJson.error || '요청 실패');
          setStatus('error');
          return;
        }
        setSaleRaw(saleJson.data);
        setJeonseRaw(rentJson.data);
        setMonths(saleJson.months);
        const now = new Date();
        setFetchedAt(now);
        const combinedError = saleJson.error || rentJson.error;
        if (combinedError) setErrorMsg(`일부 항목에서 오류: ${combinedError}`);
        setStatus('done');
        fetchCacheRef.current[cacheKey] = {
          fetchedAt: now.toISOString(),
          apply: () => {
            setSaleRaw(saleJson.data);
            setJeonseRaw(rentJson.data);
            setMonths(saleJson.months);
          },
        };
        return;
      }
      const endpoint = dealType === 'silv'
        ? '/api/silv-trades'
        : propertyType === 'offi'
          ? (dealType === 'rent' ? '/api/offi-rents' : '/api/offi-trades')
          : (dealType === 'rent' ? '/api/rents' : '/api/trades');
      const res = await fetch(`${endpoint}?codes=${codesToUse.join(',')}&start=${startYm}&end=${endYm}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || `요청 실패 (HTTP ${res.status})`);
        setStatus('error');
        return;
      }
      setRawByRegionMonth(json.data);
      setMonths(json.months);
      setFetchedAt(new Date(json.fetchedAt));
      if (json.error) setErrorMsg(`일부 항목에서 오류: ${json.error}`);
      setStatus('done');
      fetchCacheRef.current[cacheKey] = {
        fetchedAt: json.fetchedAt,
        apply: () => {
          setRawByRegionMonth(json.data);
          setMonths(json.months);
        },
      };
    } catch (e) {
      setErrorMsg('서버 요청 중 오류가 발생했습니다.');
      setStatus('error');
    }
  };

  // 처음 접속 시 지역이 선택돼 있으면 자동 조회 (버튼을 누르지 않아도 바로 데이터가 보이도록)
  useEffect(() => {
    if (selected.length > 0) handleFetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getUnitPrice = (item) => (
    dealType === 'rent' ? (item.isJeonse ? item.depositPerPyeong : null) : item.pricePerPyeong
  );

  const monthlyByRegion = useMemo(() => {
    const out = {};
    selected.forEach((code) => {
      out[code] = months.map((ym) => {
        const rows = rawByRegionMonth[`${code}_${ym}`] || [];
        const valid = rows.map(getUnitPrice).filter((v) => v);
        const avgPyeong = valid.length ? valid.reduce((s, v) => s + v, 0) / valid.length : null;
        return { ym, count: rows.length, avgPyeong };
      });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, months, rawByRegionMonth, dealType]);

  const chartData = useMemo(() => {
    return months.map((ym) => {
      const row = { ym: monthLabel(ym) };
      selected.forEach((code) => {
        const m = monthlyByRegion[code]?.find((x) => x.ym === ym);
        row[labelFor(code)] = m?.avgPyeong ? Math.round(m.avgPyeong) : null; // v252: 제목대로 만원 단위(예전엔 천만 단위라 축이 0~8로 보였다)
      });
      return row;
    });
  }, [months, selected, monthlyByRegion]);

  const ranking = useMemo(() => {
    return selected.map((code) => {
      const series = monthlyByRegion[code] || [];
      const withData = series.filter((m) => m.avgPyeong);
      const first = withData[0];
      const last = withData[withData.length - 1];
      const change = first && last && first.avgPyeong
        ? ((last.avgPyeong - first.avgPyeong) / first.avgPyeong) * 100
        : null;
      const totalCount = series.reduce((s, m) => s + m.count, 0);
      return {
        code, name: labelFor(code), latestAvgPyeong: last?.avgPyeong ?? null, change, totalCount,
      };
    }).sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  }, [selected, monthlyByRegion]);

  const kpis = useMemo(() => {
    const totalCount = ranking.reduce((s, r) => s + r.totalCount, 0);
    const withPyeong = ranking.filter((r) => r.latestAvgPyeong);
    const avgPyeongAll = withPyeong.length
      ? withPyeong.reduce((s, r) => s + r.latestAvgPyeong, 0) / withPyeong.length
      : null;
    // v252: 오른 곳만 "최고 상승", 내린 곳만 "최고 하락"(지역이 하나면 같은 지역이 양쪽에 나오던 것)
    const rising = ranking.filter((r) => r.change != null && r.change > 0).sort((a, b) => b.change - a.change)[0];
    const falling = ranking.filter((r) => r.change != null && r.change < 0).sort((a, b) => a.change - b.change)[0];

    let avgMonthlyRent = null;
    if (dealType === 'rent') {
      const wolse = [];
      selected.forEach((code) => months.forEach((ym) => {
        (rawByRegionMonth[`${code}_${ym}`] || []).forEach((r) => {
          if (!r.isJeonse && r.monthlyRent > 0) wolse.push(r.monthlyRent);
        });
      }));
      avgMonthlyRent = wolse.length ? wolse.reduce((s, v) => s + v, 0) / wolse.length : null;
    }
    return { totalCount, avgPyeongAll, rising, falling, avgMonthlyRent };
  }, [ranking, dealType, selected, months, rawByRegionMonth]);

  const allTx = useMemo(() => {
    const all = [];
    selected.forEach((code) => {
      const memberCodes = expandRegionCode(code);
      memberCodes.forEach((mc) => {
        months.forEach((ym) => {
          const rows = rawByRegionMonth[`${mc}_${ym}`] || [];
          rows.forEach((r) => all.push({ ...r, regionCode: mc }));
        });
      });
    });
    all.sort((a, b) => {
      const da = `${a.year}${String(a.month).padStart(2, '0')}${String(a.day).padStart(2, '0')}`;
      const db = `${b.year}${String(b.month).padStart(2, '0')}${String(b.day).padStart(2, '0')}`;
      return db.localeCompare(da);
    });
    const thisYear = new Date().getFullYear();
    return all.filter((t) => passesSizeAge(t, unitSizeFilter, buildYearFilter, thisYear));
  }, [selected, months, rawByRegionMonth, unitSizeFilter, buildYearFilter]);

  // 아실/호갱노노처럼 가격대(매매금액·보증금, 억 단위)로 거래 내역을 좁혀볼 수 있는 필터.
  const [priceRange, setPriceRange] = useState({ min: '', max: '' });

  const [dongFilter, setDongFilter] = useState('all');
  const dongFilterOptions = useMemo(() => {
    const set = new Set();
    allTx.forEach((t) => { if (t.dong) set.add(t.dong); });
    return [...set].sort();
  }, [allTx]);

  const allTxFiltered = useMemo(() => {
    const min = priceRange.min === '' ? null : parseFloat(priceRange.min);
    const max = priceRange.max === '' ? null : parseFloat(priceRange.max);
    const hasPriceFilter = priceRange.min !== '' || priceRange.max !== '';
    if (!hasPriceFilter && dongFilter === 'all') return allTx;
    return allTx.filter((t) => {
      if (dongFilter !== 'all' && t.dong !== dongFilter) return false;
      if (!hasPriceFilter) return true;
      const v = isRent ? t.deposit : t.amount;
      if (v == null) return false;
      const eok = v / 10000;
      if (min != null && Number.isFinite(min) && eok < min) return false;
      if (max != null && Number.isFinite(max) && eok > max) return false;
      return true;
    });
  }, [allTx, priceRange, isRent, dongFilter]);

  const recentTx = useMemo(() => allTxFiltered.slice(0, 30), [allTxFiltered]);

  const [aptHistory, setAptHistory] = useState([]);
  const [aptHistoryLoading, setAptHistoryLoading] = useState(false);
  const [historyAreaFilter, setHistoryAreaFilter] = useState('all');
  const [historyListLimit, setHistoryListLimit] = useState(30);
  const [trendViewMode, setTrendViewMode] = useState('single'); // 'single' | 'compare'
  const [aptHistoryFullRange, setAptHistoryFullRange] = useState(false);

  useEffect(() => {
    setAptHistory([]);
    setCalcPriceInput('');
    setTradeUpCurrentPrice('');
    setTradeUpLoanBalance('');
    setTradeUpTargetPrice('');
    setAptHistoryFullRange(false);
    if (!selectedApt) return undefined;
    let cancelled = false;
    setAptHistoryLoading(true);
    const endYmH = ymNow();
    // 처음엔 최근 3년치만 가볍게 불러온다 — 20년 전체를 한 번에 부르면 이 구 전체 거래를
    // 20년치 다 받아온 다음 이 단지만 걸러내는 구조라 느려진다. 더 오래된 기록은
    // "더 오래된 기록 불러오기" 버튼을 눌렀을 때만 추가로 받아온다.
    const startYmH = ymShift(endYmH, -35);
    const endpointH = isSilv
      ? '/api/silv-trades'
      : propertyType === 'offi'
        ? (isRent ? '/api/offi-rents' : '/api/offi-trades')
        : (isRent ? '/api/rents' : '/api/trades');
    fetch(`${endpointH}?codes=${selectedApt.regionCode}&start=${startYmH}&end=${endYmH}&apt=${encodeURIComponent(selectedApt.apt)}&dong=${encodeURIComponent(selectedApt.dong)}`) // v245: 이 단지 거래만
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        const months2 = json?.months || [];
        const rows = [];
        months2.forEach((ym) => {
          (json?.data?.[`${selectedApt.regionCode}_${ym}`] || []).forEach((r) => {
            rows.push({ ...r, regionCode: selectedApt.regionCode });
          });
        });
        const filtered = rows.filter((t) => t.apt === selectedApt.apt && t.dong === selectedApt.dong);
        filtered.sort((a, b) => {
          const da = `${a.year}${String(a.month).padStart(2, '0')}${String(a.day).padStart(2, '0')}`;
          const db = `${b.year}${String(b.month).padStart(2, '0')}${String(b.day).padStart(2, '0')}`;
          return db.localeCompare(da);
        });
        setAptHistory(filtered);
        setHistoryAreaFilter('all');
        setHistoryListLimit(30);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setAptHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [selectedApt, isSilv, propertyType, isRent]);

  // "더 오래된 기록 불러오기"를 눌렀을 때만 20년 전체를 추가로 받아온다.
  const loadFullAptHistory = () => {
    if (!selectedApt || aptHistoryLoading) return;
    setAptHistoryLoading(true);
    const endYmH = ymNow();
    const startYmH = ymShift(endYmH, -239); // 국토부 실거래가 공개 시작(2006년) 즈음까지
    const endpointH = isSilv
      ? '/api/silv-trades'
      : propertyType === 'offi'
        ? (isRent ? '/api/offi-rents' : '/api/offi-trades')
        : (isRent ? '/api/rents' : '/api/trades');
    fetch(`${endpointH}?codes=${selectedApt.regionCode}&start=${startYmH}&end=${endYmH}&apt=${encodeURIComponent(selectedApt.apt)}&dong=${encodeURIComponent(selectedApt.dong)}`) // v245: 이 단지 거래만
      .then((res) => res.json())
      .then((json) => {
        const months2 = json?.months || [];
        const rows = [];
        months2.forEach((ym) => {
          (json?.data?.[`${selectedApt.regionCode}_${ym}`] || []).forEach((r) => {
            rows.push({ ...r, regionCode: selectedApt.regionCode });
          });
        });
        const filtered = rows.filter((t) => t.apt === selectedApt.apt && t.dong === selectedApt.dong);
        filtered.sort((a, b) => {
          const da = `${a.year}${String(a.month).padStart(2, '0')}${String(a.day).padStart(2, '0')}`;
          const db = `${b.year}${String(b.month).padStart(2, '0')}${String(b.day).padStart(2, '0')}`;
          return db.localeCompare(da);
        });
        setAptHistory(filtered);
        setAptHistoryFullRange(true);
      })
      .catch(() => {})
      .finally(() => setAptHistoryLoading(false));
  };

  // 매매를 보고 있어도 이 단지의 전세가율을 같이 보여주기 위해, 최근 12개월 전세 실거래를
  // 가볍게 따로 받아온다 (isRent가 이미 전세면 따로 받을 필요 없다).
  // v191: 같은 12개월 매매도 받아 월별 전세가율(평당 기준) 추이 series를 같이 만든다.
  const [aptJeonseInfo, setAptJeonseInfo] = useState(null); // {avgDeposit, count, series} | null
  useEffect(() => {
    setAptJeonseInfo(null);
    if (!selectedApt || isRent || isSilv || propertyType === 'offi') return undefined;
    let cancelled = false;
    const endYmJ = ymNow();
    const startYmJ = ymShift(endYmJ, -11);
    const code = selectedApt.regionCode;
    const rowsOf = (json) => (json?.months || []).flatMap((ym) => json?.data?.[`${code}_${ym}`] || []);
    const same = (t) => t.apt === selectedApt.apt && t.dong === selectedApt.dong;
    Promise.all([
      fetch(`/api/rents?codes=${code}&start=${startYmJ}&end=${endYmJ}`).then((res) => res.json()),
      fetch(`/api/trades?codes=${code}&start=${startYmJ}&end=${endYmJ}`).then((res) => res.json()).catch(() => null),
    ])
      .then(([json, tradeJson]) => {
        if (cancelled) return;
        const months2 = json?.months || [];
        const rentRows = rowsOf(json).filter(same);
        const matched = rentRows.filter((t) => t.isJeonse && t.deposit != null);
        if (matched.length === 0) return;
        const avgDeposit = matched.reduce((s, t) => s + t.deposit, 0) / matched.length;
        const saleRows = tradeJson ? rowsOf(tradeJson).filter(same) : [];
        const series = tradeJson ? jeonseRatioSeries(saleRows, rentRows, months2) : [];
        const gaps = gapByArea(saleRows, rentRows); // v192: 평형별 갭
        const gapTrend = tradeJson ? gapSeries(saleRows, rentRows, months2) : []; // v202: 34평 갭 추이(3개월 이동 구간)
        setAptJeonseInfo({ avgDeposit, count: matched.length, series, gaps, gapTrend });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [selectedApt, isRent, isSilv, propertyType]);

  const [gongsiInfo, setGongsiInfo] = useState(null);
  const [gongsiLoading, setGongsiLoading] = useState(false);
  const [gongsiError, setGongsiError] = useState('');

  // 지형(경사도)·동지 일조 — 단지 좌표만 있으면 외부 키 없이 계산할 수 있다.
  // 경사도는 Open-Meteo 고도 API(무료, 키 불필요)로 중심점과 동·서·남·북 약 170m 지점의 고도를 읽어 추정한다.
  const [terrainInfo, setTerrainInfo] = useState(null);
  const [poiInfo, setPoiInfo] = useState(null);
  const [poiLoading, setPoiLoading] = useState(false);
  useEffect(() => {
    setPoiInfo(null);
    if (!selectedApt) return undefined;
    const centroid = findDongCentroid(selectedApt.regionCode, selectedApt.dong);
    const lat = selectedApt.lat ?? centroid?.lat;
    const lng = selectedApt.lng ?? centroid?.lng;
    if (lat == null || lng == null) return undefined;
    let cancelled = false;
    setPoiLoading(true);
    fetch(`/api/poi?lat=${lat}&lng=${lng}&radius=500`)
      .then((res) => res.json())
      .then((json) => { if (!cancelled && !json.error) setPoiInfo(json); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setPoiLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedApt]);
  const [terrainLoading, setTerrainLoading] = useState(false);
  useEffect(() => {
    setTerrainInfo(null);
    if (!selectedApt) return undefined;
    const centroid = findDongCentroid(selectedApt.regionCode, selectedApt.dong);
    const lat = selectedApt.lat ?? centroid?.lat;
    const lng = selectedApt.lng ?? centroid?.lng;
    if (lat == null || lng == null) return undefined;
    let cancelled = false;
    setTerrainLoading(true);
    (async () => {
      try {
        const dLat = 0.0015; // 약 166m
        const dLng = dLat / Math.max(0.2, Math.cos(lat * Math.PI / 180));
        const pts = [[lat, lng], [lat + dLat, lng], [lat - dLat, lng], [lat, lng + dLng], [lat, lng - dLng]];
        const qs = `latitude=${pts.map((p) => p[0].toFixed(5)).join(',')}&longitude=${pts.map((p) => p[1].toFixed(5)).join(',')}`;
        const res = await fetch(`https://api.open-meteo.com/v1/elevation?${qs}`);
        const json = await res.json();
        const el = Array.isArray(json?.elevation) ? json.elevation : null;
        if (cancelled || !el || el.length !== 5) return;
        const pairNs = Math.abs(el[1] - el[2]); // 남-북 두 지점(약 333m) 고도차
        const pairEw = Math.abs(el[3] - el[4]); // 동-서 두 지점 고도차
        const slope = Math.atan(Math.max(pairNs, pairEw) / 333) * 180 / Math.PI;
        setTerrainInfo({ lat, lng, center: el[0], el, slope });
      } catch (e) {
        // 고도 조회 실패 시에도 일조 계산은 좌표만으로 가능하게 한다.
        setTerrainInfo({ lat, lng, center: null, el: null, slope: null });
      } finally {
        if (!cancelled) setTerrainLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedApt]);

  const winterSun = useMemo(() => {
    if (!terrainInfo) return null;
    return computeWinterSun(terrainInfo.lat, terrainInfo.lng);
  }, [terrainInfo]);

  useEffect(() => {
    setGongsiInfo(null);
    setGongsiError('');
    if (!selectedApt || aptHistory.length === 0) return undefined;
    const withJibun = aptHistory.find((t) => t.jibun);
    if (!withJibun) return undefined;
    let cancelled = false;
    setGongsiLoading(true);
    const params = new URLSearchParams({
      regionCode: selectedApt.regionCode, dong: selectedApt.dong, jibun: withJibun.jibun,
    });
    if (withJibun.aptDong) params.set('aptDong', withJibun.aptDong);
    fetch(`/api/gongsi?${params.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (json?.error) setGongsiError(json.error);
        else setGongsiInfo(json);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setGongsiLoading(false); });
    return () => { cancelled = true; };
  }, [selectedApt, aptHistory]);

  const nearestStationInfo = useMemo(() => {
    if (!selectedApt?.lat || !selectedApt?.lng) return null;
    return nearestStation(selectedApt.lat, selectedApt.lng);
  }, [selectedApt]);

  // 아실처럼 단지 상세 모달 상단에 핵심 요약(최근 3개월 평균가, 1년 전 대비, 3년 최고가)을 보여준다.
  const aptSummary = useMemo(() => {
    if (aptHistory.length === 0) return null;
    const priceOf = (t) => (isRent ? (t.isJeonse ? t.deposit : null) : t.amount);
    const ymOf = (t) => `${t.year}${String(t.month).padStart(2, '0')}`;
    const ym3 = ymShift(ymNow(), -2); // 이번 달 포함 최근 3개월
    const recent = aptHistory.filter((t) => ymOf(t) >= ym3);
    const recentPrices = recent.map(priceOf).filter((v) => v != null);
    const ym3PrevStart = ymShift(ymNow(), -5);
    const ym3PrevEnd = ymShift(ymNow(), -3);
    const prev3mo = aptHistory.filter((t) => ymOf(t) >= ym3PrevStart && ymOf(t) <= ym3PrevEnd);
    const volumeChangePct = prev3mo.length ? ((recent.length - prev3mo.length) / prev3mo.length) * 100 : null;
    const ymAgo = ymShift(ymNow(), -12);
    const yearAgo = aptHistory.filter((t) => ymOf(t) >= ymAgo && ymOf(t) <= ymShift(ymNow(), -10));
    const yearAgoPrices = yearAgo.map(priceOf).filter((v) => v != null);
    const recentAvg = recentPrices.length ? recentPrices.reduce((s, v) => s + v, 0) / recentPrices.length : null;
    const yearAgoAvg = yearAgoPrices.length ? yearAgoPrices.reduce((s, v) => s + v, 0) / yearAgoPrices.length : null;
    const yoyChange = recentAvg != null && yearAgoAvg ? ((recentAvg - yearAgoAvg) / yearAgoAvg) * 100 : null;
    // 비교 표본이 너무 적으면(어느 한쪽이 2건 이하) 등락률이 우연한 한두 건 차이일 수 있으므로
    // 화면에서 확정적인 변동률 대신 "표본 부족"이라고 알려주는 게 더 정직하다.
    const yoyLowSample = recentPrices.length < 3 || yearAgoPrices.length < 3;
    const sorted = [...aptHistory].sort((a, b) => (priceOf(b) ?? 0) - (priceOf(a) ?? 0));
    const maxTx = sorted[0];
    const ym12 = ymShift(ymNow(), -11);
    const last12moCount = aptHistory.filter((t) => ymOf(t) >= ym12).length;
    const households = aptBasicInfo?.households ? parseInt(String(aptBasicInfo.households).replace(/[^0-9]/g, ''), 10) : null;
    const turnoverRate = households ? (last12moCount / households) * 100 : null;
    // v285: 최근 3개월 거래가 없으면 요약줄이 "-"였다(거래 뜸한 단지·국토부 장애 때) → 가장 최근 거래를 대신 보여 준다.
    const dayKey = (t) => Number(t.year) * 10000 + Number(t.month) * 100 + Number(t.day || 0);
    const latestTx = aptHistory.filter((t) => priceOf(t) != null).reduce((best, t) => (!best || dayKey(t) > dayKey(best) ? t : best), null);
    return {
      latest: latestTx ? {
        price: priceOf(latestTx), area: latestTx.area,
        date: `${String(latestTx.year).slice(2)}.${String(latestTx.month).padStart(2, '0')}${latestTx.day ? `.${String(latestTx.day).padStart(2, '0')}` : ''}`,
      } : null,
      recentAvg,
      recentCount: recent.length,
      yearAgoAvg,
      yoyChange,
      yoyLowSample,
      recentSampleN: recentPrices.length,
      yearAgoSampleN: yearAgoPrices.length,
      maxPrice: maxTx ? priceOf(maxTx) : null,
      maxLabel: maxTx ? `${fmtArea(maxTx.area)} · ${maxTx.year}.${String(maxTx.month).padStart(2, '0')}` : '-',
      turnoverRate,
      last12moCount,
      prev3moCount: prev3mo.length,
      volumeChangePct,
    };
  }, [aptHistory, isRent, aptBasicInfo]);

  // 같은 단지라도 전용면적(평형)마다 가격이 다르므로, 아실처럼 면적대별로 나눠서 볼 수 있게 한다.
  // v193: 10평 단위가 아니라 공급 평형(추정) 하나하나로 나눈다 — 전용 59㎡ = 25평, 84㎡ = 34평처럼 평형 타입 하나가 한 칸.
  const aptHistoryAreaOptions = useMemo(() => {
    const groups = {};
    aptHistory.forEach((t) => {
      const p = supplyPyeong(t.area);
      if (p == null) return;
      const g = (groups[p] ||= { count: 0, sqm: {} });
      g.count += 1;
      const sqm = Math.round(t.area);
      g.sqm[sqm] = (g.sqm[sqm] || 0) + 1;
    });
    return Object.keys(groups)
      .map(Number)
      .sort((a, b) => a - b)
      .map((p) => {
        const sqm = Object.entries(groups[p].sqm).sort((a, b) => b[1] - a[1])[0][0];
        return { value: String(p), label: `${p}평(${sqm}㎡)`, count: groups[p].count };
      });
  }, [aptHistory]);

  // 다른 단지로 바꿨는데 고른 평형이 그 단지에 없으면 "전체"로 되돌린다.
  useEffect(() => {
    if (historyAreaFilter !== 'all' && !aptHistoryAreaOptions.some((o) => o.value === historyAreaFilter)) setHistoryAreaFilter('all');
  }, [aptHistoryAreaOptions, historyAreaFilter]);

  const aptHistoryFiltered = useMemo(() => {
    if (historyAreaFilter === 'all') return aptHistory;
    const p = parseInt(historyAreaFilter, 10);
    return aptHistory.filter((t) => supplyPyeong(t.area) === p);
  }, [aptHistory, historyAreaFilter]);

  // 이 단지의 역대 최고가·최저가, 고점 대비 하락폭, 최근 거래 간격을 계산한다.
  const aptDetailStats = useMemo(() => {
    const priceOf = (t) => (isRent ? (t.isJeonse ? t.deposit : null) : t.amount);
    const rows = aptHistoryFiltered.map((t) => ({ ...t, _price: priceOf(t) })).filter((t) => t._price != null);
    if (!rows.length) return null;
    const sorted = [...rows].sort((a, b) => {
      const da = `${a.year}${String(a.month).padStart(2, '0')}${String(a.day).padStart(2, '0')}`;
      const db = `${b.year}${String(b.month).padStart(2, '0')}${String(b.day).padStart(2, '0')}`;
      return db.localeCompare(da);
    });
    const latest = sorted[0];
    const high = Math.max(...rows.map((r) => r._price));
    const latestUnit = latest.pricePerPyeong ?? (latest.isJeonse ? latest.depositPerPyeong : null);
    const highUnit = Math.max(...rows.map((r) => (r.pricePerPyeong ?? (r.isJeonse ? r.depositPerPyeong : null))).filter((v) => v != null));
    const low = Math.min(...rows.map((r) => r._price));
    const drawdown = high ? ((latest._price - high) / high) * 100 : null;
    const recent5 = sorted.slice(0, 5).map((r) => r._price);
    const recentAvg = recent5.length ? recent5.reduce((a, b) => a + b, 0) / recent5.length : null;
    const dates = sorted.slice(0, 6).map((r) => new Date(Number(r.year), Number(r.month) - 1, Number(r.day || 1))).filter((d) => !Number.isNaN(d.getTime()));
    const gaps = [];
    for (let i = 1; i < dates.length; i += 1) gaps.push(Math.round((dates[i - 1] - dates[i]) / 86400000));
    const avgGap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null;
    return { latest, high, low, latestUnit, highUnit, drawdown, recentAvg, avgGap, count: rows.length };
  }, [aptHistoryFiltered, isRent]);

  const aptTrendData = useMemo(() => {
    const byMonth = {};
    aptHistoryFiltered.forEach((t) => {
      const ym = `${t.year}${String(t.month).padStart(2, '0')}`;
      const price = isRent ? (t.isJeonse ? t.deposit : null) : t.amount;
      if (price == null) return;
      if (!byMonth[ym]) byMonth[ym] = [];
      byMonth[ym].push(price);
    });
    return Object.keys(byMonth).sort().map((ym) => ({
      ym: monthLabel(ym),
      가격: Math.round(byMonth[ym].reduce((s, v) => s + v, 0) / byMonth[ym].length),
    }));
  }, [aptHistoryFiltered, isRent]);

  const aptVolumeData = useMemo(() => {
    const byMonth = {};
    aptHistoryFiltered.forEach((t) => {
      const ym = `${t.year}${String(t.month).padStart(2, '0')}`;
      byMonth[ym] = (byMonth[ym] || 0) + 1;
    });
    return Object.keys(byMonth).sort().map((ym) => ({ ym: monthLabel(ym), 건수: byMonth[ym] }));
  }, [aptHistoryFiltered]);

  // 평형별로 겹쳐 볼 수 있는 다중 라인 데이터 — 한 그래프 안에서 25평/34평 등을 동시에 비교한다(v193: 공급 평형 추정 기준).
  const aptTrendByArea = useMemo(() => {
    if (aptHistoryAreaOptions.length < 2) return { data: [], seriesKeys: [] };
    const labelOf = Object.fromEntries(aptHistoryAreaOptions.map((o) => [o.value, o.label]));
    const byMonth = {};
    aptHistory.forEach((t) => {
      const seriesKey = labelOf[String(supplyPyeong(t.area))];
      if (!seriesKey) return;
      const price = isRent ? (t.isJeonse ? t.deposit : null) : t.amount;
      if (price == null) return;
      const ym = `${t.year}${String(t.month).padStart(2, '0')}`;
      ((byMonth[ym] ||= {})[seriesKey] ||= []).push(price);
    });
    const seriesKeys = aptHistoryAreaOptions.map((o) => o.label);
    const data = Object.keys(byMonth).sort().map((ym) => {
      const row = { ym: monthLabel(ym) };
      seriesKeys.forEach((k) => {
        const vals = byMonth[ym][k];
        row[k] = vals ? Math.round(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
      });
      return row;
    });
    return { data, seriesKeys };
  }, [aptHistory, aptHistoryAreaOptions, isRent]);

  // 단지별로 묶어서, 가장 최근 거래 기준으로 여러 단지를 한눈에 비교할 수 있는 목록.
  // 평당가(또는 전세는 보증금 평당가) 기준으로 정렬해서, 값이 비슷한 단지끼리 자연스럽게 이웃하게 둔다.
  const [complexSort, setComplexSort] = useState('price'); // 'price' | 'change' | 'recent'

  const complexCompare = useMemo(
    () => sortComplexRows(groupComplexRows(allTxFiltered, isRent), complexSort),
    [allTxFiltered, isRent, complexSort],
  );

  // z-score 기반 저평가/고평가 참고 점수 — 같은 시/도 + 비슷한 평형(10평 단위)끼리 묶어서
  // 그 안에서 이 단지 평당가가 평균보다 얼마나 낮은지/높은지를 계산한다. 공식 시세 평가가
  // 아니라 "현재 조회된 데이터 안에서의 상대적 위치"를 보여주는 참고용 점수다.
  const complexValuation = useMemo(() => {
    const keyOf = (c) => `${c.regionCode}|${c.dong}|${c.apt}`;
    const groups = {};
    complexCompare.forEach((c) => {
      if (c.unitPrice == null || !c.pyeong) return;
      const gk = `${c.regionCode.slice(0, 2)}|${Math.round(c.pyeong / 10) * 10}`;
      (groups[gk] ||= []).push(c.unitPrice);
    });
    const stats = {};
    Object.entries(groups).forEach(([gk, vals]) => {
      const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
      const variance = vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length;
      stats[gk] = { mean, std: Math.sqrt(variance), n: vals.length };
    });
    const out = {};
    complexCompare.forEach((c) => {
      if (c.unitPrice == null || !c.pyeong) { out[keyOf(c)] = null; return; }
      const gk = `${c.regionCode.slice(0, 2)}|${Math.round(c.pyeong / 10) * 10}`;
      const s = stats[gk];
      out[keyOf(c)] = (!s || s.n < 3 || s.std === 0) ? null : (c.unitPrice - s.mean) / s.std;
    });
    return out;
  }, [complexCompare]);

  // 단지별 12개월 평당가 스파크라인 — 현재 조회 중인(선택 지역) 데이터 범위 안에서만 계산한다.
  const complexSparklines = useMemo(() => {
    const keyOf = (t) => `${t.regionCode}|${t.dong}|${t.apt}`;
    const groups = {};
    allTxFiltered.forEach((t) => {
      const v = isRent ? (t.isJeonse ? t.depositPerPyeong : null) : t.pricePerPyeong;
      if (v == null) return;
      const ym = `${t.year}${String(t.month).padStart(2, '0')}`;
      const k = keyOf(t);
      ((groups[k] ||= {})[ym] ||= []).push(v);
    });
    const out = {};
    Object.entries(groups).forEach(([k, byMonth]) => {
      const series = Object.keys(byMonth).sort().map((ym) => {
        const vals = byMonth[ym];
        return vals.reduce((s, v) => s + v, 0) / vals.length;
      });
      out[k] = series;
    });
    return out;
  }, [allTxFiltered, isRent]);

  const undervaluedPicks = useMemo(() => {
    return complexCompare
      .map((c) => ({ ...c, z: complexValuation[`${c.regionCode}|${c.dong}|${c.apt}`] }))
      .filter((c) => c.z != null && c.z <= -1)
      .sort((a, b) => a.z - b.z)
      .slice(0, 8);
  }, [complexCompare, complexValuation]);

  // 매매 ↔ 전세 비교: 현재 선택된 지역들의 최근월 매매 평당가와 전세 평당가를 나란히 본다.
  const crossDealStats = useMemo(() => {
    const out = [];
    selected.forEach((code) => {
      const saleSeries = monthlyByRegion[code] || [];
      const jeonseTx = [];
      expandRegionCode(code).forEach((mc) => {
        months.forEach((ym) => {
          (jeonseRaw?.[`${mc}_${ym}`] || []).forEach((r) => { if (r.isJeonse) jeonseTx.push(r); });
        });
      });
      const saleLatest = [...saleSeries].reverse().find((m) => m.avgPyeong != null);
      if (!saleLatest || jeonseTx.length === 0) return;
      const jeonseAvgPyeong = jeonseTx.reduce((s, r) => s + (r.depositPerPyeong || 0), 0) / jeonseTx.length;
      if (!jeonseAvgPyeong) return;
      out.push({
        code, name: labelFor(code), salePyeong: saleLatest.avgPyeong, jeonsePyeong: jeonseAvgPyeong,
        ratio: (jeonseAvgPyeong / saleLatest.avgPyeong) * 100,
      });
    });
    return out;
  }, [selected, monthlyByRegion, jeonseRaw, months]);

  const [analyticsMetric, setAnalyticsMetric] = useState('change');
  const [analyticsScope, setAnalyticsScope] = useState('region');
  const [analyticsView, setAnalyticsView] = useState('overview'); // overview|compare|momentum|volume|highs
  const [compareSection, setCompareSection] = useState('basket'); // v307: 비교분석 탭 안의 보기 — basket(비교함·장기 추이) | complexes | regions
  const [compareSeed, setCompareSeed] = useState(0); // v293: 지도 관심 단지 "📊 비교하기"를 누를 때마다 +1 → 단지 비교가 관심 단지를 담는다

  // v359: 분석기간 — null이면 조회 기간을 따른다. 조회해 둔 기간 안이면 그 자료를 쓰고, 벗어나면 없는 달만 따로 받는다
  // (예전에는 12개월을 눌러도 조회해 둔 6개월 안에서만 걸러졌다). 지도·대시보드의 조회 기간은 그대로 둔다.
  const [anaRange, setAnaRange] = useState(null);
  const anaStart = anaRange ? anaRange.start : (startYm <= endYm ? startYm : endYm);
  const anaEnd = anaRange ? anaRange.end : (startYm <= endYm ? endYm : startYm);
  const anaMembers = useMemo(() => [...new Set(selected.flatMap((c) => expandRegionCode(c)))], [selected]);
  const anaEndpoint = dealType === 'silv' ? '/api/silv-trades'
    : dealType === 'trade' ? (propertyType === 'offi' ? '/api/offi-trades' : '/api/trades')
      : dealType === 'rent' ? (propertyType === 'offi' ? '/api/offi-rents' : '/api/rents') : null;
  const anaCovered = !anaEndpoint || (months.length > 0 && months[0] <= anaStart && months[months.length - 1] >= anaEnd);
  const anaScreen = viewMode === 'market' || viewMode === 'report' || viewMode === 'analytics' || (viewMode === 'compare' && (compareSection === 'complexes' || compareSection === 'regions'));
  const anaData = usePeriodData({ active: anaScreen && !anaCovered && status !== 'loading', endpoint: anaEndpoint || '', codes: anaMembers, start: anaStart, end: anaEnd });
  const anaRaw = anaCovered ? rawByRegionMonth : anaData.raw;
  const anaMonths = anaData.months;
  const anaTx = useMemo(() => {
    const thisYear = new Date().getFullYear();
    return collectTx(anaRaw, anaMembers, anaMonths, (t) => passesSizeAge(t, unitSizeFilter, buildYearFilter, thisYear));
  }, [anaRaw, anaMembers, anaMonths, unitSizeFilter, buildYearFilter]);
  const periodInfo = {
    ...anaData, prog: anaCovered ? null : anaData.prog, tooBig: !anaCovered && anaData.tooBig, missing: anaCovered ? 0 : anaData.missing,
    start: anaStart, end: anaEnd, now: ymNow(), fixed: !anaEndpoint, isRent,
  };

  // 시장분석센터: 같은 데이터에서 가격 모멘텀·거래강도·신고가·고점대비 하락폭을 함께 계산한다.
  const advancedAnalytics = useMemo(() => {
    const tx = anaTx;
    const priceOf = (t) => (isRent ? (t.isJeonse ? t.deposit : null) : t.amount);
    const keyOf = (t) => `${t.regionCode}|${t.dong}|${t.apt}`;
    const groups = {};
    tx.forEach((t) => { const k = keyOf(t); (groups[k] ||= []).push(t); });
    const rows = Object.entries(groups).map(([key, rows0]) => {
      const rowsSorted = [...rows0].filter((r) => priceOf(r) != null).sort((a, b) => `${a.year}${String(a.month).padStart(2, '0')}${String(a.day).padStart(2, '0')}`.localeCompare(`${b.year}${String(b.month).padStart(2, '0')}${String(b.day).padStart(2, '0')}`));
      if (!rowsSorted.length) return null;
      const latest = rowsSorted[rowsSorted.length - 1];
      // v252: 변동·모멘텀·고점은 마지막 거래와 같은 면적(±2㎡) 거래끼리만 비교한다.
      // 예전엔 평형을 섞어 리센츠 -63%(84㎡ 고점 vs 27㎡ 최근)처럼 엉뚱한 값이 나왔다.
      const same = rowsSorted.filter((r) => Math.abs((r.area || 0) - (latest.area || 0)) <= 2);
      const prev = same.length > 1 ? same[same.length - 2] : null;
      const prices = same.map(priceOf).filter((v) => v != null);
      const high = Math.max(...prices);
      const current = priceOf(latest);
      const first = priceOf(same[0]);
      const change = same.length > 1 && first ? ((current - first) / first) * 100 : null;
      const mom = prev && priceOf(prev) ? ((current - priceOf(prev)) / priceOf(prev)) * 100 : null;
      const newHigh = current >= high && same.length >= 2;
      return {
        key, apt: latest.apt, dong: latest.dong, regionCode: latest.regionCode, latest: current, area: latest.area,
        unitPrice: latest.pricePerPyeong, volume: rowsSorted.length, sameN: same.length, change, mom, high,
        drawdown: same.length > 1 && high ? ((current - high) / high) * 100 : null, newHigh,
      };
    }).filter(Boolean);
    const monthly = {};
    tx.forEach((t) => { const ym = `${t.year}${String(t.month).padStart(2, '0')}`; monthly[ym] = (monthly[ym] || 0) + 1; });
    const monthSeries = Object.keys(monthly).sort().map((ym) => ({ ym: monthLabel(ym), 건수: monthly[ym] }));
    // v253: 같은 면적 거래가 3건 미만이면 순위에서 뺀다(한두 건 차이로 +86% 같은 값이 1위에 오르던 것)
    const MIN_SAME = 3;
    const enough = (r) => (r.sameN || 0) >= MIN_SAME;
    const highs = rows.filter((r) => r.newHigh && enough(r)).sort((a, b) => (b.mom ?? -Infinity) - (a.mom ?? -Infinity)).slice(0, 30);
    const momentum = [...rows].filter((r) => r.mom != null && enough(r)).sort((a, b) => b.mom - a.mom).slice(0, 30);
    const drawdowns = [...rows].filter((r) => r.drawdown != null && r.drawdown < 0 && enough(r)).sort((a, b) => a.drawdown - b.drawdown).slice(0, 30);
    const volumeLeaders = [...rows].sort((a, b) => b.volume - a.volume).slice(0, 30);
    return { tx, rows, monthSeries, highs, momentum, drawdowns, volumeLeaders, cutoff: anaStart, periodMonths: anaMonths.length };
  }, [anaTx, isRent, anaStart, anaMonths]);

  // "시장강도" — 가격·거래량 변화를 기간을 반으로 나눠 전반/후반으로 비교한다. 전세가율은
  // "전세가율" 거래유형으로 조회했을 때만 값이 있어서, 없으면 안내만 하고 억지로 채우지 않는다.
  const marketIntensity = useMemo(() => {
    const tx = advancedAnalytics.tx;
    if (tx.length === 0) return null;
    const priceOf = (t) => (isRent ? (t.isJeonse ? t.deposit : null) : t.amount);
    const sortedYm = [...new Set(tx.map((t) => `${t.year}${String(t.month).padStart(2, '0')}`))].sort();
    if (sortedYm.length < 2) return null;
    const mid = sortedYm[Math.floor(sortedYm.length / 2)];
    const firstHalf = tx.filter((t) => `${t.year}${String(t.month).padStart(2, '0')}` < mid);
    const secondHalf = tx.filter((t) => `${t.year}${String(t.month).padStart(2, '0')}` >= mid);
    const avgPrice = (rows) => {
      const vals = rows.map(priceOf).filter((v) => v != null);
      return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
    };
    const p1 = avgPrice(firstHalf);
    const p2 = avgPrice(secondHalf);
    const priceChangePct = (p1 && p2) ? ((p2 - p1) / p1) * 100 : null;
    const volumeChangePct = firstHalf.length ? ((secondHalf.length - firstHalf.length) / firstHalf.length) * 100 : null;
    return {
      priceChangePct, volumeChangePct,
      firstHalfCount: firstHalf.length, secondHalfCount: secondHalf.length,
      periodLabel: `${monthLabel(sortedYm[0])} ~ ${monthLabel(sortedYm[sortedYm.length - 1])}`,
    };
  }, [advancedAnalytics, isRent]);


  const analyticsRows = useMemo(() => {
    const rows = [];
    if (analyticsScope === 'region') {
      // 시·도 전체를 고르면 그 안의 구·시를 한 줄씩 펼쳐 순위를 매긴다(v188, 거래 API가 구·시별 자료도 함께 준다).
      // 변동률은 첫 달·끝 달 한 달씩이 아니라 조회 기간 앞 절반 → 뒤 절반 평균 평당가로 비교하고(거래 적은 구의
      // 한 달 튐을 줄임), "최근"은 마지막 3개월 평균이다.
      const codes = [];
      selected.forEach((code) => {
        (isSidoAggregate(code) ? expandRegionCode(code) : [code]).forEach((c) => { if (!codes.includes(c)) codes.push(c); });
      });
      const half = Math.floor(anaMonths.length / 2);
      codes.forEach((code) => {
        const avgOf = (yms) => {
          const vals = [];
          yms.forEach((ym) => (anaRaw[`${code}_${ym}`] || []).forEach((t) => { const v = getUnitPrice(t); if (v) vals.push(v); }));
          return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
        };
        const p1 = half > 0 ? avgOf(anaMonths.slice(0, half)) : null;
        const p2 = half > 0 ? avgOf(anaMonths.slice(half)) : null;
        const prices = [];
        let volume = 0;
        anaMonths.forEach((ym) => (anaRaw[`${code}_${ym}`] || []).forEach((t) => {
          volume += 1;
          const v = isRent ? (t.isJeonse ? t.deposit : null) : t.amount; if (v != null) prices.push(v);
        }));
        rows.push({
          key: code, code, name: labelFor(code), latest: avgOf(anaMonths.slice(-3)), change: p1 && p2 ? ((p2 - p1) / p1) * 100 : null, volume,
          min: prices.length ? Math.min(...prices) : null, max: prices.length ? Math.max(...prices) : null,
        });
      });
    } else {
      const groups = {};
      anaTx.forEach((t) => {
        const key = `${t.regionCode}|${t.dong}|${t.apt}`;
        (groups[key] ||= []).push(t);
      });
      Object.entries(groups).forEach(([key, txs]) => {
        const ordered = [...txs].sort((a, b) => `${b.year}${String(b.month).padStart(2, '0')}${String(b.day).padStart(2, '0')}`.localeCompare(`${a.year}${String(a.month).padStart(2, '0')}${String(a.day).padStart(2, '0')}`));
        const latest = ordered[0]; const oldest = ordered[ordered.length - 1];
        const lp = isRent ? (latest.isJeonse ? latest.depositPerPyeong : null) : latest.pricePerPyeong;
        const op = isRent ? (oldest.isJeonse ? oldest.depositPerPyeong : null) : oldest.pricePerPyeong;
        const prices = txs.map((t) => (isRent ? (t.isJeonse ? t.deposit : null) : t.amount)).filter((v) => v != null);
        rows.push({
          key, name: latest.apt, sub: `${labelFor(latest.regionCode)} · ${latest.dong}`,
          latest: lp, change: lp != null && op ? ((lp - op) / op) * 100 : null, volume: txs.length,
          min: prices.length ? Math.min(...prices) : null, max: prices.length ? Math.max(...prices) : null,
          apt: latest.apt, dong: latest.dong, regionCode: latest.regionCode,
        });
      });
    }
    return rows.filter((r) => r.latest != null || r.volume > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyticsScope, selected, anaMonths, anaRaw, anaTx, isRent, dealType]);

  // 가격 사다리도 분석기간 거래로(그 화면일 때만 계산)
  const anaCompare = useMemo(
    () => (viewMode === 'analytics' ? sortComplexRows(groupComplexRows(anaTx, isRent), complexSort) : []),
    [viewMode, anaTx, isRent, complexSort],
  );

  const analyticsSorted = useMemo(() => {
    const arr = [...analyticsRows];
    if (analyticsMetric === 'price') return arr.sort((a, b) => (b.latest ?? -Infinity) - (a.latest ?? -Infinity));
    if (analyticsMetric === 'volume') return arr.sort((a, b) => b.volume - a.volume);
    if (analyticsMetric === 'range') return arr.sort((a, b) => ((b.max - b.min) || 0) - ((a.max - a.min) || 0));
    return arr.sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  }, [analyticsRows, analyticsMetric]);

  const analyticsKpis = useMemo(() => {
    const withPrice = analyticsRows.filter((r) => r.latest != null);
    const avg = withPrice.length ? withPrice.reduce((s, r) => s + r.latest, 0) / withPrice.length : null;
    const volume = analyticsRows.reduce((s, r) => s + r.volume, 0);
    const changes = analyticsRows.map((r) => r.change).filter((v) => v != null).sort((a, b) => a - b);
    return { avg, volume, median: changes.length ? changes[Math.floor(changes.length / 2)] : null, count: analyticsRows.length };
  }, [analyticsRows]);

  const marketSignals = useMemo(() => {
    const priceOf = (t) => (isRent ? (t.isJeonse ? t.deposit : null) : t.amount);
    const tx = anaTx;
    const byMonth = {};
    tx.forEach((t) => {
      const v = priceOf(t); if (v == null) return;
      const ym = `${t.year}${String(t.month).padStart(2, '0')}`;
      (byMonth[ym] ||= []).push(v);
    });
    const monthly = Object.keys(byMonth).sort().map((ym) => {
      const vals = byMonth[ym].slice().sort((a, b) => a - b);
      return { ym, count: vals.length, median: vals[Math.floor(vals.length / 2)] ?? null };
    });
    const split = Math.max(1, Math.floor(monthly.length / 2));
    const prev = monthly.slice(0, split).reduce((s, r) => s + r.count, 0);
    const recent = monthly.slice(split).reduce((s, r) => s + r.count, 0);
    const volumeChange = prev ? ((recent - prev) / prev) * 100 : null;
    const vals = tx.map(priceOf).filter(Number.isFinite).sort((a, b) => a - b);
    const q = (ratio) => (vals.length ? vals[Math.floor((vals.length - 1) * ratio)] : null);
    const median = q(0.5); const p25 = q(0.25); const p75 = q(0.75);
    const last = monthly.at(-1); const before = monthly.at(-2);
    const monthlyPriceChange = last?.median && before?.median ? ((last.median - before.median) / before.median) * 100 : null;
    return { monthly, prev, recent, volumeChange, median, p25, p75, spread: p25 && p75 ? ((p75 - p25) / p25) * 100 : null, monthlyPriceChange };
  }, [anaTx, isRent]);

  const [fullComplexList, setFullComplexList] = useState([]);

  // v203: 선택하지 않은 구도 지도에서 둘러보고 누를 수 있게, 화면에 보이는 구를 자동으로 불러온 데이터(지도 핀 전용 —
  // 대시보드·순위는 선택한 지역 그대로). { [regionCode]: { key, at, aptList: [{apt,dong}], trades: [행] } }, 최대 8곳.
  const [browseData, setBrowseData] = useState({});
  const [molitIssueAt, setMolitIssueAt] = useState(0); // v273: 주변 구 자료에서 국토부 오류를 마지막으로 본 시각
  const browseEnd = months.length ? months[months.length - 1] : ymNow();
  const browseStart = months.length ? months[0] : ymShift(browseEnd, -5);
  const browseDataKey = `${dealType}|${browseStart}|${browseEnd}`;
  const browseTx = useMemo(() => {
    const sel = new Set(selected.flatMap((c) => expandRegionCode(c)));
    const thisYear = new Date().getFullYear();
    const out = [];
    Object.entries(browseData).forEach(([code, b]) => {
      if (b.key !== browseDataKey || sel.has(code)) return;
      // v230: 평형·연식 조건도 고른 지역과 똑같이 건다(예전엔 주변 구 핀은 조건과 상관없이 다 보였다).
      b.trades.forEach((t) => { if (passesSizeAge(t, unitSizeFilter, buildYearFilter, thisYear)) out.push({ ...t, regionCode: code }); });
    });
    return out;
  }, [browseData, browseDataKey, selected, unitSizeFilter, buildYearFilter]);
  // v230: 단지 중심 — "현재 화면" 목록에 고른 지역 단지와 주변 구 자동 불러오기 단지를 함께 넣는다(지역을 고르지 않아도 지도만 움직이면 목록이 찬다).
  const browseCompare = useMemo(() => groupComplexRows(browseTx, isRent), [browseTx, isRent]);
  const viewCompare = useMemo(
    () => (browseCompare.length ? sortComplexRows([...complexCompare, ...browseCompare], complexSort) : complexCompare),
    [complexCompare, browseCompare, complexSort],
  );

  useEffect(() => {
    if (selected.length === 0) { setFullComplexList([]); return undefined; }
    let cancelled = false;
    fetch(`/api/apt-list?codes=${selected.join(',')}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        const list = [];
        Object.entries(json?.data || {}).forEach(([code, items]) => {
          (items || []).forEach((it) => {
            list.push({ apt: it.kaptName, dong: it.dong, regionCode: code });
          });
        });
        setFullComplexList(list);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [selected]);

  const [dongRawFeatures, setDongRawFeatures] = useState([]);

  // "동" 경계 도형의 중심점을 좌표로 재사용한다 — 이미 "동" 색칠 기능을 위해 받아둔 데이터라서,
  // 단지 하나하나를 카카오에 검색하지 않고도 즉시 대략적인 위치를 알 수 있다(동 단위 정밀도).
  const dongCentroids = useMemo(() => {
    const out = {};
    dongRawFeatures.forEach((f) => {
      const geom = f.feature?.geometry;
      const ring = geom?.type === 'Polygon' ? geom.coordinates?.[0] : geom?.coordinates?.[0]?.[0];
      if (!ring?.length) return;
      let sx = 0; let sy = 0;
      ring.forEach(([lng, lat]) => { sx += lng; sy += lat; });
      out[`${f.regionCode}|${normalizeDongName(f.name)}`] = { lat: sy / ring.length, lng: sx / ring.length };
    });
    return out;
  }, [dongRawFeatures]);

  // 법정동/행정동 이름이 안 맞을 때(예: 광안동 ↔ 광안4동), 매번 dongCentroids 전체를 훑지 않고
  // "root(숫자 뗀 동 이름)" 기준으로 미리 인덱스를 만들어 O(1)로 찾는다.
  const dongCentroidRootIndex = useMemo(() => {
    const index = new Map();
    Object.entries(dongCentroids).forEach(([key, coord]) => {
      const sep = key.indexOf('|');
      if (sep < 0) return;
      const regionCode = key.slice(0, sep);
      const dong = key.slice(sep + 1);
      const root = dong.replace(/동$/, '');
      if (!root) return;
      const rootKey = `${regionCode}|${root}`;
      const prev = index.get(rootKey);
      if (prev) {
        prev.lat += coord.lat; prev.lng += coord.lng; prev.count += 1;
      } else {
        index.set(rootKey, { lat: coord.lat, lng: coord.lng, count: 1 });
      }
    });
    index.forEach((v) => { v.lat /= v.count; v.lng /= v.count; });
    return index;
  }, [dongCentroids]);

  // v259: 이름이 안 맞아 동 중심점을 못 찾은 법정동의 위치({ 'code|동': {lat,lng} }) — /api/dong-centers에서 받는다
  const [extraDongCenters, setExtraDongCenters] = useState({});
  const askedDongCentersRef = useRef(new Set());
  const findDongCentroidIn = (regionCode, normalized) => {
    const exact = dongCentroids[`${regionCode}|${normalized}`];
    if (exact) return exact;
    // 국토부 실거래 데이터는 "법정동"(예: 광안동), 동 경계 지도는 "행정동"(예: 광안4동) 기준이라
    // 이름이 정확히 안 맞는 경우가 있다 — 미리 만들어둔 root 인덱스에서 바로 찾는다.
    const root = normalized.replace(/동$/, '');
    if (!root) return null;
    const hit = dongCentroidRootIndex.get(`${regionCode}|${root}`);
    return hit ? { lat: hit.lat, lng: hit.lng } : null;
  };
  const findDongCentroid = (regionCode, dong) => {
    const normalized = normalizeDongName(dong);
    const direct = findDongCentroidIn(regionCode, normalized);
    if (direct) return direct;
    // v240: 동 경계 자료(2018)에 없는 새 구(화성시 효행구 41593 등)는 같은 시(코드 앞 4자리 + 0)에서 찾고,
    // 읍·면 아래 리("봉담읍 와우리")는 경계 자료의 단위인 읍·면("봉담읍")으로 찾는다.
    const code = String(regionCode || '');
    const codes = [code];
    if (/^\d{5}$/.test(code) && !code.endsWith('0')) codes.push(`${code.slice(0, 4)}0`);
    const names = [normalized];
    const head = normalized.split(' ')[0];
    if (head && head !== normalized) names.push(head);
    for (const c of codes) {
      for (const n of names) {
        if (c === code && n === normalized) continue;
        const hit = findDongCentroidIn(c, n);
        if (hit) return hit;
      }
    }
    // v259: 행정동 경계와 이름이 전혀 다른 법정동(김해 율하동 ↔ 장유1동)은 서버가 카카오 주소 검색으로 찾아 준 위치
    const extra = extraDongCenters[`${code}|${String(dong || '').trim()}`];
    if (extra) return extra;
    return null;
  };

  const MAX_MAP_COMPLEXES = 800;

  // v227: 동별 대장 아파트(같은 동에서 34평 매매 중간값 1위, lib/peer-compare.js dongLeaders). 평형·연식 필터와 상관없이
  // 조회한 매매 전체 + 주변 구 자동 표시분으로 뽑는다. 아파트 매매일 때만(전월세·오피스텔은 없음).
  const leaderMap = useMemo(
    () => (dealType === 'trade' && propertyType !== 'offi' ? dongLeaders([...allTx, ...browseTx]) : new Map()),
    [allTx, browseTx, dealType, propertyType],
  );

  // v264: 최근 일일 신고 리포트(수도권)의 신고가 단지 — 지도 핀·목록에 🔺. 지도 탭을 열 때 한 번 받는다(리포트 API는 CDN 10분 저장).
  // 키는 지도 단지 키와 같은 "지역코드|동|단지명"(리포트도 실거래 원본 이름을 그대로 쓴다). 같은 단지 여러 건이면 가장 비싼 것.
  // v379: 수도권 밖은 지금 보는 구·시·군만 따로 받아(localDaily, 아래 mapPanelList 뒤의 effect) 같은 모양으로 합친다.
  const [capitalDaily, setCapitalDaily] = useState(null); // 수도권 리포트 { date, trades, highs, byRegion }
  const [localDaily, setLocalDaily] = useState({}); // 코드 → { date, trades, highs, byRegion } (못 받았거나 아직 없으면 빈 것)
  useEffect(() => {
    if (viewMode !== 'map' || capitalDaily) return undefined;
    let cancelled = false;
    fetch('/api/daily-report')
      .then((r) => r.json())
      .then((j) => { if (!cancelled) setCapitalDaily(j?.report || {}); })
      .catch(() => { if (!cancelled) setCapitalDaily({}); });
    return () => { cancelled = true; };
  }, [viewMode, capitalDaily]);
  const dailyHighs = useMemo(() => buildDaily([capitalDaily, ...Object.values(localDaily)]), [capitalDaily, localDaily]); // map·news·all(v264·v297·v299)·byRegion(v268)·dateOf
  const dailyHighMap = dailyHighs?.map;
  const dailyNewsMap = dailyHighs?.news; // v304: 단지 key → { n, ... } 최근 일일 신고 새 거래(지도 핀 🆕)
  // v297: 관심 단지 중 최근 일일 신고에 새 거래가 잡힌 단지 — key → { n, p, ar, high, date }
  // v301: 관심 단지는 최근 7일 리포트에서 새 신고를 찾는다(그날 못 봤어도 남게). 서버가 맞는 거래만 돌려준다(/api/daily-report?k=…).
  const starKeysSig = useMemo(() => starredApts.map((r) => `${r.regionCode}|${r.dong || ''}|${r.apt}`).sort().join('\n'), [starredApts]);
  const [starWeek, setStarWeek] = useState(null); // { sig, latestOf(코드), map: key → { n, p, ar, high, date, list } }
  useEffect(() => {
    if (viewMode !== 'map' || !starKeysSig || starWeek?.sig === starKeysSig) return undefined;
    let cancelled = false;
    fetchDailyWeek(starKeysSig.split('\n'))
      .then((j) => {
        if (cancelled) return;
        const map = new Map();
        (j?.hits || []).forEach((t) => {
          const key = `${t.c}|${t.g}|${t.a}`;
          const g = map.get(key) || { n: 0, p: 0, ar: null, high: false, date: '', list: [] };
          g.n += 1;
          if (t.p > g.p) { g.p = t.p; g.ar = t.ar; }
          if (t.high) g.high = true;
          if (!g.date || t.rd > g.date) g.date = t.rd;
          g.list.push(t);
          map.set(key, g);
        });
        map.forEach((g) => g.list.sort((a, b) => (b.rd > a.rd ? 1 : b.rd < a.rd ? -1 : b.p - a.p)));
        setStarWeek({ sig: starKeysSig, latestOf: j.latestOf, map });
      })
      .catch(() => { if (!cancelled) setStarWeek({ sig: starKeysSig, latestOf: () => '', map: new Map() }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, starKeysSig]);
  const starNews = useMemo(() => {
    if (!starredApts.length) return null;
    const week = starWeek?.sig === starKeysSig ? starWeek : null;
    if (!week && !dailyHighs?.news?.size) return null;
    const m = new Map();
    starredApts.forEach((r) => {
      const key = `${r.regionCode}|${r.dong || ''}|${r.apt}`;
      if (week) {
        const g = week.map.get(key);
        if (g) m.set(key, { ...g, week: true, latest: g.date === week.latestOf(r.regionCode) });
        return;
      }
      const nw = dailyHighs.news.get(key);
      if (nw) m.set(key, { ...nw, high: Boolean(dailyHighMap?.get(key)), date: dailyHighs.dateOf(r.regionCode), latest: true });
    });
    return m.size ? m : null;
  }, [starredApts, starKeysSig, starWeek, dailyHighs, dailyHighMap]);
  // v298: 지금 연 단지가 최근 일일 신고(수도권 아파트 매매)에 새로 잡혔으면 그 거래들 — 단지 상세 실거래 내역 NEW 표시
  // v302: 관심 단지가 아니어도 단지 상세를 열면 그 단지 최근 7일 새 신고를 따로 받는다(서버가 맞는 거래만, CDN 10분)
  const detailKey = selectedApt?.apt && propertyType === 'apt' && !isSilv && viewMode === 'map' ? starIdOf(selectedApt) : '';
  const [detailWeek, setDetailWeek] = useState(null); // { key, list, date }
  useEffect(() => {
    if (!detailKey || starNews?.get(detailKey)?.week || detailWeek?.key === detailKey) return undefined;
    let cancelled = false;
    fetchDailyWeek([detailKey])
      .then((j) => {
        if (cancelled) return;
        const list = j.hits;
        setDetailWeek({ key: detailKey, list, date: list[0]?.rd || '' });
      })
      .catch(() => { if (!cancelled) setDetailWeek({ key: detailKey, list: [], date: '' }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detailKey]);
  const detailNews = useMemo(() => {
    if (!selectedApt?.apt || propertyType !== 'apt' || isSilv) return null;
    // v301: 관심 단지면 최근 7일치(거래마다 공개일 rd)
    const wk = starNews?.get(starIdOf(selectedApt));
    if (wk?.week) return { date: wk.date, list: wk.list || [], week: true };
    // v302: 다른 단지도 따로 받은 최근 7일치
    if (detailWeek?.key === starIdOf(selectedApt)) return detailWeek.list.length ? { date: detailWeek.date, list: detailWeek.list, week: true } : null;
    if (!dailyHighs?.news?.size) return null;
    const nw = dailyHighs.news.get(starIdOf(selectedApt));
    return nw ? { date: dailyHighs.dateOf(selectedApt.regionCode), list: nw.list || [] } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedApt, propertyType, isSilv, dailyHighs, starNews, detailWeek]);

  const mapComplexes = useMemo(() => {
    const seen = new Set();
    const list = [];
    const latestByKey = new Map();
    const latest34ByKey = new Map(); // v196: 핀 "34평 기준" — 공급 33~35평(전용 약 80~88㎡) 중 가장 최근 거래
    allTxFiltered.forEach((t) => {
      const key = `${t.regionCode}|${t.dong}|${t.apt}`;
      const price = isRent ? (t.isJeonse ? t.deposit : null) : t.amount;
      const ym = `${t.year}${String(t.month).padStart(2, '0')}${String(t.day ?? 0).padStart(2, '0')}`;
      const prev = latestByKey.get(key);
      if (price != null && (!prev || ym > prev.ym)) {
        latestByKey.set(key, { ym, price, pyeong: isRent ? t.depositPerPyeong : t.pricePerPyeong, area: t.area });
      }
      const sp = supplyPyeong(t.area);
      if (price != null && sp >= 33 && sp <= 35) {
        const prev34 = latest34ByKey.get(key);
        if (!prev34 || ym > prev34.ym) latest34ByKey.set(key, { ym, price });
      }
    });
    // v228: 단지별 지번(실거래 자료) — 지도가 카카오 주소 검색으로 정확한 위치를 찾는 데 쓴다. 기간·평형 필터와 상관없이 조회한 거래 전체에서.
    const jibunByKey = new Map();
    [...allTx, ...browseTx].forEach((t) => {
      if (!t.jibun || !t.apt || !t.dong) return;
      const key = `${t.regionCode}|${t.dong}|${t.apt}`;
      if (!jibunByKey.has(key)) jibunByKey.set(key, String(t.jibun).trim());
    });
    const addItem = (apt, dong, regionCode) => {
      if (!apt || !dong || !regionCode) return;
      const key = `${regionCode}|${dong}|${apt}`;
      if (seen.has(key)) return;
      seen.add(key);
      const coord = findDongCentroid(regionCode, dong);
      const latest = latestByKey.get(key);
      list.push({ key, apt, dong, regionCode, regionName: regionLabel(regionCode), lat: coord?.lat, lng: coord?.lng, jibun: jibunByKey.get(key), latestPrice: latest?.price, latestPyeong: latest?.pyeong, latestArea: latest?.area, latest34Price: latest34ByKey.get(key)?.price, leader: leaderMap.has(key), newHigh: (!isRent && dailyHighMap?.get(key)) || null, fresh: (!isRent && dailyNewsMap?.get(key)?.n) || 0 });
    };
    // 실거래가 있는 단지를 먼저 채우고, 남는 자리만큼만 나머지 단지로 채운다.
    // 좌표가 이미(동 중심점으로) 확보된 단지는 카카오 검색이 필요 없어 훨씬 가볍다.
    allTxFiltered.forEach((t) => addItem(t.apt, t.dong, t.regionCode));
    // 같은 단지인데 실거래와 K-apt의 표기가 달라(띄어쓰기·"아파트" 유무 등) 따로 잡히면 지도에 핀이 중복된다.
    // 같은 지역·동에서 이름을 정규화한 값이 같은 목록 단지는 이미 있는 실거래 단지로 보고 합친다.
    const tradeIdentities = new Set(list.map((c) => complexIdentity(c.regionCode, c.dong, c.apt)));
    let mergedByName = 0;
    for (const c of fullComplexList) {
      if (list.length >= MAX_MAP_COMPLEXES) break;
      if (dongFilter !== 'all' && c.dong !== dongFilter) continue;
      if (!seen.has(`${c.regionCode}|${c.dong}|${c.apt}`) && tradeIdentities.has(complexIdentity(c.regionCode, c.dong, c.apt))) {
        mergedByName += 1;
        continue;
      }
      addItem(c.apt, c.dong, c.regionCode);
    }
    const out = list.slice(0, MAX_MAP_COMPLEXES);
    // v203: 자동으로 불러온 주변 구의 단지(지도 핀 전용). 위치(동 중심점)를 아는 단지만 넣는다 — 모르는 단지까지 넣으면
    // 지도가 수백 개를 한꺼번에 위치 검색하느라 느려진다. 같은 이름(표기만 다른) 목록 단지는 실거래 단지로 합친다.
    const browseLatest = new Map();
    const browseLatest34 = new Map();
    const browseNames = new Map();
    browseTx.forEach((t) => {
      if (!t.apt || !t.dong) return;
      const key = `${t.regionCode}|${t.dong}|${t.apt}`;
      browseNames.set(key, { apt: t.apt, dong: t.dong, regionCode: t.regionCode });
      const price = isRent ? (t.isJeonse ? t.deposit : null) : t.amount;
      if (price == null) return;
      const ym = `${t.year}${String(t.month).padStart(2, '0')}${String(t.day ?? 0).padStart(2, '0')}`;
      const prev = browseLatest.get(key);
      if (!prev || ym > prev.ym) browseLatest.set(key, { ym, price, pyeong: isRent ? t.depositPerPyeong : t.pricePerPyeong, area: t.area });
      const sp = supplyPyeong(t.area);
      if (sp >= 33 && sp <= 35) {
        const prev34 = browseLatest34.get(key);
        if (!prev34 || ym > prev34.ym) browseLatest34.set(key, { ym, price });
      }
    });
    const browseIds = new Set([...browseNames.values()].map((n) => complexIdentity(n.regionCode, n.dong, n.apt)));
    const selectedMembers = new Set(selected.flatMap((c) => expandRegionCode(c)));
    Object.entries(browseData).forEach(([code, b]) => {
      if (b.key !== browseDataKey || selectedMembers.has(code)) return;
      b.aptList.forEach((c) => {
        if (!c.apt || !c.dong) return;
        const key = `${code}|${c.dong}|${c.apt}`;
        if (browseNames.has(key) || browseIds.has(complexIdentity(code, c.dong, c.apt))) return;
        browseNames.set(key, { apt: c.apt, dong: c.dong, regionCode: code });
      });
    });
    browseNames.forEach((n, key) => {
      if (seen.has(key)) return;
      const coord = findDongCentroid(n.regionCode, n.dong);
      if (!coord) return;
      seen.add(key);
      const l = browseLatest.get(key);
      out.push({ key, apt: n.apt, dong: n.dong, regionCode: n.regionCode, regionName: regionLabel(n.regionCode), lat: coord.lat, lng: coord.lng, jibun: jibunByKey.get(key), latestPrice: l?.price, latestPyeong: l?.pyeong, latestArea: l?.area, latest34Price: browseLatest34.get(key)?.price, browse: true, leader: leaderMap.has(key), newHigh: (!isRent && dailyHighMap?.get(key)) || null, fresh: (!isRent && dailyNewsMap?.get(key)?.n) || 0 });
    });
    out.mergedByName = mergedByName; // 상태 카드에 "이름이 같아 합친 수"를 보여주기 위해 배열에 붙여둔다
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allTx, allTxFiltered, fullComplexList, dongCentroids, extraDongCenters, dongFilter, isRent, browseTx, browseData, browseDataKey, selected, leaderMap, dailyHighMap, dailyNewsMap]);

  // v290: 관심 단지 알약에 최근 거래가 — 지도에 불러온 단지(조회 지역 + 주변 구)만, 따로 국토부를 부르지 않는다
  const starPrices = useMemo(() => {
    if (!starredApts.length) return null;
    const want = new Set(starredApts.map((r) => `${r.regionCode}|${r.dong || ''}|${r.apt}`));
    const m = new Map();
    mapComplexes.forEach((c) => {
      if (!want.has(c.key) || !Number.isFinite(c.latestPrice)) return;
      m.set(c.key, { price: c.latestPrice, label: Number.isFinite(c.latestArea) ? `${supplyPyeong(c.latestArea)}평` : '' });
    });
    return m;
  }, [starredApts, mapComplexes]);

  // v259: 주변 구 자동 표시분(browseData)에서 동 중심점을 못 찾은 법정동을 모아 서버에 위치를 묻는다(지역마다 한 번).
  // 동 경계 자료가 그 시·도까지 받아진 뒤에만 묻는다 — 그 전엔 대부분이 "못 찾음"이라 쓸데없이 많이 묻게 된다.
  useEffect(() => {
    const keys = Object.keys(dongCentroids);
    if (!keys.length) return;
    const byCode = new Map();
    Object.entries(browseData).forEach(([code, b]) => {
      if (b.key !== browseDataKey) return;
      const sidoLoaded = keys.some((k) => k.startsWith(`${code.slice(0, 2)}`));
      if (!sidoLoaded) return;
      const names = new Set([...(b.aptList || []).map((c) => c.dong), ...(b.trades || []).map((t) => t.dong)].filter(Boolean));
      names.forEach((dong) => {
        const k = `${code}|${String(dong).trim()}`;
        if (askedDongCentersRef.current.has(k) || findDongCentroid(code, dong)) return;
        askedDongCentersRef.current.add(k);
        if (!byCode.has(code)) byCode.set(code, []);
        byCode.get(code).push(String(dong).trim());
      });
    });
    byCode.forEach((dongs, code) => {
      for (let i = 0; i < dongs.length; i += 25) {
        const part = dongs.slice(i, i + 25);
        fetch(`/api/dong-centers?code=${code}&dongs=${encodeURIComponent(part.join(','))}`)
          .then((r) => r.json())
          .then((j) => {
            const got = {};
            Object.entries(j?.centers || {}).forEach(([dong, c]) => {
              if (c && Number.isFinite(c.lat) && Number.isFinite(c.lng)) got[`${code}|${dong}`] = { lat: c.lat, lng: c.lng };
            });
            if (Object.keys(got).length) setExtraDongCenters((prev) => ({ ...prev, ...got }));
          })
          .catch(() => { part.forEach((d) => askedDongCentersRef.current.delete(`${code}|${d}`)); });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browseData, browseDataKey, dongCentroids]);

  const mapComplexCoordByKey = useMemo(() => new Map(mapComplexes.map((c) => [c.key, c])), [mapComplexes]);
  // v207: 단지 목록 행의 가장 가까운 지하철역. 좌표는 핀과 같은 규칙(정확한 위치 > 동 중심점).
  const complexCoordOf = (regionCode, dong, apt) => {
    const key = `${regionCode}|${dong}|${apt}`;
    const m = mapComplexCoordByKey.get(key);
    const approx = m && m.lat != null && m.lng != null ? { lat: m.lat, lng: m.lng } : findDongCentroid(regionCode, dong);
    return resolveMarkerCoord(approx, geocodeCache[key]);
  };
  const stationInfoOf = (regionCode, dong, apt) => {
    const { coord, source } = complexCoordOf(regionCode, dong, apt);
    const st = coord ? nearestStation(coord.lat, coord.lng) : null;
    return st ? { name: st.name, m: st.distanceM, exact: source === 'exact' } : null;
  };
  const [listStation, setListStation] = useState('all'); // v207: 단지 목록 역 거리 조건(m 이내, 'all'이면 전체)
  // v211: 가장 가까운 초등학교(초품아 조건). 학교 위치는 조건을 켰을 때만 지금 보는 시·도 것을 받는다(약 5초, 학교 레이어와 같은 저장분).
  const [listSchool, setListSchool] = useState('all'); // 'all' | '300' | '500' (m 이내)
  const [elemSchools, setElemSchools] = useState(null); // 초등학교 [{name, lat, lng}] | null(아직 없음)
  const elemSchoolCacheRef = useRef({}); // sido(전체이름) -> 초등학교[]
  // v214: 갭 순위 탭에서 학교·세대수 조건을 켜도 같은 자료를 받는다(MapTab이 알려 준다).
  const [schoolWanted, setSchoolWanted] = useState(false);
  const detailOpen = Boolean(selectedApt); // v216
  const [hhWanted, setHhWanted] = useState(false);
  useEffect(() => {
    // v216: 단지 상세를 열어도 받는다(입지 요약의 가장 가까운 초등학교).
    if ((listSchool === 'all' && !schoolWanted && !detailOpen) || !currentSidoFull) return undefined;
    const cached = elemSchoolCacheRef.current[currentSidoFull];
    if (cached) { setElemSchools(cached); return undefined; }
    let cancelled = false;
    fetch(`/api/school-locations?sido=${encodeURIComponent(currentSidoFull)}`)
      .then((res) => res.json())
      .then((json) => {
        const list = (json?.schools || []).filter((s) => s.kind === '초등학교');
        if (!list.length) return;
        elemSchoolCacheRef.current[currentSidoFull] = list;
        if (!cancelled) setElemSchools(list);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [listSchool, schoolWanted, currentSidoFull, detailOpen]);
  const schoolInfoOf = (regionCode, dong, apt) => {
    if (!elemSchools) return null;
    const { coord, source } = complexCoordOf(regionCode, dong, apt);
    if (!coord) return null;
    let best = null;
    const dLat = 0.02; // 약 2km 밖 학교는 건너뛴다(계산 줄이기)
    elemSchools.forEach((s) => {
      if (Math.abs(s.lat - coord.lat) > dLat || Math.abs(s.lng - coord.lng) > dLat * 1.3) return;
      const m = distanceMeters(coord.lat, coord.lng, s.lat, s.lng);
      if (!best || m < best.m) best = { name: s.name, m };
    });
    return best ? { name: best.name, m: Math.round(best.m), exact: source === 'exact' } : null;
  };
  // v212: 세대수 조건. 조건을 켜면 단지가 있는 구마다 /api/households(한국부동산원 단지 식별정보, 서버 저장)를 한 번씩 받는다.
  // 이름은 같은 동 안에서 정규화한 이름이 같으면 그 세대수, 아니면 한쪽이 다른 쪽을 포함하는 후보가 하나뿐일 때만 쓴다.
  const [listHH, setListHH] = useState('all'); // 'all' | '300' | '500' | '1000' (세대 이상)
  const [hhData, setHhData] = useState({}); // 구 코드 -> [[동, 세대수, 연도, 이름들]]
  const hhAskedRef = useRef(new Set());
  useEffect(() => {
    if (listHH === 'all' && !hhWanted && !detailOpen) return undefined; // v217: 상세를 열어도(입지 요약 세대수)
    const codes = [...new Set([selectedApt?.regionCode, ...complexCompare.map((c) => c.regionCode), ...mapComplexes.map((c) => c.regionCode)])]
      .filter((c) => /^\d{5}$/.test(c || '') && !hhAskedRef.current.has(c)).slice(0, 8);
    if (!codes.length) return undefined;
    codes.forEach((c) => hhAskedRef.current.add(c));
    (async () => {
      for (const code of codes) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const json = await fetch(`/api/households?code=${code}`).then((r) => r.json());
          if (Array.isArray(json?.rows)) setHhData((prev) => ({ ...prev, [code]: json.rows }));
          else hhAskedRef.current.delete(code); // 실패하면 다음에 다시
        } catch (e) { hhAskedRef.current.delete(code); }
      }
    })();
    return undefined; // 받은 결과는 버리지 않는다(구마다 한 번만 묻기 때문)
  }, [listHH, hhWanted, detailOpen, selectedApt, complexCompare, mapComplexes]);
  const hhIndex = useMemo(() => new Map(Object.entries(hhData).map(([code, rows]) => [code, indexHouseholds(rows)])), [hhData]);
  // undefined = 그 구를 아직 안 받음(거르지 않는다), null = 받았지만 못 찾음. 찾는 규칙은 lib/household-match.js
  const householdsOf = (regionCode, dong, apt) => (hhIndex.has(regionCode) ? findHouseholds(hhIndex.get(regionCode), dong, apt) : undefined);
  // v216: 단지 상세 "입지 요약"(가장 가까운 역·초등학교 거리, 세대수). 세대수는 단지 식별정보를 받았으면 그것, 아니면 기본정보.
  const locSummary = selectedApt ? (() => {
    const { regionCode, dong, apt } = selectedApt;
    const h = householdsOf(regionCode, dong, apt);
    const basicH = aptBasicInfo?.households ? parseInt(String(aptBasicInfo.households).replace(/[^0-9]/g, ''), 10) : null;
    return {
      station: stationInfoOf(regionCode, dong, apt),
      school: schoolInfoOf(regionCode, dong, apt),
      schoolLoading: !elemSchools,
      households: (Number.isFinite(h) && h > 0) ? h : (Number.isFinite(basicH) && basicH > 0 ? basicH : null),
    };
  })() : null;
  // 상세를 연 단지의 정확한 좌표가 아직 없으면 서버 저장분을 물어본다(받으면 listGeoTick으로 다시 그림).
  useEffect(() => {
    if (!selectedApt) return undefined;
    const key = `${selectedApt.regionCode}|${selectedApt.dong}|${selectedApt.apt}`;
    if (geocodeCache[key] !== undefined) return undefined;
    let cancelled = false;
    fetchServerGeocodeCache([key]).then((hits) => {
      const c = hits?.[key];
      if (!c) return;
      geocodeCache[key] = c;
      if (!cancelled) setListGeoTick((n) => n + 1);
    });
    return () => { cancelled = true; };
  }, [selectedApt]);
  // v215: 단지 목록 조건(역·초교·세대수)을 이 브라우저에 기억한다(localStorage apt-dashboard-list-filters).
  // 저장 effect의 첫 실행은 건너뛴다 — 첫 렌더의 기본값('all')이 저장값을 덮지 않게(비교함 저장과 같은 방식).
  const listFilterSaveRef = useRef(false);
  useEffect(() => {
    try {
      const v = JSON.parse(window.localStorage.getItem('apt-dashboard-list-filters') || 'null');
      if (v && typeof v === 'object') {
        if (['all', '500', '1000'].includes(v.station)) setListStation(v.station);
        if (['all', '300', '500'].includes(v.school)) setListSchool(v.school);
        if (['all', '300', '500', '1000'].includes(v.hh)) setListHH(v.hh);
      }
    } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
  }, []);
  useEffect(() => {
    if (!listFilterSaveRef.current) { listFilterSaveRef.current = true; return; }
    try {
      window.localStorage.setItem('apt-dashboard-list-filters', JSON.stringify({ station: listStation, school: listSchool, hh: listHH }));
    } catch (e) { /* 저장 실패는 무시 */ }
  }, [listStation, listSchool, listHH]);
  // v208: 역 거리 조건을 켜면 조회 지역 단지들의 서버 저장 좌표를 300개씩 받아 둔다(동 중심점만으로는 동 하나가 통째로 들어가거나 빠진다).
  const [listGeoTick, setListGeoTick] = useState(0);
  useEffect(() => {
    if (listStation === 'all' && listSchool === 'all') return undefined;
    // v210: 지도 핀(거래 없는 목록 단지·주변 구 포함)도 같은 조건으로 거르므로 mapComplexes 키도 함께 묻는다.
    const keys = [...new Set([...complexCompare.map((c) => `${c.regionCode}|${c.dong}|${c.apt}`), ...mapComplexes.map((c) => c.key)])]
      .filter((k) => geocodeCache[k] === undefined).slice(0, 2400);
    if (!keys.length) return undefined;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < keys.length && !cancelled; i += 300) {
        const hits = await fetchServerGeocodeCache(keys.slice(i, i + 300));
        const entries = Object.entries(hits || {});
        entries.forEach(([k, coord]) => { geocodeCache[k] = coord; }); // 취소돼도 받은 좌표는 남긴다(다시 묻지 않으므로)
        if (!cancelled && entries.length) setListGeoTick((n) => n + 1);
      }
    })();
    return () => { cancelled = true; };
  }, [listStation, listSchool, complexCompare, mapComplexes]);

  const [budgetSearchOpen, setBudgetSearchOpen] = useState(false);
  const [priceMoveFilter, setPriceMoveFilter] = useState('all'); // 'all' | 'high' | 'drop'
  const [mapFocusKeys, setMapFocusKeys] = useState(null); // Set<string> | null
  const [budgetAmount, setBudgetAmount] = useState('');
  const [mapViewportBounds, setMapViewportBounds] = useState(null); // {swLat,swLng,neLat,neLng} | null
  // v269: "현재 화면" 목록 계산은 지도 반응보다 뒤로 미룬다(확대·끌기 직후 지도가 먼저 움직이고, 목록은 여유 있을 때 따라온다)
  const deferredViewportBounds = useDeferredValue(mapViewportBounds);
  const [panelCover, setPanelCover] = useState(null); // v219: 목록 창이 가리지 않은 지도 쪽과 비율 { side, frac }(v221) | null(MapTab이 잰다)
  const [geocodeStats, setGeocodeStats] = useState(null); // 단지 좌표 출처 통계(지도 컴포넌트가 보고). mapPanelList보다 앞에 둔다
  const [subwayLayerOn, setSubwayLayerOn] = useState(false);
  const [schoolLayerOn, setSchoolLayerOn] = useState(false);
  const [schoolLocations, setSchoolLocations] = useState([]);
  const [schoolLocationsLoading, setSchoolLocationsLoading] = useState(false);
  const schoolLocationsCacheRef = useRef({}); // sido(전체이름) -> schools[]

  useEffect(() => {
    if (!schoolLayerOn || !currentSidoFull) { setSchoolLocations([]); return undefined; }
    const cached = schoolLocationsCacheRef.current[currentSidoFull];
    if (cached) { setSchoolLocations(cached); return undefined; }
    let cancelled = false;
    setSchoolLocationsLoading(true);
    fetch(`/api/school-locations?sido=${encodeURIComponent(currentSidoFull)}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        const schools = json?.schools || [];
        schoolLocationsCacheRef.current[currentSidoFull] = schools;
        setSchoolLocations(schools);
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setSchoolLocationsLoading(false); });
    return () => { cancelled = true; };
  }, [schoolLayerOn, currentSidoFull]);

  const [visibleMarkerCount, setVisibleMarkerCount] = useState(null);

  // 지금 보고 있는 단지 주변(반경 내) 다른 단지들을 자동으로 찾아 비교한다 (아실/호갱노노 스타일).
  const nearbyComplexes = useMemo(() => {
    if (!selectedApt) return [];
    const selfKey = `${selectedApt.regionCode}|${selectedApt.dong}|${selectedApt.apt}`;
    const selfCoord = (selectedApt.lat != null && selectedApt.lng != null)
      ? { lat: selectedApt.lat, lng: selectedApt.lng }
      : findDongCentroid(selectedApt.regionCode, selectedApt.dong);
    if (!selfCoord) return [];
    return mapComplexes
      .filter((c) => c.key !== selfKey && c.lat != null && c.lng != null)
      .map((c) => ({ ...c, distance: distanceMeters(selfCoord.lat, selfCoord.lng, c.lat, c.lng) }))
      .filter((c) => c.distance <= nearbyRadius)
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 20);
  }, [selectedApt, mapComplexes, nearbyRadius]);

  // 반경 500m/1km/2km 별로 단지 개수·평균가·거래량을 한 번에 요약한다.
  const radiusSummary = useMemo(() => {
    if (!selectedApt) return null;
    const selfKey = `${selectedApt.regionCode}|${selectedApt.dong}|${selectedApt.apt}`;
    const selfCoord = (selectedApt.lat != null && selectedApt.lng != null)
      ? { lat: selectedApt.lat, lng: selectedApt.lng }
      : findDongCentroid(selectedApt.regionCode, selectedApt.dong);
    if (!selfCoord) return null;
    const withDist = mapComplexes
      .filter((c) => c.key !== selfKey && c.lat != null && c.lng != null)
      .map((c) => ({ ...c, distance: distanceMeters(selfCoord.lat, selfCoord.lng, c.lat, c.lng) }));
    return [500, 1000, 2000].map((r) => {
      const within = withDist.filter((c) => c.distance <= r);
      const priced = within.filter((c) => c.latestPrice != null);
      const avg = priced.length ? priced.reduce((s, c) => s + c.latestPrice, 0) / priced.length : null;
      return { radius: r, count: within.length, avg };
    });
  }, [selectedApt, mapComplexes]);

  // "비슷한 단지"라고 단정하지 않고, 평형(±5평)이 비슷한 단지 중 평당가가 가까운 순으로
  // "비교 조건이 유사한 단지"를 찾는다 — 준공연도·세대수까지 반영한 정교한 유사도는 아니다.
  // 평형·가격뿐 아니라 거리까지 반영해서 "비슷한 조건"을 찾고, 왜 추천됐는지 이유(거리·평형차·가격차)를
  // 같이 계산해둔다 — 세대수·준공연도는 현재 열어본 단지에만 있어서 전체 비교에는 아직 못 쓴다.
  const similarComplexes = useMemo(() => {
    if (!selectedApt) return [];
    const selfKey = `${selectedApt.regionCode}|${selectedApt.dong}|${selectedApt.apt}`;
    const self = complexCompare.find((c) => `${c.regionCode}|${c.dong}|${c.apt}` === selfKey);
    if (!self || self.unitPrice == null || self.pyeong == null) return [];
    const selfCoord = mapComplexCoordByKey.get(selfKey);
    return complexCompare
      .filter((c) => `${c.regionCode}|${c.dong}|${c.apt}` !== selfKey)
      .filter((c) => c.unitPrice != null && c.pyeong != null && Math.abs(c.pyeong - self.pyeong) <= 5)
      .map((c) => {
        const cCoord = mapComplexCoordByKey.get(`${c.regionCode}|${c.dong}|${c.apt}`);
        const distance = (selfCoord && cCoord) ? distanceMeters(selfCoord.lat, selfCoord.lng, cCoord.lat, cCoord.lng) : null;
        const priceDiffPct = ((c.unitPrice - self.unitPrice) / self.unitPrice) * 100;
        const pyeongDiff = c.pyeong - self.pyeong;
        // 점수가 낮을수록 "더 비슷함" — 가격차(%)·거리(km로 환산)·평형차를 단순 합산한다.
        const score = Math.abs(priceDiffPct) + (distance != null ? distance / 1000 : 3) * 2 + Math.abs(pyeongDiff) * 0.5;
        return { ...c, priceDiffPct, pyeongDiff, distance, score };
      })
      .sort((a, b) => a.score - b.score)
      .slice(0, 6);
  }, [selectedApt, complexCompare, mapComplexCoordByKey]);

  // "이 가격에 살 수 있는 단지" 역지도 — 예산을 넣으면 그 이하 단지만 남긴다.
  const budgetMatches = useMemo(() => {
    if (!budgetSearchOpen || !budgetAmount) return null;
    const maxManwon = parseFloat(budgetAmount) * 10000;
    if (!Number.isFinite(maxManwon) || maxManwon <= 0) return null;
    return mapComplexes
      .filter((c) => c.latestPrice != null && c.latestPrice <= maxManwon)
      .sort((a, b) => b.latestPrice - a.latestPrice);
  }, [budgetSearchOpen, budgetAmount, mapComplexes]);

  // 신고가/하락 단지만 지도에 남긴다 — complexCompare의 최근 거래 대비 변동률(change)을 기준으로 한다.
  // 사용자가 적어둔 매물 호가를, 현재 조회된 실거래 중 같은 단지명·비슷한 면적의 최근 거래와 비교한다.
  // 호가를 같은 단지·비슷한 전용면적(±3㎡)·비슷한 층(±5층, 층 정보가 있을 때)의 실제 거래와 비교한다.
  // 맞는 거래가 2건 미만이면 억지로 추정하지 않고 "비교 자료 부족"으로 표시한다.
  const myListingsWithComparison = useMemo(() => myListings.map((l) => {
    const areaNum = l.area ? parseFloat(l.area) : null;
    const floorNum = l.floor ? parseInt(l.floor, 10) : null;
    const priceManwon = parseFloat(l.price) * 10000;
    if (isRent || isRatio || isRone) {
      return { ...l, comparable: false, reason: '매매 조회 상태에서 비교할 수 있어요.', priceManwon };
    }
    const matched = allTxFiltered
      .filter((t) => t.apt === l.apt && (!l.dong || t.dong === l.dong))
      .filter((t) => !areaNum || t.area == null || Math.abs(t.area - areaNum) <= 3)
      .filter((t) => {
        if (floorNum == null || !Number.isFinite(floorNum)) return true;
        const f = parseInt(t.floor, 10);
        return !Number.isFinite(f) || Math.abs(f - floorNum) <= 5;
      })
      .filter((t) => t.amount != null)
      .sort((a, b) => {
        const da = `${a.year}${String(a.month).padStart(2, '0')}${String(a.day ?? 0).padStart(2, '0')}`;
        const db = `${b.year}${String(b.month).padStart(2, '0')}${String(b.day ?? 0).padStart(2, '0')}`;
        return db.localeCompare(da);
      });
    if (matched.length < 2) {
      return { ...l, comparable: false, matchCount: matched.length, reason: '비교 자료 부족 (같은 단지·비슷한 면적/층 거래 2건 미만)', priceManwon };
    }
    const recent = matched.slice(0, 5);
    const avg = recent.reduce((sum, t) => sum + t.amount, 0) / recent.length;
    const latest = matched[0];
    const nowYm = ymNow();
    const monthsAgo = (parseInt(nowYm.slice(0, 4), 10) * 12 + parseInt(nowYm.slice(4), 10))
      - (latest.year * 12 + latest.month);
    const diff = priceManwon - avg;
    return {
      ...l, comparable: true, matchCount: matched.length, usedCount: recent.length, avg, diff, priceManwon,
      diffPct: (diff / avg) * 100, latestYm: `${latest.year}.${String(latest.month).padStart(2, '0')}`, monthsAgo,
      matchedRegionCode: latest.regionCode, matchedDong: latest.dong,
    };
  }), [myListings, allTxFiltered, isRent, isRatio, isRone]);

  const priceMoveMatches = useMemo(() => {
    if (priceMoveFilter === 'all') return null;
    const changeByKey = new Map(complexCompare.map((c) => [`${c.regionCode}|${c.dong}|${c.apt}`, c.change]));
    return mapComplexes.filter((c) => {
      const change = changeByKey.get(c.key);
      if (change == null) return false;
      return priceMoveFilter === 'high' ? change >= 5 : change <= -5;
    });
  }, [priceMoveFilter, mapComplexes, complexCompare]);

  // "비교 조건이 유사한 단지"나 "주변 단지"에서 "지도에서 보기"를 누르면, 그 단지들만 지도에 남긴다.
  const mapFocusMatches = useMemo(() => {
    if (!mapFocusKeys) return null;
    return mapComplexes.filter((c) => mapFocusKeys.has(c.key));
  }, [mapFocusKeys, mapComplexes]);

  // "단지 탐색" 패널을 현재 지도 화면 범위에 맞춰 보여준다 — 지도를 옮기면 목록도 같이 바뀐다.
  // 지도 화면 범위 안의 지하철역만 골라서 레이어로 보여준다 (전국 역을 다 그리면 무거워진다).
  const visibleStations = useMemo(() => {
    if (!subwayLayerOn || !mapViewportBounds) return [];
    return allStations().filter((s) => (
      s.lat >= mapViewportBounds.swLat && s.lat <= mapViewportBounds.neLat
      && s.lng >= mapViewportBounds.swLng && s.lng <= mapViewportBounds.neLng
    )).slice(0, 200);
  }, [subwayLayerOn, mapViewportBounds]);

  const visibleSchoolLocations = useMemo(() => {
    if (!schoolLayerOn || !mapViewportBounds) return [];
    return schoolLocations.filter((s) => (
      s.lat >= mapViewportBounds.swLat && s.lat <= mapViewportBounds.neLat
      && s.lng >= mapViewportBounds.swLng && s.lng <= mapViewportBounds.neLng
    )).slice(0, 200);
  }, [schoolLayerOn, mapViewportBounds, schoolLocations]);

  // 목록도 지도 핀과 같은 좌표로 화면 안인지 판단한다(정확한 위치가 있으면 그것, 없으면 동 중심점).
  // v178까지는 동 중심점만 봐서, 핀은 화면 안인데 목록에서 빠지거나 그 반대가 생겼다. geocodeStats는 정확한
  // 위치를 새로 찾을 때마다 바뀌므로 다시 계산하는 신호로 쓴다(geocodeCache 자체는 상태가 아니다).
  const mapPanelList = useMemo(() => {
    // v207: 역 거리 조건은 60개로 자르기 전에 건다(자른 뒤 거르면 화면 안에 맞는 단지가 있어도 빠진다).
    const maxM = listStation === 'all' ? null : Number(listStation);
    const maxSchoolM = listSchool === 'all' || !elemSchools ? null : Number(listSchool); // v211: 학교 위치를 받기 전엔 거르지 않는다
    const minHH = listHH === 'all' ? null : Number(listHH); // v212
    const nearStation = (c) => {
      if (maxM != null) {
        const st = stationInfoOf(c.regionCode, c.dong, c.apt);
        if (st == null || st.m > maxM) return false;
      }
      if (maxSchoolM != null) {
        const sc = schoolInfoOf(c.regionCode, c.dong, c.apt);
        if (sc == null || sc.m > maxSchoolM) return false;
      }
      if (minHH != null) {
        const h = householdsOf(c.regionCode, c.dong, c.apt);
        if (h !== undefined && (h == null || h < minHH)) return false; // 그 구를 아직 안 받았으면 거르지 않는다
      }
      return true;
    };
    if (!deferredViewportBounds) return (maxM == null && maxSchoolM == null && minHH == null ? viewCompare : viewCompare.filter(nearStation)).slice(0, 40);
    // v219: 목록 창(넓은 화면은 오른쪽, 폰은 아래 시트)이 가린 부분은 "현재 화면"에서 뺀다. 화면 비율로 경도/위도를 자른다
    // (작은 범위라 메르카토르 왜곡은 무시). 지도 범위 자체(mapViewportBounds)는 역·학교 표시와 주변 구 불러오기에 그대로 쓴다.
    // v221: 목록 창을 옮길 수 있어서 { side: 'left'|'right'|'top'|'bottom', frac } — 가리지 않은 쪽의 비율만 남긴다.
    const vb = (() => {
      const b = deferredViewportBounds;
      if (!panelCover || !(panelCover.frac > 0)) return b;
      const dLng = (b.neLng - b.swLng) * panelCover.frac;
      const dLat = (b.neLat - b.swLat) * panelCover.frac;
      if (panelCover.side === 'left') return { ...b, neLng: b.swLng + dLng };
      if (panelCover.side === 'right') return { ...b, swLng: b.neLng - dLng };
      if (panelCover.side === 'top') return { ...b, swLat: b.neLat - dLat };
      if (panelCover.side === 'bottom') return { ...b, neLat: b.swLat + dLat };
      return b;
    })();
    const filtered = viewCompare.filter((c) => {
      const key = `${c.regionCode}|${c.dong}|${c.apt}`;
      const m = mapComplexCoordByKey.get(key);
      const approx = m && m.lat != null && m.lng != null ? { lat: m.lat, lng: m.lng } : null;
      const { coord } = resolveMarkerCoord(approx, geocodeCache[key]);
      if (!coord) return false;
      return coord.lat >= vb.swLat && coord.lat <= vb.neLat
        && coord.lng >= vb.swLng && coord.lng <= vb.neLng
        && nearStation(c);
    });
    const out = filtered.slice(0, 60);
    out.total = filtered.length; // 60개로 자르기 전 수(목록 머리글에 쓴다)
    out.keys = new Set(filtered.map((c) => `${c.regionCode}|${c.dong}|${c.apt}`)); // v267: 왼쪽 "최근 실거래"가 화면 안 단지만 고르게
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewCompare, mapComplexCoordByKey, deferredViewportBounds, geocodeStats, listStation, dongCentroids, listGeoTick, listSchool, elemSchools, listHH, hhIndex, panelCover]);

  // 단지 상세 "주변 34평 시세"(v197): 조회 기간 34평(공급 33~35평) 거래의 단지별 중간값을 반경 안 단지끼리 비교한다.
  // 좌표는 핀과 같은 규칙(정확한 좌표 > 동 중심점). 전월세 모드면 전세 보증금으로 비교한다.
  const peer34 = useMemo(() => {
    if (!selectedApt) return null;
    const selfKey = `${selectedApt.regionCode}|${selectedApt.dong}|${selectedApt.apt}`;
    const coordOf = (key) => {
      if (key === selfKey && selectedApt.lat != null && selectedApt.lng != null) return { lat: selectedApt.lat, lng: selectedApt.lng };
      const m = mapComplexCoordByKey.get(key);
      const approx = m && m.lat != null && m.lng != null ? { lat: m.lat, lng: m.lng } : null;
      const { coord } = resolveMarkerCoord(approx, geocodeCache[key]);
      return coord || (key === selfKey ? findDongCentroid(selectedApt.regionCode, selectedApt.dong) : null);
    };
    return peerPriceCompare({
      txs: allTxFiltered,
      selfKey,
      coordOf,
      distanceOf: (a, b) => distanceMeters(a.lat, a.lng, b.lat, b.lng),
      radius: nearbyRadius,
      priceOf: (t) => (isRent ? (t.isJeonse ? t.deposit : null) : t.amount),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedApt, allTxFiltered, mapComplexCoordByKey, nearbyRadius, isRent, geocodeStats]);

  const [globalSearch, setGlobalSearch] = useState('');

  // 조회해둔 거래 내역 안에서 단지 이름을 바로 찾아보는 사이드바 검색 (아실 앱의 단지 검색처럼).
  const [complexSearch, setComplexSearch] = useState('');
  const complexSearchResults = useMemo(() => {
    const q = complexSearch.trim();
    if (!q) return [];
    const seen = new Set();
    const out = [];
    allTxFiltered.forEach((t) => {
      if (!t.apt?.includes(q)) return;
      const key = `${t.regionCode}|${t.dong}|${t.apt}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ key, apt: t.apt, dong: t.dong, regionCode: t.regionCode });
    });
    return out;
  }, [complexSearch, allTxFiltered]);
  const [globalSearchMsg, setGlobalSearchMsg] = useState('');

  const [globalSearchOk, setGlobalSearchOk] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false); // 좁은 화면에서만 보이는 검색 줄
  const [moreOpen, setMoreOpen] = useState(false); // 폰 하단 탭바의 "더보기" 메뉴
  const showSearchMsg = (text, ok = false) => { setGlobalSearchMsg(text); setGlobalSearchOk(ok); };

  // 검색으로 지역을 새로 고르거나 거래유형을 바꾸면, 바뀐 상태가 반영된 "다음 렌더"에서 조회한다.
  // (바로 handleFetch를 부르면 방금 바꾼 거래유형이 아니라 이전 값으로 조회돼버린다.)
  const [pendingSearchFetch, setPendingSearchFetch] = useState(null);
  useEffect(() => {
    if (!pendingSearchFetch) return;
    handleFetch(pendingSearchFetch);
    setPendingSearchFetch(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSearchFetch]);

  // 마지막에 본 지역을 기억했다가 다시 들어오면 바로 불러온다(첫 화면이 비어 보이지 않게). 처음 온 사람에게는
  // 지도 위 안내 카드(MapTab)가 대신 보인다. 방문자마다 큰 지역을 자동 조회하면 국토부 API 한도를 금방 쓰므로
  // 기본 지역을 정해 자동으로 부르지는 않는다.
  const LAST_REGIONS_KEY = 'apt-dashboard-last-regions';
  const restoredRegionsRef = useRef(false);
  const restoreFocusRef = useRef(null); // v230: 기억한 첫 지역 코드 — 구 중심 좌표가 생기면 그곳(줌 13)으로 지도를 옮긴다
  useEffect(() => {
    if (restoredRegionsRef.current) return;
    restoredRegionsRef.current = true;
    try {
      const saved = JSON.parse(window.localStorage.getItem(LAST_REGIONS_KEY) || '[]');
      const codes = Array.isArray(saved) ? saved.filter((c) => typeof c === 'string' && /^\d{5}$/.test(c)).slice(0, 10) : [];
      if (codes.length && selected.length === 0) {
        setSelected(codes); setPendingSearchFetch(codes);
        // v230: 기억한 지역도 단지가 보이는 줌으로 연다(예전엔 멀리 본 지도라 구 색칠만 보였다). 구 중심 좌표(codeToLatLng)는
        // 지도 경계 파일을 받은 뒤에 생기므로, 그때 한 번 옮긴다(아래 restoreFocusRef effect).
        restoreFocusRef.current = codes[0];
      }
      // v230: 단지 중심 — 처음 온 사람은 지역을 고르지 않아도 서울 강남·서초 일대를 단지가 보이는 줌(13)으로 연다.
      // 그러면 화면에 걸친 구(최대 4곳)를 자동으로 불러와 핀과 "현재 화면" 목록이 바로 찬다(v203 주변 구 자동 불러오기).
      else if (!codes.length && selected.length === 0) setFocusLatLng({ lat: 37.4979, lng: 127.0276, zoom: 13, instant: true });
    } catch (e) { /* 저장값이 깨졌거나 저장소를 못 쓰면 무시한다 */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restoredRegionsRef.current) return;
    try { window.localStorage.setItem(LAST_REGIONS_KEY, JSON.stringify(selected)); } catch (e) { /* 저장 실패는 조용히 무시 */ }
  }, [selected]);
  // 헤더 "홈": 고른 지역·조건·열린 창을 모두 처음 상태로 되돌린다. 상태가 여러 곳에 흩어져 있어 하나씩
  // 되돌리는 대신, 기억해 둔 지역을 비우고 페이지를 새로 연다(처음 온 사람과 같은 화면: 지도 + 안내 카드).
  // 매물 기록·즐겨찾기처럼 사용자가 직접 저장한 자료는 건드리지 않는다.
  const goHome = () => {
    try { window.localStorage.setItem(LAST_REGIONS_KEY, '[]'); } catch (e) { /* 저장소를 못 쓰면 새로고침만 한다 */ }
    window.location.assign(window.location.pathname);
  };

  // v229: 단지 이름 검색에서 고른 단지로 가기. 불러온 단지(mapComplexes 항목)면 바로 상세를 열고, 전국 검색 결과
  // ({name, regionCode, dong, jibun, lat, lng})면 그 지역을 조회 목록에 더해 불러온 뒤 실거래 단지와 맞춰(지번 > 이름) 연다.
  // 지도는 카카오가 준 정확한 위치로 가까이(줌 16) 옮긴다.
  const [searchFocus, setSearchFocus] = useState(null); // 'header' | 'mobile' | null — 자동완성 목록을 띄울 입력칸
  const headerSearchRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const suggestHitsRef = useRef({ q: '', rows: [] }); // 마지막 전국 검색 결과(Enter로 첫 단지 가기)
  const [pendingComplex, setPendingComplex] = useState(null); // { target, needFetch, sawLoading }
  const goToComplex = (item) => {
    if (!item) return;
    setSearchFocus(null);
    setMapFocusKeys(null);
    setViewMode('map');
    showSearchMsg('');
    if (item.key && item.apt) {
      const { coord } = complexCoordOf(item.regionCode, item.dong, item.apt);
      if (coord) setFocusLatLng({ lat: coord.lat, lng: coord.lng, zoom: 16 });
      setSelectedApt({ apt: item.apt, dong: item.dong, regionCode: item.regionCode, lat: coord?.lat, lng: coord?.lng });
      return;
    }
    if (!item.regionCode || !Number.isFinite(item.lat)) return;
    setFocusLatLng({ lat: item.lat, lng: item.lng, zoom: 16 });
    const needFetch = !selected.includes(item.regionCode);
    if (needFetch) {
      const codes = [...selected.filter((c) => !RONE_ONLY_EXTRA.some((r) => r.code === c)), item.regionCode].slice(-10);
      setSelected(codes);
      setPendingSearchFetch(codes);
    }
    setPendingComplex({ target: item, needFetch, sawLoading: false });
  };
  useEffect(() => {
    if (!pendingComplex) return;
    const { target } = pendingComplex;
    if (status === 'loading') {
      if (!pendingComplex.sawLoading) setPendingComplex({ ...pendingComplex, sawLoading: true });
      return;
    }
    const regionRows = allTx.filter((t) => t.regionCode === target.regionCode);
    if (pendingComplex.needFetch && !pendingComplex.sawLoading && !regionRows.length) return; // 조회가 아직 시작 전
    // 평형·연식 필터에 걸려 지도 목록에 없는 단지도 찾게, 조회한 거래 전체에서 단지를 모은다.
    const byKey = new Map();
    regionRows.forEach((t) => {
      const key = `${t.regionCode}|${t.dong}|${t.apt}`;
      if (!byKey.has(key)) byKey.set(key, { key, apt: t.apt, dong: t.dong, regionCode: t.regionCode, jibun: t.jibun });
    });
    mapComplexes.forEach((c) => { if (c.regionCode === target.regionCode && !byKey.has(c.key)) byKey.set(c.key, c); });
    const hit = matchSearchedComplex([...byKey.values()], target);
    setPendingComplex(null);
    if (hit) {
      // 카카오가 준 위치를 이 단지의 정확한 위치로 쓴다(서버 저장분이 없을 때만) — 핀도 그 자리로 간다.
      if (geocodeCache[hit.key] === undefined) geocodeCache[hit.key] = { lat: target.lat, lng: target.lng };
      setSelectedApt({ apt: hit.apt, dong: hit.dong, regionCode: hit.regionCode, lat: target.lat, lng: target.lng });
    } else {
      setSelectedApt({ apt: target.name, dong: target.dong, regionCode: target.regionCode, lat: target.lat, lng: target.lng });
      showSearchMsg(`"${target.name}"은(는) 조회 기간의 실거래에서 못 찾았어요.\n기간을 늘리거나, 지도에서 단지 핀을 눌러 보세요.`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingComplex, status, allTx, mapComplexes]);

  // 헤더 검색창: "해운대 84 8억 이하"처럼 지역·면적·가격·거래유형을 한 번에 알아듣는다.
  // 이름이 겹치는 지역(중구·서구 등)은 임의로 고르지 않고 시·도를 되묻는다.
  const handleGlobalSearch = () => {
    const q = globalSearch.trim();
    if (!q) return;
    const p = parseSearchQuery(q);

    if (p.regionAmbiguous) {
      const { name, sidos } = p.regionAmbiguous;
      showSearchMsg(`"${name}"은(는) ${sidos.join('·')}에 있어요.\n시·도를 같이 적어주세요 (예: ${sidos[0]} ${name})`);
      return;
    }

    const hasCondition = p.dealType || p.unitSize || p.maxPriceEok != null;

    // 지역·조건 없이 이름만 적었으면 단지 이름으로 찾는다(v229): 불러온 단지 → 전국 단지 검색 첫 결과.
    if (!p.region && !hasCondition) {
      const localHit = localComplexMatches(mapComplexes, q, 1)[0];
      if (localHit) { goToComplex(localHit); return; }
      const cached = suggestHitsRef.current;
      if (cached.q === q && cached.rows.length) { goToComplex(cached.rows[0]); return; }
      showSearchMsg('단지를 찾는 중…');
      fetch(`/api/complex-search?q=${encodeURIComponent(q)}`)
        .then((res) => res.json())
        .then((json) => {
          const first = Array.isArray(json?.results) ? json.results[0] : null;
          if (first) goToComplex(first);
          else showSearchMsg(json?.error || '이름이 맞는 아파트 단지를 못 찾았어요.\n"해운대 84 8억 이하"처럼 지역과 조건으로도 찾을 수 있어요.');
        })
        .catch(() => showSearchMsg('단지 검색에 실패했어요. 잠시 뒤 다시 시도해주세요.'));
      return;
    }

    const applied = [];
    const notes = [...p.notes, ...p.unsupported];

    let dealChanged = false;
    if (p.dealType) {
      applied.push(p.dealLabel);
      if (p.dealType !== dealType) { setDealTypeSafe(p.dealType); dealChanged = true; }
    }
    if (p.unitSize) { setUnitSizeFilter(p.unitSize.value); applied.push(p.unitSize.label); }
    if (p.maxPriceEok != null) {
      setBudgetSearchOpen(true);
      setBudgetAmount(String(p.maxPriceEok));
      applied.push(`${p.maxPriceEok}억 이하`);
    }
    setMapFocusKeys(null); // "비교 목록만 보기" 상태면 새 조건이 안 보이므로 푼다
    setViewMode('map');

    // setDealTypeSafe가 시세동향 전용 지역을 걷어내므로, 조회할 지역 목록에서도 같이 뺀다.
    const baseSelected = (dealChanged && p.dealType !== 'rone')
      ? selected.filter((c) => !RONE_ONLY_EXTRA.some((r) => r.code === c))
      : selected;
    let fetchCodes = null;
    if (p.region) {
      applied.unshift(p.region.label);
      const newCodes = p.region.codes.filter((c) => !baseSelected.includes(c));
      const first = p.region.codes[0];
      if (codeToLatLng[first]) setFocusLatLng(codeToLatLng[first]);
      if (newCodes.length || dealChanged) fetchCodes = [...baseSelected, ...newCodes];
    } else if (dealChanged && baseSelected.length) {
      fetchCodes = baseSelected;
    } else if (!selected.length) {
      notes.push('조회된 지역이 아직 없어요. 지역도 같이 적어주세요 (예: 해운대 84 8억).');
    }
    if (fetchCodes) { setSelected(fetchCodes); setPendingSearchFetch(fetchCodes); }

    // 남은 말은 단지명으로 본다 — 지금 불러온 데이터 안에서만 찾을 수 있다.
    if (p.complexQuery) {
      const cq = p.complexQuery.replace(/\s+/g, '');
      const hit = mapComplexes.find((c) => c.apt.replace(/\s+/g, '').includes(cq));
      if (hit) {
        const coord = codeToLatLng[hit.regionCode];
        setSelectedApt({ apt: hit.apt, dong: hit.dong, regionCode: hit.regionCode, lat: coord?.lat, lng: coord?.lng });
        applied.push(hit.apt);
      } else {
        notes.push(`"${p.complexQuery}" 단지는 지금 불러온 데이터에 없어요. 지역 조회가 끝난 뒤 다시 검색해보세요.`);
      }
    }

    // 이번 검색에 없던 조건이 이전 검색/사이드바에서 남아 있으면 알려준다 (결과가 비어 보일 때 이유를 알 수 있게).
    const kept = [];
    if (!p.unitSize && unitSizeFilter !== 'all' && UNIT_FILTER_LABELS[unitSizeFilter]) kept.push(UNIT_FILTER_LABELS[unitSizeFilter]);
    if (p.maxPriceEok == null && budgetSearchOpen && budgetAmount) kept.push(`${budgetAmount}억 이하`);

    const lines = [];
    if (applied.length) lines.push(`적용: ${applied.join(' · ')}`);
    lines.push(...notes);
    if (kept.length) lines.push(`유지 중인 조건: ${kept.join(' · ')}`);
    showSearchMsg(lines.join('\n'), applied.length > 0);
  };

  const [compareAKey, setCompareAKey] = useState('');
  const [compareBKey, setCompareBKey] = useState('');
  const [compareCKey, setCompareCKey] = useState('');

  const compareOptions = useMemo(() => {
    const regionOpts = selected.map((code) => ({
      value: `region:${code}`, kind: 'region', code, label: labelFor(code),
    }));
    const seen = new Set();
    const aptOpts = [];
    allTx.forEach((t) => {
      const key = `${t.regionCode}|${t.dong}|${t.apt}`;
      if (seen.has(key)) return;
      seen.add(key);
      aptOpts.push({
        value: `apt:${key}`, kind: 'apt', apt: t.apt, dong: t.dong, regionCode: t.regionCode,
        label: `${t.apt} (${labelFor(t.regionCode)} ${t.dong})`,
      });
    });
    return [...regionOpts, ...aptOpts];
  }, [selected, allTx]);

  const getCompareResult = (key) => {
    const opt = compareOptions.find((o) => o.value === key);
    if (!opt) return { label: null, series: [], changePct: null, latest: null, min: null, max: null, count: 0, avgArea: null };
    const rowsByMonth = [];
    const series = months.map((ym) => {
      let rows;
      if (opt.kind === 'region') {
        rows = rawByRegionMonth[`${opt.code}_${ym}`] || [];
      } else {
        rows = (rawByRegionMonth[`${opt.regionCode}_${ym}`] || [])
          .filter((r) => r.apt === opt.apt && r.dong === opt.dong);
      }
      rowsByMonth.push(...rows);
      const valid = rows
        .map((r) => (isRent ? (r.isJeonse ? r.depositPerPyeong : null) : r.pricePerPyeong))
        .filter((v) => v != null);
      const value = valid.length ? valid.reduce((s, v) => s + v, 0) / valid.length : null;
      return { ym, value };
    });
    const withData = series.filter((s) => s.value != null);
    const first = withData[0];
    const last = withData[withData.length - 1];
    const changePct = first && last && first.value ? ((last.value - first.value) / first.value) * 100 : null;

    const prices = rowsByMonth
      .map((r) => (isRent ? (r.isJeonse ? r.deposit : null) : r.amount))
      .filter((v) => v != null);
    const areas = rowsByMonth.map((r) => r.area).filter((v) => v != null);
    return {
      label: opt.label,
      series,
      changePct,
      latest: last?.value ?? null,
      min: prices.length ? Math.min(...prices) : null,
      max: prices.length ? Math.max(...prices) : null,
      count: rowsByMonth.length,
      avgArea: areas.length ? areas.reduce((s, v) => s + v, 0) / areas.length : null,
    };
  };

  const compareAResult = useMemo(() => getCompareResult(compareAKey), [compareAKey, compareOptions, months, rawByRegionMonth, isRent]);
  const compareBResult = useMemo(() => getCompareResult(compareBKey), [compareBKey, compareOptions, months, rawByRegionMonth, isRent]);
  const compareCResult = useMemo(() => getCompareResult(compareCKey), [compareCKey, compareOptions, months, rawByRegionMonth, isRent]);

  const compareChartData = useMemo(() => {
    return months.map((ym) => {
      const row = { ym: monthLabel(ym) };
      [compareAResult, compareBResult, compareCResult].forEach((r) => {
        if (r.label) row[r.label] = r.series.find((s) => s.ym === ym)?.value ?? null;
      });
      return row;
    });
  }, [months, compareAResult, compareBResult, compareCResult]);

  const compareResultsList = [compareAResult, compareBResult, compareCResult].filter((r) => r.label);
  const compareBarData = compareResultsList.map((r) => ({ name: r.label, 평당가: r.latest ? Math.round(r.latest / 10) / 100 : 0 }));

  const roneChartData = useMemo(() => {
    return roneMonths.map((ym) => {
      const row = { ym: monthLabel(ym) };
      selected.forEach((code) => {
        const point = (roneSeries[code] || []).find((p) => p.ym === ym);
        row[labelFor(code)] = point ? Math.round(point.value) : null;
      });
      return row;
    });
  }, [roneMonths, selected, roneSeries]);

  const roneRanking = useMemo(() => {
    return selected.map((code) => {
      const series = roneSeries[code] || [];
      const first = series[0];
      const last = series[series.length - 1];
      const change = first && last && first.value
        ? ((last.value - first.value) / first.value) * 100
        : null;
      return {
        code, name: labelFor(code), latest: last?.value ?? null, unit: last?.unit, change,
        unsupported: !!roneUnmapped.includes(code),
      };
    }).sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity));
  }, [selected, roneSeries, roneUnmapped]);

  const roneKpis = useMemo(() => {
    const withVal = roneRanking.filter((r) => r.latest != null);
    const avg = withVal.length ? withVal.reduce((s, r) => s + r.latest, 0) / withVal.length : null;
    const rising = roneRanking.filter((r) => r.change != null && r.change > 0).sort((a, b) => b.change - a.change)[0];
    const falling = roneRanking.filter((r) => r.change != null && r.change < 0).sort((a, b) => a.change - b.change)[0];
    return { avg, rising, falling, unit: withVal[0]?.unit };
  }, [roneRanking]);

  const ratioByRegion = useMemo(() => {
    const out = {};
    selected.forEach((code) => {
      out[code] = months.map((ym) => {
        const saleItems = saleRaw[`${code}_${ym}`] || [];
        const jeonseItems = (jeonseRaw[`${code}_${ym}`] || []).filter((r) => r.isJeonse);
        const avgSale = saleItems.length
          ? saleItems.reduce((s, r) => s + r.amount, 0) / saleItems.length
          : null;
        const avgJeonse = jeonseItems.length
          ? jeonseItems.reduce((s, r) => s + r.deposit, 0) / jeonseItems.length
          : null;
        const ratio = avgSale && avgJeonse ? (avgJeonse / avgSale) * 100 : null;
        return { ym, avgSale, avgJeonse, ratio };
      });
    });
    return out;
  }, [selected, months, saleRaw, jeonseRaw]);

  const ratioChartData = useMemo(() => {
    return months.map((ym) => {
      const row = { ym: monthLabel(ym) };
      selected.forEach((code) => {
        const point = (ratioByRegion[code] || []).find((p) => p.ym === ym);
        row[labelFor(code)] = point?.ratio != null ? Math.round(point.ratio * 10) / 10 : null;
      });
      return row;
    });
  }, [months, selected, ratioByRegion]);

  const ratioRanking = useMemo(() => {
    return selected.map((code) => {
      const series = ratioByRegion[code] || [];
      const withData = series.filter((p) => p.ratio != null);
      const last = withData[withData.length - 1];
      return {
        code, name: labelFor(code),
        avgSale: last?.avgSale ?? null, avgJeonse: last?.avgJeonse ?? null, ratio: last?.ratio ?? null,
      };
    }).sort((a, b) => (b.ratio ?? -Infinity) - (a.ratio ?? -Infinity));
  }, [selected, ratioByRegion]);

  const ratioKpis = useMemo(() => {
    const withRatio = ratioRanking.filter((r) => r.ratio != null);
    const avg = withRatio.length ? withRatio.reduce((s, r) => s + r.ratio, 0) / withRatio.length : null;
    const highest = withRatio[0];
    const lowest = withRatio[withRatio.length - 1];
    return { avg, highest, lowest };
  }, [ratioRanking]);

  const unitLabel = isRent ? '전세보증금 평당가' : '매매가 평당가';

  const mapValueFor = (code) => {
    if (isRone) return roneRanking.find((r) => r.code === code)?.latest ?? null;
    if (isRatio) return ratioRanking.find((r) => r.code === code)?.ratio ?? null;
    if (changeMode) return regionChangeIndex?.get(code)?.pct ?? null; // 표본이 모자라면 null → 회색
    if (signalMode) return regionSignalIndex?.get(code)?.idx ?? null; // v235: 신호 번호(1~6), 표본 부족이면 회색
    if (gapMode) return regionGapIndex?.get(code)?.gap ?? null; // 34평 매매·전세 각 2건 미만이면 회색
    if (mapColorMode === 'volume') {
      let count = 0;
      months.forEach((ym) => { count += (rawByRegionMonth[`${code}_${ym}`] || []).length; });
      return count || null;
    }
    const targetMonth = timelineMonth || months[months.length - 1];
    const items = rawByRegionMonth[`${code}_${targetMonth}`] || [];
    const valid = items.map((r) => r.pricePerPyeong).filter(Boolean);
    return valid.length ? valid.reduce((s, v) => s + v, 0) / valid.length : null;
  };

  const [mapColorMode, setMapColorMode] = useState('price'); // 'price' | 'volume' | 'change' | 'volchange'
  const [dongLayerOn, setDongLayerOn] = useState(true);
  // 'change'=평균 평당가 변화 / 'volchange'=거래 건수 변화(둘 다 조회 기간 앞 절반 → 뒤 절반). 아니면 null.
  const changeMode = mapColorMode === 'change' ? 'avg' : mapColorMode === 'volchange' ? 'count' : null;
  // "가격변동" 색칠 모드: 조회 기간의 앞 절반 → 뒤 절반 평균 평당가 변화율. 이 모드일 때만 계산한다.
  const changeValueOf = (t) => (isRent ? (t.isJeonse ? t.depositPerPyeong : null) : t.pricePerPyeong);
  const changeYmOf = (t) => Number(t.year) * 100 + Number(t.month);
  // v236: 지도 색칠(가격변동·거래량변동·시장 신호·동 가격)은 고른 지역 + 지도가 자동으로 불러온 주변 구 거래를 함께 쓴다.
  // 예전엔 고른 지역(allTx)만 써서, 지역을 고르지 않은 첫 화면에서는 색칠이 모두 회색이었다. 두 목록은 겹치지 않는다(browseTx가 고른 구를 뺀다).
  const mapTx = useMemo(() => (browseTx.length ? [...allTx, ...browseTx] : allTx), [allTx, browseTx]);
  // v267: 지도 탭 왼쪽 "이 지역 최근 실거래"(디스코·부동산플래닛 참고) — 지금 화면 안 단지들의 거래를 계약일 최신순으로.
  // 제목은 화면 안 단지가 가장 많은 동 이름. 계약 7일 이내는 NEW, 최근 일일 신고의 신고가 단지는 🔺.
  // v269: 왼쪽 목록은 "최근 실거래 보기"를 눌렀을 때만 계산한다(기본 접힘). 거래는 단지 키별로 한 번 묶어 두고 화면 안 단지 것만 꺼낸다.
  const [recentOpen, setRecentOpen] = useState(false);
  const txByKey = useMemo(() => {
    if (!recentOpen) return null;
    const m = new Map();
    mapTx.forEach((t) => {
      const key = `${t.regionCode}|${t.dong}|${t.apt}`;
      if (!m.has(key)) m.set(key, []);
      m.get(key).push(t);
    });
    return m;
  }, [recentOpen, mapTx]);
  const viewRecent = useMemo(() => {
    const keys = mapPanelList?.keys;
    if (viewMode !== 'map' || !recentOpen || !txByKey || !keys || !keys.size) return null;
    const rows = [];
    const dongCount = new Map();
    keys.forEach((key) => (txByKey.get(key) || []).forEach((t) => {
      const price = isRent ? t.deposit : t.amount;
      if (!Number.isFinite(price) || price <= 0) return;
      const d8 = `${t.year}${String(t.month).padStart(2, '0')}${String(t.day ?? 1).padStart(2, '0')}`;
      rows.push({ key, apt: t.apt, dong: t.dong, regionCode: t.regionCode, area: t.area, floor: t.floor, d8, price, rent: isRent ? (t.monthlyRent || 0) : 0, high: !isRent && Boolean(dailyHighMap?.get(key)), ppp: isRent ? t.depositPerPyeong : t.pricePerPyeong });
      const dk = `${t.regionCode}|${t.dong}`;
      dongCount.set(dk, (dongCount.get(dk) || 0) + 1);
    }));
    let top = null;
    dongCount.forEach((n, dk) => { if (!top || n > top.n) top = { dk, n }; });
    const [rc, dongName] = top ? top.dk.split('|') : ['', ''];
    rows.sort((a, b) => (b.d8 > a.d8 ? 1 : b.d8 < a.d8 ? -1 : b.price - a.price));
    const now = new Date();
    const cut = new Date(now.getTime() - 7 * 86400000);
    const cut8 = `${cut.getFullYear()}${String(cut.getMonth() + 1).padStart(2, '0')}${String(cut.getDate()).padStart(2, '0')}`;
    // v267: 머리 요약 — 최근 3개월(계약일) 거래 수·평균 평당가, 그 전 3개월 대비 평당가 변화(양쪽 5건 이상일 때만)
    const dayStr = (ms) => { const d = new Date(ms); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
    const c3 = dayStr(now.getTime() - 91 * 86400000);
    const c6 = dayStr(now.getTime() - 182 * 86400000);
    const avg = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
    const recentP = rows.filter((r) => r.d8 >= c3 && Number.isFinite(r.ppp)).map((r) => r.ppp);
    const prevP = rows.filter((r) => r.d8 >= c6 && r.d8 < c3 && Number.isFinite(r.ppp)).map((r) => r.ppp);
    const a3 = avg(recentP);
    const a6 = avg(prevP);
    const stats = {
      n3: rows.filter((r) => r.d8 >= c3).length,
      avg3: a3,
      change: recentP.length >= 5 && prevP.length >= 5 && a6 ? ((a3 - a6) / a6) * 100 : null,
    };
    return {
      title: top ? `${labelFor(rc)} ${dongName}${dongCount.size > 1 ? ' 일대' : ''}` : '',
      total: rows.length, complexes: keys.size, isRent, newCut: cut8, rows: rows.slice(0, 300), stats,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, recentOpen, txByKey, mapPanelList, isRent, dailyHighMap]);
  // v379: 화면에 보이는 수도권 밖 구·시·군의 최근 일일 신고(아파트 매매). 새 거래를 먼저 그리고, 신고가(3년 비교, 처음엔 몇 초)는 한 곳씩 뒤에 붙인다.
  const localLoading = useRef(new Set());
  useEffect(() => {
    if (viewMode !== 'map' || isRent || isSilv || propertyType !== 'apt') return;
    const codes = localToLoad(mapPanelList?.keys, localDaily).filter((c) => !localLoading.current.has(c));
    if (!codes.length) return;
    codes.forEach((c) => localLoading.current.add(c));
    const ask = (q) => fetch(`/api/daily-local?${q}`).then((r) => r.json()).then((j) => (j?.ok ? j : null)).catch(() => null);
    (async () => {
      const got = await Promise.all(codes.map((c) => ask(`code=${c}`)));
      const pack = (j, highs) => ({ date: j?.date || '', trades: j?.trades || [], highs, byRegion: (j?.byRegion || []).map((r) => ({ ...r, h: highs.length })) });
      setLocalDaily((p) => ({ ...p, ...Object.fromEntries(codes.map((c, i) => [c, pack(got[i], [])])) }));
      for (let i = 0; i < codes.length; i += 1) {
        if (got[i]?.trades?.length) {
          const h = await ask(`code=${codes[i]}&date=${got[i].date}&highs=1`); // eslint-disable-line no-await-in-loop
          if (h?.highs?.length) setLocalDaily((p) => ({ ...p, [codes[i]]: pack(got[i], h.highs) }));
        }
      }
    })();
  }, [viewMode, isRent, isSilv, propertyType, mapPanelList, localDaily]);
  // v268: 지도 위 "신규 실거래" 알약 — 지금 화면 안 단지들이 속한 구·시의 최근 일일 신고 건수(매매일 때만)
  const dailyPill = useMemo(() => {
    const keys = mapPanelList?.keys;
    if (viewMode !== 'map' || isRent || !keys || !keys.size || !dailyHighs?.byRegion?.length) return null;
    const codes = new Set([...keys].map((k) => k.split('|')[0]));
    let n = 0; let h = 0;
    dailyHighs.byRegion.forEach((g) => { if (codes.has(String(g.code))) { n += g.n || 0; h += g.h || 0; } });
    if (!n) return null;
    const d = latestDate(dailyHighs, codes);
    return {
      n, h, codes: [...codes].sort().join(','),
      label: codes.size === 1 ? labelFor([...codes][0]) : `화면 속 ${codes.size}개 구·시`,
      dateLabel: d.length === 8 ? `${Number(d.slice(4, 6))}/${Number(d.slice(6, 8))} 공개` : '최근',
      // v299: 지도를 떠나지 않고 왼쪽 패널에 그 거래 목록(전체 리포트는 목록 안 버튼으로)
      onClick: () => { setDailyListCodes([...codes].sort().join(',')); setPanelOpen(true); },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, isRent, mapPanelList, dailyHighs]);
  // v299: 알약을 누를 때의 구·시(그 뒤 지도를 옮겨도 목록은 그대로, 닫으면 null)
  const [dailyListCodes, setDailyListCodes] = useState(null);
  const dailyList = useMemo(() => {
    if (!dailyListCodes || viewMode !== 'map' || !dailyHighs?.all?.length) return null;
    const codes = new Set(dailyListCodes.split(','));
    const rows = dailyHighs.all.filter((t) => codes.has(String(t.c))).map((t) => ({
      key: `${t.c}|${t.g}|${t.a}`, apt: t.a, dong: t.g, regionCode: t.c, area: t.ar, floor: t.f,
      d8: `${t.y}${String(t.m).padStart(2, '0')}${String(t.d).padStart(2, '0')}`, price: t.p, high: t.high, pm: t.pm,
    }));
    // v300: 여러 구·시면 제목에 이름(3곳까지), 목록 위에 구·시 고르기 알약(건수 많은 순)
    const byCode = new Map();
    rows.forEach((r) => byCode.set(String(r.regionCode), (byCode.get(String(r.regionCode)) || 0) + 1));
    const regions = [...byCode.entries()].sort((a, b) => b[1] - a[1]).map(([code, n]) => ({ code, n, label: labelFor(code) }));
    const names = regions.map((g) => g.label);
    const d = latestDate(dailyHighs, regions.map((g) => g.code));
    return {
      rows, total: rows.length, highs: rows.filter((r) => r.high).length, regions,
      title: names.length <= 1 ? (names[0] || labelFor([...codes][0])) : names.length <= 3 ? names.join('·') : `${names[0]} 외 ${names.length - 1}곳`,
      dateLabel: d.length === 8 ? `${Number(d.slice(4, 6))}/${Number(d.slice(6, 8))}` : '최근',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyListCodes, viewMode, dailyHighs]);
  // 최근 본 단지·관심 단지·새로 공개된 실거래(v299)를 누르면 — 그 단지로 지도 이동 + 상세 열기
  const pickRecentView = (r) => {
    setSearchRegion(null);
    if (Number.isFinite(r.lat) && Number.isFinite(r.lng)) setFocusLatLng({ lat: r.lat, lng: r.lng, zoom: 16 });
    else {
      // v289: 좌표 없이 저장된 단지(공유 링크로 열고 ⭐한 경우 등)는 서버 저장 좌표로 이동
      const gk = `${r.regionCode}|${r.dong || ''}|${r.apt}`;
      fetchServerGeocodeCache([gk]).then((hits) => {
        const co = hits?.[gk];
        if (co && Number.isFinite(co.lat)) setFocusLatLng({ lat: co.lat, lng: co.lng, zoom: 16 });
      }).catch(() => {});
    }
    setSelectedApt({ apt: r.apt, dong: r.dong, regionCode: r.regionCode, lat: r.lat ?? undefined, lng: r.lng ?? undefined });
    if (typeof window !== 'undefined' && window.innerWidth <= 720) setPanelOpen(false);
  };
  // v237: 거래 건수를 비교할 때(거래량변동·시장 신호)는 신고 기한(30일)이 안 지난 최근 달을 뺀다 — 덜 잡힌 달 때문에 거래량이 일괄 감소로 보였다.
  const completeYm = lastCompleteYm();
  const regionChangeIndex = useMemo(() => {
    if (!changeMode) return null;
    // 거래량은 분모가 되는 앞 기간이 5건 이상일 때만 계산한다(적은 건수의 %는 크게 부풀려진다).
    return buildChangeIndex(mapTx, {
      keyOf: (t) => t.regionCode || null, valueOf: changeValueOf, ymOf: changeYmOf,
      minPerHalf: changeMode === 'count' ? 5 : 3, mode: changeMode, maxYm: changeMode === 'count' ? completeYm : null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapTx, isRent, changeMode]);
  const dongChangeIndex = useMemo(() => {
    if (!changeMode || !dongLayerOn) return null;
    return buildChangeIndex(mapTx, {
      keyOf: (t) => (t.regionCode && t.dong ? `${t.regionCode}|${normalizeDongName(t.dong)}` : null),
      valueOf: changeValueOf, ymOf: changeYmOf, minPerHalf: 3, mode: changeMode, maxYm: changeMode === 'count' ? completeYm : null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapTx, isRent, changeMode, dongLayerOn]);

  // v235: "시장 신호" 색칠 — 가격변동(앞→뒤 평균 평당가, 기간별 3건+)과 거래량변동(앞 기간 구 5건+/동 3건+)을 함께 보고 6가지로(lib/market-signal.js).
  const signalMode = mapColorMode === 'signal';
  const regionSignalIndex = useMemo(() => {
    if (!signalMode) return null;
    const keyOf = (t) => t.regionCode || null;
    const p = buildChangeIndex(mapTx, { keyOf, valueOf: changeValueOf, ymOf: changeYmOf, minPerHalf: 3, mode: 'avg', maxYm: completeYm });
    const v = buildChangeIndex(mapTx, { keyOf, valueOf: changeValueOf, ymOf: changeYmOf, minPerHalf: 5, mode: 'count', maxYm: completeYm });
    return combineSignals(p, v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapTx, isRent, signalMode]);
  const dongSignalIndex = useMemo(() => {
    if (!signalMode || !dongLayerOn) return null;
    const keyOf = (t) => (t.regionCode && t.dong ? `${t.regionCode}|${normalizeDongName(t.dong)}` : null);
    const p = buildChangeIndex(mapTx, { keyOf, valueOf: changeValueOf, ymOf: changeYmOf, minPerHalf: 3, mode: 'avg', maxYm: completeYm });
    const v = buildChangeIndex(mapTx, { keyOf, valueOf: changeValueOf, ymOf: changeYmOf, minPerHalf: 3, mode: 'count', maxYm: completeYm });
    return combineSignals(p, v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapTx, isRent, signalMode, dongLayerOn]);

  // "34평 갭" 색칠 모드(v199, 아파트 매매일 때만): 구·동별 34평 매매 중간값 − 전세 중간값. 매매 모드에선 전세 거래가 없으므로
  // 이 모드를 켰을 때만 같은 지역·기간의 전월세를 따로 받는다(서버가 저장해 둔 값이라 가볍다).
  const gapMode = mapColorMode === 'gap' && dealType === 'trade' && propertyType !== 'offi';
  useEffect(() => {
    if (mapColorMode === 'gap' && !gapMode) setMapColorMode('price');
  }, [mapColorMode, gapMode]);
  const [gapRentRaw, setGapRentRaw] = useState(null); // { key, data }
  // v200: 지도 오른쪽 패널 "34평 갭 순위" 탭을 열었을 때도 같은 전월세가 필요하다(MapTab이 켜고 끈다).
  const [gapListOn, setGapListOn] = useState(false);
  const gapNeeded = (gapMode || gapListOn) && dealType === 'trade' && propertyType !== 'offi';
  const gapRentKey = gapNeeded && months.length ? `${selected.join(',')}|${months[0]}|${months[months.length - 1]}` : null;
  useEffect(() => {
    if (!gapRentKey || gapRentRaw?.key === gapRentKey) return undefined;
    let cancelled = false;
    fetch(`/api/rents?codes=${selected.join(',')}&start=${months[0]}&end=${months[months.length - 1]}`)
      .then((res) => res.json())
      .then((json) => { if (!cancelled) setGapRentRaw({ key: gapRentKey, data: json?.data || {} }); })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gapRentKey]);
  const gapRentRows = useMemo(() => {
    if (!gapNeeded || !gapRentRaw || gapRentRaw.key !== gapRentKey) return null;
    const all = [];
    selected.forEach((code) => expandRegionCode(code).forEach((mc) => months.forEach((ym) => {
      (gapRentRaw.data[`${mc}_${ym}`] || []).forEach((r) => all.push({ ...r, regionCode: mc }));
    })));
    return all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gapNeeded, gapRentRaw, gapRentKey]);
  const regionGapIndex = useMemo(
    () => (gapMode && gapRentRows ? gapIndex(allTx, gapRentRows, (t) => t.regionCode || null) : null),
    [gapMode, allTx, gapRentRows],
  );
  // v200: 단지별 34평 갭을 작은 순으로(매매·전세 각 2건 이상인 단지만). 오른쪽 패널 "34평 갭 순위" 탭에서 쓴다.
  const complexGapList = useMemo(() => {
    if (!gapListOn || !gapRentRows) return null;
    const keyOf = (t) => (t.regionCode && t.dong && t.apt ? `${t.regionCode}|${t.dong}|${t.apt}` : null);
    const idx = gapIndex(allTx, gapRentRows, keyOf);
    const builtByKey = new Map(); // v201: 순위 조건(준공 연식)용 — 매매 행의 건축년도
    allTx.forEach((t) => { const k = keyOf(t); const y = Number(t.buildYear); if (k && y > 0 && !builtByKey.has(k)) builtByKey.set(k, y); });
    return [...idx.entries()]
      .map(([key, g]) => { const [regionCode, dong, apt] = key.split('|'); return { key, regionCode, dong, apt, buildYear: builtByKey.get(key) || null, ...g }; })
      .sort((a, b) => a.gap - b.gap);
  }, [gapListOn, allTx, gapRentRows]);
  // v204: 갭 순위 단지마다 가장 가까운 지하철역. 동 중심점은 수백 m 틀릴 수 있어서, 순위에 오른 단지는
  // 서버에 저장된 정확한 좌표를 먼저 한 번에 물어본다(받으면 geoTick으로 다시 계산). 정확한 좌표가 없으면 동 중심 기준.
  // 조건(연식·건수·역 거리)으로 거른 뒤에도 정확한 좌표가 있도록 앞쪽 150개까지 묻는다.
  const [geoTick, setGeoTick] = useState(0);
  useEffect(() => {
    if (!complexGapList) return undefined;
    const keys = complexGapList.slice(0, 150).map((g) => g.key).filter((k) => geocodeCache[k] === undefined);
    if (!keys.length) return undefined;
    let cancelled = false;
    fetchServerGeocodeCache(keys).then((hits) => {
      if (cancelled) return;
      const entries = Object.entries(hits || {});
      entries.forEach(([k, coord]) => { geocodeCache[k] = coord; });
      if (entries.length) setGeoTick((n) => n + 1);
    });
    return () => { cancelled = true; };
  }, [complexGapList]);
  const complexGapRows = useMemo(() => {
    if (!complexGapList) return null;
    return complexGapList.map((g) => {
      const m = mapComplexCoordByKey.get(g.key);
      // mapComplexes에는 좌표가 없을 때가 많다(동 중심점은 지도 컴포넌트가 붙임) → 동 중심점을 직접 찾는다.
      const approx = m && m.lat != null && m.lng != null ? { lat: m.lat, lng: m.lng } : findDongCentroid(g.regionCode, g.dong);
      const { coord, source } = resolveMarkerCoord(approx, geocodeCache[g.key]);
      const st = coord ? nearestStation(coord.lat, coord.lng) : null;
      return { ...g, stationName: st?.name || null, stationLine: st?.line || null, stationM: st ? st.distanceM : null, stationExact: source === 'exact' };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complexGapList, mapComplexCoordByKey, geoTick, geocodeStats, dongCentroids]);

  // v225: 전고점 대비(아실의 "최고가 대비"). 오른쪽 패널 "전고점 대비" 탭을 열면(MapTab이 setPeakListOn) 선택 지역
  // (시·도 전체 제외, 최대 3곳)의 최근 8년 아파트 매매를 12개월씩 나눠 받는다 — 한 번에 받으면 응답이 너무 커진다.
  // 국토부 응답은 서버가 저장해 두므로 처음만 느리고(구당 수십 초) 다음부터는 빠르다. 계산은 lib/peak-drop.js.
  const PEAK_YEARS = 8;
  const [peakListOn, setPeakListOn] = useState(false);
  const [peakRaw, setPeakRaw] = useState(null); // { key, rows(null=받는 중), done, total, failed }
  const peakCodes = useMemo(() => selected.filter((c) => !isSidoAggregate(c)).slice(0, 3), [selected]);
  const peakKey = peakListOn && dealType === 'trade' && propertyType !== 'offi' && peakCodes.length
    ? `${peakCodes.join(',')}|${ymNow()}` : null;
  useEffect(() => {
    if (!peakKey || peakRaw?.key === peakKey) return undefined;
    let cancelled = false;
    const end = ymNow();
    const tasks = [];
    peakCodes.forEach((code) => {
      for (let i = 0; i < PEAK_YEARS; i += 1) tasks.push({ code, s: ymShift(end, -(i * 12 + 11)), e: ymShift(end, -(i * 12)) });
    });
    const rows = [];
    let done = 0;
    let failed = 0;
    setPeakRaw({ key: peakKey, rows: null, done: 0, total: tasks.length, failed: 0 });
    const runOne = async (t) => {
      try {
        const json = await (await fetch(`/api/trades?codes=${t.code}&start=${t.s}&end=${t.e}`)).json();
        (json?.months || []).forEach((ym) => (json?.data?.[`${t.code}_${ym}`] || []).forEach((r) => rows.push({ ...r, regionCode: t.code })));
        if (json?.error) failed += 1;
      } catch (e) {
        failed += 1;
      }
      done += 1;
      if (!cancelled) setPeakRaw((p) => (p && p.key === peakKey ? { ...p, done, failed } : p));
    };
    (async () => {
      const queue = [...tasks];
      await Promise.all([0, 1, 2].map(async () => {
        while (queue.length && !cancelled) {
          // eslint-disable-next-line no-await-in-loop
          await runOne(queue.shift());
        }
      }));
      if (!cancelled) setPeakRaw({ key: peakKey, rows, done, total: tasks.length, failed });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peakKey]);
  // 최근 12개월 안에 거래가 있는 단지·평형만(그보다 오래된 거래만 있으면 "지금"과 비교할 수 없다). 6개월은 패널에서 거른다.
  const peakDropList = useMemo(() => {
    if (!peakKey || !peakRaw || peakRaw.key !== peakKey || !peakRaw.rows) return null;
    const builtByKey = new Map();
    peakRaw.rows.forEach((t) => {
      const k = `${t.regionCode}|${t.dong}|${t.apt}`;
      const y = Number(t.buildYear);
      if (y > 0 && !builtByKey.has(k)) builtByKey.set(k, y);
    });
    return peakDropRows(peakRaw.rows, { recentFromYm: Number(ymShift(ymNow(), -11)) })
      .map((r) => ({ ...r, buildYear: builtByKey.get(r.key) || null }));
  }, [peakKey, peakRaw]);
  const peakProgress = peakKey && peakRaw && peakRaw.key === peakKey
    ? { done: peakRaw.done, total: peakRaw.total, failed: peakRaw.failed, ready: !!peakRaw.rows, years: PEAK_YEARS, regions: peakCodes.length }
    : null;
  const dongGapIndex = useMemo(
    () => (gapMode && gapRentRows && dongLayerOn
      ? gapIndex(allTx, gapRentRows, (t) => (t.regionCode && t.dong ? `${t.regionCode}|${normalizeDongName(t.dong)}` : null))
      : null),
    [gapMode, allTx, gapRentRows, dongLayerOn],
  );
  const gapNote = (g) => (g ? `34평 매매 ${fmtWon(g.sale)} − 전세 ${fmtWon(g.jeonse)} (매매 ${g.nSale}·전세 ${g.nJeonse}건)` : '');

  const [ladderBaseline, setLadderBaseline] = useState(null);
  const [timelineMonth, setTimelineMonth] = useState(null); // null = 최신, 아니면 특정 'YYYYMM'
  const [tradeUpCurrentPrice, setTradeUpCurrentPrice] = useState('');
  const [tradeUpLoanBalance, setTradeUpLoanBalance] = useState('');
  const [tradeUpTargetPrice, setTradeUpTargetPrice] = useState('');
  const [sidebarDrillSido, setSidebarDrillSido] = useState(null);
  const [regionSearch, setRegionSearch] = useState('');
  const sidebarHits = useMemo(() => searchRegions(REGION_GROUPS, SIDO_AGGREGATES, regionSearch, 8), [regionSearch]);
  const [focusLatLng, setFocusLatLng] = useState(null);

  const codeToLatLng = useMemo(() => {
    if (!mapFeatures) return {};
    const map = {};
    mapFeatures.forEach((f) => {
      const geomType = f.feature.geometry.type;
      const ring = geomType === 'Polygon'
        ? f.feature.geometry.coordinates[0]
        : f.feature.geometry.coordinates[0][0];
      let sx = 0;
      let sy = 0;
      ring.forEach(([x, y]) => { sx += x; sy += y; });
      const lat = sy / ring.length;
      const lng = sx / ring.length;
      (f.codes || []).forEach((c) => { map[c] = { lat, lng }; });
    });
    return map;
  }, [mapFeatures]);

  // v238: 지도 탭 검색에서 고른 지역 — 지도를 그곳으로 옮기고, 왼쪽에 그 지역 요약(불러온 거래 기준)을 보여준다.
  const [searchRegion, setSearchRegion] = useState(null); // { code, label, kind }
  const regionLatLngOf = (code) => {
    const members = expandRegionCode(code).map((c) => codeToLatLng[c]).filter(Boolean);
    if (codeToLatLng[code]) return codeToLatLng[code];
    if (members.length) return { lat: members.reduce((s, p) => s + p.lat, 0) / members.length, lng: members.reduce((s, p) => s + p.lng, 0) / members.length };
    // 새로 생긴 구(예: 화성시 동탄구 41597)는 경계 자료에 없을 수 있어 같은 시(앞 4자리)로 대신한다.
    const sib = Object.keys(codeToLatLng).find((c) => c.slice(0, 4) === String(code).slice(0, 4));
    return sib ? codeToLatLng[sib] : null;
  };
  const pickSearchRegion = (r) => {
    setSearchRegion(r);
    setSelectedApt(null);
    const ll = regionLatLngOf(r.code);
    if (ll) setFocusLatLng({ lat: ll.lat, lng: ll.lng, zoom: r.kind === 'sido' ? 10 : 13 });
  };
  const pickSearchDong = (d) => {
    setSelectedApt(null);
    setSearchRegion({ code: d.regionCode, label: `${labelFor(d.regionCode)} ${d.dong}`, kind: 'dong', dong: d.dong });
    // v240: 전국 동 검색(카카오 주소) 결과는 좌표가 같이 온다 — 동 경계를 아직 안 받은 지역도 바로 그 동으로
    const exact = Number.isFinite(d.lat) && Number.isFinite(d.lng) ? { lat: d.lat, lng: d.lng } : null;
    const c = exact || findDongCentroid(d.regionCode, d.dong) || regionLatLngOf(d.regionCode);
    if (c) setFocusLatLng({ lat: c.lat, lng: c.lng, zoom: 15 });
  };
  const searchRegionSummary = useMemo(() => {
    if (!searchRegion) return null;
    const codes = new Set(expandRegionCode(searchRegion.code));
    // v240: 읍·면을 고르면 그 아래 리까지("봉담읍" → 실거래 "봉담읍 와우리"·"봉담읍 상리")
    const wantDong = searchRegion.dong ? normalizeDongName(searchRegion.dong) : '';
    const inArea = (x) => {
      if (!codes.has(x.regionCode)) return false;
      if (!wantDong) return true;
      const d = normalizeDongName(x.dong);
      return d === wantDong || d.startsWith(`${wantDong} `);
    };
    const rows = mapTx.filter(inArea);
    const valueOf = (t) => (isRent ? (t.isJeonse ? t.depositPerPyeong : null) : t.pricePerPyeong);
    const vals = rows.map(valueOf).filter((v) => Number.isFinite(v) && v > 0);
    // v239: 가격 흐름도 시장 신호와 같은 달(신고가 끝난 달까지)로 — 두 숫자가 어긋나 보이지 않게
    const ch = rows.length ? buildChangeIndex(rows, { keyOf: () => 'all', valueOf, ymOf: changeYmOf, minPerHalf: 3, mode: 'avg', maxYm: completeYm }).get('all') : null;
    // v239: 시장 신호(지도 "시장 신호" 색칠과 같은 기준 — 신고가 끝난 달까지, 가격 3건+·거래 앞 기간 구 5건+/동 3건+).
    const sig = rows.length ? combineSignals(
      buildChangeIndex(rows, { keyOf: () => 'all', valueOf, ymOf: changeYmOf, minPerHalf: 3, mode: 'avg', maxYm: completeYm }),
      buildChangeIndex(rows, { keyOf: () => 'all', valueOf, ymOf: changeYmOf, minPerHalf: searchRegion.dong ? 3 : 5, mode: 'count', maxYm: completeYm }),
    ).get('all') : null;
    return {
      signal: sig ? { label: sig.signal.label, color: sig.signal.color, desc: sig.signal.desc, note: signalNote(sig) } : null,
      label: searchRegion.label,
      count: rows.length,
      complexes: mapComplexes.filter(inArea).length,
      avgPyeong: vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null,
      changeText: ch ? `${ch.pct > 0 ? '+' : ''}${ch.pct.toFixed(1)}%` : null,
      periodLabel: `최근 ${new Set(rows.map(changeYmOf)).size}개월`, // 지역을 안 고르면 months가 비어 있어 거래가 있는 달 수로
      note: rows.length
        ? `${isRent ? '전세 보증금' : '매매'} 기준 · 가격 흐름·시장 신호는 신고가 끝난 달(${Math.floor(completeYm / 100)}.${String(completeYm % 100).padStart(2, '0')})까지 앞 절반 → 뒤 절반 평균 평당가 비교(거래된 단지 구성에 따라 달라질 수 있어요).`
        : '',
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchRegion, mapTx, mapComplexes, isRent, months]);
  useEffect(() => {
    const code = restoreFocusRef.current;
    if (!code || !codeToLatLng[code]) return;
    restoreFocusRef.current = null;
    // v232: 첫 화면 이동은 애니메이션 없이(instant) — 부드럽게 확대하는 도중 창 크기가 바뀌면 줌 11에서 멈췄다.
    setFocusLatLng({ ...codeToLatLng[code], zoom: 13, instant: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeToLatLng]);

  // v232: 지도 단계별 말풍선(아실처럼). 시·도·시군구는 한국부동산원 평균매매가격(지도 탭을 처음 열 때 한 번 받음),
  // 동은 불러온 실거래(고른 지역 + 주변 구)의 평균 평당가. 어떤 단계를 보일지는 지도 컴포넌트가 줌으로 정한다.
  const [regionPrices, setRegionPrices] = useState(null); // { ym, items }
  useEffect(() => {
    if (viewMode !== 'map' || regionPrices) return undefined;
    let cancelled = false;
    fetch('/api/region-prices')
      .then((res) => res.json())
      .then((json) => { if (!cancelled && json?.items) setRegionPrices({ ym: json.ym, items: json.items }); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [viewMode, regionPrices]);
  // v269: 사용자 요청 "지도가 느리다, 시황 정보는 안 나오게" → 지도 위 시세 말풍선·지역 색칠은 기본으로 끈다(지도 도구줄 "📊 시세"로 켜기, 이 브라우저에 기억).
  //       끄면 말풍선 계산(불러온 거래 전체를 동별로 묶음)도 하지 않는다.
  const [marketLayerOn, setMarketLayerOn] = useState(false);
  useEffect(() => {
    try { if (window.localStorage.getItem('apt-dashboard-market-layer') === '1') setMarketLayerOn(true); } catch (e) { /* 기본 꺼짐 */ }
  }, []);
  const toggleMarketLayer = () => setMarketLayerOn((v) => {
    try { window.localStorage.setItem('apt-dashboard-market-layer', v ? '0' : '1'); } catch (e) { /* 무시 */ }
    return !v;
  });
  const areaBubbles = useMemo(() => (marketLayerOn ? {
    sido: sidoBubbles(regionPrices?.items, codeToLatLng),
    sgg: sggBubbles(mapFeatures, regionPrices?.items, codeToLatLng),
    dong: dongBubbles([...allTx, ...browseTx], findDongCentroid, isRent),
    ym: regionPrices?.ym || '',
  } : null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [marketLayerOn, regionPrices, codeToLatLng, mapFeatures, allTx, browseTx, dongCentroids, isRent]);
  // v239: 지역 요약 카드 = 불러온 거래 요약 + 한국부동산원 평균 매매가격(시·도/시군구, 동이면 그 구 값). 세종처럼 전체 코드가 없으면 하나뿐인 지역 값.
  const searchRegionCard = useMemo(() => {
    if (!searchRegionSummary) return null;
    const items = regionPrices?.items;
    let it = items?.[searchRegion?.code] || null;
    if (!it && items && searchRegion) {
      const members = expandRegionCode(searchRegion.code);
      if (members.length === 1) it = items[members[0]] || null;
    }
    const ym = it?.ym || regionPrices?.ym || '';
    return {
      ...searchRegionSummary,
      rone: it ? {
        value: it.v,
        change: it.prev ? ((it.v - it.prev) / it.prev) * 100 : null,
        ym: ym ? `${String(ym).slice(0, 4)}.${String(ym).slice(4, 6)}` : '',
        ofGu: searchRegion?.kind === 'dong',
      } : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchRegionSummary, regionPrices, searchRegion]);

  const mapDisplayFeatures = useMemo(() => {
    if (!mapFeatures) return null;
    return mapFeatures.map((f) => ({ feature: f.feature, name: f.name, code: (f.codes && f.codes[0]) || undefined, codes: f.codes || [] }));
  }, [mapFeatures]);

  const mapValues = useMemo(() => {
    if (!mapDisplayFeatures) return null;
    return mapDisplayFeatures.map((f) => {
      const codes = f.codes || [];
      const activeCodes = codes.filter((c) => selected.includes(c));
      const candidateCodes = activeCodes.length ? activeCodes : codes;
      const vals = candidateCodes.map((c) => mapValueFor(c)).filter((v) => v != null);
      if (signalMode) return vals.length ? vals[0] : null; // 신호 번호는 평균내면 뜻이 없어 첫 값
      return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapDisplayFeatures, selected, rawByRegionMonth, months, roneRanking, ratioRanking, dealType, mapColorMode, timelineMonth, regionChangeIndex, regionGapIndex, regionSignalIndex]);

  // 변화 모드일 때 지도 위 툴팁에 함께 보여줄 근거(표본 수). 구 하나가 여러 코드로 이뤄진 경우는 합쳐 말하기 어려워 비운다.
  // v199: 34평 갭 모드면 "34평 매매 X − 전세 Y (건수)".
  const mapValueNotes = useMemo(() => {
    const index = changeMode ? regionChangeIndex : gapMode ? regionGapIndex : signalMode ? regionSignalIndex : null;
    if (!mapDisplayFeatures || !index) return null;
    return mapDisplayFeatures.map((f) => {
      const codes = f.codes || [];
      const active = codes.filter((c) => selected.includes(c));
      const cand = active.length ? active : codes;
      const entries = cand.map((c) => index.get(c)).filter(Boolean);
      if (signalMode) return entries.length ? signalNote(entries[0]) : '';
      if (entries.length !== 1) return '';
      return changeMode ? changeNote(entries[0], changeMode) : gapNote(entries[0]);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapDisplayFeatures, selected, regionChangeIndex, changeMode, gapMode, regionGapIndex, signalMode, regionSignalIndex]);

  const seoulMapData = useMemo(() => {
    if (!mapDisplayFeatures || !mapValues) return null;
    const available = mapValues.filter((v) => v != null);
    const min = available.length ? Math.min(...available) : 0;
    const max = available.length ? Math.max(...available) : 1;
    return { features: mapDisplayFeatures, values: mapValues, notes: mapValueNotes, min, max };
  }, [mapDisplayFeatures, mapValues, mapValueNotes]);

  // "동" 단위 지도 데이터 — 선택된 지역이 속한 시/도만 필요할 때 받아온다.
  const [mapZoomTier, setMapZoomTier] = useState('far');
  // 상세 창이 오른쪽에 붙어 차지한 폭(px). 지도 툴바가 이만큼 비켜준다. 창을 옮기거나 최소화해도 실제 폭을 따른다.
  const [detailInset, setDetailInset] = useState(420);
  const [mapPanelMinimized, setMapPanelMinimized] = useState(true); // v269: 오른쪽 단지 목록은 접힌 채 시작(지도를 움직일 때마다 목록을 다시 그리지 않게)
  const loadedSidosRef = useRef(new Set());

  // v203: 확대해서 보고 있는 화면에 걸친 구 중 선택 안 된 곳을 가까운 순으로 최대 4곳 자동으로 불러온다(지도 핀 전용).
  // 멀리서 볼 때는 불러오지 않고, 지도를 멈춘 뒤 0.6초 기다렸다 받는다. 받은 구는 최대 8곳까지 기억한다.
  const featureBoxes = useMemo(() => (mapFeatures || []).map((f) => {
    const box = { codes: f.codes || [], minLat: 90, maxLat: -90, minLng: 180, maxLng: -180 };
    const walk = (c) => {
      if (typeof c[0] === 'number') {
        const [lng, lat] = c;
        if (lat < box.minLat) box.minLat = lat;
        if (lat > box.maxLat) box.maxLat = lat;
        if (lng < box.minLng) box.minLng = lng;
        if (lng > box.maxLng) box.maxLng = lng;
      } else c.forEach(walk);
    };
    walk(f.feature?.geometry?.coordinates || []);
    return box;
  }), [mapFeatures]);
  const browseKey = useMemo(() => {
    if (viewMode !== 'map' || mapZoomTier === 'far' || !mapViewportBounds) return '';
    if (!(dealType === 'trade' || dealType === 'rent') || propertyType === 'offi') return '';
    const b = mapViewportBounds;
    const cLat = (b.swLat + b.neLat) / 2;
    const cLng = (b.swLng + b.neLng) / 2;
    const selectedMembers = new Set(selected.flatMap((c) => expandRegionCode(c)));
    const hits = [];
    featureBoxes.forEach((f) => {
      if (f.maxLat < b.swLat || f.minLat > b.neLat || f.maxLng < b.swLng || f.minLng > b.neLng) return;
      const d = ((f.minLat + f.maxLat) / 2 - cLat) ** 2 + ((f.minLng + f.maxLng) / 2 - cLng) ** 2;
      f.codes.forEach((code) => { if (!selectedMembers.has(code)) hits.push([code, d]); });
    });
    hits.sort((x, y) => x[1] - y[1]);
    // v240: 검색으로 고른 구·동은 맨 먼저 — 2018년 경계 자료에서 한 덩어리인 화성시(만세·효행·병점·동탄구)처럼
    // 폴리곤 중심이 멀어 순위에서 밀리면 "봉담읍"을 골라도 거래가 안 불러와졌다. 시·도 전체는 너무 많아 빼둔다.
    const pinned = searchRegion && searchRegion.kind !== 'sido'
      ? expandRegionCode(searchRegion.code).filter((c) => !selectedMembers.has(c)) : [];
    return [...new Set([...pinned, ...hits.map((h) => h[0])])].slice(0, 4).sort().join(',');
  }, [viewMode, mapZoomTier, mapViewportBounds, dealType, propertyType, selected, featureBoxes, searchRegion]);
  useEffect(() => {
    if (!browseKey) return undefined;
    // v273: 국토부 장애로 일부 달이 비어 온 지역은 2분 뒤 다시 받는다(예전엔 한 번 받으면 다시 안 받아 복구돼도 비어 있었다)
    const codes = browseKey.split(',').filter((c) => browseData[c]?.key !== browseDataKey
      || (browseData[c]?.err && Date.now() - browseData[c].at > 120000));
    if (!codes.length) return undefined;
    const ep = dealType === 'rent' ? '/api/rents' : '/api/trades';
    let cancelled = false;
    const timer = setTimeout(() => {
      Promise.all(codes.map((code) => Promise.all([
        fetch(`/api/apt-list?codes=${code}`).then((r) => r.json()).catch(() => null),
        fetch(`${ep}?codes=${code}&start=${browseStart}&end=${browseEnd}`).then((r) => r.json()).catch(() => null),
      ]).then(([list, tx]) => [code, list, tx]))).then((results) => {
        if (cancelled) return;
        // v273: 국토부 장애 안내(지도 위 알림) — 받은 지역 중 하나라도 오류 문구가 오면
        if (results.some(([, , tx]) => tx?.error)) setMolitIssueAt(Date.now());
        setBrowseData((prev) => {
          const next = { ...prev };
          results.forEach(([code, list, tx]) => {
            if (!list && !tx) return;
            next[code] = {
              key: browseDataKey,
              at: Date.now(),
              err: Boolean(tx?.error || !tx),
              aptList: (list?.data?.[code] || []).map((it) => ({ apt: it.kaptName, dong: it.dong })),
              trades: (tx?.months || []).flatMap((ym) => tx?.data?.[`${code}_${ym}`] || []),
            };
          });
          Object.keys(next).sort((a, b) => next[b].at - next[a].at).slice(8).forEach((k) => { delete next[k]; });
          return next;
        });
      });
    }, 600);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [browseKey, browseDataKey]);
  const browseRegionCount = browseKey ? browseKey.split(',').filter((c) => browseData[c]?.key === browseDataKey).length : 0;

  useEffect(() => {
    // 확대를 많이 안 하면(구 단위로만 보고 있으면) "동" 데이터는 아예 필요 없으므로,
    // 실제로 확대했을 때만 받아온다 — 안 그러면 지역 선택할 때마다 큰 파일을 미리 받아와서 느려진다.
    // "동 색칠 끄기"가 켜져 있으면 아예 받아오지도 않는다.
    // v206: 갭 순위 탭은 줌과 상관없이 단지마다 역 거리를 내야 해서(동 중심점 필요) 멀리 볼 때도 받는다.
    if (!dongLayerOn || (mapZoomTier === 'far' && !gapListOn && listStation === 'all' && listSchool === 'all')) return undefined;
    const neededSidos = new Set();
    selected.forEach((code) => {
      for (const g of REGION_GROUPS) {
        if (g.items.some((it) => it.code === code) || (SIDO_AGGREGATES.find((a) => a.code === code)?.sido === g.sido)) {
          neededSidos.add(g.sido);
        }
      }
    });
    // v203: 자동으로 불러온 주변 구도 핀 위치(동 중심점)가 필요하다.
    Object.keys(browseData).forEach((code) => {
      const g = REGION_GROUPS.find((gg) => gg.items.some((it) => it.code === code));
      if (g) neededSidos.add(g.sido);
    });
    const toLoad = [...neededSidos].filter((s) => !loadedSidosRef.current.has(s));
    if (toLoad.length === 0) return undefined;
    // 받기 전에 "받음"으로 표시해 둔다 — 받는 사이에 effect가 또 돌아도 같은 시·도를 두 번 받지 않게(v203).
    toLoad.forEach((s) => loadedSidosRef.current.add(s));
    Promise.all(toLoad.map(async (sido) => {
      const feats = await fetchDongGeoForSido(sido);
      const group = REGION_GROUPS.find((g) => g.sido === sido);
      return feats.map((f) => {
        const parts = (f.properties.adm_nm || '').trim().split(/\s+/);
        const dongName = parts[parts.length - 1];
        const guName = parts.slice(1, -1).join(' ');
        let code;
        if (group) {
          if (parts.length === 2) {
            // 세종처럼 구가 없는 경우: 시/도 자체가 바로 상위 지역
            code = group.items[0]?.code;
          } else {
            code = group.items.find((it) => it.name === guName)?.code;
          }
        }
        return { feature: f, name: dongName, regionCode: code };
      }).filter((f) => f.regionCode);
    })).then((results) => {
      // 받는 중에 effect가 다시 돌아도 결과는 버리지 않는다 — 이미 "받음"으로 표시해서(loadedSidosRef) 다시 받지 않기 때문(v203).
      setDongRawFeatures((prev) => [...prev, ...results.flat()]);
    }).catch(() => { toLoad.forEach((s) => loadedSidosRef.current.delete(s)); }); // 실패하면 다음에 다시 받게
    return undefined;
  }, [selected, mapZoomTier, dongLayerOn, browseData, gapListOn, listStation, listSchool]);

  // 동별 가격/거래량 집계는 지도를 그릴 때마다 allTx를 반복 filter하지 않도록
  // 최초 1회 인덱스로 만들어둔다. 기존 O(동 수 × 거래건수) 구조를
  // O(거래건수 + 동 수)로 줄여서, 동이 많은 지역을 확대할 때 계산량을 크게 줄인다.
  const dongPriceIndex = useMemo(() => {
    const index = new Map();
    const guIndex = new Map();
    if (!dongLayerOn) { index.guFallback = guIndex; return index; }
    mapTx.forEach((t) => { // v236: 주변 구 거래도 함께
      if (!t?.regionCode || !t?.dong) return;
      const value = isRent ? (t.isJeonse ? t.depositPerPyeong : null) : t.pricePerPyeong;
      const key = `${t.regionCode}|${normalizeDongName(t.dong)}`;
      const prev = index.get(key);
      if (prev) {
        prev.count += 1;
        if (value != null) { prev.sum += value; prev.priced += 1; }
      } else {
        index.set(key, { sum: value ?? 0, priced: value != null ? 1 : 0, count: 1 });
      }
      const guPrev = guIndex.get(t.regionCode);
      if (guPrev) {
        guPrev.count += 1;
        if (value != null) { guPrev.sum += value; guPrev.priced += 1; }
      } else {
        guIndex.set(t.regionCode, { sum: value ?? 0, priced: value != null ? 1 : 0, count: 1 });
      }
    });
    index.guFallback = guIndex;
    return index;
  }, [mapTx, isRent, dongLayerOn]);

  const dongMapData = useMemo(() => {
    if (!dongLayerOn || dongRawFeatures.length === 0) return null;
    // 이미 선택된 지역의 동만 보여주면, 아직 선택 안 한 옆 동네는 지도에 동 도형 자체가 없어서
    // 클릭해도 반응이 없는 것처럼 보인다. 그래서 이미 불러온 시/도 전체의 동을 다 그리되,
    // 실거래 데이터가 있는(=이미 선택된) 동만 색이 들어가고 나머지는 연한 무채색으로 그린다 —
    // 어느 동이든 눌러서 그 구를 새로 선택할 수 있게 한다.
    const values = dongRawFeatures.map((f) => {
      if (isRatio) {
        // 전세가율은 동 단위로 따로 계산하지 않으므로, 구 전체 전세가율 값을 그대로 쓴다.
        return ratioRanking.find((r) => r.code === f.regionCode)?.ratio ?? null;
      }
      if (changeMode) {
        // 동 단위로 표본(앞·뒤 기간 각 3건)이 모자라면 구 평균으로 채우지 않고 회색으로 둔다 — 적은 표본으로 색을 칠하면 오해를 부른다.
        return dongChangeIndex?.get(`${f.regionCode}|${normalizeDongName(f.name)}`)?.pct ?? null;
      }
      if (gapMode) return dongGapIndex?.get(`${f.regionCode}|${normalizeDongName(f.name)}`)?.gap ?? null; // 표본 부족이면 구 값으로 채우지 않는다
      if (signalMode) return dongSignalIndex?.get(`${f.regionCode}|${normalizeDongName(f.name)}`)?.idx ?? null; // v235
      const agg = dongPriceIndex.get(`${f.regionCode}|${normalizeDongName(f.name)}`);
      if (mapColorMode === 'volume') {
        if (agg?.count) return agg.count;
        return null; // 거래량은 없으면 0이 맞는 값이라 구 평균으로 대체하면 오히려 왜곡된다.
      }
      if (agg?.priced) return agg.sum / agg.priced;
      // 이 동 자체엔 실거래가 없어도, 같은 구 안에 데이터가 있으면 구 전체 평균으로 채운다 —
      // 네이버 지도처럼 구 전체가 한 색으로 일관되게 보이도록.
      const guAgg = dongPriceIndex.guFallback?.get(f.regionCode);
      return guAgg?.priced ? guAgg.sum / guAgg.priced : null;
    });
    const available = values.filter((v) => v != null);
    const min = available.length ? Math.min(...available) : 0;
    const max = available.length ? Math.max(...available) : 1;
    const notes = changeMode
      ? dongRawFeatures.map((f) => changeNote(dongChangeIndex?.get(`${f.regionCode}|${normalizeDongName(f.name)}`), changeMode))
      : gapMode
        ? dongRawFeatures.map((f) => gapNote(dongGapIndex?.get(`${f.regionCode}|${normalizeDongName(f.name)}`)))
        : signalMode
          ? dongRawFeatures.map((f) => signalNote(dongSignalIndex?.get(`${f.regionCode}|${normalizeDongName(f.name)}`)))
          : null;
    return {
      features: dongRawFeatures.map((f) => ({ feature: f.feature, name: f.name, code: f.regionCode })),
      values,
      notes,
      min,
      max,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dongRawFeatures, dongPriceIndex, mapColorMode, dongLayerOn, isRatio, ratioRanking, dongChangeIndex, changeMode, gapMode, dongGapIndex, signalMode, dongSignalIndex]);


  const styles = {
    page: {
      background: PALETTE.bg, color: PALETTE.textPrimary,
      fontFamily: "'Pretendard', -apple-system, BlinkMacSystemFont, 'Noto Sans KR', system-ui, sans-serif",
      minHeight: '100vh',
    },
    sidebar: {
      background: PALETTE.panel, borderRight: `1px solid ${PALETTE.border}`,
      padding: '24px 20px', display: 'flex', flexDirection: 'column', gap: 20,
    },
    main: { padding: '28px 32px', display: 'flex', flexDirection: 'column', gap: 24 },
    label: { fontSize: 12, color: PALETTE.textSecondary, marginBottom: 6, display: 'block' },
    select: {
      width: '100%', background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`,
      borderRadius: 10, padding: '8px 10px', color: PALETTE.textPrimary, fontSize: 13,
      transition: 'border-color 0.15s ease',
    },
    btn: {
      background: PALETTE.accent, color: ACCENT_TEXT, border: 'none', borderRadius: 10,
      padding: '10px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%',
      transition: 'transform 0.12s ease, box-shadow 0.12s ease, opacity 0.12s ease',
      boxShadow: '0 2px 6px rgba(37,99,235,0.25)',
    },
    toggleBtn: (active) => ({
      flex: 1, textAlign: 'center', padding: '8px 0', borderRadius: 10, fontSize: 13, cursor: 'pointer',
      border: `1px solid ${active ? PALETTE.accent : PALETTE.border}`,
      background: active ? PALETTE.accentSoft : 'transparent',
      color: active ? PALETTE.accentDark : PALETTE.textSecondary,
      transition: 'all 0.15s ease',
    }),
    chip: {
      display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 10px', borderRadius: 16,
      border: `1px solid ${PALETTE.accent}`, background: PALETTE.accentSoft,
      color: PALETTE.accentDark, fontSize: 12, transition: 'all 0.15s ease',
    },
    card: {
      background: PALETTE.panel, border: `1px solid ${PALETTE.border}`, borderRadius: 14, padding: '16px 18px',
      boxShadow: '0 1px 3px rgba(33,31,26,0.04)', transition: 'box-shadow 0.2s ease, transform 0.2s ease',
      animation: 'fadeInUp 0.35s ease both',
    },
    kpiLabel: { fontSize: 12, color: PALETTE.textMuted, marginBottom: 6 },
    kpiValue: { fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' },
    sectionTitle: { fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em', margin: '0 0 12px' },
    th: { textAlign: 'left', fontSize: 11, color: PALETTE.textMuted, fontWeight: 500, padding: '6px 10px', borderBottom: `1px solid ${PALETTE.border}`, whiteSpace: 'nowrap' },
    td: { fontSize: 13, padding: '8px 10px', borderBottom: `1px solid ${PALETTE.border}`, color: PALETTE.textPrimary, whiteSpace: 'nowrap' },
  };

  const sidebarInner = (
    <>
        <div>
          <div
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Building2 size={18} color={PALETTE.accent} />
              <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.01em' }}>
                아파트 실거래가 대시보드
              </span>
            </div>
            <ChevronLeft
              size={18}
              color={PALETTE.textMuted}
              style={{ cursor: 'pointer', flexShrink: 0 }}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={() => setPanelOpen(false)}
            />
          </div>
          <p style={{ fontSize: 11.5, color: PALETTE.textMuted, lineHeight: 1.5, margin: 0 }}>
            국토교통부 실거래 공개자료 기반. 접속할 때마다 서버가 최신 데이터를 가져옵니다.
          </p>
        </div>

        {/* v230: 지도 탭에서는 거래 유형(지도 위 버튼)·평형·입주년차(지도 위 필터 바)·단지 검색(지도 위 검색창)이 지도 위에 있어서
            왼쪽 패널에서는 뺀다. 다른 탭에서는 예전 그대로. */}
        {/* v238: 지도 탭 왼쪽은 "단지·지역 검색" 하나(조회 기간·지역 고르기·즐겨찾기는 대시보드 탭에서). */}
        {viewMode === 'map' && (
          <MapSearchPanel
            complexes={mapComplexes}
            regionGroups={REGION_GROUPS}
            sidoAggregates={SIDO_AGGREGATES}
            regionLabel={labelFor}
            palette={PALETTE}
            onPickComplex={(c) => {
              setSearchRegion(null);
              goToComplex(c);
              // v239: 폰은 검색 패널이 지도 위를 덮으므로 단지를 고르면 접어서 지도·상세가 보이게
              if (typeof window !== 'undefined' && window.innerWidth <= 720) setPanelOpen(false);
            }}
            onPickRegion={pickSearchRegion}
            onPickDong={pickSearchDong}
            summary={searchRegionCard}
            onCloseSummary={() => setSearchRegion(null)}
            onOpenDashboard={searchRegion ? () => { addRegionAndFetch(searchRegion.code); setViewMode('normal'); } : null}
            recentViews={recentViews}
            starredApts={starredApts}
            starPrices={starPrices}
            starNews={starNews}
            onRemoveStar={toggleStarApt}
            onCompareStars={() => { setCompareSeed((n) => n + 1); setCompareSection('complexes'); setViewMode('compare'); }}
            onClearRecentViews={clearRecentViews}
            onPickDailyTrade={(r) => pickRecentView({ apt: r.apt, dong: r.dong, regionCode: r.regionCode, lat: mapComplexCoordByKey.get(r.key)?.lat, lng: mapComplexCoordByKey.get(r.key)?.lng })}
            onPickRecentView={pickRecentView}
            dailyList={dailyList}
            onCloseDailyList={() => setDailyListCodes(null)}
            onOpenDailyReport={() => {
              // v379: 수도권 밖 목록이었으면 일일 신고 화면도 그 지역으로 연다(DailyReport가 기억하는 값과 같은 형식)
              const r = dailyList?.regions?.every((g) => !isCapitalCode(g.code)) ? dailyList.regions[0] : null;
              try { const v = JSON.parse(localStorage.getItem('apt-dashboard-daily-scope') || '{}'); const picks = (v?.picks || []).filter((x) => x.code !== r?.code); const on = r ? { code: r.code, label: r.label } : null; localStorage.setItem('apt-dashboard-daily-scope', JSON.stringify({ on, picks: on ? [on, ...picks].slice(0, 8) : picks })); } catch { /* 저장 못 함 */ }
              setDailyListCodes(null); setViewMode('daily');
            }}
            recent={viewRecent}
            recentOpen={recentOpen}
            onToggleRecent={() => setRecentOpen((v) => !v)}
            onOpenTrade={(r) => {
              const m = mapComplexCoordByKey.get(r.key);
              setSelectedApt({ apt: r.apt, dong: r.dong, regionCode: r.regionCode, lat: m?.lat, lng: m?.lng });
            }}
          />
        )}

        {viewMode !== 'map' && (
        <div>
          <label style={styles.label}>거래 유형</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            <div style={styles.toggleBtn(dealType === 'trade')} onClick={() => setDealTypeSafe('trade')}>매매</div>
            <div style={styles.toggleBtn(dealType === 'rent')} onClick={() => setDealTypeSafe('rent')}>전월세</div>
            <div style={styles.toggleBtn(dealType === 'silv')} onClick={() => setDealTypeSafe('silv')}>분양권전매</div>
            <div style={styles.toggleBtn(dealType === 'rone')} onClick={() => setDealTypeSafe('rone')}>시세동향</div>
            <div style={styles.toggleBtn(dealType === 'ratio')} onClick={() => setDealTypeSafe('ratio')}>전세가율</div>
          </div>
          {isRone && (
            <p style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 6 }}>
              한국부동산원 전국주택가격동향조사 기준 (실거래와 별도 통계, 표본조사)
            </p>
          )}
        </div>
        )}

        {!isRone && !isSilv && (
        <div>
          <label style={styles.label}>매물 종류</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            <div style={styles.toggleBtn(propertyType === 'apt')} onClick={() => setPropertyType('apt')}>아파트</div>
            <div style={styles.toggleBtn(propertyType === 'offi')} onClick={() => setPropertyType('offi')}>오피스텔</div>
          </div>
        </div>
        )}

        {viewMode !== 'map' && !isRone && !isRatio && (
        <div>
          <label style={styles.label}>평형 (공급면적 기준, 추정)</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(72px, 1fr))', gap: 6 }}>
            {[['all', '전체'], ['u20', '20평 미만'], ['20s', '20평대'], ['30s', '30평대'], ['40s', '40평대'], ['50p', '50평 이상']].map(([k, l]) => (
              <div key={k} style={{ ...styles.toggleBtn(unitSizeFilter === k), padding: '7px 2px', fontSize: 11.5 }} onClick={() => setUnitSizeFilter(k)}>{l}</div>
            ))}
          </div>
          <p style={{ fontSize: 10, color: PALETTE.textMuted, margin: '6px 0 4px' }}>정확한 전용면적으로 비교 (±2㎡)</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(60px, 1fr))', gap: 6 }}>
            {[['sqm59', '59㎡'], ['sqm74', '74㎡'], ['sqm84', '84㎡'], ['sqm101', '101㎡']].map(([k, l]) => (
              <div key={k} style={{ ...styles.toggleBtn(unitSizeFilter === k), padding: '7px 2px', fontSize: 11.5 }} onClick={() => setUnitSizeFilter(unitSizeFilter === k ? 'all' : k)}>{l}</div>
            ))}
          </div>
        </div>
        )}

        {viewMode !== 'map' && (dealType === 'trade' || isSilv) && (
        <div>
          <label style={styles.label}>입주년차 (준공연도 기준)</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(72px, 1fr))', gap: 6 }}>
            {[['all', '전체'], ['5', '5년 이내'], ['10', '10년 이내'], ['15', '15년 이내'], ['20', '20년 이내'], ['20p', '20년 초과']].map(([k, l]) => (
              <div key={k} style={{ ...styles.toggleBtn(buildYearFilter === k), padding: '7px 2px', fontSize: 11.5 }} onClick={() => setBuildYearFilter(k)}>{l}</div>
            ))}
          </div>
        </div>
        )}

        {viewMode !== 'map' && (
        <div>
          <label style={styles.label}>조회 기간</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 10 }}>
            {[1, 3, 6, 12].map((n) => (
              <div
                key={n}
                onClick={() => { setEndYm(ymNow()); setStartYm(ymShift(ymNow(), -(n - 1))); }}
                style={{ ...styles.toggleBtn(startYm === ymShift(ymNow(), -(n - 1)) && endYm === ymNow()), padding: '7px 0', fontSize: 12 }}
              >
                최근 {n}개월
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: 11, color: PALETTE.textMuted, width: 28 }}>부터</span>
              <select
                value={startYm.slice(0, 4)}
                onChange={(e) => setStartYm(`${e.target.value}${startYm.slice(4, 6)}`)}
                style={{ ...styles.select, padding: '6px 4px', fontSize: 12, flex: 1 }}
              >
                {YEAR_OPTIONS.map((y) => <option key={y} value={y}>{y}년</option>)}
              </select>
              <select
                value={startYm.slice(4, 6)}
                onChange={(e) => setStartYm(`${startYm.slice(0, 4)}${e.target.value}`)}
                style={{ ...styles.select, padding: '6px 4px', fontSize: 12, flex: 1 }}
              >
                {MONTH_OPTIONS.map((m) => <option key={m} value={m}>{parseInt(m, 10)}월</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: 11, color: PALETTE.textMuted, width: 28 }}>까지</span>
              <select
                value={endYm.slice(0, 4)}
                onChange={(e) => setEndYm(`${e.target.value}${endYm.slice(4, 6)}`)}
                style={{ ...styles.select, padding: '6px 4px', fontSize: 12, flex: 1 }}
              >
                {YEAR_OPTIONS.map((y) => <option key={y} value={y}>{y}년</option>)}
              </select>
              <select
                value={endYm.slice(4, 6)}
                onChange={(e) => setEndYm(`${endYm.slice(0, 4)}${e.target.value}`)}
                style={{ ...styles.select, padding: '6px 4px', fontSize: 12, flex: 1 }}
              >
                {MONTH_OPTIONS.map((m) => <option key={m} value={m}>{parseInt(m, 10)}월</option>)}
              </select>
            </div>
          </div>
        </div>
        )}

        {viewMode !== 'map' && dongFilterOptions.length > 0 && (
        <div>
          <label style={styles.label}>동 필터</label>
          <select
            value={dongFilter}
            onChange={(e) => setDongFilter(e.target.value)}
            style={{ ...styles.select, fontSize: 13 }}
          >
            <option value="all">전체 동</option>
            {dongFilterOptions.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '4px 0 0' }}>
            선택하면 대시보드·비교·지도 전체가 그 동 기준으로 좁혀져요.
          </p>
        </div>
        )}

        {viewMode !== 'map' && (
        <div>
          <label style={styles.label}>지역 선택</label>
          <input
            type="text"
            placeholder="지역명 검색 (예: 강남, 분당)"
            value={regionSearch}
            onChange={(e) => setRegionSearch(e.target.value)}
            style={{ ...styles.select, marginBottom: 8 }}
          />

          {!sidebarDrillSido ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {/* v367: 구·시 이름으로도 찾는다(예전엔 시·도 이름만 걸러서 "강남"을 적으면 아무것도 안 나왔다) */}
              {sidebarHits.map((h) => (
                <div
                  key={h.code}
                  data-sidebar-hit={h.code}
                  onClick={() => { addRegionAndFetch(h.code); setRegionSearch(''); }}
                  style={{ ...styles.toggleBtn(selected.includes(h.code)), gridColumn: '1 / -1', padding: '8px 6px', fontSize: 12.5 }}
                >
                  {h.label}
                </div>
              ))}
              {REGION_GROUPS
                .filter((g) => !regionSearch || g.sido.includes(regionSearch))
                .map((g) => (
                  <div
                    key={g.sido}
                    onClick={() => setSidebarDrillSido(g.sido)}
                    title={g.sido}
                    style={{ ...styles.toggleBtn(false), padding: '8px 2px', fontSize: 12.5, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
                  >
                    {sidoButtonLabel(g.sido)}
                  </div>
                ))}
              {isRone && RONE_ONLY_EXTRA.map((it) => (
                <div
                  key={it.code}
                  onClick={() => addRegionAndFetch(it.code)}
                  style={{ ...styles.toggleBtn(selected.includes(it.code)), padding: '8px 2px', fontSize: 11.5 }}
                >
                  {it.name}
                </div>
              ))}
            </div>
          ) : (
            <>
              <div
                onClick={() => setSidebarDrillSido(null)}
                style={{ display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer', marginBottom: 8 }}
              >
                <ChevronLeft size={14} color={PALETTE.textSecondary} />
                <span style={{ fontSize: 13, fontWeight: 700 }}>{sidebarDrillSido}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                {(() => {
                  const agg = SIDO_AGGREGATES.find((a) => a.sido === sidebarDrillSido);
                  return agg && (!regionSearch || agg.name.includes(regionSearch)) ? (
                    <div
                      key={agg.code}
                      onClick={() => addRegionAndFetch(agg.code)}
                      style={{
                        ...styles.toggleBtn(selected.includes(agg.code)), padding: '7px 2px', fontSize: 11.5, fontWeight: 700,
                      }}
                    >
                      {agg.name}
                    </div>
                  ) : null;
                })()}
                {(REGION_GROUPS.find((g) => g.sido === sidebarDrillSido)?.items || [])
                  .filter((it) => !regionSearch || withNewName(it.code, it.name).includes(regionSearch))
                  .map((it) => (
                    <div
                      key={it.code}
                      onClick={() => addRegionAndFetch(it.code)}
                      style={{ ...styles.toggleBtn(selected.includes(it.code)), padding: '7px 2px', fontSize: 11.5 }}
                    >
                      {withNewName(it.code, it.name)}
                    </div>
                  ))}
              </div>
            </>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10, maxHeight: 140, overflowY: 'auto' }}>
            {selected.map((code) => (
              <span key={code} style={styles.chip}>
                {labelFor(code)}
                <X size={11} style={{ cursor: 'pointer' }} onClick={() => removeRegion(code)} />
              </span>
            ))}
            {selected.length === 0 && (
              <span style={{ fontSize: 12, color: PALETTE.textMuted }}>선택된 지역이 없습니다.</span>
            )}
          </div>
          {!isRone && selected.some(isSidoAggregate) && (
            <p style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 6 }}>
              시/도 전체는 그 안의 모든 시/군/구를 합산하는 방식이라 조회가 더 오래 걸려요.
              기간은 3~6개월 정도로 시작해보세요.
            </p>
          )}
        </div>
        )}

        {viewMode !== 'map' && (
        <div>
          <label style={styles.label}>단지 검색 (현재 조회 내역)</label>
          <input
            type="text"
            placeholder="아파트 이름 입력 (예: 자이, 푸르지오)"
            value={complexSearch}
            onChange={(e) => setComplexSearch(e.target.value)}
            style={styles.select}
          />
          {complexSearch.trim() && (
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflowY: 'auto' }}>
              {complexSearchResults.slice(0, 8).map((c) => (
                <div
                  key={c.key}
                  onClick={() => {
                    setComplexSearch('');
                    const coord = codeToLatLng[c.regionCode];
                    setSelectedApt({ apt: c.apt, dong: c.dong, regionCode: c.regionCode, lat: coord?.lat, lng: coord?.lng });
                  }}
                  style={{
                    border: `1px solid ${PALETTE.border}`, borderRadius: 8, padding: '7px 9px', cursor: 'pointer',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.apt}</div>
                    <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{labelFor(c.regionCode)} {c.dong}</div>
                  </div>
                  <span style={{ fontSize: 10.5, color: PALETTE.textMuted, flexShrink: 0 }}>단지 상세</span>
                </div>
              ))}
              {complexSearchResults.length === 0 && (
                <span style={{ fontSize: 11.5, color: PALETTE.textMuted }}>일치하는 단지가 없어요.</span>
              )}
            </div>
          )}
        </div>
        )}

        {viewMode !== 'map' && (
        <div>
          <label style={styles.label}>즐겨찾기</label>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
            <input
              style={styles.select}
              placeholder="이름 (예: 우리동네)"
              value={favName}
              onChange={(e) => setFavName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') saveFavorite(); }}
            />
            <button onClick={saveFavorite} className="ui-btn" style={{ ...styles.btn, width: 68, padding: 0 }}>저장</button>
          </div>
          {favorites.length === 0 ? (
            <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: 0 }}>
              현재 거래유형·기간·지역 조합을 이름 붙여 저장해두면 다음에 바로 불러올 수 있어요.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {favorites.map((fav) => (
                <div key={fav.name} style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: '6px 8px',
                }}>
                  <span
                    style={{ fontSize: 12.5, cursor: 'pointer', color: PALETTE.textPrimary }}
                    onClick={() => applyFavorite(fav)}
                  >
                    {fav.name}
                  </span>
                  <X size={12} style={{ cursor: 'pointer', color: PALETTE.textMuted }} onClick={() => removeFavorite(fav.name)} />
                </div>
              ))}
            </div>
          )}
        </div>
        )}

        {viewMode !== 'map' && (
        <button
          className="ui-btn"
          style={{
            ...styles.btn, position: 'sticky', bottom: 0, boxShadow: '0 -8px 12px -4px rgba(255,255,255,0.9)',
          }}
          onClick={() => handleFetch()}
          disabled={status === 'loading'}
        >
          <RefreshCw size={14} className={status === 'loading' ? 'spin' : ''} />
          {status === 'loading' ? '조회 중...' : '데이터 조회'}
        </button>
        )}

        {errorMsg && (
          <div style={{
            display: 'flex', gap: 8, fontSize: 12, color: PALETTE.down,
            background: PALETTE.accentSoft, border: `1px solid ${PALETTE.accent}`, borderRadius: 10, padding: 10,
          }}>
            <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{errorMsg}</span>
          </div>
        )}
    </>
  );

  return (
    <div style={styles.page}>
      <div className="no-print" style={{
        position: 'sticky', top: 0, zIndex: 200,
        display: 'flex', alignItems: 'center', gap: 18,
        padding: '0 16px', height: HEADER_HEIGHT, background: '#0F1E3D',
        boxShadow: '0 2px 10px rgba(0,0,0,0.15)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, cursor: 'pointer' }} onClick={goHome} title="홈(처음 화면)">
          <Building2 size={20} color="#60A5FA" />
          <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.01em', color: '#fff' }}>도갱노노</span>
        </div>
        <nav style={{ display: 'flex', gap: 2, height: '100%', flex: 1, minWidth: 0, overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none' }} className="main-nav">
          {[
            { key: 'home', label: '홈' },
            { key: 'map', label: '지도' },
            { key: 'normal', label: '대시보드' },
            { key: 'compare', label: '비교분석' },
            { key: 'pick', label: '매수추천' },
            { key: 'onbid', label: '경·공매' },
            { key: 'subscriptions', label: '분양정보' },
            { key: 'analytics', label: '순위·통계' },
            { key: 'market', label: '시장지표' },
            { key: 'brief', label: '지역리포트' },
            { key: 'candidates', label: '후보비교' },
            { key: 'policy', label: '정책소식' },
            { key: 'weekly', label: '주간시황' },
            { key: 'daily', label: '일일신고' },
            { key: 'report', label: '실거래리포트' },
            { key: 'favorites', label: '즐겨찾기' },
          ].map((t) => (
            <div
              key={t.key}
              onClick={() => (t.key === 'home' ? goHome() : setViewMode(t.key))}
              style={{
                display: 'flex', alignItems: 'center', height: '100%', padding: '0 7px', cursor: 'pointer',
                fontSize: 12.5, fontWeight: viewMode === t.key ? 700 : 500, whiteSpace: 'nowrap',
                color: viewMode === t.key ? '#fff' : 'rgba(255,255,255,0.55)',
                borderBottom: viewMode === t.key ? '2px solid #60A5FA' : '2px solid transparent',
                transition: 'color 0.15s ease, border-color 0.15s ease',
              }}
            >
              {t.label}
            </div>
          ))}
        </nav>
        <button
          type="button" className="mobile-search-toggle" aria-label="검색" aria-expanded={mobileSearchOpen}
          onClick={() => setMobileSearchOpen((v) => !v)}
          style={{
            display: 'none', marginLeft: 'auto', width: 40, height: 40, alignItems: 'center', justifyContent: 'center',
            border: 'none', borderRadius: 8, background: mobileSearchOpen ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.1)',
            color: '#fff', fontSize: 17, cursor: 'pointer', flexShrink: 0,
          }}
        >
          🔍
        </button>
        <div className="header-search" style={{ marginLeft: 'auto', position: 'relative', flexShrink: 0 }}>
          <input
            ref={headerSearchRef}
            type="text"
            value={globalSearch}
            onChange={(e) => { setGlobalSearch(e.target.value); setGlobalSearchMsg(''); setSearchFocus('header'); }}
            onFocus={() => setSearchFocus('header')}
            onBlur={() => setSearchFocus((f) => (f === 'header' ? null : f))}
            onKeyDown={(e) => { if (e.key === 'Enter') { setSearchFocus(null); handleGlobalSearch(); } else if (e.key === 'Escape') setSearchFocus(null); }}
            placeholder="단지명 검색 (예: 헬리오시티)"
            title="단지 이름으로 전국 어디든 찾아가요. 지역·면적·가격 조건도 돼요 — 해운대 84 8억 이하 / 부산 강서구 전세 3억 / 수원 30평대"
            style={{
              width: 170, padding: '7px 9px', borderRadius: 8, border: 'none', outline: 'none',
              background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: 12.5,
            }}
          />
          <ComplexSuggest
            anchorRef={headerSearchRef} query={globalSearch} visible={searchFocus === 'header'}
            local={mapComplexes} onPickLocal={goToComplex} onPickRemote={goToComplex}
            onResults={(q, rows) => { suggestHitsRef.current = { q, rows }; }}
            hint="Enter: 첫 단지로 가기 · '해운대 84 8억 이하'처럼 지역·조건 검색도 돼요"
          />
          {globalSearchMsg && (
            <div style={{
              position: 'absolute', top: '110%', right: 0, background: PALETTE.panel, color: PALETTE.textPrimary,
              border: `1px solid ${globalSearchOk ? PALETTE.accent : PALETTE.border}`, borderRadius: 6, padding: '7px 11px', fontSize: 11.5,
              whiteSpace: 'pre-line', width: 'max-content', maxWidth: 340, lineHeight: 1.5,
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)', zIndex: 300,
            }}>
              {globalSearchMsg}
            </div>
          )}
        </div>
      </div>

      {mobileSearchOpen && (
        // 좁은 화면(≤720px)에서만 보이는 검색 줄: 헤더의 검색창이 숨겨지는 대신 🔍 버튼으로 펼친다. 같은 상태·같은 검색 함수를 쓴다.
        <div className="mobile-search-row" style={{ display: 'none', position: 'sticky', top: HEADER_HEIGHT, zIndex: 199, background: '#0F1E3D', padding: '0 12px 10px' }}>
          <ComplexSuggest
            anchorRef={mobileSearchRef} query={globalSearch} visible={searchFocus === 'mobile'}
            local={mapComplexes}
            onPickLocal={(c) => { setMobileSearchOpen(false); goToComplex(c); }}
            onPickRemote={(r) => { setMobileSearchOpen(false); goToComplex(r); }}
            onResults={(q, rows) => { suggestHitsRef.current = { q, rows }; }}
          />
          <input
            ref={mobileSearchRef}
            type="text" autoFocus value={globalSearch}
            onChange={(e) => { setGlobalSearch(e.target.value); setGlobalSearchMsg(''); setSearchFocus('mobile'); }}
            onFocus={() => setSearchFocus('mobile')}
            onBlur={() => setSearchFocus((f) => (f === 'mobile' ? null : f))}
            onKeyDown={(e) => { if (e.key === 'Enter') { setSearchFocus(null); handleGlobalSearch(); } }}
            placeholder="단지명 또는 '해운대 84 8억 이하'"
            style={{
              width: '100%', boxSizing: 'border-box', padding: '11px 12px', borderRadius: 8, border: 'none', outline: 'none',
              background: 'rgba(255,255,255,0.14)', color: '#fff', fontSize: 15,
            }}
          />
          {globalSearchMsg && (
            <div style={{
              marginTop: 8, background: PALETTE.panel, color: PALETTE.textPrimary, borderRadius: 6, padding: '8px 11px', fontSize: 12.5,
              border: `1px solid ${globalSearchOk ? PALETTE.accent : PALETTE.border}`, whiteSpace: 'pre-line', lineHeight: 1.5,
            }}>
              {globalSearchMsg}
            </div>
          )}
        </div>
      )}

      {/* 폰(≤720px) 하단 고정 탭바(v183). 폰에서는 상단 메뉴를 숨기고 자주 쓰는 4개 + 더보기를 아래에 둔다(CSS로만 보임). */}
      <nav className="mobile-tabbar no-print" style={{ display: 'none' }}>
        {[
          { key: 'home', label: '홈', Icon: HomeIcon },
          { key: 'map', label: '지도', Icon: MapIcon },
          { key: 'normal', label: '대시보드', Icon: LayoutDashboard },
          { key: 'compare', label: '비교', Icon: GitCompare },
          { key: 'more', label: '더보기', Icon: Menu },
        ].map(({ key, label, Icon }) => {
          const on = key === 'more' ? (moreOpen || MORE_TABS.some((m) => m.key === viewMode)) : (!moreOpen && viewMode === key);
          return (
            <button
              key={key} type="button" className={`mobile-tab${on ? ' on' : ''}`}
              onClick={() => {
                if (key === 'home') { goHome(); return; }
                if (key === 'more') { setMoreOpen((v) => !v); return; }
                setMoreOpen(false);
                setViewMode(key);
              }}
            >
              <Icon size={20} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
      {moreOpen && (
        <div className="mobile-more-sheet no-print" style={{ display: 'none' }} onClick={() => setMoreOpen(false)}>
          <div className="mobile-more-panel" onClick={(e) => e.stopPropagation()}>
            {MORE_TABS.map((t) => (
              <button
                key={t.key} type="button" className={`mobile-more-item${viewMode === t.key ? ' on' : ''}`}
                onClick={() => { setMoreOpen(false); setViewMode(t.key); }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {viewMode === 'map' ? (
        <MapTab
          selectedApt={selectedApt}
          pinnedComplexes={pinnedComplexes} setPinnedComplexes={setPinnedComplexes} complexCompare={complexCompare}
          panelOpen={panelOpen} setPanelOpen={setPanelOpen} sidebarInner={sidebarInner} styles={styles}
          mapError={mapError} seoulMapData={seoulMapData} addRegionAndFetch={addRegionAndFetch} focusLatLng={focusLatLng}
          mapFocusMatches={mapFocusMatches} budgetMatches={budgetMatches} priceMoveMatches={priceMoveMatches}
          mapComplexes={mapComplexes}
          setSelectedApt={setSelectedApt} dongMapData={dongMapData} setMapZoomTier={setMapZoomTier}
          geocodeStats={geocodeStats} setGeocodeStats={setGeocodeStats} mapZoomTier={mapZoomTier} detailInset={detailInset} setViewMode={setViewMode}
          setMapViewportBounds={setMapViewportBounds} setVisibleMarkerCount={setVisibleMarkerCount}
          visibleStations={visibleStations}
          schoolLayerOn={schoolLayerOn} setSchoolLayerOn={setSchoolLayerOn}
          visibleSchoolLocations={visibleSchoolLocations} schoolLocationsLoading={schoolLocationsLoading}
          dealType={dealType} setDealTypeSafe={setDealTypeSafe} isRone={isRone} isRatio={isRatio} isRent={isRent}
          unitSizeFilter={unitSizeFilter} setUnitSizeFilter={setUnitSizeFilter} buildYearFilter={buildYearFilter} setBuildYearFilter={setBuildYearFilter}
          complexGapList={complexGapRows} setGapListOn={setGapListOn} browseRegionCount={browseRegionCount}
          peakDropList={peakDropList} peakProgress={peakProgress} setPeakListOn={setPeakListOn}
          stationInfoOf={stationInfoOf} listStation={listStation} setListStation={setListStation} listGeoTick={listGeoTick}
          schoolInfoOf={schoolInfoOf} listSchool={listSchool} setListSchool={setListSchool} elemSchools={elemSchools}
          householdsOf={householdsOf} listHH={listHH} setListHH={setListHH} hhData={hhData}
          setSchoolWanted={setSchoolWanted} setHhWanted={setHhWanted} setPanelCover={setPanelCover} onPickComplex={goToComplex} areaBubbles={areaBubbles} dailyPill={dailyPill}
          marketLayerOn={marketLayerOn} toggleMarketLayer={toggleMarketLayer}
          molitIssueAt={molitIssueAt}
          mapColorMode={mapColorMode} setMapColorMode={setMapColorMode}
          budgetSearchOpen={budgetSearchOpen} setBudgetSearchOpen={setBudgetSearchOpen}
          budgetAmount={budgetAmount} setBudgetAmount={setBudgetAmount}
          dongLayerOn={dongLayerOn} setDongLayerOn={setDongLayerOn}
          subwayLayerOn={subwayLayerOn} setSubwayLayerOn={setSubwayLayerOn}
          priceMoveFilter={priceMoveFilter} setPriceMoveFilter={setPriceMoveFilter}
          setMapFocusKeys={setMapFocusKeys}
          selected={selected} allTx={allTx} visibleMarkerCount={visibleMarkerCount}
          months={months} timelineMonth={timelineMonth} setTimelineMonth={setTimelineMonth}
          mapPanelMinimized={mapPanelMinimized} setMapPanelMinimized={setMapPanelMinimized}
          mapViewportBounds={mapViewportBounds} mapPanelList={mapPanelList}
          mapComplexCoordByKey={mapComplexCoordByKey} codeToLatLng={codeToLatLng} setFocusLatLng={setFocusLatLng}
        />
      ) : viewMode === 'compare' ? (
        <CompareTab
          pinnedComplexes={pinnedComplexes} setPinnedComplexes={setPinnedComplexes}
          complexCompare={complexCompare} setSelectedApt={setSelectedApt} isRent={isRent}
          comparePickerValue={comparePickerValue} addRegionAndFetch={addRegionAndFetch} status={status}
          compareAKey={compareAKey} setCompareAKey={setCompareAKey}
          compareBKey={compareBKey} setCompareBKey={setCompareBKey}
          compareCKey={compareCKey} setCompareCKey={setCompareCKey}
          compareOptions={compareOptions} compareAResult={compareAResult} compareBResult={compareBResult} compareCResult={compareCResult}
          compareChartData={compareChartData} compareBarData={compareBarData} compareResultsList={compareResultsList}
          styles={styles}
          compareSection={compareSection} setCompareSection={setCompareSection}
          selected={selected} removeRegion={removeRegion} advancedAnalytics={advancedAnalytics} periodInfo={periodInfo} setAnaRange={setAnaRange}
          starredApts={starredApts} compareSeed={compareSeed}
        />
      ) : viewMode === 'subscriptions' ? (
        <SubscriptionsTab
          subsTabSido={subsTabSido} setSubsTabSido={setSubsTabSido}
          subsSubView={subsSubView} setSubsSubView={setSubsSubView}
          subsTabLoading={subsTabLoading} subsTabRows={subsTabRows} supplyByMonth={supplyByMonth}
          styles={styles}
        />
      ) : viewMode === 'analytics' ? (
        <AnalyticsTab
          comparePickerValue={comparePickerValue} addRegionAndFetch={addRegionAndFetch}
          selected={selected} removeRegion={removeRegion} status={status}
          analyticsKpis={analyticsKpis} unitLabel={unitLabel}
          analyticsScope={analyticsScope} setAnalyticsScope={setAnalyticsScope}
          analyticsMetric={analyticsMetric} setAnalyticsMetric={setAnalyticsMetric}
          analyticsSorted={analyticsSorted} setSelectedApt={setSelectedApt}
          periodInfo={periodInfo} setAnaRange={setAnaRange}
          complexCompare={anaCompare} ladderBaseline={ladderBaseline} setLadderBaseline={setLadderBaseline}
          styles={styles}
          onRegionClick={(code) => { const ll = codeToLatLng[code]; if (ll) setFocusLatLng({ ...ll }); setViewMode('map'); }}
        />
      ) : MARKET_MODES.includes(viewMode) ? (
        <MarketTab
          section={viewMode} setViewMode={setViewMode}
          onOpenCompare={(sec) => { setCompareSection(sec); setViewMode('compare'); }}
          comparePickerValue={comparePickerValue} addRegionAndFetch={addRegionAndFetch}
          selected={selected} removeRegion={removeRegion} status={status}
          periodInfo={periodInfo} setAnaRange={setAnaRange} advancedAnalytics={advancedAnalytics}
          analyticsView={analyticsView} setAnalyticsView={setAnalyticsView}
          marketIntensity={marketIntensity} ratioKpis={ratioKpis}
          setSelectedApt={setSelectedApt} marketSignals={marketSignals}
          styles={styles}
          isRent={isRent} pinnedComplexes={pinnedComplexes} allTx={anaTx}
          starredApts={starredApts} compareSeed={compareSeed}
        />
      ) : viewMode === 'favorites' ? (
        <FavoritesTab
          favorites={favorites} applyFavorite={applyFavorite} setViewMode={setViewMode} removeFavorite={removeFavorite}
          userAlerts={userAlerts} alertKeys={alertKeys} complexCompare={complexCompare} setSelectedApt={setSelectedApt} isRent={isRent}
          removeUserAlert={removeUserAlert} addRegionAndFetch={addRegionAndFetch}
          listingForm={listingForm} setListingForm={setListingForm} addListing={addListing}
          myListingsWithComparison={myListingsWithComparison} updateListingStatus={updateListingStatus} removeListing={removeListing}
          pinnedComplexes={pinnedComplexes} setPinnedComplexes={setPinnedComplexes}
          visitForm={visitForm} setVisitForm={setVisitForm} addVisit={addVisit} myVisits={myVisits} removeVisit={removeVisit}
          scenario={scenario} setScenario={setScenario} myListings={myListings}
          styles={styles}
        />
      ) : (
      <div style={{ padding: '20px 20px 0' }}>
        {panelOpen ? (
        <aside
          style={{
            ...styles.sidebar, maxWidth: 420, borderRadius: 16,
            border: `1px solid ${PALETTE.border}`, borderRight: `1px solid ${PALETTE.border}`,
          }}
          className="dash-sidebar-static"
        >
          {sidebarInner}
        </aside>
        ) : (
        <button
          onClick={() => setPanelOpen(true)}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6, background: PALETTE.panel,
            border: `1px solid ${PALETTE.border}`, borderRadius: 8, padding: '8px 14px',
            cursor: 'pointer', fontSize: 13, color: PALETTE.textPrimary,
          }}
        >
          <ChevronRight size={16} /> 조건 패널 펼치기
        </button>
        )}
      </div>
      )}

      {viewMode !== 'compare' && viewMode !== 'subscriptions' && viewMode !== 'favorites' && viewMode !== 'analytics' && !MARKET_MODES.includes(viewMode) && (
      <main style={styles.main} className="dash-main">
        <div>
          <h1 className="dash-title" style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em', margin: '0 0 4px' }}>
            선택 지역 아파트 {isRatio ? '전세가율' : isRone ? '시세동향' : isSilv ? '분양권전매' : isRent ? '전월세' : '매매'} 시황
          </h1>
          <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: 0 }}>
            {fetchedAt
              ? `${fetchedAt.toLocaleString('ko-KR')} 기준 · 실거래 신고 특성상 최근 1~2개월 데이터는 계속 채워지는 중일 수 있습니다.`
              : '조건 패널에서 지역·기간을 정한 뒤 데이터 조회를 눌러주세요.'}
          </p>
        </div>

        {populationLoading && populationRows.length === 0 && (
          <div style={{ ...styles.card, fontSize: 12, color: PALETTE.textMuted }} className="ui-card">
            인구 추이 불러오는 중...
          </div>
        )}
        {populationRows.length > 1 && (() => {
          const first = populationRows[0];
          const last = populationRows[populationRows.length - 1];
          const change = first.population ? ((last.population - first.population) / first.population) * 100 : null;
          const chartData = populationRows.map((r) => ({
            ym: `${r.ym.slice(0, 4)}.${r.ym.slice(4, 6)}`,
            인구: r.population,
          }));
          return (
            <div style={styles.card} className="ui-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h2 style={{ ...styles.sectionTitle, marginBottom: 4 }}>{currentSidoShort} 인구 추이 (KOSIS)</h2>
                  <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: 0 }}>
                    최근 {populationRows.length}개월, 주민등록인구 기준
                  </p>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 20, fontWeight: 800 }}>{last.population.toLocaleString()}명</div>
                  <div style={{ fontSize: 12, color: change > 0 ? PALETTE.up : change < 0 ? PALETTE.down : PALETTE.textSecondary }}>
                    {change > 0 ? '▲' : change < 0 ? '▼' : ''} {fmtPct(change)} ({populationRows.length}개월 전 대비)
                  </div>
                </div>
              </div>
              <div style={{ width: '100%', height: 160, marginTop: 12 }}>
                <ResponsiveContainer>
                  <LineChart data={chartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={PALETTE.border} vertical={false} />
                    <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={10} tickLine={false} />
                    <YAxis stroke={PALETTE.textMuted} fontSize={10} tickLine={false} width={56}
                      tickFormatter={(v) => v.toLocaleString()} domain={['auto', 'auto']} />
                    <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                      labelStyle={{ color: PALETTE.textPrimary }}
                      formatter={(v) => `${v.toLocaleString()}명`} />
                    <Line type="monotone" dataKey="인구" stroke={PALETTE.down} strokeWidth={2} dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })()}

        {migrationLoading && migrationRows.length === 0 && (
          <div style={{ ...styles.card, fontSize: 12, color: PALETTE.textMuted }} className="ui-card">
            인구이동 추이 불러오는 중...
          </div>
        )}
        {migrationRows.length > 1 && (() => {
          // 항목은 이름이 아니라 KOSIS 항목코드로 찾는다 (이름이 바뀌어도 안 깨지게).
          const pick = (code) => migrationRows.filter((r) => r.itmId === code);
          const net = pick('T25');
          const inflow = pick('T10');
          const outflow = pick('T20');
          if (net.length < 2) return null;
          const months = [...new Set(net.map((r) => r.ym))].sort();
          const label = (ym) => `${ym.slice(0, 4)}.${ym.slice(4, 6)}`;
          const valueAt = (rows, ym) => rows.find((r) => r.ym === ym)?.value;
          const netData = months.map((ym) => ({ ym: label(ym), 순이동: valueAt(net, ym) }));
          const flowData = months.map((ym) => ({
            ym: label(ym), 총전입: valueAt(inflow, ym), 총전출: valueAt(outflow, ym),
          }));
          const lastYm = months[months.length - 1];
          const last12 = months.slice(-12);
          const sum12 = last12.reduce((s, ym) => s + (valueAt(net, ym) || 0), 0);
          const lastNet = valueAt(net, lastYm);
          const signColor = (v) => (v > 0 ? PALETTE.up : v < 0 ? PALETTE.down : PALETTE.textPrimary);
          const fmtSigned = (v) => (v == null ? '-' : `${v > 0 ? '+' : ''}${v.toLocaleString()}명`);
          const detailCodes = ['T30', 'T31', 'T32', 'T40', 'T50'];
          const details = detailCodes
            .map((code) => {
              const rows = pick(code);
              const last = rows[rows.length - 1];
              return last ? { name: last.itmName, value: last.value } : null;
            })
            .filter(Boolean);
          return (
            <div style={styles.card} className="ui-card">
              <h2 style={{ ...styles.sectionTitle, marginBottom: 4 }}>{currentSidoShort} 인구이동 추이 (KOSIS)</h2>
              <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '0 0 10px' }}>
                국내인구이동통계 · {label(months[0])} ~ {label(lastYm)} · 순이동 = 총전입 − 총전출 (시·도 단위)
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginBottom: 12 }}>
                <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px' }}>
                  <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{label(lastYm)} 순이동</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: signColor(lastNet) }}>{fmtSigned(lastNet)}</div>
                </div>
                <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px' }}>
                  <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>최근 {last12.length}개월 누적</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: signColor(sum12) }}>{fmtSigned(sum12)}</div>
                </div>
                <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px' }}>
                  <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{label(lastYm)} 총전입</div>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>{valueAt(inflow, lastYm)?.toLocaleString() ?? '-'}명</div>
                </div>
                <div style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: '8px 10px' }}>
                  <div style={{ fontSize: 10.5, color: PALETTE.textMuted }}>{label(lastYm)} 총전출</div>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>{valueAt(outflow, lastYm)?.toLocaleString() ?? '-'}명</div>
                </div>
              </div>

              <div style={{ fontSize: 11.5, fontWeight: 700, margin: '0 0 4px' }}>월별 순이동</div>
              <div style={{ width: '100%', height: 150 }}>
                <ResponsiveContainer>
                  <BarChart data={netData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={PALETTE.border} vertical={false} />
                    <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={10} tickLine={false} />
                    <YAxis stroke={PALETTE.textMuted} fontSize={10} tickLine={false} width={52}
                      tickFormatter={(v) => v.toLocaleString()} />
                    <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                      labelStyle={{ color: PALETTE.textPrimary }}
                      formatter={(v) => fmtSigned(v)} />
                    <Bar dataKey="순이동" radius={[3, 3, 0, 0]}>
                      {netData.map((d, i) => <Cell key={i} fill={d.순이동 >= 0 ? PALETTE.up : PALETTE.down} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div style={{ fontSize: 11.5, fontWeight: 700, margin: '10px 0 4px' }}>총전입 · 총전출</div>
              <div style={{ width: '100%', height: 150 }}>
                <ResponsiveContainer>
                  <LineChart data={flowData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={PALETTE.border} vertical={false} />
                    <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={10} tickLine={false} />
                    <YAxis stroke={PALETTE.textMuted} fontSize={10} tickLine={false} width={52}
                      tickFormatter={(v) => v.toLocaleString()} domain={['auto', 'auto']} />
                    <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                      labelStyle={{ color: PALETTE.textPrimary }}
                      formatter={(v) => `${v?.toLocaleString()}명`} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Line type="monotone" dataKey="총전입" stroke={PALETTE.up} strokeWidth={2} dot={false} connectNulls />
                    <Line type="monotone" dataKey="총전출" stroke={PALETTE.down} strokeWidth={2} dot={false} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {details.length > 0 && (
                <details style={{ marginTop: 10 }}>
                  <summary style={{ fontSize: 11.5, cursor: 'pointer', color: PALETTE.textSecondary }}>세부 항목 ({label(lastYm)})</summary>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {details.map((d) => (
                      <span key={d.name} style={{ ...styles.chip, fontSize: 11, padding: '3px 9px' }}>
                        {d.name} {d.value.toLocaleString()}명
                      </span>
                    ))}
                  </div>
                  <p style={{ fontSize: 9.5, color: PALETTE.textMuted, margin: '6px 0 0' }}>
                    시도내이동의 시군구간 전입·전출은 같은 시·도 안의 이동이라 값이 항상 같아요.
                  </p>
                </details>
              )}
            </div>
          );
        })()}

        {status === 'done' && isRatio && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>선택 지역 평균 전세가율</div>
                <div style={styles.kpiValue}>{ratioKpis.avg != null ? `${ratioKpis.avg.toFixed(1)}%` : '-'}</div>
              </div>
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>전세가율 최고 지역</div>
                <div style={{ ...styles.kpiValue, fontSize: 16 }}>
                  {ratioKpis.highest ? `${ratioKpis.highest.name} ${ratioKpis.highest.ratio.toFixed(1)}%` : '-'}
                </div>
              </div>
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>전세가율 최저 지역</div>
                <div style={{ ...styles.kpiValue, fontSize: 16 }}>
                  {ratioKpis.lowest ? `${ratioKpis.lowest.name} ${ratioKpis.lowest.ratio.toFixed(1)}%` : '-'}
                </div>
              </div>
            </div>


            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>전세가율 추이 (%)</h2>
              <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '-6px 0 12px' }}>
                해당 월 평균 전세보증금 ÷ 평균 매매가 × 100. 면적·평형 보정은 하지 않은 단순 평균 기준입니다.
              </p>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={ratioChartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={PALETTE.border} vertical={false} />
                    <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} />
                    <YAxis stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={44} unit="%" />
                    <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                      labelStyle={{ color: PALETTE.textPrimary }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {selected.map((code, i) => (
                      <Line key={code} type="monotone" dataKey={labelFor(code)}
                        stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={2} dot={{ r: 2 }} connectNulls />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>지역별 전세가율 순위</h2>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={styles.th}>지역</th>
                    <th style={styles.th}>매매 평균가</th>
                    <th style={styles.th}>전세 평균가</th>
                    <th style={styles.th}>전세가율</th>
                  </tr>
                </thead>
                <tbody>
                  {ratioRanking.map((r) => (
                    <tr key={r.code}>
                      <td style={styles.td}>{r.name}</td>
                      <td style={styles.td}>{r.avgSale != null ? fmtWon(r.avgSale) : '-'}</td>
                      <td style={styles.td}>{r.avgJeonse != null ? fmtWon(r.avgJeonse) : '-'}</td>
                      <td style={styles.td}>{r.ratio != null ? `${r.ratio.toFixed(1)}%` : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </>
        )}

        {status === 'done' && isRone && (
          <>
            {roneUnmapped.length > 0 && (
              <div style={{
                display: 'flex', gap: 8, fontSize: 12, color: PALETTE.down,
                background: PALETTE.accentSoft, border: `1px solid ${PALETTE.accent}`, borderRadius: 10, padding: 10,
              }}>
                <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>이 통계를 아직 지원하지 않는 지역: {roneUnmapped.map(labelFor).join(', ')}</span>
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>선택 지역 평균매매가격 평균</div>
                <div style={styles.kpiValue}>
                  {roneKpis.avg != null ? `${Math.round(roneKpis.avg).toLocaleString()}만원` : '-'}
                </div>
              </div>
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>기간 내 최고 상승</div>
                <div style={{ ...styles.kpiValue, fontSize: 16, color: PALETTE.up, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <TrendingUp size={15} />
                  {roneKpis.rising ? `${roneKpis.rising.name} ${fmtPct(roneKpis.rising.change)}` : '-'}
                </div>
              </div>
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>기간 내 최고 하락</div>
                <div style={{ ...styles.kpiValue, fontSize: 16, color: PALETTE.down, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <TrendingDown size={15} />
                  {roneKpis.falling ? `${roneKpis.falling.name} ${fmtPct(roneKpis.falling.change)}` : '-'}
                </div>
              </div>
            </div>


            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>평균매매가격 추이 (한국부동산원, 만원)</h2>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={roneChartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={PALETTE.border} vertical={false} />
                    <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} />
                    <YAxis
                      stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={60}
                      tickFormatter={(v) => v.toLocaleString()}
                      domain={['auto', 'auto']}
                    />
                    <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                      labelStyle={{ color: PALETTE.textPrimary }}
                      formatter={(v) => (v == null ? '-' : `${Math.round(v).toLocaleString()}만원`)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {selected.filter((c) => !roneUnmapped.includes(c)).map((code, i) => (
                      <Line key={code} type="monotone" dataKey={labelFor(code)}
                        stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={2} dot={{ r: 2 }} connectNulls />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>지역별 순위</h2>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={styles.th}>지역</th>
                    <th style={styles.th}>최근월 평균매매가격</th>
                    <th style={styles.th}>기간 등락률</th>
                  </tr>
                </thead>
                <tbody>
                  {roneRanking.map((r) => (
                    <tr key={r.code}>
                      <td style={styles.td}>{r.name}</td>
                      <td style={styles.td}>
                        {r.unsupported ? '미지원' : r.latest != null ? `${Math.round(r.latest).toLocaleString()}만원` : '-'}
                      </td>
                      <td style={{ ...styles.td, color: r.change > 0 ? PALETTE.up : r.change < 0 ? PALETTE.down : PALETTE.textSecondary }}>
                        {r.unsupported ? '-' : fmtPct(r.change)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>
          </>
        )}

        {status === 'done' && !isRone && !isRatio && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>조회된 거래 건수</div>
                <div style={styles.kpiValue}>{kpis.totalCount.toLocaleString()}건</div>
              </div>
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>선택 지역 평균 {unitLabel}</div>
                <div style={styles.kpiValue}>{kpis.avgPyeongAll ? fmtWon(kpis.avgPyeongAll) : '-'}</div>
              </div>
              {isRent && (
                <div style={styles.card} className="ui-card">
                  <div style={styles.kpiLabel}>평균 월세 (월세 있는 거래)</div>
                  <div style={styles.kpiValue}>{kpis.avgMonthlyRent ? `${Math.round(kpis.avgMonthlyRent).toLocaleString()}만` : '-'}</div>
                </div>
              )}
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>기간 내 최고 상승</div>
                <div style={{ ...styles.kpiValue, fontSize: 16, color: PALETTE.up, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <TrendingUp size={15} />
                  {kpis.rising ? `${kpis.rising.name} ${fmtPct(kpis.rising.change)}` : '-'}
                </div>
              </div>
              <div style={styles.card} className="ui-card">
                <div style={styles.kpiLabel}>기간 내 최고 하락</div>
                <div style={{ ...styles.kpiValue, fontSize: 16, color: PALETTE.down, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <TrendingDown size={15} />
                  {kpis.falling ? `${kpis.falling.name} ${fmtPct(kpis.falling.change)}` : '-'}
                </div>
              </div>
            </div>


            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>
                {unitLabel} 추이 (만원/3.3㎡, 공급면적 기준{isRent ? ', 전세 거래 기준' : ''})
              </h2>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <LineChart data={chartData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke={PALETTE.border} vertical={false} />
                    <XAxis dataKey="ym" stroke={PALETTE.textMuted} fontSize={11} tickLine={false} />
                    <YAxis stroke={PALETTE.textMuted} fontSize={11} tickLine={false} width={50} domain={['auto', 'auto']}
                      tickFormatter={(v) => Math.round(v).toLocaleString()} />
                    <Tooltip contentStyle={{ background: PALETTE.panelAlt, border: `1px solid ${PALETTE.border}`, fontSize: 12 }}
                      labelStyle={{ color: PALETTE.textPrimary }}
                      formatter={(v) => (v == null ? '-' : `${Math.round(v).toLocaleString()}만원`)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {selected.map((code, i) => (
                      <Line key={code} type="monotone" dataKey={labelFor(code)}
                        stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={2} dot={{ r: 2 }} connectNulls />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>지역별 순위</h2>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={styles.th}>지역</th>
                    <th style={styles.th}>최근월 {unitLabel}</th>
                    <th style={styles.th}>기간 등락률</th>
                    <th style={styles.th}>거래건수</th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.map((r) => (
                    <tr key={r.code}>
                      <td style={styles.td}>{r.name}</td>
                      <td style={styles.td}>{r.latestAvgPyeong ? fmtWon(r.latestAvgPyeong) : '-'}</td>
                      <td style={{ ...styles.td, color: r.change > 0 ? PALETTE.up : r.change < 0 ? PALETTE.down : PALETTE.textSecondary }}>
                        {fmtPct(r.change)}
                      </td>
                      <td style={styles.td}>{r.totalCount.toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </div>

            <div style={styles.card} className="ui-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: PALETTE.textSecondary }}>{isRent ? '보증금' : '매매가'} 금액대 (억원)</span>
                <input
                  type="number"
                  min="0"
                  placeholder="최소"
                  value={priceRange.min}
                  onChange={(e) => setPriceRange((p) => ({ ...p, min: e.target.value }))}
                  style={{ ...styles.select, width: 76, padding: '6px 8px' }}
                />
                <span style={{ color: PALETTE.textMuted }}>~</span>
                <input
                  type="number"
                  min="0"
                  placeholder="최대"
                  value={priceRange.max}
                  onChange={(e) => setPriceRange((p) => ({ ...p, max: e.target.value }))}
                  style={{ ...styles.select, width: 76, padding: '6px 8px' }}
                />
                {(priceRange.min !== '' || priceRange.max !== '') && (
                  <button
                    onClick={() => setPriceRange({ min: '', max: '' })}
                    style={{ border: `1px solid ${PALETTE.border}`, background: PALETTE.panelAlt, borderRadius: 8, padding: '5px 10px', fontSize: 11.5, cursor: 'pointer', color: PALETTE.textSecondary }}
                  >
                    필터 해제
                  </button>
                )}
                <span style={{ fontSize: 11, color: PALETTE.textMuted }}>
                  {allTxFiltered.length.toLocaleString()}건 표시 중
                </span>
              </div>
            </div>

            {undervaluedPicks.length > 0 && (
              <div style={styles.card} className="ui-card">
                <h2 style={styles.sectionTitle}>가격 비교군 하위권 단지</h2>
                <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '-6px 0 12px' }}>
                  같은 지역·비슷한 평형 단지들과 비교했을 때 평당가가 상대적으로 낮은 단지예요. 공식 시세평가가 아니라 지금 조회된 데이터 안에서의 참고용 점수예요.
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
                  {undervaluedPicks.map((c) => (
                    <div
                      key={`${c.regionCode}|${c.dong}|${c.apt}`}
                      style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 12, cursor: 'pointer' }}
                      onClick={() => setSelectedApt({ apt: c.apt, dong: c.dong, regionCode: c.regionCode })}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>{c.apt}</div>
                        <ZBadge z={c.z} />
                      </div>
                      <div style={{ fontSize: 10.5, color: PALETTE.textMuted, marginTop: 2 }}>{labelFor(c.regionCode)} {c.dong}</div>
                      <div style={{ fontSize: 13, fontWeight: 800, marginTop: 6 }}>{fmtManwon(Math.round(c.unitPrice))}/평</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {crossDealStats.length > 0 && (
              <div style={styles.card} className="ui-card">
                <h2 style={styles.sectionTitle}>매매 ↔ 전세 평당가 비교</h2>
                <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '-6px 0 12px' }}>
                  선택하신 지역의 최근월 매매 평당가와 전세 평당가예요 (전세가율 = 전세/매매 × 100).
                </p>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
                  {crossDealStats.map((c) => (
                    <div key={c.code} style={{ background: PALETTE.panelAlt, borderRadius: 10, padding: 12 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>{c.name}</div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span style={{ color: PALETTE.accentDark }}>매매 {fmtManwon(Math.round(c.salePyeong))}</span>
                        <span style={{ color: '#3182F7' }}>전세 {fmtManwon(Math.round(c.jeonsePyeong))}</span>
                      </div>
                      <div style={{ fontSize: 11, color: PALETTE.textMuted, marginTop: 4 }}>전세가율 {c.ratio.toFixed(1)}%</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={styles.card} className="ui-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <h2 style={{ ...styles.sectionTitle, margin: 0 }}>단지별 비교</h2>
                <select
                  value={complexSort}
                  onChange={(e) => setComplexSort(e.target.value)}
                  style={{ ...styles.select, width: 'auto', fontSize: 12, padding: '6px 8px' }}
                >
                  <option value="price">평당가 낮은순</option>
                  <option value="change">상승률 높은순</option>
                  <option value="recent">최근 거래순</option>
                </select>
              </div>
              <p style={{ fontSize: 11, color: PALETTE.textMuted, margin: '8px 0 12px' }}>
                {{
                  price: '값이 비슷한 단지끼리 가까이 있어서 한눈에 비교하기 좋아요.',
                  change: '조회 기간 내 가격이 많이 오른 단지부터 보여드려요.',
                  recent: '가장 최근에 거래된 단지부터 보여드려요.',
                }[complexSort]} 단지명을 누르면 상세 내역이 열립니다.
              </p>
              <div style={{ maxHeight: 320, overflowY: 'auto', overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={{ ...styles.th, width: 70 }}>지역</th>
                      <th style={{ ...styles.th, width: 200 }}>단지명</th>
                      <th style={{ ...styles.th, width: 60 }}>동</th>
                      <th style={{ ...styles.th, width: 50 }}>층</th>
                      <th style={{ ...styles.th, width: 130 }}>전용면적</th>
                      <th style={{ ...styles.th, width: 120 }}>최근 {isRent ? '보증금' : '거래금액'}</th>
                      <th style={{ ...styles.th, width: 80 }}>등락률</th>
                      <th style={{ ...styles.th, width: 90 }}>최근 계약일</th>
                      <th style={{ ...styles.th, width: 70 }}>거래건수</th>
                      <th style={{ ...styles.th, width: 110 }}>층 분포</th>
                      <th style={{ ...styles.th, width: 78 }}>참고 평가</th>
                      <th style={{ ...styles.th, width: 90 }}>추이</th>
                    </tr>
                  </thead>
                  <tbody>
                    {complexCompare.map((c, i) => (
                      <tr key={i}>
                        <td style={styles.td}>{labelFor(c.regionCode)}</td>
                        <td
                          style={{ ...styles.td, color: PALETTE.accent, cursor: 'pointer', textDecoration: 'underline' }}
                          onClick={() => setSelectedApt({ apt: c.apt, dong: c.dong, regionCode: c.regionCode })}
                        >
                          {c.apt} ({c.dong})
                        </td>
                        <td style={styles.td}>{c.aptDong ? `${c.aptDong}동` : '-'}</td>
                        <td style={styles.td}>{c.floor}층</td>
                        <td style={styles.td}>{fmtArea(c.area)}</td>
                        <td style={styles.td}>{fmtManwon(isRent ? c.deposit : c.amount)}</td>
                        <td style={{ ...styles.td, color: c.change > 0 ? PALETTE.up : c.change < 0 ? PALETTE.down : PALETTE.textPrimary }}>
                          {fmtPct(c.change)}
                        </td>
                        <td style={styles.td}>{c.year}.{c.month}.{c.day}</td>
                        <td style={styles.td}>{c.count}</td>
                      <td style={styles.td}>{floorDistLabel(c.floorDist)}</td>
                      <td style={styles.td}><ZBadge z={complexValuation[`${c.regionCode}|${c.dong}|${c.apt}`]} /></td>
                      <td style={styles.td}><Sparkline points={complexSparklines[`${c.regionCode}|${c.dong}|${c.apt}`]} /></td>
                      </tr>
                    ))}
                    {complexCompare.length === 0 && (
                      <tr><td style={styles.td} colSpan={11}>비교할 단지가 없습니다.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={styles.card} className="ui-card">
              <h2 style={styles.sectionTitle}>최근 거래 내역</h2>
              <div style={{ maxHeight: 320, overflowY: 'auto', overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={{ ...styles.th, width: 70 }}>지역</th>
                      <th style={{ ...styles.th, width: 200 }}>단지명</th>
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
                    {recentTx.map((t, i) => (
                      <tr key={i}>
                        <td style={styles.td}>{labelFor(t.regionCode)}</td>
                        <td style={{ ...styles.td, color: PALETTE.accent, cursor: 'pointer', textDecoration: 'underline' }}
                          onClick={() => setSelectedApt({ apt: t.apt, dong: t.dong, regionCode: t.regionCode })}>
                          {t.apt} ({t.dong})
                        </td>
                        <td style={styles.td}>{t.aptDong ? `${t.aptDong}동` : '-'}</td>
                        <td style={styles.td}>{t.year}.{t.month}.{t.day}</td>
                        <td style={styles.td}>{fmtArea(t.area)}</td>
                        <td style={styles.td}>{t.floor}층</td>
                        {isRent ? (
                          <>
                            <td style={styles.td}>{t.isJeonse ? '전세' : '월세'}</td>
                            <td style={styles.td}>{fmtManwon(t.deposit)}</td>
                            <td style={styles.td}>{t.isJeonse ? '-' : `${t.monthlyRent.toLocaleString()}만원`}</td>
                          </>
                        ) : (
                          <td style={styles.td}>{fmtManwon(t.amount)}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {status === 'idle' && (
          <div style={{ ...styles.card, textAlign: 'center', padding: '60px 20px', color: PALETTE.textMuted }} className="ui-card">
            <Building2 size={28} color={PALETTE.border} style={{ marginBottom: 10 }} />
            <div style={{ fontSize: 14 }}>아직 조회된 데이터가 없어요</div>
            <div style={{ fontSize: 12, marginTop: 4 }}>조건 패널(폰은 위쪽 "조건 패널 펼치기")에서 지역과 기간을 정하고 "데이터 조회"를 눌러주세요.</div>
          </div>
        )}

        {status === 'loading' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} style={styles.card} className="ui-card">
                <div className="skeleton" style={{ width: '60%', height: 11, marginBottom: 10 }} />
                <div className="skeleton" style={{ width: '80%', height: 24 }} />
              </div>
            ))}
          </div>
        )}
      </main>
      )}

      {selectedApt && (
        <ComplexDetail
          variant={viewMode === 'map' ? 'panel' : 'modal'}
          onPanelInsetChange={setDetailInset}
          selectedApt={selectedApt} setSelectedApt={setSelectedApt}
          aptHistory={aptHistory} aptHistoryLoading={aptHistoryLoading} aptHistoryFullRange={aptHistoryFullRange}
          aptHistoryFiltered={aptHistoryFiltered} aptHistoryAreaOptions={aptHistoryAreaOptions}
          loadFullAptHistory={loadFullAptHistory}
          aptSummary={aptSummary} aptTrendData={aptTrendData} aptTrendByArea={aptTrendByArea} aptVolumeData={aptVolumeData}
          isRent={isRent} isRatio={isRatio} isRone={isRone}
          calcPriceInput={calcPriceInput} setCalcPriceInput={setCalcPriceInput}
          tradeUpCurrentPrice={tradeUpCurrentPrice} setTradeUpCurrentPrice={setTradeUpCurrentPrice}
          tradeUpLoanBalance={tradeUpLoanBalance} setTradeUpLoanBalance={setTradeUpLoanBalance}
          tradeUpTargetPrice={tradeUpTargetPrice} setTradeUpTargetPrice={setTradeUpTargetPrice}
          terrainInfo={terrainInfo} terrainLoading={terrainLoading} winterSun={winterSun}
          poiInfo={poiInfo} poiLoading={poiLoading}
          gongsiInfo={gongsiInfo} gongsiLoading={gongsiLoading}
          aptBasicInfo={aptBasicInfo} nearestStationInfo={nearestStationInfo} locSummary={locSummary}
          nearbySchools={nearbySchools} schoolsLoading={schoolsLoading}
          nearbyRadius={nearbyRadius} setNearbyRadius={setNearbyRadius}
          nearbyComplexes={nearbyComplexes} radiusSummary={radiusSummary} peer34={peer34}
          similarComplexes={similarComplexes}
          tradeEndpoint={isSilv ? '/api/silv-trades' : propertyType === 'offi' ? '/api/offi-trades' : '/api/trades'}
          rentEndpoint={isSilv ? null : propertyType === 'offi' ? '/api/offi-rents' : '/api/rents'}
          pinnedComplexes={pinnedComplexes} setPinnedComplexes={setPinnedComplexes}
          isStarred={isStarredApt(selectedApt)} onToggleStar={() => toggleStarApt(selectedApt)}
          dailyNews={detailNews}
          setMapFocusKeys={setMapFocusKeys} setViewMode={setViewMode}
          aptJeonseInfo={aptJeonseInfo}
          alertFormOpen={alertFormOpen} setAlertFormOpen={setAlertFormOpen}
          alertDirection={alertDirection} setAlertDirection={setAlertDirection}
          alertTargetPrice={alertTargetPrice} setAlertTargetPrice={setAlertTargetPrice}
          alertSaving={alertSaving} submitAlert={submitAlert}
          historyAreaFilter={historyAreaFilter} setHistoryAreaFilter={setHistoryAreaFilter}
          historyListLimit={historyListLimit} setHistoryListLimit={setHistoryListLimit}
          trendViewMode={trendViewMode} setTrendViewMode={setTrendViewMode}
          styles={styles}
        />
      )}

      {/* CSS 문자열은 dangerouslySetInnerHTML로 넣는다: <style>{`...`}</style>로 쓰면 서버가 '>'를 '&gt;'로
          바꿔 써서 브라우저가 읽은 값과 달라져 하이드레이션 에러(#425/#418/#423)가 난다. */}
      <style dangerouslySetInnerHTML={{ __html: `
        .header-search input { transition: width 0.2s ease; }
        .header-search input:focus { width: 230px !important; }
        @media print {
          .no-print { display: none !important; }
          body { background: #fff !important; }
        }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes fadeInUp { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes shimmer { 0% { background-position: -200px 0; } 100% { background-position: 200px 0; } }
        .ui-card:hover { box-shadow: 0 6px 16px rgba(33,31,26,0.08); transform: translateY(-1px); }
        /* v221: 카드가 좁아져도 글자가 카드 밖으로 넘치지 않게(격자 칸 안에서 줄어들고, 끊을 곳 없는 긴 글자는 줄바꿈) */
        .ui-card { min-width: 0; overflow-wrap: break-word; }
        .ui-btn:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 4px 10px rgba(37,99,235,0.32); }
        .ui-btn:active:not(:disabled) { transform: translateY(0); opacity: 0.92; }
        .ui-btn:disabled { opacity: 0.65; cursor: default; }
        .skeleton {
          background: linear-gradient(90deg, ${PALETTE.panelAlt} 25%, ${PALETTE.border} 50%, ${PALETTE.panelAlt} 75%);
          background-size: 400px 100%;
          animation: shimmer 1.3s infinite linear;
          border-radius: 6px;
        }
        .spin { animation: spin 1s linear infinite; }
        /* 손가락으로 누르는 화면(터치)에서는 새 컴포넌트의 작은 버튼을 키운다 */
        @media (pointer: coarse) {
          .fw-btn { width: 40px !important; height: 40px !important; }
          .ds-chip { padding: 9px 14px !important; font-size: 12.5px !important; }
          .ds-header { padding: 12px 0 !important; }
          .pcd-btn { padding: 10px 12px !important; font-size: 12.5px !important; }
        }
        @media (max-width: 720px) {
          .hero-wrap { flex-direction: column !important; height: calc(100vh - ${HEADER_HEIGHT + 60}px) !important; }
          .dash-sidebar-fixed {
            /* v239: 좌우 여백(20px×2)까지 100% 안에 — 예전엔 폰에서 폭 415px로 화면(375px) 오른쪽이 잘렸다 */
            box-sizing: border-box !important;
            width: 100% !important; height: 58vh !important; border-right: none !important;
            border-bottom: 1px solid ${PALETTE.border};
          }
          .dash-main { padding: 16px !important; }
          .dash-title { font-size: 20px !important; }
          /* 폰 하단 탭바(v183): 상단 메뉴 대신 화면 아래 5칸. 지도(.hero-wrap)는 그만큼 낮추고, 다른 탭은 본문 아래 여백으로 비켜준다. */
          .main-nav { display: none !important; }
          .mobile-tabbar {
            display: grid !important; grid-template-columns: repeat(5, 1fr);
            position: fixed; left: 0; right: 0; bottom: 0; z-index: 190;
            height: calc(60px + env(safe-area-inset-bottom)); padding-bottom: env(safe-area-inset-bottom);
            background: ${PALETTE.panel}; border-top: 1px solid ${PALETTE.border}; box-shadow: 0 -2px 10px rgba(0,0,0,0.06);
          }
          .mobile-tab { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; border: none; background: none; color: ${PALETTE.textMuted}; font-size: 11px; font-weight: 600; cursor: pointer; }
          .mobile-tab.on { color: ${PALETTE.accent}; font-weight: 800; }
          .mobile-more-sheet { display: block !important; position: fixed; inset: 0; z-index: 189; background: rgba(0,0,0,0.25); }
          .mobile-more-panel { position: absolute; left: 8px; right: 8px; bottom: calc(68px + env(safe-area-inset-bottom)); display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 8px; background: ${PALETTE.panel}; border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,0.2); }
          .mobile-more-item { padding: 14px 10px; border: none; border-radius: 8px; background: ${PALETTE.panelAlt}; font-size: 14px; font-weight: 700; color: ${PALETTE.textPrimary}; cursor: pointer; }
          .mobile-more-item.on { background: #FDECEC; color: ${PALETTE.accent}; }
          body { padding-bottom: calc(60px + env(safe-area-inset-bottom)); }
          .header-search { display: none !important; }
          .mobile-search-toggle { display: inline-flex !important; }
          .mobile-search-row { display: block !important; }
          .map-complex-panel { width: 240px !important; top: 68px !important; bottom: 12px !important; }
          .map-status-card, .map-status-reopen { display: none !important; }
          .map-portal-toolbar { top: 8px !important; left: 8px !important; right: 8px !important; }
          .map-filter-row { max-width: 100% !important; }
          /* v306: 폰에서는 거래유형 줄과 필터·레이어 줄을 두 줄로(가로로 넘쳐 레이어 버튼이 안 보였다) */
          .map-filter-row { flex-wrap: wrap !important; overflow-x: visible !important; row-gap: 5px !important; }
          /* 세로로 쌓이는 모바일 배치에서 접힌 패널의 펼치기 버튼(폭 28px·높이 100%)이 화면 전체 높이를 차지해 지도를 밀어냈다 */
          .panel-expand-btn { width: 100% !important; height: 36px !important; flex-shrink: 0; border-right: none !important; border-bottom: 1px solid ${PALETTE.border} !important; }
          /* 폰 지도 화면(v175): 접힌 패널은 "조건 설정" 막대, 펼친 패널 아래엔 "지도 크게 보기" 막대. 접은 목록은 머리글만, 타임머신은 목록과 안 겹치게. */
          .panel-expand-label { display: inline !important; margin-left: 6px; font-size: 13px; font-weight: 700; color: ${PALETTE.textPrimary}; }
          .panel-collapse-mobile { display: block !important; width: 100%; height: 36px; flex-shrink: 0; border: none; border-bottom: 1px solid ${PALETTE.border}; background: ${PALETTE.panel}; font-size: 13px; font-weight: 700; color: ${PALETTE.textPrimary}; cursor: pointer; }
          .map-complex-panel.is-min { bottom: auto !important; height: auto !important; }
          .map-timeline { right: 256px !important; }
        }
        @media (max-width: 520px) {
          .map-complex-panel { left: 8px !important; right: 8px !important; width: auto !important; top: auto !important; height: 34vh !important; bottom: 8px !important; }
          .map-complex-panel.is-min { top: auto !important; bottom: 28px !important; height: auto !important; } /* 아래 네이버 로고·축척이 보이게(v187) */
          .map-timeline { right: 8px !important; bottom: calc(34vh + 16px) !important; }
          .map-portal-toolbar { right: 8px !important; }
          .portal-pill { padding: 7px 9px !important; }
          .pcd-root { bottom: calc(34vh + 16px) !important; } /* 목록 시트(34vh) 위로 올려 겹치지 않게 */
          /* 목록을 접으면(머리글만 약 50px) 타임머신·비교함도 아래로 내린다(v186) */
          .hero-wrap:has(.map-complex-panel.is-min) .map-timeline,
          .hero-wrap:has(.map-complex-panel.is-min) .pcd-root { bottom: 82px !important; }
        }
      ` }} />
    </div>
  );
}
