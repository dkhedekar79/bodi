"use client";
// What is worth locking in for today, as lanterns on the lake; meetings, breaks and errands stay in the planner. The next one nearest, the rest drifting away. Pick one to work on it; tick it and it goes up into the sky.
import Link from "next/link";
import { useState } from "react";
import { dayKey, planDay } from "@/lib/day-plan";
import type { DayItem } from "@/lib/home";
import { isFocusTask } from "@/lib/worth-focus";
import { minutesLabel } from "../app-client";
import type { Agenda } from "../planner/calendar";
import type { Plan } from "../planner/plans";
import { busyFrom, hourLabel, timeLabel, useHours } from "../planner/use-day";
import { Lantern } from "../scenery";
import type { Draft } from "../use-start";
import { Button, Checkbox, toast } from "../ui";
import { useLatest } from "../use-latest";

const SHOWN = 6;
const label = (ms: number) => timeLabel(new Date(ms).toISOString());
function deadline(due: string, today: string) {
  if (due < today) return "Overdue";
  if (due === today) return "Due today";
  return `Due ${new Date(`${due}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;
}
type Rising = { id: string; x: number; y: number };

export function Lake({ plans, save, items, agenda, reading, best, now, picked, onPick, onFinished }: {
  plans: Plan[]; save: (next: Plan[]) => boolean; items: DayItem[]; agenda: Agenda | null; reading: boolean; best: number | null; now: number;
  /** What the box above says. */ picked?: string; /** Fills the box and sets the time. Missing while a session runs. */ onPick?: (d: Draft) => void; onFinished: (id: string) => void;
}) {
  const [rising, setRising] = useState<Rising[]>([]);
  const [hours] = useHours();
  const today = now ? dayKey(now) : "";
  const loose = plans.filter((p) => !p.done && !p.at).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const waiting: (DayItem | { kind: "loose"; id: string; task: Plan })[] = [...items.filter((x) => x.focus), ...loose.filter((p) => isFocusTask(p.task)).map((task) => ({ kind: "loose" as const, id: task.id, task }))];
  const more = items.length + loose.length - Math.min(waiting.length, SHOWN);
  const latest = useLatest(plans);

  // Undo puts back only what changed, so anything done in the meantime stays.
  const patch = (list: Plan[], id: string, change: Partial<Plan>) => list.map((p) => (p.id === id ? { ...p, ...change } : p));
  const finish = (p: Plan, from: Element | null) => {
    if (!save(patch(plans, p.id, { done: true, doneAt: new Date().toISOString() }))) return;
    onFinished(p.id);
    const box = from?.querySelector(".lantern")?.getBoundingClientRect();
    if (box) setRising((r) => [...r, { id: p.id, x: box.left, y: box.top }]);
    toast("That’s one less thing to think about.", { label: "Undo", run: () => save(patch(latest(), p.id, { done: false, doneAt: undefined })) });
  };
  const planIt = () => {
    const { placed } = planDay({ tasks: plans, busy: busyFrom(agenda), hours, now, best });
    if (!placed.length) return toast(`No room left before ${hourLabel(hours.end)}. The planner can do tomorrow.`);
    const at = new Map(placed.map((x) => [x.id, x.at]));
    const before = new Map(plans.map((p) => [p.id, p.at]));
    if (save(plans.map((p) => (at.has(p.id) ? { ...p, at: at.get(p.id) } : p))))
      toast(`${placed.length === 1 ? "One task has" : `${placed.length} tasks have`} a time now.`, { label: "Undo", run: () => save(latest().map((p) => (at.has(p.id) && p.at === at.get(p.id) ? { ...p, at: before.get(p.id) } : p))) });
  };

  return (
    <section className="lake" aria-labelledby="lake-title">
      <div className="lake-head"><h2 id="lake-title">Worth locking in for</h2>
        {loose.length > 0 && <Button size="sm" variant="ghost" disabled={reading} onClick={planIt}>Plan my day</Button>}
        <Link className="btn-ghost" data-size="sm" href="/planner">{more > 0 ? `${more} more in Planner` : "Planner"}</Link></div>
      {waiting.length > 0 ? <ol className="lake-line">
        {waiting.slice(0, SHOWN).map((x, i) => {
          const task = x.kind === "event" ? null : x.task;
          const on = x.kind !== "loose" && x.start <= now && x.end > now;
          const when = x.kind === "loose" ? (x.task.due ? deadline(x.task.due, today) : "Any time") : on ? "Now" : label(x.start);
          const long = x.kind === "event" ? minutesLabel((x.end - x.start) / 60_000) : minutesLabel(x.task.minutes);
          const pick: Draft = x.kind === "event" ? { task: x.title, minutes: Math.round((x.end - Math.max(x.start, now)) / 60_000) } : { task: x.task.task, minutes: x.task.minutes };
          const lit = !!picked && picked === pick.task;
          const body = <><Lantern look={x.kind === "event" ? "cool" : x.kind === "loose" && !lit ? "dim" : "lit"} />
            <b>{x.kind === "event" ? x.title : x.task.task}</b></>;
          return <li key={x.id} data-kind={x.kind} data-picked={lit || undefined} style={{ "--i": i } as React.CSSProperties}>
            {onPick ? <button type="button" className="float" aria-pressed={lit} onClick={() => onPick(pick)}>{body}</button> : <span className="float">{body}</span>}
            <span className="float-when">{task && <Checkbox round checked={false} aria-label={`Complete ${task.task}`} onChange={(e) => finish(task, e.currentTarget.closest("li"))} />}
              <span>{when}, {long}</span></span>
          </li>;
        })}
      </ol> : <p className="lake-empty">{more > 0 ? "Nothing to lock in for right now. The rest of today is in your planner." : "Nothing planned yet. Work you save for later floats here."}</p>}
      {rising.map((r) => <span key={r.id} className="rising" style={{ left: r.x, top: r.y }} aria-hidden="true" onAnimationEnd={(e) => { if (e.target === e.currentTarget) setRising((all) => all.filter((x) => x !== r)); }}><Lantern /></span>)}
    </section>
  );
}

// Where finished tasks hang in the sky, as shares of the scene.
const SKY = [[86, 24], [17, 21], [93, 36], [79, 17], [12, 35], [95, 19], [23, 31], [84, 39]];
/** Everything finished today, up among the clouds. */
export function DoneSky({ count }: { count: number }) {
  if (!count) return null;
  return <div className="done-sky">
    {SKY.slice(0, count).map(([x, y], i) => <span key={i} style={{ left: `${x}%`, top: `${y}%`, "--s": 1 - (i % 3) * .2, "--d": `${-i * 1.700}s` } as React.CSSProperties}><Lantern /></span>)}
  </div>;
}
