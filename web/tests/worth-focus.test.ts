import { describe, expect, it } from "vitest";
import { restOfDay } from "@/lib/home";
import { isFocusEvent, isFocusTask } from "@/lib/worth-focus";

describe("worth locking in for", () => {
  it.each(["Finish the launch post for Product Hunt", "Fix the checkout bug on Safari", "Fix the sync call", "Investor update", "Chemistry", "Book chapter 3", "Reply to beta testers", "Write tests for the calls page", "Read the onboarding interviews", "Call stack refactor", "Run the migration", "Collect the numbers", "REST endpoints", "Go to market", "Plan the birthday campaign page"])("yes: %s", (t) => expect(isFocusTask(t)).toBe(true));
  it.each(["Buy milk", "Call mum", "Lunch", "Gym", "Book the flights to Lisbon", "Pick up the parcel", "Do the laundry", "Dentist", "Call with Amira", "Clean the kitchen", "Walk the dog", "Go for a run", "Pay the gas bill"])("no: %s", (t) => expect(isFocusTask(t)).toBe(false));
  it("takes calendar events only once they are called focused work", () => {
    expect([null, undefined, "meeting", "break", "activity", "work"].map((kind) => isFocusEvent({ kind }))).toEqual([false, false, false, false, false, true]);
  });
  it("marks today's items, and leaves the rest in the list", () => {
    const now = new Date(2026, 5, 1, 9).getTime(), H = 3600_000;
    const task = (id: string, t: string) => ({ id, task: t, minutes: 25, done: false, at: new Date(now + H).toISOString() });
    const event = (id: string, kind: string | null) => ({ id, title: id, start: now + 2 * H, end: now + 3 * H, allDay: false, from: "ical", kind });
    const items = restOfDay([task("a", "Write the post"), task("b", "Buy milk")], [event("c", "work"), event("d", "meeting"), event("e", null)], now);
    expect(items.map((x) => [x.id, x.focus])).toEqual([["a", true], ["b", false], ["c", true], ["d", false], ["e", false]]);
  });
});
