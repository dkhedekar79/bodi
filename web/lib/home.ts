// What Home shows: what to do next, how today looks and what the past week says. Ordinary code, no AI; it runs in the browser.
import { dayKey } from "./day-plan";
import type { FocusBlock } from "./history";
import type { RankedChallenge, RankedMember } from "./challenges";
import type { Task } from "./tasks";
import { isFocusEvent, isFocusTask } from "./worth-focus";

const MIN = 60_000, DAY = 86400_000;

export interface Idea { task: string; minutes: number; /** Set for a task from the list. */ id?: string; at?: string; due?: string; why: "now" | "soon" | "due" | "list" | "later" | "again" }
const startOf = (t: Task) => Date.parse(t.at!);
const byDue = (a: Task, b: Task) => (a.due ?? "9999").localeCompare(b.due ?? "9999");

/** What to work on, best first. Something starting within the hour wins, then a deadline today, then the list, then later blocks. */
export function ideas(tasks: Task[], blocks: Pick<FocusBlock, "task" | "plannedMinutes" | "startedAt" | "focusMinutes" | "outcome">[], now: number): Idea[] {
  const today = dayKey(now);
  const open = tasks.filter((t) => !t.done);
  const timed = open.filter((t) => t.at && dayKey(startOf(t)) === today && startOf(t) + t.minutes * MIN > now).sort((a, b) => startOf(a) - startOf(b));
  const loose = open.filter((t) => !t.at).sort(byDue);
  const as = (t: Task, why: Idea["why"]): Idea => ({ id: t.id, task: t.task, minutes: t.minutes, at: t.at, due: t.due, why });
  const out = [
    ...timed.filter((t) => startOf(t) <= now).map((t) => as(t, "now")),
    ...timed.filter((t) => startOf(t) > now && startOf(t) - now <= 60 * MIN).map((t) => as(t, "soon")),
    ...loose.filter((t) => t.due && t.due <= today).map((t) => as(t, "due")),
    ...loose.filter((t) => !t.due || t.due > today).map((t) => as(t, "list")),
    ...timed.filter((t) => startOf(t) - now > 60 * MIN).map((t) => as(t, "later")),
  ];
  // The last session, if it was cut short in the last two days and isn't on the list already.
  const last = blocks.find((b) => b.outcome !== "in_progress");
  if (last?.outcome === "stopped" && now - Date.parse(last.startedAt) < 2 * DAY && last.focusMinutes < last.plannedMinutes
    && !tasks.some((t) => t.task.toLowerCase() === last.task.toLowerCase()))
    out.splice(1, 0, { task: last.task, minutes: Math.min(90, Math.max(5, last.plannedMinutes - last.focusMinutes)), why: "again" });
  const seen = new Set<string>();
  return out.filter((x) => { const k = x.task.toLowerCase(); return seen.has(k) ? false : (seen.add(k), true); });
}

export interface Event { id: string; title: string; start: number; end: number; allDay: boolean; from: string; link?: string; kind?: string | null }
export type DayItem = { id: string; title: string; start: number; end: number; /** Worth locking in for. */ focus: boolean } & ({ kind: "task"; task: Task } | { kind: "event"; link?: string });

/** What is still to come today: timed tasks and calendar events in one order. The planner's own tasks come back through the calendar too, so those are dropped. */
export function restOfDay(tasks: Task[], events: Event[], now: number): DayItem[] {
  const today = dayKey(now);
  return [
    ...tasks.filter((t) => !t.done && t.at && dayKey(startOf(t)) === today)
      .map((t): DayItem => ({ kind: "task", id: t.id, title: t.task, start: startOf(t), end: startOf(t) + t.minutes * MIN, focus: isFocusTask(t.task), task: t })),
    ...events.filter((e) => !e.allDay && e.from !== "planner" && dayKey(e.start) === today && e.end > now)
      .map((e): DayItem => ({ kind: "event", id: e.id, title: e.title, start: e.start, end: e.end, focus: isFocusEvent(e), link: e.link || undefined })),
  ].sort((a, b) => a.start - b.start || a.end - b.end);
}

/** What the calendar says about right now: in something, or free until the next thing. Null when nothing else is on today. */
export function rightNow(items: DayItem[], now: number): { free: boolean; until: number; title: string } | null {
  const on = items.find((x) => x.start <= now && x.end > now);
  if (on) return { free: false, until: on.end, title: on.title };
  const next = items.find((x) => x.start > now);
  return next ? { free: true, until: next.start, title: next.title } : null;
}

/** Minutes in the last 7 days against the 7 before. Null until there was anything before. */
export function weekChange(blocks: Pick<FocusBlock, "startedAt" | "focusMinutes">[], now: number): number | null {
  const sum = (from: number, to: number) => blocks.reduce((n, b) => { const ago = now - Date.parse(b.startedAt); return ago >= from && ago < to ? n + b.focusMinutes : n; }, 0);
  const before = sum(7 * DAY, 14 * DAY);
  return before ? sum(0, 7 * DAY) - before : null;
}

/** The site that turned up in the most sessions of the last 7 days, once it has done so at least twice. */
export function biggestPull(blocks: Pick<FocusBlock, "startedAt" | "sites">[], now: number): { site: string; sessions: number } | null {
  const seen = new Map<string, number>();
  for (const b of blocks) if (now - Date.parse(b.startedAt) < 7 * DAY) for (const s of b.sites) seen.set(s, (seen.get(s) ?? 0) + 1);
  const [top] = [...seen].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= 2 ? { site: top[0], sessions: top[1] } : null;
}

export interface Standing { member: RankedMember; rank: number }
/** This week's board, best first. Equal scores share a rank, as on the Groups page. */
export function standings(group: Pick<RankedChallenge, "members">): Standing[] {
  const list = [...group.members].sort((a, b) => b.stats.week.score - a.stats.week.score || b.stats.week.creditedMinutes - a.stats.week.creditedMinutes || b.lockIns - a.lockIns);
  return list.map((member) => ({ member, rank: 1 + list.filter((m) => m.stats.week.score > member.stats.week.score).length }));
}
/** The top three, or the two around you when you're further down. */
export function shortBoard(board: Standing[], viewerId: string): Standing[] {
  const me = board.findIndex((s) => s.member.id === viewerId);
  return me < 3 ? board.slice(0, 3) : [board[0], board[me - 1], board[me]];
}
/** The group worth showing first: one with a room open, then one where people are focusing. */
export function liveliest<T extends Pick<RankedChallenge, "members" | "room">>(groups: T[], viewerId: string, now: number): T | null {
  const score = (g: T) => (g.room && Date.parse(g.room.endsAt) > now ? 1000 : 0) + g.members.filter((m) => m.focusing && m.id !== viewerId).length;
  return groups.reduce<T | null>((a, b) => (!a || score(b) > score(a) ? b : a), null);
}
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
