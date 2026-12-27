"use client";
import { useEffect, useState, type FormEvent } from "react";
import { AppShell, PageSkeleton } from "../app-shell";
import { Button, ButtonLink, Checkbox, Field, PageHeader } from "../ui";
import { askExtension, useExtensionInstalled, useLive } from "../app-client";
import { api, ApiError, describe } from "../lib-client";

const time = (at: number) => new Date(at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

export default function Feedback() {
  const { me, live } = useLive(10_000);
  const version = useExtensionInstalled();
  const [recent, setRecent] = useState<{ at: number; what: string }[]>([]);
  const [message, setMessage] = useState("");
  const [attach, setAttach] = useState(false);
  const [state, setState] = useState<"writing" | "sending" | "sent">("writing");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!version) return;
    let stop = false;
    void askExtension("recent_actions", {}, 4000).then((r) => { if (!stop && r.ok && Array.isArray(r.data)) setRecent(r.data); });
    return () => { stop = true; };
  }, [version]);

  // What the extension did, then what the website saw. Newest first.
  const site = (live?.events ?? []).filter((e) => e.type !== "activity").map((e) => ({ at: Date.parse(e.occurredAt), what: describe(e) }));
  const actions = [...recent, ...site].sort((a, b) => b.at - a.at).slice(0, 10).map((a) => `${time(a.at)} · ${a.what}`.slice(0, 200));
  const send = async (e: FormEvent) => {
    e.preventDefault();
    setState("sending"); setError(null);
    try {
      await api("/api/feedback", { method: "POST", body: { message, ...(attach && { actions }) } });
      setState("sent");
    } catch (err) {
      setState("writing");
      setError(err instanceof ApiError && err.status === 429 ? "That’s a lot of reports. Try again in an hour."
        : err instanceof ApiError && err.code === "database_update_needed" ? "Reports aren’t switched on yet. Your text is still here, so you can copy it." : "That didn’t send. Your text is still here, so let’s try again.");
    }
  };
  return (
    <AppShell me={me}>
      <div className="page is-form">{!me ? <PageSkeleton kind="list" label="Loading" /> : <>
        <PageHeader title="Tell Bodi what went wrong">It goes straight to the person who makes Bodi.</PageHeader>
        {state === "sent" ? <div className="sheet" role="status"><p className="lede">Sent. Thank you.</p>
          <div className="setting-actions"><ButtonLink href="/dashboard">Back to Home</ButtonLink></div></div>
        : <form className="feedback sheet" onSubmit={(e) => void send(e)}>
          <Field id="fb-message" label="What did you want, and what happened instead?">
            <textarea id="fb-message" rows={5} maxLength={2000} required value={message} onChange={(e) => setMessage(e.target.value)} placeholder="I asked for a doc for the launch post and it opened the wrong account." /></Field>
          {actions.length > 0 && <div className="fb-actions">
            <label className="agree"><Checkbox checked={attach} onChange={(e) => setAttach(e.target.checked)} /><span>Attach the last {actions.length} things Bodi did. This is exactly what gets sent:</span></label>
            <ul>{actions.map((a, i) => <li key={i}>{a}</li>)}</ul>
          </div>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="setting-actions"><Button type="submit" variant="primary" disabled={!message.trim()} busy={state === "sending"}>{state === "sending" ? "Sending" : "Send"}</Button></div>
        </form>}
      </>}</div>
    </AppShell>
  );
}
