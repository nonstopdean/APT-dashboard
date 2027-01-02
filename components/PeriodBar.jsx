import React, { useEffect, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { FIRST_YM, fixRange, moveKnob, nearKnob, parseYm, shiftRange, ymAdd, ymCount } from '../lib/period';

// v359: 분석기간 고르기 — 최근 N개월, 앞뒤로 옮기기, 예전 특정 시기. v385: 가로 막대의 두 손잡이를 끌거나 연.월을 직접 적는다(서로 맞춰 움직임).
const QUICK = [[3, '3개월'], [6, '6개월'], [12, '1년'], [36, '3년'], [60, '5년'], [120, '10년']];
const ERAS = [['202001', '202112', '2020~21년(많이 오른 때)'], ['202201', '202312', '2022~23년(내린 때)'], ['200801', '201312', '2008~13년(오래 쉰 때)']];
const label = (ym) => `${ym.slice(0, 4)}.${ym.slice(4, 6)}`;

const TICKS = [2006, 2010, 2015, 2020, 2025];
const KNOB = 26;
// 손잡이만 누를 수 있게: 두 막대를 겹쳐 놓기 때문(고정 CSS)
const CSS = `.period-range{position:absolute;left:0;top:0;width:100%;height:36px;margin:0;background:none;pointer-events:none;-webkit-appearance:none;appearance:none}
.period-range:focus{outline:none}
.period-range::-webkit-slider-runnable-track{background:none;border:0;height:36px}
.period-range::-moz-range-track{background:none;border:0;height:36px}
.period-range::-webkit-slider-thumb{-webkit-appearance:none;pointer-events:auto;width:26px;height:26px;margin-top:5px;border-radius:50%;background:#fff;border:3px solid #2563EB;box-shadow:0 1px 4px rgba(15,27,51,.3);cursor:grab;touch-action:none}
.period-range::-moz-range-thumb{pointer-events:auto;box-sizing:border-box;width:26px;height:26px;border-radius:50%;background:#fff;border:3px solid #2563EB;box-shadow:0 1px 4px rgba(15,27,51,.3);cursor:grab;touch-action:none}
.period-range:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 4px rgba(37,99,235,.35)}
.period-range:focus-visible::-moz-range-thumb{box-shadow:0 0 0 4px rgba(37,99,235,.35)}`;

// 손잡이를 놓았을 때만 onDone(끄는 동안 자료를 받지 않게). 브라우저의 change 이벤트가 그때 난다
function Knob({ name, which, first, max, ym, top, onMove, onDone }) {
  const ref = useRef(null); const done = useRef(onDone); done.current = onDone;
  useEffect(() => { const el = ref.current; const f = () => done.current(); el.addEventListener('change', f); return () => el.removeEventListener('change', f); }, []);
  return <input ref={ref} type="range" className="period-range" data-period-knob={which} aria-label={name} aria-valuetext={label(ym)} min={0} max={max} step={1} value={ymCount(first, ym) - 1} onChange={(e) => onMove(which, ymAdd(first, Number(e.target.value)))} style={{ zIndex: top ? 3 : 2 }} />;
}

function YmText({ name, which, ym, onPick }) {
  const [v, setV] = useState(label(ym)); const [bad, setBad] = useState(false);
  useEffect(() => { setV(label(ym)); setBad(false); }, [ym]);
  const commit = () => {
    const got = parseYm(v, which === 'end');
    if (!got) { setBad(true); return; }
    setBad(false); setV(label(ym)); if (got !== ym) onPick(which, got); // 범위 밖이면 그대로, 바뀌면 위 effect가 새 값을 적는다
  };
  return <input type="text" inputMode="decimal" data-period-text={which} aria-label={`${name} (연.월)`} aria-invalid={bad} value={v} onFocus={(e) => e.target.select()} onChange={(e) => { setV(e.target.value); setBad(false); }} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    style={{ width: 88, boxSizing: 'border-box', textAlign: 'center', padding: '8px 6px', fontSize: 16, fontWeight: 700, border: `1px solid ${bad ? '#B23A2E' : PALETTE.border}`, borderRadius: 8, background: PALETTE.panel, color: PALETTE.textPrimary }} />;
}

// info: usePeriodData 결과 + { start, end, now, fixed(기간을 바꿀 수 없는 거래 유형) }
export default function PeriodBar({ info, onChange, styles, summary = null }) {
  const { start, end, now, prog, tooBig, maxMonths, missing, retry, fixed, isRent } = info;
  const onBar = useRef(false); // 손잡이를 끌다 빈 곳에서 놓은 것은 누르기로 치지 않는다
  const [draft, setDraft] = useState({ start, end });
  useEffect(() => { setDraft({ start, end }); }, [start, end]);
  if (fixed) {
    return <div style={{ ...styles.card, marginBottom: 12, fontSize: 12.5, color: PALETTE.textMuted }} className="ui-card no-print">매매·전월세·분양권으로 볼 때 분석기간을 바꿀 수 있어요. 대시보드 탭에서 거래 유형을 바꿔 주세요.</div>;
  }
  const first = isRent ? '201101' : FIRST_YM;
  const max = ymCount(first, now) - 1;
  const at = (ym) => Math.min(1, Math.max(0, (ymCount(first, ym) - 1) / max));
  const left = (r) => `calc(${KNOB / 2}px + ${r} * (100% - ${KNOB}px))`;
  const n = ymCount(start, end); const dn = ymCount(draft.start, draft.end);
  const pill = (on) => ({ padding: '7px 12px', fontSize: 13, fontWeight: 600, borderRadius: 999, cursor: 'pointer', border: `1px solid ${on ? PALETTE.accent : PALETTE.border}`, background: on ? PALETTE.accent : PALETTE.panelAlt, color: on ? '#fff' : PALETTE.textPrimary });
  const set = (a, b) => { const r = fixRange(a < first ? first : a, b < first ? first : b, now); setDraft(r); if (r.start !== start || r.end !== end) onChange(r); };
  const move = (which, ym) => setDraft((d) => moveKnob(d, which, ym));
  const tap = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const r = Math.min(1, Math.max(0, (e.clientX - box.left - KNOB / 2) / (box.width - KNOB)));
    const ym = ymAdd(first, Math.round(r * max)); const to = moveKnob(draft, nearKnob(draft, ym), ym);
    set(to.start, to.end);
  };
  // 시작을 끝보다 늦게 적으면 앞뒤를 바꿔 준다(fixRange). 범위 밖이면 끝에 맞춘다
  const typed = (which, ym) => (which === 'start' ? set(ym, draft.end) : set(draft.start, ym));
  const canPrev = start > first; const canNext = end < now;
  return (
    <div style={{ ...styles.card, marginBottom: 12 }} className="ui-card no-print" data-period-bar="1">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, marginRight: 2 }}>분석기간</span>
        {QUICK.map(([k, l]) => <button key={k} type="button" className="portal-pill" data-period={k} onClick={() => set(ymAdd(now, -(k - 1)), now)} style={pill(end === now && n === k)}>{l}</button>)}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
        <YmText name="시작 달" which="start" ym={draft.start} onPick={typed} /> <span>~</span>
        <YmText name="끝 달" which="end" ym={draft.end} onPick={typed} />
        <span data-period-months="1" style={{ fontSize: 13, color: PALETTE.textMuted }}>{dn}개월{dn >= 24 && ` (${Math.floor(dn / 12)}년${dn % 12 ? ` ${dn % 12}개월` : ''})`}</span>
      </div>
      <div data-period-track="1" onPointerDown={(e) => { onBar.current = e.target.tagName !== 'INPUT'; }} onClick={(e) => { if (onBar.current) tap(e); }} style={{ position: 'relative', height: 36, marginTop: 8, cursor: 'pointer' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 15, height: 6, borderRadius: 3, background: PALETTE.border }} />
        <div style={{ position: 'absolute', left: left(at(draft.start)), width: `calc(${at(draft.end) - at(draft.start)} * (100% - ${KNOB}px))`, top: 15, height: 6, background: PALETTE.accent }} />
        <Knob name="시작 달" which="start" first={first} max={max} ym={draft.start < first ? first : draft.start} top={at(draft.start) > 0.5} onMove={move} onDone={() => set(draft.start, draft.end)} />
        <Knob name="끝 달" which="end" first={first} max={max} ym={draft.end < first ? first : draft.end} top={at(draft.start) <= 0.5} onMove={move} onDone={() => set(draft.start, draft.end)} />
      </div>
      <div aria-hidden="true" style={{ position: 'relative', height: 16, fontSize: 11, color: PALETTE.textMuted }}>
        {TICKS.filter((y) => `${y}01` >= first).map((y) => <span key={y} style={{ position: 'absolute', left: left(at(`${y}01`)), transform: y === 2006 ? 'translateX(-13px)' : 'translateX(-50%)' }}>{y}</span>)}
      </div>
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
