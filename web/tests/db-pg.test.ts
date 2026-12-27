// The plain-Postgres store must behave exactly like the in-memory store. The same checks run against
// both: PgStore talks to PGlite (real Postgres compiled to WebAssembly) loaded with postgres/schema.sql.
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { Client } from "pg";
import { MemStore, type Store } from "@/lib/db";
import { PgStore, pgPoolConfig } from "@/lib/db-pg";

const SCHEMA = readFileSync(new URL("../postgres/schema.sql", import.meta.url), "utf8");
const MIN = 60_000;
const at = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
const uniq = () => randomUUID().slice(0, 8);

async function newSession(store: Store, patch: Record<string, unknown> = {}) {
  return store.createSession({
    web_token_hash: `web-${uniq()}`, task: "Revise cell biology", duration: 30, status: "active",
    started_at: at(0), ends_at: at(30 * MIN), expires_at: at(24 * 60 * MIN),
    pairing_hash: `pair-${uniq()}`, pairing_expires_at: at(5 * MIN), pairing_used_at: null, ...patch,
  });
}

function storeContract(name: string, make: () => Promise<Store>) {
  describe(`${name} store`, () => {
    let store: Store;
    beforeAll(async () => { store = await make(); });

    it("creates and finds sessions, with ISO timestamps", async () => {
      const s = await newSession(store);
      expect(s.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(s.started_at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
      expect((await store.sessionByWebHash(s.web_token_hash))?.id).toBe(s.id);
      expect((await store.sessionById(s.id))?.task).toBe("Revise cell biology");
      expect(await store.sessionById(randomUUID())).toBeNull();
      expect(await store.sessionById("not-a-uuid")).toBeNull();
    });

    it("gives a workspace to one Clerk account, once", async () => {
      const make = () => store.createUser({ name: null, terms_version: "t", terms_accepted_at: at(0) });
      const [a, b] = [await make(), await make()], clerk = `user_${uniq()}`;
      expect(await store.userByClerkId(clerk)).toBeNull();
      expect(await store.claimUser(a.id, clerk)).toBe(true);
      expect((await store.userByClerkId(clerk))?.id).toBe(a.id);
      expect(await store.claimUser(a.id, `user_${uniq()}`)).toBe(false);
      expect(await store.claimUser(b.id, clerk)).toBe(false);
      expect(await store.claimUser(randomUUID(), `user_${uniq()}`)).toBe(false);
    });

    it("finds, adds, changes and removes rows only where they match", async () => {
      const make = () => store.createUser({ name: null, terms_version: "t", terms_accepted_at: at(0) });
      const [a, b] = [await make(), await make()], [one, two] = [randomUUID(), randomUUID()];
      const row = (id: string, user_id: string) => ({ id, user_id, task: "Write", minutes: 25, at: at(MIN), due: "2027-01-04", done_at: null, moves: 0, created_at: at(0) });
      await store.add("bodi_tasks", row(one, a.id));
      await store.add("bodi_tasks", row(two, b.id));
      const [found] = await store.find<Record<string, unknown>>("bodi_tasks", { user_id: a.id });
      expect(found).toMatchObject({ id: one, minutes: 25, due: "2027-01-04", done_at: null });
      await store.change("bodi_tasks", { id: two, user_id: a.id }, { task: "Not yours" });
      await store.remove("bodi_tasks", { id: [two], user_id: a.id });
      expect((await store.find<{ task: string }>("bodi_tasks", { id: [one, two] })).map((t) => t.task)).toEqual(["Write", "Write"]);
      await store.add("bodi_feedback", { user_id: a.id, message: "Stuck", actions: [{ what: "Opened a tab" }] });
      expect((await store.find<{ actions: unknown }>("bodi_feedback", { user_id: a.id }))[0].actions).toEqual([{ what: "Opened a tab" }]);
      await store.deleteUser(a.id);
      expect(await store.find("bodi_tasks", { user_id: a.id })).toEqual([]);
      expect(await store.find("bodi_tasks", { user_id: b.id })).toHaveLength(1);
    });

    it("keeps plans, agents and busy times, and drops them with the person", async () => {
      const make = () => store.createUser({ name: null, terms_version: "t", terms_accepted_at: at(0) });
      const [a, b] = [await make(), await make()], agent = randomUUID(), item = randomUUID(), ref = `sub_${uniq()}`;
      for (const u of [a, b]) await store.add("bodi_plans", { id: u.id, plan: "pro", status: "active", billing: "month", customer: "cus", reference: `${ref}${u.id}`, renews_at: at(MIN), ending: false, updated_at: at(0) });
      expect(await store.change("bodi_plans", { id: a.id, ending: false }, { ending: true })).toHaveLength(1);
      expect(await store.change("bodi_plans", { id: a.id, ending: false }, { ending: true })).toHaveLength(0);
      const client = await store.add<{ redirect_uris: string[] }>("bodi_agent_clients", { id: randomUUID(), name: "Claude", redirect_uris: ["https://a.example/x"], created_at: at(0) });
      expect(client!.redirect_uris).toEqual(["https://a.example/x"]);
      await store.add("bodi_busy", { id: a.id, spans: [[1, 2]], timezone: "Europe/London", updated_at: at(0) });
      await store.change("bodi_busy", { id: a.id }, { spans: [[3, 4], [5, 6]] });
      expect((await store.find<{ spans: unknown }>("bodi_busy", { id: a.id }))[0].spans).toEqual([[3, 4], [5, 6]]);
      await store.add("bodi_agents", { id: agent, user_id: a.id, client_id: "c", name: "Claude", host: "a.example", auto: false, created_at: at(0) });
      await store.add("bodi_agent_items", { id: item, user_id: a.id, agent_id: agent, kind: "task", text: "Write", minutes: 25, at: null, due: null, state: "waiting", seen: false, created_at: at(0) });
      await store.deleteUser(a.id);
      for (const [table, match] of [["bodi_plans", { id: a.id }], ["bodi_busy", { id: a.id }], ["bodi_agents", { user_id: a.id }], ["bodi_agent_items", { user_id: a.id }]] as const) expect(await store.find(table, match)).toEqual([]);
      expect(await store.find("bodi_plans", { id: b.id })).toHaveLength(1);
    });

    it("uses a pairing code once, and only before it expires", async () => {
      const s = await newSession(store);
      const now = at(0);
      expect((await store.consumePairing(s.pairing_hash!, now))?.id).toBe(s.id);
      expect(await store.consumePairing(s.pairing_hash!, now)).toBeNull();
      await store.rotatePairing(s.id, `pair-${uniq()}-new`, at(-MIN));
      const rotated = await store.sessionById(s.id);
      expect(rotated?.pairing_used_at).toBeNull();
      expect(await store.consumePairing(rotated!.pairing_hash!, now)).toBeNull();
    });

    it("updates sessions unless they already have the excluded status", async () => {
      const s = await newSession(store);
      expect((await store.updateSession(s.id, { status: "break" }, "completed"))?.status).toBe("break");
      expect((await store.updateSession(s.id, { status: "completed" }))?.status).toBe("completed");
      expect(await store.updateSession(s.id, { status: "stopped" }, "completed")).toBeNull();
      expect(await store.updateSession(randomUUID(), { status: "stopped" })).toBeNull();
    });

    it("keeps a newer timer when completing an older deadline", async () => {
      const old = await newSession(store);
      const current = (await store.updateSession(old.id, { ends_at: at(60 * MIN) }))!;
      expect(await store.updateSession(old.id, { status: "completed" }, undefined, old)).toBeNull();
      expect((await store.updateSession(current.id, { status: "completed" }, undefined, current))?.status).toBe("completed");
      expect(await store.updateSession(current.id, { status: "completed" }, undefined, current)).toBeNull();
    });

    it("counts AI calls up to the daily cap, then refuses", async () => {
      expect(await store.claimAiCall(0)).toBe(false);
      expect(await store.claimAiCall(2)).toBe(true);
      expect(await store.claimAiCall(2)).toBe(true);
      expect(await store.claimAiCall(2)).toBe(false);
      expect(await store.claimAiCall(3)).toBe(true); // a raised cap applies straight away
    });

    it("pairs and revokes the extension", async () => {
      const s = await newSession(store);
      const token = `tok-${uniq()}`;
      const ext = await store.insertConnection({ session_id: s.id, device: "extension", token_hash: token, last_seen_at: at(0) });
      expect(ext).toMatchObject({ device: "extension", revoked_at: null });
      expect((await store.connectionByTokenHash(token))?.id).toBe(ext.id);
      const seen = at(MIN);
      await store.updateConnection(ext.id, { last_seen_at: seen });
      expect((await store.listConnections(s.id))[0].last_seen_at).toBe(seen);
      await store.revokeExtensions(s.id, at(0));
      expect(await store.connectionByTokenHash(token)).toBeNull();
    });

    it("stores events once each and reads them back in order", async () => {
      const s = await newSession(store);
      const e1 = randomUUID();
      expect(await store.insertEvent({ session_id: s.id, event_id: e1, type: "focus_started", data: { minutes: 30 }, occurred_at: at(-3 * MIN) })).toBe(true);
      expect(await store.insertEvent({ session_id: s.id, event_id: e1, type: "focus_started", data: {}, occurred_at: at(0) })).toBe(false);
      await store.insertEvent({ session_id: s.id, event_id: randomUUID(), type: "distraction", data: { kind: "phone" }, occurred_at: at(-2 * MIN) });
      await store.insertEvent({ session_id: s.id, event_id: randomUUID(), type: "focus_completed", data: {}, occurred_at: at(-MIN) });
      expect(await store.hasEvent(s.id, e1)).toBe(true);
      expect(await store.hasEvent(s.id, randomUUID())).toBe(false);
      const listed = await store.listEvents(s.id, 10);
      expect(listed).toHaveLength(3);
      expect(listed.find((e) => e.event_id === e1)?.data).toEqual({ minutes: 30 });

      const picked = await store.eventsForSessions([s.id], ["focus_started", "focus_completed"], at(-10 * MIN), 10);
      expect(picked.map((e) => e.type)).toEqual(["focus_started", "focus_completed"]);
      const newest = await store.eventsForSessions([s.id], ["focus_started", "distraction", "focus_completed"], at(-10 * MIN), 2);
      expect(newest.map((e) => e.type)).toEqual(["distraction", "focus_completed"]);
      expect(await store.eventsForSessions([], ["focus_started"], at(-10 * MIN), 10)).toEqual([]);
    });

    it("queues and acknowledges commands", async () => {
      const s = await newSession(store);
      const cmd = await store.insertCommand({ session_id: s.id, type: "start_focus", payload: { minutes: 25 }, source: "web", expires_at: at(5 * MIN) });
      expect(cmd).toMatchObject({ status: "pending", payload: { minutes: 25 }, acked_at: null, error: null });
      expect((await store.pendingCommands(s.id, at(0))).map((c) => c.id)).toContain(cmd.id);
      expect((await store.getCommand(s.id, cmd.id))?.type).toBe("start_focus");
      expect(await store.getCommand(s.id, "nope")).toBeNull();
      expect((await store.ackCommand(s.id, cmd.id, "executed", null, at(0)))?.status).toBe("executed");
      expect(await store.ackCommand(s.id, cmd.id, "failed", "late", at(0))).toBeNull();
    });

    it("keeps the latest AI result per flow", async () => {
      await store.recordAiHealth("agent", "groq:ok");
      await store.recordAiHealth("agent", "groq:timed out");
      const hits = await store.lastAiHealth();
      expect(hits?.filter((h) => h.flow === "agent").map((h) => h.result)).toEqual(["groq:timed out"]);
    });

    it("runs workspaces and logins, and deletes everything for a user", async () => {
      const user = await store.createUser({ name: null, terms_version: "2026-12", terms_accepted_at: at(0) });
      expect(user).toMatchObject({ name: null, onboarded_at: null, current_session_id: null });
      const token = `login-${uniq()}`;
      await store.createLogin(token, user.id, at(MIN));
      expect((await store.userByLogin(token, at(0)))?.id).toBe(user.id);
      expect(await store.userByLogin(token, at(2 * MIN))).toBeNull();
      await store.extendLogin(token, at(60 * MIN));
      expect((await store.userByLogin(token, at(2 * MIN)))?.id).toBe(user.id);

      const s = await newSession(store, { user_id: user.id });
      await store.updateUser(user.id, { name: "Sam", onboarded_at: at(0), current_session_id: s.id });
      expect(await store.userById(user.id)).toMatchObject({ name: "Sam", current_session_id: s.id });
      expect(await store.sessionIdsForUser(user.id)).toEqual([s.id]);
      expect(await store.personalityForSession(s.id)).toBeNull();
      await store.updateUser(user.id, { personality: "Hype coach" });
      expect(await store.personalityForSession(s.id)).toBe("Hype coach");
      expect(await store.personalityForSession(randomUUID())).toBeNull();
      await store.insertEvent({ session_id: s.id, event_id: randomUUID(), type: "focus_started", data: {}, occurred_at: at(0) });

      await store.deleteUser(user.id);
      expect(await store.userById(user.id)).toBeNull();
      expect(await store.sessionById(s.id)).toBeNull();
      expect(await store.listEvents(s.id, 10)).toEqual([]);
      expect(await store.userByLogin(token, at(0))).toBeNull();

      const other = await store.createUser({ name: "Lee", terms_version: "2026-12", terms_accepted_at: at(0) });
      const login = `login-${uniq()}`;
      await store.createLogin(login, other.id, at(MIN));
      await store.deleteLogin(login);
      expect(await store.userByLogin(login, at(0))).toBeNull();
    });

    it("keeps challenges private, ranks completed timers, and makes repeated joins safe", async () => {
      const user = (name: string) => store.createUser({ name, terms_version: "2026-12", terms_accepted_at: at(0) });
      const [owner, friend, stranger] = await Promise.all([user("Sam"), user("Lee"), user("Jo")]);
      const code = randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase();
      const id = await store.createChallenge(owner.id, "Study crew", code);
      expect(await store.createChallenge(stranger.id, "Other crew", code)).toBeNull();
      expect(await store.joinChallenge(stranger.id, "XXXXXXXXXXXX")).toBeNull();
      expect(await store.listChallenges(stranger.id)).toEqual([]);
      expect(await Promise.all([store.joinChallenge(friend.id, code), store.joinChallenge(friend.id, code)])).toEqual([id, id]);

      const s = await newSession(store, { user_id: friend.id });
      await store.updateUser(friend.id, { current_session_id: s.id });
      expect((await store.listChallenges(owner.id))[0].members).toContainEqual({
        id: friend.id, name: "Lee", focusing: true, lockIns: 0, joinedAt: expect.any(String),
      });

      const started = at(-MIN);
      const finished = at(0);
      await store.updateSession(s.id, { started_at: started, ends_at: finished });
      expect((await store.listChallenges(owner.id))[0].members[0]).toMatchObject({ id: friend.id, focusing: false, lockIns: 1 });
      for (const deadline of [at(-MIN), finished, finished]) {
        await store.insertEvent({
          session_id: s.id, event_id: randomUUID(), type: "session_completed",
          occurred_at: at(0), data: { lockinStartedAt: deadline === finished ? started : at(-2 * MIN), lockinFinishedAt: deadline, task: "Private notes" },
        });
      }
      await store.updateSession(s.id, { status: "completed" });
      expect(await store.listChallenges(owner.id)).toEqual([{
        id, inviteCode: code, name: "Study crew", members: [
          { id: friend.id, name: "Lee", focusing: false, lockIns: 1, joinedAt: expect.any(String) },
          { id: owner.id, name: "Sam", focusing: false, lockIns: 0, joinedAt: expect.any(String) },
        ],
      }]);
      expect(await store.joinChallenge(friend.id, code)).toBe(id);
      expect((await store.listChallenges(friend.id))[0].members[0].lockIns).toBe(1);
      await store.deleteUser(friend.id);
      expect((await store.listChallenges(owner.id))[0].members).toHaveLength(1);
      await store.deleteUser(owner.id);
      expect(await store.joinChallenge(stranger.id, code)).toBeNull();
    });
  });
}

storeContract("in-memory", async () => new MemStore());
storeContract("postgres", async () => {
  const pg = new PGlite();
  await pg.exec(SCHEMA);
  await pg.exec(SCHEMA); // rerunning the schema is safe
  return new PgStore(pg);
});

describe("postgres store details", () => {
  it("refuses columns a table does not have", async () => {
    const pg = new PGlite();
    await pg.exec(SCHEMA);
    const store = new PgStore(pg);
    const s = await newSession(store);
    await expect(store.updateSession(s.id, { nope: 1 } as never)).rejects.toThrow("sessions has no column nope");
  });
});

describe("DATABASE_URL settings", () => {
  const remote = "postgres://bodi:secret@203.0.113.7:5432/bodi";

  it("requires verified TLS for remote servers, even if the URL asks for less", () => {
    const cfg = pgPoolConfig(`${remote}?sslmode=disable`, {});
    expect(cfg.ssl).toEqual({ rejectUnauthorized: true });
    expect(cfg.connectionString).not.toContain("sslmode");
    // pg must not re-read ssl settings from the URL and override ours.
    const client = new Client(cfg) as unknown as { connectionParameters: { ssl: unknown } };
    expect(client.connectionParameters.ssl).toEqual({ rejectUnauthorized: true });
  });

  it("trusts a provided CA certificate, including one pasted with \\n escapes", () => {
    const cfg = pgPoolConfig(remote, { DATABASE_CA_CERT: "-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----" });
    expect(cfg.ssl).toEqual({ rejectUnauthorized: true, ca: "-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----" });
  });

  it("allows plain connections only to localhost", () => {
    expect(pgPoolConfig("postgres://bodi@localhost:5432/bodi", {}).ssl).toBe(false);
    expect(pgPoolConfig("postgresql://bodi@127.0.0.1/bodi", {}).ssl).toBe(false);
  });

  it("keeps the pool small for serverless", () => {
    expect(pgPoolConfig(remote, {}).max).toBe(1);
    expect(pgPoolConfig(remote, { DATABASE_POOL_MAX: "3" }).max).toBe(3);
    expect(pgPoolConfig(remote, { DATABASE_POOL_MAX: "500" }).max).toBe(10);
    expect(pgPoolConfig(remote, { DATABASE_POOL_MAX: "zero" }).max).toBe(1);
  });

  it("rejects URLs that are not postgres", () => {
    expect(() => pgPoolConfig("mysql://x@y/z", {})).toThrow("postgres://");
    expect(() => pgPoolConfig("not a url", {})).toThrow("not a valid");
  });
});
