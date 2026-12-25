"use client";
import Link from "next/link";
import { useState } from "react";
import { chromeOnline, controls, markLaunchQueued, useLaunchTime, useNow } from "./app-client";
import { ApiError, type Conns } from "./lib-client";
import { openBodiPlan } from "./bodi-pet";
import { FocusTimer } from "./focus-timer";
import { Button } from "./ui";

const LENGTHS = [25, 45, 60];

/** Start a focus block from Home or the Focus page. */
export default function StartForm({ conns, onStarted, initial, submitLabel = "Just start the timer", idPrefix = "start", preview = false }: { preview?: boolean; conns: Conns | null; onStarted: (task: string) => void | Promise<void>; initial?: { task: string; minutes: number }; submitLabel?: string; idPrefix?: string }) {
  const [task, setTask] = useState(initial?.task ?? "");
  const [minutes, setMinutes] = useState(initial?.minutes ?? 25);
  const [custom, setCustom] = useState(initial && !LENGTHS.includes(initial.minutes) ? String(initial.minutes) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const online = chromeOnline(conns);
  const queuedAt = useLaunchTime();
  const now = useNow();
  const waiting = queuedAt && now ? now - queuedAt : 0;
  const duration = custom ? Math.min(90, Math.max(1, Math.round(Number(custom) || 0))) : minutes;
  // The main button, and Enter: Bodi says what he'll set up, and the timer starts once you agree.
  const plan = (e: React.FormEvent) => {
    e.preventDefault();
    const t = task.replace(/\s+/g, " ").trim();
    if (t && duration && !busy) openBodiPlan({ task: t, minutes: duration });
  };
  const start = async () => {
    const t = task.replace(/\s+/g, " ").trim();
    if (!t || !duration || busy) return;
    setBusy(true); setError(null);
    try {
      if (await controls.start(conns, t, duration) === "chrome") markLaunchQueued();
      await onStarted(t);
    } catch (err) {
      setError(err instanceof ApiError ? err.message.replace(/_/g, " ") : "That didn’t start. Check your connection and let’s try again.");
    } finally { setBusy(false); }
  };
  if (queuedAt && waiting < 45000) return (
    <div className="pending-launch" role="status">
      <span className="spin" aria-hidden="true" />
      <div>Waiting for Chrome to start the timer…
        {waiting > 10000 && <p className="start-hint">Keep the paired browser open. <Link className="link" href="/account#devices">Check connection</Link></p>}
      </div>
    </div>
  );
  return (
    <form id={`${idPrefix}-focus`} className="launch-form" onSubmit={plan}>
      {waiting >= 45000 && waiting < 300000 && <p role="status" className="start-hint">Chrome hasn’t confirmed yet. Check your browser before trying again.</p>}
      {preview && <FocusTimer time={`${String(duration).padStart(2, "0")}:00`} idle />}
      <div className="composer">
        <label htmlFor={`${idPrefix}-task`}>What are we working on?</label>
        <input id={`${idPrefix}-task`} className="task-input" value={task} onChange={(e) => setTask(e.target.value)} maxLength={200} placeholder="Write the first paragraph" autoComplete="off" required />
        <div className="start-row">
          <div className="seg seg-pick" role="group" aria-label="Session length">
            {LENGTHS.map((m) => <button key={m} type="button" aria-pressed={!custom && minutes === m} onClick={() => { setMinutes(m); setCustom(""); }}>{m} min</button>)}
            <label data-on={!!custom || undefined}><input aria-label="Another length, in minutes" type="number" min={1} max={90} inputMode="numeric" placeholder="Other" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 2))} />{custom && " min"}</label>
          </div>
          <div className="start-buttons">
            <Button className="just-start" disabled={!task.trim() || !duration} busy={busy} onClick={() => void start()}>{busy ? "Starting" : submitLabel}</Button>
            <Button type="submit" variant="primary" disabled={busy || !task.trim() || !duration}>See what Bodi can do for you</Button>
          </div>
        </div>
      </div>
      <p className="blocking-note">{online ? "Distractions are blocked while you focus." : <>Timer only for now. <Link className="link" href="/onboarding?step=chrome">Connect Chrome</Link> to block distractions.</>}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}
