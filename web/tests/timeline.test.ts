import { describe, expect, it } from "vitest";
import { dayEntries, midnight } from "../app/planner/timeline";
import type { AgendaItem } from "../app/planner/calendar";

const day = midnight(new Date(2026, 0, 14).getTime());
const at = (h: number, m = 0, d = day) => new Date(d).setHours(h, m);
const task = (id: string, start: number | null, minutes = 30, done = false) => ({ id, task: id, minutes, done, at: start === null ? undefined : new Date(start).toISOString() });
const event = (title: string, start: number, end: number, from: AgendaItem["from"] = "ical"): AgendaItem => ({ id: title, title, start, end, from, allDay: false, link: "", calendar: "Work", kind: "meeting", kindBy: "rule", focusMinutes: 0 });
const hours = { start: 9, end: 18 };
const show = (e: ReturnType<typeof dayEntries>) => e.map((x) => `${x.type} ${new Date(x.start).getHours()}:${String(new Date(x.start).getMinutes()).padStart(2, "0")}`);

describe("a day in the planner", () => {
  it("puts tasks, events and the free time between them in order", () => {
    const e = dayEntries({ plans: [task("Essay", at(13), 60), task("Loose", null), task("Finished", at(9), 30, true)], items: [event("Call", at(10), at(11))], draft: [], hours, day, now: at(8, 0, day - 86400_000) });
    expect(show(e)).toEqual(["free 9:00", "event 10:00", "free 11:00", "task 13:00", "free 14:00"]);
  });
  it("starts today's free time now, skips tiny gaps and marks the time", () => {
    const e = dayEntries({ plans: [task("Essay", at(12, 10), 350)], items: [event("Call", at(11), at(12))], draft: [], hours, day, now: at(10, 2) });
    expect(show(e)).toEqual(["now 10:02", "free 10:05", "event 11:00", "task 12:10"]);
  });
  it("keeps unfinished work from yesterday on today, and leaves out the extension's copy of a task", () => {
    const late = task("Late", at(15, 0, day - 86400_000));
    const e = dayEntries({ plans: [late], items: [event("Late", at(15), at(16), "planner")], draft: [], hours, day, now: at(17, 55) });
    expect(e.map((x) => x.type)).toEqual(["task", "now"]);
  });
  it("shows a suggestion in place, before anything is saved", () => {
    const e = dayEntries({ plans: [task("Loose", null)], items: [], draft: [{ id: "Loose", at: new Date(at(9)).toISOString() }], hours, day, now: at(8) });
    expect(show(e)).toEqual(["now 8:00", "draft 9:00", "free 9:30"]);
  });
});
