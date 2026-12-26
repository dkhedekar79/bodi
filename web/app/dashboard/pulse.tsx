"use client";
// Between the box and the lake: where today's time went, and a month of focus.
import Link from "next/link";
import { useEffect, useState } from "react";
import { askExtension, minutesLabel, useExtensionInstalled, type Stats } from "../app-client";
import { FocusGrid, gridDays } from "../focus-grid";

interface Site { host: string; minutes: number }
const short = (m: number) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);

/** Today's sites, straight from the extension in this browser. They are only shown here, never sent anywhere. Null when it can't say. */
function useSites() {
  const version = useExtensionInstalled();
  const [sites, setSites] = useState<Site[] | null>(null);
  useEffect(() => {
    if (!version) return;
    let off = false;
    const load = () => { if (document.visibilityState === "visible") void askExtension("today", {}, 4000).then((r) => {
      const list = (r.data as { sites?: Site[] } | undefined)?.sites;
      if (!off && r.ok && Array.isArray(list)) setSites(list);
    }); };
    load();
    const timer = setInterval(load, 30_000);
    document.addEventListener("visibilitychange", load);
    return () => { off = true; clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [version]);
  return { sites, here: !!version };
}

export function Pulse({ stats }: { stats: Stats }) {
  const { sites, here } = useSites();
  const top = sites?.slice(0, 4) ?? [];
  const days = gridDays(stats.daily, 5);
  const total = days.reduce((n, d) => n + d.minutes, 0);
  const best = days.reduce((a, d) => (d.minutes > a.minutes ? d : a), { date: "", minutes: 0 });
  return (
    <div className="pulse">
      <section className="pulse-sites glass" aria-labelledby="sites-title">
        <div className="pulse-head"><h2 id="sites-title">Where today went</h2></div>
        {top.length > 0 ? <ul>{top.map((x) => <li key={x.host}><span>{x.host}</span><b>{short(x.minutes)}</b><i aria-hidden="true"><u style={{ width: `${Math.max(4, 100 * x.minutes / top[0].minutes)}%` }} /></i></li>)}</ul>
          : <p className="pulse-empty">{here ? "Your sites show up here as the day goes on." : <><Link className="link" href="/onboarding?step=chrome">Connect Chrome</Link> to see which sites your time goes to.</>}</p>}
      </section>
      <section className="pulse-month glass" aria-labelledby="month-title">
        <div className="pulse-head"><h2 id="month-title">Last 5 weeks</h2><Link className="link" href="/progress">Progress</Link></div>
        <div className="pulse-grid"><FocusGrid daily={stats.daily} weeks={5} />
          <dl><div><dt>Focused</dt><dd>{minutesLabel(total)}</dd></div><div><dt>Best day</dt><dd>{best.minutes ? minutesLabel(best.minutes) : "Not yet"}</dd></div></dl></div>
      </section>
    </div>
  );
}
