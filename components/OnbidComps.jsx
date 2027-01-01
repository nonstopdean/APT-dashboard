'use client';

import React, { useEffect, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fmtEok, fmtMan } from '../lib/region-brief';
import { whyNoComps, judge } from '../lib/onbid-comps';

// v374: 공매 물건을 열면 그 집의 최근 실거래와 견준다. x = lib/onbid 물건 한 건
const won = (v) => (v < 10000 ? `${fmtMan(v)}원` : fmtEok(v));
const day = (s) => `${s.slice(2, 4)}.${s.slice(4, 6)}.${s.slice(6, 8)}`;
const a1 = (v) => `${Math.round(v * 10) / 10}㎡`;
const floorOf = (f) => (!f ? '' : Number(f) < 0 ? ` · 지하 ${-Number(f)}층` : ` · ${f}층`);

export default function OnbidComps({ x }) {
  const [d, setD] = useState(null);
  const why = whyNoComps(x);
  useEffect(() => {
    if (why) return undefined;
    let off = false; setD(null);
    const q = new URLSearchParams({ code: x.code, dong: x.dong, jibun: x.jibun, area: x.bld, kind: x.kind });
    fetch(`/api/onbid-comps?${q}`).then((r) => r.json()).catch(() => null).then((j) => { if (!off) setD(j?.ok ? j : { err: true }); });
    return () => { off = true; };
  }, [x.id, why]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = { fontSize: 12.5, lineHeight: 1.7, margin: '4px 0 0', color: PALETTE.textPrimary };
  const mute = { ...p, fontSize: 12, color: PALETTE.textSecondary };
  const j = d?.ok ? judge(x, d) : null;
  const gap = j && Math.abs(j.diff);
  return (
    <div data-onbid-comps={why ? 'skip' : !d ? 'loading' : d.err ? 'error' : j ? j.kind : 'none'} style={{ background: PALETTE.accentSoft, borderRadius: 10, padding: '10px 12px', margin: '0 0 10px' }}>
      <b style={{ fontSize: 13 }}>💰 최근 실거래와 비교</b>
      {why && <p style={mute}>{why}</p>}
      {!why && !d && <p style={mute}>최근 2년 실거래를 찾는 중… 처음 보는 지역은 10초쯤 걸려요.</p>}
      {d?.err && <p style={{ ...mute, color: '#B23A2E' }}>실거래를 받지 못했어요. 닫았다가 다시 열어 주세요.</p>}
      {d?.ok && (
        <>
          {j && (
            <p data-onbid-judge="1" style={{ ...p, fontSize: 13.5, fontWeight: 700 }}>
              {x.direct ? '판매가' : '지금 최저가'}가 {j.kind === 'same' ? '같은 건물 마지막 거래값' : '같은 동 비슷한 크기 집의 중간값'}{gap < 1 ? '과 비슷해요' : `보다 ${gap}% ${j.diff > 0 ? '비싸요' : '싸요'}`}
            </p>
          )}
          {j?.below && !x.direct && <p style={p}>안 팔려서 값이 내려가면 <b>{j.below.to ? `${Number(j.below.to.slice(4, 6))}/${Number(j.below.to.slice(6, 8))} 마감 회차(${won(j.below.min)})` : `${j.below.k}번 더 유찰됐을 때(약 ${won(j.below.min)})`}</b>부터 실거래보다 싸져요.</p>}
          <p style={p}>· 같은 건물 같은 크기: {d.same ? <><b>{won(d.same.amount)}</b> ({day(d.same.date)}{floorOf(d.same.floor)}{d.same.n > 1 ? ` · 2년간 ${d.same.n}건 중 마지막` : ''})</> : x.jibun ? '최근 2년 거래 없음' : '지번이 적혀 있지 않아 못 찾아요'}</p>
          <p style={p}>· {x.dong} 비슷한 크기({a1(x.bld)} 안팎): {d.near.n ? <><b>{won(d.near.med)}</b> (최근 1년 {d.near.n}건 중간값{d.near.n > 1 ? `, ${won(d.near.lo)}~${won(d.near.hi)}` : ''})</> : '최근 1년 거래 없음'}</p>
          {j?.kind === 'near' && d.near.hi > d.near.lo * 2 && <p data-onbid-wide="1" style={{ ...p, color: '#B23A2E' }}>⚠️ 이 동은 집마다 값 차이가 커요. 재개발 구역인지, 지은 지 얼마나 됐는지에 따라 달라서 참고만 하세요.</p>}
          {!d.same && d.lotN > 0 && <p style={mute}>같은 건물 다른 크기: {d.lot.slice(0, 4).map((t) => `${a1(t.area)} ${won(t.amount)}(${day(t.date)})`).join(' · ')}</p>}
          {!j && <p style={mute}>견줄 거래가 모자라 비싼지 싼지 말하기 어려워요.</p>}
          {d.failed > 0 && <p style={{ ...mute, color: '#B23A2E' }}>{d.failed}번의 조회가 실패해서 빠진 거래가 있을 수 있어요.</p>}
          <p style={mute}>세입자 보증금, 밀린 관리비, 수리비를 더하기 전이에요. 층과 지은 때가 달라도 함께 비교했고, 직거래와 취소된 거래는 뺐어요.</p>
        </>
      )}
    </div>
  );
}
