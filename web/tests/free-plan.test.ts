import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST as agent } from "@/app/api/agent/route";
import { POST as agentReply } from "@/app/api/agent/reply/route";
import { GET as commands } from "@/app/api/commands/route";
import { POST as event } from "@/app/api/events/route";
import { GET as history } from "@/app/api/history/route";
import { GET as download } from "@/app/api/me/export/route";
import { POST as pair } from "@/app/api/pair/route";
import { POST as code } from "@/app/api/pair/code/route";
import { POST as start } from "@/app/api/start/route";
import * as tasks from "@/app/api/tasks/route";
import { GET as usage } from "@/app/api/usage/route";
import { randomUUID as newUuid } from "crypto";

const host = "bodi.test", DAY = 86400_000;
const req = (path: string, headers: Record<string, string> = {}, body?: unknown) => new Request(`https://${host}/api/${path}`, {
  method: body === undefined ? "GET" : "POST", headers: { host, origin: `https://${host}`, "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body),
});
/** Someone who joined long enough ago for their free week to be over. */
async function person() {
  vi.useFakeTimers({ now: Date.now() - 20 * DAY, toFake: ["Date"] });
  const cookie = (await start(req("start", { cookie: "x=1" }, { name: "Sam", acceptTerms: true }))).headers.getSetCookie()[0].split(";")[0];
  const { pairingCode } = await (await code(req("pair/code", { cookie }, {}))).json();
  const { token } = await (await pair(req("pair", {}, { pairingCode }))).json();
  vi.useRealTimers();
  return { cookie, ext: { authorization: `Bearer ${token}` } };
}
beforeEach(() => { for (const k of ["ELEVENLABS_API_KEY", "GROQ_API_KEY", "NEBIUS_API_KEY"]) vi.stubEnv(k, ""); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
const launched = () => vi.stubEnv("BODI_LAUNCH", new Date(Date.now() - 30 * DAY).toISOString().slice(0, 10));

it("tells the extension its plan only when asked, with a note for the AI Worker", async () => {
  const p = await person();
  vi.stubEnv("PLAN_SECRET", "shared");
  expect(await (await commands(req("commands", p.ext))).json()).toEqual({ commands: [] });
  const r = await (await commands(req("commands?plan=1", p.ext))).json();
  expect(r.plan).toEqual({ plan: "pilot", pro: true });
  expect(r.planNote).toMatch(/^pilot\.\d+\.[0-9a-f]{64}$/);
});

it("gives Free eleven requests a day, and lets one that has started finish", async () => {
  const p = await person();
  const ask = async (steps: unknown[] = []) => (await agent(req("agent", p.ext, { goal: "start a 25 minute focus on maths", steps }))).json();
  const report = () => agentReply(req("agent/reply", p.ext, { reply: "Done", goal: "x", steps: 1 }));
  for (let i = 0; i < 11; i++) expect((await report()).ok).toBe(true);
  expect(JSON.stringify(await ask())).not.toContain("on Free");
  launched();
  expect(await ask()).toMatchObject({ done: true, reply: expect.stringContaining("11 for today on Free") });
  expect(JSON.stringify(await ask([{ id: "a", name: "start_focus", args: { task: "maths", duration: 25 }, result: { ok: true } }]))).not.toContain("on Free");
});

it("shows Free the last week and hides what the AI costs once launched", async () => {
  const p = await person();
  for (const [task, days] of [["This week", 2], ["Before", 9]] as const) {
    vi.useFakeTimers({ now: Date.now() - days * DAY, toFake: ["Date"] });
    for (const [type, data] of [["session_started", { task, duration: 25 }], ["session_completed", {}]] as const) await event(req("events", p.ext, { eventId: newUuid(), type, data, occurredAt: new Date().toISOString() }));
    vi.useRealTimers();
  }
  const seen = async () => (await (await history(req("history", { cookie: p.cookie }))).json()).blocks.map((b: { task: string }) => b.task);
  expect((await seen()).sort()).toEqual(["Before", "This week"]);
  launched();
  expect(await seen()).toEqual(["This week"]);
  expect((await usage(req("usage?dayStart=1", { cookie: p.cookie }))).status).toBe(404);
});

it("downloads everything about someone, without keys or anyone else's things", async () => {
  const [me, other] = [await person(), await person()];
  for (const [p, task] of [[me, "Mine"], [other, "Theirs"]] as const) await tasks.POST(req("tasks", { cookie: p.cookie }, { save: [{ id: newUuid(), task, minutes: 25, done: false }] }));
  await event(req("events", me.ext, { eventId: newUuid(), type: "session_started", data: { task: "Essay", duration: 25 }, occurredAt: new Date().toISOString() }));
  const r = await download(req("me/export", { cookie: me.cookie }));
  expect(r.headers.get("content-disposition")).toMatch(/^attachment; filename="bodi-\d{4}-\d\d-\d\d\.json"$/);
  const text = await r.text(), file = JSON.parse(text);
  expect(file.you.name).toBe("Sam");
  expect(file.tasks).toMatchObject([{ task: "Mine" }]);
  expect(file.history.some((e: { type: string; task?: string }) => e.type === "session_started" && e.task === "Essay")).toBe(true);
  expect(text).not.toMatch(/Theirs|_hash|be_|bw_/);
  expect((await download(req("me/export"))).status).toBe(401);
});
