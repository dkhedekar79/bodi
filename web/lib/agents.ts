import { isStopwatch } from "./stopwatch";
import "server-only";
// Other people's AI agents, let into someone's plan by that person. An agent can see when they're busy and the task list, and can
// suggest steps and leave notes. It never sees event names, sites or drift, and it can never drive the browser.
import { randomUUID } from "crypto";
import { sha256, newToken } from "./auth";
import { planFor } from "./billing";
import { db, type UserRow } from "./db";
import { HttpError } from "./http";
import { needsLatestSchema } from "./latest-schema";
import { FREE } from "./plan";
import { cleanTask, listTasks, saveTasks, type Task } from "./tasks";

export interface AgentRow {
  id: string; user_id: string; client_id: string; name: string; host: string; auto: boolean;
  access_hash: string | null; access_expires: string | null; refresh_hash: string | null; refresh_expires: string | null;
  old_refresh_hash: string | null; refreshed_at: string | null; last_used_at: string | null; created_at: string;
}
interface ItemRow {
  id: string; user_id: string; agent_id: string; kind: "task" | "note"; text: string; minutes: number | null; at: string | null; due: string | null;
  state: "waiting" | "added" | "dismissed"; seen: boolean; created_at: string;
}
interface BusyRow { id: string; spans: [number, number][]; timezone: string; updated_at: string }
export interface AgentItem { id: string; agent: string; kind: "task" | "note"; text: string; minutes?: number; at?: string; due?: string; state: ItemRow["state"]; seen: boolean; createdAt: string }
export interface AgentInfo { id: string; name: string; host: string; auto: boolean; createdAt: string; lastUsedAt: string | null }

const MIN = 60_000, DAY = 86400_000;
export const ACCESS_S = 3600;
const REFRESH_MS = 90 * DAY;
const CODE_MS = 60_000;
/** Nobody wants forty things to say yes to. */
export const MAX_WAITING = 30;
const MAX_AGENTS = 10;

const iso = (ms: number) => new Date(ms).toISOString();
const oneLine = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

// ---------- connecting ----------
export interface Grant { clientId: string; name: string; host: string; redirectUri: string; challenge: string }
export async function assertRoom(user: UserRow) {
  const [mine, plan] = await Promise.all([db().find<AgentRow>("bodi_agents", { user_id: user.id }), planFor(user)]);
  if (!plan.pro && mine.length >= FREE.agents) throw new HttpError(409, "agent_limit", "Free has room for one agent. Disconnect the other one in Settings, or get Pro.");
  if (mine.length >= MAX_AGENTS) throw new HttpError(409, "agent_limit", `${MAX_AGENTS} agents is the most Bodi connects. Disconnect one in Settings first.`);
}
/** The person said yes: a code the agent swaps for keys within a minute. */
export async function approve(user: UserRow, g: Grant): Promise<string> {
  await assertRoom(user);
  const code = newToken("bc");
  await db().remove("bodi_agent_codes", { user_id: user.id });
  await db().add("bodi_agent_codes", {
    code_hash: sha256(code), user_id: user.id, client_id: g.clientId, name: oneLine(g.name, 80) || "An agent", host: g.host.slice(0, 200),
    redirect_uri: g.redirectUri, challenge: g.challenge, used: false, expires_at: iso(Date.now() + CODE_MS),
  });
  return code;
}

const keys = () => {
  const access = newToken("ba"), refresh = newToken("br"), now = Date.now();
  return { access, refresh, row: { access_hash: sha256(access), access_expires: iso(now + ACCESS_S * 1000), refresh_hash: sha256(refresh), refresh_expires: iso(now + REFRESH_MS), refreshed_at: iso(now) } };
};
const answer = (k: { access: string; refresh: string }) => ({ access_token: k.access, token_type: "Bearer", expires_in: ACCESS_S, refresh_token: k.refresh, scope: "plan" });

/** Swap a code for keys. Null when anything about it is wrong. */
export async function redeemCode(code: string, clientId: string, redirectUri: string, matches: (challenge: string) => boolean) {
  const [row] = await db().find<{ id: string; user_id: string; client_id: string; name: string; host: string; redirect_uri: string; challenge: string; used: boolean; expires_at: string }>("bodi_agent_codes", { code_hash: sha256(code) });
  if (!row || row.used || Date.parse(row.expires_at) < Date.now() || row.client_id !== clientId || row.redirect_uri !== redirectUri || !matches(row.challenge)) return null;
  // Only one request can flip it, however many arrive.
  if (!(await db().change("bodi_agent_codes", { id: row.id, used: false }, { used: true })).length) return null;
  const k = keys();
  await db().add("bodi_agents", { id: randomUUID(), user_id: row.user_id, client_id: row.client_id, name: row.name, host: row.host, auto: false, created_at: iso(Date.now()), last_used_at: null, old_refresh_hash: null, ...k.row });
  return answer(k);
}
/** Every refresh makes new keys. An old key turning up later means someone copied it, so that connection ends. */
export async function refreshKeys(refresh: string, clientId: string) {
  const hash = sha256(refresh);
  const [row] = await db().find<AgentRow>("bodi_agents", { refresh_hash: hash });
  if (!row) {
    const [old] = await db().find<AgentRow>("bodi_agents", { old_refresh_hash: hash });
    // Within a minute it is only an answer that got lost on the way.
    if (old && Date.now() - Date.parse(old.refreshed_at ?? "") > MIN) await removeAgent(old.user_id, old.id);
    return null;
  }
  if (row.client_id !== clientId || Date.parse(row.refresh_expires ?? "") < Date.now()) return null;
  const k = keys();
  return (await db().change("bodi_agents", { id: row.id, refresh_hash: hash }, { ...k.row, old_refresh_hash: hash })).length ? answer(k) : null;
}
export async function agentByAccess(token: string): Promise<AgentRow | null> {
  if (!token.startsWith("ba_")) return null;
  const [row] = await db().find<AgentRow>("bodi_agents", { access_hash: sha256(token) });
  if (!row || Date.parse(row.access_expires ?? "") < Date.now()) return null;
  if (!row.last_used_at || Date.now() - Date.parse(row.last_used_at) > MIN) await db().change("bodi_agents", { id: row.id }, { last_used_at: iso(Date.now()) });
  return row;
}
export async function revokeToken(token: string) {
  const [row] = token.startsWith("br_") ? await db().find<AgentRow>("bodi_agents", { refresh_hash: sha256(token) }) : token.startsWith("ba_") ? await db().find<AgentRow>("bodi_agents", { access_hash: sha256(token) }) : [];
  if (row) await removeAgent(row.user_id, row.id);
}
/** What it added to the plan stays. What was still waiting goes with it. */
export async function removeAgent(userId: string, id: string) {
  await db().remove("bodi_agent_items", { user_id: userId, agent_id: id });
  await db().remove("bodi_agents", { user_id: userId, id });
  if (!(await db().find("bodi_agents", { user_id: userId })).length) await db().remove("bodi_busy", { id: userId });
}

// ---------- what an agent can do ----------
/** Agents run anywhere, so a time without its offset could be hours out. */
function when(v: unknown): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || !/T.*(Z|[+-]\d\d:?\d\d)$/i.test(v) || !Number.isFinite(Date.parse(v))) throw new HttpError(400, "invalid_time", "Give start times with their offset, like 2026-12-28T14:00:00+00:00.");
  return v;
}
export async function addSteps(agent: AgentRow, input: unknown): Promise<{ added: boolean; ids: string[] }> {
  if (!Array.isArray(input) || !input.length || input.length > 10) throw new HttpError(400, "invalid_tasks", "Send 1 to 10 tasks.");
  const tasks = input.map((t: Record<string, unknown>) => cleanTask({ id: randomUUID(), task: oneLine(t?.task, 201), minutes: t?.minutes ?? 25, at: when(t?.at), due: t?.due }));
  const waiting = await db().find<ItemRow>("bodi_agent_items", { user_id: agent.user_id, state: "waiting" });
  if (!agent.auto && waiting.length + tasks.length > MAX_WAITING) throw new HttpError(409, "too_many_waiting", "There are already a lot of suggestions waiting for an answer. Try again once some are dealt with.");
  if (agent.auto) await saveTasks(agent.user_id, tasks, []);
  const now = Date.now();
  for (const [i, t] of tasks.entries()) await db().add("bodi_agent_items", {
    id: t.id, user_id: agent.user_id, agent_id: agent.id, kind: "task", text: t.task, minutes: t.minutes, at: t.at ?? null, due: t.due ?? null,
    state: agent.auto ? "added" : "waiting", seen: false, created_at: iso(now + i),
  });
  return { added: agent.auto, ids: tasks.map((t) => t.id) };
}
export async function leaveNote(agent: AgentRow, text: unknown) {
  const note = oneLine(text, 501);
  if (!note || note.length > 500) throw new HttpError(400, "invalid_note", "A note is 1 to 500 characters.");
  if ((await db().find<ItemRow>("bodi_agent_items", { user_id: agent.user_id, state: "waiting" })).length >= MAX_WAITING) throw new HttpError(409, "too_many_waiting", "There are already a lot of things waiting for an answer.");
  await db().add("bodi_agent_items", { id: randomUUID(), user_id: agent.user_id, agent_id: agent.id, kind: "note", text: note, minutes: null, at: null, due: null, state: "waiting", seen: false, created_at: iso(Date.now()) });
}

/** Overlapping times joined up, so nothing about them shows but "busy". */
export function mergeSpans(spans: [number, number][], from: number, to: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [s, e] of spans.map(([a, b]): [number, number] => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && s <= last[1]) last[1] = Math.max(last[1], e); else out.push([s, e]);
  }
  return out;
}
export async function busyTimes(userId: string, days: number) {
  const now = Date.now(), until = now + days * DAY;
  const [[shared], tasks, user] = await Promise.all([db().find<BusyRow>("bodi_busy", { id: userId }), listTasks(userId), db().userById(userId)]);
  const session = user?.current_session_id ? await db().sessionById(user.current_session_id) : null;
  const focusing = !!session && session.status === "active" && Date.parse(session.ends_at) > now;
  // Nobody knows when a stopwatch will end, so it holds the next half hour.
  const focusEnd = !focusing ? now : isStopwatch(session) ? now + 30 * MIN : Date.parse(session.ends_at);
  const spans: [number, number][] = [
    ...(shared?.spans ?? []),
    ...tasks.filter((t) => t.at && !t.done).map((t): [number, number] => [Date.parse(t.at!), Date.parse(t.at!) + t.minutes * MIN]),
    ...(focusing ? [[now, focusEnd] as [number, number]] : []),
  ];
  return {
    timezone: shared?.timezone ?? "UTC", now: iso(now), until: iso(until),
    focusingUntil: focusing ? iso(focusEnd) : null,
    busy: mergeSpans(spans, now, until).map(([start, end]) => ({ start: iso(start), end: iso(end) })),
    calendarIncluded: !!shared, ...(shared && { calendarUpdatedAt: iso(Date.parse(shared.updated_at)) }),
  };
}
export async function planForAgent(agent: AgentRow) {
  const [tasks, items] = await Promise.all([listTasks(agent.user_id), db().find<ItemRow>("bodi_agent_items", { user_id: agent.user_id, agent_id: agent.id })]);
  const show = (t: Task) => ({ task: t.task, minutes: t.minutes, ...(t.at && { at: t.at }), ...(t.due && { due: t.due }), done: t.done });
  return {
    tasks: tasks.filter((t) => !t.done || Date.parse(t.doneAt ?? "") > Date.now() - DAY).map(show),
    yourSuggestions: items.filter((i) => i.kind === "task").sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 30)
      .map((i) => ({ task: i.text, answer: i.state === "waiting" ? "waiting" : i.state === "added" ? "added" : "no thanks" })),
  };
}

// ---------- what the person sees and decides ----------
export const agentsFor = (userId: string) => needsLatestSchema(async () => {
  const [agents, items] = await Promise.all([db().find<AgentRow>("bodi_agents", { user_id: userId }), db().find<ItemRow>("bodi_agent_items", { user_id: userId })]);
  items.sort((a, b) => b.created_at.localeCompare(a.created_at));
  const old = items.slice(300).filter((i) => i.state !== "waiting").map((i) => i.id);
  if (old.length) await db().remove("bodi_agent_items", { user_id: userId, id: old });
  return {
    agents: agents.sort((a, b) => a.created_at.localeCompare(b.created_at)).map((a): AgentInfo => ({ id: a.id, name: a.name, host: a.host, auto: a.auto, createdAt: a.created_at, lastUsedAt: a.last_used_at })),
    items: items.slice(0, 100).map((i): AgentItem => ({
      id: i.id, agent: i.agent_id, kind: i.kind, text: i.text, ...(i.minutes && { minutes: i.minutes }), ...(i.at && { at: iso(Date.parse(i.at)) }), ...(i.due && { due: i.due }), state: i.state, seen: i.seen, createdAt: i.created_at,
    })),
  };
});

/** Say yes, say no, or take either back. A task keeps the suggestion's id, so doing it twice changes nothing. */
export async function decide(userId: string, ids: string[], state: ItemRow["state"]) {
  const items = (await db().find<ItemRow>("bodi_agent_items", { user_id: userId, id: ids })).filter((i) => i.state !== state);
  if (!items.length) return;
  const tasks = items.filter((i) => i.kind === "task").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const drop = tasks.filter((i) => i.state === "added").map((i) => i.id);
  if (state === "added") await saveTasks(userId, tasks.map((i) => cleanTask({ id: i.id, task: i.text, minutes: i.minutes, at: i.at, due: i.due })), []);
  else if (drop.length) await saveTasks(userId, [], drop);
  await db().change("bodi_agent_items", { user_id: userId, id: items.map((i) => i.id) }, { state, seen: state !== "waiting" });
}
export const markSeen = async (userId: string, ids: string[]) => { await db().change("bodi_agent_items", { user_id: userId, id: ids }, { seen: true }); };
export async function setAuto(userId: string, id: string, auto: boolean) { await db().change("bodi_agents", { user_id: userId, id }, { auto }); }

/** Busy times from this person's browser: numbers only, nothing with a name is accepted. */
export async function shareBusy(userId: string, spans: unknown, timezone: unknown) {
  if (!Array.isArray(spans) || spans.length > 300 || !spans.every((s) => Array.isArray(s) && s.length === 2 && s.every((n) => Number.isSafeInteger(n) && n > 0) && s[1] > s[0])) throw new HttpError(400, "invalid_times");
  if (typeof timezone !== "string" || !/^[A-Za-z0-9_+\-/]{1,64}$/.test(timezone)) throw new HttpError(400, "invalid_timezone");
  if (!(await db().find("bodi_agents", { user_id: userId })).length) return;
  const row = { spans: mergeSpans(spans as [number, number][], 0, Number.MAX_SAFE_INTEGER), timezone, updated_at: iso(Date.now()) };
  if (!(await db().change("bodi_busy", { id: userId }, row)).length) await db().add("bodi_busy", { id: userId, ...row });
}
