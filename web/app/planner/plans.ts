import { useEffect, useSyncExternalStore } from "react";
import { askExtension, useExtensionInstalled } from "../app-client";
import { isExtensionOutdated, PLANNER_EXTENSION } from "@/lib/extension-version";

/** `at` is when it starts, if the person gave it a time (ISO). */
export type Plan = { id: string; task: string; minutes: number; done: boolean; at?: string };
export const planKey = (owner: string) => "bodi.plans." + owner;
function subscribe(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener("plans-changed", update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener("plans-changed", update);
  };
}
function parse(raw: string | null): Plan[] {
  try {
    return JSON.parse(raw || "[]").filter((p: Plan) => typeof p.task === "string" && typeof p.id === "string" && Number.isInteger(p.minutes) && p.minutes > 0 && p.minutes <= 90);
  } catch { return []; /* Missing or unreadable browser storage. */ }
}

export function usePlans(owner: string) {
  const key = planKey(owner);
  const raw = useSyncExternalStore(subscribe, () => {
    try { return localStorage.getItem(key); } catch { return null; }
  }, () => null);
  function save(next: Plan[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      window.dispatchEvent(new Event("plans-changed"));
      return true;
    } catch { return false; }
  }
  return { plans: parse(raw), save };
}

/** Give the Chrome extension the task list, so Bodi can speak up before a task and start it on time. */
export function usePlanSync(owner: string | undefined) {
  const version = useExtensionInstalled();
  useEffect(() => {
    if (!owner || !version || isExtensionOutdated(version, PLANNER_EXTENSION)) return;
    const send = () => {
      let raw: string | null = null;
      try { raw = localStorage.getItem(planKey(owner)); } catch { return; }
      void askExtension("planner", { request: { op: "tasks", tasks: parse(raw) } }).then(() => dispatchEvent(new Event("plans-synced")));
    };
    send();
    return subscribe(send);
  }, [owner, version]);
}
