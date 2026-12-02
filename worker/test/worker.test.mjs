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
const env = () => ({ BODI_KV: new FakeKV(), SHARED_SECRET: 's3cret', ADMIN_TOKEN: 'adm', ANTHROPIC_API_KEY: 'x' });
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
  const e = env(); const calls = [];
  const res = await run(req('/classify', CL), e, fakeClient(textRes({ on_task: true, why: 'macro lecture on the essay topic' }), calls));
  const j = await res.json();
  assert.equal(j.ok, true); assert.equal(j.on_task, true);
  assert.deepEqual(j.quota, { used: 1, limit: 20 });
  const p = calls[0];
  assert.equal(p.model, MODELS.fast);
  assert.equal(p.output_config.effort, 'low');
  assert.equal(p.output_config.format.type, 'json_schema');
  assert.ok(!JSON.stringify(p).includes('x'.repeat(501)), 'excerpt is capped at 500 chars');
  assert.ok(!JSON.stringify(p).includes('opus'));
});

test('free plan: 20 classify calls, then the friendly line; outline is 0', async () => {
  const e = env(); const c = fakeClient(textRes({ on_task: false, why: 'x' }));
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
  assert.equal(u.plan, 'pilot'); assert.equal(u.limits.chat, 50);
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
  assert.equal(calls[0].tool_choice.type, 'auto');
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
  assert.ok(Math.abs(d.total_cost_usd - expected) < 1e-9);
});

test('pricing math', () => {
  // 1000 in + 100 out on Haiku = $0.0001 + $0.00005
  assert.ok(Math.abs(costOf('claude-haiku-5-5', { input_tokens: 1000, output_tokens: 100 }) - 0.00015) < 1e-12);
  assert.ok(Math.abs(costOf('claude-sonnet-5-5', { input_tokens: 1000, output_tokens: 1000, cache_read_input_tokens: 1000 }) - (0.002 + 0.01 + 0.0001)) < 1e-12);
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
