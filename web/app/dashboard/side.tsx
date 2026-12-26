"use client";
// The right side of Home: the last 7 days, how your group is doing, and what's left to set up.
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { RankedChallenge } from "@/lib/challenges";
import { biggestPull, liveliest, ordinal, shortBoard, standings, weekChange } from "@/lib/home";
import { clock, minutesLabel, useNow, type FocusBlock, type Stats } from "../app-client";
import { api } from "../lib-client";
import { hourLabel } from "../planner/use-day";
import { ButtonLink, Skeleton } from "../ui";
import { WeekChart } from "../week-chart";

export function Week({ data, now }: { data: { stats: Stats; blocks: FocusBlock[] } | null; now: number }) {
  if (!data) return <section className="week" aria-busy="true"><Skeleton width="40%" /><Skeleton shape="title" width="60%" /><Skeleton shape="block" height={120} /></section>;
  const { stats, blocks } = data;
  const change = now ? weekChange(blocks, now) : null;
  return (
    <section className="week" aria-labelledby="week-title">
      <div className="panel-head"><h2 id="week-title">Last 7 days</h2><Link className="link" href="/progress">Progress</Link></div>
      {!stats.weekBlocks ? <>
        <p className="week-empty">{stats.totalBlocks ? "A quiet week so far. Ten minutes counts." : "Your first session starts this chart. Ten minutes counts."}</p>
        <WeekChart days={stats.days} small />
      </> : <>
        <p className="week-total"><strong>{minutesLabel(stats.weekMinutes)}</strong>{change !== null && Math.abs(change) >= 5 && <span>{minutesLabel(Math.abs(change))} {change > 0 ? "more" : "less"} than the week before</span>}</p>
        <WeekChart days={stats.days} small />
        <dl className="week-facts">
          <div><dt>{stats.streakDays === 1 ? "Day in a row" : "Days in a row"}</dt><dd>{stats.streakDays}</dd></div>
          <div><dt>{stats.weekBlocks === 1 ? "Session" : "Sessions"}</dt><dd>{stats.weekBlocks}</dd></div>
          <div><dt>On task</dt><dd>{stats.week.focusPercent == null ? "–" : `${stats.week.focusPercent}%`}</dd></div>
        </dl>
      </>}
    </section>
  );
}

/** Null while loading, and when groups can't be read: Home then simply leaves them out. */
export function useGroups(on: boolean) {
  const [groups, setGroups] = useState<RankedChallenge[] | null>(null);
  useEffect(() => {
    if (!on) return;
    let stop = false;
    const load = () => { if (document.visibilityState === "visible") api<{ groups: RankedChallenge[] }>("/api/challenges").then((r) => { if (!stop) setGroups(r.groups); }, () => undefined); };
    load();
    const timer = setInterval(load, 30_000);
    document.addEventListener("visibilitychange", load);
    return () => { stop = true; clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [on]);
  return groups;
}

export function GroupNow({ groups, viewerId, now }: { groups: RankedChallenge[] | null; viewerId: string; now: number }) {
  if (!groups || !now) return null;
  const group = liveliest(groups, viewerId, now);
  if (!group) return (
    <section className="home-group" aria-labelledby="group-title">
      <h2 id="group-title">Focus with someone</h2>
      <p>Start a group with friends. You’ll see who’s focusing, and whoever leads the board on Monday wins the week.</p>
      <ButtonLink href="/challenges">Start a group</ButtonLink>
    </section>
  );
  const board = standings(group);
  const mine = board.find((s) => s.member.id === viewerId);
  const name = (m: { id: string; name: string | null }) => (m.id === viewerId ? "You" : m.name || "Bodi member");
  const alone = group.members.length === 1;
  return (
    <section className="home-group" aria-labelledby="group-title">
      <div className="panel-head"><h2 id="group-title">{group.name}</h2><Link className="link" href="/challenges">{groups.length > 1 ? "All groups" : "Open group"}</Link></div>
      <p>{alone ? "It’s only you in here so far. Send someone the invite link." : !mine || !mine.member.stats.week.score ? "One session puts you on this week’s board." : mine.rank === 1 ? "You’re leading this week." : `You’re ${ordinal(mine.rank)} of ${board.length} this week.`}</p>
      {!alone && <ol className="mini-board">{shortBoard(board, viewerId).map(({ member: m, rank }) => <li key={m.id} data-you={m.id === viewerId || undefined}>
        <span className="mini-rank">{rank}</span>
        <span className="mini-name">{name(m)}{m.focusing && <small>Focusing now</small>}</span>
        <span className="mini-score">{minutesLabel(m.stats.week.creditedMinutes)}<small>{m.stats.week.score} points</small></span>
      </li>)}</ol>}
      {group.room && Date.parse(group.room.endsAt) > now ? <RoomOpen room={group.room} /> : <ButtonLink href="/challenges">{alone ? "Invite someone" : "Start a block together"}</ButtonLink>}
    </section>
  );
}
function RoomOpen({ room }: { room: NonNullable<RankedChallenge["room"]> }) {
  const now = useNow();
  const wait = Date.parse(room.startsAt) - now;
  return <div className="room-open">
    <p><b>{room.minutes} minutes together</b>{wait > 0 ? `Starting in ${clock(wait)}` : `${Math.max(1, Math.round((Date.parse(room.endsAt) - now) / 60_000))} min left`}</p>
    <ButtonLink href="/challenges">{room.joined ? "Back to the room" : "Join them"}</ButtonLink>
  </div>;
}

/** What Bodi has worked out from the last sessions. Says nothing until there is something to say. */
export function Noticed({ data: { stats, blocks }, best, now }: { data: { stats: Stats; blocks: FocusBlock[] }; best: number | null; now: number }) {
  const pull = now ? biggestPull(blocks, now) : null;
  if (best === null && !pull) return null;
  return (
    <section className="noticed" aria-labelledby="notice-title">
      <h2 id="notice-title">What I’ve noticed</h2>
      {best !== null && <p>You get the most done around <b>{hourLabel(best)}</b>. Save the hard thing for then.</p>}
      {pull && <p><b>{pull.site}</b> pulled you away in {pull.sessions} of your {stats.weekBlocks} sessions this week.</p>}
      <Link className="link" href="/review">Look back at your week</Link>
    </section>
  );
}

/** What's still worth setting up. Gone once it's all done. `calendar` is null while there is no Chrome to hold one. */
export function SetUp({ chrome, calendar, task }: { chrome: boolean; calendar: boolean | null; task: boolean }) {
  const steps = [
    !chrome && { href: "/onboarding?step=chrome", title: "Connect Chrome", note: "Bodi can open what you need and block what you don’t." },
    calendar === false && { href: "/planner", title: "Add your calendar", note: "So your plan works around your meetings." },
    !task && { href: "/planner", title: "Write down your tasks", note: "Bodi will find a time for each one." },
  ].filter((x) => !!x);
  if (!steps.length) return null;
  return <section className="home-setup" aria-labelledby="setup-title"><h2 id="setup-title">Get more out of Bodi</h2>
    <ul>{steps.map((s) => <li key={s.title}><Link href={s.href}><span><b>{s.title}</b><small>{s.note}</small></span><ArrowRight size={18} strokeWidth={1.7} aria-hidden="true" /></Link></li>)}</ul></section>;
}
