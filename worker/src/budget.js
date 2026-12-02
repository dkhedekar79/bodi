// Budgets, rate limits and the cost log, all in Workers KV.
// KV is not atomic, so two calls in the same instant can both slip under a limit. The per-minute
// limit keeps that overshoot tiny. For hard guarantees later, move this to a Durable Object.
import { PRICES, PLANS, DEFAULT_PLAN, RATE_LIMIT } from './config.js';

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

export async function getPlan(kv, id) {
  const p = await kv.get(`plan:${id}`);
  return PLANS[p] ? p : DEFAULT_PLAN;
}

export async function getUsage(kv, id, day) {
  const raw = await kv.get(`u:${day}:${id}`, 'json');
  return raw ? { ...emptyUsage(), ...raw, calls: { ...emptyUsage().calls, ...raw.calls } } : emptyUsage();
}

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
  return { used: usage.calls[kind], limit: PLANS[plan][kind] };
}
