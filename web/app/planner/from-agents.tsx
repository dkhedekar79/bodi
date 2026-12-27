"use client";
// What someone's own AI agents sent: steps wait here for one press, notes are read and put away.
import { useState } from "react";
import type { AgentItem } from "@/lib/agents";
import { decide, pendingOf, useAgents } from "../agents";
import { minutesLabel } from "../app-client";
import { Button, toast } from "../ui";

const when = (i: AgentItem) => [i.minutes && minutesLabel(i.minutes), i.at && new Date(i.at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" }), i.due && `due ${new Date(`${i.due}T12:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`].filter(Boolean).join(", ");

export function FromAgents() {
  const s = useAgents();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const { waiting, fresh } = pendingOf(s);
  if (!waiting.length && !fresh.length) return null;
  const from = (i: AgentItem) => s.agents.find((a) => a.id === i.agent)?.name ?? "An agent";
  const steps = waiting.filter((i) => i.kind === "task"), rows = [...waiting, ...fresh], shown = all ? rows : rows.slice(0, 3);
  const act = async (action: "add" | "dismiss" | "back" | "seen", items: AgentItem[], said?: string) => {
    setBusy(true);
    const ids = items.map((i) => i.id), ok = await decide(action, ids);
    setBusy(false);
    if (!ok) toast("That didn’t save. Let’s try again.");
    else if (said) toast(said, { label: "Undo", run: () => void decide("back", ids) });
  };
  return (
    <section className="from-agents glass" aria-labelledby="agents-title">
      <div className="from-head"><h2 id="agents-title">From your agents</h2>
        {steps.length > 1 && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act("add", steps, `${steps.length} steps added.`)}>Add all {steps.length}</Button>}</div>
      <ul>{shown.map((i) => <li key={i.id}>
        <span><b>{i.text}</b><small>{i.state === "added" ? `${from(i)} put this in your plan` : i.kind === "note" ? `Note from ${from(i)}` : [from(i), when(i)].filter(Boolean).join(", ")}</small></span>
        {i.state === "added" ? <><Button size="sm" variant="ghost" disabled={busy} onClick={() => void act("dismiss", [i], "Taken out again.")}>Take it out</Button><Button size="sm" disabled={busy} onClick={() => void act("seen", [i])}>Keep</Button></>
          : i.kind === "note" ? <Button size="sm" disabled={busy} onClick={() => void act("dismiss", [i])}>Got it</Button>
          : <><Button size="sm" variant="ghost" disabled={busy} aria-label={`No thanks to ${i.text}`} onClick={() => void act("dismiss", [i], "Okay, not that one.")}>No thanks</Button><Button size="sm" disabled={busy} aria-label={`Add ${i.text}`} onClick={() => void act("add", [i], "In your plan.")}>Add</Button></>}
      </li>)}</ul>
      {rows.length > 3 && <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `${rows.length - 3} more`}</Button>}
    </section>
  );
}
