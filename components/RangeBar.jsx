import React, { useEffect, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { fixRange, moveKnob, nearKnob, parseYm, ymAdd, ymCount } from '../lib/period';

// v386: 기간을 고르는 가로 막대 + 연.월 칸(PeriodBar에서 떼어 냄). 분석 화면·대시보드 조회 기간·단지 상세 실거래가가 같이 쓴다.
// 손잡이를 놓거나 칸을 다 적었을 때만 onChange({ start, end }). first = 고를 수 있는 가장 이른 달
const label = (ym) => `${ym.slice(0, 4)}.${ym.slice(4, 6)}`;
const TICKS = [2010, 2015, 2020, 2025];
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

export default function RangeBar({ start, end, first, now, onChange }) {
  const onBar = useRef(false); // 손잡이를 끌다 빈 곳에서 놓은 것은 누르기로 치지 않는다
  const [draft, setDraft] = useState({ start, end });
  useEffect(() => { setDraft({ start, end }); }, [start, end]);
  const max = ymCount(first, now) - 1;
  const at = (ym) => Math.min(1, Math.max(0, (ymCount(first, ym) - 1) / max));
  const left = (r) => `calc(${KNOB / 2}px + ${r} * (100% - ${KNOB}px))`;
  const dn = ymCount(draft.start, draft.end);
  const firstYear = Number(first.slice(0, 4));
  const ticks = [firstYear, ...TICKS.filter((y) => y - firstYear >= 3)];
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
  return (
    <div data-range-bar="1">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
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
        {ticks.map((y, i) => <span key={y} style={{ position: 'absolute', left: left(at(`${y}01`)), transform: i === 0 ? 'translateX(-13px)' : 'translateX(-50%)' }}>{y}</span>)}
      </div>
    </div>
  );
}
