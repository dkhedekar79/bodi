"use client";
import { useEffect, useState } from "react";
import { type FocusBlock, type Stats } from "./app-client";
import { api } from "./lib-client";

let cache: { at: number; stats: Stats; blocks: FocusBlock[] } | null = null;
/** Focus history from the server, shared for a minute between everything that shows today's numbers. */
export function useStats(refresh: unknown = null) {
  const [data, setData] = useState(cache);
  useEffect(() => {
    if (cache && Date.now() - cache.at < 60_000 && refresh === null) return;
    let off = false;
    api<{ stats: Stats; blocks: FocusBlock[] }>(`/api/history?tz=${new Date().getTimezoneOffset()}`)
      .then((r) => { cache = { at: Date.now(), ...r }; if (!off) setData(cache); }, () => undefined);
    return () => { off = true; };
  }, [refresh]);
  return data;
}
