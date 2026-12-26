"use client";
// What Home reads about your groups.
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

