import "server-only";
// Letting an agent in, the way the Model Context Protocol asks for: OAuth 2.1 with PKCE. Apps introduce themselves with a web page
// about them (a Client ID Metadata Document) or, for older ones, by registering first.
import { createHash } from "crypto";
import { lookup } from "dns/promises";
import { request } from "https";
import { BlockList, isIP, type LookupFunction } from "net";
import { safeEqual } from "./auth";
import { isUuid } from "./core-ids";
import { db } from "./db";
import { HttpError } from "./http";
import type { Grant } from "./agents";

export const SCOPE = "plan";
export const siteOrigin = (req: Request) => {
  const host = (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim();
  return `${process.env.NODE_ENV === "production" ? "https" : new URL(req.url).protocol.slice(0, -1)}://${host}`;
};
export const mcpAddress = (origin: string) => `${origin}/api/mcp`;

export const resourceMetadata = (origin: string) => ({
  resource: mcpAddress(origin), authorization_servers: [origin], scopes_supported: [SCOPE], bearer_methods_supported: ["header"], resource_name: "Bodi",
});
export const serverMetadata = (origin: string) => ({
  issuer: origin, authorization_endpoint: `${origin}/connect`, token_endpoint: `${origin}/api/oauth/token`,
  registration_endpoint: `${origin}/api/oauth/register`, revocation_endpoint: `${origin}/api/oauth/revoke`,
  response_types_supported: ["code"], response_modes_supported: ["query"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
  token_endpoint_auth_methods_supported: ["none"], revocation_endpoint_auth_methods_supported: ["none"], scopes_supported: [SCOPE],
  client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true,
});

// ---------- where an app may be sent back to ----------
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/;
const NEVER = /^(javascript|data|vbscript|file|blob|about|filesystem|view-source|ws|wss|ftp|chrome|chrome-extension):$/;
export function cleanRedirect(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500 || /[\s\u0000-\u001f]/.test(v)) return null;
  let u: URL;
  try { u = new URL(v); } catch { return null; }
  if (u.hash || u.username || u.password || NEVER.test(u.protocol)) return null;
  if (u.protocol === "http:") return LOOPBACK.test(u.hostname) ? v : null;
  return u.protocol === "https:" || /^[a-z][a-z0-9+.-]{2,40}:$/.test(u.protocol) ? v : null;
}
/** Exact, except that an app on this computer may use whichever port is free. */
export function redirectAllowed(asked: string, registered: string[]): boolean {
  if (registered.includes(asked)) return true;
  const plain = (s: string) => { try { const u = new URL(s); if (u.protocol !== "http:" || !LOOPBACK.test(u.hostname)) return null; u.port = ""; return u.href; } catch { return null; } };
  const a = plain(asked);
  return a !== null && registered.some((r) => plain(r) === a);
}
/** Who the person is really sending things to, in words. */
export function hostOf(redirect: string): string {
  const u = new URL(redirect);
  return u.protocol === "https:" ? u.host : u.protocol === "http:" ? "an app on this computer" : `the ${u.protocol.slice(0, -1)} app`;
}

// ---------- who is asking ----------
interface Client { id: string; name: string; redirects: string[] }
const cleanClientName = (v: unknown) => (typeof v === "string" ? v.replace(/[^\p{L}\p{N}\p{P}\p{Zs}+]/gu, "").replace(/\s+/g, " ").trim().slice(0, 80) : "");
function parseClient(id: string, v: Record<string, unknown>): Client | null {
  const redirects = Array.isArray(v.redirect_uris) ? v.redirect_uris.slice(0, 20).map(cleanRedirect).filter((x): x is string => !!x) : [];
  const name = cleanClientName(v.client_name);
  return redirects.length && name ? { id, name, redirects } : null;
}

const inside = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]] as const) inside.addSubnet(net, bits, "ipv4");
/** Public addresses only: this server must not be talked into reading its own network. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !inside.check(address, "ipv4");
  // Ordinary IPv6 lives in 2000::/3; leave out documentation, 6to4 and Teredo, which can hide an IPv4 address.
  return family === 6 && /^[23][0-9a-f]{3}:/i.test(address) && !/^(2002:|2001:(0?db8|0{0,4}):)/i.test(address);
}
/** The address is checked in the same step that connects, so a name can't change its mind in between. */
const publicLookup: LookupFunction = (host, options, done) => {
  lookup(host, { all: true }).then((found) => {
    if (!found.length || !found.every((f) => isPublicAddress(f.address))) return done(new Error("not a public address"), "", 4);
    if (options.all) done(null, found as never); else done(null, found[0].address, found[0].family);
  }, (e) => done(e, "", 4));
};
export type ReadDocument = (url: string) => Promise<unknown>;
const readDocument: ReadDocument = (url) => new Promise((resolve, reject) => {
  const req = request(url, { lookup: publicLookup, headers: { accept: "application/json", "user-agent": "Bodi" }, signal: AbortSignal.timeout(5000) }, (res) => {
    if (res.statusCode !== 200) { res.resume(); return reject(new Error(`status ${res.statusCode}`)); } // redirects aren't followed
    let text = "";
    res.setEncoding("utf8");
    res.on("data", (d: string) => { text += d; if (text.length > 64_000) req.destroy(new Error("too long")); });
    res.on("end", () => { try { resolve(JSON.parse(text)); } catch (e) { reject(e); } });
  });
  req.on("error", reject);
  req.end();
});

export function isDocumentId(id: string): boolean {
  try { const u = new URL(id); return u.protocol === "https:" && u.pathname.length > 1 && !u.hash && !u.username && !u.password && !u.port && !isIP(u.hostname.replace(/^\[|\]$/g, "")) && u.hostname.includes(".") && u.href === id; } catch { return false; }
}
export async function findClient(id: unknown, read: ReadDocument = readDocument): Promise<Client | null> {
  if (typeof id !== "string" || id.length > 500) return null;
  if (isUuid(id)) {
    const [row] = await db().find<{ id: string; name: string; redirect_uris: string[] }>("bodi_agent_clients", { id });
    return row ? { id: row.id, name: row.name, redirects: row.redirect_uris } : null;
  }
  if (!isDocumentId(id)) return null;
  const doc = await read(id).catch((e) => { console.warn("agent_client_unreadable", new URL(id).host, (e as Error).message); return null; }) as Record<string, unknown> | null;
  return doc && typeof doc === "object" && doc.client_id === id ? parseClient(id, doc) : null;
}
export async function registerClient(body: Record<string, unknown>) {
  const redirects = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (!redirects.length || redirects.length > 20 || !redirects.every(cleanRedirect)) throw new HttpError(400, "invalid_redirect_uri", "Every redirect_uri must be https, a loopback address or an app's own scheme.");
  const name = cleanClientName(body.client_name) || "An agent";
  const row = await db().add<{ id: string }>("bodi_agent_clients", { name, redirect_uris: redirects });
  return { client_id: row!.id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: redirects, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" };
}

// ---------- the request to connect ----------
/** Checks everything before a person is asked. Anything wrong with who is asking stops here, and nobody is sent anywhere. */
export async function readRequest(q: URLSearchParams, origin: string, read?: ReadDocument): Promise<Grant & { state: string | null }> {
  const bad = (m: string) => new HttpError(400, "invalid_request", m);
  const client = await findClient(q.get("client_id"), read);
  if (!client) throw bad("Bodi couldn’t find out which app this is. Start again from the app.");
  const asked = cleanRedirect(q.get("redirect_uri") ?? (client.redirects.length === 1 ? client.redirects[0] : ""));
  if (!asked || !redirectAllowed(asked, client.redirects)) throw bad("This link sends you somewhere the app didn’t mention, so Bodi stopped it.");
  const challenge = q.get("code_challenge") ?? "";
  if (q.get("response_type") !== "code" || q.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw bad("That app asked in a way Bodi doesn’t accept. It may need an update.");
  const resource = q.get("resource");
  if (resource && resource.replace(/\/$/, "") !== mcpAddress(origin) && resource.replace(/\/$/, "") !== origin) throw bad("That request was meant for another service.");
  const state = q.get("state");
  if (state && state.length > 2000) throw bad("That request is too long.");
  return { clientId: client.id, name: client.name, host: hostOf(asked), redirectUri: asked, challenge, state };
}
export function backTo(redirectUri: string, origin: string, params: Record<string, string | null>): string {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries({ ...params, iss: origin })) if (v !== null) u.searchParams.set(k, v);
  return u.href;
}
export const pkceMatches = (verifier: string) => (challenge: string) => /^[A-Za-z0-9._~-]{43,128}$/.test(verifier) && safeEqual(createHash("sha256").update(verifier).digest("base64url"), challenge);
