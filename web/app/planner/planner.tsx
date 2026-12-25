"use client";
import { ChevronDown, Ellipsis, Play, Split, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PLANNER_EXTENSION } from "@/lib/extension-version";
import { addDays, dayKey, planDay, type Placed } from "@/lib/day-plan";
import type { Part } from "@/lib/split-task";
import { AppShell, PageSkeleton } from "../app-shell";
import { Button, ButtonLink, Checkbox, IconButton, Menu, PageHeader, Skeleton, toast } from "../ui";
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
const ICON = { size: 17, strokeWidth: 1.7, "aria-hidden": true } as const;
type Draft = { placed: Placed[]; left: string[]; tomorrow: boolean };

export default function Planner() {
  const { me, live } = useLive(4000);
  const { plans, save, ready, where, problem } = usePlans(me?.id ?? "");
  const latest = useRef(plans);
  useEffect(() => { latest.current = plans; }, [plans]);
  const [editing, edit] = useState<string | null>(null);
  const [task, setTask] = useState("");
  const [length, setLength] = useState("25");
  const [more, setMore] = useState(false);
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
    if (p) setMore(true);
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
      setSplit(s => s?.id === p.id ? { id: p.id, parts: null, error: e instanceof ApiError && e.status === 429 ? "That’s a lot of splitting. Give it a minute." : "That one wouldn’t split. Let’s try again." } : s);
    }
  }
  // Undo puts back only this task, so anything changed in the meantime stays.
  const finish = (p: Plan, done: boolean) => update(plans.map(item => item.id === p.id ? { ...item, done, doneAt: done ? new Date().toISOString() : undefined } : item));
  const putBack = (p: Plan) => update([...latest.current.filter(item => item.id !== p.id), p]);
  function row(p: Plan) {
    return (
      <li key={p.id} className="task-row plan-row" data-done={p.done || undefined}>
        <Checkbox round checked={p.done} aria-label={`Complete ${p.task}`} onChange={() => {
          if (finish(p, !p.done) && !p.done) toast("That’s one less thing to think about.", { label: "Undo", run: () => putBack(p) });
        }} />
        <button type="button" className="task-name" onClick={() => prepare(p)} aria-label={`Edit ${p.task}`}>{p.task}
          <small>{p.at && !p.done ? `${when(p.at)} · ` : ""}{p.minutes} min{p.due && !p.done ? ` · ${deadline(p.due)}` : ""}</small></button>
        <span className="task-actions">
          {!running && !p.done && <ButtonLink className="plan-focus" variant="ghost" size="sm" href={`/dashboard?plan=${p.id}`} aria-label={`Focus on ${p.task}`}><Play size={15} strokeWidth={1.7} aria-hidden="true" /><span>Focus</span></ButtonLink>}
          <Menu side="end" trigger={(t) => <IconButton label={`More for ${p.task}`} data-tip="More" side="left" {...t}><Ellipsis {...ICON} /></IconButton>}>{(close) => <>
            {!p.done && <button type="button" role="menuitem" onClick={() => { close(); void breakUp(p); }}><Split {...ICON} />Split into blocks</button>}
            <button type="button" role="menuitem" onClick={() => {
              close();
              if (update(plans.filter(item => item.id !== p.id))) toast("Task removed.", { label: "Undo", run: () => putBack(p) });
              if (p.id === editing) prepare();
            }}><Trash2 {...ICON} />Remove</button></>}</Menu>
        </span>
        {split?.id === p.id && <div className="plan-parts" role="status">
          {split.error ? <p>{split.error}</p> : !split.parts ? <p><span className="spin" aria-hidden="true" /> Splitting it into blocks…</p> : <>
            <ol>{split.parts.map((x, i) => <li key={i}>{x.task} <small>{x.minutes} min</small></li>)}</ol>
            <Button variant="primary" size="sm" onClick={() => {
              const parts = split.parts!.map(x => ({ id: crypto.randomUUID(), task: x.task, minutes: x.minutes, done: false, due: p.due }));
              if (update(plans.flatMap(item => item.id === p.id ? parts : [item]))) setSplit(null);
            }}>Use these {split.parts.length} instead</Button></>}
          <Button variant="ghost" size="sm" onClick={() => setSplit(null)}>Keep it as one</Button>
        </div>}
      </li>
    );
  }
  const name = (id: string) => plans.find(p => p.id === id);
  return (
    <AppShell active="planner" me={me}>
      {!me || !live || !ready ? <div className="page"><PageSkeleton kind="list" label="Loading your planner" /></div> : <div className="page">
        <PageHeader title="Planner" actions={<ButtonLink variant="ghost" href="/review">Weekly review</ButtonLink>}>Your calendar and your tasks in one place.{where === "browser" && " Tasks are saved in this browser."}</PageHeader>
        <Replan plans={plans} save={update} live={live} agenda={agenda} waiting={reading} />
        <form className="plan-add" onSubmit={e => {
          e.preventDefault();
          if (!task.trim()) return;
          const data = { task: task.trim().replace(/\s+/g, " "), minutes: Number(length), at: at ? new Date(at).toISOString() : undefined, due: due || undefined };
          if (update(editing ? plans.map(p => p.id === editing ? { ...p, ...data } : p)
            : [...plans, { ...data, id:crypto.randomUUID(), done:false }])) { prepare(); setMore(false); }
        }}>
          <input id="plan-task" className="plan-title-input" placeholder="Add a task" autoComplete="off" aria-label="Task" required maxLength={200} value={task} onChange={e => setTask(e.target.value)}/>
          <button type="button" className="btn-ghost plan-options" data-size="sm" aria-expanded={more} aria-controls="plan-more" onClick={() => setMore(!more)}>{length || 25} min{due || at ? ", dated" : ""}<ChevronDown size={16} strokeWidth={1.7} aria-hidden="true" /></button>
          <Button type="submit" variant="primary" size="sm" disabled={!task.trim()}>{editing ? "Save" : "Add"}</Button>
          <div className="plan-more" id="plan-more" hidden={!more}>
            <label>Length in minutes<input type="number" aria-label="Minutes" min={1} max={90} required value={length} onChange={e => setLength(e.target.value)}/></label>
            <label className="plan-when">Starts <input type="datetime-local" aria-label="Starts at (optional)" value={at} onChange={e => setAt(e.target.value)}/></label>
            <label className="plan-when">Due <input type="date" aria-label="Due (optional)" value={due} onChange={e => setDue(e.target.value)}/></label>
          </div>
        </form>
        {editing && <Button variant="ghost" size="sm" onClick={() => { prepare(); setMore(false); }}>Cancel edit</Button>}
        {(error || problem) && <p className="form-error" role="alert">{problem ?? "That didn’t save. Check your browser’s storage settings."}</p>}
        {running && <p className="start-hint">You’re in a session. <Link className="link" href="/lockin">Return to it</Link></p>}

        <section className="block-section" aria-labelledby="day-title">
          <div className="panel-head"><h2 id="day-title">Tasks</h2>{open.length > 0 && <span>{minutesLabel(open.reduce((n,p) => n+p.minutes,0))} planned</span>}</div>
          {draft ? <div className="day-draft" role="status">
            {draft.placed.length ? <>
              <p>{draft.tomorrow ? "Here’s how tomorrow could go." : "Here’s how today could go."} Nothing is saved until you say so.</p>
              <ol>{draft.placed.map(x => <li key={x.id}><b>{timeLabel(x.at)}</b><span>{name(x.id)?.task}<small>{name(x.id)?.minutes} min{name(x.id)?.due && ` · ${deadline(name(x.id)!.due!)}`}</small></span></li>)}</ol>
              {draft.left.length > 0 && <p className="start-hint">Doesn’t fit {draft.tomorrow ? "tomorrow" : "today"}: {draft.left.map(id => name(id)?.task).join(", ")}.</p>}
              <div className="setting-actions"><Button variant="primary" onClick={() => {
                const times = new Map(draft.placed.map(x => [x.id, x.at]));
                if (update(plans.map(p => times.has(p.id) ? { ...p, at: times.get(p.id) } : p))) setDraft(null);
              }}>Use this plan</Button><Button variant="ghost" onClick={() => setDraft(null)}>Not now</Button></div>
            </> : <>
              <p>{draft.tomorrow ? "Tomorrow is already full." : `There’s no room left before your day ends at ${hourLabel(hours.end)}.`}</p>
              <div className="setting-actions">{!draft.tomorrow && <Button variant="primary" onClick={() => suggest(true)}>Plan tomorrow instead</Button>}
                <Button variant="ghost" onClick={() => setDraft(null)}>Close</Button></div></>}
          </div> : loose.length > 0 && <div className="day-start">
            <Button disabled={reading} onClick={() => suggest()}>Plan my day</Button>
            <span>Between <select className="select" aria-label="Day starts" value={hours.start} onChange={e => { const start = Number(e.target.value); setHours({ start, end: Math.max(hours.end, start + 1) }); }}>
              {Array.from({ length: 23 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</select> and <select className="select" aria-label="Day ends" value={hours.end} onChange={e => { const end = Number(e.target.value); setHours({ end, start: Math.min(hours.start, end - 1) }); }}>
              {Array.from({ length: 23 }, (_, h) => <option key={h + 1} value={h + 1}>{hourLabel(h + 1)}</option>)}</select>, around your calendar{best !== null && <>, with the longest job at {hourLabel(best)}, your best hour</>}.</span>
          </div>}
          {open.length ? <ul className="rows">{[...timed, ...loose].map(row)}</ul> : <p className="start-hint">{closed.length ? "All caught up. Enjoy it." : "Nothing on the list. Suspiciously organised. A small first step works well, like “Outline the launch post”."}</p>}
          {!!closed.length && <details className="fold"><summary>Completed ({closed.length})</summary><ul className="rows">{closed.map(row)}</ul></details>}
        </section>
        <section className="block-section agenda" aria-labelledby="agenda-title">
          <div className="panel-head"><h2 id="agenda-title">Coming up</h2></div>
          {status !== "ready" ? <p className="start-hint">{status === "missing"
            ? <>Your calendar comes in through Bodi for Chrome. <Link className="link" href="/onboarding?step=chrome">Connect Chrome</Link></>
            : <>Update Bodi for Chrome to {PLANNER_EXTENSION} or later to bring in your calendar.</>}</p>
          : !agenda ? <div role="status"><span className="sr-only">Reading your calendar…</span><Skeleton shape="block" height={52} /></div> : <>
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
