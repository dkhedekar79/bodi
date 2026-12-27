import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../src/app.js';
import { costOf, newTotals } from '../src/budget.js';
import { MODELS, PLANS, LINES, DAILY_CAP_USD } from '../src/config.js';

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
  assert.deepEqual(j.quota, { used: 1, limit: PLANS.free.classify });
  const p = calls[0];
  assert.equal(p.model, MODELS.fast);
    assert.equal(p.output_config.format.type, 'json_schema');
  assert.ok(!JSON.stringify(p).includes('x'.repeat(501)), 'excerpt is capped at 500 chars');
  assert.ok(!JSON.stringify(p).includes('opus'));
});

test('free plan: daily classify allowance, then a line that points at Pro', async () => {
  const e = env('free'); const c = fakeClient(textRes({ on_task: false, why: 'x' }));
  for (let i = 0; i < PLANS.free.classify; i++) assert.equal((await run(req('/classify', CL), e, c, NOW + i * 6000)).status, 200);
  const over = await run(req('/classify', CL), e, c, NOW + 40 * 6000 + 60000);
  assert.equal(over.status, 429);
  const j = await over.json();
  assert.equal(j.code, 'budget');
  assert.equal(j.line, LINES.freeLimit.classify);
  assert.equal(j.upgrade, true); assert.equal(j.plan, 'free'); assert.equal(j.pro, false);
  // next UTC day resets
  assert.equal((await run(req('/classify', CL), e, c, NOW + 86400000)).status, 200);
});

test('free plan: one setup a day, shared by outline and plan', async () => {
  const e = env('free');
  const out = { thesis: 'T', sections: [{ heading: 'A', points: ['b'] }], first_step: 'Open the doc.' };
  const first = await run(req('/outline', { prompt: 'Write about inflation in 1500 words.' }), e, fakeClient(toolRes('insert_outline', out)));
  const fj = await first.json();
  assert.equal(fj.ok, true); assert.deepEqual(fj.quota, { used: 1, limit: 1 });
  const second = await (await run(req('/plan', { request: 'calc homework' }), e, fakeClient(textRes({})), NOW + 61000)).json();
  assert.equal(second.code, 'budget'); assert.equal(second.line, LINES.freeLimit.setup);
});

test('free plan: 10 chat messages a day, then the Pro line', async () => {
  const e = env('free'); const c = fakeClient(textRes('Ok.'));
  for (let i = 0; i < PLANS.free.chat; i++) assert.equal((await run(req('/chat', { messages: [{ role: 'user', content: 'hi' }] }), e, c, NOW + i * 6000)).status, 200);
  const j = await (await run(req('/chat', { messages: [{ role: 'user', content: 'hi' }] }), e, c, NOW + 20 * 6000)).json();
  assert.equal(j.code, 'budget'); assert.equal(j.line, LINES.freeLimit.chat);
});

test('after launch: 7-day Pro trial from first call, then Free; admin plan wins', async () => {
  const e = env(); e.LAUNCHED = 'true';
  const usage = async (t) => (await run(req('/usage', null, {}, 'GET'), e, fakeClient({}), t)).json();
  const u1 = await usage(NOW);
  assert.equal(u1.plan, 'trial'); assert.equal(u1.pro, true); assert.equal(u1.trialEndsAt, NOW + 7 * 86400000);
  assert.equal((await usage(NOW + 6 * 86400000)).plan, 'trial');
  const u2 = await usage(NOW + 7 * 86400000 + 1);
  assert.equal(u2.plan, 'free'); assert.equal(u2.pro, false); assert.equal(u2.limits.setup, 1);
  await run(req('/admin/plan', { id: ID, plan: 'founding' }, { authorization: 'Bearer adm' }, 'PUT'), e, fakeClient({}));
  const u3 = await usage(NOW + 8 * 86400000);
  assert.equal(u3.plan, 'founding'); assert.equal(u3.pro, true);
});

test("the website's signed note decides the plan; a forged or old one doesn't", async () => {
  const { createHmac } = await import('node:crypto');
  const e = { ...env(), LAUNCHED: 'true', PLAN_SECRET: 'shared' };
  const note = (plan, exp, secret = 'shared') => { const b = `${plan}.${exp}`; return { 'x-bodi-plan': `${b}.${createHmac('sha256', secret).update(b).digest('hex')}` }; };
  const plan = async (headers, on = e) => (await (await run(req('/usage', null, headers, 'GET'), on, fakeClient({}))).json()).plan;
  const soon = NOW / 1000 + 60;
  assert.equal(await plan(note('pro', soon)), 'pro');
  assert.equal(await plan(note('free', soon)), 'free');
  assert.equal(await plan(note('pro', soon, 'wrong')), 'trial');
  assert.equal(await plan(note('pro', NOW / 1000 - 1)), 'trial');
  assert.equal(await plan({ 'x-bodi-plan': 'pro' }), 'trial');
  assert.equal(await plan(note('free', soon), { ...e, BODI_KV: env('lifetime').BODI_KV }), 'lifetime');
});

test('before launch: installs without a plan are pilot testers', async () => {
  const u = await (await run(req('/usage', null, {}, 'GET'), env(), fakeClient({}))).json();
  assert.equal(u.plan, 'pilot'); assert.equal(u.pro, true);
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

const PLAN_OK = { title: 'Revise a subject', matched: '', reply: 'Setting up your revision.', ask: 'Which exam board and which pages do you want open?',
  steps: [{ name: 'create_file', args: { kind: 'doc', title: 'Physics revision', starter: '- Past paper' } }, { name: 'open_tabs', args: { urls: ['https://www.google.com/search?q=aqa+gcse+physics+specification'], group_title: 'Physics' } }, { name: 'nope', args: {} }, { name: 'start_block', args: { task: 'Physics', minutes: 45 } }] };
const HABIT = { id: 'h1', title: 'Revise a subject', request: 'revise physics', how: 'open my AQA spec and mathsgenie.co.uk', steps: [{ name: 'open_tabs', args: { urls: ['https://mathsgenie.co.uk'], group_title: 'Revision' } }] };

test('plan: first time. JSON in, steps + a question out, bad steps dropped, saved setups are sent', async () => {
  const e = env('pilot'); const calls = [];
  const j = await (await run(req('/plan', { request: 'revise physics', tabs: [{ title: 'Inbox', host: 'mail.google.com' }] }), e, fakeClient(textRes(PLAN_OK), calls))).json();
  assert.equal(j.ok, true); assert.equal(j.matched, ''); assert.equal(j.title, 'Revise a subject');
  assert.match(j.ask, /exam board/); assert.deepEqual(j.steps.map((x) => x.name), ['create_file', 'open_tabs', 'start_block']);
  assert.ok(!calls[0].tools, 'plain JSON, no tool calling'); assert.equal(calls[0].model, MODELS.smart); assert.match(calls[0].messages[0].content, /None yet/);
  assert.deepEqual(j.quota, { used: 1, limit: PLANS.pilot.plan });
  assert.equal((await run(req('/plan', { request: 'x' }), e, fakeClient({}))).status, 400);
});

test('plan: a saved setup is passed along, and matching it drops the question', async () => {
  const e = env('pilot'); const calls = [];
  const out = textRes({ ...PLAN_OK, matched: 'h1', ask: 'should be ignored', title: 'whatever' });
  const j = await (await run(req('/plan', { request: 'revise chemistry', habits: [HABIT, { id: 'bad id!', title: 'x' }, { ...HABIT, id: 'h1' }] }), e, fakeClient(out, calls))).json();
  const sent = calls[0].messages[0].content;
  assert.match(sent, /id: h1/); assert.match(sent, /mathsgenie\.co\.uk/); assert.match(sent, /open my AQA spec/); assert.ok(!/bad id/.test(sent)); assert.equal((sent.match(/id: h1/g) || []).length, 1, 'duplicates dropped');
  assert.equal(j.matched, 'h1'); assert.equal(j.ask, ''); assert.equal(j.title, 'Revise a subject', 'a matched setup keeps its own title');
  const unknown = await (await run(req('/plan', { request: 'revise chemistry', habits: [HABIT] }), env('pilot'), fakeClient(textRes({ ...PLAN_OK, matched: 'made-up' })))).json();
  assert.equal(unknown.matched, '', 'an id that was not sent is ignored');
});

test('plan: feedback sends the previous steps back so the model can change them', async () => {
  const e = env('pilot'); const calls = [];
  await run(req('/plan', { request: 'revise physics', feedback: 'open my AQA spec and mathsgenie.co.uk', previous: PLAN_OK.steps }), e, fakeClient(textRes({ ...PLAN_OK, ask: '' }), calls));
  const sent = calls[0].messages[0].content;
  assert.match(sent, /PREVIOUS PLAN: \[\{"name":"create_file"/); assert.match(sent, /FEEDBACK[^\n]*open my AQA spec/); assert.ok(!/"nope"/.test(sent));
  assert.match(calls[0].system[0].text, /first time for this kind of job/);
});

test('plan: retries once on bad JSON or no steps, then logs both reasons', async () => {
  const e = env('pilot'); const calls = []; let n = 0;
  const j = await (await run(req('/plan', { request: 'calc homework' }), e, fakeClient(() => (n++ ? textRes(PLAN_OK) : textRes('sorry, no json')), calls))).json();
  assert.equal(j.ok, true); assert.equal(calls.length, 2);
  const e2 = env('pilot');
  const fb = await (await run(req('/plan', { request: 'calc homework' }), e2, fakeClient(textRes({ ...PLAN_OK, steps: [], ask: 'Which unit?' })))).json();
  assert.equal(fb.ok, true); assert.equal(fb.fallback, true); assert.equal(fb.ask, 'Which unit?');
  assert.deepEqual(fb.steps.map((x) => x.name), ['create_file', 'open_tabs', 'block_sites', 'start_block']);
  const errs = await (await run(req('/admin/errors', null, { authorization: 'Bearer adm' }, 'GET'), e2, fakeClient({}))).json();
  assert.equal(errs.errors[0].code, 'fallback'); assert.match(errs.errors[0].detail, /failed|fallback.*no usable steps/);
  // an upstream error on both tries also falls back instead of failing
  const e3 = env('pilot');
  const bad = () => { const x = new Error('groq 400'); x.status = 400; x.detail = 'tool_use_failed'; throw x; };
  assert.equal((await (await run(req('/plan', { request: 'x y z' }), e3, fakeClient(bad))).json()).fallback, true);
  const free = env('free');
  assert.equal((await (await run(req('/plan', { request: 'calc homework' }), free, fakeClient(textRes(PLAN_OK)))).json()).ok, true);
  assert.equal((await (await run(req('/plan', { request: 'calc homework' }), free, fakeClient(textRes(PLAN_OK)), NOW + 61000)).json()).code, 'budget');
});

test('groq: tool_use_failed on a forced tool is retried once with tool_choice auto', async () => {
  const seen = [];
  const fetchImpl = async (_u, o) => {
    const b = JSON.parse(o.body); seen.push(b.tool_choice);
    if (seen.length === 1) return new Response('{"error":{"code":"tool_use_failed"}}', { status: 400 });
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'ok' } }], usage: {} }), { status: 200 });
  };
  const c = new GroqClient({ apiKey: 'k', fetchImpl });
  const r = await c.messages.create({ model: 'openai/gpt-oss-120b', max_tokens: 10, messages: [{ role: 'user', content: 'hi' }], tools: [{ name: 't', description: 'd', input_schema: { type: 'object' } }], tool_choice: { type: 'tool', name: 't' } });
  assert.equal(r.content[0].text, 'ok'); assert.equal(seen[1], 'auto'); assert.equal(seen.length, 2);
});

test('plan: "nothing" gets a reassurance with no steps and no model call', async () => {
  for (const request of ['nothing', 'nah', 'idk rn', 'just browsing', 'Nothing right now']) {
    const calls = [];
    const j = await (await run(req('/plan', { request }), env('pilot'), fakeClient(textRes(PLAN_OK), calls))).json();
    assert.equal(j.ok, true); assert.equal(j.nothing, true); assert.deepEqual(j.steps, []); assert.match(j.reply, /here/); assert.equal(calls.length, 0, request);
  }
  const calls = [];
  const j = await (await run(req('/plan', { request: 'hmm not sure what to do' }), env('pilot'), fakeClient(textRes({ nothing: true, title: '', matched: '', reply: 'No rush. I am here when you want me.', ask: '', steps: [] }), calls))).json();
  assert.equal(j.nothing, true); assert.equal(j.reply, 'No rush. I am here when you want me.');
  const real = await (await run(req('/plan', { request: 'revise physics' }), env('pilot'), fakeClient(textRes(PLAN_OK)))).json();
  assert.ok(!real.nothing && real.steps.length);
});

test('daily cap across everyone: new install IDs do not get round it, and it resets at midnight UTC', async () => {
  const e = env(); const calls = []; const totals = newTotals();
  const c = fakeClient(textRes({ on_task: true, why: 'x' }), calls);
  const ask = (n, now = NOW) => handle(req('/classify', CL, { 'x-bodi-install': `123e4567-e89b-42d3-a456-${String(n).padStart(12, '0')}` }), e, { makeClient: c, now: () => now, totals });
  const spend = (id, cost) => e.BODI_KV.put(`u:2026-12-02:${id}`, '{}', { metadata: { cost } });
  await spend('a', DAILY_CAP_USD / 2);
  assert.equal((await ask(1)).status, 200);
  await spend('b', DAILY_CAP_USD / 2);
  assert.equal((await ask(2, NOW + 60000)).status, 200, 'the sum is reused for a few minutes');
  const over = await ask(3, NOW + 6 * 60000);
  assert.equal(over.status, 429);
  const j = await over.json(); assert.equal(j.code, 'budget'); assert.equal(j.line, LINES.budget); assert.equal(j.upgrade, false);
  assert.equal(calls.length, 2, 'the model is not called past the cap');
  assert.equal((await ask(4, NOW + 86400000)).status, 200);
});

test('daily cap counts this instance\'s own calls straight away, and can be set on the Worker', async () => {
  const e = { ...env(), DAILY_CAP_USD: '0.00001' }; const totals = newTotals();
  const go = () => handle(req('/classify', CL), e, { makeClient: fakeClient(textRes({ on_task: true, why: 'x' })), now: () => NOW, totals });
  assert.equal((await go()).status, 200);
  assert.equal((await go()).status, 429);
});
