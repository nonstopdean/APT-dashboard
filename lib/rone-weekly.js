// v314: 한국부동산원 (주) 매매가격지수 전 지역 행 받기(서버 전용). 주간 표는 월간 표와 지역 번호가 달라
// 지역 구분 없이 받고(한 쪽 1000줄, 다음 쪽까지) 이름(CLS_FULLNM)으로 쓴다(v312 market-watch에서 확인한 방식).
import { fetchRoneTables, fetchRoneRows } from './rone';
import { pickWeeklyTable, isoWeekId } from './market-watch';

export async function loadWeeklyIndexRows({ key, weeks = 53, now = new Date(), maxPages = 15 }) {
  let table = null;
  for (let page = 1; page <= 3 && !table; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const { rows, total } = await fetchRoneTables({ key, page });
    table = pickWeeklyTable(rows);
    if (!rows.length || (total && page * 1000 >= total)) break;
  }
  if (!table) throw new Error('WEEKLY_TABLE_NOT_FOUND');
  const start = isoWeekId(new Date(now.getTime() - weeks * 7 * 86400000));
  const end = isoWeekId(now);
  const rows = [];
  let truncated = false;
  for (let page = 1; page <= maxPages; page += 1) {
    let part;
    try {
      // eslint-disable-next-line no-await-in-loop
      part = await fetchRoneRows({ key, statblId: table.id, cycle: 'WK', start, end, size: 1000, page });
    } catch (e) {
      if (page === 1) throw e;
      break; // 다음 쪽이 없으면(자료 없음 응답) 여기까지
    }
    rows.push(...part);
    if (part.length < 1000) break;
    if (page === maxPages) truncated = true;
  }
  return { table, rows, start, end, truncated };
}
