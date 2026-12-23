import "server-only";
import { randomUUID, createHash } from "crypto";
import { bearer, sha256 } from "./auth";
import { db, type CommandRow, type ConnectionRow, type EventRow, type SessionRow } from "./db";
import { HttpError } from "./http";

export type Role = "web" | "extension";
export interface Auth { role: Role; session: SessionRow; connection?: ConnectionRow; user?: import("./db").UserRow; }

export const HEARTBEAT_TIMEOUT_MS = 45_000;

export async function authenticate(req: Request, need?: Role): Promise<Auth> {
  const tok = bearer(req);
  if (!tok) {
    // Signed-in website: the login cookie stands in for the web token of the user's workspace session.
    if (need === "extension") throw new HttpError(401, "missing_token");
    const { userFromRequest, workspace } = await import("./accounts");
    const user = await userFromRequest(req);
    if (!user) throw new HttpError(401, "missing_token");
    return { role: "web", session: await workspace(user), user };
  }
  const h = sha256(tok);
  const now = new Date().toISOString();
  let auth: Auth | null = null;
  if (tok.startsWith("bw_")) {
    const s = await db().sessionByWebHash(h);
    if (s) auth = { role: "web", session: s };
  } else if (tok.startsWith("be_")) {
    const c = await db().connectionByTokenHash(h);
    if (c && !c.revoked_at) {
      const s = await db().sessionById(c.session_id);
      if (s) auth = { role: "extension", session: s, connection: c };
    }
  }
  if (!auth || auth.session.expires_at < now) throw new HttpError(401, "invalid_or_expired_token");
  if (need && auth.role !== need) throw new HttpError(403, "wrong_role");
  return auth;
}

export function publicSession(s: SessionRow) {
  return { id: s.id, task: s.task, duration: s.duration, status: s.status, startedAt: s.started_at, endsAt: s.ends_at };
}

export function activeExtension(conns: ConnectionRow[]) {
  return conns.find((c) => !c.revoked_at) || null;
}

export function connectionState(conns: ConnectionRow[]) {
  const ext = activeExtension(conns);
  const alive = !!ext?.last_seen_at && Date.now() - Date.parse(ext.last_seen_at) < HEARTBEAT_TIMEOUT_MS;
  return { extensionConnected: alive, extensionPaired: !!ext };
}

export function publicEvent(e: EventRow) {
  return { eventId: e.event_id, type: e.type, data: e.data, occurredAt: e.occurred_at, receivedAt: e.created_at };
}

/** Server-originated feed entry (commands, pairing, replies). */
export async function feed(sessionId: string, type: string, data: Record<string, unknown>) {
  const now = new Date().toISOString();
  await db().insertEvent({ session_id: sessionId, event_id: randomUUID(), type, data, occurred_at: now });
}

export function uuidFrom(s: string): string {
  const h = createHash("sha256").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export const publicCommand = (c: CommandRow) => ({ id: c.id, type: c.type, payload: c.payload, status: c.status, source: c.source, createdAt: c.created_at, expiresAt: c.expires_at });
