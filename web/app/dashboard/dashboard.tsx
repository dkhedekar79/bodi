"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { dayKey } from "@/lib/day-plan";
import { AppShell, PageSkeleton } from "../app-shell";
import { clock, greeting, minutesLabel, useLive, useNow, type Live } from "../app-client";
import { useAgenda } from "../planner/calendar";
import { usePlans, type Plan } from "../planner/plans";
import { Replan } from "../planner/replan";
import { timeLabel } from "../planner/use-day";
import StartForm from "../start-form";
import { ButtonLink, Checkbox, toast } from "../ui";
import { useStats } from "../use-stats";

export default function Dashboard() {
  const { me, live, offline, reload } = useLive(4000);
  const { plans, save, ready } = usePlans(me?.id ?? "");
  const { status, agenda } = useAgenda();
  const params = useSearchParams();
  const plan = plans.find(p => !p.done && p.id === params.get("plan"));
  // From a calendar event on the planner: fills the box in, nothing starts by itself.
  const asked = params.get("task")?.trim().slice(0, 200);
  const event = asked ? { task: asked, minutes: Math.min(90, Math.max(1, Math.round(Number(params.get("minutes"))) || 25)) } : undefined;
  const router = useRouter();
  useEffect(() => { if (me && !me.onboarded) router.replace("/onboarding"); }, [me, router]);
  const running = live?.session.status === "active" || live?.session.status === "break";
  return (
    <AppShell me={me} active="dashboard">
      {!me?.onboarded || !live ? <div className="home"><PageSkeleton kind="home" label="Loading Home" /></div> : <div className="home">
        {offline && <p className="offline-note" role="status">You look offline. Bodi will catch up when you’re back.</p>}
        <header className="home-head">
          <h1>{greeting()}{me.firstName ? <>, {me.firstName}</> : null}.</h1>
          <Done />
        </header>
        {running ? <LiveSession live={live} /> : <StartForm key={plan?.id ?? asked} initial={plan ?? event} conns={live.connections} onStarted={async (task) => {
          await reload();
          router.push(plan && task === plan.task ? `/lockin?plan=${plan.id}` : "/lockin");
        }}/>}
        {ready && <>
          <Replan plans={plans} save={save} live={live} agenda={agenda} waiting={status === "ready" && !agenda} />
          <Today plans={plans} running={running} set={(id, done) => save(plans.map(p => p.id === id ? { ...p, done, doneAt: done ? new Date().toISOString() : undefined } : p))} />
        </>}
      </div>}
    </AppShell>
  );
}

/** What has been done today, in one line. Says something kind and true when that's nothing yet. */
function Done() {
  const today = useStats()?.stats.days.at(-1);
  if (!today) return <p className="lede">&nbsp;</p>;
  return <p className="lede">{today.minutes ? `${minutesLabel(today.minutes)} of focus so far today.` : "Let’s start with one thing."}</p>;
}

/** Today's blocks in order, then what has no time yet. */
function Today({ plans, running, set }: { plans: Plan[]; running: boolean; set: (id: string, done: boolean) => void }) {
  const now = useNow();
  const today = now ? dayKey(now) : "";
  const open = plans.filter(p => !p.done);
  const timed = open.filter(p => p.at && dayKey(Date.parse(p.at)) === today).sort((a, b) => a.at!.localeCompare(b.at!));
  const loose = open.filter(p => !p.at);
  const items = [...timed, ...loose].slice(0, 5);
  const finish = (p: Plan) => { set(p.id, true); toast("That’s one less thing to think about.", { label: "Undo", run: () => set(p.id, false) }); };
  return (
    <section className="today" aria-labelledby="today-title">
      <div className="panel-head"><h2 id="today-title">Today</h2>{timed.length > 0 && <span>{minutesLabel(timed.reduce((n, p) => n + p.minutes, 0))} planned</span>}</div>
      {items.length ? <ul className="rows">{items.map(p => <li key={p.id} className="task-row">
        <Checkbox round checked={false} aria-label={`Complete ${p.task}`} onChange={() => finish(p)} />
        <span className="task-name">{p.task}<small>{p.at ? `${timeLabel(p.at)} · ` : ""}{p.minutes} min</small></span>
        {!running && <ButtonLink variant="ghost" size="sm" href={`/dashboard?plan=${p.id}`} aria-label={`Start ${p.task}`}>Start</ButtonLink>}
      </li>)}</ul> : <p className="start-hint">Nothing on the list. Suspiciously organised.</p>}
      <Link className="link today-more" href="/planner">{!items.length ? "Add a task" : loose.length ? "Plan my day" : "Open planner"}</Link>
    </section>
  );
}

function LiveSession({ live }: { live: Live }) {
  const now = useNow();
  const { status, endsAt, task } = live.session;
  return <section className="live-session" aria-label="Your session">
    <p>{status === "break" ? "On a break from" : "Focusing on"} <b>{task}</b></p>
    <strong>{now ? clock(Date.parse(endsAt) - now) : "--:--"}</strong>
    <ButtonLink variant="primary" href="/lockin">Return to session</ButtonLink>
  </section>;
}
