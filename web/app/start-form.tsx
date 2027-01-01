"use client";
import { ArrowUp, Plus, Timer } from "./icons";
import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { chromeOnline } from "./app-client";
import type { Conns } from "./lib-client";
import { clampMinutes, type Draft, type Start } from "./use-start";
import { Button } from "./ui";

/** The number itself: press it and type. Enter or leaving it keeps what you typed, Escape puts the old one back. */
export function MinutesInput({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const undo = useRef(value);
  const shown = text ?? String(value);
  return <input className="minutes-in" type="text" inputMode="numeric" autoComplete="off" aria-label="Minutes, 1 to 90" title="Type a number" maxLength={3} value={shown}
    style={{ width: `${Math.max(1, shown.length)}ch` }}
    onFocus={(e) => { undo.current = value; e.currentTarget.select(); }}
    onChange={(e) => {
      const next = e.target.value.replace(/\D/g, "");
      setText(next);
      if (Number(next)) onChange(clampMinutes(Number(next)));
    }}
    onBlur={() => setText(null)}
    onKeyDown={(e) => {
      if (e.key === "Escape") { e.stopPropagation(); onChange(undo.current); setText(null); e.currentTarget.select(); }
      else if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); setText(null); onChange(clampMinutes(value + (e.key === "ArrowUp" ? 1 : -1) || 1)); }
    }} />;
}

/** How long, as one smooth line you drag, with a number you can type over. */
export function Minutes({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  return (
    <div className="minutes" style={{ "--at": (Math.min(90, Math.max(5, value)) - 5) / 85 } as React.CSSProperties}>
      <span><MinutesInput value={value} onChange={onChange} /> min</span>
      <input type="range" aria-label="How long" min={5} max={90} step={5} value={value} aria-valuetext={`${value} minutes`} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

/** The box you tell Bodi things in. `time` is off where the length is set another way, the stopwatch switch stays; `chips` are one-press ways to fill it. */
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
          {time && (s.mode === "stopwatch" ? <span className="counts-up">Counts up</span> : <Minutes value={s.minutes} onChange={s.setMinutes} />)}
          <button type="button" className="mode-pill" aria-pressed={s.mode === "stopwatch"} onClick={() => s.setMode(s.mode === "stopwatch" ? "timer" : "stopwatch")}><Timer size={16} strokeWidth={1.8} aria-hidden="true" />Stopwatch</button>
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
