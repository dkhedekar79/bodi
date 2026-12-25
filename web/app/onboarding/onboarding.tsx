"use client";
import Scenery from "../scenery";
import { Launch, useLaunch } from "./launch";
import { Brand } from "../brand";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { askExtension, useExtensionInstalled, useLive, useNow } from "../app-client";
import { ACCOUNTS, withChallenge } from "../accounts";
import { api, ApiError, type Conns } from "../lib-client";
import { MIN_EXTENSION_VERSION, isExtensionOutdated } from "../../lib/extension-version";
import { normalizeChallengeCode } from "../../lib/challenges";
import { PersonalityForm } from "../account/personality";
import "../app.css";
import "./launch.css";

type Step = "welcome" | "personality" | "chrome" | "done";
const ORDER: Step[] = ["welcome", "personality", "chrome", "done"];
const STEPS: { id: Step; title: string; sub: string }[] = [
  { id: "welcome", title: "Welcome", sub: "What we'll set up" },
  { id: "personality", title: "Voice", sub: "How Bodi talks to you" },
  { id: "chrome", title: "Chrome", sub: "Bodi's hands on your laptop" },
  { id: "done", title: "Launch", sub: "Lock in" },
];
const EXTENSION_ZIP = "https://github.com/dkhedekar79/bodi/archive/refs/heads/main.zip";
const SKIPPED = "bodi.onboarding.skipped";

export default function Onboarding() {
  const { me, live, missing, offline, reload } = useLive(2500, { allowMissing: true });
  const params = useSearchParams();
  const direct = params.get("step");
  const challengeCode = normalizeChallengeCode(params.get("challenge"));
  const destination = challengeCode ? `/challenges?invite=${challengeCode}` : direct ? "/account#devices" : "/dashboard";
  const destinationLabel = challengeCode ? "Back to group invite" : direct ? "Back to settings" : "Back to dashboard";
  const flight = useLaunch();
  const [saving, setSaving] = useState(false);
  const busy = saving || flight.launching;
  const [failed, setFailed] = useState(false);
  const conns = live?.connections ?? null;
  const [chosen, setStep] = useState<Step | null>(null);
  const [skipped, setSkipped] = useState<Step[]>(() => {
    try { return typeof window === "undefined" ? [] : JSON.parse(sessionStorage.getItem(SKIPPED) || "[]"); } catch { return []; }
  });
  const router = useRouter();
  const skip = (s: Step) => { const n = [...new Set([...skipped, s])]; setSkipped(n); sessionStorage.setItem(SKIPPED, JSON.stringify(n)); };

  const chromeDone = !!(conns?.extensionPaired && conns.extensionConnected);
  // Start at the first thing that still needs doing (returning users skip what's already working).
  // The first step is fixed once data arrives so it doesn't jump while the user reads it.
  const [first, setFirst] = useState<Step | null>(null);
  const start: Step | null = first ?? (missing ? "welcome" : !conns || !me ? null
    : direct === "chrome" ? direct
    : !chromeDone && !me.onboarded ? "welcome" : !chromeDone ? "chrome" : "done");
  if (start && !first) setFirst(start);
  const step = chosen ?? start;
  const passed = (s: Step) => step !== null && ORDER.indexOf(step) > ORDER.indexOf(s);
  const done: Record<Step, boolean> = { welcome: passed("welcome"), personality: passed("personality"), chrome: chromeDone, done: false };

  const next = useCallback((from: Step) => {
    const after = ORDER.slice(ORDER.indexOf(from) + 1);
    setStep(after.find((s) => s === "done" || s === "personality" || (s === "chrome" && !chromeDone)) ?? "done");
  }, [chromeDone]);

  // Move on by itself a moment after a step starts working.
  const autoFrom = useRef<Step | null>(null);
  useEffect(() => {
    if (!step || autoFrom.current === step) return;
    if (step !== "chrome" || !chromeDone) return;
    autoFrom.current = step;
    const t = setTimeout(() => next(step), 1400);
    return () => clearTimeout(t);
  }, [step, chromeDone, next]);

  useEffect(() => {
    if (step) window.scrollTo({ top: 0, behavior: "instant" });
  }, [step]);

  const skipChrome = () => {
    if (!chromeDone) skip("chrome");
    next("chrome");
  };

  const finish = async () => {
    if (busy || !me) return;
    if (me.onboarded) { router.push(destination); return; }
    setFailed(false);
    router.prefetch(challengeCode ? destination : "/dashboard");
    setSaving(true);
    try {
      await Promise.all([
        api("/api/me", { method: "PATCH", body: { onboarded: true } }),
        flight.play(),
      ]);
      await reload();
      sessionStorage.removeItem(SKIPPED);
      router.push(challengeCode ? destination : "/dashboard");
    } catch { flight.skip(); setSaving(false); setFailed(true); }
  };

  return (
    <div className="onb" data-step={step} data-launching={flight.launching} data-saving={saving}>
      <Scenery />
      <Launch {...flight} />
      <div className="onb-top" inert={busy}>
        <Link className="app-brand" href="/" aria-label="Bodi home"><Brand /></Link>
        {missing ? <Link className="skip" href="/">Back to home</Link>
          : me?.onboarded ? <Link className="skip" href={destination}>{destinationLabel}</Link>
          : me && <button type="button" className="skip" onClick={finish}>Finish later</button>}
      </div>
      <main className="onb-wrap" inert={busy}>
        {(failed || offline) && <p role="alert">Couldn’t reach Bodi. Check your connection and try again.</p>}
        <ol className="onb-rail" aria-label="Setup steps">
          {STEPS.map((s, i) => {
            const state = s.id === step ? "current" : done[s.id] ? "done" : "todo";
            return (
              <li key={s.id} data-state={state} aria-current={state === "current" ? "step" : undefined}>
                <span>{done[s.id] && s.id !== step ? "✓" : skipped.includes(s.id) && s.id !== step ? "–" : i + 1}</span>
                <button type="button" disabled={!me} onClick={() => setStep(s.id)} style={{ textAlign: "left" }}>{s.title}<small>{s.sub}</small></button>
              </li>
            );
          })}
        </ol>
        {missing ? <div className="onb-card"><Welcome name="" fresh challenge={challengeCode} onNext={async () => { await reload(); next("welcome"); }} /></div>
          : !step || !me ? <div className="onb-card"><div className="app-loading" style={{ minHeight: 240 }}><i /><span>Loading your setup…</span></div></div> : (
          <div className="onb-card" key={step}>
            {step === "welcome" && <Welcome name={me.firstName} onNext={() => next("welcome")} />}
            {step === "personality" && <PersonalityStep saved={me.personality ?? ""} onSaved={reload} onNext={() => next("personality")} onSkip={() => { skip("personality"); next("personality"); }} />}
            {step === "chrome" && <ChromeStep conns={conns} done={chromeDone} onNext={() => next("chrome")} onSkip={skipChrome} />}
            {step === "done" && <Done conns={conns} finishLabel={me.onboarded ? destinationLabel : challengeCode ? "Return to group invite" : "Launch Bodi"} onFinish={finish} onFix={setStep} />}
          </div>
        )}
      </main>
      {saving && !flight.launching && <div className="launching" role="status">Opening your workspace…</div>}
      {step && !busy && <button type="button" className="preview-launch" onClick={() => void flight.play(true)}>
        <svg width="11" height="12" viewBox="0 0 11 12" fill="currentColor" aria-hidden="true"><path d="M1 1.6Q1 .5 2 1l8 4.3q1 .7 0 1.4L2 11q-1 .5-1-.6Z" /></svg>
        Preview launch
      </button>}
    </div>
  );
}

function Welcome({ name, fresh = false, challenge = null, onNext }: { name: string; fresh?: boolean; challenge?: string | null; onNext: () => void | Promise<void> }) {
  const [nick, setNick] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // First visit where accounts are off: no sign-up, just an optional name and agreeing to the Terms.
  const begin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agree) return;
    setBusy(true); setError(null);
    try {
      await api("/api/start", { method: "POST", body: { name: nick, acceptTerms: true } });
      await onNext();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? "Too many tries from here. Wait a little and try again." : "Couldn’t start Bodi. Check your connection and try again.");
      setBusy(false);
    }
  };
  return (
    <>
      <div className="onb-hero">
        <div>
          <p className="eyebrow">Setup · About 2 minutes</p>
          <h1>{name ? `Welcome, ${name}.` : "Welcome aboard."}</h1>
          <p className="lede">Pick Bodi’s voice, then connect Chrome. You can skip any step.</p>
          {!ACCOUNTS && <p className="start-hint">No account needed. Your workspace is linked to this browser.</p>}
        </div>
      </div>
      {fresh && ACCOUNTS ? (
        <div className="onb-actions">
          <Link className="btn-main" href={withChallenge("/signup", challenge)}>Create account</Link>
          <Link className="btn-quiet" href={withChallenge("/login", challenge)}>Log in</Link>
        </div>
      ) : fresh ? (
        <form className="onb-start" onSubmit={begin}>
          <div className="field">
            <label htmlFor="onb-name">What should Bodi call you? <span style={{ fontWeight: 500, color: "var(--mut)" }}>(optional)</span></label>
            <input id="onb-name" value={nick} onChange={(e) => setNick(e.target.value)} maxLength={80} autoComplete="given-name" placeholder="Your first name" />
          </div>
          <label className="agree">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} required />
            <span>I agree to Bodi’s <Link href="/terms" target="_blank">Terms of Service</Link> and <Link href="/privacy" target="_blank">Privacy Policy</Link>, and I’m 13 or older (or have a parent or guardian’s permission).</span>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="onb-actions"><button className="btn-main" disabled={!agree || busy}>{busy ? <><span className="spin" aria-hidden="true" /> Starting</> : "Agree and get started"}</button></div>
        </form>
      ) : <div className="onb-actions"><button type="button" className="btn-main" onClick={() => void onNext()}>Let’s go</button></div>}
    </>
  );
}

function PersonalityStep({ saved, onSaved, onNext, onSkip }: { saved: string; onSaved: () => Promise<void>; onNext: () => void; onSkip: () => void }) {
  return (
    <>
      <div><p className="eyebrow">Make Bodi yours</p><h1>Choose Bodi’s voice.</h1>
        <p className="lede" style={{ marginTop: 10 }}>Pick a style for chat and texts, or write your own.</p></div>
      <PersonalityForm saved={saved} continueLabel="Continue" onSaved={async () => { await onSaved(); onNext(); }}
        extra={<button type="button" className="later" onClick={onSkip}>Skip for now</button>} />
    </>
  );
}

function ChromeStep({ conns, done, onNext, onSkip }: { conns: Conns | null; done: boolean; onNext: () => void; onSkip: () => void }) {
  const [install, setInstall] = useState(false);
  const version = useExtensionInstalled();
  const [code, setCode] = useState<{ pairingCode: string; pairingExpiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const now = useNow();
  const newCode = useCallback(async () => {
    const r = await api<{ pairingCode: string; pairingExpiresAt: string }>("/api/pair/code", { method: "POST" });
    setCode(r);
    return r;
  }, []);
  const expired = !code || (now > 0 && Date.parse(code.pairingExpiresAt) <= now);
  const connect = async () => {
    setBusy(true); setError(null);
    try {
      const c = expired ? await newCode() : code!;
      const r = await askExtension("pair", { code: c.pairingCode });
      if (!r.ok) setError(r.error ?? "Chrome couldn't connect. Try again.");
    } catch (e) { setError(e instanceof ApiError ? e.message : "Couldn't reach Bodi. Try again."); }
    setBusy(false);
  };
  if (done) return (
    <>
      <p className="eyebrow">Browser</p><h1>Chrome is connected.</h1>
      <div className="onb-status" data-tone="good"><span className="tick">✓</span>Bodi is running in this browser and checking in.</div>
      <div className="onb-actions"><button type="button" className="btn-main" onClick={onNext}>Continue</button></div>
    </>
  );
  return (
    <>
      <div><p className="eyebrow">Browser · Optional</p><h1>Bodi for Chrome</h1>
        <p className="lede">The extension lets Bodi open tabs, block distractions and carry out what you ask. Without it, the timer still runs on this site.</p></div>
      <div className="onb-actions chrome-choice">
        {!version && <button type="button" className="btn-quiet" aria-expanded={install} aria-controls="chrome-install"
          onClick={() => setInstall(!install)}>{install ? "Hide instructions" : "Set up Chrome"}</button>}
      </div>
      {version && isExtensionOutdated(version) ? (
        <>
          <div className="onb-status" data-tone="warn" role="status">Bodi {version} is installed, but connecting needs {MIN_EXTENSION_VERSION} or newer.</div>
          <ol className="onb-steps">
            <li><span><a className="link" href={EXTENSION_ZIP}>Download the extension</a> and unzip it.</span></li>
            <li><span>In <code>chrome://extensions</code>, remove the old Bodi, then click <strong>Load unpacked</strong> and pick the <code>extension</code> folder inside it.</span></li>
            <li><span>Reload this page. The connect button appears once the new version is found.</span></li>
          </ol>
        </>
      ) : version ? (
        <>
          <div className="onb-status" data-tone="good"><span className="tick">✓</span>Bodi {version} is installed in this browser.</div>
          <div className="onb-actions">
            <button type="button" className="btn-main" onClick={connect} disabled={busy}>{busy ? <><span className="spin" aria-hidden="true" /> Connecting</> : "Connect this browser"}</button>
          </div>
          {conns?.extensionPaired && !conns.extensionConnected && <div className="onb-status"><span className="spin" aria-hidden="true" />Connected. Waiting for its first check-in…</div>}
        </>
      ) : (
        <div id="chrome-install" hidden={!install}>
          <ol className="onb-steps">
            <li><span><strong>Download Bodi</strong> and unzip it. <a className="link" href={EXTENSION_ZIP}>Download the extension</a></span></li>
            <li><span>Open <code>chrome://extensions</code>, turn on <strong>Developer mode</strong> (top right), then click <strong>Load unpacked</strong> and pick the <code>extension</code> folder inside the unzipped one.</span></li>
            <li><span>Come back to this tab. It notices the extension and the button to connect appears here.</span></li>
          </ol>
          <div className="onb-status"><span className="spin" aria-hidden="true" />Looking for the extension in this browser…</div>
          <details>
            <summary className="link" style={{ textDecoration: "none", fontSize: 14 }}>Installed it, but this page doesn’t see it? Pair with a code</summary>
            <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
              <p style={{ fontSize: 14, color: "var(--ink2)" }}>In Bodi’s Settings, find <strong>Bodi’s website</strong>, then enter this site’s address and the code below. The code works once and lasts five minutes.</p>
              <div className="code-box">
                {code && !expired ? <code>{code.pairingCode}</code> : <span style={{ color: "var(--mut)", fontSize: 14 }}>No code yet</span>}
                {code && !expired
                  ? <button type="button" className="btn-quiet" onClick={async () => { await navigator.clipboard.writeText(code.pairingCode).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 1600); }}>{copied ? "Copied" : "Copy"}</button>
                  : <button type="button" className="btn-quiet" onClick={() => void newCode()}>Get a code</button>}
              </div>
            </div>
          </details>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="onb-actions"><button type="button" className="later" onClick={onSkip}>Continue without Chrome</button></div>
    </>
  );
}

function Done({ conns, onFinish, onFix, finishLabel }: { finishLabel: string; conns: Conns | null; onFinish: () => void; onFix: (s: Step) => void }) {
  const items: { id: Step; label: string; on: boolean; off: string }[] = [
    { id: "chrome", label: "Chrome", on: !!(conns?.extensionPaired && conns.extensionConnected), off: "Not connected: the timer runs on this site only." },
  ];
  return (
    <>
      <div className="onb-hero">
        <div><p className="eyebrow">All set</p><h1>Ready for launch.</h1>
          <p className="lede" style={{ marginTop: 10 }}>Check your connection below. You can always start with just the timer.</p></div>

      </div>
      <ul className="setup-list">
        {items.map((i) => (
          <li key={i.id} data-on={i.on}><b>{i.on ? "✓" : "–"}</b><div><strong>{i.label}</strong><span>{i.on ? "Ready" : i.off}</span></div>
            {!i.on && <button type="button" className="link" onClick={() => onFix(i.id)} style={{ fontSize: 13 }}>Set up</button>}</li>
        ))}
      </ul>
      <div className="onb-actions"><button type="button" className="btn-main" onClick={onFinish}>{finishLabel}</button></div>
    </>
  );
}
