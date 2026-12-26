// One day of the planner, in order: tasks with a time, calendar events, Bodi's suggestions, and the free time between them.
import { addDays, dayKey, type Hours, type Placed } from "@/lib/day-plan";
import type { AgendaItem } from "./calendar";
import type { Plan } from "./plans";

export type Entry = { start: number; end: number } & (
  | { type: "task"; task: Plan }
  | { type: "draft"; task: Plan }
  | { type: "event"; item: AgendaItem }
  | { type: "free" }
  | { type: "now" });

const MIN = 60_000;
/** Shorter gaps than this aren't worth offering. */
const WORTH = 15 * MIN;
export const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);

export function dayEntries({ plans, items, draft, hours, day, now }: { plans: Plan[]; items: AgendaItem[]; draft: Placed[]; hours: Hours; /** Midnight. */ day: number; now: number }): Entry[] {
  const today = day === midnight(now), key = dayKey(day), next = addDays(day, 1);
  const ghosts = new Map(draft.map((x) => [x.id, x.at]));
  const out: Entry[] = [];
  for (const task of plans) {
    if (task.done) continue;
    const ghost = ghosts.get(task.id), at = ghost ?? task.at;
    if (!at) continue;
    const start = Date.parse(at);
    // Anything still open from an earlier day belongs to today.
    if (dayKey(start) === key || (today && start < day)) out.push({ type: ghost ? "draft" : "task", task, start, end: start + task.minutes * MIN });
  }
  // Tasks come back from the extension as events of their own; they're already here.
  for (const item of items) if (!item.allDay && item.from !== "planner" && item.start < next && item.end > day && (item.start >= day || today)) out.push({ type: "event", item, start: item.start, end: item.end });

  const from = new Date(day).setHours(hours.start), until = new Date(day).setHours(hours.end);
  let clear = Math.ceil((today ? Math.max(from, now) : from) / (5 * MIN)) * 5 * MIN;
  const busy = [...out].sort((a, b) => a.start - b.start);
  for (const b of [...busy, { start: until, end: until }]) {
    const end = Math.min(b.start, until);
    if (end - clear >= WORTH) out.push({ type: "free", start: clear, end });
    clear = Math.max(clear, b.end);
  }
  if (today) out.push({ type: "now", start: now, end: now });
  const rank = { now: 0, task: 1, draft: 1, event: 1, free: 2 };
  return out.sort((a, b) => a.start - b.start || rank[a.type] - rank[b.type]);
}
