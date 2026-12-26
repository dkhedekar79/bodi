"use client";
import { minutesLabel, type Stats } from "./app-client";

/** One bar a day, with its number on hover, focus or in the table for screen readers. */
export function WeekChart({ days, small }: { days: Stats["days"]; /** The short one, for Home. */ small?: boolean }) {
  const top = Math.ceil(Math.max(30, ...days.map((d) => d.minutes)) / 30) * 30;
  return (
    <div className="chart" data-small={small || undefined}>
      <div className="chart-plot" role="group" aria-label="Focus minutes for the last 7 days">
        <span className="chart-top" aria-hidden="true">{minutesLabel(top)}</span>
        {days.map((d, i) => (
          <div key={d.date} className="chart-col" tabIndex={0} role="img" aria-label={`${d.label}, ${minutesLabel(d.minutes)}, ${d.blocks} session${d.blocks === 1 ? "" : "s"}`} data-today={i === days.length - 1 || undefined}>
            <i data-empty={!d.minutes || undefined} style={{ height: `${100 * d.minutes / top}%` }} />
            <span className="chart-tip" aria-hidden="true" style={{ bottom: `calc(${Math.min(82, 100 * d.minutes / top)}% + 8px)` }}><b>{minutesLabel(d.minutes)}</b>{d.blocks} session{d.blocks === 1 ? "" : "s"}{d.focusPercent != null && `, ${d.focusPercent}% on task`}</span>
          </div>
        ))}
      </div>
      <div className="chart-x" aria-hidden="true">{days.map((d) => <span key={d.date}>{d.label}</span>)}</div>
      <table className="sr-only"><caption>Focus minutes by day</caption><thead><tr><th>Day</th><th>Minutes</th><th>Sessions</th><th>Focus quality</th></tr></thead>
        <tbody>{days.map((d) => <tr key={d.date}><td>{d.label}</td><td>{d.minutes}</td><td>{d.blocks}</td><td>{d.focusPercent == null ? "Not measured" : `${d.focusPercent}%`}</td></tr>)}</tbody></table>
    </div>
  );
}
