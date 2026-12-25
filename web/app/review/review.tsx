"use client";
import Link from "next/link";
import { useState } from "react";
import { addDays, dayKey, nextMonday, planWeek, type Placed } from "@/lib/day-plan";
import { reviewWeek } from "@/lib/week-review";
import { AppShell, PageSkeleton } from "../app-shell";
import { Button, ButtonLink, PageHeader } from "../ui";
import { minutesLabel, useLive, useNow } from "../app-client";
import { useAgenda } from "../planner/calendar";
import { usePlans } from "../planner/plans";
import { busyFrom, timeLabel, useBestHour, useBlocks, useHours } from "../planner/use-day";

const dayName = (ms: number) => new Date(ms).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });

export default function Review() {
  const { me } = useLive(10_000);
  const { plans, save, ready, problem } = usePlans(me?.id ?? "");
  const { status, agenda } = useAgenda();
  const blocks = useBlocks();
  const best = useBestHour(blocks);
  const [hours] = useHours();
  const now = useNow();
  const [skip, setSkip] = useState<Set<string>>(() => new Set());
  const [used, setUsed] = useState(false);
  if (!me || !ready || !blocks || !now || (status === "ready" && !agenda)) return <AppShell me={me} active="planner"><div className="page"><PageSkeleton kind="list" label="Looking back at your week" /></div></AppShell>;

  const r = reviewWeek(plans, blocks, now, dayKey(now));
  const monday = nextMonday(now);
  const draft = planWeek({ tasks: plans.filter((p) => !skip.has(p.id)), busy: busyFrom(agenda), hours, now, monday, best });
  const days = [0, 1, 2, 3, 4].map((i) => ({ day: addDays(monday, i), items: draft.placed.filter((p) => dayKey(Date.parse(p.at)) === dayKey(addDays(monday, i))) })).filter((d) => d.items.length);
  const task = (id: string) => plans.find((p) => p.id === id)!;
  const accept = (placed: Placed[]) => {
    const times = new Map(placed.map((p) => [p.id, p.at]));
    if (save(plans.map((p) => (times.has(p.id) ? { ...p, at: times.get(p.id) } : p)))) setUsed(true);
  };
  return (
    <AppShell me={me} active="planner">
      <div className="page review">
        <PageHeader title="Your week" actions={<ButtonLink variant="ghost" href="/planner">Back to planner</ButtonLink>}>{r.blocks ? `${minutesLabel(r.minutes)} of focus in ${r.blocks} ${r.blocks === 1 ? "block" : "blocks"} since Monday${r.bestDay && r.blocks > 1 ? `. ${r.bestDay.label} was your best day, with ${minutesLabel(r.bestDay.minutes)}` : ""}.` : "No focus blocks since Monday. There’s still time, and next week counts too."}</PageHeader>
        {problem && <p className="form-error" role="alert">{problem}</p>}
        <div className="review-cols">
          <section aria-labelledby="done-title"><h2 id="done-title">Done</h2>
            {r.done.length ? <ul>{r.done.map((t) => <li key={t.id}>{t.task}</li>)}</ul> : <p className="start-hint">Nothing ticked off this week.</p>}</section>
          <section aria-labelledby="slip-title"><h2 id="slip-title">Still to do</h2>
            {r.slipped.length ? <ul>{r.slipped.map((t) => <li key={t.id}>{t.task}<small>{t.moves ? `moved ${t.moves === 1 ? "once" : `${t.moves} times`}` : t.due && t.due < dayKey(now) ? "past its deadline" : "missed its time"}</small></li>)}</ul> : <p className="start-hint">Nothing left over.</p>}</section>
        </div>
        <section className="block-section" aria-labelledby="next-title">
          <div className="panel-head"><h2 id="next-title">Next week, drafted</h2>{days.length > 0 && !used && <span>{minutesLabel(draft.placed.reduce((n, p) => n + task(p.id).minutes, 0))}</span>}</div>
          {used ? <p role="status">Next week is in your planner. <Link className="link" href="/planner">Open it</Link></p>
            : !days.length ? <p className="start-hint">Add tasks in the planner and I’ll draft next week around your calendar.</p> : <>
            <p className="start-hint">At most four focused hours a day, around your calendar. Leave out anything that can wait. Nothing is saved until you use it.</p>
            {days.map(({ day, items }) => <div className="agenda-day" key={day}><h3>{dayName(day)}</h3>
              <ul className="review-day">{items.map((x) => <li key={x.id}><b>{timeLabel(x.at)}</b><span>{task(x.id).task}<small>{task(x.id).minutes} min</small></span>
                <Button variant="ghost" size="sm" aria-label={`Leave out ${task(x.id).task}`} onClick={() => setSkip((s) => new Set(s).add(x.id))}>Leave out</Button></li>)}</ul></div>)}
            {draft.left.length > 0 && <p className="start-hint">Doesn’t fit next week: {draft.left.map((id) => task(id).task).join(", ")}.</p>}
            <div className="setting-actions"><Button variant="primary" onClick={() => accept(draft.placed)}>Use this plan</Button>
              {skip.size > 0 && <Button variant="ghost" onClick={() => setSkip(new Set())}>Put everything back</Button>}</div></>}
        </section>
      </div>
    </AppShell>
  );
}
