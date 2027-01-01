import { fetchRtms } from './molit';
import { HOUSE_TYPES, parseItemsXml } from './house-trades';
import { molitParts } from './molit-code';

// v334: /api/house-trades 안에 있던 함수를 옮김 — 단독·빌라·토지 매매 한 달치 원본. { items } 또는 { error: 코드 }
// v359: 바뀐 지역 코드는 새 코드로 묻는다(원본 줄이라 동 이름은 umdNm)
const MORE_SVC = { apt: { svc: 'RTMSDataSvcAptTrade' }, offi: { svc: 'RTMSDataSvcOffiTrade' } }; // v374: 공매 비교용(원본 줄·오류 코드가 그대로 필요)
export async function fetchHouseMonth(serviceKey, type, code, ym) {
  const out = [];
  for (const p of molitParts(code)) {
    // eslint-disable-next-line no-await-in-loop
    const r = await fetchHouseMonthRaw(serviceKey, type, p.code, ym);
    if (r.error) return r;
    out.push(...(p.keep ? r.items.filter((x) => p.keep({ dong: x.umdNm })) : r.items));
  }
  return { items: out };
}
async function fetchHouseMonthRaw(serviceKey, type, code, ym) {
  const { svc } = HOUSE_TYPES[type] || MORE_SVC[type];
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
