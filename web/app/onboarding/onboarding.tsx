"use client";
// Meeting Bodi: one question at a time in the valley. It starts at night and the morning comes up as you go.
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { normalizeChallengeCode } from "../../lib/challenges";
import { ACCOUNTS, withChallenge } from "../accounts";
import { PRESETS } from "../account/personality";
import { controls, markLaunchQueued, useLive } from "../app-client";
import { Brand } from "../brand";
import { ArrowUp, Check } from "../icons";
import { api, ApiError } from "../lib-client";
import { Lantern, Scenery } from "../scenery";
import { readAnswers, saveAnswers, useSendAnswers, type Limit, type Work } from "../setup-answers";
import { Minutes } from "../start-form";
import { Button, ButtonLink, Checkbox, Field } from "../ui";
import { Ask, Foot } from "./ask";
import { ChromeStep } from "./chrome";
import { LIMITS } from "./limits";
import { TRAPS } from "./traps";
import "../app.css";
import "./onboarding.css";

const STEPS = ["hello", "work", "traps", "limit", "voice", "chrome", "first"] as const;
type Step = typeof STEPS[number];
const NAMES: Record<Step, string> = { hello: "Hello", work: "Your work", traps: "Distractions", limit: "How firm", voice: "Voice", chrome: "Chrome", first: "First task" };

export default function Onboarding() {
  const { me, live, missing, offline, reload } = useLive(2500, { allowMissing: true });
  useSendAnswers();
  const params = useSearchParams();
  const router = useRouter();
  const onlyChrome = params.get("step") === "chrome";
  const code = normalizeChallengeCode(params.get("challenge"));
  const conns = live?.connections ?? null;
  const connected = !!(conns?.extensionPaired && conns.extensionConnected);
  const [step, setStep] = useState<Step>(onlyChrome ? "chrome" : "hello");
  const [furthest, setFurthest] = useState(0);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const at = STEPS.indexOf(step);
  const settled = !!me?.onboarded;
  const heading = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const go = useCallback((to: Step) => {
    moved.current = true;
    setStep(to); setFurthest((f) => Math.max(f, STEPS.indexOf(to)));
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);
  // A new question is announced and takes the keyboard with it. The first one leaves the page's own focus alone.
  useEffect(() => { if (moved.current) heading.current?.querySelector("h1")?.focus({ preventScroll: true }); }, [step]);
  const next = () => go(STEPS[Math.min(STEPS.length - 1, at + 1)]);

  /** Marks the set-up as done, then goes on. */
  const leave = async (to: string, before?: () => Promise<void>) => {
    if (saving || !me) return;
    setSaving(true); setFailed(false);
    try {
      if (!me.onboarded) await api("/api/me", { method: "PATCH", body: { onboarded: true } });
      await before?.();
      await reload();
      router.push(to);
    } catch { setSaving(false); setFailed(true); }
  };
  const home = code ? `/challenges?invite=${code}` : onlyChrome && settled ? "/account#devices" : "/dashboard";
  const needsStart = missing || !me;

  return (
    <div className="onb" data-step={step}>
      <Scenery hour="dawn" sun={Math.max(.02, at / (STEPS.length - 1)) * .9} />
      <header className="onb-top" inert={saving}>
        <Link className="app-brand" href="/" aria-label="Bodi home"><Brand /></Link>
        {me && !onlyChrome && <nav aria-label="Setup steps"><ol className="onb-lanterns">{STEPS.map((s, i) => (
          <li key={s}><button type="button" aria-label={`${NAMES[s]}${i < at ? ", done" : ""}`} aria-current={s === step ? "step" : undefined} disabled={!settled && i > furthest} onClick={() => go(s)}><Lantern look={i <= at ? "lit" : "dim"} /></button></li>
        ))}</ol></nav>}
        {me ? <Button variant="ghost" size="sm" onClick={() => void leave(home)}>{onlyChrome || settled ? "Close" : "Skip setup"}</Button> : <Link className="btn-ghost" data-size="sm" href="/">Back</Link>}
      </header>
      <main className="onb-stage" key={step} ref={heading} inert={saving} data-fresh={missing || undefined}>
        {(offline || failed) && <p className="form-error onb-error" role="alert">That didn’t reach Bodi. Check your connection and try again.</p>}
        {step === "hello" && (!me && !missing ? <div className="app-loading" role="status"><i aria-hidden="true" /><span className="sr-only">Loading…</span></div>
          : <Hello name={me?.firstName ?? ""} fresh={missing} code={code} onNext={async () => { if (missing) await reload(); go("work"); }} />)}
        {step === "work" && <WorkStep onNext={next} />}
        {step === "traps" && <TrapStep onNext={next} onBack={() => go("work")} />}
        {step === "limit" && <LimitStep onNext={next} onBack={() => go("traps")} />}
        {step === "voice" && <VoiceStep saved={me?.personality ?? ""} reload={reload} onNext={next} onBack={() => go("limit")} />}
        {step === "chrome" && (needsStart && missing ? <Hello name="" fresh code={code} onNext={reload} />
          : <ChromeStep conns={conns} done={connected} onNext={() => { if (onlyChrome) void leave(home); else next(); }} onBack={onlyChrome ? undefined : () => go("voice")} />)}
        {step === "first" && <FirstStep connected={connected} busy={saving} group={!!code} onBack={() => go("chrome")} onLater={() => void leave(home)}
          onStart={(task, minutes) => connected
            ? void leave(`/dashboard?${new URLSearchParams({ task, minutes: String(minutes), setup: "1" })}`)
            : void leave("/lockin", async () => { if (await controls.start(conns, task, minutes) === "chrome") markLaunchQueued(); })} />}
      </main>
    </div>
  );
}

function Hello({ name, fresh, code, onNext }: { name: string; fresh: boolean; code: string | null; onNext: () => void | Promise<void> }) {
  const [nick, setNick] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Where accounts are off there is no sign-up: an optional name, and agreeing to the Terms.
  const begin = async (e: FormEvent) => {
    e.preventDefault();
    if (!agree) return;
    setBusy(true); setError(null);
    try { await api("/api/start", { method: "POST", body: { name: nick, acceptTerms: true } }); await onNext(); }
    catch (err) { setError(err instanceof ApiError && err.status === 429 ? "Too many tries from here. Wait a little and try again." : "That didn’t start. Check your connection and try again."); setBusy(false); }
  };
  return <>
    <Ask art={{ src: "/scenes/bodi-boat.webp", w: 900, h: 544 }} title={name ? `Hey ${name}. I’m Bodi.` : "Hey. I’m Bodi."}>Tell me what you’re working on. I’ll get it ready, keep you on it, and step in when you wander off.</Ask>
    {fresh && ACCOUNTS ? <Foot><ButtonLink variant="primary" size="lg" href={withChallenge("/signup", code)}>Create account</ButtonLink><ButtonLink size="lg" href={withChallenge("/login", code)}>Log in</ButtonLink></Foot>
      : fresh ? <form className="onb-start" onSubmit={begin}>
        <Field id="onb-name" label="What should I call you?" optional><input id="onb-name" value={nick} onChange={(e) => setNick(e.target.value)} maxLength={80} autoComplete="given-name" placeholder="Your first name" /></Field>
        <label className="agree"><Checkbox checked={agree} onChange={(e) => setAgree(e.target.checked)} required />
          <span>I agree to Bodi’s <Link href="/terms" target="_blank">Terms of Service</Link> and <Link href="/privacy" target="_blank">Privacy Policy</Link>, and I’m 13 or older (or have a parent or guardian’s permission).</span></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" variant="primary" size="lg" disabled={!agree} busy={busy}>{busy ? "Starting" : "Agree and continue"}</Button>
      </form> : <Foot><Button variant="primary" size="lg" onClick={() => void onNext()}>Let’s go</Button></Foot>}
  </>;
}

const WORK: { id: Work; title: string; note: string }[] = [
  { id: "own", title: "My own thing", note: "Building, launching, selling" }, { id: "job", title: "A job", note: "Docs, email, meetings" },
  { id: "school", title: "School or uni", note: "Essays, revision, coursework" }, { id: "mix", title: "A bit of everything", note: "Depends on the day" },
];
function WorkStep({ onNext }: { onNext: () => void }) {
  const [work, setWork] = useState(() => readAnswers().work);
  return <>
    <Ask art={{ src: "/bodi/mood/mood-watch.webp", w: 512, h: 512 }} title="What do you mostly work on?">So I know what “on task” looks like for you.</Ask>
    <div className="onb-picks" role="radiogroup" aria-label="What you work on">{WORK.map((w) => <button key={w.id} type="button" role="radio" aria-checked={work === w.id} onClick={() => { setWork(w.id); saveAnswers({ work: w.id }); }}><b>{w.title}</b><small>{w.note}</small></button>)}</div>
    <Foot><Button variant={work ? "primary" : "secondary"} size="lg" onClick={onNext}>{work ? "Continue" : "Skip this one"}</Button></Foot>
  </>;
}

const site = (v: string) => v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/+$/, "");
function TrapStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(() => { const t = readAnswers().traps; return new Set(TRAPS.filter((x) => (t ? t.on.includes(x.hosts[0]) : x.usual)).map((x) => x.id)); });
  const [own, setOwn] = useState<string[]>(() => { const known = TRAPS.flatMap((x) => x.hosts); return (readAnswers().traps?.on ?? []).filter((h) => !known.includes(h)); });
  const [typed, setTyped] = useState("");
  const [bad, setBad] = useState(false);
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (!n.delete(id)) n.add(id); return n; });
  const add = () => {
    const v = site(typed);
    if (!v) return own;
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/.test(v)) { setBad(true); return null; }
    const all = [...new Set([...own, v])];
    setOwn(all); setTyped("");
    return all;
  };
  const done = () => {
    const mine = add();
    if (!mine) return;
    saveAnswers({ traps: { on: [...TRAPS.filter((x) => picked.has(x.id)).flatMap((x) => x.hosts), ...mine], off: TRAPS.filter((x) => !picked.has(x.id)).flatMap((x) => x.hosts) } });
    onNext();
  };
  return <>
    <Ask title="Where does your time go?">I’ll keep you off these while you’re focusing. The rest of the time they’re all yours.</Ask>
    <ul className="onb-traps">{TRAPS.map((t) => <li key={t.id}><button type="button" aria-pressed={picked.has(t.id)} onClick={() => toggle(t.id)}>
      <span style={{ background: t.back, color: t.ink }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.path} /></svg><i aria-hidden="true"><Check size={13} strokeWidth={3} /></i></span>{t.name}</button></li>)}</ul>
    <form className="onb-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
      <label className="sr-only" htmlFor="onb-site">Add another site</label>
      <input id="onb-site" className="inset" value={typed} aria-invalid={bad || undefined} onChange={(e) => { setTyped(e.target.value); setBad(false); }} placeholder="Something else? chess.com" autoCapitalize="none" autoComplete="off" spellCheck={false} />
      <Button type="submit" disabled={!typed.trim()}>Add</Button>
    </form>
    {bad && <p className="form-error" role="alert">That needs to be a site, like chess.com.</p>}
    {own.length > 0 && <ul className="onb-own" aria-label="Sites you added">{own.map((h) => <li key={h}><button type="button" aria-label={`Remove ${h}`} onClick={() => setOwn(own.filter((x) => x !== h))}>{h}<span aria-hidden="true">×</span></button></li>)}</ul>}
    <Foot onBack={onBack}><Button variant="primary" size="lg" onClick={done}>Continue</Button></Foot>
  </>;
}

function LimitStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const [limit, setLimit] = useState<Limit>(() => readAnswers().limit ?? "lock");
  return <>
    <Ask title="When you drift, how far can I go?">I always start with a nudge, and I start over with every session.</Ask>
    <div className="onb-limits" role="radiogroup" aria-label="How far Bodi can go">{LIMITS.map((l) => <button key={l.id} type="button" role="radio" aria-checked={limit === l.id} onClick={() => setLimit(l.id)}>
      <Image src={l.art} width={l.w} height={l.h} alt="" /><b>{l.title}</b><small>{l.note}</small></button>)}</div>
    <Foot onBack={onBack}><Button variant="primary" size="lg" onClick={() => { saveAnswers({ limit }); onNext(); }}>Continue</Button></Foot>
  </>;
}

function VoiceStep({ saved, reload, onNext, onBack }: { saved: string; reload: () => Promise<void>; onNext: () => void; onBack: () => void }) {
  const [text, setText] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const chosen = PRESETS.find((p) => p.text === text);
  const save = async () => {
    if (text === saved) return onNext();
    setBusy(true); setError(false);
    try { await api("/api/me", { method: "PATCH", body: { personality: text } }); await reload(); onNext(); }
    catch { setBusy(false); setError(true); }
  };
  return <>
    <Ask title="How should I talk to you?">{chosen ? `“${chosen.sample}”` : "In the words you wrote in Settings."}</Ask>
    <div className="onb-voices" role="radiogroup" aria-label="Bodi’s voice">{PRESETS.map((p) => <button key={p.id} type="button" role="radio" aria-checked={chosen?.id === p.id} onClick={() => setText(p.text)}>
      <Image src={`/bodi/mood/mood-${p.mood}-256.webp`} width={256} height={256} alt="" /><b>{p.name}</b></button>)}</div>
    {error && <p className="form-error" role="alert">That didn’t save. Try again.</p>}
    <Foot onBack={onBack}><Button variant="primary" size="lg" busy={busy} onClick={() => void save()}>Continue</Button></Foot>
  </>;
}

function FirstStep({ connected, busy, group, onStart, onLater, onBack }: { connected: boolean; busy: boolean; group: boolean; onStart: (task: string, minutes: number) => void; onLater: () => void; onBack: () => void }) {
  const [task, setTask] = useState("");
  const [minutes, setMinutes] = useState(25);
  const box = useRef<HTMLTextAreaElement>(null);
  const clean = task.replace(/\s+/g, " ").trim();
  return <>
    <Ask art={{ src: "/scenes/bodi-working.webp", w: 602, h: 472 }} title="What have you been putting off?">{connected ? "Tell me, and I’ll show you what I can get ready." : "Give it 25 minutes. I’ll keep the time."}</Ask>
    <form className="prompt-wrap" onSubmit={(e) => { e.preventDefault(); if (clean) onStart(clean, minutes); else box.current?.focus(); }}>
      <div className="prompt">
        <div className="prompt-text"><span aria-hidden="true">{task} </span>
          <textarea ref={box} aria-label="What have you been putting off?" rows={1} value={task} maxLength={200} placeholder="The first draft of the launch post" autoComplete="off" onChange={(e) => setTask(e.target.value.replace(/\n/g, " "))}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} /></div>
        <div className="prompt-row"><Minutes value={minutes} onChange={setMinutes} />
          <span className="prompt-go"><Button type="submit" variant="primary" busy={busy}>{connected ? "See what Bodi can do for you" : "Start"}<ArrowUp size={18} strokeWidth={2.2} aria-hidden="true" /></Button></span></div>
      </div>
    </form>
    <Foot onBack={onBack}><Button variant="ghost" size="lg" onClick={onLater}>{group ? "Take me to my group" : "Have a look around first"}</Button></Foot>
  </>;
}
