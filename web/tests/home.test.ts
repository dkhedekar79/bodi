import { describe, expect, it } from "vitest";
import { biggestPull, ideas, liveliest, ordinal, restOfDay, rightNow, shortBoard, standings, weekChange } from "@/lib/home";
import type { RankedChallenge } from "@/lib/challenges";
import type { Task } from "@/lib/tasks";

const now = new Date(2026, 11, 26, 11, 0).getTime();
const at = (h: number, m = 0, day = 26) => new Date(2026, 11, day, h, m).toISOString();
const task = (id: string, x: Partial<Task> = {}): Task => ({ id, task: id, minutes: 30, done: false, ...x });
const block = (x: object = {}) => ({ task: "Old one", plannedMinutes: 45, startedAt: at(9), focusMinutes: 45, outcome: "completed" as const, sites: [] as string[], ...x });

describe("what to do next", () => {
  const order = (tasks: Task[], blocks = [] as ReturnType<typeof block>[]) => ideas(tasks, blocks, now).map((x) => `${x.task}:${x.why}`);
  it("puts what's on now first, then what starts within the hour, deadlines, the list and later blocks", () => {
    expect(order([task("later", { at: at(15) }), task("list"), task("due", { due: "2026-12-26" }), task("soon", { at: at(11, 30) }), task("now", { at: at(10, 50) }), task("done", { done: true }), task("tomorrow", { at: at(9, 0, 27) })]))
      .toEqual(["now:now", "soon:soon", "due:due", "list:list", "later:later"]);
  });
  it("offers a session that was cut short, with the time it had left, unless it's on the list", () => {
    const cut = { ...block(), outcome: "stopped" as const, focusMinutes: 20 };
    expect(ideas([task("a")], [cut], now)[1]).toMatchObject({ task: "Old one", minutes: 25, why: "again" });
    expect(order([task("Old one", { done: true })], [cut] as never)).toEqual([]);
    expect(order([], [block()])).toEqual([]);
  });
});

describe("the rest of today", () => {
  const event = (id: string, start: string, end: string, x = {}) => ({ id, title: id, start: Date.parse(start), end: Date.parse(end), allDay: false, from: "ical", ...x });
  const items = restOfDay([task("t", { at: at(14) }), task("other day", { at: at(9, 0, 27) })],
    [event("over", at(9), at(10)), event("call", at(13), at(13, 30)), event("copy", at(14), at(14, 30), { from: "planner" }), event("all day", at(0), at(23), { allDay: true })], now);
  it("merges tasks and events, without finished, all-day or doubled ones", () => expect(items.map((x) => x.id)).toEqual(["call", "t"]));
  it("knows how long they're free", () => {
    expect(rightNow(items, now)).toEqual({ free: true, until: Date.parse(at(13)), title: "call" });
    expect(rightNow(items, Date.parse(at(13, 10)))).toMatchObject({ free: false, until: Date.parse(at(13, 30)) });
    expect(rightNow([], now)).toBeNull();
  });
});

describe("the week", () => {
  it("compares with the seven days before, once there were any", () => {
    expect(weekChange([block()], now)).toBeNull();
    expect(weekChange([block(), block({ startedAt: at(9, 0, 16), focusMinutes: 30 })], now)).toBe(15);
  });
  it("names a site only after two sessions", () => {
    expect(biggestPull([block({ sites: ["x.com"] })], now)).toBeNull();
    expect(biggestPull([block({ sites: ["x.com", "a.com"] }), block({ sites: ["x.com"] })], now)).toEqual({ site: "x.com", sessions: 2 });
  });
});

describe("groups", () => {
  const member = (id: string, score: number, focusing = false) => ({ id, name: id, focusing, lockIns: 0, stats: { week: { score, creditedMinutes: score } } });
  const group = (id: string, members: ReturnType<typeof member>[], room: object | null = null) => ({ id, members, room }) as unknown as RankedChallenge;
  const board = standings(group("g", [member("a", 10), member("b", 50), member("c", 50), member("d", 40), member("me", 5)]));
  it("shares a rank on equal scores", () => expect(board.map((x) => x.rank)).toEqual([1, 1, 3, 4, 5]));
  it("keeps you in the short board", () => {
    expect(shortBoard(board, "me").map((x) => x.member.id)).toEqual(["b", "a", "me"]);
    expect(shortBoard(board, "d").map((x) => x.member.id)).toEqual(["b", "c", "d"]);
  });
  it("shows an open room first, then where people are focusing", () => {
    const quiet = group("quiet", [member("me", 0, true)]), busy = group("busy", [member("a", 0, true)]), room = group("room", [], { endsAt: at(12) });
    expect(liveliest([quiet, busy], "me", now)?.id).toBe("busy");
    expect(liveliest([quiet, busy, room], "me", now)?.id).toBe("room");
    expect(liveliest([], "me", now)).toBeNull();
  });
  it("writes places", () => expect([1, 2, 3, 4, 11, 12, 21, 22, 113].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "21st", "22nd", "113th"]));
});
