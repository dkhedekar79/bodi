"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { dayKey } from "@/lib/day-plan";
import { AppShell, Spinner } from "../app-shell";
import { clock, greeting, minutesLabel, useLive, useNow, type Live } from "../app-client";
import { useAgenda } from "../planner/calendar";
import { usePlans, type Plan } from "../planner/plans";
import { Replan } from "../planner/replan";
import { timeLabel } from "../planner/use-day";
import StartForm from "../start-form";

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
      {offline && <p className="offline-note" role="status">Can’t reach Bodi right now. Retrying…</p>}
      {!me?.onboarded || !live ? <Spinner /> : <div className="bridge">
        <div className="welcome">
          <p className="eyebrow">{new Date().toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"})}</p>
          <h1>{greeting()}{me.firstName ? <>, {me.firstName}</> : null}.</h1>
          {running ? <LiveSession live={live} /> : <StartForm key={plan?.id ?? asked} initial={plan ?? event} conns={live.connections} onStarted={async (task) => {
            await reload();
            router.push(plan && task === plan.task ? `/lockin?plan=${plan.id}` : "/lockin");
          }}/>}
        </div>
        {ready && <div className="today">
          <Replan plans={plans} save={save} live={live} agenda={agenda} waiting={status === "ready" && !agenda} />
          <Today plans={plans} running={running} tick={(id) => save(plans.map(p => p.id === id ? { ...p, done: true, doneAt: new Date().toISOString() } : p))} />
        </div>}
      </div>}
    </AppShell>
  );
}

/** Today's blocks in order, then what has no time yet. */
function Today({ plans, running, tick }: { plans: Plan[]; running: boolean; tick: (id: string) => void }) {
  const now = useNow();
  const today = now ? dayKey(now) : "";
  const open = plans.filter(p => !p.done);
  const timed = open.filter(p => p.at && dayKey(Date.parse(p.at)) === today).sort((a, b) => a.at!.localeCompare(b.at!));
  const loose = open.filter(p => !p.at);
  const items = [...timed, ...loose].slice(0, 6);
  return (
    <section aria-labelledby="today-title">
      <div className="panel-head"><h2 id="today-title">Today</h2>{timed.length > 0 && <span>{minutesLabel(timed.reduce((n, p) => n + p.minutes, 0))} planned</span>}</div>
      {items.length ? <ul>{items.map(p => <li key={p.id}>
        <input type="checkbox" checked={false} aria-label={`Complete ${p.task}`} onChange={() => tick(p.id)} />
        <span>{p.task}<small>{p.at ? `${timeLabel(p.at)} · ` : ""}{p.minutes} min</small></span>
        {!running && <Link className="link" href={`/dashboard?plan=${p.id}`}>Start</Link>}
      </li>)}</ul> : <p className="start-hint">No tasks yet. Add what needs doing and I’ll fit it around your calendar.</p>}
      <Link className={loose.length || !items.length ? "btn-quiet" : "link"} href="/planner">{!items.length ? "Add tasks" : loose.length ? "Plan my day" : "Open planner"}</Link>
    </section>
  );
}

function LiveSession({ live }: { live: Live }) {
  const now = useNow();
  const { status, endsAt, task } = live.session;
  return <section className="live-session">
    <p>{status === "break" ? "On a break" : "Focusing on"} · {task}</p>
    <strong>{now ? clock(Date.parse(endsAt) - now) : "--:--"}</strong>
    <Link className="btn-main" href="/lockin">Return to session</Link>
  </section>;
}
