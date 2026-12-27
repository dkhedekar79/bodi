"use client";
// The task list, shared by every page in the tab. It lives on the server (lib/tasks.ts). Where the database hasn't been
// updated yet it stays in this browser, as it used to, and moves up by itself once it can.
import { useEffect, useSyncExternalStore } from "react";
import type { Task } from "@/lib/tasks";
import { isExtensionOutdated, PLANNER_EXTENSION } from "@/lib/extension-version";
import { askExtension, useExtensionInstalled } from "../app-client";
import { api, ApiError } from "../lib-client";

export type Plan = Task;
interface State { owner: string; plans: Plan[]; ready: boolean; where: "server" | "browser"; problem: string | null }
const EMPTY: State = { owner: "", plans: [], ready: false, where: "server", problem: null };
let state = EMPTY;
const subs = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; subs.forEach((f) => f()); };
const watch = (cb: () => void) => { subs.add(cb); return () => { subs.delete(cb); }; };

export const planKey = (owner: string) => "bodi.plans." + owner;
function readBrowser(owner: string): Plan[] {
  try {
    return JSON.parse(localStorage.getItem(planKey(owner)) || "[]").filter((p: Plan) => typeof p.task === "string" && typeof p.id === "string" && Number.isInteger(p.minutes) && p.minutes > 0 && p.minutes <= 90);
  } catch { return []; /* Missing or unreadable browser storage. */ }
}
const post = (save: Plan[], remove: string[] = []) => api<{ tasks: Plan[] }>("/api/tasks", { method: "POST", body: { save, remove } });

// Saves run one after another; a refresh that started before a save finished is thrown away.
let revision = 0;
let queue: Promise<unknown> = Promise.resolve();
async function load(owner: string) {
  const mine = revision;
  try {
    let { tasks } = await api<{ tasks: Plan[] }>("/api/tasks");
    const old = readBrowser(owner);
    if (old.length) {
      // Tasks from before the list lived on the server. They leave this browser only once they're saved.
      ({ tasks } = await post(old.slice(-200)));
      localStorage.removeItem(planKey(owner));
    }
    if (mine === revision && state.owner === owner) set({ plans: tasks, ready: true, where: "server", problem: null });
  } catch (e) {
    if (state.owner !== owner) return;
    if (e instanceof ApiError && e.code === "database_update_needed") set({ plans: readBrowser(owner), ready: true, where: "browser", problem: null });
    else if (!state.ready) set({ ready: true, problem: "Couldn’t load your tasks. Retrying…" });
  }
}

/** Shows the change straight away, then saves it. If saving fails, the list goes back to what the server has. */
function save(next: Plan[]): boolean {
  const { owner, plans, where } = state;
  if (!owner) return false;
  const before = new Map(plans.map((p) => [p.id, p])), after = new Set(next.map((p) => p.id));
  if (where === "browser") {
    try { localStorage.setItem(planKey(owner), JSON.stringify(next)); } catch { return false; }
    set({ plans: next });
    return true;
  }
  const changed = next.filter((p) => JSON.stringify(before.get(p.id)) !== JSON.stringify(p));
  const removed = plans.filter((p) => !after.has(p.id)).map((p) => p.id);
  if (!changed.length && !removed.length) return true;
  const mine = ++revision;
  set({ plans: next, problem: null });
  queue = queue.then(() => post(changed, removed)).then(
    ({ tasks }) => { if (mine === revision && state.owner === owner) set({ plans: tasks }); },
    async (e) => {
      await load(owner);
      set({ problem: e instanceof ApiError && e.status < 500 && e.status !== 429 ? e.message : "Couldn’t save that change. Check your connection and try again." });
    });
  return true;
}

export function usePlans(owner: string) {
  const s = useSyncExternalStore(watch, () => state, () => EMPTY);
  useEffect(() => {
    if (!owner) return;
    if (state.owner !== owner) { revision++; set({ ...EMPTY, owner }); }
    const refresh = () => { if (document.visibilityState === "visible") void load(owner); };
    refresh();
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [owner]);
  const mine = s.owner === owner ? s : EMPTY;
  return { plans: mine.plans, ready: mine.ready, where: mine.where, problem: mine.problem, save };
}

/** Give the Chrome extension the task list, so Bodi can speak up before a task and start it on time. */
export function usePlanSync(owner: string | undefined) {
  const version = useExtensionInstalled();
  const { plans, ready } = usePlans(owner ?? "");
  useEffect(() => {
    if (!owner || !ready || !version || isExtensionOutdated(version, PLANNER_EXTENSION)) return;
    let stop = false;
    void (async () => {
      // First bring in what was ticked or typed on the extension's own Home, then hand the full list back.
      const r = await askExtension("planner", { request: { op: "get" } }, 45_000);
      const home = (r.data as { home?: { marks: Record<string, boolean>; added: string[] } } | undefined)?.home;
      if (stop) return;
      let next = plans;
      if (home) {
        next = plans.map((p) => (typeof home.marks[p.id] === "boolean" && home.marks[p.id] !== p.done
          ? { ...p, done: home.marks[p.id], doneAt: home.marks[p.id] ? new Date().toISOString() : undefined } : p));
        const have = new Set(next.filter((p) => !p.done).map((p) => p.task.toLowerCase()));
        for (const text of home.added) if (!have.has(text.toLowerCase())) next = [...next, { id: crypto.randomUUID(), task: text.slice(0, 200), minutes: 25, done: false }];
        if (next.length !== plans.length || next.some((p, i) => p !== plans[i])) save(next);
      }
      const list = [...next].sort((a, b) => Number(a.done) - Number(b.done)).map(({ id, task, minutes, done, at, due }) => ({ id, task, minutes, done, at, due }));
      await askExtension("planner", { request: { op: "tasks", tasks: list } });
      dispatchEvent(new Event("plans-synced"));
    })();
    return () => { stop = true; };
  }, [owner, ready, plans, version]);
}

/** The server changed the list by itself (an agent's step was accepted): read it again. */
export async function reloadPlans() { if (state.owner) { await queue; revision++; await load(state.owner); } }
