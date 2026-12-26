"use client";
import { useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { dayKey } from "@/lib/day-plan";
import { biggestPull, ideas, restOfDay, rightNow, type DayItem, type Idea } from "@/lib/home";
import { AppShell, PageSkeleton } from "../app-shell";
import { clock, greeting, minutesLabel, useLive, useNow, type Live } from "../app-client";
import { useAgenda } from "../planner/calendar";
import { usePlans } from "../planner/plans";
import { Replan } from "../planner/replan";
import { hourLabel, timeLabel, useBestHour } from "../planner/use-day";
import { hourOf, Scenery } from "../scenery";
import StartForm from "../start-form";
import { ButtonLink, ProgressBar } from "../ui";
import { useStart } from "../use-start";
import { useStats } from "../use-stats";
import { Camp, WeekSky } from "./below";
import { DoneSky, Lake } from "./lake";
import { SetUp, useGroups } from "./side";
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
  const picks = useMemo(() => (now && ready ? ideas(plans, history?.blocks ?? [], now) : []), [plans, history, now, ready]);
  const items = useMemo(() => (now ? restOfDay(plans, agenda?.items ?? [], now) : []), [plans, agenda, now]);
  const done = now ? plans.filter((p) => p.done && p.doneAt && dayKey(Date.parse(p.doneAt)) === dayKey(now)).length : 0;

  // Sent here from the planner with a task or a calendar event: it fills the sentence in, nothing starts by itself.
  const plan = plans.find((p) => !p.done && p.id === params.get("plan"));
  const event = params.get("task")?.trim().slice(0, 200);
  const asked = plan ?? (event ? { task: event, minutes: Number(params.get("minutes")) || 25 } : undefined);
  const s = useStart({ suggested: asked ?? picks[0], conns: live?.connections ?? null, onStarted: async (task) => {
    await reload();
    const from = plans.find((p) => !p.done && p.task === task);
    router.push(from ? `/lockin?plan=${from.id}` : "/lockin");
  } });
  const chosen = plans.find((p) => !p.done && p.task === s.task);
  const idea = picks.find((x) => x.task === s.task);
  const hour = hourOf(now);
  const hello = `${greeting()}${me?.firstName ? `, ${me.firstName}` : ""}.`;
  if (!me?.onboarded || !live || !now) return <AppShell me={me} active="dashboard"><PageSkeleton kind="home" label="Loading Home" /></AppShell>;
  const pull = history ? biggestPull(history.blocks, now) : null;
  const says = best !== null ? <>You do your best work around <b>{hourLabel(best)}</b>.</> : pull ? <><b>{pull.site}</b> keeps pulling you away. I’m watching it.</> : null;
  return (
    <AppShell me={me} active="dashboard">
      <div className="home">
        <div className="home-scene">
          <Scenery hour={hour} />
          <DoneSky count={done} />
          <header className="home-head"><h1>{hello}</h1><p><Glance minutes={history?.stats.days.at(-1)?.minutes ?? 0} items={items} now={now} /></p></header>
          {offline && <p className="offline-note" role="status">You look offline. Bodi will catch up when you’re back.</p>}
          <div className="home-now">
            {running ? <LiveSession live={live} />
              : <StartForm s={s} conns={live.connections} id="start" kicker={idea && ready ? reason(idea) : undefined} />}
          </div>
          {says && !running && <p className="bodi-says">{says}</p>}
          {ready && <Replan plans={plans} save={save} live={live} agenda={agenda} waiting={status === "ready" && !agenda} />}
          {ready && <Lake plans={plans} save={save} items={items} agenda={agenda} reading={status === "ready" && !agenda} best={best} now={now} picked={running ? undefined : chosen?.id}
            onPick={running ? undefined : (p) => { s.pick({ task: p.task, minutes: p.minutes }); }} onFinished={(id) => { if (id === chosen?.id) s.pick(rest(picks, id)); }} />}
        </div>
        <div className="home-below">
          {history && <WeekSky data={history} now={now} hour={hour === "dusk" ? "night" : "dusk"} />}
          <Camp groups={groups} viewerId={me.id} now={now} />
          {ready && <SetUp chrome={live.connections.extensionPaired} calendar={status === "ready" ? !agenda || agenda.calendars.length > 0 : null} task={plans.length > 0} />}
        </div>
      </div>
    </AppShell>
  );
}

/** What to offer once this one is ticked off. */
const rest = (picks: Idea[], id: string) => picks.find((x) => x.id !== id) ?? { task: "", minutes: 25 };

/** Today so far, and how long until something else needs them. */
function Glance({ minutes, items, now }: { minutes: number; items: DayItem[]; now: number }) {
  const at = rightNow(items, now);
  return <>{minutes ? `${minutesLabel(minutes)} of focus so far.` : "Let’s start with one thing."}{at && (at.free
    ? ` You’re free until ${timeLabel(new Date(at.until).toISOString())}.`
    : ` ${at.title} is on until ${timeLabel(new Date(at.until).toISOString())}.`)}</>;
}

/** Why this one is filled in. */
function reason(x: Idea) {
  if (x.why === "now") return "Planned for now";
  if (x.why === "soon" || x.why === "later") return `Up next at ${timeLabel(x.at!)}`;
  if (x.why === "due") return x.due! < dayKey(Date.now()) ? "This one’s overdue" : "Due today";
  return x.why === "again" ? "Pick up where you left off" : "Next on your list";
}

function LiveSession({ live }: { live: Live }) {
  const now = useNow();
  const { status, startedAt, endsAt, task } = live.session;
  const length = Date.parse(endsAt) - Date.parse(startedAt);
  const resting = status === "break";
  return <section className="live-session" aria-label="Your session">
    <p className="say-kicker">{resting ? "On a break from" : "You’re on"}</p>
    <p className="live-task">{task}</p>
    <strong>{now ? clock(Date.parse(endsAt) - now) : "--:--"}</strong>
    {!resting && now > 0 && length > 0 && <ProgressBar value={(now - Date.parse(startedAt)) / length} label="How far through the session you are" />}
    <ButtonLink variant="primary" size="lg" href="/lockin">Back to your session</ButtonLink>
  </section>;
}
