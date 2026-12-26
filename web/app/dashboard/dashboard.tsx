"use client";
import { useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { dayKey } from "@/lib/day-plan";
import { ideas, restOfDay, rightNow, type DayItem, type Idea } from "@/lib/home";
import { AppShell, PageSkeleton } from "../app-shell";
import { clock, greeting, minutesLabel, useLive, useNow, type Live } from "../app-client";
import { useAgenda } from "../planner/calendar";
import { usePlans } from "../planner/plans";
import { Replan } from "../planner/replan";
import { timeLabel, useBestHour } from "../planner/use-day";
import StartForm from "../start-form";
import { ButtonLink, ProgressBar } from "../ui";
import { useStats } from "../use-stats";
import { GroupNow, Noticed, SetUp, useGroups, Week } from "./side";
import { Lately } from "./lately";
import { Today } from "./today";
import "./dashboard.css";

export default function Dashboard() {
  const { me, live, offline, reload } = useLive(4000);
  const { plans, save, ready } = usePlans(me?.id ?? "");
  const { status, agenda } = useAgenda();
  const history = useStats(live?.session.status ?? null);
  const groups = useGroups(!!me?.onboarded);
  const best = useBestHour(history?.blocks ?? null);
  const params = useSearchParams();
  const plan = plans.find(p => !p.done && p.id === params.get("plan"));
  // From a calendar event on the planner: fills the box in, nothing starts by itself.
  const asked = params.get("task")?.trim().slice(0, 200);
  const event = asked ? { task: asked, minutes: Math.min(90, Math.max(1, Math.round(Number(params.get("minutes"))) || 25)) } : undefined;
  const router = useRouter();
  useEffect(() => { if (me && !me.onboarded) router.replace("/onboarding"); }, [me, router]);
  const running = live?.session.status === "active" || live?.session.status === "break";
  const reading = status === "ready" && !agenda;

  // To the minute, so the lists aren't worked out again every second.
  const now = Math.floor(useNow() / 60_000) * 60_000;
  const picks = useMemo(() => (now && ready ? ideas(plans, history?.blocks ?? [], now) : []), [plans, history, now, ready]);
  const items = useMemo(() => (now ? restOfDay(plans, agenda?.items ?? [], now) : []), [plans, agenda, now]);
  return (
    <AppShell me={me} active="dashboard">
      {!me?.onboarded || !live ? <PageSkeleton kind="home" label="Loading Home" /> : <div className="home">
        <div className="home-main">
          <header className="home-head">
            <h1>{greeting()}{me.firstName ? <>, {me.firstName}</> : null}.</h1>
            <p className="lede">{history && now ? <Glance minutes={history.stats.days.at(-1)?.minutes ?? 0} items={items} now={now} /> : <>&nbsp;</>}</p>
          </header>
          {offline && <p className="offline-note" role="status">You look offline. Bodi will catch up when you’re back.</p>}
          {running ? <LiveSession live={live} /> : <StartForm key={plan?.id ?? asked} initial={plan ?? event} ideas={picks} ideaNote={reason} conns={live.connections} onStarted={async (task) => {
            await reload();
            const from = plan && task === plan.task ? plan : plans.find(p => !p.done && p.task === task);
            router.push(from ? `/lockin?plan=${from.id}` : "/lockin");
          }} />}
          {ready && <>
            <Replan plans={plans} save={save} live={live} agenda={agenda} waiting={reading} />
            <Today plans={plans} save={save} items={items} agenda={agenda} reading={reading} best={best} running={running} now={now} />
          </>}
        </div>
        <aside className="home-side" aria-label="Your week and your groups">
          <Week data={history} now={now} />
          <GroupNow groups={groups} viewerId={me.id} now={now} />
          {history && <Noticed data={history} best={best} now={now} />}
          {now > 0 && ready && <SetUp chrome={live.connections.extensionPaired} calendar={status === "ready" ? !agenda || agenda.calendars.length > 0 : null} task={plans.length > 0} />}
        </aside>
        {history && history.stats.totalBlocks > 0 && <Lately data={history} now={now} running={running} />}
      </div>}
    </AppShell>
  );
}

/** Today so far, and how long until something else needs them. */
function Glance({ minutes, items, now }: { minutes: number; items: DayItem[]; now: number }) {
  const at = rightNow(items, now);
  return <>{minutes ? `${minutesLabel(minutes)} of focus so far today.` : "Let’s start with one thing."}{at && (at.free
    ? ` You’re free until ${timeLabel(new Date(at.until).toISOString())}.`
    : ` ${at.title} is on until ${timeLabel(new Date(at.until).toISOString())}.`)}</>;
}

/** Why this one is filled in. */
function reason(x: Idea) {
  if (x.why === "now") return "Planned for now";
  if (x.why === "soon" || x.why === "later") return `Up next at ${timeLabel(x.at!)}`;
  if (x.why === "due") return x.due! < dayKey(Date.now()) ? "Overdue" : "Due today";
  return x.why === "again" ? "You stopped this one early" : "First on your list";
}

function LiveSession({ live }: { live: Live }) {
  const now = useNow();
  const { status, startedAt, endsAt, task } = live.session;
  const length = Date.parse(endsAt) - Date.parse(startedAt);
  const resting = status === "break";
  return <section className="live-session" aria-label="Your session">
    <p>{resting ? "On a break from" : "Focusing on"} <b>{task}</b></p>
    <strong>{now ? clock(Date.parse(endsAt) - now) : "--:--"}</strong>
    {!resting && now > 0 && length > 0 && <ProgressBar value={(now - Date.parse(startedAt)) / length} label="How far through the session you are" />}
    <ButtonLink variant="primary" href="/lockin">Return to session</ButtonLink>
  </section>;
}
