const RONE_BASE = 'https://www.reb.or.kr/r-one/openapi/SttsApiTblData.do';

// v232: 지역 구분(CLS_ID) 없이 한 번에 모든 지역의 값을 받는다(지도 말풍선용). 12시간 저장해 쓴다.
// → [{ clsId, ym, value(만원), name }]
// v310: page(기본 1) — 한 쪽 1000줄이라 여러 달을 받으면 다음 쪽이 필요하다(market-watch)
export async function fetchRoneAllRegions({ key, statblId, itmId, startYm, endYm, page = 1 }) {
  const url = `${RONE_BASE}?STATBL_ID=${statblId}&DTACYCLE_CD=MM`
    + `&ITM_ID=${itmId}&START_WRTTIME=${startYm}&END_WRTTIME=${endYm}`
    + `&pIndex=${page}&pSize=1000&KEY=${encodeURIComponent(key)}&Type=json`;
  const res = await fetch(url, { next: { revalidate: 43200 } });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch (e) { throw new Error('R-ONE 응답을 해석할 수 없습니다 (JSON 파싱 실패)'); }
  if (json.RESULT) throw new Error(json.RESULT.MESSAGE || `오류: ${json.RESULT.CODE}`);
  const blocks = json.SttsApiTblData || [];
  const rows = blocks.find((b) => b.row)?.row || [];
  return rows.map((r) => ({
    clsId: String(r.CLS_ID),
    ym: r.WRTTIME_IDTFR_ID,
    value: r.UI_NM === '천원' ? Number(r.DTA_VAL) / 10 : Number(r.DTA_VAL),
    name: r.CLS_FULLNM || r.CLS_NM,
  }));
}

export async function fetchRoneSeries({ key, statblId, itmId, clsId, startYm, endYm }) {
  const url = `${RONE_BASE}?STATBL_ID=${statblId}&DTACYCLE_CD=MM&CLS_ID=${clsId}`
    + `&ITM_ID=${itmId}&START_WRTTIME=${startYm}&END_WRTTIME=${endYm}`
    + `&KEY=${encodeURIComponent(key)}&Type=json`;

  const res = await fetch(url);
  const text = await res.text();

  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new Error('R-ONE 응답을 해석할 수 없습니다 (JSON 파싱 실패)');
  }

  if (json.RESULT) {
    throw new Error(json.RESULT.MESSAGE || `오류: ${json.RESULT.CODE}`);
  }

  const blocks = json.SttsApiTblData || [];
  const headBlock = blocks.find((b) => b.head);
  const rowBlock = blocks.find((b) => b.row);
  const resultInfo = headBlock?.head?.find((h) => h.RESULT)?.RESULT;
  if (resultInfo && resultInfo.CODE && resultInfo.CODE !== 'INFO-000') {
    throw new Error(resultInfo.MESSAGE || resultInfo.CODE);
  }

  const rows = rowBlock?.row || [];
  return rows.map((r) => ({
    ym: r.WRTTIME_IDTFR_ID,
    ymDesc: r.WRTTIME_DESC,
    // 한국부동산원 R-ONE 응답은 보통 "천원" 단위로 내려오는데, 사이트 전체가 "만원" 단위로
    // 통일돼 있으므로 여기서 한 번에 변환해서 이후 화면(KPI/차트/랭킹)이 전부 맞게 만든다.
    value: r.UI_NM === '천원' ? Number(r.DTA_VAL) / 10 : Number(r.DTA_VAL),
    unit: r.UI_NM === '천원' ? '만원' : r.UI_NM,
    regionName: r.CLS_FULLNM || r.CLS_NM,
  }));
}

// v309: 통계표 목록(SttsApiTbl)과 주기를 고를 수 있는 자료 조회. 브리핑용 /api/market-watch가 쓴다.
// 오류 문장에 요청 주소(키 포함)를 넣지 않는다 — 결과 코드만.
async function roneJson(path, params, revalidate) {
  const qs = Object.entries(params).filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  const res = await fetch(`https://www.reb.or.kr/r-one/openapi/${path}?${qs}`, { next: { revalidate } });
  if (!res.ok) throw new Error(`RONE_HTTP_${res.status}`);
  let json;
  try { json = JSON.parse(await res.text()); } catch (e) { throw new Error('RONE_PARSE_ERROR'); }
  if (json.RESULT) throw new Error(String(json.RESULT.CODE || 'RONE_ERROR').replace(/[^A-Z0-9_-]/gi, ''));
  const blocks = Object.values(json).find(Array.isArray) || [];
  const head = blocks.find((b) => b.head)?.head?.find((h) => h.RESULT)?.RESULT;
  if (head?.CODE && head.CODE !== 'INFO-000') throw new Error(String(head.CODE).replace(/[^A-Z0-9_-]/gi, ''));
  const total = Number(blocks.find((b) => b.head)?.head?.find((h) => h.list_total_count != null)?.list_total_count) || null;
  return { rows: blocks.find((b) => b.row)?.row || [], total };
}

export async function fetchRoneTables({ key, page = 1, size = 1000 }) {
  return roneJson('SttsApiTbl.do', { KEY: key, Type: 'json', pIndex: page, pSize: size }, 86400);
}

export async function fetchRoneRows({ key, statblId, cycle, clsId, itmId, start, end, size = 1000, page = 1 }) {
  const { rows } = await roneJson('SttsApiTblData.do', {
    KEY: key, Type: 'json', STATBL_ID: statblId, DTACYCLE_CD: cycle, CLS_ID: clsId, ITM_ID: itmId,
    START_WRTTIME: start, END_WRTTIME: end, pIndex: page, pSize: size,
  }, 21600);
  return rows;
}
