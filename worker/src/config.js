// Everything you'd want to tune lives here: models, prices, budgets, limits.

export const MODELS = {
  fast: 'llama-3.1-8b-instant', // default. Page checks and chat.
  smart: 'llama-3.3-70b-versatile', // setup outlines, planning and "check my thesis" chat only.
  vision: 'meta-llama/llama-4-scout-17b-16e-instruct', // looks at a small screenshot when a page is a toss-up (a few a day)
};

// USD per million tokens, from Groq's price list (check console.groq.com/pricing and update if it changes).
export const PRICES = {
  'llama-3.1-8b-instant': { input: 0.05, output: 0.08, cacheRead: 0.05, cacheWrite: 0.05 },
  'llama-3.3-70b-versatile': { input: 0.59, output: 0.79, cacheRead: 0.59, cacheWrite: 0.59 },
  'meta-llama/llama-4-scout-17b-16e-instruct': { input: 0.11, output: 0.34, cacheRead: 0.11, cacheWrite: 0.11 },
};

// Daily budget per install ID. `deep` is chat answered by the larger model (it also counts as a chat).
// maxCostUsd is a second brake: a day's spend can't pass it, whatever the call counts say.
// 0.033 x 30 days is about $1, which is the most one active user can ever cost in a month.
export const PLANS = {
  free: { classify: 20, chat: 0, outline: 0, deep: 0, plan: 0, vision: 0, maxCostUsd: 0.004 },
  pilot: { classify: 300, chat: 80, outline: 8, deep: 8, plan: 20, vision: 5, maxCostUsd: 0.06 },
};
// While Bodi is in testing, everyone gets the pilot allowance. Groq is cheap, and the per-day dollar cap still applies.
// Switch back to 'free' at launch.
export const DEFAULT_PLAN = 'pilot';

export const RATE_LIMIT = { perMinute: 12 };

// Hard caps on what we accept, so nobody can run up the bill with a giant request.
export const INPUT_CAPS = {
  task: 100, url: 300, title: 150, excerpt: 500,
  memory: 2000, chatTurn: 800, chatTurns: 8, pageTitle: 150,
  outlinePrompt: 6000, sources: 8, sourceTitle: 120, sourceUrl: 300,
};

export const MAX_TOKENS = { classify: 400, chat: 700, outline: 2500, plan: 1500 };
export const EFFORT = { classify: 'low', chat: 'low', deepChat: 'medium', outline: 'medium' };

// Bodi's fallback lines when the AI can't help. The timer and blocking never depend on the AI.
export const LINES = {
  budget: "I'm out of juice for today. Timer and blocking still work.",
  rate: 'Easy. Give me a minute.',
  upstream: 'I lost my train of thought. Try me again in a minute.',
  busy: "I'm swamped for a sec. Try me again in a minute.",
  refused: "Can't help with that one. Back to it?",
  badInput: 'I did not get that. Try again?',
  auth: 'Something is off with my setup. Update me from the Chrome Web Store.',
};
