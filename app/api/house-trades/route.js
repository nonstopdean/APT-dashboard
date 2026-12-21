import { fetchRtms, runPool, lastNMonths } from '../../../lib/molit';
import { HOUSE_TYPES, parseItemsXml, normalizeHouse, summarizeHouse } from '../../../lib/house-trades';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v330: 단독·다가구 / 연립·다세대 / 토지 매매 실거래 요약. ?code=41131(시·군·구 5자리) &months=6(1~12) &type=detached,rowhouse,land
// 공개, 키·오류 원문 없음(못 받은 종류는 code만), CDN 6시간. 재개발 구역(신흥·수진·태평 등)은 이 거래가 대부분이다.
async function fetchTypeMonth(serviceKey, svc, code, ym) {
  const out = [];
  for (let page = 1; page <= 3; page += 1) {
    const url = `https://apis.data.go.kr/1613000/${svc}/get${svc}?serviceKey=${encodeURIComponent(serviceKey)}&LAWD_CD=${code}&DEAL_YMD=${ym}&numOfRows=1000&pageNo=${page}`;
    // eslint-disable-next-line no-await-in-loop
    const text = await (await fetchRtms(url, ym)).text();
    const p = parseItemsXml(text);
    if (p.error) return { error: p.error };
    out.push(...p.items);
    if (out.length >= p.totalCount || p.items.length === 0) break;
  }
  return { items: out };
}

export async function GET(request) {
  const sp = new URL(request.url).searchParams;
  const code = String(sp.get('code') || '').trim();
  if (!/^\d{5}$/.test(code) || code.endsWith('000')) return Response.json({ ok: false, error: '시·군·구 코드(code=5자리)를 넣어 주세요.' }, { status: 400 });
  const months = Math.min(12, Math.max(1, Number(sp.get('months')) || 6));
  const want = String(sp.get('type') || 'detached,rowhouse,land').split(',').filter((t) => HOUSE_TYPES[t]);
  const serviceKey = (process.env.MOLIT_SERVICE_KEY || '').trim();
  if (!serviceKey) return Response.json({ ok: false, error: '서버 설정이 필요해요.' }, { status: 500 });

  const yms = lastNMonths(months);
  const tasks = [];
  for (const type of want) for (const ym of yms) tasks.push({ type, ym });
  const results = await runPool(tasks.map(({ type, ym }) => async () => {
    try { return { type, ym, ...(await fetchTypeMonth(serviceKey, HOUSE_TYPES[type].svc, code, ym)) }; } catch (e) { return { type, ym, error: 'FETCH' }; }
  }), 4);

  const types = {};
  for (const type of want) {
    const rs = results.filter((r) => r && r.type === type);
    const errs = rs.filter((r) => r.error);
    const raw = rs.flatMap((r) => r.items || []);
    const list = raw.map((x) => normalizeHouse(x, type));
    types[type] = {
      label: HOUSE_TYPES[type].label,
      ok: errs.length < rs.length,
      code: errs.length ? errs[0].error : null,
      failedMonths: errs.map((r) => r.ym),
      fields: raw[0] ? Object.keys(raw[0]).slice(0, 40) : [], // 태그 이름만(값 없음) — 응답 모양 확인용
      ...summarizeHouse(list),
    };
  }
  const ok = Object.values(types).some((t) => t.ok);
  return Response.json({ ok, code, months: yms, types }, {
    status: ok ? 200 : 502,
    headers: { 'Cache-Control': ok ? 'public, s-maxage=21600, stale-while-revalidate=3600' : 'no-store' },
  });
}
