import Anthropic from '@anthropic-ai/sdk';
import { adminCheck } from '../../../lib/admin-auth';
import { kvGet, kvIncrBy, kvReady } from '../../../lib/kv';
import {
  AI_MODEL, API_TOOLS, MAX_ROUNDS, MAX_TOKENS, SYSTEM, checkInput, costOf, echoContent, roundsOf, runTool, turnOf,
} from '../../../lib/ai-tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// v358: AI 매수 비서. 대화는 화면(브라우저)이 들고 있고, 한 번 부르면 한 걸음만 간다: 도구 실행 또는 모델 답 한 번(60초 안).
// 요금이 나가는 주소라 ADMIN_TOKEN이 있어야 하고(짧으면 안 씀), 하루에 쓸 수 있는 돈(AI_DAILY_USD, 기본 1달러)을 KV로 센다. 못 세면 답하지 않는다.
// 대화 내용은 서버에 저장하지 않는다. 오류 원문도 응답에 넣지 않는다.
const DEADLINE = 52000;
const MIN_TOKEN = 12;
const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const dayKey = () => `ai:use:${new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '')}`;
const limitOf = () => { const v = Number(process.env.AI_DAILY_USD); return Math.round((v > 0 && v <= 100 ? v : 1) * 1e6); };

function setup() {
  const need = [];
  if (!(process.env.ANTHROPIC_API_KEY || '').trim()) need.push('ANTHROPIC_API_KEY');
  const token = (process.env.ADMIN_TOKEN || '').trim();
  if (!token) need.push('ADMIN_TOKEN'); else if (token.length < MIN_TOKEN) need.push('ADMIN_TOKEN_SHORT');
  if (!kvReady()) need.push('KV');
  return need;
}

export async function GET(request) {
  const need = setup();
  if (need.length) return json({ ok: true, ready: false, need });
  if (!adminCheck(request).ok) return json({ ok: true, ready: true, locked: true });
  let used = null;
  try { used = Number(await kvGet(dayKey())) || 0; } catch (e) { /* 아래에서 null로 */ }
  return json({ ok: true, ready: true, locked: false, used: used == null ? null : used / 1e6, limit: limitOf() / 1e6 });
}

// 모델 오류 → 화면에 보일 코드(원문은 로그에만)
function codeOf(e) {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'KEY';
  if (e instanceof Anthropic.RateLimitError) return 'BUSY';
  if (e instanceof Anthropic.APIUserAbortError) return 'TIMEOUT';
  if (e instanceof Anthropic.APIConnectionError) return 'NETWORK';
  if (e instanceof Anthropic.BadRequestError) return e.type === 'billing_error' || /credit balance/i.test(e.message) ? 'CREDIT' : 'BAD';
  if (e instanceof Anthropic.APIError) return e.status === 402 ? 'CREDIT' : e.status >= 500 ? 'BUSY' : 'BAD';
  return 'NETWORK';
}

export async function POST(request) {
  if (setup().length) return json({ ok: false, code: 'SETUP' }, 503);
  const who = adminCheck(request);
  if (!who.ok) return json({ ok: false, code: 'LOCKED' }, who.status);
  let body;
  try { const t = await request.text(); if (t.length > 900000) return json({ ok: false, code: 'LONG' }, 413); body = JSON.parse(t); } catch (e) { return json({ ok: false, code: 'BAD' }, 400); }
  const messages = body?.messages; const turn = turnOf(messages);
  if (!turn) return json({ ok: false, code: 'BAD' }, 400);

  if (turn === 'tools') {
    const { origin } = new URL(request.url);
    const until = Date.now() + 55000;
    const getJson = async (path) => {
      try {
        const r = await fetch(new URL(path, origin), { cache: 'no-store', signal: AbortSignal.timeout(Math.max(1000, until - Date.now())) });
        return r.ok ? await r.json() : null;
      } catch (e) { return null; }
    };
    const calls = messages[messages.length - 1].content.filter((b) => b.type === 'tool_use');
    const content = await Promise.all(calls.map(async (c) => {
      const bad = checkInput(c.name, c.input);
      let out = null;
      if (!bad) { try { out = await runTool(c.name, c.input, getJson); } catch (e) { console.error('[assistant tool]', c.name, e?.message); out = { error: '자료를 읽다가 문제가 생겼어요.' }; } }
      return { type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(bad ? { error: bad } : out), ...(bad || out?.error ? { is_error: true } : {}) };
    }));
    return json({ ok: true, content });
  }

  // 돈 먼저 잡아 두고(중간에 끊겨도 센 값이 남게) 끝나면 실제 쓴 만큼으로 고친다
  const key = dayKey(); const limit = limitOf();
  const hold = Math.round((JSON.stringify(messages).length / 2) * 5 + MAX_TOKENS * 20);
  let used;
  try {
    used = await kvIncrBy(key, hold, 40 * 86400);
    if (used - hold >= limit) { await kvIncrBy(key, -hold, 40 * 86400); return json({ ok: false, code: 'LIMIT', used: (used - hold) / 1e6, limit: limit / 1e6 }, 429); }
  } catch (e) { return json({ ok: false, code: 'KV' }, 503); }

  // Next가 서버 fetch(POST 포함)를 저장해 재사용하지 않게 no-store
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY.trim(), maxRetries: 1, fetch: (u, i) => fetch(u, { ...i, cache: 'no-store' }) });
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), DEADLINE);
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (o) => { try { ctrl.enqueue(enc.encode(`${JSON.stringify(o)}\n`)); } catch (e) { /* 화면이 닫힘 */ } };
      let spent = null; let started = null; const t0 = Date.now();
      try {
        const s = client.beta.messages.stream({
          model: AI_MODEL, max_tokens: MAX_TOKENS, system: SYSTEM, tools: API_TOOLS, messages,
          thinking: { type: 'adaptive' }, output_config: { effort: body.quick === true ? 'low' : 'medium' },
          cache_control: { type: 'ephemeral' },
          betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
          ...(roundsOf(messages) >= MAX_ROUNDS ? { tool_choice: { type: 'none' } } : {}),
        }, { signal: abort.signal });
        for await (const ev of s) {
          if (ev.type === 'message_start') started = ev.message;
          if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') send({ t: 'text', v: ev.delta.text });
          else if (ev.type === 'content_block_start') send({ t: 'block', v: ev.content_block.type });
        }
        const m = await s.finalMessage();
        spent = costOf(m.usage, m.model);
        used += spent - hold;
        send({ t: 'done', stop: m.stop_reason, content: echoContent(m.content), usd: spent / 1e6, used: used / 1e6, limit: limit / 1e6 });
      } catch (e) {
        const code = abort.signal.aborted ? 'TIMEOUT' : codeOf(e);
        console.error('[assistant]', code, e?.status || '', e?.name || '');
        // 시작도 못 했으면 돌려준다. 중간에 끊겼으면 넣은 글 + 걸린 시간만큼(1초에 150토큰으로 넉넉히) 쓴 것으로 어림한다. 시작했는지 모르면 잡아 둔 만큼.
        if (started) spent = Math.min(hold, costOf({ ...started.usage, output_tokens: Math.min(MAX_TOKENS, ((Date.now() - t0) / 1000) * 150) }, started.model));
        else if (code !== 'TIMEOUT' && code !== 'NETWORK') spent = 0;
        send({ t: 'error', code });
      } finally {
        clearTimeout(timer);
        if (spent != null) { try { await kvIncrBy(key, spent - hold, 40 * 86400); } catch (e) { console.error('[assistant] 사용액 고치기 실패'); } }
        try { ctrl.close(); } catch (e) { /* 이미 닫힘 */ }
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' } });
}
