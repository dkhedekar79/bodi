"use client";
// What Home reads about your groups, and what's left to set up.
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { RankedChallenge } from "@/lib/challenges";
import { api } from "../lib-client";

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
