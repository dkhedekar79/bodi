// The thinking parts of Bodi, with no chrome.* calls so they can be unit tested:
// is this page about the task, which tab should you go back to, what to say when nothing is due.
import { hostOf, parseEntry } from './core.js';

const STOP = new Set('essay homework assignment report project paper problem set work study read write finish due task tasks the and for with from that this your you are was were have has had not but all any can will about into over out how what when why who then than them they their its our his her she him one two get got make made use using need want did does done also just very more most some such only own same too off per via'.split(' '));

export function tokens(s) {
  return [...new Set(String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !STOP.has(w)))];
}

// 0..1: how much of the task's wording shows up in this page's title and address.
export function relevance(task, { title, url }) {
  const t = tokens(task);
  if (!t.length) return 0;
  let path = '';
  try { const u = new URL(url); path = decodeURIComponent(`${u.hostname.replace(/\./g, ' ')} ${u.pathname} ${u.search}`); } catch { /* no url */ }
  const hay = new Set(tokens(`${title || ''} ${path}`));
  const stem = (w) => w.replace(/(ing|ed|es|s)$/, '');
  const hs = new Set([...hay].map(stem));
  let hit = 0;
  for (const w of t) if (hay.has(w) || hs.has(stem(w))) hit++;
  return hit / t.length;
}

const ENTERTAINMENT = /\b(vlog|reaction|reacts?|funny|prank|pranks|compilation|trailer|gameplay|let'?s play|asmr|memes?|fails|storytime|unboxing|mukbang|official music video|lyrics|highlights|livestream|live stream|shorts|tiktok|try not to laugh|satisfying|roast|speedrun|challenge)\b/i;
const STUDY = /\b(lecture|tutorial|course|lesson|explained|how to|introduction|intro to|walkthrough|textbook|chapter|problem set|worked example|documentation|docs|guide|paper|syllabus|study|notes|exam|homework|assignment)\b/i;

// A quick, free verdict from the page's title and address. null means "I can't tell, ask the AI".
export function localVerdict(task, { title, url }) {
  const rel = relevance(task, { title, url });
  if (rel >= 0.34) return { on_task: true, why: 'matches the task', local: true };
  if (ENTERTAINMENT.test(title || '') && rel < 0.2) return { on_task: false, why: 'looks like entertainment', local: true };
  if (STUDY.test(title || '') && rel >= 0.15) return { on_task: true, why: 'study material on the topic', local: true };
  if (/\.pdf($|\?)/i.test(url || '') && rel >= 0.15) return { on_task: true, why: 'a document on the topic', local: true };
  return null;
}

// Which tab to send you back to. Not just the latest one: the one that fits the task, that you were
// actually working in, and that isn't a distraction. `engaged` is ms of real work per tab id in this block.
export function pickReturnTab(tabs, { task, engaged = {}, blocklist = [], verdicts = {}, now = Date.now(), urlKey = (u) => u, matchBlocklist = () => null, isAllowlisted = () => false }) {
  let best = null;
  for (const t of tabs) {
    const url = t.url || '';
    if (!/^https?:/.test(url)) continue;
    if (matchBlocklist(url, blocklist)) continue;
    if ((verdicts[urlKey(url)] || {}).on_task === false) continue;
    const rel = relevance(task, { title: t.title, url });
    const worked = Math.log1p((engaged[t.id] || 0) / 1000) / Math.log(1 + 3600); // 0..1 for up to an hour of work
    const recent = t.lastAccessed ? Math.max(0, 1 - (now - t.lastAccessed) / (30 * 60000)) : 0; // 0..1 over 30 min
    const score = rel * 3 + worked * 2.5 + recent * 1 + (isAllowlisted(url) ? 0.6 : 0) + (t.pinned ? 0.2 : 0) + (/\.pdf($|\?)/i.test(url) ? 0.3 : 0);
    if (!best || score > best.score) best = { tab: t, score };
  }
  return best ? best.tab : null;
}

// Real blocking at the network level (declarativeNetRequest). One rule per blocklist entry. `redirectFor` gives the block page's
// full address; the page you were after goes behind its #, so it can be opened later.
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const redirectTo = (page) => ({ type: 'redirect', redirect: { regexSubstitution: `${page}#\\0` } });
export function blocklistToRules(list, firstId, redirectFor) {
  const out = [];
  let id = firstId;
  for (const raw of list || []) {
    const e = parseEntry(raw);
    if (!e) continue;
    const condition = e.path
      ? { regexFilter: `^https?://([^/]*\\.)?${rx(e.host)}(:[0-9]+)?${rx(e.path)}([/?].*)?$`, resourceTypes: ['main_frame'] }
      : { regexFilter: '^https?://.*', requestDomains: [e.host], resourceTypes: ['main_frame'] };
    out.push({ id: id++, priority: 2, action: redirectTo(redirectFor(e.host, id - 1)), condition });
  }
  return out;
}

export function fmtHMS(ms) {
  const s = Math.max(0, Math.round((ms || 0) / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m ${String(r).padStart(2, '0')}s`;
  if (m) return `${m}m ${String(r).padStart(2, '0')}s`;
  return `${r}s`;
}

// ---- things Bodi says on his own, when nothing is due ----
export const NUDGE_EVERY_MIN = { off: 0, gentle: 90, normal: 45, pushy: 20 };

const pick = (xs, rnd) => xs[Math.floor(rnd() * xs.length)];
export function casualLine(kind, ctx = {}, rnd = Math.random) {
  const { site, minutes, task, left } = ctx;
  if (kind === 'off') return pick([
    'Can we do something more productive?',
    `${minutes ? minutes + ' minutes' : 'A while'} on ${site}. What needs to get done?`,
    'Quick check. Is this what you meant to be doing?',
    `Reddit? Really? ... Fine, ${site}. But what's due?`.replace('Reddit? Really? ... Fine, ', ''),
    'Nice break. Ready to pick one thing?',
  ], rnd);
  if (kind === 'list') return pick([
    `Still on the list: ${task}. Want me to set it up?`,
    `${left} ${left === 1 ? 'thing' : 'things'} left today. Start with ${task}?`,
    `${task} is still waiting. I can get it ready.`,
  ], rnd);
  return pick([
    'What needs to get done today?',
    'Anything due? Tell me and I\'ll set it up.',
    'Got a minute? Pick one thing and I\'ll get it ready.',
    'What are we getting done?',
  ], rnd);
}

export function parseTaskList(text) {
  return String(text || '').split(/\n|;|(?:,\s+(?=[A-Za-z]))/).map((s) => s.replace(/^[-*\d.)\s]+/, '').trim()).filter((s) => s.length >= 3).slice(0, 12).map((s) => s.slice(0, 120));
}

// Nudges you ignore come back, further apart each time: 45 seconds, 2 minutes, then every 5. At most 20 in a block.
export const MAX_NUDGES = 20;
export function nudgeGapMs(shownSoFar) { return [45, 120][shownSoFar - 1] * 1000 || 300000; }

// Where a block's time went, in whole seconds. Leaves the leftovers in the meter for next time.
export function takeReport(meter) {
  const out = {};
  for (const k of ['working', 'distracted', 'idle', 'away']) {
    out[k] = Math.max(0, Math.floor((meter[k] || 0) / 1000));
    meter[k] = (meter[k] || 0) - out[k] * 1000;
  }
  return Object.values(out).some(Boolean) ? out : null;
}

// ---------- how far Bodi goes when you drift ----------
// He starts soft and gets firmer by himself: a nudge, then he closes the tab, then he locks the sites until the
// block ends. `limit` is the furthest he may go. The count starts again with each block.
export const STEPS = ['nudge', 'redirect', 'lock'];
export const LOCK_AT_DRIFT = 3;
/** Coming back to the same site in the same tab this soon is still the same drift. */
export const SAME_VISIT_MS = 5000;

/** The furthest Bodi may go. Before 0.5 people picked one mode; only a chosen Nudge is kept as a limit. */
export function pushLimit(settings) {
  const s = settings || {};
  if (STEPS.includes(s.limit)) return s.limit;
  return s.mode === 'nudge' ? 'nudge' : 'lock';
}

/** What this drift gets: `drifts` counts it, `stayedMs` is how long you've been on the page. */
export function stepFor({ drifts, stayedMs = 0, lingerMs = 45000, limit = 'lock', locked = false }) {
  const want = locked || drifts >= LOCK_AT_DRIFT ? 2 : drifts === 2 || stayedMs >= lingerMs ? 1 : 0;
  return STEPS[Math.min(want, Math.max(0, STEPS.indexOf(limit)))];
}
export const firmer = (a, b) => STEPS.indexOf(a) > STEPS.indexOf(b);

/** One visit is one drift, however many pages of the site you open in that tab or how often it reloads. */
export function sameVisit(visit, { tabId, host, now }) {
  return !!visit && visit.tabId === tabId && visit.host === host && (!visit.left || now - visit.left < SAME_VISIT_MS);
}
