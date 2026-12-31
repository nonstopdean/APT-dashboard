'use client';

import React, { useEffect, useRef, useState } from 'react';
import { PALETTE, labelFor } from '../lib/ui-helpers';
import { fmtEok, fmtMan } from '../lib/region-brief';
import { REGION_GROUPS } from '../lib/regions';
import { withNewName } from '../lib/region-rename';
import { fetchBuilding } from '../lib/building-fetch';
import { ageYears, lotOf, hoName } from '../lib/building';
import { TAX_AS_OF, isMetro } from '../lib/acq-tax';
import BuyCheck from './BuyCheck';
import { buyChecks } from '../lib/buy-check';
import WhatIf from './WhatIf';
import PublicPrice from './PublicPrice';
import { shareOrCopy } from '../lib/copy-text';
import { LOAN_AS_OF } from '../lib/loan-limit';
import { GAIN_AS_OF } from '../lib/gain-tax';
import { REG_AS_OF, regulationOf } from '../lib/regulation-status';
import { newHome, cleanHomes, checkOf, editHome, evalHome, lowest, packHomes, unpackHomes, mergeHomes, LINK_KEY, MAX_HOMES, HOMES_KEY } from '../lib/my-homes';

// v336: 재개발 vs 아파트 → "📝 내 매물 비교". 매물은 이 브라우저(localStorage)에만 저장한다.
// main = 위에서 고른 지역의 { code, d, loading }. 매물이 다른 지역이면 그 지역 자료를 하나씩 차례로 받는다(브이월드를 몰아서 부르지 않게).
const input = { width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '8px 10px', fontSize: 14, border: `1px solid ${PALETTE.border}`, borderRadius: 8, background: PALETTE.panel, color: PALETTE.textPrimary };
const pill = (on) => ({ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.textPrimary, borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' });
const REGIONS = REGION_GROUPS.map((g) => ({ sido: g.sido, items: g.items.filter((it) => !String(it.code).endsWith('000')) })).filter((g) => g.items.length);

const FIELDS = {
  villa: [
    ['buy', '매수가', '억', '예: 6'], ['area', '전용면적', '㎡', '예: 45'], ['landAr', '대지지분', '㎡', '등기부 대지권'], ['right', '권리가액', '억', '안내문 금액'],
    ['unit', '조합원 분양가', '억', '안내문 금액'], ['years', '입주까지', '년', ''],
    ['rentM', '공사 동안 살 집 월세', '만원', '예: 100'], ['rentY', '그 집에 살 기간', '년', '이주부터 입주까지'],
  ],
  apt: [['buy', '매수가', '억', '예: 9'], ['area', '전용면적', '㎡', '예: 59']],
  both: [['deposit', '이어받을 전세 보증금', '억', '없으면 빈칸'], ['loan', '대출', '억', '없으면 빈칸'], ['fee', '취득세·중개비 등', '억', '예: 0.1']],
};
// 지역코드 → 취득세에 필요한 것. 조정대상지역은 손으로 관리하는 목록(lib/regulation-status.js)이라 매물마다 바꿀 수 있게 한다.
function placeOf(h) {
  const g = REGIONS.find((x) => x.items.some((it) => it.code === h.code));
  if (!g) return null;
  const auto = regulationOf(g.sido, g.items.find((it) => it.code === h.code).name).adjusted;
  return { metro: isMetro(h.code), adjusted: h.adj ? h.adj === 'y' : auto };
}
const OWNED = [['', '직접 넣기'], ['0', '집 없음'], ['1', '1채'], ['2', '2채'], ['3', '3채 이상']];
const LIVES = [['0', '안 살아요'], ['2', '2년'], ['5', '5년'], ['10', '10년 이상']];
const GAIN = { free: '비과세(12억 이하)', loss: '남는 게 없어 세금 없음', over: '12억 넘는 몫만', full: '비과세 안 됨' };
const LOAN_BY = { cap: '집값별 금액 상한', dsr: '소득(DSR)' };
const taxText = (r) => (r.kind === 'land' ? '철거 뒤 땅 4.6%' : `${Number((r.rate * 100).toFixed(2))}%${r.kind === 'heavy' ? ' 중과' : ''}`);

function Num({ label, unit, hint, value, onChange, k }) {
  return (
    <label style={{ fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 }}>
      {label}
      <span style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 3 }}>
        <input type="number" inputMode="decimal" min="0" step="any" value={value} onChange={onChange} placeholder={hint} data-myhome-input={k} style={input} />
        <span>{unit}</span>
      </span>
    </label>
  );
}

function Editor({ h, region, auto, broker, onChange, onRemove, onClose }) {
  const set = (k) => (e) => onChange(editHome(h, { [k]: e.target.value }));
  const num = ([k, label, unit, hint]) => <Num key={k} k={k} label={k === 'fee' && auto ? (broker ? '그 밖의 비용(수리비 등)' : '중개비 등(취득세 빼고)') : label} unit={unit} hint={hint} value={h[k]} onChange={set(k)} />;
  const land = Number(h.landAr);
  return (
    <div data-myhome-editor={h.kind} style={{ border: `1px solid ${PALETTE.accent}`, borderRadius: 10, padding: 12, margin: '10px 0' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
        <label style={{ fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 }}>이름(메모)
          <input value={h.name} maxLength={30} onChange={set('name')} placeholder={h.kind === 'villa' ? '예: 신흥 3층 빌라' : '예: 산성역 59'} data-myhome-input="name" style={{ ...input, marginTop: 3 }} />
        </label>
        <label style={{ fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 }}>지역
          <select value={h.code} onChange={set('code')} data-myhome-input="code" style={{ ...input, marginTop: 3 }}>
            <option value="">고르기</option>
            {REGIONS.map((g) => <optgroup key={g.sido} label={g.sido}>{g.items.map((it) => <option key={it.code} value={it.code}>{withNewName(it.code, it.name)}</option>)}</optgroup>)}
          </select>
        </label>
        {h.kind === 'villa' && (
          <label style={{ fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 }}>동
            <input value={h.dong} maxLength={20} onChange={set('dong')} placeholder="예: 신흥동" list={`myhome-dongs-${h.id}`} data-myhome-input="dong" style={{ ...input, marginTop: 3 }} />
            <datalist id={`myhome-dongs-${h.id}`}>{(region?.dongs || []).map((g) => <option key={g.dong} value={g.dong} />)}</datalist>
          </label>
        )}
        {h.kind === 'villa' && (
          <label style={{ fontSize: 12, color: PALETTE.textSecondary, minWidth: 0 }}>지번
            <input value={h.jibun} maxLength={14} onChange={set('jibun')} placeholder="예: 3740-9" data-myhome-input="jibun" style={{ ...input, marginTop: 3 }} />
          </label>
        )}
        {FIELDS[h.kind].map(num)}
        {FIELDS.both.map(num)}
        {auto && h.kind === 'villa' && num(['build', '새 집 건물값(공사비)', '억', '조합에 문의'])}
        {num(['sell', '나중에 팔 값(예상)', '억', '모르면 빈칸'])}
      </div>
      {h.kind === 'villa' && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 10, fontSize: 12, color: PALETTE.textSecondary }}>
          받을 새 아파트
          {[['a59', '59㎡'], ['a84', '84㎡']].map(([k, l]) => <button key={k} type="button" data-myhome-size={k} onClick={() => onChange({ ...h, size: k })} style={pill(h.size === k)}>{l}</button>)}
          {land > 0 && <span>· 대지지분 {(land / 3.305785).toFixed(1)}평</span>}
        </div>
      )}
      {(auto || h.sell) && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginTop: 10, fontSize: 12, color: PALETTE.textSecondary }}>
          세금 계산: 조정대상지역
          {[['', '자동'], ['y', '맞음'], ['n', '아님']].map(([k, l]) => <button key={k} type="button" data-myhome-adj={k || 'auto'} onClick={() => onChange({ ...h, adj: k })} style={pill(h.adj === k)}>{l}</button>)}
          {auto && h.kind === 'villa' && <button type="button" data-myhome-gone="1" aria-pressed={h.gone} onClick={() => onChange({ ...h, gone: !h.gone })} style={pill(h.gone)}>이미 철거됨(입주권)</button>}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
        <button type="button" data-myhome-close="1" onClick={onClose} style={pill(true)}>입력 끝</button>
        <button type="button" data-myhome-remove="1" onClick={onRemove} style={{ ...pill(false), color: '#B23A2E' }}>이 매물 지우기</button>
      </div>
    </div>
  );
}

const today = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');

export default function MyHomes({ main, adding, styles }) {
  const [st, setSt] = useState(() => cleanHomes(null));
  const [openId, setOpenId] = useState(null);
  const [villaId, setVillaId] = useState(null); // v355: 아래에 자세히 보여 줄 빌라
  const [regions, setRegions] = useState({}); // 지역코드 → 응답 | { err: true }
  const [saveFail, setSaveFail] = useState(false);
  const [checking, setChecking] = useState({}); // 매물 id → 지번 확인 중
  const [note, setNote] = useState(null);
  const busy = useRef(false);
  const latest = useRef(st); latest.current = st;
  useEffect(() => { if (latest.current.items.some((x) => x.id === openId && x.kind === 'villa')) setVillaId(openId); }, [openId]);
  const box = useRef(null);

  useEffect(() => {
    try { setSt(cleanHomes(JSON.parse(localStorage.getItem(HOMES_KEY) || 'null'))); } catch (e) { /* 저장분 없이 시작 */ }
  }, []);
  // 사용자가 바꿀 때만 저장한다(첫 렌더의 빈 목록이 저장분을 덮어쓰지 않게).
  const save = (next) => {
    setSt(next);
    try { localStorage.setItem(HOMES_KEY, JSON.stringify(next)); setSaveFail(false); } catch (e) { setSaveFail(true); }
  };
  // v348: 다른 기기에서 보낸 링크. 바로 덮어쓰지 않고 어떻게 할지 묻는다.
  const [incoming, setIncoming] = useState(null);
  useEffect(() => {
    const read = () => {
      if (!window.location.hash.startsWith(LINK_KEY)) return;
      const got = unpackHomes(window.location.hash);
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      setIncoming(got);
      setNote(got ? null : '링크를 읽지 못했어요. 보낸 기기에서 링크를 다시 만들어 주세요.');
      setTimeout(() => box.current?.scrollIntoView({ block: 'start' }), 300);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  const take = (add) => {
    const m = add ? mergeHomes(st, incoming) : { st: { ...incoming, income: st.income, debt: st.debt }, left: 0 };
    save(m.st); setIncoming(null); setOpenId(null);
    setNote(m.left ? `가져왔어요. ${MAX_HOMES}개까지만 담을 수 있어 ${m.left}개는 빠졌어요.` : '가져왔어요.');
  };
  const send = async () => {
    const r = await shareOrCopy('내 매물 비교', window.location.origin + '/' + packHomes(st));
    if (r === 'ok') setNote('링크를 복사했어요. 다른 기기에서 열면 이 목록을 가져올 수 있어요. 소득은 담지 않았어요.');
    if (r === 'fail') setNote('이 브라우저에서는 링크를 복사하지 못했어요. 크롬이나 사파리로 열어 다시 해 주세요.');
  };
  const patch = (h) => save({ ...st, items: st.items.map((x) => (x.id === h.id ? h : x)) });
  // 지번 확인(정비구역 + 건축물대장). 기다리는 동안 매물을 고치거나 지웠으면 결과를 버린다.
  const check = async (h) => {
    const q = `code=${h.code}&dong=${encodeURIComponent(h.dong.trim())}&jibun=${encodeURIComponent(h.jibun.trim())}`;
    setChecking((c) => ({ ...c, [h.id]: true }));
    const [z, b] = await Promise.all([fetch(`/api/parcel-zone?${q}`).then((r) => r.json()).catch(() => null), fetchBuilding(q)]);
    setChecking((c) => ({ ...c, [h.id]: false }));
    const now = latest.current;
    save({ ...now, items: now.items.map((x) => (x.id === h.id && x.code === h.code && x.dong === h.dong && x.jibun === h.jibun ? { ...x, check: checkOf(z, b) } : x)) });
  };
  // 아래 지번 확인 칸에서 「담기」를 누른 집. 같은 지번이 이미 있으면 새로 만들지 않고 그 매물을 연다.
  useEffect(() => {
    if (!adding) return;
    const { n, ...a } = adding;
    const same = st.items.find((x) => x.kind === 'villa' && x.code === a.code && x.dong.trim() === a.dong && x.jibun.trim() === a.jibun);
    box.current?.scrollIntoView({ block: 'start' });
    if (!same && st.items.length >= MAX_HOMES) { setNote(`매물이 ${MAX_HOMES}개라 더 담을 수 없어요. 하나를 지운 뒤 다시 담아 주세요.`); return; }
    const h = same ? { ...same, check: a.check } : { ...newHome('villa', a.code, `${n}`), ...a };
    save({ ...st, items: same ? st.items.map((x) => (x.id === h.id ? h : x)) : [...st.items, h] });
    setNote(same ? '이미 담아 둔 지번이라 그 매물을 열었어요.' : '담았어요. 매수가 등 아는 값을 넣어 주세요.');
    setOpenId(h.id);
  }, [adding]);
  const add = (kind) => {
    setNote(null);
    const h = newHome(kind, main.code, `${Date.now()}`);
    save({ ...st, items: [...st.items, h] });
    setOpenId(h.id);
  };
  const remove = (h) => {
    if (!window.confirm('이 매물을 지울까요?')) return;
    setNote(null);
    save({ ...st, items: st.items.filter((x) => x.id !== h.id) });
    setOpenId(null);
  };

  useEffect(() => { if (main.d) setRegions((r) => ({ ...r, [main.d.code]: main.d })); }, [main.d]);
  const codes = [...new Set(st.items.map((h) => h.code).filter(Boolean))].join(',');
  useEffect(() => {
    if (main.loading || busy.current) return;
    const c = codes.split(',').find((x) => x && !regions[x]);
    if (!c) return;
    busy.current = true;
    fetch(`/api/redev-compare?code=${c}`).then((r) => r.json()).catch(() => null)
      .then((d) => { busy.current = false; setRegions((r) => ({ ...r, [c]: d?.ok ? d : { err: true } })); });
  }, [codes, regions, main.loading]);

  const homes = st.items.map((h, i) => {
    const region = regions[h.code];
    const place = placeOf(h);
    return { h, region, place, r: evalHome(h, { rate: st.rate, region, buyer: st, place }), title: h.name.trim() || `${h.kind === 'villa' ? '빌라' : '아파트'} ${i + 1}` };
  });
  const open = homes.find((x) => x.h.id === openId);
  const villaList = homes.filter((x) => x.h.kind === 'villa').map((x) => {
    const regulated = x.place ? x.place.adjusted : null;
    return { ...x, regulated, bad: buyChecks(x.h, regulated, x.region?.zones?.find((z) => z.id === x.h.zoneId)).filter((c) => c.state === 'bad').length };
  });
  const shown = villaList.find((x) => x.h.id === villaId) || villaList[0];
  const minCash = lowest(homes.map((x) => x.r.cash));
  const minPy = lowest(homes.map((x) => x.r.perPy));
  const wait = (x) => (!x.h.code ? '지역 고르기' : !x.region ? '불러오는 중…' : x.region.err ? '자료 못 받음' : null);
  const pct = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(0)}%`;
  const muted = (t) => <span style={{ color: PALETTE.textMuted, fontWeight: 500 }}>{t}</span>;
  const best = (t, on) => (on ? <strong data-myhome-best="1" style={{ color: PALETTE.accentDark }}>{t}</strong> : t);
  const villas = homes.some((x) => x.h.kind === 'villa');
  const onlyVilla = (f) => (x) => (x.h.kind === 'villa' ? f(x) : muted('해당 없음'));
  const canCheck = (h) => /^\d{5}$/.test(h.code) && h.dong.trim() && lotOf(h.jibun);
  const askBtn = (x, t) => <button type="button" data-myhome-check={x.h.id} onClick={() => check(x.h)} style={{ ...pill(false), padding: '3px 10px', fontSize: 11 }}>{t}</button>;
  const parcel = (x, f) => {
    if (checking[x.h.id]) return muted('확인 중…');
    if (!x.h.check) return canCheck(x.h) ? askBtn(x, '확인하기') : muted('동·지번 넣기');
    return f(x.h.check) || <>{muted('확인 못 함')} {askBtn(x, '다시')}</>;
  };
  const red = (t) => <div style={{ color: '#B23A2E', fontWeight: 700, fontSize: 12 }}>{t}</div>;
  const auto = !!st.owned;
  const owing = homes.some((x) => Number(x.h.loan) > 0);
  const selling = homes.some((x) => Number(x.h.sell) > 0);
  const ROWS = [
    auto && ['tax', '취득세', (x) => {
      const t = x.r.tax;
      if (!t) return muted(x.place ? '매수가 넣기' : '지역 고르기');
      return <>{fmtMan(t.total)}
        <div style={{ fontSize: 11.5, color: t.kind === 'heavy' ? '#B23A2E' : PALETTE.textMuted, fontWeight: t.kind === 'heavy' ? 700 : 500 }}>{taxText(t)}{t.cut > 0 && ` · 생애최초 ${fmtMan(t.cut)} 감면`}</div>
        {t.kind !== 'land' && <div style={{ fontSize: 11.5, color: PALETTE.textMuted }}>{x.place.adjusted ? '조정대상지역' : '조정대상지역 아님'}</div>}
        {t.kind === 'first' && x.r.deposit > 0 && red('세입자 계약이 1년 넘게 남았으면 감면을 돌려줄 수 있어요')}</>;
    }],
    ['cash', '처음 필요한 현금', (x) => best(fmtEok(x.r.cash), minCash != null && x.r.cash === minCash)],
    auto && ['loan', '대출 한도(어림)', (x) => {
      const l = x.r.loan;
      if (!l) return muted(x.h.kind === 'villa' && x.h.gone ? '입주권은 은행에 문의' : x.place ? '매수가 넣기' : '지역 고르기');
      const put = Math.floor(l.max / 100) / 100; // 억, 100만원 아래 버림
      return <>{put > 0 ? fmtEok(put * 10000) : <strong style={{ color: '#B23A2E' }}>대출 안 나옴</strong>}
        <div style={{ fontSize: 11.5, color: PALETTE.textMuted }}>{l.by === 'owned' ? '집이 있으면 금지' : LOAN_BY[l.by] || `집값의 ${Math.round(l.ltv * 100)}%${x.r.deposit > 0 ? ' − 보증금' : ''}`}</div>
        {l.over && red('넣은 대출이 한도보다 많아요')}
        {l.strict && put > 0 && x.r.deposit > 0 && red('6개월 안에 들어가 살아야 해서 세입자가 있으면 막힐 수 있어요')}
        {put > 0 && Number(x.h.loan) !== put && <button type="button" data-myhome-useloan={x.h.id} onClick={() => patch({ ...x.h, loan: String(put) })} style={{ ...pill(false), padding: '3px 10px', fontSize: 11, marginTop: 4 }}>이 금액으로 넣기</button>}</>;
    }],
    owing && ['monthly', '매달 갚을 돈', (x) => (!(Number(x.h.loan) > 0) ? muted('대출 없음') : x.r.monthly == null ? muted('이자율 넣기') : <>{fmtMan(x.r.monthly)}
      <div style={{ fontSize: 11.5, color: PALETTE.textMuted }}>{Number(st.rate)}% · 30년{Number(st.income) > 0 && ` · 소득의 ${Math.round((x.r.monthly * 1200) / Number(st.income))}%`}</div></>)],
    auto && st.broker && ['broker', '중개비(상한)', (x) => fmtMan(x.r.broker)],
    villas && ['premium', '프리미엄', onlyVilla((x) => <>{fmtEok(x.r.premium)}{x.h.rg && <div data-myhome-guess="1" style={{ fontSize: 11.5, color: PALETTE.textMuted }}>권리가액은 어림값(공시가격의 {x.h.rg.m}배)</div>}</>)],
    villas && ['extra', '나중에 낼 분담금', onlyVilla((x) => (x.r.extra < 0 ? `${fmtEok(-x.r.extra)} 돌려받음` : fmtEok(x.r.extra ?? NaN)))],
    villas && ['interest', '기다리는 동안 이자', onlyVilla((x) => fmtEok(x.r.interest))],
    villas && ['stay', '공사 동안 살 집', onlyVilla((x) => (x.r.stay == null ? muted('월세·기간 넣기') : <>{x.r.stay ? fmtMan(x.r.stay) : '0원'}
      {Number(x.h.rentY) > Number(x.h.years) && x.h.years !== '' && red('입주까지보다 길어요')}</>))],
    auto && villas && ['later', '입주 때 취득세', onlyVilla((x) => (x.r.later == null ? muted('새 집 건물값 넣기') : fmtMan(x.r.later)))],
    ['total', '다 합친 돈', (x) => <strong>{fmtEok(x.r.total)}</strong>],
    ['perPy', '새 집·아파트 평당', (x) => (x.r.perPy == null ? '-' : <>{best(fmtMan(x.r.perPy), minPy != null && x.r.perPy === minPy)} {muted(`(${x.r.pyeong}평)`)}</>)],
    ['diff', '지금 신축 시세와 비교', (x) => {
      if (wait(x)) return muted(wait(x));
      if (x.r.target == null) return muted(x.h.kind === 'apt' && !x.r.targetN ? '59·84㎡만 비교' : '신축 거래 5건 미만');
      if (x.r.diff == null) return muted(`신축 ${fmtEok(x.r.target)}`);
      return <>{fmtEok(Math.abs(x.r.diff))} {x.r.diff >= 0 ? '덜 듦' : '더 듦'} {muted(`(신축 ${fmtEok(x.r.target)})`)}</>;
    }],
    selling && ['gain', '팔 때 양도세', (x) => {
      const g = x.r.gain;
      if (!g) return muted(!(Number(x.h.sell) > 0) ? '팔 값 넣기' : !x.place ? '지역 고르기' : '빈칸 채우기');
      return <>{!g.total ? '0원' : g.total >= 10000 ? fmtEok(g.total) : fmtMan(g.total)}
        <div style={{ fontSize: 11.5, color: g.extra || g.kind === 'full' ? '#B23A2E' : PALETTE.textMuted, fontWeight: g.extra || g.kind === 'full' ? 700 : 500 }}>{g.extra ? `중과 +${g.extra * 100}%p` : GAIN[g.kind]}{g.rate > 0 && ` · 거주 공제 ${Math.round(g.rate * 100)}%`}</div></>;
    }],
    selling && ['left', '팔고 남는 돈', (x) => (x.r.left == null ? muted('-') : <strong style={{ color: x.r.left < 0 ? '#B23A2E' : undefined }}>{x.r.left < 0 ? `${fmtEok(-x.r.left)} 손해` : fmtEok(x.r.left)}</strong>)],
    villas && ['land', '대지지분 평당', onlyVilla((x) => fmtMan(x.r.landPy))],
    villas && ['dong', '같은 동 구역 안 시세', onlyVilla((x) => {
      if (wait(x)) return muted(wait(x));
      if (!x.h.dong.trim()) return muted('동 넣기');
      if (x.r.dongMed == null) return muted(`거래 부족(${x.r.dongN || 0}건)`);
      return <>{fmtMan(x.r.dongMed)} {muted(`(${x.r.dongN}건)`)}{x.r.landDiff != null && <div style={{ fontWeight: 800 }}>{Math.abs(x.r.landDiff) < 0.005 ? '시세와 같음' : `시세보다 ${pct(x.r.landDiff)}`}</div>}</>;
    })],
    villas && ['zone', '정비구역', onlyVilla((x) => parcel(x, (c) => c.zone && <>
      {c.zone === 'in' ? <strong>구역 안</strong> : c.zone === 'other' ? red('재개발과 다른 방식') : red('구역 표시 없음')}
      {c.permit && <div style={{ fontSize: 11.5, color: PALETTE.textMuted }}>토지거래허가구역</div>}
    </>))],
    villas && ['age', '지은 지', onlyVilla((x) => parcel(x, (c) => {
      if (c.bld === 'none') return muted('대장 없음');
      if (!c.bld) return null;
      const age = ageYears(c.approved, today());
      return <>{age == null ? muted('준공일 기록 없음') : `${age}년`}{c.n > 1 && age != null && muted(` (${c.n}동 중 가장 오래된 동)`)}
        {x.h.hosu?.kind === 'home' ? <div>{muted(`${hoName(x.h.hosu.ho)}: 주택`)}</div> : x.h.hosu?.kind === 'nothome' ? red(`⚠️ ${hoName(x.h.hosu.ho)}: 주택 아님`) : c.warn && red(c.warn === 'shop' ? '⚠️ 근린생활시설 섞임' : '⚠️ 주된 용도가 주택 아님')}</>;
    }))],
    homes.some((x) => x.r.deposit > 0) && ['deposit', '돌려줄 전세 보증금', (x) => (x.r.deposit > 0 ? fmtEok(x.r.deposit) : muted('없음'))],
  ].filter(Boolean);
  const side = { position: 'sticky', left: 0, zIndex: 1, background: PALETTE.panel, textAlign: 'left', width: 92, minWidth: 92, whiteSpace: 'normal', wordBreak: 'keep-all', padding: '9px 8px 9px 0', fontSize: 12, fontWeight: 600, color: PALETTE.textSecondary, borderBottom: `1px solid ${PALETTE.border}`, verticalAlign: 'top' };
  const cell = { minWidth: 118, padding: '9px 8px', fontSize: 13, lineHeight: 1.5, textAlign: 'left', whiteSpace: 'normal', borderBottom: `1px solid ${PALETTE.border}`, verticalAlign: 'top', color: PALETTE.textPrimary };
  const small = { fontSize: 10.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 };
  const full = st.items.length >= MAX_HOMES;

  return (
    <div ref={box} style={{ ...styles.card, scrollMarginTop: 70 }} className="ui-card" data-myhomes="1">
      <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>📝 내 매물 비교 ({st.items.length}/{MAX_HOMES})</h3>
      <p style={{ fontSize: 12, color: PALETTE.textSecondary, margin: '0 0 10px', lineHeight: 1.6 }}>
        보고 있는 빌라와 아파트를 넣으면 드는 돈을 같은 기준으로 나란히 보여 줘요. 넣은 내용은 이 기기의 브라우저에만 저장돼요.
      </p>
      {incoming && (
        <div data-myhome-incoming={incoming.items.length} style={{ border: `1px solid ${PALETTE.accent}`, background: PALETTE.accentSoft, borderRadius: 10, padding: 12, marginBottom: 10, fontSize: 13, lineHeight: 1.6 }}>
          <strong>링크에 매물 {incoming.items.length}개가 들어 있어요.</strong>
          <div style={{ fontSize: 12, color: PALETTE.textSecondary, overflowWrap: 'anywhere' }}>{incoming.items.map((h) => h.name.trim() || `${h.code ? labelFor(h.code) : ''} ${h.kind === 'villa' ? '빌라' : '아파트'}`.trim()).join(', ')}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {st.items.length > 0 && <button type="button" data-myhome-take="add" onClick={() => take(true)} style={pill(true)}>지금 목록에 더하기</button>}
            <button type="button" data-myhome-take="replace" onClick={() => take(false)} style={pill(!st.items.length)}>{st.items.length ? `지금 ${st.items.length}개를 지우고 바꾸기` : '가져오기'}</button>
            <button type="button" data-myhome-take="no" onClick={() => setIncoming(null)} style={pill(false)}>안 가져오기</button>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" data-myhome-add="villa" disabled={full} onClick={() => add('villa')} style={{ ...pill(!full), opacity: full ? 0.5 : 1 }}>+ 빌라</button>
        <button type="button" data-myhome-add="apt" disabled={full} onClick={() => add('apt')} style={{ ...pill(!full), opacity: full ? 0.5 : 1 }}>+ 아파트</button>
        {homes.length > 0 && <button type="button" data-myhome-send="1" onClick={send} style={pill(false)}>🔗 다른 기기로 보내기</button>}
        {(villas || auto || owing) && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: PALETTE.textSecondary }}>
            이자율(연)
            <input type="number" inputMode="decimal" min="0" step="any" value={st.rate} onChange={(e) => save({ ...st, rate: e.target.value })} data-myhome-input="rate" style={{ ...input, width: 64, padding: '6px 8px' }} />%
          </label>
        )}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 10, fontSize: 12, color: PALETTE.textSecondary }} data-myhome-buyer="1">
        취득세·대출 한도 자동 계산 · 지금 우리 세대가 가진 집
        {OWNED.map(([k, l]) => <button key={k} type="button" data-myhome-owned={k || 'off'} aria-pressed={st.owned === k} onClick={() => save({ ...st, owned: k })} style={pill(st.owned === k)}>{l}</button>)}
        {st.owned === '0' && <button type="button" data-myhome-first="1" aria-pressed={st.first} onClick={() => save({ ...st, first: !st.first })} style={pill(st.first)}>생애최초</button>}
        {st.owned === '1' && <button type="button" data-myhome-temp="1" aria-pressed={st.temp} onClick={() => save({ ...st, temp: !st.temp })} style={pill(st.temp)}>지금 집은 곧 팔 예정(일시적 2주택)</button>}
        {st.owned && <button type="button" data-myhome-broker="1" aria-pressed={st.broker} onClick={() => save({ ...st, broker: !st.broker })} style={pill(st.broker)}>중개비도 자동</button>}
      </div>
      {auto && homes.length > 0 && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 10, fontSize: 12, color: PALETTE.textSecondary }} data-myhome-dsr="1">
          {[['income', '연소득(세전)', '예: 6000'], ['debt', '다른 대출 1년 상환액', '없으면 빈칸']].map(([k, l, p]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>{l}
              <input type="number" inputMode="decimal" min="0" step="any" value={st[k]} placeholder={p} onChange={(e) => save({ ...st, [k]: e.target.value })} data-myhome-input={k} style={{ ...input, width: 104, padding: '6px 8px' }} />만원
            </label>
          ))}
          {!(Number(st.income) > 0) && <span data-myhome-noincome="1">소득을 넣으면 갚을 능력(DSR)까지 봐서 한도를 계산해요.</span>}
        </div>
      )}
      {homes.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 10, fontSize: 12, color: PALETTE.textSecondary }} data-myhome-sellplan="1">
          {!selling ? '양도세 어림 계산은 「고치기」에서 「나중에 팔 값」을 넣으면 나와요.' : <>
            팔 때 우리 세대 집(이 집 포함)
            {[['1', '이 집 하나'], ['2', '2채'], ['3', '3채 이상']].map(([k, l]) => <button key={k} type="button" data-myhome-sellcnt={k} aria-pressed={st.sellCnt === k} onClick={() => save({ ...st, sellCnt: k })} style={pill(st.sellCnt === k)}>{l}</button>)}
            <span style={{ marginLeft: 4 }}>이 집에 산 기간</span>
            {LIVES.map(([k, l]) => <button key={k} type="button" data-myhome-live={k} aria-pressed={st.live === k} onClick={() => save({ ...st, live: k })} style={pill(st.live === k)}>{l}</button>)}
          </>}
        </div>
      )}
      {auto && homes.some((x) => Number(x.h.fee) > 0) && <p data-myhome-double="1" style={{ fontSize: 12, color: '#B23A2E', margin: '8px 0 0' }}>비용 칸에 직접 넣은 금액에 취득세{st.broker ? '나 중개비' : ''}가 들어 있으면 빼 주세요. 두 번 더해져요.</p>}
      {note && <p data-myhome-note="1" style={{ fontSize: 12, color: PALETTE.accentDark, fontWeight: 700, margin: '8px 0 0' }}>{note}</p>}
      {saveFail && <p style={{ ...small, color: '#B23A2E' }}>이 브라우저에 저장하지 못했어요. 화면을 닫으면 넣은 내용이 사라져요.</p>}
      {open && <Editor key={open.h.id} auto={auto} broker={st.broker} h={open.h} region={open.region} onChange={patch} onRemove={() => remove(open.h)} onClose={() => setOpenId(null)} />}
      {homes.length > 0 && (
        <>
          <div style={{ overflowX: 'auto', marginTop: 10 }}>
            <table data-myhome-table="1" style={{ borderCollapse: 'separate', borderSpacing: 0, width: '100%' }}>
              <thead>
                <tr>
                  <th style={side} aria-label="항목" />
                  {homes.map((x) => (
                    <th key={x.h.id} style={{ ...cell, overflowWrap: 'anywhere' }}>
                      <div style={{ fontWeight: 800 }}>{x.h.kind === 'villa' ? '🏚️' : '🏢'} {x.title}</div>
                      <div style={{ fontSize: 11, fontWeight: 500, color: PALETTE.textMuted }}>
                        {x.h.code ? labelFor(x.h.code) : '지역 없음'}{x.h.kind === 'villa' && x.h.dong ? ` ${x.h.dong} ${x.h.jibun}`.trimEnd() : ''}{x.h.kind === 'villa' ? ` → ${x.h.size === 'a59' ? 59 : 84}㎡` : x.h.area ? ` ${x.h.area}㎡` : ''}
                      </div>
                      <button type="button" data-myhome-edit={x.h.id} onClick={() => setOpenId(openId === x.h.id ? null : x.h.id)} style={{ ...pill(openId === x.h.id), padding: '3px 10px', fontSize: 11, marginTop: 4 }}>고치기</button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map(([k, label, f]) => (
                  <tr key={k} data-myhome-row={k}>
                    <th scope="row" style={side}>{label}</th>
                    {homes.map((x) => <td key={x.h.id} style={cell}>{f(x)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {villaList.length > 1 && (
            <div data-villa-tabs="1" style={{ marginTop: 14 }}>
              <div style={{ fontSize: 12, color: PALETTE.textSecondary }}>자세히 볼 빌라</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                {villaList.map((x) => (
                  <button key={x.h.id} type="button" data-villa-tab={x.h.id} aria-pressed={x === shown} onClick={() => setVillaId(x.h.id)} style={{ ...pill(x === shown), maxWidth: '100%', overflowWrap: 'anywhere', textAlign: 'left' }}>{x.title}{x.bad > 0 && ` · ⚠️ 위험 ${x.bad}`}</button>
                ))}
              </div>
            </div>
          )}
          {/* 고르지 않은 빌라도 숨기기만 한다(불러온 공시가격·실거래가 사라지지 않게) */}
          {villaList.map((x) => (
            <div key={x.h.id} data-villa-panel={x.h.id} style={{ display: x === shown ? 'block' : 'none' }}>
              {canCheck(x.h) && <PublicPrice h={x.h} title={x.title} onChange={patch} />}
              <WhatIf h={x.h} title={x.title} ctx={{ rate: st.rate, region: x.region, buyer: st, place: x.place }} />
              <BuyCheck h={x.h} title={x.title} regulated={x.regulated} zones={x.region?.zones} zonesUpdated={x.region?.zonesUpdated} onChange={patch} />
            </div>
          ))}
          {homes.filter((x) => x.r.missing.length > 0).map((x) => (
            <p key={x.h.id} data-myhome-missing={x.h.id} style={{ fontSize: 12, color: PALETTE.textSecondary, margin: '8px 0 0' }}>{x.title}: {x.r.missing.join('·')} 칸이 비어 있어요. 넣으면 나머지도 계산돼요.</p>
          ))}
          <p style={small}>
            처음 필요한 현금 = 매수가 − 이어받을 보증금 − 대출 + 취득세·중개비 등. 다 합친 돈 = 매수가 + 취득세·중개비 등{villas ? `${auto ? '(입주 때 취득세 포함)' : ''} + 분담금 + 이자(빌라만, 매수가 전액에 단순 이자) + 공사 동안 살 집 월세(넣었을 때만)` : ''}. 파란 글씨는 가장 낮은 값이에요.{owing && ' 매달 갚을 돈은 넣은 대출을 30년 동안 원금과 이자를 합쳐 똑같이 나눠 갚을 때예요(재개발 분담금 대출은 빼고).'}
            평당은 공급면적으로 환산한 추정이고, 아파트의 나이·위치 차이는 반영하지 않아요. 신축 시세는 그 구에서 준공 10년 이내 아파트의 최근 거래 중간값이에요.
            {villas && ' 공사 동안 살 집이 전세라면 보증금 이자를 12로 나눠 월세 칸에 넣으세요. 이주비 대출과 이사비는 빠져 있어요. 같은 동 구역 안 시세는 대지지분 평당 중간값이고 5건 이상일 때만 비교해요. 근린생활시설이 섞인 건물은 사려는 호수가 주택인지 그 호수의 대장으로 확인하세요.'}
          </p>
          {auto && (
            <p style={small} data-myhome-loannote="1">
              대출 한도는 {LOAN_AS_OF}에 확인한 은행 규정과 정부 발표로 낸 어림값이에요. 무주택은 규제지역 집값의 40%, 그 밖은 70%이고 생애최초는 70%(지방 80%)예요. 수도권·규제지역은 집값 15억까지 6억, 25억까지 4억, 그 위는 2억이 상한이에요.
              수도권·규제지역에서 대출을 받으면 6개월 안에 들어가 살아야 하고, 집이 있으면 6개월 안에 판다고 약속해야 나와요(일시적 2주택 세금 기한보다 짧아요).
              {Number(st.income) > 0 && ' 소득 쪽 한도는 30년 원리금균등, 위에 넣은 이자율에 스트레스 금리(수도권·규제지역 3%, 지방 0.75%)를 더해 1년 상환액이 소득의 40%를 넘지 않게 계산했어요. 고정금리 상품은 조금 더 나올 수 있어요.'}
              은행은 매수가가 아니라 직접 매긴 집값으로 계산해서 빌라는 더 적게 나오기 쉽고, 세입자가 들어올 수 있는 방 몫을 빼기도 해요. 은행마다 그달 한도도 달라요. 디딤돌·보금자리론 같은 정책대출은 넣지 않았어요. 계약 전에 은행에서 꼭 확인하세요.
            </p>
          )}
          {selling && (
            <p style={small} data-myhome-gainnote="1">
              양도세는 {GAIN_AS_OF}에 확인한 법으로 낸 어림값이에요. 3년 이상 갖고 있다가 2029년 이후에 판다고 보고, 지방소득세 10%를 더했어요. 조정대상지역인지는 살 때와 팔 때가 같다고 봤어요.
              팔 때 집이 하나뿐이고 2년 이상 갖고 있었으면 12억까지는 세금이 없는데, 살 때 조정대상지역이었다면 2년 이상 직접 살아야 해요.
              차익에서 매수가{villas ? '·분담금' : ''}{auto ? '·취득세' : ''}{auto && st.broker ? '·중개비' : ''}만 뺐고 이자와 직접 넣은 비용은 빼지 않았어요. 인정되는 수리비가 있으면 세금이 줄 수 있어요.
              {villas && ' 재개발 공사 기간의 절반을 산 기간으로 쳐 주는 제도와, 분담금 몫을 따로 셈하는 방식은 넣지 않아 실제와 달라요.'} 팔고 남는 돈 = 팔 값 − 다 합친 돈 − 양도세. 팔기 전에 세무사에게 확인하세요.
            </p>
          )}
          {auto && (
            <p style={small} data-myhome-taxnote="1">
              취득세는 {TAX_AS_OF}에 확인한 법으로 낸 어림값이고 지방교육세와 85㎡ 초과분 농어촌특별세를 더했어요. 조정대상지역은 {REG_AS_OF} 기준이라 바뀌었으면 「고치기」에서 바꿔 주세요.
              가진 집에는 입주권·분양권도 들어가요. 생애최초는 산 집에 직접 살아야 하고, 3년 안에 팔거나 세를 주면 감면받은 돈을 돌려줘요. 일시적 2주택은 3년(두 집 다 조정대상지역이면 2년) 안에 한 집을 팔아야 해요.
              {villas && ' 신축 소형 빌라나 임대 등록처럼 집 수에서 빼 주는 예외는 넣지 않았어요. 재개발 새 집은 입주할 때 건물값의 2.96%를 취득세로 한 번 더 내요. 이 세금을 깎아 주는 제도는 정비구역으로 지정될 때 이미 주인이던 사람만 받아서, 그 뒤에 사면 못 받아요.'}
              {st.broker && ' 중개비는 서울·경기 조례의 상한에 부가세 10%를 더한 값이라 협의하면 더 적을 수 있어요.'} 계약 전에 구청 세무과에 확인하세요.
            </p>
          )}
        </>
      )}
    </div>
  );
}
