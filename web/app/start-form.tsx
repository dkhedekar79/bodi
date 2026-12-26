"use client";
import { ArrowUp, Plus } from "lucide-react";
import Link from "next/link";
import { useRef, type ReactNode } from "react";
import { chromeOnline } from "./app-client";
import type { Conns } from "./lib-client";
import type { Draft, Start } from "./use-start";
import { Button } from "./ui";

/** How long, as one smooth line you drag. */
export function Minutes({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  return (
    <label className="minutes" style={{ "--at": (Math.min(90, Math.max(5, value)) - 5) / 85 } as React.CSSProperties}>
      <span aria-hidden="true"><b>{value}</b> min</span>
      <input type="range" aria-label="How long" min={5} max={90} step={5} value={value} aria-valuetext={`${value} minutes`} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** The box you tell Bodi things in. `time` is off where the length is set another way; `chips` are one-press ways to fill it. */
export default function StartForm({ s, conns, id, time = true, chips = [], onSave, placeholder = "What are we working on?" }: {
  s: Start; conns: Conns | null; id: string; time?: boolean; chips?: Draft[]; /** Puts it on the list instead of starting. */ onSave?: (d: Draft) => void; placeholder?: string;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  if (s.waiting !== null && s.waiting < 45_000) return (
    <div className="prompt-wrap"><div className="pending-launch" role="status"><span className="spin" aria-hidden="true" />
      <div>Waiting for Chrome to start the timer…
        {s.waiting > 10_000 && <p className="start-hint">Keep the paired browser open. <Link className="link" href="/account#devices">Check connection</Link></p>}</div></div></div>
  );
  // An empty box asks for words rather than showing dead buttons.
  const withTask = (go: () => void) => () => { if (s.clean) go(); else box.current?.focus(); };
  let note: ReactNode = null;
  if (s.waiting !== null && s.waiting < 300_000) note = "Chrome hasn’t confirmed yet. Check your browser before trying again.";
  else if (!chromeOnline(conns)) note = <>Timer only for now. <Link className="link" href="/onboarding?step=chrome">Connect Chrome</Link> to block distractions.</>;
  return (
    <form className="prompt-wrap" id={`${id}-focus`} onSubmit={(e) => { e.preventDefault(); withTask(s.plan)(); }}>
      <div className="prompt">
        <div className="prompt-text">
          <span aria-hidden="true">{s.task} </span>
          <textarea ref={box} id={`${id}-task`} aria-label="What are we working on?" rows={1} value={s.task} maxLength={200} placeholder={placeholder} autoComplete="off"
            onChange={(e) => s.setTask(e.target.value.replace(/\n/g, " "))}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
        </div>
        <div className="prompt-row">
          {time && <Minutes value={s.minutes} onChange={s.setMinutes} />}
          {onSave && s.clean && <Button variant="ghost" className="prompt-save" onClick={() => { onSave({ task: s.clean, minutes: s.minutes }); s.pick({ task: "", minutes: s.minutes }); box.current?.focus(); }}><Plus size={17} strokeWidth={1.8} aria-hidden="true" />Save for later</Button>}
          <span className="prompt-go">
            <Button variant="ghost" busy={s.busy} disabled={s.busy} onClick={withTask(() => void s.start())}>{s.busy ? "Starting" : "Just start"}</Button>
            <Button type="submit" variant="primary" disabled={s.busy}>See what Bodi can do for you<ArrowUp size={18} strokeWidth={2.200} aria-hidden="true" /></Button>
          </span>
        </div>
      </div>
      {chips.length > 0 && <ul className="prompt-chips" aria-label="Or pick one of these">{chips.map((c) => <li key={c.task}><button type="button" aria-pressed={c.task === s.task} onClick={() => s.pick({ task: c.task, minutes: c.minutes })}><span>{c.task}</span><small>{c.minutes} min</small></button></li>)}</ul>}
      {note && <p className="prompt-note" role={s.waiting !== null ? "status" : undefined}>{note}</p>}
      {s.error && <p className="form-error" role="alert">{s.error}</p>}
    </form>
  );
}
