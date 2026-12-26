"use client";
// The landscape behind every page. It lives in the root layout, so moving between pages changes its strength instead of redrawing it.
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import "./alpine.css";

export type Scene = "onboarding" | "home" | "tasks" | "progress" | "settings";
const SCENES: Record<string, Scene> = {
  onboarding: "onboarding", login: "onboarding", signup: "onboarding", welcome: "onboarding",
  dashboard: "home", lockin: "home", planner: "tasks", review: "tasks", challenges: "progress", progress: "progress",
};

const subs = new Set<() => void>();
const watch = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function AlpineEnvironment() {
  const page = usePathname().split("/")[1];
  const still = useStill();
  useEffect(() => { document.documentElement.toggleAttribute("data-still", still); }, [still]);
  return (
    <div className="alpine" data-scene={SCENES[page] ?? "settings"} aria-hidden="true">
      <i className="alpine-sky" /><i className="alpine-stars" /><i className="alpine-far" /><i className="alpine-haze" />
      <i className="alpine-clouds" /><i className="alpine-near" /><i className="alpine-veil" /><i className="alpine-side" /><i className="alpine-centre" />
    </div>
  );
}

// ---------- "Keep the background still", in Settings ----------
const STILL = "bodi.still";
const readStill = () => { try { return localStorage.getItem(STILL) === "1"; } catch { return false; } };
export const useStill = () => useSyncExternalStore(watch, readStill, () => false);
export function setStill(on: boolean) {
  try { if (on) localStorage.setItem(STILL, "1"); else localStorage.removeItem(STILL); } catch { /* storage off */ }
  subs.forEach((f) => f());
}
