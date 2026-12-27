"use client";
// Missed work. Blocks that ran out today move to later today by themselves, with Undo; another day always asks first.
import { useEffect, useMemo, useState } from "react";
import { replan } from "@/lib/day-plan";
import { useNow, type Live } from "../app-client";
import { Button, toast } from "../ui";
import { useLatest } from "../use-latest";
import type { Agenda } from "./calendar";
import type { Plan } from "./plans";
import { busyFrom, timeLabel, useBlocks, useHours } from "./use-day";

const KEEP_KEY = "bodi.replan.keep";
const readKeep = (): string[] => { try { return JSON.parse(localStorage.getItem(KEEP_KEY) || "[]"); } catch { return []; } };

export function Replan({ plans, save, live, agenda, waiting, onSplit }: { plans: Plan[]; save: (next: Plan[]) => boolean; live: Live; agenda: Agenda | null; /** Chrome is still reading the calendar. */ waiting: boolean; onSplit?: (p: Plan) => void }) {
  const now = useNow();
  const latest = useLatest(plans);
  const minute = Math.floor(now / 60_000) * 60_000;
  const blocks = useBlocks();
  const [hours] = useHours();
  const [keep, setKeep] = useState<string[]>(readKeep);
  const [moved, setMoved] = useState<{ id: string; from: string; at: string }[]>([]);
  const hold = (entry: string) => setKeep((k) => {
    const next = [...k, entry].slice(-100);
    try { localStorage.setItem(KEEP_KEY, JSON.stringify(next)); } catch { /* only for this visit */ }
    return next;
  });

  const running = live.session.status === "active" || live.session.status === "break";
  const plan = useMemo(() => !minute || !blocks || waiting ? null
    : replan({ tasks: plans, busy: busyFrom(agenda), hours, now: minute, keep: new Set(keep), working: running ? live.session.task : null }),
  [minute, blocks, waiting, plans, agenda, hours, keep, running, live.session.task]);
  /** They did a block of it after it was due to start, so it wasn't missed. It may just not be ticked off. */
  const worked = (id: string, from: string) => {
    const t = plans.find((p) => p.id === id);
    return !!t && !!blocks?.some((b) => b.task === t.task && Date.parse(b.startedAt) > Date.parse(from) - 15 * 60_000 && b.focusMinutes >= 1);
  };

  const auto = plan?.moved.filter((m) => !worked(m.id, m.from)) ?? [];
  const autoKey = auto.map((m) => `${m.id}@${m.from}`).join();
  useEffect(() => {
    if (!auto.length) return;
    // Applying the move is the point of the effect; it changes `plans`, so it can't repeat for the same slot.
    if (save(plans.map((p) => { const m = auto.find((x) => x.id === p.id); return m ? { ...p, at: m.at, moves: (p.moves ?? 0) + 1 } : p; }))) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMoved((old) => [...old.filter((o) => !auto.some((m) => m.id === o.id)), ...auto]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey]);

  const name = (id: string) => plans.find((p) => p.id === id)?.task ?? "";
  const change = (id: string, patch: Partial<Plan>) => save(plans.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const undo = (m: { id: string; from: string }) => {
    hold(`${m.id}@${m.from}`);
    const p = plans.find((x) => x.id === m.id);
    change(m.id, { at: m.from, moves: Math.max(0, (p?.moves ?? 1) - 1) });
    setMoved((old) => old.filter((x) => x.id !== m.id));
  };

  const shown = moved.filter((m) => plans.some((p) => p.id === m.id && p.at === m.at && !p.done));
  const done = plan ? [...plan.moved, ...plan.ask, ...plan.stuck].filter((m) => worked(m.id, m.from)) : [];
  const ask = plan?.ask.filter((m) => !worked(m.id, m.from)) ?? [];
  const stuck = plan?.stuck.filter((m) => !worked(m.id, m.from)) ?? [];
  const letGo = (id: string) => {
    const p = plans.find((x) => x.id === id);
    if (p && save(plans.filter((x) => x.id !== id))) toast("Let go.", { label: "Undo", run: () => { hold(`${p.id}@${p.at}`); save([...latest().filter((x) => x.id !== p.id), p]); } });
  };
  if (!shown.length && !done.length && !ask.length && !stuck.length) return null;
  return (
    <ul className="replan" aria-live="polite">
      {shown.map((m) => <li key={m.id}><span>“{name(m.id)}” didn’t get done, so I moved it to <b>{timeLabel(m.at)}</b>.</span>
        <Button size="sm" onClick={() => undo(m)}>Undo</Button></li>)}
      {done.map((m) => <li key={m.id}><span>You worked on “{name(m.id)}”. Is it finished?</span>
        <Button size="sm" onClick={() => change(m.id, { done: true, doneAt: new Date().toISOString() })}>Yes, done</Button>
        <Button variant="ghost" size="sm" onClick={() => change(m.id, { at: undefined })}>Needs more time</Button></li>)}
      {stuck.slice(0, 2).map((m) => { const p = plans.find((x) => x.id === m.id)!; return <li key={m.id}><span>“{p.task}” keeps slipping. It might be too big, or not worth it.</span>
        <Button size="sm" onClick={() => change(m.id, { minutes: m.smaller, moves: 0, at: m.at ?? undefined })}>Just {m.smaller} min{m.at && <> at {timeLabel(m.at)}</>}</Button>
        {onSplit && <Button variant="ghost" size="sm" onClick={() => { if (change(m.id, { at: undefined, moves: 0 })) onSplit(p); }}>Split it</Button>}
        <Button variant="ghost" size="sm" onClick={() => letGo(m.id)}>Let it go</Button></li>; })}
      {ask.slice(0, 5).map((m) => <li key={m.id}><span>There’s no room left today for “{name(m.id)}”.{m.at && <> Move it to tomorrow at <b>{timeLabel(m.at)}</b>?</>}</span>
        {m.at && <Button size="sm" onClick={() => { const p = plans.find((x) => x.id === m.id); change(m.id, { at: m.at!, moves: (p?.moves ?? 0) + 1 }); }}>Move it</Button>}
        <Button variant="ghost" size="sm" onClick={() => change(m.id, { at: undefined })}>Take the time off</Button></li>)}
    </ul>
  );
}
