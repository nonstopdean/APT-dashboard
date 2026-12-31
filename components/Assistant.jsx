'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PALETTE } from '../lib/ui-helpers';
import { TOOL_LIST } from '../lib/ai-tools';
import { regionLabel } from '../lib/regions';
import { mdBlocks, mdInline } from '../lib/mini-md';
import { cleanHomes, HOMES_KEY } from '../lib/my-homes';
import AdminTokenBox, { useAdminToken } from './AdminTokenBox';

// v358: AI 매수 비서 화면. 대화(메시지 전체)는 이 화면이 들고 있고 서버에는 저장하지 않는다. 다른 탭에 갔다 와도 새로고침 전까지는 남는다.
// 한 걸음마다 /api/assistant를 부른다: 모델 답(글이 흘러 들어옴) → 도구가 필요하면 도구 실행 → 다시 모델.
// 메시지는 뒤에 붙이기만 한다(앞을 고치면 API가 거절한다). 실패하면 마지막 완성된 곳에서 이어 간다.
const saved = { msgs: [], safe: 0, spent: 0 };
const EXAMPLES = [
  '무주택이고 현금 4억이 있어요. 성남 수정구 재개발 빌라와 화성 동탄구 아파트 중 어디가 나을까요?',
  '조정대상지역이 아닌 수도권에서 요즘 오르는 곳 5곳을 비교해 줘',
  '성남 수정구에서 5억~8억 사이 아파트 단지를 추천해 줘',
  '수정구 7억 아파트를 생애최초로 사면 대출과 세금이 얼마예요?',
];
const ERR = {
  KEY: 'API 키가 맞지 않아요. Vercel의 ANTHROPIC_API_KEY를 확인하고 다시 배포해 주세요.',
  CREDIT: 'Claude API 잔액이 부족해요. platform.claude.com의 결제 화면에서 충전해 주세요.',
  LIMIT: '오늘 쓸 수 있는 금액을 다 썼어요. 자정이 지나면 다시 쓸 수 있어요.',
  BUSY: 'Claude 서버가 바빠요. 잠시 뒤 다시 시도해 주세요.',
  TIMEOUT: '답이 1분 안에 끝나지 않았어요. 다시 시도하면 더 짧게 생각하고 답해요.',
  NETWORK: '연결이 끊겼어요. 다시 시도해 주세요.',
  REFUSED: '안전 장치가 이 답을 막았어요. 질문을 바꿔서 물어봐 주세요.',
  CUT: '답이 너무 길어 중간에 끊겼어요. 다시 시도하거나 질문을 나눠 주세요.',
  LONG: '대화가 너무 길어졌어요. 「새 대화」로 시작해 주세요.',
  LOCKED: '비밀 값이 맞지 않아요. 「지우기」를 누르고 다시 넣어 주세요.',
  KV: '사용 금액을 셀 수 없어서 멈췄어요. 잠시 뒤 다시 시도해 주세요.',
  BAD: '요청이 처리되지 않았어요. 「새 대화」로 다시 시작해 주세요.',
};
const NEED = {
  ANTHROPIC_API_KEY: ['ANTHROPIC_API_KEY', 'platform.claude.com에서 결제를 등록하고 만든 API 키'],
  ADMIN_TOKEN: ['ADMIN_TOKEN', '직접 정한 긴 비밀번호(12자 이상)'],
  ADMIN_TOKEN_SHORT: ['ADMIN_TOKEN', '지금 값이 너무 짧아요. 12자 이상으로 바꿔 주세요'],
  KV: ['KV 저장소', '사용 금액을 세는 저장소 연결(Upstash)'],
};
const usd = (v) => `$${v.toFixed(2)}`;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

// 「내 매물 비교」에 넣어 둔 매물을 글로(사용자가 켰을 때만 보낸다)
function homesText() {
  try {
    const st = cleanHomes(JSON.parse(localStorage.getItem(HOMES_KEY) || 'null'));
    const F = [['buy', '매수가', '억'], ['area', '전용', '㎡'], ['landAr', '대지지분', '㎡'], ['right', '권리가액', '억'], ['unit', '조합원 분양가', '억'], ['years', '입주까지', '년'], ['deposit', '이어받을 보증금', '억'], ['loan', '대출', '억']];
    return st.items.map((h) => `- ${h.name || '이름 없음'}(${h.kind === 'apt' ? '아파트' : '재개발 빌라'}, ${regionLabel(h.code)} 코드 ${h.code} ${h.dong} ${h.jibun}): ${F.filter(([k]) => h[k] !== '').map(([k, l, u]) => `${l} ${h[k]}${u}`).join(', ') || '값 없음'}${h.rg ? ' (권리가액은 어림값)' : ''}`).join('\n');
  } catch (e) { return ''; }
}

const Inline = ({ text }) => mdInline(text).map((s, i) => (s.href
  ? <a key={i} href={s.href} target="_blank" rel="noreferrer" style={{ color: PALETTE.accentDark }}>{s.t}</a>
  : s.b ? <b key={i}>{s.t}</b> : <React.Fragment key={i}>{s.t}</React.Fragment>));
const Answer = React.memo(function Answer({ text }) {
  return mdBlocks(text).map((b, i) => {
    if (b.k === 'h') return <div key={i} style={{ fontWeight: 800, fontSize: 15, margin: '12px 0 4px' }}><Inline text={b.t} /></div>;
    if (b.k === 'li') return <div key={i} style={{ display: 'flex', gap: 6, margin: `3px 0 3px ${b.deep ? 16 : 0}px` }}><span style={{ flexShrink: 0 }}>{b.n || '•'}</span><span style={{ minWidth: 0 }}><Inline text={b.t} /></span></div>;
    if (b.k === 'table') {
      const cell = { border: `1px solid ${PALETTE.border}`, padding: '5px 8px', textAlign: 'left', verticalAlign: 'top' };
      return (
        <div key={i} style={{ overflowX: 'auto', margin: '8px 0' }}>
          <table style={{ borderCollapse: 'collapse', fontSize: 13, width: '100%' }}>
            <thead><tr>{b.head.map((c, j) => <th key={j} style={{ ...cell, background: PALETTE.accentSoft }}><Inline text={c} /></th>)}</tr></thead>
            <tbody>{b.rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j} style={cell}><Inline text={c} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    }
    return <p key={i} style={{ margin: '6px 0', whiteSpace: 'pre-wrap' }}><Inline text={b.t} /></p>;
  });
});

// 메시지 → 화면에 보일 줄: 사람 질문 / 답 글 / 찾아본 자료 이름
function rowsOf(msgs) {
  const rows = [];
  msgs.forEach((m) => {
    if (m.role === 'user') {
      const q = m.content.filter((b) => b.type === 'text').pop();
      if (q) rows.push({ k: 'q', t: q.text });
      return;
    }
    const used = m.content.filter((b) => b.type === 'tool_use');
    const text = m.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    if (text.trim()) rows.push({ k: 'a', t: text });
    if (used.length) rows.push({ k: 'tool', t: used.map((c) => `${TOOL_LIST.find((x) => x.name === c.name)?.label || c.name}${c.input?.code ? `(${regionLabel(c.input.code)})` : c.input?.query ? `(${c.input.query})` : ''}`).join(', ') });
  });
  return rows;
}

export default function Assistant({ styles }) {
  const { token, setToken } = useAdminToken();
  const [st, setSt] = useState(null); // GET 결과
  const [msgs, setMsgs] = useState(saved.msgs);
  const [live, setLive] = useState('');
  const [busy, setBusy] = useState(''); // '' | 하는 일
  const [err, setErr] = useState(null);
  const [draft, setDraft] = useState('');
  const [withHomes, setWithHomes] = useState(false);
  const [homes, setHomes] = useState('');
  const run = useRef(null);
  const endRef = useRef(null);

  const keep = (m) => { saved.msgs = m; setMsgs(m); };
  useEffect(() => { setHomes(homesText()); return () => run.current?.abort(); }, []);
  useEffect(() => {
    let off = false;
    fetch('/api/assistant', { headers: token ? { 'x-admin-token': token } : {}, cache: 'no-store' }).then((r) => r.json()).then((d) => { if (!off) setSt(d); }).catch(() => { if (!off) setSt({ ok: false }); });
    return () => { off = true; };
  }, [token]);

  const step = useCallback(async (list, quick, signal) => {
    const res = await fetch('/api/assistant', { method: 'POST', signal, headers: { 'Content-Type': 'application/json', 'x-admin-token': token }, body: JSON.stringify({ messages: list, quick }) });
    if (!(res.headers.get('content-type') || '').includes('ndjson')) {
      const d = await res.json().catch(() => null);
      if (d?.ok) return { results: d.content };
      return { code: d?.code || (res.status === 504 ? 'TIMEOUT' : 'NETWORK') };
    }
    const rd = res.body.getReader(); const dec = new TextDecoder(); let buf = ''; let text = ''; let done = null;
    for (;;) {
      const { value, done: end } = await rd.read();
      if (end) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines.filter(Boolean)) {
        const o = JSON.parse(l);
        if (o.t === 'text') { text += o.v; setLive(text); setBusy('쓰는 중'); }
        else if (o.t === 'done') done = o;
        else if (o.t === 'error') return { code: o.code };
      }
    }
    return done ? { done } : { code: 'NETWORK' };
  }, [token]);

  const go = useCallback(async (start, quick = false) => {
    const ac = new AbortController(); run.current = ac;
    let list = start; keep(list); setErr(null);
    try {
      for (let i = 0; i < 20; i += 1) {
        const tools = list[list.length - 1].role === 'assistant';
        setLive(''); setBusy(tools ? '자료를 찾는 중' : '생각하는 중');
        const r = await step(list, quick, ac.signal);
        if (r.code) { setErr(r.code); break; }
        if (r.results) { list = [...list, { role: 'user', content: r.results }]; keep(list); continue; }
        const d = r.done; const calls = d.content.some((b) => b.type === 'tool_use');
        saved.spent += d.usd;
        setSt((s) => ({ ...s, used: d.used, limit: d.limit }));
        if (d.stop === 'refusal') { setErr('REFUSED'); break; }
        if (d.stop === 'tool_use' && calls) { list = [...list, { role: 'assistant', content: d.content }]; keep(list); continue; }
        if (calls || !d.content.some((b) => b.type === 'text' && b.text.trim())) { setErr('CUT'); break; }
        list = [...list, { role: 'assistant', content: d.content }]; saved.safe = list.length; keep(list);
        if (d.stop === 'max_tokens') setErr('CUT');
        break;
      }
    } catch (e) { if (!ac.signal.aborted) setErr('NETWORK'); }
    if (run.current === ac) { run.current = null; setBusy(''); setLive(''); }
  }, [step]);

  const ask = async (text) => {
    const q = text.trim(); if (!q || busy) return;
    const today = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'long' }).format(new Date());
    const ctx = `오늘은 ${today}입니다.${withHomes && homes ? `\n제가 「내 매물 비교」에 넣어 둔 매물입니다. 직접 적은 값이라 틀릴 수 있어요.\n${homes}` : ''}`;
    setDraft('');
    const p = go([...saved.msgs.slice(0, saved.safe), { role: 'user', content: [{ type: 'text', text: ctx }, { type: 'text', text: q }] }]);
    await wait(50); endRef.current?.scrollIntoView({ block: 'end' });
    await p;
  };
  const stop = () => { run.current?.abort(); run.current = null; setBusy(''); setLive(''); keep(saved.msgs.slice(0, saved.safe)); };
  const reset = () => { run.current?.abort(); run.current = null; saved.safe = 0; saved.spent = 0; setBusy(''); setLive(''); setErr(null); keep([]); };

  if (!st) return <div style={styles.card}>불러오는 중…</div>;
  if (!st.ok) return <div style={styles.card}>비서 상태를 확인하지 못했어요. 새로고침해 주세요.</div>;
  if (!st.ready) {
    return (
      <div style={{ ...styles.card, lineHeight: 1.7, fontSize: 14 }} data-ai-setup="1">
        <b>아직 준비가 안 됐어요.</b> Vercel → Settings → Environment Variables에 아래 값을 넣고 다시 배포(Redeploy)하면 바로 쓸 수 있어요.
        {st.need.map((k) => <div key={k} style={{ marginTop: 6 }}>• <code>{NEED[k]?.[0] || k}</code> — {NEED[k]?.[1]}</div>)}
        <div style={{ marginTop: 8, color: PALETTE.textMuted, fontSize: 12.5 }}>값은 채팅이나 화면에 붙이지 말고 Vercel에만 넣어 주세요.</div>
      </div>
    );
  }
  const rows = rowsOf(msgs);
  const btn = { border: `1px solid ${PALETTE.border}`, background: PALETTE.panel, borderRadius: 999, padding: '7px 12px', fontSize: 12.5, cursor: 'pointer', color: PALETTE.textPrimary };
  const again = err && !['REFUSED', 'LONG', 'BAD', 'LOCKED'].includes(err) && msgs.length > saved.safe;
  return (
    <div data-ai="1" style={{ maxWidth: 820 }}>
      <AdminTokenBox token={token} setToken={setToken} />
      {token && st.locked && <div style={{ color: '#B23A2E', fontSize: 13, marginBottom: 10 }}>{ERR.LOCKED}</div>}
      {token && !st.locked && (
        <div style={{ ...styles.card, padding: 14 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: PALETTE.textMuted, marginBottom: 8 }}>
            <span data-ai-used="1">오늘 {st.used == null ? '확인 못 함' : usd(st.used)} / 한도 {usd(st.limit)}{saved.spent > 0 ? ` · 이 대화 ${usd(saved.spent)}` : ''}</span>
            {msgs.length > 0 && <button type="button" data-ai-reset="1" onClick={reset} style={{ ...btn, marginLeft: 'auto' }}>새 대화</button>}
          </div>
          {!msgs.length && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
              {EXAMPLES.map((q) => <button key={q} type="button" data-ai-example="1" onClick={() => setDraft(q)} style={{ ...btn, borderRadius: 10, textAlign: 'left', lineHeight: 1.5 }}>{q}</button>)}
            </div>
          )}
          <div aria-live="polite" style={{ fontSize: 14, lineHeight: 1.65, overflowWrap: 'anywhere' }}>
            {rows.map((r, i) => (r.k === 'q'
              ? <div key={i} data-ai-q="1" style={{ background: PALETTE.accentSoft, borderRadius: 12, padding: '8px 12px', margin: '12px 0 8px', whiteSpace: 'pre-wrap', fontWeight: 600 }}>{r.t}</div>
              : r.k === 'tool' ? <div key={i} data-ai-tool="1" style={{ fontSize: 12, color: PALETTE.textMuted, margin: '4px 0' }}>🔎 찾아본 자료: {r.t}</div>
                : <div key={i} data-ai-a="1"><Answer text={r.t} /></div>))}
            {live && <div data-ai-live="1"><Answer text={live} /></div>}
            {busy && <div data-ai-busy="1" style={{ fontSize: 12.5, color: PALETTE.accentDark, margin: '8px 0', fontWeight: 700 }}>⏳ {busy}… <button type="button" onClick={stop} style={{ ...btn, padding: '3px 10px', marginLeft: 6 }}>멈추기</button></div>}
            {err && <div data-ai-err={err} style={{ background: '#FEF3F2', color: '#B23A2E', borderRadius: 10, padding: '8px 12px', margin: '8px 0', fontSize: 13 }}>{ERR[err] || ERR.NETWORK}{again && <button type="button" data-ai-again="1" onClick={() => go(saved.msgs, err === 'TIMEOUT' || err === 'CUT')} style={{ ...btn, padding: '3px 10px', marginLeft: 8 }}>다시 시도</button>}</div>}
            <div ref={endRef} style={{ scrollMarginBottom: 80 }} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); ask(draft); }} style={{ marginTop: 10 }}>
            <textarea
              data-ai-input="1" value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={3000}
              placeholder="예산, 가진 집 수, 직접 살 집인지를 같이 적으면 더 정확해요"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.innerWidth > 720) { e.preventDefault(); ask(draft); } }}
              style={{ width: '100%', boxSizing: 'border-box', border: `1px solid ${PALETTE.border}`, borderRadius: 10, padding: '10px 12px', fontSize: 16, lineHeight: 1.5, fontFamily: 'inherit', resize: 'vertical' }}
            />
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 6 }}>
              {homes && <label style={{ fontSize: 12.5, display: 'flex', gap: 5, alignItems: 'center' }}><input type="checkbox" data-ai-homes="1" checked={withHomes} onChange={(e) => setWithHomes(e.target.checked)} /> 「내 매물 비교」에 넣은 매물도 보내기</label>}
              <button type="submit" data-ai-send="1" disabled={!!busy || !draft.trim()} style={{ marginLeft: 'auto', border: 'none', borderRadius: 10, padding: '10px 20px', fontWeight: 800, fontSize: 14, color: '#fff', background: busy || !draft.trim() ? PALETTE.textMuted : PALETTE.accent, cursor: 'pointer' }}>물어보기</button>
            </div>
          </form>
        </div>
      )}
      <div style={{ fontSize: 11.5, color: PALETTE.textMuted, lineHeight: 1.6, marginTop: 8 }}>
        AI가 이 사이트 자료로 정리한 참고용 답이라 틀릴 수 있고, 앞으로의 가격은 알 수 없어요. 계약 전에는 은행·세무사·구청에 확인하세요. 물어본 내용은 답을 만들려고 Anthropic(Claude를 만든 회사)에 보내지고 30일 동안 보관될 수 있으니 주민등록번호 같은 개인정보는 적지 마세요. 이 사이트에는 저장하지 않아서 새로고침하면 대화가 사라져요.
      </div>
    </div>
  );
}
