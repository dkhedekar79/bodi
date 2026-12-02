// Everything you'd want to tune lives here: models, prices, budgets, limits.

export const MODELS = {
  fast: 'claude-haiku-5-5', // default. Classify and chat.
  smart: 'claude-sonnet-5-5', // setup outlines and "check my thesis" chat only. Never Opus.
};

// USD per million tokens. Haiku 5.5 prices are for prompts up to 100K tokens (ours are tiny).
// Cache reads are 0.1x input, 5-minute cache writes 1.25x input.
export const PRICES = {
  'claude-haiku-5-5': { input: 0.10, output: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-sonnet-5-5': { input: 2.0, output: 10.0, cacheRead: 0.10, cacheWrite: 2.5 },
};

// Daily budget per install ID. `deep` is chat answered by Sonnet (it also counts as a chat).
// maxCostUsd is a second brake: a day's spend can't pass it, whatever the call counts say.
// 0.033 x 30 days is about $1, which is the most one active user can ever cost in a month.
export const PLANS = {
  free: { classify: 20, chat: 0, outline: 0, deep: 0, maxCostUsd: 0.004 },
  pilot: { classify: 200, chat: 50, outline: 5, deep: 5, maxCostUsd: 0.033 },
};
export const DEFAULT_PLAN = 'free';

export const RATE_LIMIT = { perMinute: 12 };

// Hard caps on what we accept, so nobody can run up the bill with a giant request.
export const INPUT_CAPS = {
  task: 100, url: 300, title: 150, excerpt: 500,
  memory: 2000, chatTurn: 800, chatTurns: 8, pageTitle: 150,
  outlinePrompt: 6000, sources: 8, sourceTitle: 120, sourceUrl: 300,
};

export const MAX_TOKENS = { classify: 400, chat: 700, outline: 2500 };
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
