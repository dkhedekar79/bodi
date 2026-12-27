// The extension's only door to AI: the Bodi Worker. No API key lives here.
import { WORKER_URL, SHARED_SECRET } from './config.js';
import { dayKey } from './core.js';
import { track } from './track.js';
import { fromAnswer, savePlan } from './plan.js';

const store = chrome.storage.local;

// Dev override, so you can point a test build at a local Worker without editing code:
//   chrome.storage.local.set({dev: {workerUrl: 'http://localhost:8787', secret: 'x'}})
async function cfg() {
  const { dev } = await store.get('dev');
  return { url: (dev && dev.workerUrl) || WORKER_URL, secret: (dev && dev.secret) || SHARED_SECRET };
}

export async function installId() {
  const { installId: id } = await store.get('installId');
  if (id) return id;
  const fresh = crypto.randomUUID();
  await store.set({ installId: fresh });
  return fresh;
}

async function call(path, body, timeoutMs = 9000) {
  const c = await cfg();
  if (!c.url) return { ok: false, code: 'unconfigured' };
  const { planNote } = await store.get('planNote'); // proof of the account's plan, when there is one
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(c.url.replace(/\/+$/, '') + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-bodi-install': await installId(), 'x-bodi-secret': c.secret, ...(planNote && { 'x-bodi-plan': planNote }) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl.signal,
    });
    const j = await res.json().catch(() => null);
    const p = fromAnswer(j);
    if (p) await savePlan(p);
    if (j && j.ok && j.meta) track('ai_call', { endpoint: path.slice(1), model: j.meta.model, input_tokens: j.meta.input_tokens, output_tokens: j.meta.output_tokens, cost_usd: j.meta.cost_usd });
    return j || { ok: false, code: 'upstream' };
  } catch (e) {
    return { ok: false, code: 'network' };
  } finally { clearTimeout(t); }
}

async function saveQuota(q) {
  if (q) await store.set({ aiQuota: { day: dayKey(Date.now()), used: q.used, limit: q.limit } });
}

// One page, once. Returns {ok, on_task, why} or {ok:false, code, line}.
export async function classifyPage({ task, url, title, excerpt }) {
  const r = await call('/classify', { task, url, title, excerpt });
  if (r.ok) await saveQuota(r.quota);
  return r;
}

// For the settings page: "AI checks used today: 7 of 20".
export async function refreshUsage() {
  const r = await call('/usage');
  if (r && r.ok) {
    await saveQuota({ used: r.used.classify, limit: r.limits.classify });
    await store.set({ aiUsage: { day: dayKey(Date.now()), used: r.used, limits: r.limits } });
  }
  return r;
}

// Chat with Bodi. `messages` ends with the user's turn. `deep` asks for the smarter model.
export async function chatReply({ task, minLeft, pageTitle, messages, deep, activity, memory }) {
  const r = await call('/chat', { task, minLeft, pageTitle, messages, deep, activity, memory, actions: true });
  if (r.ok) await saveQuotaFor('chat', r.quota);
  return r;
}
async function saveQuotaFor(kind, q) { if (q) await store.set({ [`ai_${kind}`]: { day: dayKey(Date.now()), used: q.used, limit: q.limit } }); }

// Essay setup outline (Sonnet, on the Worker). Returns {ok, thesis, sections[], first_step} or {ok:false, code, line}.
export async function outlineRequest({ prompt, sources }) {
  const r = await call('/outline', { prompt, sources });
  if (r.ok) await saveQuotaFor('outline', r.quota);
  return r;
}

// "Set me up for anything": the model returns an ordered list of tool calls. The extension checks and runs them.
// `habits` are the saved setups most like this job, `feedback` is what the person said they want different, and
// `previous` is the plan that feedback is about.
export async function planRequest({ request, tabs, today, habits, feedback, previous }) {
  const r = await call('/plan', { request, tabs, today, habits, feedback, previous }, 25000);
  if (r.ok) await saveQuotaFor('plan', r.quota);
  return r;
}
