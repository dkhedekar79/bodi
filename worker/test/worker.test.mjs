import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../src/app.js';
import { costOf } from '../src/budget.js';
import { MODELS, PLANS, LINES } from '../src/config.js';

class FakeKV {
  constructor() { this.m = new Map(); }
  async get(k, type) { const e = this.m.get(k); if (!e) return null; return type === 'json' ? JSON.parse(e.v) : e.v; }
  async put(k, v, o = {}) { this.m.set(k, { v, meta: o.metadata }); }
  async list({ prefix }) { const keys = [...this.m].filter(([k]) => k.startsWith(prefix)).map(([name, e]) => ({ name, metadata: e.meta })); return { keys, list_complete: true }; }
}

const ID = '123e4567-e89b-42d3-a456-426614174000';
const env = (plan) => { const e = { BODI_KV: new FakeKV(), SHARED_SECRET: 's3cret', ADMIN_TOKEN: 'adm', GROQ_API_KEY: 'x' }; if (plan) e.BODI_KV.m.set('plan:' + ID, { v: plan }); return e; };
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const USAGE = { input_tokens: 700, output_tokens: 30, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };

function fakeClient(reply, calls = []) {
  return () => ({ messages: { create: async (p) => { calls.push(p); return typeof reply === 'function' ? reply(p) : reply; } } });
}
const toolRes = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }], usage: USAGE });
const textRes = (obj, stop = 'end_turn') => ({ stop_reason: stop, content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) }], usage: USAGE });
const req = (path, body, headers = {}, method = 'POST') => new Request('https://w.test' + path, {
  method, headers: { 'x-bodi-install': ID, 'x-bodi-secret': 's3cret', 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined,
});
const CL = { task: 'econ essay', url: 'https://youtube.com/watch?v=1', title: 'Inflation lecture', excerpt: 'x'.repeat(2000) };
const run = (r, e, c, now = NOW) => handle(r, e, { makeClient: c, now: () => now });

test('rejects missing or wrong secret and bad install id', async () => {
  const e = env();
  assert.equal((await run(req('/classify', CL, { 'x-bodi-secret': 'nope' }), e, fakeClient({}))).status, 401);
  assert.equal((await run(req('/classify', CL, { 'x-bodi-install': 'abc' }), e, fakeClient({}))).status, 401);
});

test('classify: JSON in, JSON out, Haiku, low effort, structured output, excerpt capped', async () => {
  const e = env('free'); const calls = [];
  const res = await run(req('/classify', CL), e, fakeClient(textRes({ on_task: true, why: 'macro lecture on the essay topic' }), calls));
  const j = await res.json();
  assert.equal(j.ok, true); assert.equal(j.on_task, true);
  assert.deepEqual(j.quota, { used: 1, limit: 20 });
  const p = calls[0];
  assert.equal(p.model, MODELS.fast);
    assert.equal(p.output_config.format.type, 'json_schema');
  assert.ok(!JSON.stringify(p).includes('x'.repeat(501)), 'excerpt is capped at 500 chars');
  assert.ok(!JSON.stringify(p).includes('opus'));
});

test('free plan: 20 classify calls, then the friendly line; outline is 0', async () => {
  const e = env('free'); const c = fakeClient(textRes({ on_task: false, why: 'x' }));
  for (let i = 0; i < PLANS.free.classify; i++) assert.equal((await run(req('/classify', CL), e, c, NOW + i * 6000)).status, 200);
  const over = await run(req('/classify', CL), e, c, NOW + 25 * 6000 + 60000);
  assert.equal(over.status, 429);
  const j = await over.json();
  assert.equal(j.code, 'budget');
  assert.equal(j.line, "I'm out of juice for today. Timer and blocking still work.");
  const o = await run(req('/outline', { prompt: 'Write about inflation in 1500 words.' }), e, c);
  assert.equal((await o.json()).code, 'budget');
  // next UTC day resets
  assert.equal((await run(req('/classify', CL), e, c, NOW + 86400000)).status, 200);
});

test('pilot plan: set via admin, chat 50 / outline 5 / classify 200', async () => {
  const e = env();
  const set = await run(req('/admin/plan', { id: ID, plan: 'pilot' }, { authorization: 'Bearer adm' }, 'PUT'), e, fakeClient({}));
  assert.equal(set.status, 200);
  const u = await (await run(req('/usage', null, {}, 'GET'), e, fakeClient({}))).json();
  assert.equal(u.plan, 'pilot'); assert.equal(u.limits.chat, PLANS.pilot.chat);
  const r = await run(req('/chat', { messages: [{ role: 'user', content: 'hi' }] }), e, fakeClient(textRes('Hey. Got your back.')));
  assert.equal((await r.json()).ok, true);
});

test('per-minute rate limit', async () => {
  const e = env(); const c = fakeClient(textRes({ on_task: true, why: 'ok' }));
  await run(req('/admin/plan', { id: ID, plan: 'pilot' }, { authorization: 'Bearer adm' }, 'PUT'), e, c);
  let last;
  for (let i = 0; i < 14; i++) last = await run(req('/classify', CL), e, c);
  assert.equal(last.status, 429); assert.equal((await last.json()).code, 'rate');
});

test('chat: persona cached, volatile context after the breakpoint, Haiku by default, Sonnet when deep', async () => {
  const e = env(); const calls = [];
  await run(req('/admin/plan', { id: ID, plan: 'pilot' }, { authorization: 'Bearer adm' }, 'PUT'), e, fakeClient({}));
  const c = fakeClient(textRes('Ok. One ugly sentence.'), calls);
  const body = { task: 'intro', minLeft: 18, pageTitle: 'Docs', memory: 'Prefers short answers.', messages: [{ role: 'user', content: 'I cant start' }] };
  await run(req('/chat', body), e, c);
  const p = calls[0];
  assert.equal(p.model, MODELS.fast);
  assert.equal(p.system[0].cache_control.type, 'ephemeral');
  assert.equal(p.system[1].cache_control.type, 'ephemeral');
  assert.ok(!p.system.some((s) => s.text.includes('Page title: Docs')), 'no volatile text in system');
  assert.match(p.messages[0].content, /18 minutes left/);
  await run(req('/chat', { ...body, deep: true }), e, c);
  assert.equal(calls[1].model, MODELS.smart);
});

test('outline: Sonnet, structured, sources numbered', async () => {
  const e = env(); const calls = [];
  await run(req('/admin/plan', { id: ID, plan: 'pilot' }, { authorization: 'Bearer adm' }, 'PUT'), e, fakeClient({}));
  const out = { thesis: 'T', sections: [{ heading: 'A', points: ['b'] }], first_step: 'Open the doc.' };
  const r = await run(req('/outline', { prompt: 'Discuss the causes of inflation, 1200 words.', sources: [{ title: 'IMF', url: 'https://imf.org/x' }] }), e, fakeClient(toolRes('insert_outline', out), calls));
  const oj = await r.json();
  assert.equal(oj.thesis, 'T'); assert.equal(oj.action.name, 'insert_outline'); assert.deepEqual(oj.action.args, out);
  assert.equal(calls[0].tools[0].name, 'insert_outline'); assert.equal(calls[0].tools[0].strict, true);
  assert.deepEqual(calls[0].tool_choice, { type: 'tool', name: 'insert_outline' });
  assert.ok(!JSON.stringify(calls[0].tools).match(/maxLength|maxItems|minimum|maximum|minItems/), 'unsupported strict keywords are not sent');
  assert.equal(calls[0].model, MODELS.smart);
  assert.match(calls[0].messages[0].content, /1\. IMF/);
});

test('refusal, truncation and upstream errors give a friendly line and are not charged', async () => {
  const e = env();
  const bad = [textRes('', 'refusal'), textRes('{"on', 'max_tokens'), { stop_reason: 'end_turn', content: [], usage: USAGE }];
  for (const b of bad) {
    const j = await (await run(req('/classify', CL), e, fakeClient(b))).json();
    assert.equal(j.ok, false); assert.ok(j.line.length > 5);
  }
  const boom = () => ({ messages: { create: async () => { const x = new Error('rate'); x.status = 429; throw x; } } });
  const r = await run(req('/classify', CL), e, boom);
  assert.equal(r.status, 503); assert.equal((await r.json()).line, LINES.busy);
  const u = await (await run(req('/usage', null, {}, 'GET'), e, fakeClient({}))).json();
  assert.equal(u.used.classify, 0);
});

test('costs: tokens logged per call, /costs needs the admin token', async () => {
  const e = env();
  await run(req('/classify', CL), e, fakeClient(textRes({ on_task: true, why: 'ok' })));
  await run(req('/classify', CL), e, fakeClient(textRes({ on_task: true, why: 'ok' })));
  assert.equal((await run(req('/costs', null, {}, 'GET'), e, fakeClient({}))).status, 401);
  const j = await (await run(req('/costs?days=1', null, { authorization: 'Bearer adm' }, 'GET'), e, fakeClient({}))).json();
  const d = j.days[0];
  assert.equal(d.active_users, 1);
  assert.equal(d.users[0].in, 1400); assert.equal(d.users[0].out, 60);
  const expected = 2 * costOf(MODELS.fast, USAGE);
  assert.ok(Math.abs(d.total_cost_usd - expected) < 1e-6);
});

test('pricing math', () => {
  // 1000 in + 100 out on gpt-oss-20b = $0.000075 + $0.00003
  assert.ok(Math.abs(costOf('openai/gpt-oss-20b', { input_tokens: 1000, output_tokens: 100 }) - 0.000105) < 1e-12);
  assert.ok(Math.abs(costOf('openai/gpt-oss-120b', { input_tokens: 1000, output_tokens: 1000 }) - 0.00075) < 1e-12);
});

test('deep chat drops to Haiku when the Sonnet allowance is used up', async () => {
  const e = env(); const calls = [];
  await run(req('/admin/plan', { id: ID, plan: 'pilot' }, { authorization: 'Bearer adm' }, 'PUT'), e, fakeClient({}));
  const c = fakeClient(textRes('Ok.'), calls);
  const body = { deep: true, messages: [{ role: 'user', content: 'check my thesis' }] };
  for (let i = 0; i < PLANS.pilot.deep + 2; i++) await run(req('/chat', body), e, c, NOW + i * 10000);
  assert.deepEqual(calls.slice(0, PLANS.pilot.deep).map((x) => x.model), Array(PLANS.pilot.deep).fill(MODELS.smart));
  assert.deepEqual(calls.slice(PLANS.pilot.deep).map((x) => x.model), [MODELS.fast, MODELS.fast]);
});

test('chat can return an action: a validated-by-the-extension tool call, never run by the Worker', async () => {
  const e = env(); const calls = [];
  await run(req('/admin/plan', { id: ID, plan: 'pilot' }, { authorization: 'Bearer adm' }, 'PUT'), e, fakeClient({}));
  const res = { stop_reason: 'tool_use', usage: USAGE, content: [{ type: 'text', text: 'I can close the rest, if you say so.' }, { type: 'tool_use', id: 'x', name: 'close_tabs_except', input: { keep: ['docs'] } }] };
  const j = await (await run(req('/chat', { actions: true, messages: [{ role: 'user', content: 'clear out my tabs but keep the doc' }] }), e, fakeClient(res, calls))).json();
  assert.deepEqual(j.action, { name: 'close_tabs_except', args: { keep: ['docs'] } });
  assert.equal(j.reply, 'I can close the rest, if you say so.');
  assert.deepEqual(calls[0].tools.map((t) => t.name), ['open_tabs', 'close_tabs_except', 'group_tabs', 'block_sites', 'start_block']);
  assert.ok(!calls[0].tools.some((t) => ['create_doc', 'insert_outline', 'format_doc'].includes(t.name)), 'doc tools are not offered in chat');
  // a tool outside the chat set is refused
  const bad = { ...res, content: [{ type: 'tool_use', id: 'x', name: 'create_doc', input: { title: 'x', style: 'MLA' } }] };
  assert.equal((await run(req('/chat', { actions: true, messages: [{ role: 'user', content: 'hi' }] }), e, fakeClient(bad))).status, 502);
  // without actions: no tools are sent
  await run(req('/chat', { messages: [{ role: 'user', content: 'hi' }] }), e, fakeClient(textRes('Hey.'), calls));
  assert.equal(calls[1].tools, undefined);
});

import { toGroqRequest, fromGroqResponse, GroqClient } from '../src/groq.js';
test('Groq translation: system, JSON mode, tools in and out, usage', () => {
  const req = toGroqRequest({ model: 'm', max_tokens: 50, system: [{ type: 'text', text: 'SYS', cache_control: { type: 'ephemeral' } }], messages: [{ role: 'user', content: 'hi' }],
    output_config: { effort: 'low', format: { type: 'json_schema', schema: { type: 'object' } } } });
  assert.equal(req.messages[0].role, 'system'); assert.match(req.messages[0].content, /^SYS[\s\S]*JSON Schema/);
  assert.deepEqual(req.response_format, { type: 'json_object' }); assert.ok(!JSON.stringify(req).includes('cache_control'));
  const t = toGroqRequest({ model: 'm', max_tokens: 5, messages: [{ role: 'user', content: 'x' }], tools: [{ name: 'a', description: 'd', input_schema: { type: 'object' }, strict: true }], tool_choice: { type: 'tool', name: 'a' } });
  assert.deepEqual(t.tools[0], { type: 'function', function: { name: 'a', description: 'd', parameters: { type: 'object' } } });
  assert.deepEqual(t.tool_choice, { type: 'function', function: { name: 'a' } });
  const back = fromGroqResponse({ choices: [{ finish_reason: 'tool_calls', message: { content: 'ok', tool_calls: [{ id: '1', function: { name: 'a', arguments: '{"x":1}' } }] } }], usage: { prompt_tokens: 10, completion_tokens: 4 } });
  assert.deepEqual([back.stop_reason, back.content[1].input, back.usage], ['tool_use', { x: 1 }, { input_tokens: 10, output_tokens: 4 }]);
  assert.equal(fromGroqResponse({ choices: [{ finish_reason: 'length', message: { content: '{' } }] }).stop_reason, 'max_tokens');
});
test('GroqClient sends the key and maps HTTP errors to a status', async () => {
  let seen;
  const ok = new GroqClient({ apiKey: 'k', fetchImpl: async (u, o) => { seen = { u, o }; return { ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: 'hey' } }], usage: {} }) }; } });
  const r = await ok.messages.create({ model: 'm', max_tokens: 5, messages: [{ role: 'user', content: 'x' }] });
  assert.equal(r.content[0].text, 'hey'); assert.equal(seen.o.headers.authorization, 'Bearer k'); assert.match(seen.u, /api\.groq\.com/);
  const bad = new GroqClient({ apiKey: 'k', fetchImpl: async () => ({ ok: false, status: 429 }) });
  await assert.rejects(() => bad.messages.create({ model: 'm', max_tokens: 5, messages: [] }), (e) => e.status === 429);
  const why = new GroqClient({ apiKey: 'k', fetchImpl: async () => ({ ok: false, status: 404, text: async () => '{"error":{"message":"model_decommissioned"}}' }) });
  await assert.rejects(() => why.messages.create({ model: 'm', max_tokens: 5, messages: [] }), (e) => e.status === 404 && /model_decommissioned/.test(e.detail));
});

test('plan: several tool calls in order, parallel tools on, only planner tools allowed', async () => {
  const e = env('pilot'); const calls = [];
  const res = { stop_reason: 'tool_use', usage: USAGE, content: [
    { type: 'text', text: 'Setting up your calc homework.' },
    { type: 'tool_use', id: '1', name: 'create_file', input: { kind: 'doc', title: 'Calc problem set 4', starter: '- Do problem 1' } },
    { type: 'tool_use', id: '2', name: 'open_tabs', input: { urls: ['https://www.desmos.com/calculator'], group_title: 'Calc' } },
    { type: 'tool_use', id: '3', name: 'insert_outline', input: {} },
    { type: 'tool_use', id: '4', name: 'start_block', input: { task: 'Calc problem set 4', minutes: 45 } }] };
  const j = await (await run(req('/plan', { request: 'calc problem set 4', tabs: [{ title: 'Gmail', host: 'mail.google.com' }] }), e, fakeClient(res, calls))).json();
  assert.deepEqual(j.steps.map((s) => s.name), ['create_file', 'open_tabs', 'start_block'], 'insert_outline is not a planner tool');
  assert.equal(j.reply, 'Setting up your calc homework.');
  assert.equal(calls[0].parallel_tools, true); assert.equal(calls[0].model, MODELS.smart);
  assert.match(calls[0].messages[0].content, /Gmail \(mail\.google\.com\)/);
  assert.equal((await run(req('/plan', { request: 'x' }), e, fakeClient(res))).status, 400);
  const free = env('free');
  assert.equal((await (await run(req('/plan', { request: 'calc homework' }), free, fakeClient(res))).json()).code, 'budget');
});
test('screenshots: no vision model on Groq right now, so the call goes ahead on text alone', async () => {
  const e = env('pilot'); const calls = [];
  const img = 'data:image/jpeg;base64,' + 'A'.repeat(100);
  const out = textRes({ on_task: false, why: 'looks like a game', unsure: true });
  await run(req('/classify', { ...CL, image: img }), e, fakeClient(out, calls));
  assert.equal(PLANS.pilot.vision, 0);
  assert.equal(calls[0].model, MODELS.fast); assert.equal(typeof calls[0].messages[0].content, 'string', 'text only');
});

test('failures are logged with the real cause and listed at /admin/errors', async () => {
  const e = env('pilot');
  const boom = () => ({ messages: { create: async () => { const x = new Error('groq 404'); x.status = 404; x.detail = 'model_decommissioned'; throw x; } } });
  const r = await run(req('/classify', CL), e, boom);
  assert.equal(r.status, 502);
  const bad = textRes('this is not json at all');
  await run(req('/classify', CL), e, fakeClient(bad), NOW + 1000);
  const denied = await run(req('/admin/errors', null, {}, 'GET'), e, fakeClient({}));
  assert.equal(denied.status, 401);
  const list = await (await run(req('/admin/errors', null, { authorization: 'Bearer adm' }, 'GET'), e, fakeClient({}))).json();
  assert.equal(list.count, 2);
  assert.equal(list.errors[0].code, 'bad_json'); assert.match(list.errors[0].detail, /not json/);
  assert.equal(list.errors[1].status, 404); assert.match(list.errors[1].detail, /model_decommissioned/);
});

test('GroqClient default fetch works when called through the client (Workers throws Illegal invocation otherwise)', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = function (u) { if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation'); return Promise.resolve({ ok: true, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: 'hi' } }], usage: {} }) }); };
  try {
    const r = await new GroqClient({ apiKey: 'k' }).messages.create({ model: 'm', max_tokens: 5, messages: [{ role: 'user', content: 'x' }] });
    assert.equal(r.content[0].text, 'hi');
  } finally { globalThis.fetch = real; }
});

test('plan: if the model calls no tool (or Groq says tool_use_failed), fall back to a JSON plan; log what happened if still nothing', async () => {
  const words = { stop_reason: 'end_turn', usage: USAGE, content: [{ type: 'text', text: 'Setting you up.' }] };
  const planJson = textRes({ reply: 'On it.', steps: [{ name: 'open_tabs', args: { urls: ['https://www.desmos.com/calculator'], group_title: 'Calc' } }, { name: 'nope', args: {} }] });
  // 1) model answers in words, then the JSON fallback works
  let e = env('pilot'); let calls = []; let n = 0;
  let j = await (await run(req('/plan', { request: 'calc homework' }), e, fakeClient(() => (n++ ? planJson : words), calls))).json();
  assert.equal(j.ok, true); assert.equal(j.reply, 'On it.'); assert.deepEqual(j.steps.map((x) => x.name), ['open_tabs']);
  assert.equal(calls.length, 2); assert.ok(!calls[1].tools, 'fallback does not use tool calling'); assert.ok(calls[1].output_config.format.schema);
  // 2) Groq rejects with tool_use_failed, then the JSON fallback works
  n = 0;
  const failing = () => ({ messages: { create: async () => { if (!n++) { const x = new Error('groq 400'); x.status = 400; x.detail = '{"error":{"code":"tool_use_failed"}}'; throw x; } return planJson; } } });
  j = await (await run(req('/plan', { request: 'calc homework' }), env('pilot'), failing)).json();
  assert.equal(j.ok, true); assert.equal(j.steps.length, 1);
  // 3) other errors are not swallowed; nothing usable anywhere is logged with both attempts
  const e3 = env('pilot');
  assert.equal((await run(req('/plan', { request: 'calc homework' }), e3, fakeClient(words))).status, 502);
  const errs = await (await run(req('/admin/errors', null, { authorization: 'Bearer adm' }, 'GET'), e3, fakeClient({}))).json();
  assert.equal(errs.errors[0].code, 'empty'); assert.match(errs.errors[0].detail, /tools: .*text:Setting you up/);
});
