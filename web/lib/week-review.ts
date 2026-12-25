// The weekly review: what got done, what slipped, and where the time went. Runs in the browser and is unit-tested.
import type { Task } from "./tasks";

export interface WeekReview {
  /** Local midnight on this week's Monday. */
  monday: number;
  done: Task[];
  /** Still open and either moved at least once, past its time, or past its deadline. */
  slipped: Task[];
  minutes: number; blocks: number; finished: number;
  bestDay: { label: string; minutes: number } | null;
}
export function thisMonday(now: number) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
export function reviewWeek(tasks: Task[], blocks: { startedAt: string; focusMinutes: number; outcome: string }[], now: number, today: string): WeekReview {
  const monday = thisMonday(now);
  const week = blocks.filter((b) => Date.parse(b.startedAt) >= monday);
  const days = new Map<string, number>();
  for (const b of week) {
    const label = new Date(b.startedAt).toLocaleDateString(undefined, { weekday: "long" });
    days.set(label, (days.get(label) ?? 0) + b.focusMinutes);
  }
  const best = [...days].reduce<[string, number] | null>((a, b) => (b[1] > (a?.[1] ?? 0) ? b : a), null);
  return {
    monday,
    done: tasks.filter((t) => t.done && t.doneAt && Date.parse(t.doneAt) >= monday),
    slipped: tasks.filter((t) => !t.done && ((t.moves ?? 0) > 0 || (!!t.at && Date.parse(t.at) + t.minutes * 60_000 < now) || (!!t.due && t.due < today))),
    minutes: week.reduce((n, b) => n + b.focusMinutes, 0), blocks: week.length, finished: week.filter((b) => b.outcome === "completed").length,
    bestDay: best && { label: best[0], minutes: best[1] },
  };
}
