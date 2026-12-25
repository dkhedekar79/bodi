"use client";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell, PageSkeleton } from "../app-shell";
import { Button, ButtonLink, EmptyState, PageHeader, ProgressBar, Skeleton } from "../ui";
import { minutesLabel, noWorkspace, useLive, type FocusBlock, type Stats } from "../app-client";
import { api, ApiError } from "../lib-client";
import { FocusBar, FocusPanel } from "../focus-breakdown";


export default function Progress() {
  const { me, live, offline } = useLive(4000);
  const [history, setHistory] = useState<{ blocks: FocusBlock[]; stats: Stats } | null>(null);
  const [failed, setFailed] = useState(false);
  const status = live?.session.status;
  const router = useRouter();
  useEffect(() => { if (me && !me.onboarded) router.replace("/onboarding"); }, [me, router]);
  // Reload history when a session starts or ends.
  useEffect(() => {
    let stop = false;
    const load = () => api<{ blocks: FocusBlock[]; stats: Stats }>(`/api/history?tz=${new Date().getTimezoneOffset()}`)
      .then((h) => { if (!stop) { setHistory(h); setFailed(false); } })
      .catch((e) => { if (!stop) setFailed(true); if (e instanceof ApiError && e.status === 401) noWorkspace(); });
    void load();
    const id = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30_000);
    return () => { stop = true; clearInterval(id); };
  }, [status]);

  if (!me || !live) return <AppShell me={me} active="progress"><div className="page"><PageSkeleton kind="list" label="Loading progress" /></div></AppShell>;
  return (
    <AppShell me={me} active="progress">
      <div className="page">
        <PageHeader title="Progress">{history ? <Summary stats={history.stats} /> : " "}</PageHeader>
        {(offline || failed) && <p className="offline-note" role="status">Your latest sessions didn’t load. Trying again by itself.</p>}
        {!history ? !failed && <div className="page-skeleton is-list" role="status"><span className="sr-only">Loading your history…</span><Skeleton shape="block" height={220} /><Skeleton shape="block" height={52} /><Skeleton shape="block" height={52} /></div> : <>
          {history.stats.weekBlocks > 0 && <section className="block-section" aria-labelledby="week-title">
            <div className="panel-head"><h2 id="week-title">Last 7 days</h2><p>{minutesLabel(history.stats.weekMinutes)}</p></div>
            <WeekChart days={history.stats.days} />
          </section>}
          {history.stats.weekBlocks > 0 && <FocusPanel stats={history.stats} />}
          {history.stats.topTasks.length > 0 && <section className="block-section" aria-labelledby="top-title">
            <div className="panel-head"><h2 id="top-title">What you worked on</h2><p>Last 7 days</p></div>
            <ul className="top-tasks">{history.stats.topTasks.map((t) => (
              <li key={t.task}><span>{t.task}</span><span>{minutesLabel(t.minutes)}</span>
                <ProgressBar value={Math.max(.04, t.minutes / Math.max(1, history.stats.topTasks[0].minutes))} label={`${t.task}, compared with your longest`} /></li>
            ))}</ul>
          </section>}
          <section className="block-section" aria-labelledby="hist-title"><History blocks={history.blocks} /></section>
        </>}
      </div>
    </AppShell>
  );
}

/** The week in a sentence or two. */
function Summary({ stats }: { stats: Stats }) {
  if (!stats.weekBlocks) return <>{stats.totalBlocks ? "Quiet week so far. Ten minutes counts." : "Your finished sessions will gather here."}</>;
  return <>You focused for {minutesLabel(stats.weekMinutes)} over {stats.weekBlocks} session{stats.weekBlocks === 1 ? "" : "s"} in the last 7 days.
    {stats.week.focusPercent != null ? ` You were on task for ${stats.week.focusPercent}% of it.` : stats.focusScore ? ` ${stats.focusScore}% of them had no drifting.` : ""}
    {stats.streakDays > 1 && ` That’s ${stats.streakDays} days in a row.`}</>;
}

/** One bar a day, with its number on hover, focus or in the table for screen readers. */
function WeekChart({ days }: { days: Stats["days"] }) {
  const top = Math.ceil(Math.max(30, ...days.map((d) => d.minutes)) / 30) * 30;
  return (
    <div className="chart">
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

function dayLabel(iso: string) {
  const d = new Date(iso), today = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(today) - start(d)) / 86400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: d.getFullYear() === today.getFullYear() ? undefined : "numeric" });
}
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

function History({ blocks }: { blocks: FocusBlock[] }) {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(20);
  const filtered = useMemo(() => blocks.filter((b) => b.task.toLowerCase().includes(q.trim().toLowerCase())), [blocks, q]);
  const groups = useMemo(() => {
    const out: { label: string; items: FocusBlock[] }[] = [];
    for (const b of filtered.slice(0, shown)) {
      const label = dayLabel(b.startedAt);
      if (out.at(-1)?.label === label) out.at(-1)!.items.push(b); else out.push({ label, items: [b] });
    }
    return out;
  }, [filtered, shown]);
  return (
    <>
      <div className="panel-head"><h2 id="hist-title">Your sessions</h2>{blocks.length > 0 && <p>{blocks.length} in total</p>}</div>
      {blocks.length > 5 && (
        <div className="history-tools"><label className="sr-only" htmlFor="hist-q">Search sessions</label>
          <input id="hist-q" className="inset" type="search" placeholder="Search by task" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      )}
      {!blocks.length ? (
        <EmptyState title="No sessions yet" image={<Image src="/bodi/mood/mood-peek-256.webp" width={88} height={88} alt="" />}
          action={<ButtonLink variant="primary" href="/dashboard">Start your first session</ButtonLink>}>Ready when you are. Ten minutes counts.</EmptyState>
      ) : !filtered.length ? <p className="start-hint" role="status">No sessions match “{q}”.</p> : (
        <>
          {groups.map((g) => (
            <div className="day-group" key={g.label}>
              <h3>{g.label}</h3>
              <ul className="blocks">{g.items.map((b) => <BlockRow key={b.id} b={b} />)}</ul>
            </div>
          ))}
          {filtered.length > shown && <Button onClick={() => setShown((n) => n + 20)}>Show more</Button>}
        </>
      )}
    </>
  );
}

function BlockRow({ b }: { b: FocusBlock }) {
  const full = b.focusMinutes >= b.plannedMinutes;
  const notes = [
    b.breaks > 0 && `${b.breaks} break${b.breaks === 1 ? "" : "s"}`,
    b.focusPercent != null && `${b.focusPercent}% on task`,
    b.distractions > 0 && `${b.distractions} tab switch${b.distractions === 1 ? "" : "es"}`,
    b.outcome === "in_progress" && "Still going",
  ].filter(Boolean);
  return (
    <li className="block">
      <span className="block-time">{time(b.startedAt)}</span>
      <div>
        <h4>{b.task}</h4>
        {notes.length > 0 && <p>{notes.join(" · ")}</p>}
        {b.activity && b.focusPercent != null && <FocusBar activity={b.activity} />}
        {b.sites.length > 0 && <p>{b.sites.join(", ")}</p>}
      </div>
      <span className="block-len">{full ? minutesLabel(b.focusMinutes) : `${b.focusMinutes} of ${minutesLabel(b.plannedMinutes)}`}</span>
    </li>
  );
}
