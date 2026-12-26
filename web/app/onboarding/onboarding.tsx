"use client";
import { Check, Minus } from "lucide-react";
import { Brand } from "../brand";
import { Button, ButtonLink, Checkbox, Field, Skeleton } from "../ui";
import Image from "next/image";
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
import "./onboarding.css";

type Step = "welcome" | "personality" | "chrome" | "done";
const ORDER: Step[] = ["welcome", "personality", "chrome", "done"];
const STEPS: { id: Step; title: string; sub: string }[] = [
  { id: "welcome", title: "Welcome", sub: "What we’ll set up" },
  { id: "personality", title: "Voice", sub: "How Bodi talks to you" },
  { id: "chrome", title: "Chrome", sub: "Bodi’s hands on your laptop" },
  { id: "done", title: "Ready", sub: "Start working" },
];
const EXTENSION_ZIP = "/bodi-extension.zip";
const SKIPPED = "bodi.onboarding.skipped";

export default function Onboarding() {
  const { me, live, missing, offline, reload } = useLive(2500, { allowMissing: true });
  const params = useSearchParams();
  const direct = params.get("step");
  const challengeCode = normalizeChallengeCode(params.get("challenge"));
  const destination = challengeCode ? `/challenges?invite=${challengeCode}` : direct ? "/account#devices" : "/dashboard";
  const destinationLabel = challengeCode ? "Back to group invite" : direct ? "Back to settings" : "Back to dashboard";
  const [saving, setSaving] = useState(false);
  const busy = saving;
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
      await api("/api/me", { method: "PATCH", body: { onboarded: true } });
      await reload();
      sessionStorage.removeItem(SKIPPED);
      router.push(challengeCode ? destination : "/dashboard");
    } catch { setSaving(false); setFailed(true); }
  };

  return (
    <div className="onb" data-step={step} data-saving={saving}>
      <div className="onb-top" inert={busy}>
        <Link className="app-brand" href="/" aria-label="Bodi home"><Brand /></Link>
        {missing ? <Link className="btn-ghost" data-size="sm" href="/">Back to home</Link>
          : me?.onboarded ? <Link className="btn-ghost" data-size="sm" href={destination}>{destinationLabel}</Link>
          : me && <button type="button" className="btn-ghost" data-size="sm" onClick={finish}>Finish later</button>}
      </div>
      <main className="onb-wrap" inert={busy}>
        {(failed || offline) && <p className="form-error" role="alert">That didn’t reach Bodi. Check your connection and let’s try again.</p>}
        <ol className="onb-rail" aria-label="Setup steps">
          {STEPS.map((s, i) => {
            const state = s.id === step ? "current" : done[s.id] ? "done" : "todo";
            return (
              <li key={s.id} data-state={state} aria-current={state === "current" ? "step" : undefined}>
                <button type="button" disabled={!me} onClick={() => setStep(s.id)}><span>{done[s.id] && s.id !== step ? <Check size={13} strokeWidth={2.2} aria-label="Done:" /> : skipped.includes(s.id) && s.id !== step ? <Minus size={13} aria-label="Skipped:" /> : `${i + 1}`}</span>{s.title}</button>
              </li>
            );
          })}
        </ol>
        {missing ? <div className="onb-card"><Welcome name="" fresh challenge={challengeCode} onNext={async () => { await reload(); next("welcome"); }} /></div>
          : !step || !me ? <div className="onb-card page-skeleton" role="status"><span className="sr-only">Loading your setup…</span><Skeleton shape="title" width="70%" /><Skeleton /><Skeleton width="80%" /><Skeleton shape="block" height={120} /></div> : (
          <div className="onb-card" key={step}>
            {step === "welcome" && <Welcome name={me.firstName} onNext={() => next("welcome")} />}
            {step === "personality" && <PersonalityStep saved={me.personality ?? ""} onSaved={reload} onNext={() => next("personality")} onSkip={() => { skip("personality"); next("personality"); }} />}
            {step === "chrome" && <ChromeStep conns={conns} done={chromeDone} onNext={() => next("chrome")} onSkip={skipChrome} />}
            {step === "done" && <Done conns={conns} finishLabel={me.onboarded ? destinationLabel : challengeCode ? "Return to group invite" : "Open Bodi"} onFinish={finish} onFix={setStep} />}
          </div>
        )}
      </main>
      {saving && <div className="launching" role="status"><span className="spin" aria-hidden="true" />Opening your workspace…</div>}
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
      setError(err instanceof ApiError && err.status === 429 ? "Too many tries from here. Wait a little and try again." : "That didn’t start. Check your connection and let’s try again.");
      setBusy(false);
    }
  };
  return (
    <>
      <div>
          <h1>{name ? `Welcome, ${name}.` : "Welcome to Bodi."}</h1>
          <p className="lede">Setup takes about two minutes. Pick how Bodi talks to you, then connect Chrome so he can set up your work and keep you on it. You can skip any step.</p>
          {!ACCOUNTS && <p className="start-hint">No account needed. Your workspace is linked to this browser.</p>}
      </div>
      {fresh && ACCOUNTS ? (
        <div className="onb-actions">
          <ButtonLink variant="primary" size="lg" href={withChallenge("/signup", challenge)}>Create account</ButtonLink>
          <ButtonLink size="lg" href={withChallenge("/login", challenge)}>Log in</ButtonLink>
        </div>
      ) : fresh ? (
        <form className="onb-start" onSubmit={begin}>
          <Field id="onb-name" label="What should Bodi call you?" optional>
            <input id="onb-name" value={nick} onChange={(e) => setNick(e.target.value)} maxLength={80} autoComplete="given-name" placeholder="Your first name" />
          </Field>
          <label className="agree">
            <Checkbox checked={agree} onChange={(e) => setAgree(e.target.checked)} required />
            <span>I agree to Bodi’s <Link href="/terms" target="_blank">Terms of Service</Link> and <Link href="/privacy" target="_blank">Privacy Policy</Link>, and I’m 13 or older (or have a parent or guardian’s permission).</span>
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="onb-actions"><Button type="submit" variant="primary" size="lg" disabled={!agree} busy={busy}>{busy ? "Starting" : "Agree and get started"}</Button></div>
        </form>
      ) : <div className="onb-actions"><Button variant="primary" size="lg" onClick={() => void onNext()}>Let’s go</Button></div>}
    </>
  );
}

function PersonalityStep({ saved, onSaved, onNext, onSkip }: { saved: string; onSaved: () => Promise<void>; onNext: () => void; onSkip: () => void }) {
  return (
    <>
      <div><h1>How should Bodi sound?</h1>
        <p className="lede">Pick a style, or write your own. You can change it any time.</p></div>
      <PersonalityForm saved={saved} continueLabel="Continue" onSaved={async () => { await onSaved(); onNext(); }}
        extra={<Button variant="ghost" onClick={onSkip}>Skip for now</Button>} />
    </>
  );
}

function ChromeStep({ conns, done, onNext, onSkip }: { conns: Conns | null; done: boolean; onNext: () => void; onSkip: () => void }) {
  const [install, setInstall] = useState(false);
  const version = useExtensionInstalled();
  const [code, setCode] = useState<{ pairingCode: string; pairingExpiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      if (!r.ok) setError(r.error ?? "Chrome didn’t connect. Let’s try again.");
    } catch (e) { setError(e instanceof ApiError ? e.message : "That didn’t reach Bodi. Let’s try again."); }
    setBusy(false);
  };
  if (done) return (
    <>
      <h1>Chrome is connected.</h1>
      <div className="onb-status" data-tone="good"><Check size={17} strokeWidth={2} aria-hidden="true" />Bodi is running in this browser and checking in.</div>
      <div className="onb-actions"><Button variant="primary" onClick={onNext}>Continue</Button></div>
    </>
  );
  return (
    <>
      <div><h1>Bodi for Chrome</h1>
        <p className="lede">Optional, but it’s where Bodi does the work: he opens what you need, does the first steps, and pulls you back when you drift. Without it you still get the timer on this site.</p></div>
      <div className="onb-actions chrome-choice">
        {!version && <Button variant={install ? "secondary" : "primary"} aria-expanded={install} aria-controls="chrome-install" onClick={() => setInstall(!install)}>{install ? "Hide instructions" : "Set up Chrome"}</Button>}
      </div>
      {version && isExtensionOutdated(version) ? (
        <>
          <div className="onb-status" data-tone="warn" role="status">Bodi {version} is installed, but connecting needs {MIN_EXTENSION_VERSION} or newer.</div>
          <ol className="onb-steps">
            <li><span><a className="link" href={EXTENSION_ZIP}>Download the extension</a> and unzip it.</span></li>
            <li><span>In <code>chrome://extensions</code>, remove the old Bodi, then click <strong>Load unpacked</strong> and pick the <code>bodi-extension</code> folder.</span></li>
            <li><span>Reload this page. The connect button appears once the new version is found.</span></li>
          </ol>
        </>
      ) : version ? (
        <>
          <div className="onb-status" data-tone="good"><Check size={17} strokeWidth={2} aria-hidden="true" />Bodi {version} is installed in this browser.</div>
          <div className="onb-actions">
            <Button variant="primary" onClick={connect} busy={busy}>{busy ? "Connecting" : "Connect this browser"}</Button>
          </div>
          {conns?.extensionPaired && !conns.extensionConnected && <div className="onb-status"><span className="spin" aria-hidden="true" />Connected. Waiting for its first check-in…</div>}
        </>
      ) : (
        <div id="chrome-install" hidden={!install}>
          <ol className="onb-steps">
            <li><span><strong>Download Bodi</strong> and unzip it. <a className="link" href={EXTENSION_ZIP}>Download the extension</a></span></li>
            <li><span>Open <code>chrome://extensions</code>, turn on <strong>Developer mode</strong> (top right), then click <strong>Load unpacked</strong> and pick the <code>bodi-extension</code> folder you unzipped. Keep that folder: Chrome runs Bodi from it.</span></li>
            <li><span>Come back to this tab. It notices the extension and the button to connect appears here.</span></li>
          </ol>
          <div className="onb-status"><span className="spin" aria-hidden="true" />Looking for the extension in this browser…</div>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!(version && isExtensionOutdated(version)) && <PasteCode seen={!!version} />}
      <div className="onb-actions"><Button variant="ghost" onClick={onSkip}>Continue without Chrome</Button></div>
    </>
  );
}

/** For when this page can't see the extension: Bodi shows a code in his toolbar popup, and it goes in here. */
function PasteCode({ seen }: { seen: boolean }) {
  const [code, setCode] = useState("");
  const [claimedAt, setClaimedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useNow();
  const late = claimedAt !== null && now - claimedAt > 25_000;
  const claim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (code.replace(/[^a-z0-9]/gi, "").length !== 26) { setError("That doesn’t look like the whole code. Copy it from Bodi again."); return; }
    setBusy(true); setError(null);
    try { await api("/api/pair/claim", { method: "POST", body: { pairingCode: code } }); setClaimedAt(Date.now()); }
    catch (err) { setError(err instanceof ApiError && err.status === 429 ? "Too many tries. Wait a few minutes." : "That didn’t reach Bodi. Let’s try again."); }
    setBusy(false);
  };
  return (
    <form className="paste-code" onSubmit={claim}>
      <Field id="paste-code" label={seen ? "Or paste a code from Bodi" : "Already added Bodi to Chrome? Paste his code"} hint="Click Bodi in Chrome’s toolbar and copy the code he shows you." error={error ?? undefined}>
        <input id="paste-code" value={code} onChange={(e) => { setCode(e.target.value); setClaimedAt(null); setError(null); }} maxLength={64} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCDE-FGHIJ-KLMNO-PQRST-UVWXY-Z" />
      </Field>
      <Button type="submit" variant={seen ? "secondary" : "primary"} busy={busy}>Connect</Button>
      {claimedAt !== null && <div className="onb-status" role="status" data-tone={late ? "warn" : undefined}>{late ? "Chrome hasn’t picked it up. Open Bodi from the toolbar, copy the code again and paste it here." : <><span className="spin" aria-hidden="true" />Connecting to Chrome…</>}</div>}
      {!seen && <p className="start-hint">No code there? You have an older Bodi. <a className="link" href={EXTENSION_ZIP}>Download the new one</a>, replace the old folder with it and press reload on Bodi in <code>chrome://extensions</code>.</p>}
    </form>
  );
}

function Done({ conns, onFinish, onFix, finishLabel }: { finishLabel: string; conns: Conns | null; onFinish: () => void; onFix: (s: Step) => void }) {
  const items: { id: Step; label: string; on: boolean; off: string }[] = [
    { id: "chrome", label: "Chrome", on: !!(conns?.extensionPaired && conns.extensionConnected), off: "Not connected: the timer runs on this site only." },
  ];
  return (
    <>
      <div className="onb-ready">
        <Image src="/alpine/bodi-working.webp" width={602} height={472} sizes="260px" alt="" />
        <h1>Ready when you are.</h1>
        <p className="lede">Check your connection below. You can always start with just the timer.</p>
      </div>
      <ul className="setup-list">
        {items.map((i) => (
          <li key={i.id} data-on={i.on}>{i.on ? <Check size={18} aria-hidden="true" /> : <Minus size={18} aria-hidden="true" />}<div><strong>{i.label}</strong><span>{i.on ? "Ready" : i.off}</span></div>
            {!i.on && <Button size="sm" onClick={() => onFix(i.id)}>Set up</Button>}</li>
        ))}
      </ul>
      <div className="onb-actions"><Button variant="primary" size="lg" onClick={onFinish}>{finishLabel}</Button></div>
    </>
  );
}
