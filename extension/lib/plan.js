// Free or Pro. The Worker decides (it knows trials and who paid) and every AI answer carries the plan;
// this file keeps the last answer in chrome.storage.local and says what the plan unlocks.
//
// Free is useful every day: unlimited Lock-ins, blocking, rules, stats, drift checks, 1 AI setup and
// 10 chat messages a day, the last 7 days of insights. Pro is where Bodi gets to know you: redirect and
// lock, scheduled blocks, recipes, everything he has learned about you, 30-day insights, unlimited AI.

export const PRO_PLANS = ['trial', 'pro', 'founding', 'lifetime', 'pilot'];
export const UPGRADE_URL = 'https://daiwikkhedekar.me/bodi/#pricing';
export const FREE_LEARNED_SHOWN = 1; // Memory shows one learned note on Free, the rest locked
export const FREE_INSIGHT_DAYS = 7;

// Until the Worker has said otherwise, Bodi acts as Pro. Local features cost nothing, and a tester who
// is offline should never lose their setup.
export const DEFAULT = { plan: 'pilot', pro: true };

export const isPro = (p) => !!p && (p.pro === true || PRO_PLANS.includes(p.plan));

// Free can't use Redirect or Lock, or blocks that start by themselves. Their saved choices are kept,
// so upgrading brings them straight back.
export function effectiveSettings(settings, p) {
  if (isPro(p)) return settings;
  return { ...settings, mode: 'nudge', schedules: [] };
}

export function trialDaysLeft(p, now = Date.now()) {
  if (!p || p.plan !== 'trial' || !p.trialEndsAt) return 0;
  return Math.max(0, Math.ceil((p.trialEndsAt - now) / 86400000));
}

export function planLabel(p, now = Date.now()) {
  if (!p) return 'Pro';
  if (p.plan === 'trial') { const d = trialDaysLeft(p, now); return `Pro trial, ${d} ${d === 1 ? 'day' : 'days'} left`; }
  return ({ free: 'Free', pro: 'Pro', founding: 'Founding member', lifetime: 'Lifetime', pilot: 'Pilot tester (all of Pro)' })[p.plan] || 'Pro';
}

// Pull plan fields out of any Worker answer. Returns null when there are none.
export function fromAnswer(j) {
  if (!j || typeof j.plan !== 'string') return null;
  return { plan: j.plan, pro: !!j.pro, ...(j.trialEndsAt ? { trialEndsAt: j.trialEndsAt } : {}) };
}

export async function getPlan(store = chrome.storage.local) {
  const { plan } = await store.get('plan');
  return plan && plan.plan ? plan : DEFAULT;
}

export async function savePlan(p, store = chrome.storage.local) {
  if (!p) return;
  const { plan: old } = await store.get('plan');
  await store.set({ plan: { ...p, at: Date.now() } });
  return old;
}
