"use client";
import Link from "next/link";
import { useState } from "react";
import { PLANNER_EXTENSION } from "@/lib/extension-version";
import { addDays, dayKey, planDay, type Placed } from "@/lib/day-plan";
import type { Part } from "@/lib/split-task";
import { AppShell, Spinner } from "../app-shell";
import { minutesLabel, useLive } from "../app-client";
import { api, ApiError } from "../lib-client";
import { usePlans, type Plan } from "./plans";
import { useAgenda } from "./calendar";
import { AgendaList, CalendarSettings, ConnectCalendar } from "./agenda";
import { Replan } from "./replan";
import { busyFrom, hourLabel, timeLabel, useBestHour, useBlocks, useHours } from "./use-day";

const dateInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const when = (at: string) => new Date(at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
const deadline = (due: string) => {
  const today = dayKey(Date.now());
  return due < today ? "overdue" : due === today ? "due today" : due === dayKey(addDays(Date.now(), 1)) ? "due tomorrow"
    : `due ${new Date(`${due}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;
};
type Draft = { placed: Placed[]; left: string[]; tomorrow: boolean };

export default function Planner() {
  const { me, live } = useLive(4000);
  const { plans, save, ready, where, problem } = usePlans(me?.id ?? "");
  const [editing, edit] = useState<string | null>(null);
  const [task, setTask] = useState("");
  const [length, setLength] = useState("25");
  const [at, setAt] = useState("");
  const [due, setDue] = useState("");
  const [error, setError] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [split, setSplit] = useState<{ id: string; parts: Part[] | null; error?: string } | null>(null);
  const { status, agenda, ask } = useAgenda();
  const [hours, setHours] = useHours();
  const best = useBestHour(useBlocks());
  const open = plans.filter(p => !p.done);
  const timed = open.filter(p => p.at).sort((a, b) => a.at!.localeCompare(b.at!)), loose = open.filter(p => !p.at);
  const closed = plans.filter(p => p.done);
  const running = live?.session.status === "active" || live?.session.status === "break";
  const reading = status === "ready" && !agenda;
  function prepare(p?: Plan) {
    edit(p?.id ?? null);
    setTask(p?.task ?? "");
    setLength(String(p?.minutes ?? 25));
    setAt(p?.at ? dateInput(new Date(p.at)) : "");
    setDue(p?.due ?? "");
    document.getElementById("plan-task")?.focus();
  }
  function update(next: Plan[]) {
    const ok = save(next);
    setError(!ok);
    return ok;
  }
  function suggest(tomorrow = false) {
    const now = Date.now();
    const day = tomorrow ? addDays(now, 1) : now;
    setDraft({ ...planDay({ tasks: plans, busy: busyFrom(agenda), hours, now, best, day }), tomorrow });
  }
  async function breakUp(p: Plan) {
    setSplit({ id: p.id, parts: null });
    try {
      const { parts } = await api<{ parts: Part[] }>("/api/tasks/split", { method: "POST", body: { task: p.task } });
      setSplit(s => s?.id === p.id ? { id: p.id, parts } : s);
    } catch (e) {
      setSplit(s => s?.id === p.id ? { id: p.id, parts: null, error: e instanceof ApiError && e.status === 429 ? "That’s a lot of splitting. Give it a minute." : "Couldn’t split that just now. Try again." } : s);
    }
  }
  function row(p: Plan) {
    return (
      <li key={p.id} className="plan-row">
        <input type="checkbox" checked={p.done} aria-label={`Complete ${p.task}`}
          onChange={() => update(plans.map(item => item.id === p.id ? { ...item, done: !p.done, doneAt: p.done ? undefined : new Date().toISOString() } : item))}/>
        <button className="plan-title" onClick={() => prepare(p)} title="Edit task">{p.task}
          <small>{p.at && !p.done ? `${when(p.at)} · ` : ""}{p.minutes} min{p.due && !p.done ? ` · ${deadline(p.due)}` : ""} · Edit</small></button>
        {!p.done && <button type="button" className="link plan-split" onClick={() => void breakUp(p)}>Split</button>}
        {!running && !p.done && <Link className="btn-quiet" href={`/dashboard?plan=${p.id}`}>Focus</Link>}
        <button className="remove" aria-label={`Remove ${p.task}`} onClick={() => {
          if (update(plans.filter(item => item.id !== p.id)) && p.id === editing) prepare();
        }}>×</button>
        {split?.id === p.id && <div className="plan-parts" role="status">
          {split.error ? <p>{split.error}</p> : !split.parts ? <p><span className="spin" aria-hidden="true" /> Splitting it into blocks…</p> : <>
            <ol>{split.parts.map((x, i) => <li key={i}>{x.task} <small>{x.minutes} min</small></li>)}</ol>
            <button type="button" className="btn-main" onClick={() => {
              const parts = split.parts!.map(x => ({ id: crypto.randomUUID(), task: x.task, minutes: x.minutes, done: false, due: p.due }));
              if (update(plans.flatMap(item => item.id === p.id ? parts : [item]))) setSplit(null);
            }}>Use these {split.parts.length} instead</button></>}
          <button type="button" className="link" onClick={() => setSplit(null)}>Keep it as one</button>
        </div>}
      </li>
    );
  }
  const name = (id: string) => plans.find(p => p.id === id);
  return (
    <AppShell active="planner" me={me}>
      {!me || !live || !ready ? <Spinner /> : <div className="station">
        <header className="plan-heading">
          <div><h1>Planner</h1>
            <p className="lede">Your calendar and your tasks in one place.{where === "browser" && " Tasks are saved in this browser."}</p></div>
          <Link className="link" href="/review">Weekly review</Link>
        </header>
        <Replan plans={plans} save={update} live={live} agenda={agenda} waiting={reading} />
        <form className="plan-add" onSubmit={e => {
          e.preventDefault();
          if (!task.trim()) return;
          const data = { task: task.trim().replace(/\s+/g, " "), minutes: Number(length), at: at ? new Date(at).toISOString() : undefined, due: due || undefined };
          if (update(editing ? plans.map(p => p.id === editing ? { ...p, ...data } : p)
            : [...plans, { ...data, id:crypto.randomUUID(), done:false }])) prepare();
        }}>
          <input id="plan-task" className="task-input" placeholder="Add a task" aria-label="Task" required maxLength={200} value={task} onChange={e => setTask(e.target.value)}/>
          <button className="btn-main" disabled={!task.trim()}>{editing ? "Save" : "Add"}</button>
          <div className="plan-more">
            <label>Length <input type="number" aria-label="Minutes" min={1} max={90} required value={length} onChange={e => setLength(e.target.value)}/> min</label>
            <label className="plan-when">Starts <input type="datetime-local" aria-label="Starts at (optional)" value={at} onChange={e => setAt(e.target.value)}/></label>
            <label className="plan-when">Due <input type="date" aria-label="Due (optional)" value={due} onChange={e => setDue(e.target.value)}/></label>
          </div>
        </form>
        {editing && <button className="link" onClick={() => prepare()}>Cancel edit</button>}
        {(error || problem) && <p role="alert">{problem ?? "Couldn’t save your plan. Check browser storage."}</p>}
        {running && <Link className="link" href="/lockin">Return to your current session</Link>}

        <section className="route-list" aria-labelledby="day-title">
          <div className="panel-head"><h2 id="day-title">Tasks</h2><span>{minutesLabel(open.reduce((n,p) => n+p.minutes,0))} planned</span></div>
          {draft ? <div className="day-draft" role="status">
            {draft.placed.length ? <>
              <p>{draft.tomorrow ? "Here’s how tomorrow could go." : "Here’s how today could go."} Nothing is saved until you say so.</p>
              <ol>{draft.placed.map(x => <li key={x.id}><b>{timeLabel(x.at)}</b><span>{name(x.id)?.task}<small>{name(x.id)?.minutes} min{name(x.id)?.due && ` · ${deadline(name(x.id)!.due!)}`}</small></span></li>)}</ol>
              {draft.left.length > 0 && <p className="start-hint">Doesn’t fit {draft.tomorrow ? "tomorrow" : "today"}: {draft.left.map(id => name(id)?.task).join(", ")}.</p>}
              <div className="setting-actions"><button type="button" className="btn-main" onClick={() => {
                const times = new Map(draft.placed.map(x => [x.id, x.at]));
                if (update(plans.map(p => times.has(p.id) ? { ...p, at: times.get(p.id) } : p))) setDraft(null);
              }}>Use this plan</button><button type="button" className="btn-quiet" onClick={() => setDraft(null)}>Not now</button></div>
            </> : <>
              <p>{draft.tomorrow ? "Tomorrow is already full." : `There’s no room left before your day ends at ${hourLabel(hours.end)}.`}</p>
              <div className="setting-actions">{!draft.tomorrow && <button type="button" className="btn-main" onClick={() => suggest(true)}>Plan tomorrow instead</button>}
                <button type="button" className="btn-quiet" onClick={() => setDraft(null)}>Close</button></div></>}
          </div> : loose.length > 0 && <div className="day-start">
            <button type="button" className="btn-main" disabled={reading} onClick={() => suggest()}>Plan my day</button>
            <span>Between <select aria-label="Day starts" value={hours.start} onChange={e => { const start = Number(e.target.value); setHours({ start, end: Math.max(hours.end, start + 1) }); }}>
              {Array.from({ length: 23 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</select> and <select aria-label="Day ends" value={hours.end} onChange={e => { const end = Number(e.target.value); setHours({ end, start: Math.min(hours.start, end - 1) }); }}>
              {Array.from({ length: 23 }, (_, h) => <option key={h + 1} value={h + 1}>{hourLabel(h + 1)}</option>)}</select>, around your calendar{best !== null && <>, with the longest job at {hourLabel(best)}, your best hour</>}.</span>
          </div>}
          {open.length ? <ul>{[...timed, ...loose].map(row)}</ul> : <p className="start-hint">{closed.length ? "All caught up." : "Try a small first step, like “Outline the launch post”."}</p>}
          {!!closed.length && <details><summary>Completed ({closed.length})</summary><ul>{closed.map(row)}</ul></details>}
        </section>
        <section className="route-list agenda" aria-labelledby="agenda-title">
          <div className="panel-head"><h2 id="agenda-title">Coming up</h2></div>
          {status !== "ready" ? <p className="start-hint">{status === "missing"
            ? <>Your calendar comes in through Bodi for Chrome. <Link className="link" href="/onboarding?step=chrome">Connect Chrome</Link></>
            : <>Update Bodi for Chrome to {PLANNER_EXTENSION} or later to bring in your calendar.</>}</p>
          : !agenda ? <Spinner label="Reading your calendar" /> : <>
            {agenda.items.length > 0 || agenda.calendars.length > 0 ? <AgendaList agenda={agenda} running={running} ask={ask} onAdd={x => {
              update([...plans, { id: crypto.randomUUID(), task: x.title, minutes: 25, done: false, due: dayKey(x.start) }]);
            }} /> : null}
            {agenda.calendars.length ? <CalendarSettings agenda={agenda} ask={ask} /> : <ConnectCalendar ask={ask} first />}
          </>}
        </section>
      </div>}
    </AppShell>
  );
}
