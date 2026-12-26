"use client";
// Today as lanterns on the lake: the next one nearest, the rest drifting away. Pick one to work on it; tick it and it goes up into the sky.
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { dayKey, planDay } from "@/lib/day-plan";
import type { DayItem } from "@/lib/home";
import { minutesLabel } from "../app-client";
import type { Agenda } from "../planner/calendar";
import type { Plan } from "../planner/plans";
import { busyFrom, hourLabel, timeLabel, useHours } from "../planner/use-day";
import { Lantern } from "../scenery";
import { Button, Checkbox, toast } from "../ui";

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
  /** The task in the sentence above. */ picked?: string; /** Missing while a session runs. */ onPick?: (p: Plan) => void; onFinished: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const [rising, setRising] = useState<Rising[]>([]);
  const [hours] = useHours();
  const today = now ? dayKey(now) : "";
  const loose = plans.filter((p) => !p.done && !p.at).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const waiting: (DayItem | { kind: "loose"; id: string; task: Plan })[] = [...items, ...loose.map((task) => ({ kind: "loose" as const, id: task.id, task }))];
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
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const task = text.replace(/\s+/g, " ").trim();
    if (task && save([...plans, { id: crypto.randomUUID(), task, minutes: 25, done: false }])) setText("");
  };

  return (
    <section className="lake" aria-labelledby="lake-title">
      <h2 id="lake-title" className="sr-only">Today</h2>
      {waiting.length > 0 ? <ol className="lake-line">
        {waiting.slice(0, SHOWN).map((x, i) => {
          const task = x.kind === "event" ? null : x.task;
          const on = x.kind !== "loose" && x.start <= now && x.end > now;
          const when = x.kind === "loose" ? (x.task.due ? deadline(x.task.due, today) : "Any time") : on ? `Now, until ${label(x.end)}` : label(x.start);
          const long = x.kind === "event" ? minutesLabel((x.end - x.start) / 60_000) : minutesLabel(x.task.minutes);
          const body = <><Lantern look={x.kind === "event" ? "cool" : x.kind === "loose" && picked !== x.id ? "dim" : "lit"} />
            <b>{x.kind === "event" ? x.title : x.task.task}</b></>;
          return <li key={x.id} data-kind={x.kind} data-picked={(!!task && picked === x.id) || undefined} style={{ "--i": i } as React.CSSProperties}>
            {task && onPick ? <button type="button" className="float" aria-pressed={picked === x.id} onClick={() => onPick(task)}>{body}</button> : <span className="float">{body}</span>}
            <span className="float-when">{task && <Checkbox round checked={false} aria-label={`Complete ${task.task}`} onChange={(e) => finish(task, e.currentTarget.closest("li"))} />}
              <span>{when}<small>{long}{x.kind === "event" && ", calendar"}</small></span></span>
          </li>;
        })}
      </ol> : <p className="lake-empty">Nothing on the water yet. Add something and it’ll float here.</p>}
      <div className="lake-dock glass">
        <form onSubmit={add}>
          <input aria-label="Add a task" placeholder="Add a task" autoComplete="off" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" size="sm" variant={text.trim() ? "primary" : "ghost"} disabled={!text.trim()}>Add</Button>
        </form>
        {loose.length > 0 && <Button size="sm" disabled={reading} onClick={planIt}>Plan my day</Button>}
        <Link className="lake-more" href="/planner">{waiting.length > SHOWN ? `${waiting.length - SHOWN} more in the planner` : "Open planner"}</Link>
      </div>
      {rising.map((r) => <span key={r.id} className="rising" style={{ left: r.x, top: r.y }} aria-hidden="true" onAnimationEnd={(e) => { if (e.target === e.currentTarget) setRising((all) => all.filter((x) => x !== r)); }}><Lantern /></span>)}
    </section>
  );
}

// Where finished tasks hang in the sky, as shares of the scene.
const SKY = [[74, 13], [86, 21], [66, 24], [93, 9], [80, 31], [60, 10], [96, 29], [70, 36]];
/** Everything finished today, up among the clouds. */
export function DoneSky({ count }: { count: number }) {
  if (!count) return null;
  return <div className="done-sky">
    {SKY.slice(0, count).map(([x, y], i) => <span key={i} style={{ left: `${x}%`, top: `${y}%`, "--s": 1 - (i % 3) * .2, "--d": `${-i * 1.700}s` } as React.CSSProperties}><Lantern /></span>)}
    <p>{count} done today</p>
  </div>;
}

/** The list as it is when a toast's Undo is pressed, not as it was when the toast appeared. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useEffect(() => { ref.current = value; }, [value]);
  return useCallback(() => ref.current, []);
}
