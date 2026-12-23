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
// `setup` caps outline + plan together: "Set me up" is one thing to the person, whichever path it takes.
// maxCostUsd is a second brake: a day's spend can't pass it, whatever the call counts say.
//
// Free is useful every day: drift checks, 1 setup and 10 chat messages. About 1p of AI a day at most.
// Pro is where Bodi gets to know you: the allowances below are "unlimited" to a person, capped so one
// install can never cost more than about $1.80 a month.
const PRO_LIMITS = { classify: 300, chat: 200, outline: 20, deep: 15, plan: 30, setup: 30, vision: 0, maxCostUsd: 0.06 };
export const PLANS = {
  free: { classify: 30, chat: 10, outline: 1, deep: 0, plan: 1, setup: 1, vision: 0, maxCostUsd: 0.012 },
  trial: PRO_LIMITS, // the first TRIAL_DAYS of every install: all of Pro, then Free
  pro: PRO_LIMITS,
  founding: PRO_LIMITS,
  lifetime: PRO_LIMITS,
  pilot: PRO_LIMITS, // testers before launch
};
// Plans that unlock Pro features in the extension.
export const PRO_PLANS = ['trial', 'pro', 'founding', 'lifetime', 'pilot'];
export const TRIAL_DAYS = 7;

// Before launch everyone without a plan of their own is a pilot tester with the Pro allowance.
// At launch set PILOT = false: new installs then get the 7-day trial, then Free.
export const PILOT = true;
export const DEFAULT_PLAN = 'pilot';

// The most all installs together may spend in a UTC day. Install IDs are free to make up, so the per-install
// caps alone don't protect the bill. Set DAILY_CAP_USD on the Worker to change it without a code change.
export const DAILY_CAP_USD = 1;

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
  // When a Free install hits a daily limit. Pro is the way round it.
  freeLimit: {
    classify: "That's my page checks for today. Timer and blocking still work. Pro keeps me watching.",
    chat: "That's 10 messages today. Pro keeps me talking.",
    setup: "That's your setup for today. Pro gets you unlimited.",
  },
  rate: 'Easy. Give me a minute.',
  upstream: 'I lost my train of thought. Try me again in a minute.',
  busy: "I'm swamped for a sec. Try me again in a minute.",
  refused: "Can't help with that one. Back to it?",
  badInput: 'I did not get that. Try again?',
  auth: 'Something is off with my setup. Update me from the Chrome Web Store.',
};
