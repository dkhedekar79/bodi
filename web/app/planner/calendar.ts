"use client";
// The calendar side of the planner. Calendars live in the Chrome extension, so links and events never reach Bodi's server.
import { useCallback, useEffect, useState } from "react";
import { askExtension, useExtensionInstalled } from "../app-client";
import { isExtensionOutdated, PLANNER_EXTENSION } from "@/lib/extension-version";

export type Kind = "work" | "meeting" | "break" | "activity";
export interface AgendaItem {
  id: string; title: string; start: number; end: number; allDay: boolean; link: string;
  from: "ical" | "notion" | "planner" | "schedule"; calendar: string; kind: Kind | null; kindBy: "you" | "rule" | "ai" | null;
  /** Minutes of this event that will run as focus mode, once planned breaks are taken out. */
  focusMinutes: number;
}
export interface CalendarInfo { id: string; type: "ical" | "notion"; name: string; error: string; readAt: number }
export interface Agenda { calendars: CalendarInfo[]; items: AgendaItem[]; prefs: { lead: number; auto: boolean; ai: boolean } }
export type PlannerRequest = { op: "get" } | { op: "link"; url: string } | { op: "notion"; token: string } | { op: "remove"; id: string }
  | { op: "kind"; title: string; kind: Kind } | { op: "prefs"; prefs: Partial<Agenda["prefs"]> };

/** "ready" once this browser's extension can hold calendars. */
export function useAgenda() {
  const version = useExtensionInstalled();
  const status = !version ? "missing" as const : isExtensionOutdated(version, PLANNER_EXTENSION) ? "outdated" as const : "ready" as const;
  const [agenda, setAgenda] = useState<Agenda | null>(null);
  const ask = useCallback(async (request: PlannerRequest): Promise<string | null> => {
    const r = await askExtension("planner", { request }, 45_000);
    if (!r.ok) return r.error ?? "That didn’t work. Try again.";
    setAgenda(r.data as Agenda);
    return null;
  }, []);
  useEffect(() => {
    if (status !== "ready") return;
    const load = () => { if (document.visibilityState === "visible") void ask({ op: "get" }); };
    load();
    const timer = setInterval(load, 60_000);
    addEventListener("plans-synced", load);
    document.addEventListener("visibilitychange", load);
    return () => { clearInterval(timer); removeEventListener("plans-synced", load); document.removeEventListener("visibilitychange", load); };
  }, [status, ask]);
  return { status, agenda, ask };
}
