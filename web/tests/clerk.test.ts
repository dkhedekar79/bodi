// Accounts: a Clerk session token opens the workspace that belongs to it. Tokens here are signed with a key
// made for the test and checked by Clerk's real library, so nothing goes over the network.
import { createSign, generateKeyPairSync } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import * as clerk from "@/lib/clerk";
import { db } from "@/lib/db";
import * as account from "@/app/api/account/route";
import * as me from "@/app/api/me/route";
import { POST as start } from "@/app/api/start/route";

const HOST = "bodi.test", ORIGIN = `https://${HOST}`;
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
function token(sub: string, patch: Record<string, unknown> = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64({ alg: "RS256", typ: "JWT", kid: "test", cat: "cl_B7d4PD111AAA" })}.${b64({
    iss: "https://bodi.clerk.accounts.dev", sub, sid: "sess_1", azp: ORIGIN, iat: now - 5, nbf: now - 5, exp: now + 60, v: 2, sts: "active", ...patch })}`;
  return `${head}.${createSign("RSA-SHA256").update(head).sign(key, "base64url")}`;
}
let ip = 0;
function req(path: string, method: string, { body, cookie, auth, origin = ORIGIN }: { body?: unknown; cookie?: string; auth?: string; origin?: string } = {}) {
  const headers: Record<string, string> = { host: HOST, "x-forwarded-for": `203.0.113.${++ip % 250}` };
  if (cookie) headers.cookie = cookie;
  if (auth) headers.authorization = `Bearer ${auth}`;
  if (method !== "GET") { headers.origin = origin; headers["content-type"] = "application/json"; }
  return new Request(`${ORIGIN}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const cookiesOf = (res: Response) => res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const enter = (auth: string | undefined, body = {}, cookie = "", origin = ORIGIN) => account.POST(req("/api/account", "POST", { body, cookie, auth, origin }));
const signUp = async (sub: string) => { const r = await enter(token(sub), { acceptTerms: true, name: "Sam" }); expect(r.status).toBe(201); return { cookie: cookiesOf(r), user: (await r.json()).user }; };
const whoami = (cookie: string) => me.GET(req("/api/me", "GET", { cookie }));

async function guest() {
  vi.stubEnv("CLERK_SECRET_KEY", "");
  const res = await start(req("/api/start", "POST", { body: { acceptTerms: true, name: "Guest" } }));
  vi.stubEnv("CLERK_SECRET_KEY", "sk_test_x");
  expect(res.status).toBe(201);
  return { cookie: cookiesOf(res), user: (await res.json()).user };
}

beforeAll(() => {
  for (const k of ["DATABASE_URL", "SUPABASE_URL"]) vi.stubEnv(k, "");
  vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", `pk_test_${Buffer.from("bodi.clerk.accounts.dev$").toString("base64")}`);
  vi.stubEnv("CLERK_SECRET_KEY", "sk_test_x");
  vi.stubEnv("CLERK_JWT_KEY", publicKey.export({ type: "spki", format: "pem" }).toString());
});
afterAll(() => { vi.unstubAllEnvs(); });

describe("accounts", () => {
  it("asks for the Terms, then opens the same workspace from any browser", async () => {
    const first = await enter(token("user_a"));
    expect(first.status).toBe(409);
    expect((await first.json()).error).toBe("terms_required");
    const a = await signUp("user_a");
    expect(a.user).toMatchObject({ name: "Sam", account: true });
    const elsewhere = await enter(token("user_a"));
    expect(elsewhere.status).toBe(200);
    expect((await elsewhere.json()).user.id).toBe(a.user.id);
    expect((await (await whoami(cookiesOf(elsewhere))).json()).user.id).toBe(a.user.id);
  });

  it("keeps a browser's existing workspace and saves it to the new account", async () => {
    const g = await guest();
    expect(g.user.account).toBe(false);
    const res = await enter(token("user_b"), {}, g.cookie);
    expect((await res.json()).user).toMatchObject({ id: g.user.id, name: "Guest", account: true });
    expect((await whoami(g.cookie)).status).toBe(401); // the old browser-only login is gone
    expect((await whoami(cookiesOf(res))).status).toBe(200);
  });

  it("never hands one account's workspace to another", async () => {
    const c = await signUp("user_c");
    // Someone else logs in on the same browser while user_c's cookie is still there.
    const other = await enter(token("user_d"), { acceptTerms: true }, c.cookie);
    expect((await other.json()).user.id).not.toBe(c.user.id);
    expect((await db().userByClerkId("user_c"))?.id).toBe(c.user.id);
  });

  it("makes one workspace when two tabs finish at once", async () => {
    const both = await Promise.all([1, 2].map(() => enter(token("user_e"), { acceptTerms: true })));
    const ids = await Promise.all(both.map(async (r) => (await r.json()).user.id));
    expect(ids[0]).toBe(ids[1]);
  });

  it("refuses missing, forged, expired and borrowed tokens", async () => {
    const past = Math.floor(Date.now() / 1000) - 600;
    const forged = token("user_a", {}, generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey);
    for (const bad of [undefined, "nonsense", forged, token("user_a", { exp: past, iat: past - 60, nbf: past - 60 }), token("user_a", { azp: "https://evil.test" })]) {
      expect((await enter(bad)).status).toBe(401);
    }
    const g = await guest();
    expect((await enter(token("user_f", { azp: "https://evil.test" }), {}, g.cookie, "https://evil.test")).status).toBe(403);
    expect((await db().userById(g.user.id))?.clerk_user_id).toBeFalsy();
  });

  it("doesn't start browser-only workspaces any more", async () => {
    const res = await start(req("/api/start", "POST", { body: { acceptTerms: true } }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe("account_required");
  });

  it("logs out, only when asked by this site", async () => {
    const { cookie } = await signUp("user_g");
    expect((await account.DELETE(req("/api/account", "DELETE", { cookie, origin: "https://evil.test" }))).status).toBe(403);
    expect((await whoami(cookie)).status).toBe(200);
    expect((await account.DELETE(req("/api/account", "DELETE", { cookie }))).status).toBe(200);
    expect((await whoami(cookie)).status).toBe(401);
  });

  it("deletes the Clerk account along with the data", async () => {
    const gone = vi.spyOn(clerk, "deleteClerkUser").mockResolvedValue(undefined);
    const { cookie } = await signUp("user_h");
    expect((await me.DELETE(req("/api/me", "DELETE", { cookie, body: { confirm: "delete" } }))).status).toBe(200);
    expect(gone).toHaveBeenCalledWith("user_h");
    expect(await db().userByClerkId("user_h")).toBeNull();
  });
});
