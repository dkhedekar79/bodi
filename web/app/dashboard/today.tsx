"use client";
// Today on Home: what has a time, in order with the calendar, then what doesn't, with a box to add one more.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { dayKey, planDay } from "@/lib/day-plan";
import type { DayItem } from "@/lib/home";
import { minutesLabel } from "../app-client";
import type { Agenda } from "../planner/calendar";
import type { Plan } from "../planner/plans";
import { busyFrom, hourLabel, timeLabel, useHours } from "../planner/use-day";
import { Button, ButtonLink, Checkbox, ProgressBar, toast } from "../ui";

const LOOSE = 4;
const until = (ms: number) => (ms < 60_000 ? "now" : `in ${minutesLabel(Math.round(ms / 60_000))}`);
function deadline(due: string, today: string) {
  if (due < today) return "overdue";
  if (due === today) return "due today";
  return `due ${new Date(`${due}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;
}

export function Today({ plans, save, items, agenda, reading, best, running, now }: { plans: Plan[]; save: (next: Plan[]) => boolean; items: DayItem[]; agenda: Agenda | null; reading: boolean; best: number | null; running: boolean; now: number }) {
  const [text, setText] = useState("");
  const [hours] = useHours();
  const today = now ? dayKey(now) : "";
  const loose = plans.filter(p => !p.done && !p.at).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const done = plans.filter(p => p.done && p.doneAt && dayKey(Date.parse(p.doneAt)) === today).length;
  const total = done + loose.length + items.filter(x => x.kind === "task").length;

  // Undo puts back only what changed, so anything done in the meantime stays.
  const patch = (list: Plan[], id: string, change: Partial<Plan>) => list.map(p => (p.id === id ? { ...p, ...change } : p));
  const finish = (p: Plan) => {
    save(patch(plans, p.id, { done: true, doneAt: new Date().toISOString() }));
    toast("That’s one less thing to think about.", { label: "Undo", run: () => save(patch(latest(), p.id, { done: false, doneAt: undefined })) });
  };
  const latest = useLatest(plans);
  const planIt = () => {
    const { placed } = planDay({ tasks: plans, busy: busyFrom(agenda), hours, now, best });
    if (!placed.length) return toast(`No room left before ${hourLabel(hours.end)}. The planner can do tomorrow.`);
    const at = new Map(placed.map(x => [x.id, x.at]));
    const before = new Map(plans.map(p => [p.id, p.at]));
    if (save(plans.map(p => (at.has(p.id) ? { ...p, at: at.get(p.id) } : p))))
      toast(`${placed.length === 1 ? "One task has" : `${placed.length} tasks have`} a time now.`, { label: "Undo", run: () => save(latest().map(p => (at.has(p.id) && p.at === at.get(p.id) ? { ...p, at: before.get(p.id) } : p))) });
  };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const task = text.replace(/\s+/g, " ").trim();
    if (task && save([...plans, { id: crypto.randomUUID(), task, minutes: 25, done: false }])) setText("");
  };
  const row = (p: Plan, note: string) => <>
    <Checkbox round checked={false} aria-label={`Complete ${p.task}`} onChange={() => finish(p)} />
    <span className="task-name">{p.task}<small>{note}</small></span>
    {!running && <ButtonLink variant="ghost" size="sm" href={`/dashboard?plan=${p.id}`} aria-label={`Start ${p.task}`}>Start</ButtonLink>}
  </>;

  return (
    <section className="today" aria-labelledby="today-title">
      <div className="panel-head"><h2 id="today-title">Today</h2><Link className="link" href="/planner">Open planner</Link></div>
      {done > 0 && <div className="today-done"><ProgressBar value={done / total} label="Tasks done today" /><span>{done === total ? "All done" : `${done} of ${total} done`}</span></div>}
      {items.length > 0 && <ol className="day-line">{items.map(x => {
        const on = x.start <= now && x.end > now;
        return <li key={x.id} data-kind={x.kind} data-now={on || undefined}>
          <span className="day-time">{timeLabel(new Date(x.start).toISOString())}<small>{on ? "Now" : x.start > now ? until(x.start - now) : "Earlier"}</small></span>
          {x.kind === "task" ? row(x.task, [minutesLabel(x.task.minutes), x.task.due && deadline(x.task.due, today)].filter(Boolean).join(", "))
            : <><i aria-hidden="true" /><span className="task-name">{x.title}<small>{minutesLabel((x.end - x.start) / 60_000)}, in your calendar</small></span></>}
        </li>;
      })}</ol>}
      {loose.length > 0 && <div className="day-loose">
        <div className="day-loose-head"><h3>Whenever you like</h3><Button size="sm" disabled={reading} onClick={planIt}>Plan my day</Button></div>
        <ul className="rows">{loose.slice(0, LOOSE).map(p => <li key={p.id} className="task-row">{row(p, [`${p.minutes} min`, p.due && deadline(p.due, today)].filter(Boolean).join(", "))}</li>)}</ul>
        {loose.length > LOOSE && <Link className="link today-more" href="/planner">{loose.length - LOOSE} more in the planner</Link>}
      </div>}
      {!items.length && !loose.length && <p className="start-hint">{done ? "All caught up. Enjoy it." : "Nothing on the list. Suspiciously organised."}</p>}
      <form className="day-add" onSubmit={add}>
        <input className="inset" aria-label="Add a task" placeholder="Add a task" autoComplete="off" maxLength={200} value={text} onChange={e => setText(e.target.value)} />
        <Button type="submit" disabled={!text.trim()}>Add</Button>
      </form>
    </section>
  );
}

/** The list as it is when a toast's Undo is pressed, not as it was when the toast appeared. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => { ref.current = value; }, [value]);
  return useCallback(() => ref.current, []);
}
