// Picks times for tasks. Ordinary code, no AI: it runs in the browser, so calendar events never leave it. Unit-tested.
import type { Task } from "./tasks";

export interface Busy { start: number; end: number }
/** Working hours in the person's own time, as whole hours (9 and 18). */
export interface Hours { start: number; end: number }
export interface Placed { id: string; at: string }
export const DEFAULT_HOURS: Hours = { start: 9, end: 18 };

const MIN = 60_000;
const STEP = 5 * MIN;
/** Breathing room after every block and around events. */
const GAP = 10 * MIN;
/** Focused minutes a drafted weekday may hold: a full week of back-to-back blocks never survives Monday. */
const DAY_CAP = 240;

const at = (day: number, hour: number) => { const d = new Date(day); d.setHours(hour, 0, 0, 0); return d.getTime(); };
export const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const addDays = (ms: number, n: number) => { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); };
const taskSpan = (t: Task): Busy => ({ start: Date.parse(t.at!), end: Date.parse(t.at!) + t.minutes * MIN });

/** Every start from `from` on where `minutes` fit before `until`, clear of what's busy. */
function* slots(minutes: number, busy: Busy[], from: number, until: number) {
  const length = minutes * MIN;
  let s = Math.ceil(from / STEP) * STEP;
  while (s + length <= until) {
    const hit = busy.find((b) => s < b.end + GAP && s + length > b.start - STEP);
    if (hit) { s = Math.max(s + STEP, Math.ceil((hit.end + GAP) / STEP) * STEP); continue; }
    yield s;
    s += STEP;
  }
}
const firstSlot = (minutes: number, busy: Busy[], from: number, until: number): number | null => slots(minutes, busy, from, until).next().value ?? null;

/** Soonest deadline first, then what has already slipped, then the order they were added. */
const byUrgency = (a: Task, b: Task) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || (b.moves ?? 0) - (a.moves ?? 0);

function fill(tasks: Task[], busy: Busy[], from: number, until: number, best: number | null, cap = Infinity) {
  const placed: Placed[] = [], taken = [...busy];
  let used = 0;
  const put = (t: Task, start: number) => { placed.push({ id: t.id, at: new Date(start).toISOString() }); taken.push({ start, end: start + t.minutes * MIN }); used += t.minutes; };
  const queue = [...tasks].sort(byUrgency);
  // The longest job gets the best hour, unless something is due sooner.
  if (best !== null && queue.length) {
    const soonest = queue[0].due ?? "9999";
    const hardest = queue.filter((t) => (t.due ?? "9999") === soonest).reduce((a, b) => (b.minutes > a.minutes ? b : a));
    const start = firstSlot(hardest.minutes, taken, Math.max(from, at(from, best)), Math.min(until, at(from, best) + 90 * MIN + hardest.minutes * MIN));
    if (start !== null && hardest.minutes <= cap) { put(hardest, start); queue.splice(queue.indexOf(hardest), 1); }
  }
  const left: string[] = [];
  for (const t of queue) {
    const start = used + t.minutes > cap ? null : firstSlot(t.minutes, taken, from, until);
    if (start === null) left.push(t.id); else put(t, start);
  }
  return { placed: placed.sort((a, b) => a.at.localeCompare(b.at)), left };
}

/** Plan one day: open tasks with no time yet (or whose time has passed) go around events and what's already timed. */
export function planDay({ tasks, busy, hours, now, best = null, day = now }: { tasks: Task[]; busy: Busy[]; hours: Hours; now: number; best?: number | null; day?: number }) {
  const open = tasks.filter((t) => !t.done);
  const fixed = open.filter((t) => t.at && taskSpan(t).end > now);
  const loose = open.filter((t) => !fixed.includes(t));
  return fill(loose, [...busy, ...fixed.map(taskSpan)], Math.max(now + 2 * MIN, at(day, hours.start)), at(day, hours.end), best);
}

/** Next Monday to Friday: what has no time, or missed it, at most four focused hours a day. */
export function planWeek({ tasks, busy, hours, now, monday, best = null }: { tasks: Task[]; busy: Busy[]; hours: Hours; now: number; monday: number; best?: number | null }) {
  let queue = tasks.filter((t) => !t.done && (!t.at || taskSpan(t).end <= now));
  const fixed = tasks.filter((t) => !t.done && t.at && Date.parse(t.at) >= monday).map(taskSpan);
  const placed: Placed[] = [];
  for (let i = 0; i < 5 && queue.length; i++) {
    const day = addDays(monday, i), from = at(day, hours.start), until = at(day, hours.end);
    const already = fixed.filter((f) => f.start >= from && f.start < until).reduce((n, f) => n + (f.end - f.start) / MIN, 0);
    const got = fill(queue, [...busy, ...fixed], from, until, best, DAY_CAP - already);
    placed.push(...got.placed);
    queue = queue.filter((t) => got.left.includes(t.id));
  }
  return { placed, left: queue.map((t) => t.id) };
}

/** Midnight at the start of the next Monday (today never counts). */
export function nextMonday(now: number) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7));
  return d.getTime();
}

export interface Replan {
  /** Moved to later today. */
  moved: { id: string; from: string; at: string }[];
  /** No room left today, so Bodi asks. `at` is the time it would get tomorrow. */
  ask: { id: string; from: string; at: string | null }[];
  /** Slipped again and again. Moving it once more won't help, so Bodi offers to shrink it, split it or let it go. */
  stuck: { id: string; from: string; smaller: number; at: string | null }[];
}
/** This many moves, and the next miss is a sign the task is the problem. */
const STUCK_AFTER = 3;
/**
 * What to do about blocks whose time ran out unfinished. They move within today by themselves; another day needs a yes.
 * `keep` holds the ones the person undid or answered, as "id@time"; `working` is the task being worked on now.
 */
export function replan({ tasks, busy, hours, now, keep = new Set(), working = null }: { tasks: Task[]; busy: Busy[]; hours: Hours; now: number; keep?: Set<string>; working?: string | null }): Replan {
  const open = tasks.filter((t) => !t.done && t.at);
  const missed = open.filter((t) => taskSpan(t).end <= now && !keep.has(`${t.id}@${t.at}`) && t.task !== working).sort(byUrgency);
  const taken = [...busy, ...open.filter((t) => taskSpan(t).end > now).map(taskSpan)];
  const out: Replan = { moved: [], ask: [], stuck: [] };
  const today = dayKey(now), tomorrow = addDays(now, 1);
  for (const t of missed) {
    if ((t.moves ?? 0) >= STUCK_AFTER) {
      const smaller = Math.max(5, Math.min(15, Math.floor(t.minutes / 2)));
      const start = firstSlot(smaller, taken, now + 5 * MIN, at(now, hours.end)) ?? firstSlot(smaller, taken, Math.max(now, at(tomorrow, hours.start)), at(tomorrow, hours.end));
      out.stuck.push({ id: t.id, from: t.at!, smaller, at: start === null ? null : new Date(start).toISOString() });
      continue;
    }
    // Only today's blocks move by themselves. Older ones have already changed day, so they always ask.
    const later = dayKey(Date.parse(t.at!)) === today ? firstSlot(t.minutes, taken, now + 5 * MIN, at(now, hours.end)) : null;
    const next = later ?? firstSlot(t.minutes, taken, Math.max(now, at(tomorrow, hours.start)), at(tomorrow, hours.end));
    if (next !== null) taken.push({ start: next, end: next + t.minutes * MIN });
    if (later !== null) out.moved.push({ id: t.id, from: t.at!, at: new Date(later).toISOString() });
    else out.ask.push({ id: t.id, from: t.at!, at: next === null ? null : new Date(next).toISOString() });
  }
  return out;
}

/** The hour someone focuses most in, from at least five blocks in the last 30 days; null until Bodi knows. */
export function bestHour(blocks: { startedAt: string; focusMinutes: number }[], now: number): number | null {
  const recent = blocks.filter((b) => now - Date.parse(b.startedAt) < 30 * 86400_000);
  if (recent.length < 5) return null;
  const hours = new Map<number, number>();
  for (const b of recent) { const h = new Date(b.startedAt).getHours(); hours.set(h, (hours.get(h) ?? 0) + b.focusMinutes); }
  const [hour, minutes] = [...hours].reduce((a, b) => (b[1] > a[1] ? b : a));
  return minutes > 0 ? hour : null;
}
