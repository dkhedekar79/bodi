"use client";
// Someone sent to log in from an agent's request finds their way back to it, in this tab, within half an hour.
const KEY = "bodi.back";
export function comeBackTo(path: string) { try { sessionStorage.setItem(KEY, JSON.stringify({ path, at: Date.now() })); } catch { /* they can start again from the app */ } }
export function takeComeBack(): string | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) || "null") as { path?: unknown; at?: unknown } | null;
    sessionStorage.removeItem(KEY);
    return typeof v?.path === "string" && v.path.startsWith("/connect?") && Date.now() - Number(v.at) < 30 * 60_000 ? v.path : null;
  } catch { return null; }
}
