// What Bodi has learned about how you like to be set up. Lives in this browser only (chrome.storage.local).
// A "setup" is one kind of job: its title ("Revise a subject"), the first thing you asked, how you said you want it done
// ("open my AQA spec and mathsgenie.co.uk"), and the steps Bodi used. The most relevant ones go to the AI with each plan
// request, so the next job of the same kind (say, revising chemistry instead of physics) comes out the way you like it.

export const KEY = 'setups';
export const MAX_SETUPS = 30;
export const HOW_MAX = 400;
const SEND_MAX = 6;

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'have', 'from', 'into', 'about', 'need', 'want', 'get', 'got', 'some', 'tonight', 'today', 'tomorrow', 'due', 'my', 'me', 'set', 'up', 'please']);
export const words = (s) => (String(s || '').toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter((w) => !STOP.has(w));

// Does this saved setup look like the same kind of job as the request? Shared words, weighted toward the title.
export function score(setup, request) {
  const want = new Set(words(request));
  if (!want.size) return 0;
  let s = 0;
  for (const w of new Set(words(setup.title))) if (want.has(w)) s += 3;
  for (const w of new Set(words(setup.request))) if (want.has(w)) s += 1;
  for (const w of new Set(words(setup.how))) if (want.has(w)) s += 1;
  return s;
}

// Which saved setups to send with a request: the ones that look related first, then the most used,
// so even a brand new kind of job still sees how this person tends to do things.
export function relevant(setups, request, n = SEND_MAX) {
  const list = (setups || []).map((s) => ({ s, sc: score(s, request) }));
  list.sort((a, b) => b.sc - a.sc || (b.s.uses || 0) - (a.s.uses || 0) || (b.s.updatedAt || 0) - (a.s.updatedAt || 0));
  const related = list.filter((x) => x.sc > 0).slice(0, n);
  const rest = list.filter((x) => x.sc === 0).slice(0, Math.max(0, Math.min(3, n) - related.length));
  return [...related, ...rest].map((x) => x.s);
}

export const forWire = (s) => ({ id: s.id, title: s.title, request: s.request, how: s.how || '', steps: s.steps || [] });

const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);
const stepsKey = (steps) => JSON.stringify((steps || []).map((s) => [s.name, s.args]));
export const sameSteps = (a, b) => stepsKey(a) === stepsKey(b);

// Newest guidance goes last. When it gets long, the oldest goes first, on a word boundary.
export function mergeHow(old, extra) {
  const e = clean(extra, HOW_MAX);
  if (!e) return clean(old, HOW_MAX);
  const o = clean(old, HOW_MAX * 2);
  if (o.toLowerCase().includes(e.toLowerCase())) return clean(o, HOW_MAX);
  let out = o ? `${o}${/[.!?]$/.test(o) ? '' : '.'} ${e}` : e;
  if (out.length > HOW_MAX) { out = out.slice(-HOW_MAX); const i = out.indexOf(' '); if (i > 0 && i < 40) out = out.slice(i + 1); }
  return out;
}

export const newSetupId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Save what just ran. `matchId`: the saved setup Bodi reused (empty on a first time). `how`: what you told Bodi this time, if anything.
// Returns { list, setup, isNew }.
export function learn(list, { matchId, title, request, how, steps }, now = Date.now(), makeId = newSetupId) {
  const t = clean(title, 40) || 'This kind of job';
  const cur = (list || []).slice();
  let i = cur.findIndex((s) => s.id === matchId);
  if (i < 0) i = cur.findIndex((s) => s.title.toLowerCase() === t.toLowerCase()); // same kind of job under the same name
  let setup; let isNew = false;
  if (i >= 0) {
    const o = cur[i];
    setup = { ...o, request: clean(request, 200) || o.request, steps, how: mergeHow(o.how, how), uses: (o.uses || 0) + 1, updatedAt: now }; // steps and request stay in step: the latest run is the freshest example
    cur.splice(i, 1);
  } else {
    isNew = true;
    setup = { id: makeId(), title: t, request: clean(request, 200), how: mergeHow('', how), steps, uses: 1, createdAt: now, updatedAt: now };
  }
  const out = [setup, ...cur].slice(0, MAX_SETUPS);
  return { list: out, setup, isNew };
}

export const forget = (list, id) => (list || []).filter((s) => s.id !== id);
export const edit = (list, id, patch) => (list || []).map((s) => (s.id === id ? { ...s, ...(patch.title !== undefined ? { title: clean(patch.title, 40) || s.title } : {}), ...(patch.how !== undefined ? { how: clean(patch.how, HOW_MAX) } : {}) } : s));

// Storage is untrusted: keep only well-formed entries.
export function sane(list) {
  return (Array.isArray(list) ? list : []).filter((s) => s && typeof s.id === 'string' && /^[\w-]+$/.test(s.id) && typeof s.title === 'string' && Array.isArray(s.steps))
    .map((s) => ({ id: s.id.slice(0, 40), title: clean(s.title, 40), request: clean(s.request, 200), how: clean(s.how, HOW_MAX), steps: s.steps.slice(0, 8), uses: Number(s.uses) || 0, createdAt: Number(s.createdAt) || 0, updatedAt: Number(s.updatedAt) || 0 }))
    .slice(0, MAX_SETUPS);
}
export async function loadSetups(store) { return sane((await store.get(KEY))[KEY]); }
export async function saveSetups(store, list) { await store.set({ [KEY]: sane(list) }); }
