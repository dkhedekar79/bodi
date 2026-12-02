// Measures real tokens and dollars per call using the same code the Worker runs.
// Spends a few cents. Run:  GROQ_API_KEY=gsk_... npm run measure
import { GroqClient } from '../src/groq.js';
import { classify, chat, outline } from '../src/ai.js';
import { costOf } from '../src/budget.js';

const client = new GroqClient({ apiKey: process.env.GROQ_API_KEY });
const lecture = { task: 'econ essay on inflation', url: 'https://www.youtube.com/watch?v=abc', title: 'Why does inflation happen? | Macroeconomics Lecture 12', excerpt: 'In this lecture we cover demand-pull and cost-push inflation, the role of central banks, and how money supply affects prices over time. '.repeat(4) };
const random = { ...lecture, title: 'I survived 24 hours in a mall', excerpt: 'Hey guys welcome back to the channel, today we are spending a full day inside the biggest mall. '.repeat(5) };

async function many(name, n, fn) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const r = await fn(i);
    rows.push({ cost: costOf(r.model, r.usage), u: r.usage, data: r.data });
  }
  const avg = (f) => rows.reduce((s, r) => s + f(r), 0) / rows.length;
  const stat = {
    name, n,
    in: avg((r) => r.u.input_tokens), out: avg((r) => r.u.output_tokens),
    cacheRead: avg((r) => r.u.cache_read_input_tokens || 0), cacheWrite: avg((r) => r.u.cache_creation_input_tokens || 0),
    usd: avg((r) => r.cost),
  };
  console.log(JSON.stringify({ ...stat, sample: rows[rows.length - 1].data }));
  return stat;
}

const c = await many('classify', 6, (i) => classify(client, i % 2 ? random : lecture));
const h = await many('chat', 6, (i) => chat(client, { task: 'intro', minLeft: 18, pageTitle: 'Essay - Google Docs', messages: [{ role: 'user', content: i % 2 ? 'I cannot start' : 'what should I do next?' }] }));
const d = await many('chat (deep)', 2, () => chat(client, { deep: true, task: 'intro', minLeft: 18, pageTitle: 'Essay', messages: [{ role: 'user', content: "Check my thesis: 'Social media is bad for teens.'" }] }));
const o = await many('outline', 2, () => outline(client, { prompt: 'Write a 1200 word essay discussing the main causes of inflation in the 2020s. Use at least three sources and a clear thesis.', sources: [{ title: 'IMF World Economic Outlook', url: 'https://imf.org/weo' }, { title: 'Bank of England explainer', url: 'https://bankofengland.co.uk/inflation' }] }));

// A heavy pilot user's day: 60 classify, 15 chat, 1 deep chat, 1 outline, 30 days a month.
const day = 60 * c.usd + 15 * h.usd + 1 * d.usd + 1 * o.usd;
console.log(`\nHeavy pilot user: $${day.toFixed(4)}/day, about $${(day * 30).toFixed(2)}/month`);
console.log(`Free user at the cap (20 classify/day): $${(20 * c.usd * 30).toFixed(3)}/month`);
