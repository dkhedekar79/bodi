"use client";
// The planner, in the same valley as Home: say what needs doing, then see the day run down the left with everything unplaced beside it.
import { CalendarClock, CalendarDays, CircleHelp, Clock3, Ellipsis, Flag, History, MoonStar, Play, Plus, Split, Trash2 } from "../icons";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { PLANNER_EXTENSION } from "@/lib/extension-version";
import { addDays, dayKey, planDay, type Placed } from "@/lib/day-plan";
import type { Part } from "@/lib/split-task";
import { AppShell, PageSkeleton } from "../app-shell";
import { Button, ButtonLink, Checkbox, Dialog, IconButton, Menu, toast } from "../ui";
import { minutesLabel, useLive, useNow } from "../app-client";
import { api, ApiError } from "../lib-client";
import { isFocusEvent, isFocusTask } from "@/lib/worth-focus";
import { Lantern } from "../scenery";
import { Minutes } from "../start-form";
import { useLatest } from "../use-latest";
import { usePlans, type Plan } from "./plans";
import { useAgenda, type AgendaItem, type Kind } from "./calendar";
import { CalendarSettings, ConnectCalendar, KINDS, type Ask } from "./agenda";
import { FromAgents } from "./from-agents";
import { Replan } from "./replan";
import { dayEntries, midnight } from "./timeline";
import { Tour, useTour } from "./tour";
import { busyFrom, hourLabel, timeLabel, useBestHour, useBlocks, useHours } from "./use-day";
import "./planner.css";

const ICON = { size: 17, strokeWidth: 1.7, "aria-hidden": true } as const;
const dateInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const clock = (ms: number) => timeLabel(new Date(ms).toISOString());
const weekday = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: "short" });
function dayName(day: number, today: number) {
  return day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : new Date(day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
}
function deadline(due: string, now: number) {
  const today = dayKey(now);
  return due < today ? "Overdue" : due === today ? "Due today" : due === dayKey(addDays(now, 1)) ? "Due tomorrow"
    : `Due ${new Date(`${due}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;
}
const focusBox = () => document.getElementById("plan-task")?.focus();
const EMPTY = { id: null as string | null, task: "", minutes: 25, at: "", due: "" };
type Suggestion = { placed: Placed[]; left: string[]; day: number };
type SplitState = { id: string; parts: Part[] | null; error?: string };

export default function Planner() {
  const { me, live } = useLive(4000);
  const { plans, save, ready, where, problem } = usePlans(me?.id ?? "");
  const latest = useLatest(plans);
  const now = Math.floor(useNow() / 60_000) * 60_000;
  const [form, setForm] = useState(EMPTY);
  const [picked, setPicked] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Suggestion | null>(null);
  const [split, setSplit] = useState<SplitState | null>(null);
  const [calendars, setCalendars] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const { status, agenda, ask } = useAgenda();
  const [hours, setHours] = useHours();
  const best = useBestHour(useBlocks());
  const tour = useTour(me?.id);
  if (!me || !live || !ready || !now) return <AppShell active="planner" me={me}><div className="page"><PageSkeleton kind="list" label="Loading your planner" /></div></AppShell>;

  const today = midnight(now);
  const day = picked !== null && picked > today ? picked : today;
  const running = live.session.status === "active" || live.session.status === "break";
  const reading = status === "ready" && !agenda;
  const items = agenda?.items ?? [];
  const open = plans.filter((p) => !p.done), closed = plans.filter((p) => p.done);
  const loose = open.filter((p) => !p.at && !(draft?.placed.some((x) => x.id === p.id)));
  const entries = dayEntries({ plans, items, draft: draft?.placed ?? [], hours, day, now });
  const allDay = items.filter((x) => x.allDay && x.start < addDays(day, 1) && x.end > day);
  const planned = entries.reduce((n, e) => n + (e.type === "task" ? e.task.minutes : 0), 0);
  const broken = agenda?.calendars.some((c) => c.error);

  const update = (next: Plan[]) => { const ok = save(next); setFailed(!ok); return ok; };
  const change = (id: string, patch: Partial<Plan>) => update(latest().map((p) => (p.id === id ? { ...p, ...patch } : p)));
  // Undo puts back only this task, so anything changed in the meantime stays.
  const putBack = (p: Plan) => update([...latest().filter((x) => x.id !== p.id), p]);
  const fill = (next: Partial<typeof EMPTY>) => { setForm((f) => ({ ...f, ...next })); focusBox(); };
  const edit = (p: Plan) => fill({ id: p.id, task: p.task, minutes: p.minutes, at: p.at ?? "", due: p.due ?? "" });
  const place = (id: string, start: number) => {
    const p = plans.find((x) => x.id === id);
    if (p && change(id, { at: new Date(start).toISOString() })) toast(`${clock(start)} it is.`, { label: "Undo", run: () => putBack(p) });
  };
  const suggest = (on: number) => {
    setDraft({ ...planDay({ tasks: plans, busy: busyFrom(agenda), hours, now, best, day: on === today ? now : on }), day: on });
    setPicked(on);
  };
  /** The first gap that fits what's in the box. */
  const nextGap = () => {
    for (let i = 0; i < 7; i++) {
      const { placed } = planDay({ tasks: [...open.filter((p) => p.at && p.id !== form.id), { id: "new", task: "new", minutes: form.minutes, done: false }], busy: busyFrom(agenda), hours, now, day: i ? addDays(day, i) : day === today ? now : day });
      const at = placed.find((x) => x.id === "new")?.at;
      if (at) return at;
    }
    return "";
  };
  const submit = () => {
    const task = form.task.trim().replace(/\s+/g, " ");
    if (!task) return focusBox();
    const data = { task, minutes: form.minutes, at: form.at || undefined, due: form.due || undefined };
    if (!update(form.id ? plans.map((p) => (p.id === form.id ? { ...p, ...data } : p)) : [...plans, { ...data, id: crypto.randomUUID(), done: false }])) return;
    if (data.at) setPicked(midnight(Date.parse(data.at)));
    setForm({ ...EMPTY, minutes: form.minutes });
    focusBox();
  };
  const breakUp = async (p: Plan) => {
    setSplit({ id: p.id, parts: null });
    const put = (next: Partial<SplitState>) => setSplit((s) => (s?.id === p.id ? { ...s, ...next } : s));
    try { put({ parts: (await api<{ parts: Part[] }>("/api/tasks/split", { method: "POST", body: { task: p.task } })).parts }); }
    catch (e) { put({ error: e instanceof ApiError && e.status === 429 ? "That’s a lot of splitting. Give it a minute." : "That one wouldn’t split. Let’s try again." }); }
  };
  const drop = (onDrop: (id: string) => void) => ({
    onDragOver: (e: DragEvent) => { if (held) { e.preventDefault(); e.currentTarget.setAttribute("data-over", ""); } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.removeAttribute("data-over"); },
    onDrop: (e: DragEvent) => { e.preventDefault(); e.currentTarget.removeAttribute("data-over"); if (held) onDrop(held); setHeld(null); },
  });

  const taskRow = (p: Plan) => <TaskRow key={p.id} p={p} now={now} editing={form.id === p.id} running={running} split={split?.id === p.id ? split : null}
    focusOn={!!p.at && !!agenda?.prefs.auto && items.some((x) => x.from === "planner" && x.title === p.task && x.focusMinutes > 0)}
    onDrag={(on) => setHeld(on ? p.id : null)} onEdit={() => edit(p)}
    onTick={() => { if (change(p.id, { done: !p.done, doneAt: p.done ? undefined : new Date().toISOString() }) && !p.done) { if (form.id === p.id) setForm(EMPTY); toast("That’s one less thing to think about.", { label: "Undo", run: () => putBack(p) }); } }}
    onUntime={() => change(p.id, { at: undefined })} onSplit={() => void breakUp(p)} onKeep={() => setSplit(null)}
    onUseParts={(parts) => { if (update(plans.flatMap((x) => (x.id === p.id ? parts.map((q) => ({ id: crypto.randomUUID(), task: q.task, minutes: q.minutes, done: false, due: p.due })) : [x])))) setSplit(null); }}
    onRemove={() => { if (update(plans.filter((x) => x.id !== p.id))) toast("Task removed.", { label: "Undo", run: () => putBack(p) }); if (form.id === p.id) setForm(EMPTY); }} />;

  return (
    <AppShell active="planner" me={me}>
      <div className="planner">
        <header className="planner-top">
          <div className="week glass" role="group" aria-label="Pick a day">{Array.from({ length: 7 }, (_, i) => addDays(today, i)).map((d) => {
            const count = plans.filter((p) => !p.done && p.at && dayKey(Date.parse(p.at)) === dayKey(d)).length + items.filter((x) => x.from !== "planner" && (x.allDay ? x.start < addDays(d, 1) && x.end > d : dayKey(x.start) === dayKey(d))).length;
            return <button key={d} type="button" aria-pressed={d === day} aria-label={`${dayName(d, today)}, ${count ? `${count} planned` : "nothing planned"}`} onClick={() => { setPicked(d); if (draft && draft.day !== d) setDraft(null); }}>
              <span>{d === today ? "Today" : weekday(d)}</span><b>{new Date(d).getDate()}</b><i data-n={Math.min(3, count)} aria-hidden="true" /></button>;
          })}</div>
          <nav className="planner-pills" aria-label="Planner tools">
            <button type="button" className="glass" onClick={() => setCalendars(true)}><CalendarDays {...ICON} /><span>{agenda?.calendars.length ? "Calendars" : "Connect calendar"}</span>{broken && <em>Needs a look</em>}</button>
            <Link className="glass" href="/review"><History {...ICON} /><span>Weekly review</span></Link>
            <button type="button" className="glass" onClick={tour.show}><CircleHelp {...ICON} /><span>How it works</span></button>
          </nav>
        </header>

        <div className="planner-now">
          <h1>{dayName(day, today)}</h1>
          <form className="prompt-wrap plan-add" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="prompt">
              <div className="prompt-text"><span aria-hidden="true">{form.task} </span>
                <textarea id="plan-task" aria-label="Task" rows={1} maxLength={200} autoComplete="off" placeholder="What needs doing?" value={form.task}
                  onChange={(e) => setForm({ ...form, task: e.target.value.replace(/\n/g, " ") })}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } else if (e.key === "Escape" && form.id) setForm(EMPTY); }} /></div>
              <div className="prompt-row">
                <Minutes value={form.minutes} onChange={(minutes) => setForm({ ...form, minutes })} />
                <Pick icon={<Clock3 {...ICON} />} name="Start time" value={form.at ? `${dayKey(Date.parse(form.at)) === dayKey(now) ? "" : `${weekday(Date.parse(form.at))} `}${timeLabel(form.at)}` : null} empty="Any time">{(close) => <>
                  <button type="button" onClick={() => { setForm({ ...form, at: "" }); close(); }}>Any time</button>
                  <button type="button" disabled={reading} onClick={() => { const at = nextGap(); if (at) setForm({ ...form, at }); else toast("No gap long enough in the next week."); close(); }}>Next free gap</button>
                  <label>Pick a time<input type="datetime-local" value={form.at ? dateInput(new Date(form.at)) : ""} onChange={(e) => setForm({ ...form, at: e.target.value ? new Date(e.target.value).toISOString() : "" })} /></label></>}</Pick>
                <Pick icon={<Flag {...ICON} />} name="Deadline" value={form.due ? deadline(form.due, now) : null} empty="No deadline">{(close) => <>
                  <button type="button" onClick={() => { setForm({ ...form, due: "" }); close(); }}>No deadline</button>
                  <button type="button" onClick={() => { setForm({ ...form, due: dayKey(now) }); close(); }}>Today</button>
                  <button type="button" onClick={() => { setForm({ ...form, due: dayKey(addDays(now, 1)) }); close(); }}>Tomorrow</button>
                  <label>Pick a day<input type="date" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} /></label></>}</Pick>
                <div className="prompt-go">
                  {form.id && <Button variant="ghost" onClick={() => setForm(EMPTY)}>Cancel</Button>}
                  <Button type="submit" variant="primary">{form.id ? "Save" : <>Add<Plus {...ICON} /></>}</Button>
                </div>
              </div>
            </div>
            {(failed || problem) && <p className="form-error" role="alert">{problem ?? "That didn’t save. Check your browser’s storage settings."}</p>}
          </form>
          <FromAgents />
          <Replan plans={plans} save={update} live={live} agenda={agenda} waiting={reading} onSplit={(p) => void breakUp(p)} />
        </div>

        <div className="planner-board" data-held={held ? "" : undefined}>
          <section className="plan-day glass" aria-labelledby="day-title">
            <div className="plan-head"><h2 id="day-title">{day === today ? "Your day" : "The day"}</h2>
              <p>{running ? <Link className="link" href="/lockin">Back to your session</Link> : planned ? `${minutesLabel(planned)} planned` : reading ? "Reading your calendar…" : ""}</p></div>
            {draft && draft.day === day && <div className="plan-offer" role="status">
              {draft.placed.length ? <><p>Here’s how {day === today ? "today" : day === addDays(today, 1) ? "tomorrow" : "it"} could go. Nothing is saved until you say so.
                {draft.left.length > 0 && <> No room for {draft.left.map((id) => `“${plans.find((p) => p.id === id)?.task}”`).join(", ")}.</>}</p>
                <Button variant="primary" size="sm" onClick={() => {
                  const times = new Map(draft.placed.map((x) => [x.id, x.at]));
                  if (update(plans.map((p) => (times.has(p.id) ? { ...p, at: times.get(p.id) } : p)))) setDraft(null);
                }}>Use this plan</Button></> : <><p>{day === today ? `There’s no room left before your day ends at ${hourLabel(hours.end)}.` : "That day is already full."}</p>
                <Button variant="primary" size="sm" onClick={() => suggest(addDays(day, 1))}>Try the day after</Button></>}
              <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>Not now</Button>
            </div>}
            <div className="plan-scroll">
              {allDay.length > 0 && <ul className="all-day">{allDay.map((x) => <li key={x.id}><span>{x.title}<small>All day</small></span><Button size="sm" variant="ghost" onClick={() => { if (update([...plans, { id: crypto.randomUUID(), task: x.title, minutes: 25, done: false, due: dayKey(x.start) }])) toast("Added to your tasks."); }}>Add to tasks</Button></li>)}</ul>}
              <ol className="thread">{entries.map((e) => {
                if (e.type === "now") return <li key="now" className="thread-now"><span>Now</span></li>;
                if (e.type === "free") return <li key={`free${e.start}`} className="thread-free" {...drop((id) => place(id, e.start))}>
                  <button type="button" onClick={() => fill({ at: new Date(e.start).toISOString() })} aria-label={`Free from ${clock(e.start)} to ${clock(e.end)}. Add something here`}>
                    <time>{clock(e.start)}</time><span>{minutesLabel((e.end - e.start) / 60_000)} free</span><Plus {...ICON} /></button></li>;
                const look = e.type === "event" ? "cool" : e.type === "draft" ? "dim" : "lit";
                const focus = e.type === "event" ? isFocusEvent(e.item) : isFocusTask(e.task.task);
                return <li key={e.type === "event" ? e.item.id : e.task.id} className="thread-item" data-type={e.type} data-past={e.end <= now || undefined}>
                  <time>{e.start < today ? <>{weekday(e.start)}<br /></> : null}{clock(e.start)}</time>{focus ? <Lantern look={look} /> : <i className="thread-dot" aria-hidden="true" />}
                  {e.type === "event" ? <EventRow x={e.item} auto={!!agenda?.prefs.auto} running={running} ask={ask} /> : e.type === "draft"
                    ? <div className="plan-item"><div className="plan-name"><b>{e.task.task}</b><small>{minutesLabel(e.task.minutes)}{e.task.due ? `, ${deadline(e.task.due, now).toLowerCase()}` : ""}</small></div></div> : taskRow(e.task)}
                </li>;
              })}</ol>
              {!entries.some((e) => e.type !== "now" && e.type !== "free") && <p className="plan-quiet">{entries.some((e) => e.type === "free") ? "Nothing here yet. Press a gap to put something in it." : <><MoonStar {...ICON} /> Your day ends at {hourLabel(hours.end)}. Rest counts too.</>}</p>}
              {!agenda?.calendars.length && !reading && <p className="plan-quiet"><button type="button" className="link" onClick={() => setCalendars(true)}>Connect your calendar</button> and its events float in here too.</p>}
            </div>
          </section>

          <section className="plan-loose glass" aria-labelledby="loose-title" {...drop((id) => { if (plans.find((p) => p.id === id)?.at) change(id, { at: undefined }); })}>
            <div className="plan-head"><h2 id="loose-title">Any time</h2>{loose.length > 0 && <p>{minutesLabel(loose.reduce((n, p) => n + p.minutes, 0))}</p>}</div>
            <div className="plan-scroll">
              {loose.length ? <ul>{loose.map(taskRow)}</ul> : <p className="plan-quiet">{draft?.placed.length ? "Everything has a place in the suggestion." : open.length ? "Everything has a time. Lovely." : closed.length ? "All caught up. Enjoy it." : "Nothing on the list. A small first step works well, like “Outline the launch post”."}</p>}
              {closed.length > 0 && <details className="fold"><summary>Finished ({closed.length})</summary><ul>{[...closed].reverse().slice(0, 50).map(taskRow)}</ul></details>}
              {where === "browser" && <p className="plan-quiet">Tasks are saved in this browser.</p>}
            </div>
            {loose.length > 0 && !draft && <div className="plan-auto">
              <Button variant="primary" disabled={reading} onClick={() => suggest(day)}><CalendarClock {...ICON} />Plan {day === today ? "my day" : day === addDays(today, 1) ? "tomorrow" : weekday(day)}</Button>
              <p>Between <select className="select" aria-label="Day starts" value={hours.start} onChange={(e) => { const start = Number(e.target.value); setHours({ start, end: Math.max(hours.end, start + 1) }); }}>
                {Array.from({ length: 23 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</select> and <select className="select" aria-label="Day ends" value={hours.end} onChange={(e) => { const end = Number(e.target.value); setHours({ end, start: Math.min(hours.start, end - 1) }); }}>
                {Array.from({ length: 23 }, (_, h) => <option key={h + 1} value={h + 1}>{hourLabel(h + 1)}</option>)}</select>{best !== null && <span className="plan-best">Longest job around {hourLabel(best).replace(" ", "\u00a0")}, your best hour</span>}</p>
            </div>}
          </section>
        </div>
      </div>

      {calendars && <Dialog title="Your calendars" width={560} onClose={() => setCalendars(false)}>
        {status !== "ready" ? <p className="cal-need">{status === "missing" ? "Your calendar comes in through Bodi for Chrome, so its events stay on your computer." : `Your Bodi for Chrome is too old for calendars. It needs ${PLANNER_EXTENSION} or later.`}</p>
          : !agenda ? <p role="status">Reading your calendar…</p>
          : agenda.calendars.length ? <CalendarSettings agenda={agenda} ask={ask} /> : <ConnectCalendar ask={ask} first />}
        <div className="dialog-actions"><Button variant="ghost" onClick={() => setCalendars(false)}>Close</Button>
          {status !== "ready" && <ButtonLink variant="primary" href="/onboarding?step=chrome">{status === "missing" ? "Connect Chrome" : "Update Bodi"}</ButtonLink>}</div>
      </Dialog>}
      {tour.open && <Tour onClose={tour.close} onCalendar={agenda?.calendars.length ? undefined : () => { tour.close(); setCalendars(true); }} onAdd={() => { tour.close(); setTimeout(focusBox, 50); }} />}
    </AppShell>
  );
}

function TaskRow({ p, now, editing, running, focusOn, split, onDrag, onEdit, onTick, onUntime, onSplit, onKeep, onUseParts, onRemove }: {
  p: Plan; now: number; editing: boolean; running: boolean; focusOn: boolean; split: SplitState | null; onDrag: (on: boolean) => void; onEdit: () => void; onTick: () => void; onUntime: () => void;
  onSplit: () => void; onKeep: () => void; onUseParts: (parts: Part[]) => void; onRemove: () => void;
}) {
  const Tag = p.at && !p.done ? "div" : "li";
  return (
    <Tag className="plan-item plan-row" data-done={p.done || undefined} data-editing={editing || undefined} draggable={!p.done} onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", p.task); onDrag(true); }} onDragEnd={() => onDrag(false)}>
      <Checkbox round checked={p.done} aria-label={`Complete ${p.task}`} onChange={onTick} />
      {p.done ? <div className="plan-name"><b>{p.task}</b></div> : <button type="button" className="plan-name" onClick={onEdit} aria-label={`Edit ${p.task}`}><b>{p.task}</b>
        <small>{minutesLabel(p.minutes)}{p.due ? <span data-late={p.due < dayKey(now) || undefined}>, {deadline(p.due, now).toLowerCase()}</span> : null}{focusOn && <em>, focus mode on</em>}</small></button>}
      <span className="plan-does">
        {!running && !p.done && <ButtonLink className="plan-focus" variant="ghost" size="sm" href={`/dashboard?plan=${p.id}`} aria-label={`Focus on ${p.task}`}><Play size={15} strokeWidth={1.7} aria-hidden="true" /></ButtonLink>}
        <Menu side="end" trigger={(t) => <IconButton label={`More for ${p.task}`} data-tip="More" side="left" {...t}><Ellipsis {...ICON} /></IconButton>}>{(close) => <>
          {!p.done && <button type="button" role="menuitem" onClick={() => { close(); onSplit(); }}><Split {...ICON} />Split into blocks</button>}
          {!p.done && p.at && <button type="button" role="menuitem" onClick={() => { close(); onUntime(); }}><Clock3 {...ICON} />Take the time off</button>}
          <button type="button" role="menuitem" onClick={() => { close(); onRemove(); }}><Trash2 {...ICON} />Remove</button></>}</Menu>
      </span>
      {split && <div className="plan-parts" role="status">
        {split.error ? <p>{split.error}</p> : !split.parts ? <p><span className="spin" aria-hidden="true" /> Splitting it into blocks…</p> : <>
          <ol>{split.parts.map((x, i) => <li key={i}>{x.task} <small>{x.minutes} min</small></li>)}</ol>
          <Button variant="primary" size="sm" onClick={() => onUseParts(split.parts!)}>Use these {split.parts.length}</Button></>}
        <Button variant="ghost" size="sm" onClick={onKeep}>Keep it as one</Button>
      </div>}
    </Tag>
  );
}

function EventRow({ x, auto, running, ask }: { x: AgendaItem; auto: boolean; running: boolean; ask: Ask }) {
  const long = Math.round((x.end - x.start) / 60_000);
  return (
    <div className="plan-item plan-event" data-kind={x.kind ?? "unsure"}>
      <div className="plan-name"><b>{x.title}</b><small>{minutesLabel(long)}, {x.calendar}{auto && x.focusMinutes > 0 && <em>, focus mode {x.focusMinutes < long ? `for ${minutesLabel(x.focusMinutes)}` : "on"}</em>}</small></div>
      <span className="plan-does">
        {!running && x.kind === "work" && <ButtonLink className="plan-focus" variant="ghost" size="sm" aria-label={`Focus on ${x.title}`} href={`/dashboard?${new URLSearchParams({ task: x.title, minutes: String(Math.min(90, Math.max(1, long))) })}`}><Play size={15} strokeWidth={1.7} aria-hidden="true" /></ButtonLink>}
        {x.from === "schedule" ? <small>Starts by itself</small> : <select className="select" aria-label={`What kind of thing is ${x.title}?`} value={x.kind ?? ""} onChange={(e) => void ask({ op: "kind", title: x.title, kind: e.target.value as Kind })}>
          {!x.kind && <option value="" disabled>Not sure</option>}
          {Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>}
      </span>
    </div>
  );
}

/** A pill that opens a few quick choices and the browser's own picker. */
function Pick({ icon, name, value, empty, children }: { icon: ReactNode; name: string; value: string | null; empty: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("mousedown", away); addEventListener("focusin", away);
    return () => { removeEventListener("mousedown", away); removeEventListener("focusin", away); };
  }, [open]);
  const id = useId();
  const close = () => { setOpen(false); document.getElementById(id)?.focus(); };
  return (
    <div className="pick" ref={root} onKeyDown={(e) => {
      if (!open) return;
      if (e.key === "Escape") { e.stopPropagation(); close(); }
      if (e.key === "Enter" && (e.target as Element).tagName === "INPUT") { e.preventDefault(); close(); }
    }}>
      <button type="button" id={id} className="pick-open" data-set={value ? "" : undefined} aria-expanded={open} aria-label={`${name}: ${value ?? empty}`} onClick={() => setOpen(!open)}>{icon}{value ?? empty}</button>
      {open && <div className="pick-list" role="group" aria-label={name}>{children(close)}</div>}
    </div>
  );
}
