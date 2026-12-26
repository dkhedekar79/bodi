"use client";
// The corner of Home: your week and your group in one line each. The full pages are a press away.
import Link from "next/link";
import type { RankedChallenge } from "@/lib/challenges";
import { liveliest, ordinal, standings } from "@/lib/home";
import { clock, minutesLabel, useNow, type Stats } from "../app-client";

export function WeekPill({ stats }: { stats: Stats }) {
  const most = Math.max(60, ...stats.days.map((d) => d.minutes));
  return (
    <Link className="glance glass" href="/progress" aria-label={`${minutesLabel(stats.weekMinutes)} of focus this week${stats.streakDays > 1 ? `, ${stats.streakDays} days in a row` : ""}. See progress`}>
      <span className="glance-bars" aria-hidden="true">{stats.days.map((d, i) => <i key={d.date} data-today={i === 6 || undefined} style={{ height: `${Math.max(14, 100 * d.minutes / most)}%` }} />)}</span>
      <span><b>{minutesLabel(stats.weekMinutes)}</b><small>{stats.streakDays > 1 ? `${stats.streakDays} days in a row` : "this week"}</small></span>
    </Link>
  );
}

export function GroupPill({ groups, viewerId, now }: { groups: RankedChallenge[]; viewerId: string; now: number }) {
  const group = liveliest(groups, viewerId, now);
  if (!group) return <Link className="glance glass" href="/challenges"><span><b>Focus with friends</b><small>Start a group</small></span></Link>;
  const board = standings(group);
  const mine = board.find((s) => s.member.id === viewerId);
  const on = group.members.filter((m) => m.focusing && m.id !== viewerId);
  const room = group.room && Date.parse(group.room.endsAt) > now ? group.room : null;
  const place = group.members.length === 1 ? group.name : mine?.member.stats.week.score ? `${ordinal(mine.rank)} of ${board.length}` : group.name;
  return (
    <Link className="glance glass" data-live={!!room || on.length > 0 || undefined} href="/challenges">
      <span className="glance-faces" aria-hidden="true">{board.slice(0, 3).map(({ member: m }) => <i key={m.id} data-on={m.focusing || undefined}>{(m.name || "?")[0].toUpperCase()}</i>)}</span>
      <span><b>{place}</b><small>{room ? <RoomTime room={room} /> : on.length === 1 ? `${(on[0].name || "Someone").split(" ")[0]} is focusing` : on.length ? `${on.length} focusing now` : group.members.length === 1 ? "Invite someone" : place === group.name ? "Not on the board yet" : group.name}</small></span>
    </Link>
  );
}
function RoomTime({ room }: { room: NonNullable<RankedChallenge["room"]> }) {
  const wait = Date.parse(room.startsAt) - useNow();
  return <>{wait > 0 ? `Starting together in ${clock(wait)}` : room.joined ? "Your room is open" : "Room open, join in"}</>;
}
