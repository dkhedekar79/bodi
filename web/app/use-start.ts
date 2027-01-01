"use client";
// Starting a block from Home or Focus: what's written, how long, and the two ways to go.
import { useState } from "react";
import { controls, markLaunchQueued, useLaunchTime, useNow } from "./app-client";
import { ApiError, type Conns } from "./lib-client";
import { openBodiPlan } from "./bodi-pet";

export interface Draft { task: string; minutes: number }
export type Mode = "timer" | "stopwatch";
export const clampMinutes = (m: number) => Math.min(90, Math.max(1, Math.round(m) || 25));

/** `suggested` fills the sentence until you type or pick, so it can arrive late or change without wiping your words. */
export function useStart({ suggested, conns, onStarted, counting = false }: { suggested?: Draft; /** Open on the stopwatch. */ counting?: boolean; conns: Conns | null; onStarted: (task: string) => void | Promise<void> }) {
  const [draft, setDraft] = useState<{ task?: string; minutes?: number }>({});
  const [mode, setMode] = useState<Mode>(counting ? "stopwatch" : "timer");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const task = draft.task ?? suggested?.task ?? "";
  const minutes = clampMinutes(draft.minutes ?? suggested?.minutes ?? 25);
  const clean = task.replace(/\s+/g, " ").trim();
  const queuedAt = useLaunchTime();
  const now = useNow();
  const waiting = queuedAt && now ? Math.max(0, now - queuedAt) : null;

  const start = async () => {
    if (!clean || busy) return;
    setBusy(true); setError(null);
    try {
      if (await controls.start(conns, clean, minutes, mode === "stopwatch") === "chrome") markLaunchQueued();
      await onStarted(clean);
    } catch (e) {
      setError(e instanceof ApiError ? e.message.replace(/_/g, " ") : "That didn’t start. Check your connection and let’s try again.");
    } finally { setBusy(false); }
  };
  return {
    task, minutes, mode, setMode, clean, busy, error, waiting, start, typed: draft.task !== undefined,
    /** Bodi says what he'll set up; the timer starts once you agree. */
    plan: () => { if (clean && !busy) openBodiPlan({ task: clean, minutes, stopwatch: mode === "stopwatch" }); },
    setTask: (t: string) => setDraft((d) => ({ ...d, task: t, minutes: d.minutes ?? minutes })),
    setMinutes: (m: number) => setDraft((d) => ({ ...d, minutes: clampMinutes(m) })),
    pick: (d: Draft) => setDraft(d),
  };
}
export type Start = ReturnType<typeof useStart>;
