import "server-only";
import type { PoolConfig } from "pg";
import type { Connector } from "./connector-types";
import type { Challenge } from "./challenges";
import type {
  CommandRow, ConnectionRow, ConnectorConnection, EventRow, GoogleDriveConnection, Match, SessionRow, Status, Store, Table, TimerVersion, UserRow,
} from "./db";

// ---------------- Plain PostgreSQL (DATABASE_URL), e.g. a self-hosted server ----------------
// Talks SQL directly. Every write that must be atomic is a single statement, so no client-side transactions are needed.

type Row = Record<string, unknown>;
/** Anything with pg's `query(text, params) -> { rows }` shape: a pg Pool, or PGlite in tests. */
export interface SqlClient { query(text: string, params?: unknown[]): Promise<{ rows: Row[] }> }

const SESSION_COLS = new Set(["id", "web_token_hash", "task", "duration", "status", "started_at", "ends_at", "expires_at",
  "pairing_hash", "pairing_expires_at", "pairing_used_at", "created_at", "user_id"]);
const CONNECTION_COLS = new Set(["id", "session_id", "device", "token_hash",
  "revoked_at", "last_seen_at", "created_at"]);
const EVENT_COLS = new Set(["id", "session_id", "event_id", "type", "data", "occurred_at", "created_at"]);
const COMMAND_COLS = new Set(["id", "session_id", "type", "payload", "status", "source", "created_at", "expires_at",
  "acked_at", "error"]);
const USER_COLS = new Set(["id", "name", "terms_version", "terms_accepted_at", "onboarded_at", "current_session_id", "created_at", "personality", "clerk_user_id"]);
const JSON_COLS = new Set(["data", "payload", "actions", "redirect_uris", "spans"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string) => UUID.test(v);

function column(name: string) {
  if (!/^[a-z_]+$/.test(name)) throw new Error("db: bad column name");
  return `"${name}"`;
}

/** Column names and values from an object, refusing any column the table does not have. */
function fields(table: string, obj: object, allowed: ReadonlySet<string>): { cols: string[]; vals: unknown[] } {
  const entries = Object.entries(obj).filter(([, v]) => v !== undefined);
  for (const [k] of entries) if (!allowed.has(k)) throw new Error(`db: ${table} has no column ${k}`);
  return {
    cols: entries.map(([k]) => `"${k}"`),
    vals: entries.map(([k, v]) => (JSON_COLS.has(k) && v !== null ? JSON.stringify(v) : v)),
  };
}

/** Timestamps come back as ISO strings, the same shape the Supabase and in-memory stores return. */
function plain(row: Row): Row {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v]));
}

export class PgStore implements Store {
  kind = "postgres" as const;
  constructor(private sql: SqlClient) {}

  private async all<T>(text: string, params: unknown[] = []): Promise<T[]> {
    const r = await this.sql.query(text, params);
    return r.rows.map(plain) as T[];
  }
  private async one<T>(text: string, params: unknown[] = []): Promise<T | null> {
    return (await this.all<T>(text, params))[0] ?? null;
  }
  private async insert<T>(table: string, obj: object, allowed: ReadonlySet<string>): Promise<T> {
    const { cols, vals } = fields(table, obj, allowed);
    const text = cols.length
      ? `insert into ${table} (${cols.join(", ")}) values (${vals.map((_, i) => `$${i + 1}`).join(", ")}) returning *`
      : `insert into ${table} default values returning *`;
    const row = await this.one<T>(text, vals);
    if (!row) throw new Error(`db: insert into ${table} returned nothing`);
    return row;
  }
  /** `update table set <patch> where <where>`; `where` uses $1.. and the patch values follow it. */
  private async update<T>(table: string, patch: object, allowed: ReadonlySet<string>, where: string, params: unknown[]): Promise<T[]> {
    const { cols, vals } = fields(table, patch, allowed);
    if (!cols.length) return this.all<T>(`select * from ${table} where ${where}`, params);
    const set = cols.map((c, i) => `${c} = $${params.length + i + 1}`).join(", ");
    return this.all<T>(`update ${table} set ${set} where ${where} returning *`, [...params, ...vals]);
  }

  async createSession(r: Omit<SessionRow, "id" | "created_at">) {
    return this.insert<SessionRow>("sessions", r, SESSION_COLS);
  }
  async sessionByWebHash(h: string) { return this.one<SessionRow>("select * from sessions where web_token_hash = $1 limit 1", [h]); }
  async sessionById(id: string) {
    return isUuid(id) ? this.one<SessionRow>("select * from sessions where id = $1", [id]) : null;
  }
  async connectionByTokenHash(h: string) { return this.one<ConnectionRow>("select * from connections where token_hash = $1 limit 1", [h]); }
  async consumePairing(h: string, now: string) {
    return this.one<SessionRow>(`update sessions set pairing_used_at = $2 where pairing_hash = $1 and pairing_used_at is null
      and pairing_expires_at > $2 and expires_at > $2 returning *`, [h, now]);
  }
  async rotatePairing(id: string, h: string, exp: string) {
    await this.sql.query("update sessions set pairing_hash = $2, pairing_expires_at = $3, pairing_used_at = null where id = $1", [id, h, exp]);
  }
  async updateSession(id: string, patch: Partial<SessionRow>, notStatus?: Status, timer?: TimerVersion) {
    if (!isUuid(id)) return null;
    const filters = ["id = $1"];
    const values = [id];
    if (notStatus) { values.push(notStatus); filters.push(`status <> $${values.length}`); }
    if (timer) {
      values.push(timer.status, timer.ends_at);
      filters.push(`status = $${values.length - 1}`, `ends_at = $${values.length}`);
    }
    const rows = await this.update<SessionRow>("sessions", patch, SESSION_COLS, filters.join(" and "), values);
    return rows[0] ?? null;
  }
  async insertConnection(r: Partial<ConnectionRow> & { session_id: string; device: ConnectionRow["device"] }) {
    return this.insert<ConnectionRow>("connections", r, CONNECTION_COLS);
  }
  async updateConnection(id: string, patch: Partial<ConnectionRow>) {
    await this.update("connections", patch, CONNECTION_COLS, "id = $1", [id]);
  }
  async listConnections(sid: string) { return this.all<ConnectionRow>("select * from connections where session_id = $1", [sid]); }
  async revokeExtensions(sid: string, now: string) {
    await this.sql.query(`update connections set revoked_at = $2, token_hash = null
      where session_id = $1 and device = 'extension' and revoked_at is null`, [sid, now]);
  }
  async claimAiCall(cap: number) {
    return (await this.one<{ ok: boolean }>("select claim_ai_call($1) as ok", [cap]))?.ok === true;
  }
  async recordAiHealth(flow: string, result: string) {
    // Diagnostics only: a failure here must never break a request.
    await this.sql.query(`insert into ai_health (flow, result, received_at) values ($1, $2, now())
      on conflict (flow) do update set result = excluded.result, received_at = excluded.received_at`, [flow, result.slice(0, 80)])
      .catch((e: unknown) => console.warn("db_record_webhook_failed", e instanceof Error ? e.message : String(e)));
  }
  async lastAiHealth() {
    return this.all<{ flow: string; result: string; received_at: string }>("select flow, result, received_at from ai_health")
      .catch(() => null);
  }
  async insertEvent(r: Omit<EventRow, "id" | "created_at">) {
    const { cols, vals } = fields("events", r, EVENT_COLS);
    const saved = await this.one(`insert into events (${cols.join(", ")}) values (${vals.map((_, i) => `$${i + 1}`).join(", ")})
      on conflict (session_id, event_id) do nothing returning id`, vals);
    return !!saved;
  }
  async hasEvent(sid: string, eid: string) {
    return !!(await this.one("select id from events where session_id = $1 and event_id = $2 limit 1", [sid, eid]));
  }
  async listEvents(sid: string, limit: number) {
    return this.all<EventRow>("select * from events where session_id = $1 and type <> 'activity' order by created_at desc limit $2", [sid, limit]);
  }
  async insertCommand(r: Parameters<Store["insertCommand"]>[0]) { return this.insert<CommandRow>("commands", r, COMMAND_COLS); }
  async pendingCommands(sid: string, now: string) {
    return this.all<CommandRow>(`select * from commands where session_id = $1 and status = 'pending' and expires_at > $2
      order by created_at asc limit 20`, [sid, now]);
  }
  async getCommand(sid: string, id: string) {
    return isUuid(id) ? this.one<CommandRow>("select * from commands where session_id = $1 and id = $2", [sid, id]) : null;
  }
  async ackCommand(sid: string, id: string, status: "executed" | "failed", error: string | null, now: string) {
    if (!isUuid(id)) return null;
    return this.one<CommandRow>(`update commands set status = $3, error = $4, acked_at = $5
      where session_id = $1 and id = $2 and status = 'pending' returning *`, [sid, id, status, error, now]);
  }
  // ---- accounts ----
  async createUser(r: Omit<UserRow, "id" | "created_at" | "onboarded_at" | "current_session_id">) {
    return this.insert<UserRow>("users", r, USER_COLS);
  }
  async userById(id: string) { return isUuid(id) ? this.one<UserRow>("select * from users where id = $1", [id]) : null; }
  async userByClerkId(clerkId: string) { return this.one<UserRow>("select * from users where clerk_user_id = $1", [clerkId]); }
  async claimUser(id: string, clerkId: string) {
    if (!isUuid(id)) return false;
    // One statement, so two tabs signing in at once can't give an account two workspaces.
    return !!(await this.one(`update users set clerk_user_id = $2 where id = $1 and clerk_user_id is null
      and not exists (select 1 from users where clerk_user_id = $2) returning id`, [id, clerkId]));
  }
  async updateUser(id: string, patch: Partial<Pick<UserRow, "name" | "onboarded_at" | "current_session_id" | "personality">>) {
    await this.update("users", patch, USER_COLS, "id = $1", [id]);
  }
  async personalityForSession(sessionId: string) {
    if (!isUuid(sessionId)) return null;
    const row = await this.one<{ personality: string | null }>(
      "select u.personality from sessions s join users u on u.id = s.user_id where s.id = $1", [sessionId]).catch(() => null);
    return row?.personality ?? null;
  }
  /** Sessions, their connections, events, commands and invites, and logins all go with the user (on delete cascade). */
  async deleteUser(id: string) { await this.sql.query("delete from users where id = $1", [id]); }
  async googleDriveConnection(userId: string) {
    const result = await this.sql.query(
      "select id, encrypted_token from google_drive_connections where user_id = $1", [userId]);
    return (result.rows[0] as unknown as GoogleDriveConnection | undefined) ?? null;
  }
  async connectGoogleDrive(userId: string, connection: GoogleDriveConnection) {
    const result = await this.sql.query(
      "insert into google_drive_connections (user_id, id, encrypted_token) values ($1, $2, $3) on conflict (user_id) do nothing returning id",
      [userId, connection.id, connection.encrypted_token]);
    return result.rows.length === 1;
  }
  async disconnectGoogleDrive(userId: string) {
    const result = await this.sql.query(
      "delete from google_drive_connections where user_id = $1 returning id, encrypted_token", [userId]);
    return (result.rows[0] as unknown as GoogleDriveConnection | undefined) ?? null;
  }
  async connectorConnections(userId: string) {
    const result = await this.sql.query("select id, provider, encrypted_token from service_connections where user_id = $1", [userId]);
    return result.rows as unknown as ConnectorConnection[];
  }
  async connectService(userId: string, connection: ConnectorConnection) {
    const result = await this.sql.query(
      "insert into service_connections (user_id, provider, id, encrypted_token) values ($1, $2, $3, $4) on conflict (user_id, provider) do nothing returning id",
      [userId, connection.provider, connection.id, connection.encrypted_token]);
    return result.rows.length === 1;
  }
  async updateServiceToken(userId: string, connection: ConnectorConnection, nextToken: string) {
    const result = await this.sql.query(
      "update service_connections set encrypted_token = $1 where user_id = $2 and provider = $3 and id = $4 and encrypted_token = $5 returning id",
      [nextToken, userId, connection.provider, connection.id, connection.encrypted_token]);
    return result.rows.length === 1;
  }
  async disconnectService(userId: string, provider: Connector) {
    const result = await this.sql.query(
      "delete from service_connections where user_id = $1 and provider = $2 returning id, provider, encrypted_token", [userId, provider]);
    return (result.rows[0] as unknown as ConnectorConnection | undefined) ?? null;
  }
  async createLogin(h: string, userId: string, exp: string) {
    await this.sql.query("insert into user_logins (token_hash, user_id, expires_at) values ($1, $2, $3)", [h, userId, exp]);
  }
  async userByLogin(h: string, now: string) {
    return this.one<UserRow>(`select u.* from user_logins l join users u on u.id = l.user_id
      where l.token_hash = $1 and l.expires_at > $2 limit 1`, [h, now]);
  }
  async deleteLogin(h: string) { await this.sql.query("delete from user_logins where token_hash = $1", [h]); }
  async extendLogin(h: string, exp: string) { await this.sql.query("update user_logins set expires_at = $2 where token_hash = $1", [h, exp]); }
  async sessionIdsForUser(userId: string) {
    return (await this.all<{ id: string }>("select id from sessions where user_id = $1 limit 200", [userId])).map((r) => r.id);
  }
  async eventsForSessions(ids: string[], types: string[], since: string, limit: number) {
    if (!ids.length) return [];
    return this.all<EventRow>(`select * from (select * from events where session_id = any($1::uuid[]) and type = any($2::text[])
      and occurred_at >= $3 order by occurred_at desc limit $4) newest order by occurred_at asc`, [ids, types, since, limit]);
  }
  async createChallenge(userId: string, name: string, code: string) {
    const row = await this.one<{ id: string | null }>("select create_group_challenge($1, $2, $3) as id", [userId, name, code]);
    return row?.id ?? null;
  }
  async joinChallenge(userId: string, code: string) {
    const row = await this.one<{ id: string | null }>("select join_group_challenge($1, $2) as id", [userId, code]);
    return row?.id ?? null;
  }
  async listChallenges(userId: string) {
    const row = await this.one<{ groups: Challenge[] }>("select list_group_challenges($1) as groups", [userId]);
    return row?.groups ?? [];
  }
  /** "a = $1 and b = any($2)" for a Match. Column names come from Bodi's own code; anything odd is refused. */
  private where(match: Match, params: unknown[]) {
    const parts = Object.entries(match).map(([k, v]) => {
      params.push(v);
      return Array.isArray(v) ? `${column(k)}::text = any($${params.length}::text[])` : `${column(k)} = $${params.length}`;
    });
    if (!parts.length) throw new Error("db: empty match");
    return parts.join(" and ");
  }
  async find<T>(table: Table, match: Match) {
    const params: unknown[] = [];
    return this.all<T>(`select * from ${table} where ${this.where(match, params)} limit 1000`, params);
  }
  async add<T>(table: Table, row: Record<string, unknown>) {
    const entries = Object.entries(row);
    return this.one<T>(`insert into ${table} (${entries.map(([k]) => column(k)).join(", ")}) values (${entries.map((_, i) => `$${i + 1}`).join(", ")})
      on conflict do nothing returning *`, entries.map(([k, v]) => (JSON_COLS.has(k) && v !== null ? JSON.stringify(v) : v)));
  }
  async change<T>(table: Table, match: Match, patch: Record<string, unknown>) {
    const params: unknown[] = Object.entries(patch).map(([k, v]) => (JSON_COLS.has(k) && v !== null ? JSON.stringify(v) : v));
    const set = Object.keys(patch).map((k, i) => `${column(k)} = $${i + 1}`).join(", ");
    return this.all<T>(`update ${table} set ${set} where ${this.where(match, params)} returning *`, params);
  }
  async remove(table: Table, match: Match) {
    const params: unknown[] = [];
    await this.sql.query(`delete from ${table} where ${this.where(match, params)}`, params);
  }
}

// ---------------- Connection settings ----------------
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MAX_POOL = 10;

/**
 * Pool settings for DATABASE_URL. Built for serverless: one connection per instance by default
 * (DATABASE_POOL_MAX raises it), idle connections close after a few seconds, and queries time out.
 * Remote servers always use TLS with full certificate checks. For a self-signed server certificate,
 * put the CA certificate (PEM text) in DATABASE_CA_CERT. Only localhost may connect without TLS.
 * Any ssl settings inside the URL are ignored, so they cannot weaken this.
 */
export function pgPoolConfig(rawUrl: string, env: Record<string, string | undefined> = process.env): PoolConfig {
  let url: URL;
  try { url = new URL(rawUrl); } catch { throw new Error("DATABASE_URL is not a valid postgres:// URL."); }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") throw new Error("DATABASE_URL must start with postgres://");
  for (const p of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert", "uselibpqcompat"]) url.searchParams.delete(p);
  const ca = env.DATABASE_CA_CERT?.replace(/\\n/g, "\n").trim();
  const local = LOCAL_HOSTS.has(url.hostname);
  const max = Math.min(MAX_POOL, Math.max(1, Number.parseInt(env.DATABASE_POOL_MAX ?? "", 10) || 1));
  return {
    connectionString: url.toString(),
    ssl: local && !ca ? false : { rejectUnauthorized: true, ...(ca && { ca }) },
    max,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
    application_name: "bodi-web",
  };
}
