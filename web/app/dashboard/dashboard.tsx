"use client";
import { useEffect, useMemo, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { dayKey } from "@/lib/day-plan";
import { biggestPull, ideas, restOfDay, rightNow, type DayItem } from "@/lib/home";
import { AppShell, PageSkeleton } from "../app-shell";
import { greeting, minutesLabel, sessionClock, useLive, useNow, type Live } from "../app-client";
import { useAgenda } from "../planner/calendar";
import { usePlans } from "../planner/plans";
import { Replan } from "../planner/replan";
import { hourLabel, timeLabel, useBestHour } from "../planner/use-day";
import { hourOf, Scenery } from "../scenery";
import StartForm from "../start-form";
import { ButtonLink, ProgressBar, toast } from "../ui";
import { useStart } from "../use-start";
import { useStats } from "../use-stats";
import { GroupPill, WeekPill } from "./glance";
import { DoneSky, Lake } from "./lake";
import { isFocusTask } from "@/lib/worth-focus";
import { Pulse } from "./pulse";
import { useGroups } from "./use-groups";
import "./dashboard.css";

export default function Dashboard() {
  const { me, live, offline, reload } = useLive(4000);
  const { plans, save, ready } = usePlans(me?.id ?? "");
  const { status, agenda } = useAgenda();
  const history = useStats(live?.session.status ?? null);
  const groups = useGroups(!!me?.onboarded);
  const best = useBestHour(history?.blocks ?? null);
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => { if (me && !me.onboarded) router.replace("/onboarding"); }, [me, router]);
  const running = live?.session.status === "active" || live?.session.status === "break";

  // To the minute, so the lists aren't worked out again every second.
  const now = Math.floor(useNow() / 60_000) * 60_000;
  const picks = useMemo(() => (now && ready ? ideas(plans.filter((p) => isFocusTask(p.task)), history?.blocks ?? [], now) : []), [plans, history, now, ready]);
  const items = useMemo(() => (now ? restOfDay(plans, agenda?.items ?? [], now) : []), [plans, agenda, now]);
  const done = now ? plans.filter((p) => p.done && p.doneAt && dayKey(Date.parse(p.doneAt)) === dayKey(now)).length : 0;

  // Sent here from the planner with a task or a calendar event: it fills the box in, nothing starts by itself.
  const plan = plans.find((p) => !p.done && p.id === params.get("plan"));
  const event = params.get("task")?.trim().slice(0, 200);
  const asked = plan ?? (event ? { task: event, minutes: Number(params.get("minutes")) || 25 } : undefined);
  const s = useStart({ suggested: asked, counting: params.get("stopwatch") === "1", conns: live?.connections ?? null, onStarted: async (task) => {
    await reload();
    const from = plans.find((p) => !p.done && p.task === task);
    router.push(from ? `/lockin?plan=${from.id}` : "/lockin");
  } });
  // Straight from setting up: Bodi offers to get the first task ready.
  const offered = useRef(false);
  const offer = params.get("setup") === "1" && !!live && !!me?.onboarded;
  useEffect(() => {
    if (!offer || offered.current) return;
    offered.current = true;
    s.plan();
    router.replace("/dashboard", { scroll: false });
  }, [offer, s, router]);
  const chosen = plans.find((p) => !p.done && p.task === s.task);
  const hour = hourOf(now);
  const hello = `${greeting()}${me?.firstName ? `, ${me.firstName}` : ""}.`;
  if (!me?.onboarded || !live || !now) return <AppShell me={me} active="dashboard"><PageSkeleton kind="home" label="Loading Home" /></AppShell>;
  const pull = history ? biggestPull(history.blocks, now) : null;
  const says = best !== null ? <>You do your best work around <b>{hourLabel(best)}</b>.</> : pull ? <><b>{pull.site}</b> keeps pulling you away. I’m watching it.</> : null;
  return (
    <AppShell me={me} active="dashboard">
      <div className="home">
        <Scenery hour={hour} />
        <DoneSky count={done} />
        <header className="home-top">
          <p><Glance minutes={history?.stats.days.at(-1)?.minutes ?? 0} done={done} items={items} now={now} /></p>
          <div className="home-pills">{history && <WeekPill stats={history.stats} />}{groups && <GroupPill groups={groups} viewerId={me.id} now={now} />}</div>
        </header>
        {offline && <p className="offline-note" role="status">You look offline. Bodi will catch up when you’re back.</p>}
        <div className="home-now">
          {running ? <><h1 className="sr-only">{hello}</h1><LiveSession live={live} /></> : <>
            <h1>{hello}</h1>
            <StartForm s={s} conns={live.connections} id="start" placeholder={picks[0] ? `What are we working on? Maybe “${short(picks[0].task)}”` : undefined}
              onSave={({ task, minutes }) => { if (save([...plans, { id: crypto.randomUUID(), task, minutes, done: false }])) toast("Saved for later."); }} />
          </>}
          {ready && <Replan plans={plans} save={save} live={live} agenda={agenda} waiting={status === "ready" && !agenda} />}
        </div>
        {history && <Pulse stats={history.stats} />}
        {says && !running && <p className="bodi-says">{says}</p>}
        {ready && <Lake plans={plans} save={save} items={items} agenda={agenda} reading={status === "ready" && !agenda} best={best} now={now} picked={running ? undefined : s.task}
          onPick={running ? undefined : (d) => { s.pick(d); document.getElementById("start-task")?.focus(); }} onFinished={(id) => { if (id === chosen?.id) s.pick({ task: "", minutes: 25 }); }} />}
      </div>
    </AppShell>
  );
}

const short = (t: string) => (t.length > 34 ? `${t.slice(0, 32).trimEnd()}…` : t);

/** Today so far, and how long until something else needs them. */
function Glance({ minutes, done, items, now }: { minutes: number; done: number; items: DayItem[]; now: number }) {
  const at = rightNow(items, now);
  return <>{minutes ? `${minutesLabel(minutes)} of focus today${done ? `, ${done} done` : ""}.` : done ? `${done} done today.` : ""}{at && (at.free
    ? ` You’re free until ${timeLabel(new Date(at.until).toISOString())}.`
    : ` ${at.title} is on until ${timeLabel(new Date(at.until).toISOString())}.`)}</>;
}

function LiveSession({ live }: { live: Live }) {
  const now = useNow();
  const { status, startedAt, endsAt, task, stopwatch } = live.session;
  const length = Date.parse(endsAt) - Date.parse(startedAt);
  const resting = status === "break";
  return <section className="live-session" aria-label="Your session">
    <p className="live-kicker">{resting ? "On a break from" : "You’re on"}</p>
    <p className="live-task">{task}</p>
    <strong>{now ? sessionClock(live.session, now) : "--:--"}</strong>
    {!resting && !stopwatch && now > 0 && length > 0 && <ProgressBar value={(now - Date.parse(startedAt)) / length} label="How far through the session you are" />}
    <ButtonLink variant="primary" size="lg" href="/lockin">Back to your session</ButtonLink>
  </section>;
}
