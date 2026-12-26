"use client";
// A month (or more) of focus at a glance: a square a day, a column a week with Monday on top, brighter the longer you focused.
import { minutesLabel, type Stats } from "./app-client";

const level = (m: number) => (m <= 0 ? 0 : m < 30 ? 1 : m < 60 ? 2 : m < 120 ? 3 : 4);
const day = (date: string) => new Date(`${date}T12:00`);
const long = (date: string) => day(date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

/** The last `weeks` weeks, this one included. */
export function gridDays(daily: Stats["daily"], weeks: number) {
  const last = daily.at(-1);
  if (!last) return [];
  return daily.slice(-((weeks - 1) * 7 + ((day(last.date).getDay() + 6) % 7) + 1));
}

export function FocusGrid({ daily, weeks, months = false }: { daily: Stats["daily"]; weeks: number; /** Month names along the top. */ months?: boolean }) {
  const days = gridDays(daily, weeks);
  const total = days.reduce((n, d) => n + d.minutes, 0), active = days.filter((d) => d.minutes > 0).length;
  const starts = days.filter((_, i) => i % 7 === 0).map((d, i, all) => { const m = day(d.date).getMonth(); return i === 0 || m !== day(all[i - 1].date).getMonth() ? day(d.date).toLocaleDateString(undefined, { month: "short" }) : ""; });
  return (
    <div className="grid-chart" style={{ "--weeks": weeks } as React.CSSProperties}>
      {months && <div className="grid-months" aria-hidden="true">{starts.map((m, i) => <span key={i}>{m}</span>)}</div>}
      <div className="grid-days" aria-hidden="true"><span>Mon</span><span>Wed</span><span>Fri</span><span>Sun</span></div>
      <div className="grid-cells" role="img" aria-label={`${minutesLabel(total)} of focus on ${active} of the last ${days.length} days`}>
        {days.map((d, i) => <i key={d.date} data-level={level(d.minutes)} data-today={i === days.length - 1 || undefined} title={`${long(d.date)}: ${d.minutes ? minutesLabel(d.minutes) : "no focus time"}`} />)}
      </div>
    </div>
  );
}

/** Twelve weeks with the few numbers worth knowing beside them, for Progress. */
export function GridPanel({ daily }: { daily: Stats["daily"] }) {
  const days = gridDays(daily, 12), on = days.filter((d) => d.minutes > 0);
  const best = on.reduce<Stats["daily"][number] | null>((a, d) => (!a || d.minutes > a.minutes ? d : a), null);
  return (
    <div className="grid-side">
      <div><FocusGrid daily={daily} weeks={12} months />
        <p className="grid-key" aria-hidden="true">Less {[0, 1, 2, 3, 4].map((l) => <i key={l} data-level={l} />)} More</p></div>
      <dl>
        <div><dt>Days you focused</dt><dd>{on.length} of {days.length}</dd></div>
        {best && <div><dt>Best day</dt><dd>{minutesLabel(best.minutes)}<small>{long(best.date)}</small></dd></div>}
        {on.length > 0 && <div><dt>A usual day</dt><dd>{minutesLabel(Math.round(on.reduce((n, d) => n + d.minutes, 0) / on.length))}</dd></div>}
      </dl>
    </div>
  );
}
