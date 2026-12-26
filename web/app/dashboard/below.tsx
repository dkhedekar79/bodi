"use client";
// Below the lake: the week as lanterns in the evening sky, then the people you focus with.
import Link from "next/link";
import { standings, weekChange, liveliest, ordinal, shortBoard } from "@/lib/home";
import type { RankedChallenge } from "@/lib/challenges";
import { clock, minutesLabel, useNow, type FocusBlock, type Stats } from "../app-client";
import { Lantern, Scenery, type Hour } from "../scenery";
import { ButtonLink } from "../ui";

export function WeekSky({ data: { stats, blocks }, now, hour }: { data: { stats: Stats; blocks: FocusBlock[] }; now: number; hour: Hour }) {
  const change = now ? weekChange(blocks, now) : null;
  const most = Math.max(60, ...stats.days.map((d) => d.minutes));
  const more = change !== null && Math.abs(change) >= 5 ? `${minutesLabel(Math.abs(change))} ${change > 0 ? "more" : "less"} than the week before` : null;
  const facts = [stats.streakDays > 1 && `${stats.streakDays} days in a row`, stats.week.focusPercent != null && `${stats.week.focusPercent}% on task`].filter(Boolean).join(", ");
  return (
    <section className="week-sky" aria-labelledby="week-title">
      <Scenery hour={hour} />
      <div className="week-words">
        <h2 id="week-title">{stats.weekMinutes ? <>{minutesLabel(stats.weekMinutes)} this week</> : "A quiet week so far"}</h2>
        <p>{stats.weekMinutes ? [more, facts].filter(Boolean).map((x) => `${x}.`).join(" ") : "Every session sends a lantern up. Ten minutes counts."} <Link className="link" href="/progress">See progress</Link></p>
      </div>
      <ol className="week-days">{stats.days.map((d, i) => <li key={d.date} data-today={i === 6 || undefined} style={{ "--h": d.minutes / most } as React.CSSProperties}>
        <b>{d.minutes ? minutesLabel(d.minutes) : <span className="sr-only">Nothing</span>}</b><Lantern look={d.minutes ? "lit" : "dim"} /><i aria-hidden="true" /><span>{i === 6 ? "Today" : d.label}</span></li>)}</ol>
    </section>
  );
}

export function Camp({ groups, viewerId, now }: { groups: RankedChallenge[] | null; viewerId: string; now: number }) {
  if (!groups || !now) return null;
  const group = liveliest(groups, viewerId, now);
  if (!group) return (
    <section className="camp" aria-labelledby="camp-title"><div className="camp-words">
      <h2 id="camp-title">Bring someone along</h2>
      <p>Start a group with friends. You’ll see who’s focusing, and whoever leads on Monday wins the week.</p>
      <ButtonLink size="lg" href="/challenges">Start a group</ButtonLink></div></section>
  );
  const board = standings(group);
  const mine = board.find((s) => s.member.id === viewerId);
  const alone = group.members.length === 1;
  const others = group.members.filter((m) => m.focusing && m.id !== viewerId).map((m) => m.name || "Someone");
  const room = group.room && Date.parse(group.room.endsAt) > now ? group.room : null;
  return (
    <section className="camp" aria-labelledby="camp-title">
      <div className="camp-words">
        <h2 id="camp-title">{group.name}</h2>
        <p>{alone ? "It’s only you in here so far. Send someone the invite link." : !mine?.member.stats.week.score ? "One session puts you on this week’s board." : mine.rank === 1 ? "You’re leading this week." : `You’re ${ordinal(mine.rank)} of ${board.length} this week.`}
          {others.length > 0 && ` ${others.length > 2 ? `${others.length} people are` : `${others.join(" and ")} ${others.length > 1 ? "are" : "is"}`} focusing right now.`}</p>
        {room && <RoomTime room={room} />}
        <div className="camp-go"><ButtonLink size="lg" variant={room ? "primary" : "secondary"} href="/challenges">{room ? (room.joined ? "Back to the room" : "Join them") : alone ? "Invite someone" : "Start a block together"}</ButtonLink>
          {groups.length > 1 && <Link className="link" href="/challenges">All groups</Link>}</div>
      </div>
      {!alone && <ol className="camp-board">{shortBoard(board, viewerId).map(({ member: m, rank }) => <li key={m.id} data-you={m.id === viewerId || undefined}>
        <strong>{rank}</strong>
        <span><b>{m.id === viewerId ? "You" : m.name || "Bodi member"}</b><small data-on={m.focusing || undefined}>{m.focusing ? "Focusing now" : `${minutesLabel(m.stats.week.creditedMinutes)} this week`}</small></span>
        <em>{m.stats.week.score}<small>points</small></em></li>)}</ol>}
    </section>
  );
}
function RoomTime({ room }: { room: NonNullable<RankedChallenge["room"]> }) {
  const now = useNow();
  const wait = Date.parse(room.startsAt) - now;
  return <p className="camp-room"><b>{room.minutes} minutes together.</b> {wait > 0 ? `Starting in ${clock(wait)}` : `${Math.max(1, Math.round((Date.parse(room.endsAt) - now) / 60_000))} min left`}</p>;
}
