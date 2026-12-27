"use client";
// Agents someone has let in, and what those agents sent. Shared by the menu, the planner and Settings.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { AgentInfo, AgentItem } from "@/lib/agents";
import { askExtension, useExtensionInstalled } from "./app-client";
import { api, ApiError } from "./lib-client";
import type { Agenda } from "./planner/calendar";
import { reloadPlans } from "./planner/plans";

interface State { owner: string; agents: AgentInfo[]; items: AgentItem[]; ready: boolean; /** The database has no room for agents yet. */ off: boolean }
type Answer = { agents: AgentInfo[]; items: AgentItem[] };
const EMPTY: State = { owner: "", agents: [], items: [], ready: false, off: false };
let state = EMPTY, revision = 0;
const subs = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; subs.forEach((f) => f()); };
const watch = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

async function load(owner: string) {
  if (state.owner !== owner) set({ ...EMPTY, owner });
  const mine = revision;
  try {
    const r = await api<Answer>("/api/agents");
    if (mine === revision && state.owner === owner) set({ ...r, ready: true, off: false });
  } catch (e) { if (state.owner === owner && e instanceof ApiError && e.code === "database_update_needed") set({ ready: true, off: true }); }
}
async function send(body: Record<string, unknown>): Promise<boolean> {
  const mine = ++revision;
  try { const r = await api<Answer>("/api/agents", { method: "POST", body }); if (mine === revision) set(r); return true; }
  catch { return false; }
}
export async function decide(action: "add" | "dismiss" | "back" | "seen", ids: string[]): Promise<boolean> {
  const ok = await send({ action, ids });
  if (ok && action !== "seen") await reloadPlans();
  return ok;
}
export const setAuto = (id: string, auto: boolean) => send({ action: "auto", id, auto });
export const disconnectAgent = (id: string) => send({ action: "disconnect", id });

export const useAgents = () => useSyncExternalStore(watch, () => state, () => EMPTY);
/** Things only the person can answer, and things that went in by themselves since they last looked. */
export const pendingOf = (s: State) => ({ waiting: s.items.filter((i) => i.state === "waiting").reverse(), fresh: s.items.filter((i) => i.state === "added" && !i.seen) });

const DAY = 86400_000;
/** Keeps the list fresh and, while an agent is connected, tells the server when the calendar is busy: start and end, never what. */
export function useAgentSync(owner: string | undefined) {
  const s = useAgents(), installed = useExtensionInstalled();
  const any = s.owner === owner && s.agents.length > 0;
  useEffect(() => {
    if (!owner) return;
    const refresh = () => { if (document.visibilityState === "visible") void load(owner); };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(refresh, 60_000);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [owner]);
  const share = useCallback(async () => {
    const r = await askExtension("planner", { request: { op: "get" } }, 45_000);
    const items = (r.data as Agenda | undefined)?.items;
    if (!r.ok || !items) return;
    const now = Date.now();
    const spans = items.filter((x) => x.from !== "planner" && !x.allDay && x.end > now && x.start < now + 14 * DAY && x.end > x.start).slice(0, 300).map((x) => [Math.round(x.start), Math.round(x.end)]);
    await api("/api/agents", { method: "POST", body: { action: "busy", spans, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } }).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!any || !installed) return;
    void share();
    const timer = setInterval(() => void share(), 10 * 60_000);
    return () => clearInterval(timer);
  }, [any, installed, share]);
}
