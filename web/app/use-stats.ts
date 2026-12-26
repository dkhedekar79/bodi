"use client";
import { useEffect, useState } from "react";
import { type FocusBlock, type Stats } from "./app-client";
import { api } from "./lib-client";

type History = { at: number; stats: Stats; blocks: FocusBlock[] };
const FRESH = 60_000;
let cache: History | null = null;
let asking: Promise<History> | null = null;
const read = () => (asking ??= api<{ stats: Stats; blocks: FocusBlock[] }>(`/api/history?tz=${new Date().getTimezoneOffset()}`)
  .then((r) => (cache = { at: Date.now(), ...r })).finally(() => { asking = null; }));

/** Focus history from the server, shared for a minute between everything that shows today's numbers. Reads again when `refresh` changes, and by itself while the page is open. */
export function useStats(refresh: unknown = null) {
  const [data, setData] = useState(cache);
  useEffect(() => {
    let off = false;
    const load = () => { read().then((r) => { if (!off) setData(r); }, () => undefined); };
    if (!cache || Date.now() - cache.at >= FRESH || refresh !== null) load();
    const timer = setInterval(() => { if (document.visibilityState === "visible" && (!cache || Date.now() - cache.at >= FRESH / 2)) load(); }, FRESH);
    return () => { off = true; clearInterval(timer); };
  }, [refresh]);
  return data;
}
