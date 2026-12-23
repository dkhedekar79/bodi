// The planner's data in this browser: connected calendars, their events, tasks from Bodi's site, and what kind of thing each one is.
// Bodi's site can ask for the plan but never gets a calendar link or token back.
import { calendarUrl, fetchIcs, fetchNotion, CalendarError } from './calendar.js';
import { DEFAULT_PREFS, KIND_NAMES, titleKey, withKinds, workWindows } from './agenda.js';

const store = chrome.storage.local;
const MIN = 60000, DAY = 86400000;
const STALE_MS = 10 * MIN, MAX_CALENDARS = 8, MAX_LEARNED = 500;
const KEYS = ['calendars', 'calendarItems', 'plannerTasks', 'plannerKinds', 'plannerPrefs'];
const clip = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

async function read() {
  const d = await store.get(KEYS);
  return { calendars: d.calendars || [], items: d.calendarItems || {}, tasks: d.plannerTasks || [], kinds: d.plannerKinds || {}, prefs: { ...DEFAULT_PREFS, ...d.plannerPrefs } };
}
// Changes happen one at a time, so a refresh can't bring back a calendar you just removed.
let chain = Promise.resolve();
const alone = (fn) => { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; };

const range = (now) => { const d = new Date(now); d.setHours(0, 0, 0, 0); return [d.getTime(), d.getTime() + 8 * DAY]; };
const load = async (c, now) => {
  const { dev } = await store.get('dev');
  return c.type === 'notion' ? fetchNotion(c.secret, ...range(now), dev?.notionUrl || undefined) : fetchIcs(c.secret, ...range(now));
};

/** askKinds(items) asks Bodi's AI about titles the rules can't place: resolves to a list of kinds, or null. */
export function createPlanner({ askKinds = async () => null, changed = () => {} } = {}) {
  /** Everything ahead of now (and what's running), oldest first. */
  async function agenda(now = Date.now()) {
    const s = await read();
    const fromCalendars = s.calendars.flatMap((c) => (s.items[c.id] || []).map((x) => ({ ...x, from: c.type, calendar: c.name })));
    const tasks = s.tasks.filter((t) => t.at && !t.done).map((t) => ({ id: `task:${t.id}@${t.at}`, title: t.task, start: t.at, end: t.at + t.minutes * MIN, allDay: false, link: '', from: 'planner', calendar: 'Planner' }));
    return withKinds([...fromCalendars, ...tasks].filter((x) => x.end > now), s.kinds).sort((a, b) => a.start - b.start);
  }

  let askedAt = 0;
  async function sort(now) {
    const s = await read();
    if (!s.prefs.ai || now - askedAt < STALE_MS) return; // no answer: try again in ten minutes, not every tick
    const titles = new Map();
    for (const x of await agenda(now)) if (!x.kind && !x.allDay && !s.kinds[titleKey(x.title)] && !titles.has(titleKey(x.title))) titles.set(titleKey(x.title), { title: x.title, minutes: Math.round((x.end - x.start) / MIN), time: new Date(x.start).toTimeString().slice(0, 5) });
    const batch = [...titles].slice(0, 30);
    if (!batch.length) return;
    askedAt = now;
    const answer = await askKinds(batch.map(([, x]) => x)).catch(() => null);
    if (!Array.isArray(answer)) return;
    askedAt = 0;
    await alone(async () => {
      const { kinds } = await read();
      batch.forEach(([key], i) => { if (!kinds[key]) kinds[key] = { kind: KIND_NAMES.includes(answer[i]) ? answer[i] : null, by: 'ai' }; });
      await store.set({ plannerKinds: trim(kinds) });
    });
  }
  const trim = (kinds) => { const all = Object.entries(kinds); return all.length > MAX_LEARNED ? Object.fromEntries(all.slice(-MAX_LEARNED)) : kinds; };

  let refreshing = null;
  /** Read the calendars again. A calendar that fails keeps its last events and says why. */
  function refresh({ now = Date.now(), maxAge = STALE_MS } = {}) {
    refreshing ??= (async () => {
      const { calendars } = await read();
      const due = calendars.filter((c) => now - (c.triedAt || 0) >= maxAge);
      await Promise.all(due.map(async (c) => {
        const got = await load(c, now).catch((e) => ({ error: e instanceof CalendarError ? e.message : "I couldn't read that calendar." }));
        await alone(async () => {
          const s = await read();
          if (!s.calendars.some((x) => x.id === c.id)) return;
          await store.set({ calendars: s.calendars.map((x) => (x.id === c.id ? { ...x, triedAt: now, error: got.error || '', ...(!got.error && { readAt: now }) } : x)),
            ...(!got.error && { calendarItems: { ...s.items, [c.id]: got.items } }) });
        });
      }));
      await sort(now);
      if (due.length) changed();
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  async function connect(c) {
    const now = Date.now();
    if ((await read()).calendars.some((x) => x.secret === c.secret)) throw new CalendarError("That one's already connected.");
    if ((await read()).calendars.length >= MAX_CALENDARS) throw new CalendarError(`${MAX_CALENDARS} calendars is the most I can keep up with.`);
    const got = await load(c, now); // it has to work before it's saved
    await alone(async () => {
      const s = await read(), id = crypto.randomUUID();
      await store.set({ calendars: [...s.calendars, { id, type: c.type, secret: c.secret, name: got.name || 'Calendar', triedAt: now, readAt: now, error: '' }], calendarItems: { ...s.items, [id]: got.items } });
    });
    await sort(now);
    changed();
  }

  async function view() {
    const s = await read(), items = await agenda(), focus = workWindows(items);
    return {
      calendars: s.calendars.map(({ id, type, name, error, readAt }) => ({ id, type, name, error, readAt })), prefs: s.prefs,
      items: items.slice(0, 200).map((x) => ({ ...x, focusMinutes: Math.round(focus.filter((w) => w.item.id === x.id).reduce((n, w) => n + w.end - w.start, 0) / MIN) })),
    };
  }

  const ops = {
    get: async () => { await refresh({ maxAge: MIN }); },
    link: async (m) => connect({ type: 'ical', secret: calendarUrl(m.url) }),
    notion: async (m) => {
      const secret = String(m.token || '').trim();
      if (!/^(ntn_|secret_)[A-Za-z0-9_-]{20,200}$/.test(secret)) throw new CalendarError('A Notion token starts with ntn_. Copy the whole thing.');
      await connect({ type: 'notion', secret });
    },
    remove: (m) => alone(async () => {
      const s = await read(); delete s.items[m.id];
      await store.set({ calendars: s.calendars.filter((c) => c.id !== m.id), calendarItems: s.items });
    }),
    forget: () => alone(() => store.remove([...KEYS, 'plannerFired'])),
    kind: (m) => alone(async () => {
      const key = titleKey(m.title), { kinds } = await read();
      if (!key || !KIND_NAMES.includes(m.kind)) return;
      delete kinds[key];
      await store.set({ plannerKinds: trim({ ...kinds, [key]: { kind: m.kind, by: 'you' } }) });
    }),
    prefs: (m) => alone(async () => {
      const { prefs } = await read(), p = m.prefs || {};
      await store.set({ plannerPrefs: { lead: [0, 2, 5, 10, 15].includes(p.lead) ? p.lead : prefs.lead, auto: typeof p.auto === 'boolean' ? p.auto : prefs.auto, ai: typeof p.ai === 'boolean' ? p.ai : prefs.ai } });
    }),
    tasks: (m) => alone(async () => {
      const tasks = (Array.isArray(m.tasks) ? m.tasks : []).slice(0, 200).map((t) => ({
        id: clip(t?.id, 64), task: clip(t?.task, 200), minutes: Math.min(90, Math.max(1, Math.round(Number(t?.minutes)) || 25)), done: t?.done === true, at: Date.parse(t?.at) || 0,
      })).filter((t) => t.id && t.task);
      await store.set({ plannerTasks: tasks });
    }),
  };
  /** One message from Bodi's site. Always answers with the whole plan. */
  async function handle(m) {
    if (!Object.hasOwn(ops, m?.op)) throw new Error('unknown request');
    await ops[m.op](m);
    if (m.op !== 'get') changed();
    return view();
  }
  return { agenda, refresh, handle, prefs: async () => (await read()).prefs, openTasks: async () => (await read()).tasks.filter((t) => !t.done) };
}
