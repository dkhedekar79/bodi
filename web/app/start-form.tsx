"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { chromeOnline } from "./app-client";
import type { Conns } from "./lib-client";
import type { Start } from "./use-start";
import { Button } from "./ui";

const LENGTHS = [15, 25, 45, 60, 90];

/** The headline you finish: what to work on, how long, go. `times` is off where the length is set another way. */
export default function StartForm({ s, conns, kicker, id, times = true }: { s: Start; conns: Conns | null; kicker?: ReactNode; id: string; times?: boolean }) {
  if (s.waiting !== null && s.waiting < 45_000) return (
    <div className="say"><div className="pending-launch" role="status"><span className="spin" aria-hidden="true" />
      <div>Waiting for Chrome to start the timer…
        {s.waiting > 10_000 && <p className="start-hint">Keep the paired browser open. <Link className="link" href="/account#devices">Check connection</Link></p>}</div></div></div>
  );
  const none = !s.clean;
  return (
    <form className="say" id={`${id}-focus`} onSubmit={(e) => { e.preventDefault(); s.plan(); }}>
      <label className="say-kicker" htmlFor={`${id}-task`}>{kicker ?? "What are we working on?"}</label>
      <div className="say-task" data-size={s.task.length > 70 ? "l" : s.task.length > 28 ? "m" : "s"}>
        <span aria-hidden="true">{s.task || "Type it here"} </span>
        <textarea id={`${id}-task`} rows={1} value={s.task} maxLength={200} required placeholder="Type it here" autoComplete="off" spellCheck={false}
          onChange={(e) => s.setTask(e.target.value.replace(/\n/g, " "))} onFocus={(e) => { if (!s.typed) e.target.select(); }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
      </div>
      {times && <div className="say-times glass" role="group" aria-label="How long, in minutes">
        {[...new Set([...LENGTHS, s.minutes])].sort((a, b) => a - b).map((m) => <button key={m} type="button" aria-pressed={m === s.minutes} onClick={() => s.setMinutes(m)}>{m}{m === s.minutes && " min"}</button>)}
      </div>}
      <div className="say-go">
        <Button type="submit" variant="primary" disabled={s.busy || none}>See what Bodi can do for you</Button>
        <Button disabled={none} busy={s.busy} onClick={() => void s.start()}>{s.busy ? "Starting" : "Just start the timer"}</Button>
      </div>
      {s.waiting !== null && s.waiting < 300_000 ? <p role="status" className="say-note">Chrome hasn’t confirmed yet. Check your browser before trying again.</p>
        : <p className="say-note">{chromeOnline(conns) ? "Distractions are blocked while you focus." : <>Timer only for now. <Link className="link" href="/onboarding?step=chrome">Connect Chrome</Link> to block distractions.</>}</p>}
      {s.error && <p className="form-error" role="alert">{s.error}</p>}
    </form>
  );
}
