import { afterEach, expect, it, vi } from "vitest";
import * as challenges from "@/app/api/challenges/route";
import * as groups from "@/app/api/groups/route";
import * as tasks from "@/app/api/tasks/route";
import { POST as feedback } from "@/app/api/feedback/route";
import { POST as event } from "@/app/api/events/route";
import { POST as start } from "@/app/api/start/route";
import type { RankedChallenge } from "@/lib/challenges";
import type { PublicGroup } from "@/lib/groups";

const host = "bodi.test";
const req = (path: string, cookie = "", body?: unknown) => new Request(`https://${host}/api/${path}`, {
  method: body === undefined ? "GET" : "POST", headers: { host, cookie, origin: `https://${host}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
});
const workspace = async (name: string) => (await start(req("start", "", { name, acceptTerms: true }))).headers.getSetCookie()[0].split(";")[0];
const board = async (who: string): Promise<RankedChallenge[]> => (await (await challenges.GET(req("challenges", who))).json()).groups;
const open = async (who: string): Promise<PublicGroup[]> => (await (await groups.GET(req("groups", who))).json()).groups;
const act = async (who: string, body: Record<string, unknown>) => (await groups.POST(req("groups", who, body))).status;
const create = async (who: string, name: string) => { await challenges.POST(req("challenges", who, { action: "create", name })); return (await board(who)).find((g) => g.name === name)!; };
const memberId = async (who: string, id: string, name: string) => (await board(who)).find((g) => g.id === id)!.members.find((m) => m.name === name)!.id;

afterEach(() => vi.useRealTimers());

it("lists only groups their owner opened, and keeps removed people out", async () => {
  const [owner, lee, jo] = await Promise.all(["Sam", "Lee", "Jo"].map(workspace));
  const { id, inviteCode } = await create(owner, "Open builders");
  expect(await open(lee)).toEqual([]);
  expect(await act(lee, { action: "join", id })).toBe(404);
  expect(await act(lee, { action: "publish", id, public: true, about: "Mine now" })).toBe(404);
  expect(await act(owner, { action: "publish", id, public: true })).toBe(400);
  expect(await act(owner, { action: "publish", id, public: true, about: "Solo founders" })).toBe(200);
  expect(await open(lee)).toEqual([{ id, name: "Open builders", about: "Solo founders", members: 1, joined: false, full: false }]);
  expect(JSON.stringify(await open(lee))).not.toContain(inviteCode);
  expect(await act(lee, { action: "join", id })).toBe(200);
  const leeId = await memberId(owner, id, "Lee");
  expect(await act(jo, { action: "join", id })).toBe(200);
  expect(await act(jo, { action: "remove", id, member: leeId })).toBe(403);
  expect(await act(owner, { action: "remove", id, member: leeId })).toBe(200);
  expect(await board(lee)).toEqual([]);
  expect(await open(lee)).toEqual([]);
  expect(await act(lee, { action: "join", id })).toBe(403);
  expect((await challenges.POST(req("challenges", lee, { action: "join", code: inviteCode }))).status).toBe(403);
  expect(await act(owner, { action: "leave", id })).toBe(409);
  expect(await act(jo, { action: "leave", id })).toBe(200);
  expect(await act(jo, { action: "delete", id })).toBe(404);
  expect(await act(owner, { action: "delete", id })).toBe(200);
  expect(await open(jo)).toEqual([]);
});

it("hides an open group once three different people report it", async () => {
  const [owner, ...others] = await Promise.all(["Sam", "A", "B", "C"].map(workspace));
  const { id } = await create(owner, "Rude name");
  expect(await act(others[0], { action: "report", id, reason: "Rude" })).toBe(404); // still private
  await act(owner, { action: "publish", id, public: true, about: "Anyone" });
  for (const _ of [1, 2, 3]) expect(await act(others[0], { action: "report", id, reason: "Rude" })).toBe(201);
  expect(await act(others[1], { action: "report", id, reason: " " })).toBe(400);
  expect(await act(others[1], { action: "report", id, reason: "Rude" })).toBe(201);
  expect(await open(others[2])).toHaveLength(1);
  await act(others[2], { action: "report", id, reason: "Rude" });
  expect(await open(others[2])).toEqual([]);
});

it("counts everyone in a focus room down to the same start", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const [owner, lee, outsider] = await Promise.all(["Sam", "Lee", "Jo"].map(workspace));
  const { id, inviteCode } = await create(owner, "Room mates");
  await challenges.POST(req("challenges", lee, { action: "join", code: inviteCode }));
  expect(await act(outsider, { action: "room", id, minutes: 45 })).toBe(404);
  expect(await act(owner, { action: "room", id, minutes: 44 })).toBe(400);
  expect(await act(owner, { action: "room", id, minutes: 45 })).toBe(200);
  const seen = (await board(lee))[0].room!;
  expect(seen).toMatchObject({ minutes: 45, joined: false, people: [{ name: "Sam" }] });
  expect(Date.parse(seen.endsAt) - Date.parse(seen.startsAt)).toBe(45 * 60_000);
  await act(lee, { action: "room", id, minutes: 90 }); // joins the open one instead of making a second
  expect((await board(lee))[0].room).toMatchObject({ id: seen.id, minutes: 45, joined: true });
  await act(lee, { action: "leave-room", id: seen.id });
  expect((await board(owner))[0].room!.people).toHaveLength(1);
  await act(owner, { action: "leave-room", id: seen.id });
  expect((await board(owner))[0].room).toBeNull();
  await act(owner, { action: "room", id, minutes: 25 });
  vi.setSystemTime(Date.now() + 30 * 60_000);
  expect((await board(owner))[0].room).toBeNull();
  expect(await act(owner, { action: "room", id, minutes: 25 })).toBe(200);
});

it("starts the board fresh on Monday and names last week's winner", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(Date.parse("2027-01-08T10:00:00Z")); // Friday
  const owner = await workspace("Sam");
  await create(owner, "Season");
  const post = (type: string, data = {}) => event(req("events", owner, { eventId: crypto.randomUUID(), occurredAt: new Date().toISOString(), type, data }));
  await post("session_started", { task: "Secret", duration: 25 });
  vi.setSystemTime(Date.now() + 25 * 60_000);
  await post("session_completed");
  const [before] = await board(owner);
  expect(before.members[0].stats.week.score).toBeGreaterThan(0);
  expect(before.lastWinner).toBeNull();
  vi.setSystemTime(Date.parse("2027-01-11T08:00:00Z")); // Monday
  const [after] = await board(owner);
  expect(after.members[0].stats.week.score).toBe(0);
  expect(after.lastWinner).toMatchObject({ name: "Sam" });
  expect(after.lastWinner!.score).toBeGreaterThan(0);
});

it("keeps each person's tasks to themselves", async () => {
  const [sam, lee] = await Promise.all(["Sam", "Lee"].map(workspace));
  const id = crypto.randomUUID();
  const list = async (who: string) => (await (await tasks.GET(req("tasks", who))).json()).tasks;
  const save = async (who: string, body: unknown) => (await tasks.POST(req("tasks", who, body))).status;
  expect((await tasks.GET(req("tasks"))).status).toBe(401);
  expect(await save(sam, { save: [{ id, task: "Launch post", minutes: 45, due: "2027-01-04" }] })).toBe(200);
  expect(await list(sam)).toEqual([{ id, task: "Launch post", minutes: 45, done: false, due: "2027-01-04", moves: 0 }]);
  expect(await list(lee)).toEqual([]);
  await save(lee, { remove: [id] });
  expect(await list(sam)).toHaveLength(1);
  await save(sam, { save: [{ id, task: "Launch post", minutes: 45, done: true }] });
  expect((await list(sam))[0]).toMatchObject({ done: true, doneAt: expect.any(String) });
  await save(sam, { remove: [id] });
  expect(await list(sam)).toEqual([]);
});

it("takes feedback from people who are logged in", async () => {
  const sam = await workspace("Sam");
  expect((await feedback(req("feedback", "", { message: "Hi" }))).status).toBe(401);
  expect((await feedback(req("feedback", sam, { message: " " }))).status).toBe(400);
  expect((await feedback(req("feedback", sam, { message: "The doc stayed empty", actions: [] }))).status).toBeLessThan(300);
});
