import { createHash, randomBytes } from "crypto";
import { afterEach, expect, it, vi } from "vitest";
import * as agents from "@/app/api/agents/route";
import * as authorize from "@/app/api/oauth/authorize/route";
import { POST as register } from "@/app/api/oauth/register/route";
import { POST as token } from "@/app/api/oauth/token/route";
import { POST as revoke } from "@/app/api/oauth/revoke/route";
import { GET as mcpGet, POST as mcp } from "@/app/api/mcp/route";
import { GET as resource } from "@/app/.well-known/oauth-protected-resource/route";
import { GET as server } from "@/app/.well-known/oauth-authorization-server/route";
import { POST as start } from "@/app/api/start/route";
import * as tasks from "@/app/api/tasks/route";
import { cleanRedirect, findClient, isDocumentId, isPublicAddress, redirectAllowed } from "@/lib/agent-oauth";
import { mergeSpans } from "@/lib/agents";

const host = "bodi.test", site = `http://${host}`, BACK = "https://agent.example/callback";
const req = (path: string, { cookie = "", body, headers = {} }: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {}) => new Request(`${site}/${path}`, {
  method: body === undefined ? "GET" : "POST", headers: { host, cookie, ...(cookie && { origin: site }), "content-type": "application/json", ...headers }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
});
const person = async () => (await start(req("api/start", { cookie: "x=1", body: { name: "Sam", acceptTerms: true } }))).headers.getSetCookie()[0].split(";")[0];
const form = (o: Record<string, string>) => new Request(`${site}/api/oauth/token`, { method: "POST", headers: { host }, body: new URLSearchParams(o) });
const mine = async (cookie: string) => (await agents.GET(req("api/agents", { cookie }))).json();
const decide = async (cookie: string, body: Record<string, unknown>) => { const r = await agents.POST(req("api/agents", { cookie, body })); return { status: r.status, body: await r.json() }; };
const list = async (cookie: string) => (await (await tasks.GET(req("api/tasks", { cookie }))).json()).tasks as { id: string; task: string }[];

async function connect(cookie: string, name = "Claude") {
  const { client_id } = await (await register(req("api/oauth/register", { body: { client_name: name, redirect_uris: [BACK] } }))).json();
  const verifier = randomBytes(32).toString("base64url");
  const query = new URLSearchParams({ client_id, redirect_uri: BACK, response_type: "code", state: "s1", code_challenge_method: "S256", code_challenge: createHash("sha256").update(verifier).digest("base64url"), resource: `${site}/api/mcp` }).toString();
  const asked = await (await authorize.GET(req(`api/oauth/authorize?${query}`, { cookie }))).json();
  const to = new URL((await (await authorize.POST(req("api/oauth/authorize", { cookie, body: { query, allow: true } }))).json()).to);
  const swap = { grant_type: "authorization_code", code: to.searchParams.get("code")!, client_id, redirect_uri: BACK, code_verifier: verifier };
  return { client_id, asked, to, swap, query };
}
const keysFor = async (cookie: string) => { const c = await connect(cookie); return { ...c, keys: await (await token(form(c.swap))).json() as { access_token: string; refresh_token: string } }; };
async function say(access: string, method: string, params: Record<string, unknown> = {}, over: Record<string, string> = {}) {
  const r = await mcp(req("api/mcp", { headers: { authorization: `Bearer ${access}`, "mcp-protocol-version": "2026-07-28", "mcp-method": method, ...(params.name ? { "mcp-name": String(params.name) } : {}), ...over },
    body: { jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } } } }));
  return { status: r.status, body: await r.json() };
}
const tool = async (access: string, name: string, args: Record<string, unknown> = {}) => (await say(access, "tools/call", { name, arguments: args })).body.result;
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("tells an app where to ask, then connects it only after a yes", async () => {
  const no = await mcp(req("api/mcp", { body: { jsonrpc: "2.0", id: 1, method: "tools/list" } }));
  expect(no.status).toBe(401);
  expect(no.headers.get("www-authenticate")).toContain(`resource_metadata="${site}/.well-known/oauth-protected-resource/api/mcp"`);
  expect(await (await resource(req(".well-known/oauth-protected-resource"))).json()).toMatchObject({ resource: `${site}/api/mcp`, authorization_servers: [site] });
  expect(await (await server(req(".well-known/oauth-authorization-server"))).json()).toMatchObject({ issuer: site, code_challenge_methods_supported: ["S256"], authorization_response_iss_parameter_supported: true });
  const cookie = await person(), c = await connect(cookie);
  expect(c.asked).toEqual({ name: "Claude", host: "agent.example" });
  expect([c.to.origin, c.to.searchParams.get("state"), c.to.searchParams.get("iss")]).toEqual(["https://agent.example", "s1", site]);
  expect((await token(form({ ...c.swap, code_verifier: "x".repeat(43) }))).status).toBe(400);
  expect((await token(form({ ...c.swap, redirect_uri: "https://other.example/" }))).status).toBe(400);
  expect((await token(form(c.swap))).status).toBe(200);
  expect((await token(form(c.swap))).status).toBe(400); // a code works once
  const refused = await (await authorize.POST(req("api/oauth/authorize", { cookie, body: { query: c.query, allow: false } }))).json();
  expect(new URL(refused.to).searchParams.get("error")).toBe("access_denied");
  // nobody else's site may answer for you, and a changed address goes nowhere
  expect((await authorize.POST(req("api/oauth/authorize", { cookie, body: { query: c.query, allow: true }, headers: { origin: "https://evil.example" } }))).status).toBe(403);
  expect((await authorize.GET(req(`api/oauth/authorize?${c.query.replace("agent.example", "evil.example")}`, { cookie }))).status).toBe(400);
  expect((await authorize.GET(req(`api/oauth/authorize?${c.query.replace("S256", "plain")}`, { cookie }))).status).toBe(400);
});

it("keeps suggestions waiting until the person decides, and lets them undo", async () => {
  const cookie = await person(), { keys: { access_token: a } } = await keysFor(cookie);
  const sent = await tool(a, "suggest_tasks", { tasks: [{ task: "Read the draft", minutes: 20 }, { task: "Send it", at: "2027-01-04T10:00:00+02:00", due: "2027-01-05" }] });
  expect(sent.structuredContent).toMatchObject({ count: 2, status: "waiting" });
  await tool(a, "leave_note", { note: "The draft is\nready" });
  expect(await list(cookie)).toEqual([]);
  const { agents: [agent], items } = await mine(cookie);
  expect(agent).toMatchObject({ name: "Claude", host: "agent.example", auto: false });
  expect(items.map((i: { text: string }) => i.text).sort()).toEqual(["Read the draft", "Send it", "The draft is ready"]);
  const steps = items.filter((i: { kind: string }) => i.kind === "task").map((i: { id: string }) => i.id);
  await decide(cookie, { action: "add", ids: steps }); await decide(cookie, { action: "add", ids: steps });
  expect((await list(cookie)).map((t) => t.task)).toEqual(["Read the draft", "Send it"]);
  await decide(cookie, { action: "back", ids: [steps[0]] });
  expect((await list(cookie)).map((t) => t.task)).toEqual(["Read the draft"]);
  await decide(cookie, { action: "dismiss", ids: [steps[0]] });
  expect((await tool(a, "read_plan")).structuredContent.yourSuggestions).toEqual([{ task: "Send it", answer: "no thanks" }, { task: "Read the draft", answer: "added" }]);
  // let straight in
  await decide(cookie, { action: "auto", id: agent.id, auto: true });
  expect((await tool(a, "suggest_tasks", { tasks: [{ task: "Book the room" }] })).structuredContent.status).toBe("added");
  expect(await list(cookie)).toHaveLength(2);
  // someone else can touch none of it
  const other = await person();
  await decide(other, { action: "auto", id: agent.id, auto: false }); await decide(other, { action: "disconnect", id: agent.id }); await decide(other, { action: "dismiss", ids: steps });
  expect((await mine(cookie)).agents[0].auto).toBe(true);
  expect(await list(cookie)).toHaveLength(2);
});

it("shows busy times and never what they are", async () => {
  const cookie = await person(), { keys: { access_token: a } } = await keysFor(cookie), t = Date.now() + 3600_000;
  expect((await decide(cookie, { action: "busy", spans: [[t, t + 1800_000], [t + 600_000, t + 3600_000]], timezone: "Europe/London" })).status).toBe(200);
  expect((await decide(cookie, { action: "busy", spans: [{ title: "Dentist", start: t }], timezone: "Europe/London" })).status).toBe(400);
  const out = (await tool(a, "when_busy")).structuredContent;
  expect(out).toMatchObject({ timezone: "Europe/London", calendarIncluded: true, focusingUntil: null, busy: [{ start: new Date(t).toISOString(), end: new Date(t + 3600_000).toISOString() }] });
  const stranger = await person();
  await decide(stranger, { action: "busy", spans: [[t, t + 1]], timezone: "UTC" }); // no agent, so nothing is kept
  const later = await keysFor(stranger);
  expect((await tool(later.keys.access_token, "when_busy")).structuredContent.calendarIncluded).toBe(false);
  expect(mergeSpans([[5, 9], [1, 3], [2, 4]], 2, 8)).toEqual([[2, 4], [5, 8]]);
});

it("refuses vague times, silly lengths and floods", async () => {
  const cookie = await person(), { keys: { access_token: a } } = await keysFor(cookie);
  expect((await tool(a, "suggest_tasks", { tasks: [{ task: "x", at: "2027-01-04T10:00" }] })).isError).toBe(true);
  expect((await tool(a, "suggest_tasks", { tasks: [{ task: "x", minutes: 400 }] })).isError).toBe(true);
  expect((await tool(a, "leave_note", { note: "x".repeat(501) })).isError).toBe(true);
  const ten = { tasks: Array.from({ length: 10 }, (_, i) => ({ task: `Step ${i}` })) };
  for (const _ of [1, 2, 3]) expect((await tool(a, "suggest_tasks", ten)).isError).toBe(false);
  expect((await tool(a, "suggest_tasks", { tasks: [{ task: "One more" }] })).isError).toBe(true);
});

it("changes keys on every refresh and shuts out a copied one", async () => {
  const cookie = await person(), { keys, client_id } = await keysFor(cookie);
  const next = await (await token(form({ grant_type: "refresh_token", refresh_token: keys.refresh_token, client_id }))).json();
  expect((await say(keys.access_token, "tools/list")).status).toBe(401);
  expect((await say(next.access_token, "tools/list")).status).toBe(200);
  expect((await token(form({ grant_type: "refresh_token", refresh_token: next.refresh_token, client_id: "other" }))).status).toBe(400);
  expect((await token(form({ grant_type: "refresh_token", refresh_token: keys.refresh_token, client_id }))).status).toBe(400);
  expect((await mine(cookie)).agents).toHaveLength(1);
  vi.useFakeTimers({ now: Date.now() + 5 * 60_000, toFake: ["Date"] });
  await token(form({ grant_type: "refresh_token", refresh_token: keys.refresh_token, client_id }));
  expect((await mine(cookie)).agents).toEqual([]);
  vi.useRealTimers();
  const again = await keysFor(cookie);
  await revoke(new Request(`${site}/api/oauth/revoke`, { method: "POST", body: new URLSearchParams({ token: again.keys.refresh_token }) }));
  expect((await say(again.keys.access_token, "tools/list")).status).toBe(401);
  const last = await keysFor(cookie);
  await decide(cookie, { action: "disconnect", id: (await mine(cookie)).agents[0].id });
  expect((await say(last.keys.access_token, "tools/list")).status).toBe(401);
});

it("speaks both the new protocol and the old one", async () => {
  const { keys: { access_token: a } } = await keysFor(await person());
  const found = await say(a, "server/discover");
  expect(found.body.result).toMatchObject({ resultType: "complete", supportedVersions: expect.arrayContaining(["2026-07-28"]), cacheScope: "public" });
  expect((await say(a, "tools/list")).body.result.tools.map((t: { name: string }) => t.name)).toEqual(["when_busy", "read_plan", "suggest_tasks", "leave_note"]);
  expect(await say(a, "tools/list", {}, { "mcp-method": "tools/call" })).toMatchObject({ status: 400, body: { error: { code: -32020 } } });
  expect(await say(a, "resources/list")).toMatchObject({ status: 404, body: { error: { code: -32601 } } });
  const raw = async (body: unknown, headers = {}) => mcp(req("api/mcp", { headers: { authorization: `Bearer ${a}`, ...headers }, body }));
  const old = await (await raw({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18" } })).json();
  expect(old.result).toMatchObject({ protocolVersion: "2025-06-18", serverInfo: { name: "bodi" } });
  expect(old.result.resultType).toBeUndefined();
  expect((await raw({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
  expect((await (await raw({ jsonrpc: "2.0", id: 2, method: "tools/list" }, { "mcp-protocol-version": "2025-06-18" })).json()).result.tools).toHaveLength(4);
  const early = await raw({ jsonrpc: "2.0", id: 3, method: "tools/list", params: { _meta: { "io.modelcontextprotocol/protocolVersion": "2099-01-01" } } });
  expect([early.status, (await early.json()).error.code]).toEqual([400, -32022]);
  expect((await raw("{oops")).status).toBe(400);
  expect((await raw({ jsonrpc: "2.0", id: 4, method: "ping" }, { origin: "https://evil.example" })).status).toBe(403);
  expect((await mcpGet()).status).toBe(405);
});

it("gives Free one agent", async () => {
  vi.stubEnv("BODI_LAUNCH", "2020-01-01");
  const cookie = await person();
  await keysFor(cookie); await keysFor(cookie);
  vi.useFakeTimers({ now: Date.now() + 8 * 86400_000, toFake: ["Date"] });
  const { client_id } = await (await register(req("api/oauth/register", { body: { client_name: "Third", redirect_uris: [BACK] } }))).json();
  const q = new URLSearchParams({ client_id, response_type: "code", code_challenge_method: "S256", code_challenge: "x".repeat(43) });
  expect(await (await authorize.GET(req(`api/oauth/authorize?${q}`, { cookie }))).json()).toMatchObject({ error: "agent_limit" });
});

it("reads an app's own page about itself, and trusts it only for that address", async () => {
  const id = "https://agent.example/client.json", doc = { client_id: id, client_name: "Agent \u202eX", redirect_uris: [BACK, "javascript:alert(1)"] };
  expect(await findClient(id, async () => doc)).toEqual({ id, name: "Agent X", redirects: [BACK] });
  expect(await findClient(id, async () => ({ ...doc, client_id: "https://agent.example/other.json" }))).toBeNull();
  expect(await findClient(id, async () => { throw new Error("down"); })).toBeNull();
  for (const bad of ["http://agent.example/c", "https://agent.example/", "https://10.0.0.1/c", "https://[::1]/c", "https://localhost/c", "https://agent.example:8443/c", "https://u@agent.example/c"]) expect(isDocumentId(bad)).toBe(false);
  for (const bad of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "172.20.0.1", "192.168.1.1", "100.64.0.1", "::1", "::ffff:10.0.0.1", "fd00::1", "fe80::1", "2002:a00:1::", "0.0.0.0"]) expect(isPublicAddress(bad)).toBe(false);
  for (const good of ["93.184.216.34", "2606:4700::1111"]) expect(isPublicAddress(good)).toBe(true);
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "http://agent.example/", "https://a@b.example/", "https://b.example/#x", "not a url"]) expect(cleanRedirect(bad)).toBeNull();
  expect(cleanRedirect("cursor://anysphere.cursor/callback")).toBeTruthy();
  expect(redirectAllowed("http://127.0.0.1:5123/cb", ["http://127.0.0.1/cb"])).toBe(true);
  expect(redirectAllowed("http://127.0.0.1:5123/other", ["http://127.0.0.1/cb"])).toBe(false);
  expect(redirectAllowed("https://agent.example:444/callback", [BACK])).toBe(false);
});
