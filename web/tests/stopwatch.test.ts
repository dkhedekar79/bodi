import { afterEach, expect, it, vi } from "vitest";
import * as me from "@/app/api/me/route";
import { POST as start } from "@/app/api/start/route";
import { POST as event } from "@/app/api/events/route";
import { buildBlocks } from "@/lib/history";
import { validateCommand } from "@/lib/planner";

const host = "bodi.test", MIN = 60_000;
afterEach(() => vi.useRealTimers());

async function person() {
  vi.useFakeTimers({ toFake: ["Date"] });
  const req = (path: string, cookie = "", body?: unknown) => new Request(`https://${host}/api/${path}`, {
    method: body === undefined ? "GET" : "POST", headers: { host, cookie, origin: `https://${host}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const cookie = (await start(req("start", "", { name: "Sam", acceptTerms: true }))).headers.getSetCookie()[0].split(";")[0];
  return {
    post: (type: string, data: Record<string, unknown> = {}) => event(req("events", cookie, { eventId: crypto.randomUUID(), occurredAt: new Date().toISOString(), type, data })),
    session: async () => (await (await me.GET(req("me", cookie))).json()).session,
    wait: (minutes: number) => vi.setSystemTime(Date.now() + minutes * MIN),
  };
}
const ran = (s: { startedAt: string; endsAt?: string }, end = Date.now()) => Math.round((end - Date.parse(s.startedAt)) / MIN);
const go = { task: "Essay", duration: 90, stopwatch: true };

it("counts up, holds its time through a break, and finishes when you end it", async () => {
  const { post, session, wait } = await person();
  expect((await post("session_started", go)).status).toBe(200);
  wait(20);
  expect(ran(await session())).toBe(20);
  await post("break_started", { duration: 5 });
  wait(3);
  expect(await session()).toMatchObject({ status: "break", stopwatch: true });
  await post("session_started", go);
  wait(100);
  let s = await session();
  expect(s).toMatchObject({ status: "active", stopwatch: true });
  expect(ran(s)).toBe(120); // past the 90 minutes a timer can have
  expect((await post("session_stopped", { startedAt: s.startedAt })).status).toBe(200);
  s = await session();
  expect(s).toMatchObject({ status: "completed", duration: 120 });
  expect(Date.parse(s.endsAt)).toBe(Date.now());
});

it("starts from zero for another task, and drops one ended straight away", async () => {
  const { post, session, wait } = await person();
  await post("session_started", go); wait(10);
  await post("session_started", { ...go, task: "Maths" }); 
  expect(ran(await session())).toBe(0);
  await post("session_stopped");
  expect((await session()).status).toBe("stopped");
});

it("keeps the focused time when it is ended on a break, or the break runs out", async () => {
  const { post, session, wait } = await person();
  await post("session_started", go); wait(30);
  await post("break_started", { duration: 5 }); wait(2);
  const s = await session();
  expect((await post("session_stopped", { startedAt: s.startedAt })).status).toBe(200);
  expect(await session()).toMatchObject({ status: "completed", duration: 30 });
  await post("session_started", go); wait(40);
  await post("break_started", { duration: 5 }); wait(60);
  expect(await session()).toMatchObject({ status: "completed", duration: 40 });
});

it("stops by itself after four hours", async () => {
  const { post, session, wait } = await person();
  await post("session_started", go); wait(600);
  expect(await session()).toMatchObject({ status: "completed", duration: 240 });
});

it("leaves timers as they were", async () => {
  const { post, session, wait } = await person();
  await post("session_started", { task: "Essay", duration: 90 }); wait(10);
  expect(await session()).toMatchObject({ status: "active", duration: 90, stopwatch: false });
  await post("break_started", { duration: 5 });
  expect(await session()).toMatchObject({ status: "break", stopwatch: false });
  await post("session_stopped");
  expect((await session()).status).toBe("stopped");
});

it("is finished, not abandoned, in your history", () => {
  const ev = (min: number, type: string, data: Record<string, unknown> = {}) => ({ type, data, occurred_at: new Date(Date.UTC(2027, 0, 1) + min * MIN).toISOString() });
  const [b] = buildBlocks([ev(0, "session_started", go), ev(50, "break_started", { duration: 5 }), ev(55, "session_started", go), ev(125, "session_stopped")]);
  expect(b).toMatchObject({ focusMinutes: 120, plannedMinutes: 120, outcome: "completed", breaks: 1 });
  expect(buildBlocks([ev(0, "session_started", go), ev(.5, "session_stopped")])).toEqual([]);
});

it("reaches Chrome only when it was asked for", () => {
  expect(validateCommand("start_focus", go).payload).toEqual(go);
  expect(validateCommand("start_focus", { task: "Essay", duration: 25, stopwatch: "yes" }).payload).toEqual({ task: "Essay", duration: 25 });
});
