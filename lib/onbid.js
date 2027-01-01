// v370: 온비드 공매 물건(한국자산관리공사 「차세대 온비드 부동산 물건목록 조회서비스」). 화면 요소 없는 순수 함수.
// 응답 모양은 공개된 실측 기록을 보고 맞췄다: 최저가율 칸은 비어 와서 직접 계산, 최저가는 글자("비공개" 가능),
// 일정 미정은 2999년, 한 물건이 입찰 회차마다 한 줄씩(값이 점점 내려감) 온다. 금액은 원 → 만원으로 바꾼다.
import { toOldAddress } from './region-rename.js';
import { sidoShort } from './region-search.js';

export const USES = [['10200', '주거용'], ['10500', '복합(오피스텔 등)'], ['10300', '상가·업무'], ['10100', '토지']];
const USE_IDS = new Set(USES.map(([k]) => k));
const txt = (v) => { const s = String(v ?? '').trim(); return s === '-' || s === 'null' ? '' : s; };
const num = (v) => { const s = txt(v).replace(/,/g, ''); return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
const when = (v) => { const s = txt(v).replace(/\D/g, '').slice(0, 12); return s.length === 12 && !/^2999/.test(s) ? s : ''; };

// 19자리 지번 고유번호 → "산 12-3" / "3740-9"
export function jibunOfPnu(pnu) {
  const s = txt(pnu);
  if (!/^\d{19}$/.test(s)) return '';
  const a = Number(s.slice(11, 15)); const b = Number(s.slice(15));
  return a ? `${s[10] === '2' ? '산 ' : ''}${a}${b ? `-${b}` : ''}` : '';
}

// 고유번호가 빈 물건이 절반쯤이라 물건 이름에서도 읽는다: "경기도 남양주시 화도읍 묵현리 115-5 …" → { ri: '묵현리', jibun: '115-5' }
export function lotOfName(name, emd) {
  const s = txt(name); const e = txt(emd); const i = e ? s.indexOf(e) : -1;
  const m = i < 0 ? null : s.slice(i + e.length).match(/^\s*(?:(\S+리)\s+)?(산\s*)?(\d+(?:-\d+)?)(?![\d-]|\s*(?:동|호|층|단지|차))/);
  const ri = i < 0 ? '' : (s.slice(i + e.length).match(/^\s+(\S+리)(?=\s)/) || [])[1] || '';
  return { ri, jibun: m ? `${m[2] ? '산 ' : ''}${m[3]}` : '' };
}

// 시·군·구 이름(옛 이름으로 바꿔) → 사이트 지역. 못 찾으면 null(빈 이름이 아무 데나 붙지 않게)
export function regionOfOnbid(groups, sido, sgg, emd, pnu = '') {
  const t = toOldAddress([txt(sido), txt(sgg), txt(emd)].filter(Boolean).join(' ')).split(' ');
  const short = sidoShort(t[0]);
  const g = (groups || []).find((x) => sidoShort(x.sido) === short);
  if (!g) return null;
  if (short === '세종') return { code: g.items[0].code, name: '' };
  const own = g.items.find((x) => x.code === txt(pnu).slice(0, 5)); // 이름이 "성남시"뿐이어도 지번 번호로 구를 안다
  if (own) return { code: own.code, name: own.name };
  const two = `${t[1] || ''} ${t[2] || ''}`;
  const it = g.items.find((x) => x.name === two) || g.items.find((x) => x.name === t[1])
    || g.items.filter((x) => t[1] && x.name.endsWith(` ${t[1]}`)).find((_, i, a) => a.length === 1);
  return it ? { code: it.code, name: it.name } : null;
}

// 온비드 원문 주소. 번호 넷 중 하나라도 없으면 오류 화면이 열려서 만들지 않는다.
export function onbidUrl(r) {
  const v = ['onbidCltrno', 'onbidPbancNo', 'pbctNo', 'pbctCdtnNo'].map((k) => [k, txt(r[k])]);
  return v.every(([, x]) => /^\d+$/.test(x)) ? `https://www.onbid.co.kr/op/cltrpbancinf/cltrdtl/CltrDtlController/mvmnCltrDtl.do?${v.map(([k, x]) => `${k}=${x}`).join('&')}` : '';
}

const roundOf = (r) => {
  const won = num(r.lowstBidPrcIndctCont);
  return { from: when(r.cltrBidBgngDt), to: when(r.cltrBidEndDt), min: won ? Math.round(won / 1e4) : null, url: onbidUrl(r) };
};

// 원본 줄들 → 물건마다 하나. now = 'YYYYMMDDHHmm'(한국). 이미 마감된 회차는 버린다.
export function groupOnbid(rows, groups, now) {
  const by = new Map();
  (rows || []).forEach((r) => {
    const id = txt(r.cltrMngNo); const use = txt(r.cltrUsgMclsCtgrId);
    if (!id || !USE_IDS.has(use) || (txt(r.dspsMthodCd) && txt(r.dspsMthodCd) !== '0001')) return;
    const rd = roundOf(r);
    const direct = txt(r.pbctStatCd) === '0009' || txt(r.pvctTrgtYn) === 'Y'; // 수의계약 가능
    if (!direct && (txt(r.pbctStatCd) === '0003' || (rd.to && rd.to < now))) return;
    const g = by.get(id) || { id, r, direct: false, rounds: [] };
    if (direct) g.direct = true;
    if (!g.rounds.some((x) => x.from === rd.from && x.to === rd.to && x.min === rd.min)) g.rounds.push(rd);
    by.set(id, g);
  });
  return [...by.values()].map(({ id, r, direct, rounds }) => {
    rounds.sort((a, b) => (a.to || '9').localeCompare(b.to || '9') || (b.min ?? 0) - (a.min ?? 0));
    const cur = rounds[0]; const won = num(r.apslEvlAmt); const eval_ = won ? Math.round(won / 1e4) : null;
    const lot = lotOfName(r.onbidCltrNm, r.lctnEmdNm); const emd = txt(r.lctnEmdNm);
    const reg = regionOfOnbid(groups, r.lctnSdnm, r.lctnSggnm, r.lctnEmdNm, r.ltnoPnu);
    return {
      id, use: txt(r.cltrUsgMclsCtgrId), kind: txt(r.cltrUsgSclsCtgrNm), name: txt(r.onbidCltrNm),
      code: reg?.code || null, sgg: reg?.name || txt(r.lctnSggnm), dong: /[읍면]$/.test(emd) && lot.ri ? `${emd} ${lot.ri}` : emd, jibun: jibunOfPnu(r.ltnoPnu) || lot.jibun,
      eval: eval_, min: cur.min, rate: eval_ && cur.min ? Math.round((cur.min / eval_) * 1000) / 10 : null,
      from: cur.from, to: cur.to, url: cur.url,
      later: rounds.slice(1, 7).filter((x) => x.min != null).map((x) => ({ to: x.to, min: x.min })),
      fails: num(r.usbdNft) ?? 0, direct, share: txt(r.alcYn) === 'Y' || /지분\s*\d+\s*(?:\/|분의)/.test(txt(r.onbidCltrNm)), // "(지분 1/2)"인데 표시가 빠진 물건이 있다. "도로지분 포함"은 아님
      land: num(r.landSqms), bld: num(r.bldSqms), prpt: txt(r.prptDivNm), org: txt(r.rqstOrgNm) || txt(r.orgNm), due: txt(r.dtbtRqrEdtmCont),
    };
  });
}

// 응답 한 쪽 → { items, total } 또는 { error: 코드 }. 원문은 돌려주지 않는다.
export function readOnbid(status, text) {
  let j = null; try { j = JSON.parse(text); } catch { /* XML·글자 오류 */ }
  const head = j?.response?.header || j?.header; const body = j?.response?.body || j?.body;
  const rc = String(head?.resultCode ?? (String(text || '').match(/"resultCode"\s*:\s*"(\w+)"/) || [])[1] ?? ''); // 자료 없음은 겉모양이 다르다
  if (/^0+$/.test(rc) && body) {
    const it = body.items?.item ?? body.items ?? [];
    return { items: (Array.isArray(it) ? it : [it]).filter((x) => x && typeof x === 'object'), total: Number(body.totalCount) || 0 };
  }
  if (rc === '03' || rc === '3' || /NODATA/.test(String(text || ''))) return { items: [], total: 0 }; // 자료 없음
  const t = String(text || '');
  if (status === 401 || status === 403 || /NOT_REGISTERED|ACCESS_DENIED|Unauthorized|Forbidden/i.test(t)) return { error: 'NOT_APPLIED' };
  if (/LIMITED_NUMBER/.test(t)) return { error: 'LIMIT' };
  return { error: rc ? `RC_${rc.replace(/\W/g, '').slice(0, 6)}` : `HTTP_${status}` };
}

export const ALL_PRPT = '0002,0003,0004,0005,0006,0007,0008,0010,0011,0013';
// get(params) → { status, text }. 수의계약 가능/불가를 따로 묻고, 한 쪽에 size건씩 끝까지 받는다.
export async function collectOnbid(get, sidoNames, { size = 3000, maxPages = 8, prpt = ALL_PRPT, use = '' } = {}) {
  const ask = async (q) => { const r = await get(q); return readOnbid(r.status, r.text); };
  for (const lctnSdnm of sidoNames) {
    const one = async (pvctTrgtYn) => {
      const p = (pageNo) => ask({ pageNo, numOfRows: size, resultType: 'json', prptDivCd: prpt, pvctTrgtYn, dspsMthodCd: '0001', lctnSdnm, ...(use ? { cltrUsgMclsCtgrId: use } : {}) });
      const first = await p(1);
      if (first.error) return first;
      const last = Math.min(maxPages, Math.ceil(first.total / size));
      const rest = await Promise.all(Array.from({ length: Math.max(0, last - 1) }, (_, i) => p(i + 2)));
      const bad = rest.find((x) => x.error); if (bad) return bad;
      const items = [first, ...rest].flatMap((x) => x.items);
      return { items: items.map((x) => ({ ...x, pvctTrgtYn })), cut: first.total > items.length };
    };
    // eslint-disable-next-line no-await-in-loop
    const r = await Promise.all([one('N'), one('Y')]);
    const bad = r.find((x) => x.error); if (bad) return bad;
    const items = r.flatMap((x) => x.items);
    if (items.length || lctnSdnm === sidoNames.at(-1)) return { items, cut: r.some((x) => x.cut) };
  }
  return { items: [], cut: false };
}

// 고른 지역 코드 → 맞는 코드들("성남시"를 고르면 수정·중원·분당구까지)
export function codesOf(items, code) {
  const me = (items || []).find((x) => x.code === code);
  return me ? items.filter((x) => x === me || x.name.startsWith(`${me.name} `)).map((x) => x.code) : null;
}

// v381: 지역 하나에 나온 집(주거용, 지분 제외) 수 — 매수 추천의 안내 한 줄
export function countHere(items, regions, code) {
  const all = pickOnbid(items, { codes: codesOf(regions, code) || [code] }); const direct = all.filter((x) => x.direct).length;
  return { bid: all.length - direct, direct };
}
// 매수 추천에서 넘어올 때 열 지역(한 번 쓰고 지운다)
export const OPEN_KEY = 'apt-dashboard-onbid-open';

export function pickOnbid(list, { use = '10200', codes = null, max = null, noShare = true, onlyFailed = false, direct = null, sort = 'end' } = {}) {
  const v = (x, k) => (x[k] == null || x[k] === '' ? Infinity : Number(x[k]));
  const key = { end: 'to', price: 'min', rate: 'rate' }[sort] || 'to';
  return (list || []).filter((x) => (!use || x.use === use) && (!codes || codes.includes(x.code)) && (!max || (x.min != null && x.min <= max)) && (direct == null || x.direct === direct) && (!noShare || !x.share) && (!onlyFailed || x.fails > 0))
    .sort((a, b) => { const p = v(a, key); const q = v(b, key); return p === q ? a.id.localeCompare(b.id) : p - q; });
}
