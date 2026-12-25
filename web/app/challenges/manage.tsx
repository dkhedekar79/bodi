"use client";
// Finding public groups, and running the one you're in: open it to others, report it, leave or delete it.
import { useEffect, useState } from "react";
import type { RankedChallenge } from "@/lib/challenges";
import type { PublicGroup } from "@/lib/groups";
import { api, ApiError } from "../lib-client";

const problem = (e: unknown) => e instanceof ApiError && e.code === "database_update_needed" ? "Public groups aren’t switched on yet."
  : e instanceof ApiError && e.status === 429 ? "Too many tries. Wait a minute and try again."
  : e instanceof ApiError && e.status < 500 ? e.message : "That didn’t go through. Try again.";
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
    <section className="challenge-forms public-groups" aria-labelledby="public-title">
      <h2 id="public-title">Open groups</h2>
      {error && <p className="form-error" role="alert">{error}</p>}
      <ul>{groups?.map((g) => <li key={g.id}>
        <div><strong>{g.name}</strong><p>{g.about}</p><small>{g.members} {g.members === 1 ? "person" : "people"}</small></div>
        <div className="challenge-copy">
          {g.joined ? <span className="badge">You’re in</span> : <button type="button" className="btn-quiet" disabled={busy || g.full} onClick={async () => {
            setBusy(true); setError(null);
            try { await act({ action: "join", id: g.id }); await onJoined(g.id); } catch (e) { setError(problem(e)); } finally { setBusy(false); }
          }}>{g.full ? "Full" : "Join"}</button>}
          <button type="button" className="link" onClick={() => setReporting(reporting === g.id ? null : g.id)}>Report</button>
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
      <div className="field"><label htmlFor={`report-${member ?? id}`}>What’s wrong with {what}?</label>
        <input id={`report-${member ?? id}`} value={reason} maxLength={500} required onChange={(e) => setReason(e.target.value)} placeholder="e.g. An offensive name" /></div>
      <div className="challenge-copy"><button className="btn-quiet" disabled={!reason.trim() || state === "sending"}>Send report</button><button type="button" className="link" onClick={onDone}>Cancel</button></div>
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
    <details className="challenge-explainer">
      <summary>{group.owner ? "Manage group" : "Leave group"}</summary>
      {group.owner && <form onSubmit={(e) => { e.preventDefault(); void run({ action: "publish", public: true, about }); }}>
        <div className="field"><label htmlFor="group-about">Who is it for?</label>
          <input id="group-about" value={about} maxLength={200} onChange={(e) => setAbout(e.target.value)} placeholder="e.g. Solo founders shipping something this month" /></div>
        <p className="challenge-note">{group.isPublic ? "Anyone on Bodi can find and join this group." : "Open it and anyone on Bodi can find and join, up to 50 people. You can remove people at any time."}</p>
        <div className="challenge-copy"><button className="btn-quiet" disabled={busy || !about.trim() || (group.isPublic && about.trim() === group.about)}>{group.isPublic ? "Save" : "Open to everyone"}</button>
          {group.isPublic && <button type="button" className="btn-quiet" disabled={busy} onClick={() => void run({ action: "publish", public: false, about })}>Make it invite-only</button>}</div>
      </form>}
      <div className="challenge-copy">{!sure ? <button type="button" className="link" onClick={() => setSure(true)}>{group.owner ? "Delete this group" : "Leave this group"}</button> : <>
        <span>{group.owner ? `Delete “${group.name}” for all ${group.members.length} of you?` : `Leave “${group.name}”?`}</span>
        <button type="button" className="btn-quiet btn-danger" disabled={busy} onClick={() => void run({ action: group.owner ? "delete" : "leave" })}>{group.owner ? "Delete it" : "Leave"}</button>
        <button type="button" className="link" onClick={() => setSure(false)}>Keep it</button></>}</div>
      {error && <p className="form-error" role="alert">{error}</p>}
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
          <button type="button" className="btn-quiet btn-danger" onClick={async () => { setError(null); try { await act({ action: "remove", id: group.id, member }); await refresh(); } catch (e) { setError(problem(e)); } }}>Remove</button>
          <button type="button" className="link" onClick={() => setOpen(null)}>Cancel</button></div>
        : <><button type="button" className="link" onClick={() => setOpen("report")}>Report</button>{group.owner && <button type="button" className="link" onClick={() => setOpen("remove")}>Remove from group</button>}</>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}
