import { uniqueRegionLabel } from './regions';
import { withNewName } from './region-rename';
import { roneRegionLabel } from './rone-regions';
import { supplyPyeong } from './pyeong';
import { loanLimit } from './loan-limit';

// page.jsx와 components/ComplexDetail.jsx가 공통으로 쓰는 순수 상수·함수들을 모아둔 곳.
// 두 파일이 서로를 바로 import하면 순환참조가 생기므로, 공유할 것들은 여기로 빼서
// 둘 다 이 파일만 바라보게 한다.

export const LINE_COLORS = ['#C79A46', '#5B8AA6', '#B85C4A', '#6B8F5E', '#8B7EC8', '#C4763A', '#2F9C95', '#C2569B'];
export const SIDO_SHORT_NAMES = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
export const LISTING_STATUSES = ['관심', '현장확인', '협의중', '보류', '제외'];
export const VISIT_CHECK_ITEMS = ['주차', '소음', '일조', '관리상태', '동간거리', '주변환경'];
export const VISIT_RATINGS = ['좋음', '보통', '나쁨'];

export const PALETTE = {
  bg: '#F3F6FB',
  panel: '#FFFFFF',
  panelAlt: '#F0F4FA',
  border: '#E1E7F0',
  borderStrong: '#C9D3E1',
  textPrimary: '#0F1B33',
  textSecondary: '#55657F',
  textMuted: '#93A1B8',
  up: '#EF4444',
  down: '#3B6FE0',
  accent: '#2563EB', // v243: 사이트 전체 푸른 톤(예전 빨강). 오름=빨강(up)·내림=파랑(down) 의미 색은 그대로
  accentDark: '#1D4ED8',
  accentSoft: '#EAF1FF',
};

// v242: 단지 상세(지도 탭) 푸른 톤 — 사용자 요청 "기본 톤은 푸른 색". 오르면 빨강·내리면 파랑(PALETTE.up/down)은 그대로 둔다.
export const BLUE = {
  primary: '#2563EB',
  deep: '#1E3A8A',
  dark: '#1D4ED8',
  soft: '#EAF1FF',
  softer: '#F5F8FF',
  line: '#DCE5F3',
  ink: '#0F1B33',
  sub: '#55657F',
  muted: '#93A1B8',
  dot: '#60A5FA',
  tag: '#EEF2F7',
};

export function fmtWon(manwon) {
  if (manwon == null || Number.isNaN(manwon)) return '-';
  const eok = manwon / 10000;
  if (Math.abs(eok) >= 1) return `${eok.toFixed(2)}억`;
  return `${Math.round(manwon).toLocaleString()}만`;
}

export function monthLabel(ym) {
  return `${ym.slice(0, 4)}.${ym.slice(4, 6)}`;
}

// v223: 청약홈의 입주예정월처럼 "202705" 형태를 "2027.05"로. 모양이 다르면 그대로(없으면 '-').
export function fmtYm(v) {
  const s = String(v == null ? '' : v).trim();
  if (/^\d{6}$/.test(s)) return `${s.slice(0, 4)}.${s.slice(4, 6)}`;
  return s || '-';
}

// v223: 표에서 긴 글자(주소·시공사·주택명)는 칸 안에서 줄바꿈한다(기본 td는 줄바꿈 없음이라 표가 옆으로 길어졌다).
export const TD_WRAP = { whiteSpace: 'normal', minWidth: 120, maxWidth: 240, wordBreak: 'keep-all', overflowWrap: 'anywhere', lineHeight: 1.4 };

export function fmtPct(v) {
  if (v == null || Number.isNaN(v)) return '-';
  const s = v > 0 ? '+' : '';
  return `${s}${v.toFixed(1)}%`;
}

// 전용면적(㎡)과 공급면적 기준 평형(추정, v193)을 같이 보여준다 — 84㎡(34평)처럼.
export function fmtArea(area) {
  if (area == null || Number.isNaN(area)) return '-';
  return `${Math.round(area)}㎡(${supplyPyeong(area)}평)`;
}

export function fmtManwon(manwon) {
  if (manwon == null || Number.isNaN(manwon)) return '-';
  return `${Math.round(manwon).toLocaleString()}만원`;
}

// 취득세 대략 계산 (1주택자 기준 표준세율 근사치 + 지방교육세 등). 다주택자 중과, 생애최초 감면 등은
// 반영하지 않은 단순 참고용 수치이며, 실제 세액은 취득 시점 법령과 세무사 확인이 필요하다.
export function calcAcquisitionTax(amountManwon) {
  if (!amountManwon) return null;
  const eok = amountManwon / 10000;
  let rate;
  if (eok <= 6) rate = 1.0;
  else if (eok <= 9) rate = (eok * 2) / 3 - 3;
  else rate = 3.0;
  const acquisitionTax = amountManwon * (rate / 100);
  const localEduTax = acquisitionTax * 0.1;
  const ruralTax = amountManwon * 0.002; // 전용 85㎡ 초과 가정 근사치
  return { rate, acquisitionTax, localEduTax, ruralTax, total: acquisitionTax + localEduTax + ruralTax };
}

// 대출 가능액 대략 추정 (LTV만 반영한 단순 근사치, DSR/DTI·소득·기존대출 등은 미반영).
// v347: 무주택 기준. 수도권·규제지역의 집값별 금액 상한(6억/4억/2억)까지 반영한다.
export function calcLoanEstimate(amountManwon, isRegulated, metro) {
  const r = loanLimit({ price: amountManwon, metro, adjusted: isRegulated });
  return r && { ltv: r.ltv, maxLoan: r.max, capped: r.by === 'cap' };
}

export function slopeClass(deg) {
  if (deg == null) return '';
  if (deg < 5) return '평탄';
  if (deg < 15) return '완경사';
  if (deg < 25) return '중경사';
  return '급경사';
}

export function labelFor(code) {
  return roneRegionLabel(code, uniqueRegionLabel(code));
}

// v368: 표·제목처럼 지역 이름이 혼자 나오는 자리에 쓴다 — "인천 서구 (서해구·검단구)". 비교용 키로는 labelFor를 쓸 것
export const labelWithNew = (code) => withNewName(code, labelFor(code));

// 화면 카드에 표시하는 빌드 번호 — 배포가 실제로 반영됐는지 눈으로 확인하기 위한 값.
export const APP_BUILD = 'v388';

// 상단 고정 헤더 높이(px). 떠 있는 창이 헤더 아래에 깔리지 않도록 같은 값을 쓴다.
export const HEADER_HEIGHT = 58;
