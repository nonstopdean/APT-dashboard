import React, { useEffect, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { FIRST_YM, fixRange, shiftRange, ymAdd, ymCount } from '../lib/period';

// v359: 분석기간 고르기 — 최근 N개월, 앞뒤로 옮기기, 예전 특정 시기 직접 고르기.
const QUICK = [[3, '3개월'], [6, '6개월'], [12, '1년'], [36, '3년'], [60, '5년'], [120, '10년']];
const ERAS = [['202001', '202112', '2020~21년(많이 오른 때)'], ['202201', '202312', '2022~23년(내린 때)'], ['200801', '201312', '2008~13년(오래 쉰 때)']];
const label = (ym) => `${ym.slice(0, 4)}.${ym.slice(4, 6)}`;

function YmPick({ value, onChange, name, now }) {
  const years = Array.from({ length: Number(now.slice(0, 4)) - Number(FIRST_YM.slice(0, 4)) + 1 }, (_, i) => String(Number(now.slice(0, 4)) - i));
  const sel = { padding: '8px 6px', fontSize: 14, border: `1px solid ${PALETTE.border}`, borderRadius: 8, background: PALETTE.panel, color: PALETTE.textPrimary };
  return (
    <span style={{ display: 'inline-flex', gap: 4 }}>
      <select aria-label={`${name} 연도`} data-period-pick={`${name}-y`} style={sel} value={value.slice(0, 4)} onChange={(e) => onChange(e.target.value + value.slice(4))}>
        {years.map((y) => <option key={y} value={y}>{y}년</option>)}
      </select>
      <select aria-label={`${name} 월`} data-period-pick={`${name}-m`} style={sel} value={value.slice(4, 6)} onChange={(e) => onChange(value.slice(0, 4) + e.target.value)}>
        {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map((m) => <option key={m} value={m}>{Number(m)}월</option>)}
      </select>
    </span>
  );
}

// info: usePeriodData 결과 + { start, end, now, fixed(기간을 바꿀 수 없는 거래 유형) }
export default function PeriodBar({ info, onChange, styles, summary = null }) {
  const { start, end, now, prog, tooBig, maxMonths, missing, retry, fixed, isRent } = info;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ start, end });
  useEffect(() => { setDraft({ start, end }); }, [start, end]);
  if (fixed) {
    return <div style={{ ...styles.card, marginBottom: 12, fontSize: 12.5, color: PALETTE.textMuted }} className="ui-card no-print">매매·전월세·분양권으로 볼 때 분석기간을 바꿀 수 있어요. 대시보드 탭에서 거래 유형을 바꿔 주세요.</div>;
  }
  const n = ymCount(start, end);
  const pill = (on) => ({ padding: '7px 12px', fontSize: 13, fontWeight: 600, borderRadius: 999, cursor: 'pointer', border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panelAlt, color: on ? '#fff' : PALETTE.textPrimary });
  const set = (a, b) => onChange(fixRange(a, b, now));
  const canPrev = start > FIRST_YM; const canNext = end < now;
  return (
    <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card no-print" data-period-bar="1">
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, marginRight: 2 }}>분석기간</span>
        {QUICK.map(([k, l]) => <button key={k} type="button" className="portal-pill" data-period={k} onClick={() => set(ymAdd(now, -(k - 1)), now)} style={pill(end === now && n === k)}>{l}</button>)}
        <button type="button" className="portal-pill" data-period="open" aria-expanded={open} onClick={() => setOpen(!open)} style={pill(open)}>예전 기간 고르기</button>
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
        <button type="button" className="portal-pill" data-period="prev" disabled={!canPrev} onClick={() => onChange(shiftRange({ start, end }, -1, now))} style={{ ...pill(false), opacity: canPrev ? 1 : 0.4 }} aria-label="앞 기간으로">◀ 앞 기간</button>
        <b data-period-label="1" style={{ fontSize: 14 }}>{label(start)} ~ {label(end)} <span style={{ fontWeight: 500, color: PALETTE.textMuted }}>({n}개월)</span></b>
        <button type="button" className="portal-pill" data-period="next" disabled={!canNext} onClick={() => onChange(shiftRange({ start, end }, 1, now))} style={{ ...pill(false), opacity: canNext ? 1 : 0.4 }} aria-label="뒤 기간으로">뒤 기간 ▶</button>
        {summary && <span style={{ fontSize: 11.5, color: PALETTE.textMuted }}>{summary}</span>}
      </div>
      {open && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${PALETTE.border}` }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <YmPick name="start" now={now} value={draft.start} onChange={(v) => setDraft({ ...draft, start: v })} /> <span>~</span>
            <YmPick name="end" now={now} value={draft.end} onChange={(v) => setDraft({ ...draft, end: v })} />
            <button type="button" className="portal-pill" data-period="apply" onClick={() => set(draft.start, draft.end)} style={pill(true)}>이 기간 보기</button>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {ERAS.map(([a, b, l]) => <button key={a} type="button" className="portal-pill" data-period-era={a} onClick={() => set(a, b)} style={pill(start === a && end === b)}>{l}</button>)}
          </div>
          <p style={{ fontSize: 11.5, color: PALETTE.textMuted, margin: '8px 0 0' }}>매매는 2006년 1월, 전월세는 2011년 1월부터 있어요. 지도에 보이는 가격은 바뀌지 않아요.</p>
        </div>
      )}
      {prog && <p data-period-loading="1" style={{ fontSize: 12.5, color: PALETTE.accentDark, fontWeight: 700, margin: '10px 0 0' }}>거래를 불러오는 중이에요… {Math.round((prog.done / prog.total) * 100)}% (다 받으면 아래 숫자가 바뀌어요)</p>}
      {tooBig && <p data-period-toobig="1" style={{ fontSize: 12.5, color: '#B23A2E', margin: '10px 0 0' }}>지역이 많아서 한 번에 다 볼 수 없어요. 지금 지역은 {maxMonths}개월까지 볼 수 있으니, 기간을 줄이거나 지역을 빼 주세요.</p>}
      {!prog && missing > 0 && (
        <p data-period-missing="1" style={{ fontSize: 12.5, color: '#B23A2E', margin: '10px 0 0' }}>국토부에서 {missing}개월 치를 못 받아 아래 숫자에 빠져 있어요. <button type="button" className="portal-pill" onClick={retry} style={pill(false)}>다시 받기</button></p>
      )}
      {isRent && start < '201101' && <p style={{ fontSize: 12, color: PALETTE.textMuted, margin: '8px 0 0' }}>전월세 자료는 2011년 1월부터라 그 앞은 비어 있어요.</p>}
    </div>
  );
}
