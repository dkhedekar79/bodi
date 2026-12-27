import { beforeEach, expect, it } from "vitest";
import { bestHour, dayKey, nextMonday, planDay, planWeek, replan } from "@/lib/day-plan";
import { reviewWeek } from "@/lib/week-review";
import { cleanTask, type Task } from "@/lib/tasks";

const hours = { start: 9, end: 18 };
const time = (h: number, m = 0, day = 16) => new Date(2026, 11, day, h, m).getTime(); // 16 Dec 2026 is a Wednesday
const iso = (h: number, m = 0, day = 16) => new Date(time(h, m, day)).toISOString();
let n = 0;
beforeEach(() => { n = 0; });
const task = (minutes: number, more: Partial<Task> = {}): Task => ({ id: `t${++n}`, task: `Task ${n}`, minutes, done: false, ...more });
const overlaps = (spans: { start: number; end: number }[]) => spans.sort((a, b) => a.start - b.start).some((s, i) => i > 0 && s.start < spans[i - 1].end);

it("plans the day around events, soonest deadline first", () => {
  const tasks = [task(60), task(45, { due: "2026-12-16" }), task(30, { at: iso(14) })];
  const busy = [{ start: time(9), end: time(10) }, { start: time(11), end: time(12) }];
  const { placed, left } = planDay({ tasks, busy, hours, now: time(8) });
  expect(left).toEqual([]);
  expect(placed.find((p) => p.id === "t2")!.at).toBe(iso(10, 10));
  const spans = placed.map((p) => ({ start: Date.parse(p.at), end: Date.parse(p.at) + tasks.find((t) => t.id === p.id)!.minutes * 60_000 }));
  expect(overlaps([...spans, ...busy, { start: time(14), end: time(14, 30) }])).toBe(false);
  expect(spans.every((s) => s.start >= time(9) && s.end <= time(18))).toBe(true);
});
it("gives the longest job the best hour and says what didn't fit", () => {
  const { placed } = planDay({ tasks: [task(25), task(90)], busy: [], hours, now: time(8), best: 15 });
  expect(placed.find((p) => p.id === "t2")!.at).toBe(iso(15));
  const late = planDay({ tasks: [task(60), task(20)], busy: [], hours, now: time(17, 30) });
  expect(late.placed.map((p) => p.id)).toEqual(["t4"]);
  expect(late.left).toEqual(["t3"]);
});
it("moves missed blocks within today, and asks before using another day", () => {
  const missed = task(30, { at: iso(9) });
  const early = replan({ tasks: [missed], busy: [{ start: time(10), end: time(12) }], hours, now: time(10) });
  expect(early.ask).toEqual([]);
  expect(early.moved).toEqual([{ id: "t1", from: iso(9), at: iso(12, 10) }]);
  const evening = replan({ tasks: [missed], busy: [], hours, now: time(17, 50) });
  expect(evening.moved).toEqual([]);
  expect(evening.ask).toEqual([{ id: "t1", from: iso(9), at: iso(9, 0, 17) }]);
  const old = replan({ tasks: [task(30, { at: iso(9, 0, 15) })], busy: [], hours, now: time(10) });
  expect(old.moved).toEqual([]);
  expect(old.ask).toHaveLength(1);
});
it("stops moving a task that keeps slipping, and offers a smaller one", () => {
  const r = replan({ tasks: [task(60, { at: iso(9), moves: 3 })], busy: [], hours, now: time(11) });
  expect(r.moved).toEqual([]);
  expect(r.stuck).toEqual([{ id: "t1", from: iso(9), smaller: 15, at: iso(11, 5) }]);
});
it("leaves alone what was undone, is being worked on, or isn't over", () => {
  const t = task(30, { at: iso(9) });
  const none = { moved: [], ask: [], stuck: [] };
  expect(replan({ tasks: [t], busy: [], hours, now: time(11), keep: new Set([`t1@${iso(9)}`]) })).toEqual(none);
  expect(replan({ tasks: [t], busy: [], hours, now: time(11), working: "Task 1" })).toEqual(none);
  expect(replan({ tasks: [t], busy: [], hours, now: time(9, 10) })).toEqual(none);
});
it("drafts next week with no more than four focused hours a day", () => {
  const monday = nextMonday(time(10));
  expect(dayKey(monday)).toBe("2026-12-21");
  expect(dayKey(nextMonday(monday))).toBe("2026-12-28");
  const tasks = [...Array.from({ length: 8 }, () => task(90)), task(30, { at: iso(15) })]; // the last one is still to come today
  const { placed, left } = planWeek({ tasks, busy: [], hours, now: time(10), monday });
  expect(left).toEqual([]);
  const perDay = Map.groupBy(placed, (p) => dayKey(Date.parse(p.at)));
  expect([...perDay.values()].map((v) => v.length)).toEqual([2, 2, 2, 2]);
});
it("learns the best hour only from enough blocks", () => {
  const b = (h: number, focusMinutes: number) => ({ startedAt: iso(h, 0, 14), focusMinutes });
  expect(bestHour([b(10, 50)], time(12))).toBeNull();
  expect(bestHour([b(10, 50), b(10, 40), b(15, 20), b(15, 30), b(9, 10)], time(12))).toBe(10);
});
it("reviews the week: done, slipped and the best day", () => {
  const tasks = [task(30, { done: true, doneAt: iso(12, 0, 15) }), task(30, { done: true, doneAt: iso(12, 0, 9) }), task(30, { moves: 2 }), task(30, { due: "2026-12-15" }), task(30)];
  const r = reviewWeek(tasks, [{ startedAt: iso(9, 0, 14), focusMinutes: 50, outcome: "completed" }, { startedAt: iso(9, 0, 15), focusMinutes: 20, outcome: "stopped" }, { startedAt: iso(9, 0, 11), focusMinutes: 99, outcome: "completed" }], time(10), "2026-12-16");
  expect(r.done.map((t) => t.id)).toEqual(["t1"]);
  expect(r.slipped.map((t) => t.id)).toEqual(["t3", "t4"]);
  expect(r).toMatchObject({ minutes: 70, blocks: 2, finished: 1, bestDay: { minutes: 50 } });
});
it("rejects tasks that can't be stored", () => {
  const id = crypto.randomUUID();
  expect(cleanTask({ id, task: "  Write\n the post ", minutes: 45, due: "2026-12-20" })).toMatchObject({ task: "Write the post", minutes: 45, due: "2026-12-20", done: false });
  for (const bad of [{ id: "1" }, { task: " " }, { minutes: 91 }, { due: "tomorrow" }, { at: "soon" }]) expect(() => cleanTask({ id, task: "A", minutes: 5, ...bad })).toThrow();
});
