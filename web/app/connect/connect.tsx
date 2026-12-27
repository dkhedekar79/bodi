"use client";
// Where an AI agent sends someone to ask for access. Says who is asking, what it could do and what it never can.
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ACCOUNTS } from "../accounts";
import { AuthFrame } from "../auth-page";
import { Check, X } from "../icons";
import { api, ApiError } from "../lib-client";
import { comeBackTo } from "../come-back";
import { Ask, Foot } from "../onboarding/ask";
import { Button, ButtonLink } from "../ui";
import "./connect.css";

type State = { at: "asking" } | { at: "ask"; name: string; host: string } | { at: "out" } | { at: "failed"; why: string; full?: boolean };
const PEEK = { src: "/bodi/mood/mood-peek.webp", w: 512, h: 512 };
const CAN = ["When you’re busy, as times only", "Your task list", "Steps it suggests, for you to say yes to", "Short notes to you"];
const CANT = ["What your events are called", "The sites you visit or when you drift", "Your browser. It can’t open or click anything"];

export default function Connect() {
  const query = useSearchParams().toString();
  const [state, setState] = useState<State>({ at: "asking" });
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    api<{ name: string; host: string }>(`/api/oauth/authorize?${query}`).then((r) => { if (!stop) setState({ at: "ask", ...r }); }, (e) => {
      if (stop) return;
      if (e instanceof ApiError && e.status === 401) { comeBackTo(`/connect?${query}`); return setState({ at: "out" }); }
      setState({ at: "failed", full: e instanceof ApiError && e.code === "agent_limit", why: e instanceof ApiError && e.message !== e.code ? e.message : "That didn’t load. Reload the page and let’s try again." });
    });
    return () => { stop = true; };
  }, [query]);
  const answer = async (allow: boolean) => {
    setBusy(allow ? "yes" : "no"); setError(null);
    try { location.assign((await api<{ to: string }>("/api/oauth/authorize", { method: "POST", body: { query, allow } })).to); }
    catch (e) { setBusy(null); setError(e instanceof ApiError && e.message !== e.code ? e.message : "That didn’t go through. Let’s try again."); }
  };
  return <AuthFrame>
    {state.at === "asking" ? <div className="app-loading" role="status"><i aria-hidden="true" /><span>Checking who’s asking…</span></div>
      : state.at === "out" ? <><Ask art={PEEK} title="Log in to Bodi first.">Then I’ll bring you straight back here.</Ask><Foot>{ACCOUNTS ? <><ButtonLink variant="ghost" size="lg" href="/signup">Create account</ButtonLink><ButtonLink variant="primary" size="lg" href="/login">Log in</ButtonLink></> : <ButtonLink variant="primary" size="lg" href="/onboarding">Set up Bodi</ButtonLink>}</Foot></>
      : state.at === "failed" ? <><Ask art={PEEK} title={state.full ? "No room for another one." : "I didn’t let that in."}>{state.why}</Ask><Foot><ButtonLink variant="primary" size="lg" href={state.full ? "/account#agents" : "/dashboard"}>{state.full ? "Open Settings" : "Go Home"}</ButtonLink></Foot></>
      : <><Ask art={PEEK} title={`Let ${state.name} into your plan?`}>It says it’s {state.name}. Saying yes sends you back to {state.host}, so only do it if that’s where you came from.</Ask>
        <div className="connect-what glass">
          <section aria-labelledby="can"><h2 id="can">It gets</h2><ul>{CAN.map((x) => <li key={x}><Check size={17} strokeWidth={2} aria-hidden="true" />{x}</li>)}</ul></section>
          <section aria-labelledby="cant"><h2 id="cant">It never gets</h2><ul>{CANT.map((x) => <li key={x}><X size={17} strokeWidth={2} aria-hidden="true" />{x}</li>)}</ul></section>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <Foot><Button variant="ghost" size="lg" busy={busy === "no"} disabled={!!busy} onClick={() => void answer(false)}>No thanks</Button><Button variant="primary" size="lg" busy={busy === "yes"} disabled={!!busy} onClick={() => void answer(true)}>Let it in</Button></Foot>
        <p className="connect-small">Disconnect it any time in Settings.</p></>}
  </AuthFrame>;
}
