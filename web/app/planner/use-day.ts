"use client";
// What the planner needs to pick times: calendar events (from the extension, never sent anywhere), working hours and best hour.
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { bestHour, DEFAULT_HOURS, type Busy, type Hours } from "@/lib/day-plan";
import type { FocusBlock } from "../app-client";
import { api } from "../lib-client";
import type { Agenda } from "./calendar";

const HOURS_KEY = "bodi.hours";
const subs = new Set<() => void>();
const watch = (cb: () => void) => { subs.add(cb); addEventListener("storage", cb); return () => { subs.delete(cb); removeEventListener("storage", cb); }; };
const readHours = () => { try { return localStorage.getItem(HOURS_KEY); } catch { return null; } };
export function useHours(): [Hours, (h: Hours) => void] {
  const raw = useSyncExternalStore(watch, readHours, () => null);
  const hours = useMemo(() => {
    try {
      const h = JSON.parse(raw ?? "") as Hours;
      if (Number.isInteger(h.start) && Number.isInteger(h.end) && h.start >= 0 && h.end <= 23 && h.start < h.end) return h;
    } catch { /* not set yet */ }
    return DEFAULT_HOURS;
  }, [raw]);
  return [hours, (h) => { try { localStorage.setItem(HOURS_KEY, JSON.stringify(h)); } catch { /* kept for this page only */ } subs.forEach((f) => f()); }];
}

/** Calendar events that take up time. Tasks from this list are left out: the planner already knows them. */
export const busyFrom = (agenda: Agenda | null): Busy[] =>
  (agenda?.items ?? []).filter((x) => !x.allDay && x.from !== "planner").map(({ start, end }) => ({ start, end }));

export function useBlocks() {
  const [blocks, setBlocks] = useState<FocusBlock[] | null>(null);
  useEffect(() => {
    let stop = false;
    api<{ blocks: FocusBlock[] }>(`/api/history?tz=${new Date().getTimezoneOffset()}`)
      .then((h) => { if (!stop) setBlocks(h.blocks); }, () => { if (!stop) setBlocks([]); });
    return () => { stop = true; };
  }, []);
  return blocks;
}
export function useBestHour(blocks: FocusBlock[] | null) {
  // Counted back from the last block, so a quiet month doesn't make Bodi forget.
  return useMemo(() => (blocks?.length ? bestHour(blocks, Math.max(...blocks.map((b) => Date.parse(b.startedAt)))) : null), [blocks]);
}
export const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });
export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
