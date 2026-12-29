'use client';

import React, { useState } from 'react';
import { PALETTE, labelFor } from '../lib/ui-helpers';
import { buyChecks, askText, CHECK_AS_OF } from '../lib/buy-check';
import { lotOf, hoName } from '../lib/building';
import { pickUnit } from '../lib/my-homes';
import LotTrades from './LotTrades';
import UnitList from './UnitList';
import { copyText } from '../lib/copy-text';

// v349: 내 매물 비교의 빌라마다 「계약 전 확인할 것」. 체크는 매물과 함께 저장된다.
const RED = '#B23A2E';
const btn = (on) => ({ border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panel, color: on ? '#fff' : PALETTE.textPrimary, borderRadius: 999, padding: '5px 11px', fontSize: 12, fontWeight: 700, cursor: 'pointer' });

export default function BuyCheck({ h, title, regulated, zones = [], zonesUpdated, onChange }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const zone = zones.find((z) => z.id === h.zoneId);
  const list = buyChecks(h, regulated, zone);
  const isDone = (x) => x.state === 'ok' || h.done.includes(x.id);
  const bad = list.filter((x) => x.state === 'bad').length;
  const n = list.filter(isDone).length;
  const place = `${h.code ? labelFor(h.code) : ''} ${h.dong} ${h.jibun} ${h.hosu ? hoName(h.hosu.ho) : ''}`.replace(/\s+/g, ' ').trim() || title;
  const text = askText(place, list, h.done);
  const toggle = (id) => onChange({ ...h, done: h.done.includes(id) ? h.done.filter((k) => k !== id) : [...h.done, id] });
  const copy = async () => {
    setMsg((await copyText(text)) === 'ok' ? '질문을 복사했어요. 문자나 카톡에 붙여 넣으세요.' : '복사하지 못했어요. 크롬이나 사파리에서 다시 해 주세요.');
    setTimeout(() => setMsg(''), 4000);
  };
  return (
    <div data-buycheck={h.id} style={{ border: `1px solid ${bad ? RED : PALETTE.border}`, borderRadius: 10, marginTop: 10, overflow: 'hidden' }}>
      <button type="button" data-buycheck-open="1" aria-expanded={open} onClick={() => setOpen(!open)}
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', width: '100%', border: 'none', background: PALETTE.panel, color: PALETTE.textPrimary, padding: '11px 12px', fontSize: 13, fontWeight: 700, textAlign: 'left', cursor: 'pointer' }}>
        <span style={{ overflowWrap: 'anywhere', minWidth: 0 }}>✅ {title} · 계약 전 확인할 것</span>
        <span style={{ fontWeight: 600, fontSize: 12, color: PALETTE.textSecondary }}>{n}/{list.length}</span>
        {bad > 0 && <span style={{ color: RED, fontSize: 12 }}>위험 {bad}</span>}
        <span style={{ marginLeft: 'auto', fontSize: 12, color: PALETTE.accentDark }}>{open ? '접기' : '펼치기'}</span>
      </button>
      {open && (
        <div style={{ padding: '0 12px 12px' }}>
          <p style={{ fontSize: 12, color: PALETTE.textSecondary, margin: '0 0 6px', lineHeight: 1.6 }}>재개발 빌라는 사고도 새 아파트를 못 받고 돈으로 보상받는 경우가 있어요. 확인한 것을 눌러 표시하세요.</p>
          {h.code && h.dong.trim() && lotOf(h.jibun) && (
            <div style={{ paddingBottom: 12 }}>
              <LotTrades code={h.code} dong={h.dong} jibun={h.jibun} area={h.area} buy={Number(h.buy) * 10000} landAr={h.landAr} onLand={(v) => onChange({ ...h, landAr: String(v) })} />
            </div>
          )}
          {list.map((x) => (
            <div key={x.id} data-buycheck-item={x.id} data-state={x.state} style={{ display: 'flex', gap: 10, padding: '10px 0', borderTop: `1px solid ${PALETTE.border}` }}>
              <input type="checkbox" id={`bc-${h.id}-${x.id}`} checked={isDone(x)} disabled={x.state === 'ok'} onChange={() => toggle(x.id)} style={{ width: 18, height: 18, flex: 'none', marginTop: 1 }} />
              <div style={{ minWidth: 0, fontSize: 12, lineHeight: 1.6, color: PALETTE.textSecondary }}>
                <label htmlFor={`bc-${h.id}-${x.id}`} style={{ fontSize: 13, fontWeight: 700, color: PALETTE.textPrimary, cursor: 'pointer' }}>{x.title}</label>
                {x.found && <div style={{ fontWeight: 700, color: x.state === 'bad' ? RED : PALETTE.accentDark }}>{x.found}</div>}
                <div>{x.why}</div>
                {x.id === 'base' && h.check?.approved && <div>이 건물의 준공일은 {h.check.approved.replace(/(\d{4})(\d\d)(\d\d)/, '$1.$2.$3')}이에요. 기준일과 비교해 보세요.</div>}
                {x.id === 'use' && h.code && h.dong.trim() && lotOf(h.jibun) && (
                  <UnitList code={h.code} dong={h.dong} jibun={h.jibun} picked={h.hosu}
                    onPick={(u) => onChange(pickUnit(h, u))} />
                )}
                {x.id === 'stage' && zones.length > 0 && (
                  <div data-buycheck-zones="1" style={{ marginTop: 6 }}>
                    <div>어느 구역인지 고르면 단계를 넣어 드려요. 모르면 중개사에게 구역 이름을 물어보세요.</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      {zones.map((z) => <button key={z.id} type="button" data-buycheck-zone={z.id} aria-pressed={h.zoneId === z.id} onClick={() => onChange({ ...h, ...(h.zoneId === z.id ? { zoneId: '', stage: '' } : { zoneId: z.id, stage: z.stage >= 4 ? 'after' : 'before' }) })} style={{ ...btn(h.zoneId === z.id), overflowWrap: 'anywhere', textAlign: 'left' }}>{z.name}</button>)}
                    </div>
                    {zone && <div data-buycheck-zoneinfo="1" style={{ marginTop: 4 }}><strong>{zone.name}</strong>: {zonesUpdated} 조사 기준 「{zone.stageLabel}」 단계예요. 그 뒤에 바뀌었을 수 있어요.</div>}
                    {zone?.unitPrice?.[h.size] && (h.unit === zone.unitPrice[h.size]
                      ? <div data-buycheck-unitdone="1" style={{ marginTop: 4 }}>조합원 분양가 {h.unit}억은 {zone.unitPrice.src} 금액이에요. 시행자 안내문과 맞춰 보세요.</div>
                      : <button type="button" data-buycheck-unit="1" onClick={() => onChange({ ...h, unit: zone.unitPrice[h.size] })} style={{ ...btn(false), marginTop: 6, textAlign: 'left' }}>{h.size === 'a59' ? 59 : 84}㎡ 조합원 분양가 {zone.unitPrice[h.size]}억({zone.unitPrice.src}) 넣기</button>)}
                  </div>
                )}
                {x.id === 'stage' && !h.gone && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    {[['before', '인가 전'], ['after', '인가 뒤']].map(([k, l]) => <button key={k} type="button" data-buycheck-stage={k} aria-pressed={h.stage === k} onClick={() => onChange({ ...h, stage: h.stage === k ? '' : k })} style={btn(h.stage === k)}>{l}</button>)}
                  </div>
                )}
              </div>
            </div>
          ))}
          {text && <button type="button" data-buycheck-copy="1" onClick={copy} style={{ ...btn(true), marginTop: 6 }}>📋 남은 질문 복사(중개사·조합에 보내기)</button>}
          {msg && <p data-buycheck-msg="1" style={{ fontSize: 12, color: PALETTE.accentDark, fontWeight: 700, margin: '8px 0 0' }}>{msg}</p>}
          <p style={{ fontSize: 10.5, color: PALETTE.textMuted, margin: '8px 0 0', lineHeight: 1.6 }}>
            {CHECK_AS_OF}에 확인한 도시정비법·시행령과 성남시 조례를 쉽게 줄인 것이에요. 지역마다 조례가 다르고 예외가 많으니, 계약 전에 조합(시행자)과 시청 정비 담당 부서의 답을 글로 받아 두세요. 모두 체크해도 안전하다는 보장은 아니에요.
          </p>
        </div>
      )}
    </div>
  );
}
