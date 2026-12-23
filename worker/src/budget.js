// Budgets, rate limits and the cost log, all in Workers KV.
// KV is not atomic, so two calls in the same instant can both slip under a limit. The per-minute
// limit keeps that overshoot tiny. For hard guarantees later, move this to a Durable Object.
import { PRICES, PLANS, DEFAULT_PLAN, PILOT, TRIAL_DAYS, RATE_LIMIT } from './config.js';

export const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10); // UTC day

export function costOf(model, u) {
  const p = PRICES[model];
  if (!p) return 0;
  const M = 1e6;
  return (
    ((u.input_tokens || 0) * p.input +
      (u.output_tokens || 0) * p.output +
      (u.cache_read_input_tokens || 0) * p.cacheRead +
      (u.cache_creation_input_tokens || 0) * p.cacheWrite) / M
  );
}

export const emptyUsage = () => ({ calls: { classify: 0, chat: 0, outline: 0, deep: 0, plan: 0, vision: 0 }, in: 0, out: 0, cr: 0, cw: 0, cost: 0 });

// Which plan an install is on: one set by /admin/plan wins. Before launch everyone else is a pilot tester.
// After launch (PILOT off, or LAUNCHED=true on the Worker) an install gets TRIAL_DAYS of Pro from the first
// time it calls, then Free. Returns { plan, trialEndsAt? }.
export async function getPlan(kv, id, now = Date.now(), launched = !PILOT) {
  const p = await kv.get(`plan:${id}`);
  if (PLANS[p]) return { plan: p };
  if (!launched) return { plan: DEFAULT_PLAN };
  let seen = Number(await kv.get(`seen:${id}`));
  if (!seen) { seen = now; await kv.put(`seen:${id}`, String(now)); }
  const trialEndsAt = seen + TRIAL_DAYS * 86400000;
  return now < trialEndsAt ? { plan: 'trial', trialEndsAt } : { plan: 'free', trialEndsAt };
}

// outline and plan share one "setup" allowance.
const SETUP_KINDS = new Set(['outline', 'plan']);
export const setupsUsed = (usage) => (usage.calls.outline || 0) + (usage.calls.plan || 0);

export async function getUsage(kv, id, day) {
  const raw = await kv.get(`u:${day}:${id}`, 'json');
  return raw ? { ...emptyUsage(), ...raw, calls: { ...emptyUsage().calls, ...raw.calls } } : emptyUsage();
}

// What every install together has spent today. One shared KV counter would go over KV's one write a second
// per key, so this adds up the per-install totals (they sit in the list metadata), at most every 5 minutes,
// and counts this Worker instance's own calls in between. Other instances' calls show up at the next sum.
const TOTAL_EVERY_MS = 5 * 60000;
export const newTotals = () => ({ day: '', at: 0, usd: 0 });
const shared = newTotals();

export async function spentToday(kv, now, totals = shared) {
  const day = dayKey(now);
  if (totals.day === day && now - totals.at < TOTAL_EVERY_MS) return totals.usd;
  if (totals.day !== day) { totals.day = day; totals.usd = 0; }
  totals.at = now;
  try {
    let usd = 0, cursor;
    do {
      const page = await kv.list({ prefix: `u:${day}:`, cursor });
      for (const k of page.keys) usd += (k.metadata && k.metadata.cost) || 0;
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    // A list can lag behind by a minute; never let it lower what this instance already knows.
    totals.usd = Math.max(totals.usd, usd);
  } catch (e) { console.error(JSON.stringify({ evt: 'cap_list_failed', detail: String(e && e.message).slice(0, 200) })); }
  return totals.usd;
}
export function addSpend(usd, now, totals = shared) { if (totals.day === dayKey(now)) totals.usd += usd; }

// Returns null if the call is allowed, else 'rate' or 'budget'.
export async function check(kv, id, plan, kind, now, deep) {
  const bucket = Math.floor(now / 60000);
  const rlKey = `rl:${id}:${bucket}`;
  const n = Number((await kv.get(rlKey)) || 0);
  if (n >= RATE_LIMIT.perMinute) return { reason: 'rate' };
  await kv.put(rlKey, String(n + 1), { expirationTtl: 120 });

  const limits = PLANS[plan];
  const usage = await getUsage(kv, id, dayKey(now));
  if (usage.calls[kind] >= limits[kind]) return { reason: 'budget', usage };
  if (SETUP_KINDS.has(kind) && setupsUsed(usage) >= limits.setup) return { reason: 'budget', usage };
  if (usage.cost >= limits.maxCostUsd) return { reason: 'budget', usage };
  // Sonnet chat has its own, smaller allowance. When it's used up the call quietly drops to the small model.
  return { reason: null, usage, deepOk: usage.calls.deep < limits.deep };
}

// Record a finished call. Tokens are logged per install ID per day.
export async function record(kv, id, plan, kind, model, apiUsage, now, deep) {
  const day = dayKey(now);
  const u = await getUsage(kv, id, day);
  u.calls[kind] += 1;
  if (deep) u.calls.deep += 1;
  u.in += apiUsage.input_tokens || 0;
  u.out += apiUsage.output_tokens || 0;
  u.cr += apiUsage.cache_read_input_tokens || 0;
  u.cw += apiUsage.cache_creation_input_tokens || 0;
  const c = costOf(model, apiUsage);
  u.cost = Math.round((u.cost + c) * 1e8) / 1e8;
  // metadata lets /costs list a whole day without a get() per user
  await kv.put(`u:${day}:${id}`, JSON.stringify(u), {
    expirationTtl: 60 * 60 * 24 * 100,
    metadata: { plan, calls: u.calls, in: u.in, out: u.out, cr: u.cr, cw: u.cw, cost: u.cost },
  });
  return { usage: u, callCost: c };
}

export function quota(plan, usage, kind) {
  if (SETUP_KINDS.has(kind)) return { used: setupsUsed(usage), limit: PLANS[plan].setup };
  return { used: usage.calls[kind], limit: PLANS[plan][kind] };
}
