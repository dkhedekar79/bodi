"use client";
// The foot of Home: the last few sessions and where the week went.
import { dayKey } from "@/lib/day-plan";
import { minutesLabel, type FocusBlock, type Stats } from "../app-client";
import { timeLabel } from "../planner/use-day";
import { ButtonLink, ProgressBar } from "../ui";

function when(iso: string, now: number) {
  const day = dayKey(Date.parse(iso));
  if (day === dayKey(now)) return timeLabel(iso);
  if (day === dayKey(now - 86400_000)) return "Yesterday";
  return new Date(iso).toLocaleDateString(undefined, now - Date.parse(iso) < 6 * 86400_000 ? { weekday: "long" } : { day: "numeric", month: "short" });
}

export function Lately({ data: { stats, blocks }, now, running }: { data: { stats: Stats; blocks: FocusBlock[] }; now: number; running: boolean }) {
  if (!now) return null;
  const past = blocks.filter((b) => b.outcome !== "in_progress").slice(0, 3);
  return (
    <div className="lately">
      {past.length > 0 && <section aria-labelledby="last-title">
        <h2 id="last-title">Last sessions</h2>
        <ul className="rows">{past.map((b) => <li key={b.id} className="task-row">
          <span className="task-name">{b.task}<small>{when(b.startedAt, now)}, {minutesLabel(b.focusMinutes)}{b.focusPercent != null && `, ${b.focusPercent}% on task`}</small></span>
          {!running && <ButtonLink variant="ghost" size="sm" href={`/dashboard?${new URLSearchParams({ task: b.task, minutes: String(b.plannedMinutes) })}`} aria-label={`Do another session of ${b.task}`}>Go again</ButtonLink>}
        </li>)}</ul>
      </section>}
      {stats.topTasks.length > 0 && <section aria-labelledby="went-title">
        <h2 id="went-title">Where the week went</h2>
        <ul className="top-tasks">{stats.topTasks.map((t) => <li key={t.task}><span>{t.task}</span><span>{minutesLabel(t.minutes)}</span>
          <ProgressBar value={Math.max(.04, t.minutes / Math.max(1, stats.topTasks[0].minutes))} label={`${t.task}, compared with your longest`} /></li>)}</ul>
      </section>}
    </div>
  );
}
