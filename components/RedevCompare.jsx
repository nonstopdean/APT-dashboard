'use client';

import React, { useEffect, useState } from 'react';
import { PALETTE, labelFor } from '../lib/ui-helpers';
import { fmtEok, fmtMan, fmtYm } from '../lib/region-brief';
import { redevCost } from '../lib/redev-compare';
import { REGION_GROUPS } from '../lib/regions';
import { withNewName } from '../lib/region-rename';
import MyHomes from './MyHomes';
import BuildingCheck from './BuildingCheck';

// v334: 비교분석 → "🏚️ 재개발 vs 아파트" — /api/redev-compare(최근 13개월). 빌라는 정비구역 안/밖으로 나누고 아파트(신축/구축)와 같은 기준으로 놓는다.
const BASE = ['41131', '41133', '41135'];
const GROUPS = [
  ['villaIn', '빌라 · 구역 안', '정비구역으로 지정된 땅'],
  ['villaOut', '빌라 · 구역 밖', '정비구역이 아닌 땅'],
  ['aptNew', '아파트 · 10년 이내', '지금 바로 살 수 있는 새 집'],
  ['aptOld', '아파트 · 10년 초과', ''],
];
const pct = (v, d = 1) => (Number.isFinite(v) ? `${v > 0 ? '+' : ''}${(v * 100).toFixed(d)}%` : '-');
const pctColor = (v) => (!Number.isFinite(v) || v === 0 ? PALETTE.textPrimary : v > 0 ? PALETTE.up : PALETTE.down);
const fmtDate = (s) => `${s.slice(2, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}`;
const toMan = (s) => (String(s).trim() === '' ? NaN : Number(s) * 10000);
const toNum = (s) => (String(s).trim() === '' ? NaN : Number(s));

function Calc({ d, styles }) {
  const [size, setSize] = useState('a84');
  const [v, setV] = useState({ buy: '', right: '', unit: '', years: '8', rate: '5' });
  const target = d.targets?.[size]?.med ?? null;
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const r = redevCost({ buy: toMan(v.buy), right: toMan(v.right), unit: toMan(v.unit), years: toNum(v.years), rate: toNum(v.rate), target: target ?? NaN });
  const field = (k, label, unit, hint) => (
    <label key={k} style={{ fontSize: 12, color: PALETTE.textSecondary }}>
      {label}
      <span style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 3 }}>
        <input type="number" inputMode="decimal" min="0" step="any" value={v[k]} onChange={set(k)} placeholder={hint} data-redev-input={k}
          style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', padding: '8px 10px', fontSize: 14, border: `1px solid ${PALETTE.border}`, borderRadius: 8, background: PALETTE.panel, color: PALETTE.textPrimary }} />
        <span>{unit}</span>
      </span>
    </label>
  );
  const line = (label, value, strong) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, fontWeight: strong ? 800 : 500, padding: '3px 0' }}>
      <span>{label}</span><span>{value}</span>
    </div>
  );
  return (
    <div style={styles.card} className="ui-card" data-redev-calc="1">
      <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>🧮 이 빌라를 사서 새 아파트까지, 다 하면 얼마?</h3>
      <p style={{ fontSize: 12, color: PALETTE.textSecondary, margin: '0 0 10px', lineHeight: 1.6 }}>
        매물마다 다른 값이라 직접 넣어요. 권리가액(감정가 × 비례율)과 조합원 분양가는 조합·시행자 안내문으로 확인하세요.
      </p>
      <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
        {[['a59', '59㎡'], ['a84', '84㎡']].map(([k, l]) => (
          <button key={k} type="button" data-redev-size={k} onClick={() => setSize(k)}
            style={{ border: `1px solid ${size === k ? PALETTE.accent : PALETTE.border}`, background: size === k ? PALETTE.accent : PALETTE.panel, color: size === k ? '#fff' : PALETTE.textPrimary, borderRadius: 999, padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
            {l} 받을 때
          </button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10 }}>
        {field('buy', '매수가', '억', '예: 6')}
        {field('right', '권리가액', '억', '예: 3')}
        {field('unit', `조합원 분양가(${size === 'a84' ? '84㎡' : '59㎡'})`, '억', '안내문 금액')}
        {field('years', '입주까지', '년', '')}
        {field('rate', '이자율(연)', '%', '')}
      </div>
      <div style={{ marginTop: 12, borderTop: `1px solid ${PALETTE.border}`, paddingTop: 10 }}>
        {line(`지금 ${d.label} 신축 ${size === 'a84' ? '84㎡' : '59㎡'} 중간값`, target ? `${fmtEok(target)} (${d.targets[size].n}건)` : '거래 5건 미만')}
        {!r && <p style={{ fontSize: 12.5, color: PALETTE.textMuted, margin: '6px 0 0' }}>매수가·권리가액·조합원 분양가를 넣으면 계산해요.</p>}
        {r && (
          <div data-redev-result="1">
            {line('프리미엄 (매수가 − 권리가액)', fmtEok(r.premium))}
            {line(r.extra >= 0 ? '추가 분담금' : '돌려받는 돈', fmtEok(Math.abs(r.extra)))}
            {line('기다리는 동안 이자', fmtEok(r.interest))}
            {line('다 합친 돈', fmtEok(r.total), true)}
            {r.diff != null && (
              <p style={{ fontSize: 13, lineHeight: 1.6, margin: '8px 0 0', fontWeight: 700 }} data-redev-verdict="1">
                {r.diff >= 0
                  ? `지금 신축을 사는 것보다 ${fmtEok(r.diff)} 덜 들어요. 이 차이가 ${v.years}년을 기다리고 사업 지연 위험을 지는 대가예요.`
                  : `지금 신축을 사는 것보다 ${fmtEok(-r.diff)} 더 들어요. 새 아파트가 지금 시세보다 그만큼 더 비싸져야 본전이에요.`}
              </p>
            )}
          </div>
        )}
      </div>
      <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 }}>
        이자는 매수가 전액에 단순 이자로 계산해요. 취득세·양도세, 분담금 이자, 이주비, 월세 수입, 기다리는 동안 살 집 비용은 빠져 있어요. 미래 시세를 예측한 값이 아니에요.
      </p>
    </div>
  );
}

export default function RedevCompare({ selected = [], styles }) {
  const codes = [...new Set([...BASE, ...selected.map(String).filter((c) => /^\d{5}$/.test(c) && !c.endsWith('000'))])];
  const [code, setCode] = useState('41131');
  const inChips = codes.includes(code);
  const [more, setMore] = useState(0);
  const [pick, setPick] = useState(null); // 건축물대장을 볼 거래 { dong, jibun, n }
  const [adding, setAdding] = useState(null); // 「내 매물 비교」에 담을 집 { n, code, dong, jibun, check }
  const pickCode = (c) => { setMore(0); setPick(null); setCode(c); };
  const [st, setSt] = useState({ loading: true, d: null });
  useEffect(() => {
    let dead = false;
    setSt((s) => ({ loading: true, d: more ? s.d : null }));
    fetch(`/api/redev-compare?code=${code}${more ? `&more=${more}` : ''}`).then((r) => r.json())
      .then((d) => { if (!dead) setSt({ loading: false, d: d?.ok ? d : null }); })
      .catch(() => { if (!dead) setSt({ loading: false, d: null }); });
    return () => { dead = true; };
  }, [code, more]);
  const d = st.d;
  const small = { fontSize: 10.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 };
  const chip = (on) => ({ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accentSoft : PALETTE.panel, color: PALETTE.textPrimary, borderRadius: 999, padding: '5px 11px', fontSize: 12, fontWeight: 700, cursor: 'pointer' });
  const missing = d ? [...(d.failed?.villa || []), ...(d.failed?.apt || [])] : [];
  const newDongs = (d?.zones || []).flatMap((z) => z.newDongs || []);
  const gaps = (d?.dongs || []).filter((g) => g.inn.n > 0 || newDongs.includes(g.dong));

  return (
    <div data-redev-compare="1" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
      <div style={styles.card} className="ui-card">
        <h2 style={{ ...styles.sectionTitle, marginTop: 0 }}>재개발 빌라와 아파트, 뭐가 나을까</h2>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
          {codes.map((c) => <button key={c} type="button" data-redev-code={c} onClick={() => pickCode(c)} style={chip(c === code)}>{labelFor(c)}</button>)}
          <select value={inChips ? '' : code} onChange={(e) => { if (e.target.value) pickCode(e.target.value); }} data-redev-region="1" aria-label="다른 시·군·구 고르기"
            style={{ ...styles.select, width: 'auto', maxWidth: 190, fontSize: 12 }}>
            <option value="">다른 지역 고르기</option>
            {REGION_GROUPS.map((g) => <optgroup key={g.sido} label={g.sido}>{g.items.map((it) => <option key={it.code} value={it.code}>{withNewName(it.code, it.name)}</option>)}</optgroup>)}
          </select>
        </div>
        <a href={/^4113/.test(code) ? 'https://wooriga.kr/explore?at=37.44300%2C127.14500%2C14.0' : 'https://wooriga.kr/explore'} target="_blank" rel="noopener noreferrer" data-redev-map="1"
          style={{ display: 'inline-block', fontSize: 12, fontWeight: 700, color: PALETTE.accentDark, marginBottom: 10 }}>
          🗺️ 구역 경계·단계 지도로 보기 (우리가 ↗)
        </a>
        {st.loading && <p style={{ margin: 0, fontSize: 12.5, color: PALETTE.textMuted }}>거래마다 정비구역 안인지 확인하는 중… (처음엔 30초쯤)</p>}
        {!st.loading && !d && <p style={{ margin: 0, fontSize: 12.5, color: '#B23A2E' }}>자료를 받지 못했어요. 잠시 뒤 다시 열어 주세요.</p>}
        {d && d.unknown > 0 && (
          <div data-redev-left="1" style={{ background: PALETTE.accentSoft, borderRadius: 10, padding: '9px 12px', margin: '0 0 10px', fontSize: 12.5, lineHeight: 1.6 }}>
            빌라 거래 {d.unknown.toLocaleString('ko-KR')}건은 구역 안인지 밖인지 아직 확인하지 못해서 아래 빌라 숫자에서 빠져 있어요. 다 확인되면 숫자가 달라질 수 있어요.
            {d.lookup?.paused
              ? ' 지금은 브이월드 연결이 끊겨 쉬고 있어요. 15분쯤 뒤에 다시 열어 주세요.'
              : d.lookup?.left > 0 && (
                <button type="button" data-redev-more="1" disabled={st.loading} onClick={() => setMore(Date.now())}
                  style={{ marginLeft: 8, border: 'none', background: PALETTE.accent, color: '#fff', borderRadius: 999, padding: '5px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', opacity: st.loading ? 0.5 : 1 }}>
                  이어서 확인하기
                </button>
              )}
          </div>
        )}
        {d && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
              {GROUPS.map(([k, name, sub]) => {
                const g = d.groups[k];
                const row = (l, val, color) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 12, padding: '2px 0' }}><span style={{ color: PALETTE.textSecondary }}>{l}</span><strong style={{ color: color || PALETTE.textPrimary }}>{val}</strong></div>;
                return (
                  <div key={k} data-redev-group={k} style={{ border: `1px solid ${k === 'villaIn' ? PALETTE.accent : PALETTE.border}`, borderRadius: 10, padding: '10px 12px' }}>
                    <div style={{ fontSize: 13, fontWeight: 800 }}>{name}</div>
                    <div style={{ fontSize: 10.5, color: PALETTE.textMuted, minHeight: 15 }}>{sub}</div>
                    <div style={{ fontSize: 18, fontWeight: 800, margin: '4px 0' }}>{fmtEok(g.medAmount)}</div>
                    {row('거래', `${g.n.toLocaleString('ko-KR')}건`)}
                    {row('전용면적', g.medArea ? `${Math.round(g.medArea)}㎡` : '-')}
                    {row('전용 평당', fmtMan(g.medPy))}
                    {k.startsWith('villa') && row('대지지분', g.medLandAr ? `${Math.round(g.medLandAr)}㎡` : '-')}
                    {k.startsWith('villa') && row('대지지분 평당', fmtMan(g.medLandPy))}
                    {row('준공(중간)', g.medYear ? `${g.medYear}년` : '-')}
                    {k.startsWith('villa') && row('30년 넘은 집', g.old30 == null ? '-' : `${Math.round(g.old30 * 100)}%`)}
                    {row('6개월 변화', pct(g.chg), pctColor(g.chg))}
                  </div>
                );
              })}
            </div>
            <p style={small}>
              금액·면적은 최근 13개월 거래의 중간값(직거래·해제 제외). 6개월 변화는 신고가 끝난 {fmtYm(d.completeYm)}까지 6개월과 그 앞 6개월의 전용 평당가 비교라, 팔린 집의 구성이 달라도 바뀌어요. 양쪽 5건 미만이면 빈칸. 준공연도와 30년 넘은 비율은 거래된 집 기준이라 구역 전체의 노후도와 달라요.
              {d.other > 0 && ` 재개발과 방식이 다른 주거환경개선지구·도심 공공주택 복합지구 등 ${d.other}건은 양쪽에서 뺐어요.`}
              {missing.length > 0 && <strong style={{ color: '#B23A2E' }}> 못 받은 달: {[...new Set(missing)].map(fmtYm).join(', ')}.</strong>}
            </p>
          </>
        )}
      </div>

      {d && gaps.length > 0 && (
        <div style={styles.card} className="ui-card" data-redev-dongs="1">
          <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>📍 같은 동에서 구역 안과 밖, 대지지분 평당가 차이</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 440 }}>
              <thead><tr>{['동', '구역 안', '구역 밖', '차이'].map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr></thead>
              <tbody>
                {gaps.map((g) => (
                  <tr key={g.dong} data-redev-dong={g.dong}>
                    <td style={{ ...styles.td, fontWeight: 700 }}>{g.dong}{newDongs.includes(g.dong) ? ' *' : ''}</td>
                    <td style={styles.td}>{fmtMan(g.inn.medLandPy)} <span style={{ color: PALETTE.textMuted }}>({g.inn.n}건)</span></td>
                    <td style={styles.td}>{g.out.n ? fmtMan(g.out.medLandPy) : '-'} <span style={{ color: PALETTE.textMuted }}>({g.out.n}건)</span></td>
                    <td style={{ ...styles.td, fontWeight: 800, color: pctColor(g.prem) }}>{g.prem == null ? '거래 부족' : pct(g.prem, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={small}>차이가 클수록 재개발 기대가 이미 값에 많이 들어 있을 수 있어요. 다만 집의 나이·크기·위치 차이도 섞여 있어요. 양쪽 5건 이상일 때만 계산해요.{gaps.some((g) => newDongs.includes(g.dong)) ? ' * 표시한 동은 최근(2026.8.31) 새로 지정된 구역이 있어요. 토지이용계획에 아직 반영되지 않았다면 「구역 밖」에 섞여 있을 수 있어요.' : ''}</p>
        </div>
      )}

      {d && <Calc key={code} d={d} styles={styles} />}

      <MyHomes main={{ code, d, loading: st.loading }} adding={adding} styles={styles} />

      <BuildingCheck code={code} label={labelFor(code)} dongs={(d?.dongs || []).map((g) => g.dong)} newDongs={newDongs} pick={pick} onAdd={(h) => setAdding({ ...h, n: Date.now() })} styles={styles} />

      {d && d.zones.length > 0 && (
        <div style={styles.card} className="ui-card" data-redev-zones="1">
          <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>🏗️ 구역별 진행 단계와 주의점</h3>
          {d.zones.map((z) => (
            <div key={z.id} style={{ borderTop: `1px solid ${PALETTE.border}`, padding: '8px 0', fontSize: 12.5, lineHeight: 1.6 }}>
              <strong>{z.name}</strong> · {z.stageLabel}
              <div style={{ color: PALETTE.textSecondary }}>{z.note}</div>
            </div>
          ))}
          <p style={small}>{d.zonesUpdated} 기준으로 손으로 정리한 내용이에요. 최신 고시로 다시 확인하세요.</p>
        </div>
      )}

      {d && d.recentIn.length > 0 && (
        <div style={styles.card} className="ui-card" data-redev-recent="1">
          <h3 style={{ ...styles.sectionTitle, fontSize: 14 }}>🧾 구역 안 빌라 최근 거래</h3>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 520 }}>
              <thead><tr>{['계약일', '동·지번', '전용 · 대지지분', '거래가', '대지지분 평당'].map((h) => <th key={h} style={styles.th}>{h}</th>)}</tr></thead>
              <tbody>
                {d.recentIn.map((t, i) => (
                  <tr key={`${t.date}${t.jibun}${i}`}>
                    <td style={styles.td}>{fmtDate(t.date)}</td>
                    <td style={styles.td}>
                      {t.dong} {t.jibun}{t.buildYear ? ` (${t.buildYear})` : ''}
                      <button type="button" data-redev-building={`${t.dong} ${t.jibun}`} onClick={() => setPick({ dong: t.dong, jibun: t.jibun, n: Date.now() })} style={{ ...chip(false), padding: '2px 8px', fontSize: 11, marginLeft: 6 }}>확인</button>
                    </td>
                    <td style={styles.td}>{t.area ? `${Math.round(t.area)}㎡` : '-'} · {t.landAr ? `${Math.round(t.landAr)}㎡` : '-'}</td>
                    <td style={{ ...styles.td, fontWeight: 700 }}>{fmtEok(t.amount)}</td>
                    <td style={styles.td}>{t.landAr ? fmtMan(t.amount / (t.landAr / 3.305785)) : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {d && (
        <p style={{ ...small, margin: '0 4px 12px' }}>
          구역 안팎은 거래 지번의 토지이용계획(브이월드)에 정비구역이 있는지로 나눴어요. 지정 전 단계인 곳은 「구역 밖」이고, 새로 지정된 구역은 늦게 반영될 수 있어요.
          구역 안이라고 모두 입주권이 나오는 건 아니에요. 권리산정기준일, 다물권, 지위 양도 제한, 토지거래허가를 계약 전에 구청과 시행자에게 꼭 확인하세요.
        </p>
      )}
    </div>
  );
}
