"use client";
// Settings, Connections: other AI agents that may see when you're busy and suggest steps for your plan.
import { useState, useSyncExternalStore } from "react";
import { disconnectAgent, setAuto, useAgents } from "../agents";
import { Button, Dialog, SwitchRow, toast } from "../ui";

const ago = (iso: string | null) => {
  if (!iso) return "Not used yet";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  return m < 2 ? "Here just now" : m < 60 ? `Last here ${m} min ago` : m < 1440 ? `Last here ${Math.round(m / 60)} h ago` : `Last here ${new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
};
const ANSWER = { waiting: "waiting for you", added: "in your plan", dismissed: "no thanks" };

export function AgentsPanel() {
  const s = useAgents();
  const address = useSyncExternalStore(() => () => undefined, () => `${location.origin}/api/mcp`, () => "");
  const [leaving, setLeaving] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (s.off) return null;
  return (
    <section className="settings-group" id="agents" aria-labelledby="agents-set-title">
      <h2 id="agents-set-title">Your AI agents</h2>
      <p className="start-hint">Use Claude or another assistant? Let it suggest steps for your plan and leave you notes. It can see when you’re busy and what’s on your list. It never sees what your events are called or the sites you visit, and it can’t touch your browser.</p>
      <div className="agent-address"><code>{address}</code><Button size="sm" onClick={() => void navigator.clipboard.writeText(address).then(() => toast("Copied."), () => toast("Your browser wouldn’t copy it. Select it instead."))}>Copy</Button></div>
      <p className="start-hint">Paste that where your assistant adds a connector or MCP server. It’ll bring you back here to say yes.</p>
      {s.agents.map((a) => {
        const did = s.items.filter((i) => i.agent === a.id).slice(0, 8);
        return <div className="agent" key={a.id}>
          <div className="setting-row"><span><b>{a.name}</b><small>{ago(a.lastUsedAt)}. Connected through {a.host}.</small></span><Button size="sm" variant="ghost" onClick={() => setLeaving(a)}>Disconnect</Button></div>
          <SwitchRow title="Add its steps straight away" note="Off, they wait in your planner for your yes. On, they go in and you can take them out." checked={a.auto} onChange={(e) => void setAuto(a.id, e.target.checked).then((ok) => { if (!ok) toast("That didn’t save. Let’s try again."); })} />
          {did.length > 0 && <details className="agent-did"><summary>What it’s done</summary><ul>{did.map((i) => <li key={i.id}><span>{i.kind === "note" ? `Left a note: ${i.text}` : i.text}</span>{i.kind === "task" && <small>{ANSWER[i.state]}</small>}</li>)}</ul></details>}
        </div>;
      })}
      {leaving && <Dialog title={`Disconnect ${leaving.name}?`} onClose={() => setLeaving(null)}>
        <p className="start-hint">It won’t see or suggest anything any more. Steps already in your plan stay. To undo this you’d connect it again from the app.</p>
        <div className="dialog-actions"><Button onClick={() => setLeaving(null)}>Keep it</Button><Button variant="solid-danger" busy={busy} onClick={async () => { setBusy(true); const ok = await disconnectAgent(leaving.id); setBusy(false); if (ok) setLeaving(null); else toast("That didn’t go through. Let’s try again."); }}>Disconnect</Button></div>
      </Dialog>}
    </section>
  );
}
