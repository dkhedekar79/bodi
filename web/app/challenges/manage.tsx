"use client";
// Finding public groups, and running the one you're in: open it to others, report it, leave or delete it.
import { useEffect, useState } from "react";
import type { RankedChallenge } from "@/lib/challenges";
import type { PublicGroup } from "@/lib/groups";
import { api, ApiError } from "../lib-client";
import { Button, Dialog, Field } from "../ui";

const problem = (e: unknown) => e instanceof ApiError && e.code === "database_update_needed" ? "Public groups aren’t switched on yet."
  : e instanceof ApiError && e.status === 429 ? "Too many tries. Wait a minute and try again."
  : e instanceof ApiError && e.status < 500 ? e.message : "That didn’t go through. Let’s try again.";
const act = (body: Record<string, unknown>) => api<{ id?: string }>("/api/groups", { method: "POST", body });

export function PublicGroups({ onJoined }: { onJoined: (id: string) => Promise<void> }) {
  const [groups, setGroups] = useState<PublicGroup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    api<{ groups: PublicGroup[] }>("/api/groups").then((r) => { if (!stop) setGroups(r.groups); },
      (e) => { if (!stop) { setGroups([]); if (!(e instanceof ApiError && e.code === "database_update_needed")) setError(problem(e)); } });
    return () => { stop = true; };
  }, []);
  if (!groups?.length && !error) return null;
  return (
    <section className="challenge-forms public-groups sheet" aria-labelledby="public-title">
      <h2 id="public-title">Open groups</h2>
      {error && <p className="form-error" role="alert">{error}</p>}
      <ul>{groups?.map((g) => <li key={g.id}>
        <div><strong>{g.name}</strong><p>{g.about}</p><small>{g.members} {g.members === 1 ? "person" : "people"}</small></div>
        <div className="challenge-copy">
          {g.joined ? <span className="badge">You’re in</span> : <Button size="sm" disabled={busy || g.full} onClick={async () => {
            setBusy(true); setError(null);
            try { await act({ action: "join", id: g.id }); await onJoined(g.id); } catch (e) { setError(problem(e)); } finally { setBusy(false); }
          }}>{g.full ? "Full" : "Join"}</Button>}
          <Button variant="ghost" size="sm" aria-expanded={reporting === g.id} onClick={() => setReporting(reporting === g.id ? null : g.id)}>Report</Button>
        </div>
        {reporting === g.id && <ReportForm id={g.id} what={g.name} onDone={() => setReporting(null)} />}
      </li>)}</ul>
      <p className="challenge-sharing">People in an open group see your Bodi name, your focus numbers and when you’re focusing. Task names and sites stay private.</p>
    </section>
  );
}

export function ReportForm({ id, member, what, onDone }: { id: string; member?: string; what: string; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [state, setState] = useState<"writing" | "sending" | "sent">("writing");
  const [error, setError] = useState<string | null>(null);
  if (state === "sent") return <p className="report" role="status">Reported. Thank you. <button type="button" className="link" onClick={onDone}>Close</button></p>;
  return (
    <form className="report" onSubmit={async (e) => {
      e.preventDefault(); setState("sending"); setError(null);
      try { await act({ action: "report", id, member, reason }); setState("sent"); } catch (err) { setError(problem(err)); setState("writing"); }
    }}>
      <Field id={`report-${member ?? id}`} label={`What’s wrong with ${what}?`}>
        <input id={`report-${member ?? id}`} value={reason} maxLength={500} required onChange={(e) => setReason(e.target.value)} placeholder="An offensive name, for example" /></Field>
      <div className="challenge-copy"><Button type="submit" size="sm" disabled={!reason.trim()} busy={state === "sending"}>Send report</Button><Button variant="ghost" size="sm" onClick={onDone}>Cancel</Button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}

export function ManageGroup({ group, refresh }: { group: RankedChallenge; refresh: () => Promise<void> }) {
  const [about, setAbout] = useState(group.about);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (body: Record<string, unknown>) => {
    setBusy(true); setError(null);
    try { await act({ ...body, id: group.id }); await refresh(); setSure(false); } catch (e) { setError(problem(e)); } finally { setBusy(false); }
  };
  return (
    <details className="fold">
      <summary>{group.owner ? "Manage group" : "Leave group"}</summary>
      {group.owner && <form onSubmit={(e) => { e.preventDefault(); void run({ action: "publish", public: true, about }); }}>
        <Field id="group-about" label="Who is it for?">
          <input id="group-about" value={about} maxLength={200} onChange={(e) => setAbout(e.target.value)} placeholder="Solo founders shipping something this month" /></Field>
        <p className="challenge-note">{group.isPublic ? "Anyone on Bodi can find and join this group." : "Open it and anyone on Bodi can find and join, up to 50 people. You can remove people at any time."}</p>
        <div className="challenge-copy"><Button type="submit" size="sm" disabled={busy || !about.trim() || (group.isPublic && about.trim() === group.about)}>{group.isPublic ? "Save" : "Open to everyone"}</Button>
          {group.isPublic && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void run({ action: "publish", public: false, about })}>Make it invite-only</Button>}</div>
      </form>}
      <div><Button variant="danger" size="sm" onClick={() => setSure(true)}>{group.owner ? "Delete this group" : "Leave this group"}…</Button></div>
      {error && !sure && <p className="form-error" role="alert">{error}</p>}
      {sure && <Dialog title={group.owner ? `Delete “${group.name}”?` : `Leave “${group.name}”?`} onClose={() => setSure(false)}>
        <p className="start-hint">{group.owner ? `It goes for all ${group.members.length} of you, with its scores. This can’t be undone.` : "You’ll come off the leaderboard. You can join again with an invite."}</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions"><Button onClick={() => setSure(false)}>{group.owner ? "Keep it" : "Stay"}</Button>
          <Button variant="solid-danger" busy={busy} onClick={() => void run({ action: group.owner ? "delete" : "leave" })}>{group.owner ? "Delete it" : "Leave"}</Button></div>
      </Dialog>}
    </details>
  );
}

export function MemberActions({ group, member, name, refresh }: { group: RankedChallenge; member: string; name: string; refresh: () => Promise<void> }) {
  const [open, setOpen] = useState<"report" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="member-actions">
      {open === "report" ? <ReportForm id={group.id} member={member} what={name} onDone={() => setOpen(null)} />
        : open === "remove" ? <div className="challenge-copy"><span>Remove {name}? They can’t rejoin.</span>
          <Button variant="danger" size="sm" onClick={async () => { setError(null); try { await act({ action: "remove", id: group.id, member }); await refresh(); } catch (e) { setError(problem(e)); } }}>Remove</Button>
          <Button variant="ghost" size="sm" onClick={() => setOpen(null)}>Cancel</Button></div>
        : <><Button variant="ghost" size="sm" onClick={() => setOpen("report")}>Report</Button>{group.owner && <Button variant="ghost" size="sm" onClick={() => setOpen("remove")}>Remove from group</Button>}</>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
