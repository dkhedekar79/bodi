"use client";
import Link from "next/link";
import { useState } from "react";
import { AppShell, Spinner } from "../app-shell";
import { minutesLabel, useLive } from "../app-client";
import { usePlans, type Plan } from "./plans";
import { PLANNER_EXTENSION } from "@/lib/extension-version";
import { useAgenda } from "./calendar";
import { AgendaList, CalendarSettings, ConnectCalendar } from "./agenda";

const dateInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const when = (at: string) => new Date(at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

export default function Planner() {
  const { me, live } = useLive(4000);
  const { plans, save } = usePlans(me?.id ?? "");
  const [editing, edit] = useState<string | null>(null);
  const [task, setTask] = useState("");
  const [length, setLength] = useState("25");
  const [at, setAt] = useState("");
  const [error, setError] = useState(false);
  const { status, agenda, ask } = useAgenda();
  const open = plans.filter(p => !p.done);
  const closed = plans.filter(p => p.done);
  const running = live?.session.status === "active" || live?.session.status === "break";
  function prepare(p?: Plan) {
    edit(p?.id ?? null);
    setTask(p?.task ?? "");
    setLength(String(p?.minutes ?? 25));
    setAt(p?.at ? dateInput(new Date(p.at)) : "");
    document.getElementById("plan-task")?.focus();
  }
  function update(next: Plan[]) {
    const ok = save(next);
    setError(!ok);
    return ok;
  }
  function row(p: Plan) {
    return (
      <li key={p.id} className="plan-row">
        <input type="checkbox" checked={p.done} aria-label={`Complete ${p.task}`}
          onChange={() => update(plans.map(item => item.id === p.id ? {...item, done: !p.done} : item))}/>
        <button className="plan-title" onClick={() => prepare(p)} title="Edit task">{p.task}<small>{p.at ? `${when(p.at)} · ` : ""}{p.minutes} min · Edit</small></button>
        {!running && !p.done && <Link className="btn-quiet" href={`/dashboard?plan=${p.id}`}>Focus <span className="arrow-icon arrow-up" aria-hidden="true" /></Link>}
        <button className="remove" aria-label={`Remove ${p.task}`} onClick={() => {
          if (update(plans.filter(item => item.id !== p.id)) && p.id === editing) prepare();
        }}>×</button>
      </li>
    );
  }
  return (
    <AppShell active="planner" me={me}>
      {!me || !live ? <Spinner /> : <div className="station">
        <header className="plan-heading">
        <h1>Planner</h1>
        <p className="lede">Your calendar and your tasks in one place, saved in this browser.</p>
        </header>
        <form className="plan-add" onSubmit={e => {
          e.preventDefault();
          if (!task.trim()) return;
          const data = { task: task.trim().replace(/\s+/g, " "), minutes: Number(length), at: at ? new Date(at).toISOString() : undefined };
          if (update(editing ? plans.map(p => p.id === editing ? { ...p, ...data } : p)
            : [...plans, { ...data, id:crypto.randomUUID(), done:false }])) prepare();
        }}>
          <input id="plan-task" className="task-input" placeholder="Add a task" aria-label="Task" required maxLength={200} value={task} onChange={e => setTask(e.target.value)}/>
          <label><input type="number" aria-label="Minutes" min={1} max={90} required value={length} onChange={e => setLength(e.target.value)}/> min</label>
          <label className="plan-when"><span className="sr-only">Starts at (optional)</span><input type="datetime-local" aria-label="Starts at (optional)" min={dateInput(new Date())} value={at} onChange={e => setAt(e.target.value)}/></label>
          <button className="btn-main" disabled={!task.trim()}>{editing ? "Save" : "Add +"}</button>
        </form>
        {editing && <button className="link" onClick={() => prepare()}>Cancel edit</button>}
        {error && <p role="alert">Couldn’t save your plan. Check browser storage.</p>}
        {running && <Link className="link" href="/lockin">Return to your current session <span className="arrow-icon arrow-up" aria-hidden="true" /></Link>}
        <section className="route-list agenda" aria-labelledby="agenda-title">
          <div className="panel-head"><h2 id="agenda-title">Coming up</h2></div>
          {status !== "ready" ? <p className="start-hint">{status === "missing"
            ? <>Your calendar comes in through Bodi for Chrome. <Link className="link" href="/onboarding?step=chrome">Connect Chrome</Link></>
            : <>Update Bodi for Chrome to {PLANNER_EXTENSION} or later to bring in your calendar.</>}</p>
          : !agenda ? <Spinner label="Reading your calendar" /> : <>
            {agenda.items.length > 0 || agenda.calendars.length > 0 ? <AgendaList agenda={agenda} running={running} ask={ask} onAdd={x => {
              update([...plans, { id: crypto.randomUUID(), task: x.title, minutes: 25, done: false }]);
            }} /> : null}
            {agenda.calendars.length ? <CalendarSettings agenda={agenda} ask={ask} /> : <ConnectCalendar ask={ask} first />}
          </>}
        </section>
        <section className="route-list">
        <div className="panel-head"><h2>Tasks</h2><span>{minutesLabel(open.reduce((n,p) => n+p.minutes,0))} planned</span></div>
        {open.length ? <ul>{open.map(row)}</ul> : <p className="start-hint">{closed.length ? "All caught up." : "Try a small first step, like “Outline the launch post”."}</p>}
        {!!closed.length && <details><summary>Completed ({closed.length})</summary><ul>{closed.map(row)}</ul></details>}
        </section>
      </div>}
    </AppShell>
  );
}
