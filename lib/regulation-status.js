// v316: 지역 리포트용 규제 현황. 공공 API가 없어 손으로 관리한다(바뀌면 이 파일과 asOf를 함께 고칠 것).
// 출처 등급: 공식(고시·보도자료 원문) / 언론(원문 미확인). 다른 lib를 import하지 않는다(테스트에서 그대로 쓰려고).

export const REG_AS_OF = '2026.12.29';

// 2025.10.16 국토부 지정(10.15 대책): 서울 25개구 전역 + 경기 12곳 = 조정대상지역 + 투기과열지구,
// 같은 곳이 토지거래허가구역(아파트 중심, 2025.10.20~). 2026.12.17 중앙도시계획위 의결로 2027.6.30까지 연장(12.18 발표, 언론).
const GG_12 = ['과천시', '광명시', '성남시 분당구', '성남시 수정구', '성남시 중원구', '수원시 영통구', '수원시 장안구', '수원시 팔달구', '안양시 동안구', '용인시 수지구', '의왕시', '하남시'];
// 2026.6.30 국토부 발표(언론 여러 곳): 조정대상지역·투기과열지구 추가 지정(2026.7.1~). 경기도 지정 토지거래허가 2026.7.5~2027.12.31
const GG_LAND_2027 = ['화성시 동탄구', '용인시 기흥구', '구리시'];

// 조정대상지역·투기과열지구인지. 규제지역 판단은 사이트 전체가 이 함수 하나만 쓴다(lib/regions.js isRegulatedByCode도).
export function isRegulatedArea(sido, name) {
  return sido === '서울특별시' || (sido === '경기도' && (GG_12.includes(name) || GG_LAND_2027.includes(name)));
}

export function regulationOf(sido, name) {
  const s = String(sido || ''); const n = String(name || '').trim();
  const out = { asOf: REG_AS_OF, adjusted: false, speculative: false, landPermit: null, notes: [], sources: [] };
  const big = s === '서울특별시' || (s === '경기도' && GG_12.includes(n));
  if (isRegulatedArea(s, n)) { out.adjusted = true; out.speculative = true; }
  if (big) {
    out.landPermit = { until: '2027.6.30', scope: '아파트(같은 단지 연립·다세대 포함)', note: '2026.12.31 만료 예정이던 것을 6개월 연장(2026.12.18 발표)' };
    out.sources.push('국토부 2025.10.15 대책, 2026.12.18 연장 발표(언론 보도 기준, 고시 원문 미확인)');
  }
  if (s === '경기도' && GG_LAND_2027.includes(n)) {
    out.landPermit = { until: '2027.12.31', scope: '아파트', note: '경기도 지정(2026.7.5~)' };
    out.sources.push('국토부 2026.6.30 규제지역 추가 지정·경기도 토지거래허가 지정(언론 보도 기준, 고시 원문 미확인)');
  }
  if (s === '경기도' && /^성남시 (수정구|중원구)$/.test(n)) {
    out.notes.push('국토부 2026-106호 토지거래허가(공공주택지구 예정지): 수정구 금토동, 중원구 성남동·하대원동·여수동, 2026.2.3~2031.2.2(언론)');
    out.notes.push('재개발 단독·다가구·일반 빌라는 관리처분 전에는 토허 대상 아님, 관처 후 입주권은 대상(중개사·언론, 원문 미확인)');
  }
  return out;
}
