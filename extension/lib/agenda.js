// What's coming up: sorts calendar events into work, meetings, breaks and activities, and decides when Bodi
// should speak up and when focus mode should be on. No chrome.* calls, so it can be unit tested.
const MIN = 60000;
export const KIND_NAMES = ['work', 'meeting', 'break', 'activity'];
export const DEFAULT_PREFS = { lead: 5, auto: false, ai: true }; // auto: planned work starts a session by itself. Off, Bodi only nudges
export const MIN_BLOCK_MS = 3 * MIN; // a sliver of planned time isn't worth a block

export const titleKey = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120);

const RULES = {
  work: /\b(stud(y|ying)|revis(e|ion|ing)|home ?work|essays?|deep work|focus( time| block| session)?|work(ing)? on|writ(e|ing)|drafts?|coding|debug(ging)?|problem sets?|psets?|course ?work|assignments?|past papers?|(exam|test) prep|projects?|research|lab report|reading|flash ?cards?|dissertation|thesis|work (block|session))\b/i,
  meeting: /\b(meetings?|calls?|1:1|one on one|stand ?up|sync|interviews?|catch ?up|zoom|webinar|lectures?|class|lesson|seminar|office hours|assembly|exam|test|quiz)\b/i,
  break: /\b(breaks?|lunch|dinner|breakfast|brunch|nap|sleep|rest|coffee|walk|chill|free time|relax|snack|bed ?time)\b/i,
  activity: /\b(gym|work ?out|football|soccer|basketball|rugby|tennis|cricket|hockey|netball|swim(ming)?|piano|guitar|violin|drums|band|choir|orchestra|dance|drama|yoga|karate|judo|scouts|party|birthday|dentist|doctor|gp|haircut|flight|train to|commute|church|mosque|temple|movie|cinema|holiday|vacation|appointment|volunteer(ing)?)\b/i,
};
// Planned, but nothing to lock in for. The same words as ERRAND in web/lib/worth-focus.ts.
const ERRAND = /^(buy|pick up|drop off|ring|phone|call|pay|water the|feed the|cook|hoover|tidy|book (a|an|the|my)|return (a|the|my)|take out|go to the|text (mum|mom|dad|back))\b|\b(groceries|shopping|laundry|washing|dishes|hoovering|chores|errands?|parcel|prescription|pharmacy|post office|supermarket|bins?|clean (the|my))\b/i;
const MAKING = /\b(fix(ing)?|build(ing)?|cod(e|ing)|debug(ging)?|design(ing)?|plan(ning)?|finish(ing)?|learn(ing)?|page|app|website|slides|report|notes|api|docs?|chapters?)\b/i;
/** A quick, free answer from the title alone. null means "I can't tell". */
export function kindFromTitle(title) {
  let t = String(title || '').replace(/\b(exam|test|quiz|class|lecture) (prep|revision|practice)\b/gi, 'exam prep');
  if (/\b(study|work|revision|homework) break\b/i.test(t)) return 'break';
  t = t.replace(/\bwork ?out\b/gi, 'gym').replace(/\bexam prep\b/gi, 'revision');
  const hits = KIND_NAMES.filter((k) => RULES[k].test(t));
  return hits.length === 1 ? hits[0] : null;
}

/** learned: { titleKey: { kind, by: 'you' | 'ai' } }. Your own choice always wins. A task from the planner is work unless its words say otherwise. */
export function withKinds(items, learned = {}) {
  return items.map((x) => {
    const l = learned[titleKey(x.title)];
    if (l?.by === 'you') return { ...x, kind: l.kind, kindBy: 'you' };
    const rule = kindFromTitle(x.title);
    if (rule) return { ...x, kind: rule, kindBy: 'rule' };
    if (x.from === 'planner') return { ...x, kind: ERRAND.test(x.title) && !MAKING.test(x.title) ? 'activity' : 'work', kindBy: 'rule' };
    return l ? { ...x, kind: l.kind, kindBy: l.by } : { ...x, kind: null, kindBy: null };
  });
}

/** When focus mode should be on: planned work, minus any break, activity or meeting that sits inside it. */
export function workWindows(items) {
  const timed = items.filter((x) => !x.allDay && x.end > x.start);
  const cuts = timed.filter((x) => x.kind && x.kind !== 'work').sort((a, b) => a.start - b.start);
  const out = [];
  for (const w of timed.filter((x) => x.kind === 'work')) {
    let at = w.start;
    for (const c of cuts) {
      if (c.end <= at || c.start >= w.end) continue;
      if (c.start > at) out.push({ item: w, start: at, end: c.start });
      at = Math.max(at, c.end);
    }
    if (at < w.end) out.push({ item: w, start: at, end: w.end });
  }
  return out.filter((x) => x.end - x.start >= MIN_BLOCK_MS).sort((a, b) => a.start - b.start);
}

/** The planned work happening right now, unless you said no to it. */
export function dueWork(items, now, fired = {}) {
  return workWindows(items).find((w) => now >= w.start && w.end - now >= MIN_BLOCK_MS && !fired[w.item.id]?.skipped) || null;
}

/** Everything planned for right now, whatever its kind. End a session by hand and none of it may start another one. */
export const onNow = (items, now) => items.filter((x) => !x.allDay && x.start <= now && x.end > now);

/** The next thing starting within `lead` minutes that Bodi hasn't mentioned yet. */
export function dueNudge(items, now, lead, fired = {}) {
  if (!lead) return null;
  return items.filter((x) => !x.allDay && x.start > now && x.start - now <= lead * MIN && !fired[x.id]?.nudged && !fired[x.id]?.skipped)
    .sort((a, b) => a.start - b.start)[0] || null;
}

export function nudgeFor(x, now) {
  const mins = Math.max(1, Math.round((x.start - now) / MIN)), when = `in ${mins} min`;
  const title = x.title.length > 70 ? x.title.slice(0, 69).trimEnd() + '…' : x.title;
  const b = (id, label, primary) => ({ id, label, primary, key: x.id });
  if (x.kind === 'break') return { text: `Break ${when}: ${title}. You've earned it.`, buttons: [b('dismiss', 'Nice', true)] };
  if (x.kind === 'activity') return { text: `${title} is ${when}. Good time to wrap up.`, buttons: [b('dismiss', 'Got it', true)] };
  if (x.link) return { text: `${title} is coming up ${when}. Want me to open the call?`, buttons: [b('cal-join', 'Open it', true), b('dismiss', 'Not now')] };
  return { text: `${title} is coming up ${when}. Want me to set it up?`,
    buttons: [b('cal-setup', 'Set it up', true), b('dismiss', "I'm good"), ...(x.kind === 'work' ? [b('cal-skip', 'Skip this one')] : [])] };
}

/** Forget what was said about things more than two days old. */
export const pruneFired = (fired, now) => Object.fromEntries(Object.entries(fired).filter(([, v]) => now - (v.at || 0) < 2 * 24 * 60 * MIN));
