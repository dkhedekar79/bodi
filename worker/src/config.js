// Everything you'd want to tune lives here: models, prices, budgets, limits.

export const MODELS = {
  fast: 'openai/gpt-oss-20b', // default. Page checks and chat.
  smart: 'openai/gpt-oss-120b', // setup outlines, planning and "check my thesis" chat only.
  vision: 'openai/gpt-oss-120b', // placeholder: Groq retired Llama 4 Scout and has no vision model wired in, so the pilot vision allowance is 0 and screenshots are dropped.
};

// USD per million tokens, from Groq's price list (check console.groq.com/pricing and update if it changes).
export const PRICES = {
  'openai/gpt-oss-20b': { input: 0.075, output: 0.3, cacheRead: 0.075, cacheWrite: 0.075 },
  'openai/gpt-oss-120b': { input: 0.15, output: 0.6, cacheRead: 0.15, cacheWrite: 0.15 },
};

// Daily budget per install ID. `deep` is chat answered by the larger model (it also counts as a chat).
// maxCostUsd is a second brake: a day's spend can't pass it, whatever the call counts say.
// 0.033 x 30 days is about $1, which is the most one active user can ever cost in a month.
export const PLANS = {
  free: { classify: 20, chat: 0, outline: 0, deep: 0, plan: 0, vision: 0, maxCostUsd: 0.004 },
  pilot: { classify: 300, chat: 80, outline: 8, deep: 8, plan: 30, vision: 0, maxCostUsd: 0.06 },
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
  habits: 6, habitId: 40, habitTitle: 60, habitRequest: 200, habitHow: 400, habitSteps: 800, feedback: 500, previous: 1500,
};

export const MAX_TOKENS = { classify: 1200, chat: 1500, outline: 4000, plan: 2500 };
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
