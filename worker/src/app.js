import { GroqClient } from './groq.js';
import { LINES, PLANS, MODELS, PRO_PLANS, DAILY_CAP_USD } from './config.js';
import { dayKey, getPlan, getUsage, check, record, quota, setupsUsed, spentToday, addSpend } from './budget.js';
import { classify, chat, outline, plan, AiFail } from './ai.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
  'access-control-allow-headers': 'content-type,x-bodi-install,x-bodi-secret,x-bodi-plan,authorization',
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...CORS } });
const fail = (status, code, line) => json({ ok: false, code, line }, status);

// Constant-time string compare.
function same(a, b) {
  a = String(a || ''); b = String(b || '');
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

// "plan.expires.signature", signed by the website with the PLAN_SECRET both sides hold. Returns the plan, or null.
async function planFromNote(secret, note, now) {
  const [plan, exp, sig, extra] = String(note || '').split('.');
  if (!secret || !sig || extra !== undefined || !PLANS[plan] || !(Number(exp) * 1000 > now)) return null;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${plan}.${exp}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return same(mac, sig) ? plan : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = { '/classify': ['classify', classify], '/chat': ['chat', chat], '/outline': ['outline', outline], '/plan': ['plan', plan] };

export const defaultClient = (env) => new GroqClient({ apiKey: env.GROQ_API_KEY });

export async function handle(req, env, deps = {}) {
  const now = (deps.now || Date.now)();
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (path === '/' || path === '/health') return json({ ok: true, name: 'bodi-ai' });

  if (path === '/costs' || path === '/admin/plan' || path === '/admin/errors') return admin(req, env, url, path, now);

  if (!KINDS[path] && path !== '/usage') return fail(404, 'not_found', LINES.badInput);

  // --- auth: anonymous install ID + shared secret ---
  const id = req.headers.get('x-bodi-install') || '';
  if (!env.SHARED_SECRET || !same(req.headers.get('x-bodi-secret'), env.SHARED_SECRET) || !UUID.test(id)) {
    return fail(401, 'auth', LINES.auth);
  }
  const kv = env.BODI_KV;
  let { plan, trialEndsAt } = await getPlan(kv, id, now, env.LAUNCHED === 'true' || undefined);
  // Connected to an account, the website's word counts instead: it knows who paid. A plan set by hand here is never lowered.
  const noted = await planFromNote(env.PLAN_SECRET, req.headers.get('x-bodi-plan'), now);
  if (noted && (PRO_PLANS.includes(noted) || !(await kv.get(`plan:${id}`)))) { plan = noted; trialEndsAt = undefined; }
  // Every answer says which plan this install is on, so the extension can unlock or lock Pro features.
  const planInfo = { plan, pro: PRO_PLANS.includes(plan), ...(trialEndsAt ? { trialEndsAt } : {}) };

  if (path === '/usage') {
    const u = await getUsage(kv, id, dayKey(now));
    return json({ ok: true, ...planInfo, limits: PLANS[plan], used: { ...u.calls, setup: setupsUsed(u) } });
  }
  if (req.method !== 'POST') return fail(405, 'method', LINES.badInput);

  let body;
  try { body = await req.json(); } catch { return fail(400, 'bad_input', LINES.badInput); }
  if (!body || typeof body !== 'object') return fail(400, 'bad_input', LINES.badInput);

  let [kind, fn] = KINDS[path];
  // A screenshot is its own, smaller allowance. Out of it, the call quietly goes ahead on text alone.
  if (kind === 'classify' && body.image) {
    const v = await check(kv, id, plan, 'vision', now, false);
    if (v.reason === null) kind = 'vision'; else delete body.image;
  }
  const gate = await check(kv, id, plan, kind, now, false);
  const deep = kind === 'chat' && !!body.deep && gate.deepOk;
  if (kind === 'chat') body.deep = deep;
  if (gate.reason === 'rate') return fail(429, 'rate', LINES.rate);
  if (gate.reason === 'budget') {
    // Free hits its daily limits on purpose: say so in Bodi's voice and point at Pro. Pro only ever hits the cost brake.
    const fk = kind === 'outline' || kind === 'plan' ? 'setup' : kind;
    const line = plan === 'free' && LINES.freeLimit[fk] ? LINES.freeLimit[fk] : LINES.budget;
    return json({ ok: false, code: 'budget', line, upgrade: plan === 'free', ...planInfo }, 429);
  }

  // Everyone together: past the day's cap nobody gets AI until midnight UTC. Timer and blocking don't need it.
  const cap = Number(env.DAILY_CAP_USD) > 0 ? Number(env.DAILY_CAP_USD) : DAILY_CAP_USD;
  if (await spentToday(kv, now, deps.totals) >= cap) return json({ ok: false, code: 'budget', line: LINES.budget, upgrade: false, ...planInfo }, 429);

  let result;
  try {
    const client = (deps.makeClient || defaultClient)(env);
    result = await fn(client, body);
  } catch (e) {
    const aiFail = e instanceof AiFail;
    const status = aiFail ? undefined : e && e.status;
    await logError(kv, now, { kind, model: deepModel(kind, body), code: aiFail ? e.code : status === 429 || status === 529 ? 'busy' : 'upstream', status, detail: String((e && (e.detail || e.message)) || '').slice(0, 300) });
    if (aiFail) return fail(e.code === 'bad_input' ? 400 : 502, e.code, e.line);
    if (status === 429 || status === 529) return fail(503, 'busy', LINES.busy);
    return fail(502, 'upstream', LINES.upstream);
  }

  if (result.note) await logError(kv, now, { kind, model: result.model, code: 'fallback', detail: String(result.note).slice(0, 300) });
  const { usage, callCost } = await record(kv, id, plan, kind, result.model, result.usage, now, deep);
  addSpend(callCost, now, deps.totals);
  console.log(JSON.stringify({
    evt: 'ai', id, plan, kind, model: result.model,
    in: result.usage.input_tokens, out: result.usage.output_tokens,
    cache_read: result.usage.cache_read_input_tokens || 0, cache_write: result.usage.cache_creation_input_tokens || 0,
    cost_usd: callCost,
  }));
  const meta = { model: result.model, input_tokens: result.usage.input_tokens || 0, output_tokens: result.usage.output_tokens || 0, cost_usd: callCost };
  return json({ ok: true, ...result.data, quota: quota(plan, usage, kind), meta, ...planInfo });
}

// Every AI failure is logged (Workers Logs) and kept in KV for 3 days, so GET /admin/errors can show the real cause.
const deepModel = (kind, body) => (kind === 'chat' && body.deep ? MODELS.smart : kind === 'classify' ? MODELS.fast : kind === 'vision' ? MODELS.vision : kind === 'chat' ? MODELS.fast : MODELS.smart);
async function logError(kv, now, rec) {
  const entry = { t: new Date(now).toISOString(), ...rec };
  console.error(JSON.stringify({ evt: 'ai_error', ...entry }));
  try { await kv.put(`err:${String(now).padStart(15, '0')}:${Math.random().toString(36).slice(2, 6)}`, JSON.stringify(entry), { expirationTtl: 259200 }); } catch { /* logging must never break a reply */ }
}

async function admin(req, env, url, path, now) {
  const auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!env.ADMIN_TOKEN || !same(auth, env.ADMIN_TOKEN)) return fail(401, 'auth', LINES.auth);
  const kv = env.BODI_KV;

  if (path === '/admin/plan') {
    if (req.method !== 'PUT') return fail(405, 'method', LINES.badInput);
    const b = await req.json().catch(() => ({}));
    if (!UUID.test(b.id || '') || !PLANS[b.plan]) return fail(400, 'bad_input', LINES.badInput);
    await kv.put(`plan:${b.id}`, b.plan);
    return json({ ok: true, id: b.id, plan: b.plan });
  }

  // GET /admin/errors: the last 50 AI failures, newest first, with the cause (Groq's own error text, or what the model said).
  if (path === '/admin/errors') {
    const page = await kv.list({ prefix: 'err:' });
    const keys = page.keys.map((k) => k.name).sort().reverse().slice(0, 50);
    const errors = (await Promise.all(keys.map((k) => kv.get(k)))).map((v) => { try { return JSON.parse(v); } catch { return null; } }).filter(Boolean);
    return json({ ok: true, count: errors.length, errors });
  }

  // GET /costs?days=7  (default 1). Cost per user per day, from the per-call token log.
  const days = Math.min(31, Math.max(1, Number(url.searchParams.get('days')) || 1));
  const out = [];
  for (let i = 0; i < days; i++) {
    const day = dayKey(now - i * 86400000);
    const users = [];
    let cursor;
    do {
      const page = await kv.list({ prefix: `u:${day}:`, cursor });
      for (const k of page.keys) {
        const m = k.metadata || {};
        users.push({ install: k.name.slice(`u:${day}:`.length), plan: m.plan, calls: m.calls, in: m.in, out: m.out, cache_read: m.cr, cache_write: m.cw, cost_usd: m.cost });
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    users.sort((a, b) => b.cost_usd - a.cost_usd);
    const total = users.reduce((s, u) => s + (u.cost_usd || 0), 0);
    out.push({
      day, active_users: users.length,
      total_cost_usd: +total.toFixed(6),
      avg_cost_per_active_user_usd: users.length ? +(total / users.length).toFixed(6) : 0,
      users,
    });
  }
  return json({ ok: true, days: out });
}
