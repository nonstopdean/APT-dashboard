import React from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { FIRST_YM, fixRange, shiftRange, ymAdd, ymCount } from '../lib/period';
import RangeBar from './RangeBar';

// v359: 분석기간 고르기 — 최근 N개월, 앞뒤로 옮기기, 예전 특정 시기. v385: 가로 막대의 두 손잡이를 끌거나 연.월을 직접 적는다(서로 맞춰 움직임).
const QUICK = [[3, '3개월'], [6, '6개월'], [12, '1년'], [36, '3년'], [60, '5년'], [120, '10년']];
const ERAS = [['202001', '202112', '2020~21년(많이 오른 때)'], ['202201', '202312', '2022~23년(내린 때)'], ['200801', '201312', '2008~13년(오래 쉰 때)']];

// info: usePeriodData 결과 + { start, end, now, fixed(기간을 바꿀 수 없는 거래 유형) }
export default function PeriodBar({ info, onChange, styles, summary = null }) {
  const { start, end, now, prog, tooBig, maxMonths, missing, retry, fixed, isRent } = info;
  if (fixed) {
    return <div style={{ ...styles.card, marginBottom: 12, fontSize: 12.5, color: PALETTE.textMuted }} className="ui-card no-print">매매·전월세·분양권으로 볼 때 분석기간을 바꿀 수 있어요. 대시보드 탭에서 거래 유형을 바꿔 주세요.</div>;
  }
  const first = isRent ? '201101' : FIRST_YM;
  const n = ymCount(start, end);
  const pill = (on) => ({ padding: '7px 12px', fontSize: 13, fontWeight: 600, borderRadius: 999, cursor: 'pointer', border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panelAlt, color: on ? '#fff' : PALETTE.textPrimary });
  const set = (a, b) => { const r = fixRange(a < first ? first : a, b < first ? first : b, now); if (r.start !== start || r.end !== end) onChange(r); };
  const canPrev = start > first; const canNext = end < now;
  return (
    <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card no-print" data-period-bar="1">
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, marginRight: 2 }}>분석기간</span>
        {QUICK.map(([k, l]) => <button key={k} type="button" className="portal-pill" data-period={k} onClick={() => set(ymAdd(now, -(k - 1)), now)} style={pill(end === now && n === k)}>{l}</button>)}
      </div>
      <div style={{ marginTop: 12 }}><RangeBar start={start} end={end} first={first} now={now} onChange={onChange} /></div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
        <button type="button" className="portal-pill" data-period="prev" disabled={!canPrev} onClick={() => { const r = shiftRange({ start, end }, -1, now); set(r.start, r.end); }} style={{ ...pill(false), opacity: canPrev ? 1 : 0.4 }} aria-label="앞 기간으로">◀ 앞 기간</button>
        <button type="button" className="portal-pill" data-period="next" disabled={!canNext} onClick={() => { const r = shiftRange({ start, end }, 1, now); set(r.start, r.end); }} style={{ ...pill(false), opacity: canNext ? 1 : 0.4 }} aria-label="뒤 기간으로">뒤 기간 ▶</button>
        {ERAS.filter(([a]) => a >= first).map(([a, b, l]) => <button key={a} type="button" className="portal-pill" data-period-era={a} onClick={() => set(a, b)} style={pill(start === a && end === b)}>{l}</button>)}
      </div>
      <p style={{ fontSize: 11.5, lineHeight: 1.6, color: PALETTE.textMuted, margin: '8px 0 0' }}>동그라미를 끌거나 칸에 2021.03처럼 적으세요. {isRent ? '전월세는 2011년 1월' : '매매는 2006년 1월'}부터 있어요. 지도에 보이는 가격은 바뀌지 않아요.{summary && <> · {summary}</>}</p>
      {prog && <p data-period-loading="1" style={{ fontSize: 12.5, color: PALETTE.accentDark, fontWeight: 700, margin: '10px 0 0' }}>거래를 불러오는 중이에요… {Math.round((prog.done / prog.total) * 100)}% (다 받으면 아래 숫자가 바뀌어요)</p>}
      {tooBig && <p data-period-toobig="1" style={{ fontSize: 12.5, color: '#B23A2E', margin: '10px 0 0' }}>지역이 많아서 한 번에 다 볼 수 없어요. 지금 지역은 {maxMonths}개월까지 볼 수 있으니, 기간을 줄이거나 지역을 빼 주세요.</p>}
      {!prog && missing > 0 && (
        <p data-period-missing="1" style={{ fontSize: 12.5, color: '#B23A2E', margin: '10px 0 0' }}>국토부에서 {missing}개월 치를 못 받아 아래 숫자에 빠져 있어요. <button type="button" className="portal-pill" onClick={retry} style={pill(false)}>다시 받기</button></p>
      )}
    </div>
  );
}
