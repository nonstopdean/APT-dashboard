import { publicError } from '../../../lib/safe-error';
import { fetchRegionMonth, runPoolRetry, failedKeysOf, lastNMonths, monthsBetween, withRtmsStore, backupNoticeOf } from '../../../lib/molit';
import { expandRegionCode } from '../../../lib/regions';
import { filterToComplex } from '../../../lib/api-filter';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const codes = (searchParams.get('codes') || '').split(',').map((c) => c.trim()).filter(Boolean);
  const startParam = searchParams.get('start');
  const endParam = searchParams.get('end');

  const serviceKey = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (!serviceKey) {
    return Response.json(
      { error: '서버에 MOLIT_SERVICE_KEY 환경변수가 설정되지 않았습니다.' },
      { status: 500 },
    );
  }
  if (codes.length === 0) {
    return Response.json({ error: '지역 코드가 1개 이상 필요합니다.' }, { status: 400 });
  }

  let months;
  if (startParam && endParam && /^\d{6}$/.test(startParam) && /^\d{6}$/.test(endParam)) {
    months = monthsBetween(startParam, endParam);
    if (months.length === 0) {
      return Response.json({ error: '시작월이 종료월보다 이후입니다.' }, { status: 400 });
    }
  } else {
    const monthCount = Math.min(Math.max(parseInt(searchParams.get('months') || '6', 10), 1), 24);
    months = lastNMonths(monthCount);
  }
  if (months.length > 240) {
    return Response.json({ error: `기간이 너무 깁니다 (${months.length}개월). 240개월(20년) 이하로 설정해주세요.` }, { status: 400 });
  }

  // 시/도 전체(가상 코드)는 실제로 그 시/도의 모든 시/군/구를 대신 호출해야 하므로
  // 여기서 실호출 대상 코드로 펼친다.
  const expansion = {};
  codes.forEach((code) => {
    expansion[code] = expandRegionCode(code);
  });

  const memberSet = new Set();
  Object.values(expansion).forEach((arr) => arr.forEach((c) => memberSet.add(c)));
  const members = [...memberSet];

  const totalCalls = members.length * months.length;
  if (totalCalls > 400) {
    return Response.json(
      { error: `실제 호출 건수(${totalCalls})가 너무 많습니다. 시/도 전체 선택 시에는 기간을 짧게 줄여주세요.` },
      { status: 400 },
    );
  }

  const keys = [];
  const tasks = [];
  members.forEach((code) => {
    months.forEach((ym) => {
      keys.push(`${code}_${ym}`);
      tasks.push(() => fetchRegionMonth(serviceKey, code, ym));
    });
  });

  // v321: 실패한 달은 한 번 더(lib/molit.js runPoolRetry)
  const { result: results, backup } = await withRtmsStore(() => runPoolRetry(tasks, 10));

  const rawByMember = {};
  const failedMember = new Set(); // v321: 끝내 못 받은 `${시군구}_${월}`
  let errorMsg = null;
  results.forEach((r, i) => {
    if (r && r.error) {
      // v271: 국토부 서버 장애(HTTP 오류 응답)는 알아듣기 쉬운 말로
      const raw = String(r.error?.message || r.error || '');
      errorMsg = errorMsg || (/HTTP/i.test(raw)
        ? '국토부 실거래 서버가 응답하지 않아 일부 기간 자료가 비어 있어요. 잠시 뒤 다시 조회해 주세요.'
        : publicError(r.error, '일부 기간의 자료를 불러오지 못했습니다.'));
      rawByMember[keys[i]] = [];
      failedMember.add(keys[i]);
    } else {
      rawByMember[keys[i]] = r || [];
    }
  });

  const data = {};
  codes.forEach((code) => {
    months.forEach((ym) => {
      const combined = [];
      expansion[code].forEach((mc) => combined.push(...(rawByMember[`${mc}_${ym}`] || [])));
      data[`${code}_${ym}`] = combined;
    });
  });
  // 지도 등에서 구 단위 값이 필요할 수 있어, 이미 불러온 개별 시/군/구 데이터도 함께 내려준다
  // (추가 호출 없이 이미 fetch한 결과를 재사용).
  members.forEach((mc) => {
    months.forEach((ym) => {
      const key = `${mc}_${ym}`;
      if (!(key in data)) data[key] = rawByMember[key] || [];
    });
  });

  // v286: 국토부 장애로 예비본(마지막으로 정상 받은 자료)을 쓴 경우 알린다
  if (!errorMsg && backup.backup > 0) errorMsg = backupNoticeOf(backup.savedAt);
  // v321: 요청한 코드 기준으로 끝내 못 받은 달 목록(`${code}_${ym}`) — 화면이 그 달을 0건이 아니라 "모름"으로 다룬다
  const failed = failedKeysOf(codes, months, expansion, failedMember);
  // v245: ?apt=&dong= 이면 그 단지 거래만(lib/api-filter.js)
  return Response.json({ data: filterToComplex(data, searchParams), months, error: errorMsg, failed, fetchedAt: new Date().toISOString() });
}
