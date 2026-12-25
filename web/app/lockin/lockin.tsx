"use client";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { usePlans } from "../planner/plans";
import { Activity, Coffee, Maximize2, Minimize2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppShell, DeviceChips, PageSkeleton } from "../app-shell";
import { chromeOnline, clock, controls, minutesLabel, useLaunchTime, useLive, useNow, type FocusBlock, type Live, type Stats } from "../app-client";
import { api, ApiError, type PubEvent } from "../lib-client";
import { ShareCard, type Shared } from "../share-card";
import { useScene } from "../alpine/environment";
import { FocusTimer } from "../focus-timer";
import { Button, ButtonLink, IconButton, Menu } from "../ui";
import StartForm from "../start-form";
import { FocusBreakdown, useCurrentBlock } from "../focus-breakdown";

/** True while someone is moving about; false after four still seconds. Keyboard focus counts as moving. */
function useAwake(on: boolean) {
  const [awake, setAwake] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!on) return;
    const wake = () => { setAwake(true); clearTimeout(timer.current); timer.current = setTimeout(() => setAwake(false), 4000); };
    timer.current = setTimeout(() => setAwake(false), 4000);
    const events = ["pointermove", "pointerdown", "keydown", "focusin"] as const;
    events.forEach((e) => addEventListener(e, wake));
    return () => { clearTimeout(timer.current); events.forEach((e) => removeEventListener(e, wake)); setAwake(true); };
  }, [on]);
  return awake || !on;
}

export default function LockIn() {
  const [deep, setDeep] = useState(false);
  const [tool, setTool] = useState<"activity" | null>(null);
  const { me, live, offline, reload } = useLive(2000);
  const status = live?.session.status;
  const running = status === "active" || status === "break";
  const quiet = deep && running;
  const awake = useAwake(quiet);
  useScene(quiet ? "deep" : status === "break" ? "break" : null);
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setTool(null); setDeep(false); }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  if (!me || !live) return <AppShell me={me} active="lockin"><div className="lock"><PageSkeleton kind="focus" label="Getting your session" /></div></AppShell>;
  return (
    <AppShell me={me} active="lockin" bare={quiet}>
      <div className="lock" data-quiet={quiet} data-awake={awake}>
        {offline && <p className="offline-note" role="status">You look offline. The timer carries on; changes will wait until you’re back.</p>}
        {running ? <Timer live={live} reload={reload} /> : <StartPanel owner={me.id} live={live} reload={reload} />}
        {running && <div className="tools">
          <IconButton label="Session activity" side="left" aria-expanded={tool === "activity"} onClick={() => setTool(tool === "activity" ? null : "activity")}><Activity size={19} strokeWidth={1.7} aria-hidden="true" /></IconButton>
          <IconButton label={quiet ? "Leave deep focus" : "Deep focus"} side="left" aria-pressed={quiet} onClick={() => { setDeep(!deep); setTool(null); }}>
            {quiet ? <Minimize2 size={19} strokeWidth={1.7} aria-hidden="true" /> : <Maximize2 size={19} strokeWidth={1.7} aria-hidden="true" />}</IconButton>
        </div>}
        {tool === "activity" && running && <aside className="tool-pane" aria-label="Session activity">
          <IconButton className="close-tool" label="Close" side="left" onClick={() => setTool(null)}><X size={18} aria-hidden="true" /></IconButton>
          <SessionPanel live={live} />
        </aside>}
      </div>
    </AppShell>
  );
}

function lastOf(events: PubEvent[], type: string) {
  for (let i = events.length - 1; i >= 0; i--) if (events[i].type === type) return events[i];
  return null;
}

function Timer({ live, reload }: { live: Live; reload: () => Promise<void> }) {
  const now = useNow();
  const { session, events, connections } = live;
  const onBreak = session.status === "break";
  const breakEv = onBreak ? lastOf(events, "break_started") : null;
  const total = onBreak ? (Number(breakEv?.data.duration) || 5) * 60_000 : session.duration * 60_000;
  const left = now ? Math.max(0, Date.parse(session.endsAt) - now) : total;
  const pct = Math.min(1, Math.max(0, left / total));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Show the time left in the tab title so it's visible from other tabs.
  useEffect(() => {
    if (!now) return;
    document.title = `${clock(left)} · ${onBreak ? "Break" : session.task} · Bodi`;
    return () => { document.title = "Lock in · Bodi"; };
  }, [now, left, onBreak, session.task]);
  const act = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name); setErr(null);
    try { await fn(); await reload(); } catch (e) { setErr(e instanceof ApiError ? "That didn’t go through. Let’s try again." : "You look offline. Try again."); }
    finally { setBusy(null); }
  };
  const endsLabel = new Date(session.endsAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const takeBreak = (minutes: number) => act("break", () => controls.break(connections, minutes));
  return (
    <section className="timer-card" aria-label="Focus timer">
      <p className="status-line" data-status={session.status}>{onBreak ? "Break" : "Focusing on"}</p>
      <h1>{onBreak ? "Go look at something further away than your screen." : session.task}</h1>
      <FocusTimer time={clock(left)} done={1 - pct} />
      <p className="ends-at">{left === 0 && now ? "Wrapping up…" : onBreak ? `Back to it at ${endsLabel}` : `Until ${endsLabel}`}</p>
      <div className="timer-actions">
        {onBreak
          ? <Button variant="primary" size="lg" disabled={!!busy} busy={busy === "resume"} onClick={() => act("resume", () => controls.start(connections, session.task, Math.max(5, session.duration)))}>{busy === "resume" ? "Starting" : "Back to it"}</Button>
          : <Menu trigger={(p) => <Button size="lg" disabled={!!busy} busy={busy === "break"} {...p}>{busy !== "break" && <Coffee size={18} strokeWidth={1.7} aria-hidden="true" />}Take a break</Button>}>
            {(close) => [5, 10].map((m) => <button key={m} type="button" role="menuitem" onClick={() => { close(); void takeBreak(m); }}>{m} minutes</button>)}
          </Menu>}
        <Button variant="ghost" size="lg" disabled={!!busy} busy={busy === "stop"} aria-live="polite" onClick={() => act("stop", () => controls.stop(session))}>{busy === "stop" ? "Ending" : "End session"}</Button>
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      <p className="note">{chromeOnline(connections) ? "Chrome is keeping you on task." : <Link className="link" href="/account#devices">Connect Chrome to block distractions</Link>}</p>
    </section>
  );
}

function StartPanel({ owner, live, reload }: { owner: string; live: Live; reload: () => Promise<void> }) {
  const { session, connections } = live;
  const now = useNow();
  const justDone = session.status === "completed" && !!now && now - Date.parse(session.endsAt) < 30 * 60_000 && session.task !== "Getting started";
  const { plans, save } = usePlans(owner);
  const selected = useSearchParams().get("plan");
  const plan = plans.find(p => p.id === selected && p.task === session.task);
  const next = plans.find(p => !p.done && p.id !== selected);
  const [failed, setFailed] = useState(false);
  const [again, setAgain] = useState(false);
  const [sharing, setSharing] = useState(false);
  const queued = useLaunchTime();
  const pending = queued && now - queued < 45000;
  const review = !pending && (justDone || plan);
  return (
    <section className="lock-start" data-review={!!review || undefined}>
      {review ? (
        <div className="recap">
          <Image src="/bodi/mood/mood-proud-256.webp" width={120} height={120} alt="" />
          <h1>{justDone ? `That’s ${minutesLabel(session.duration)} done.` : "Session ended."}</h1>
          <p className="lede">{justDone ? session.task : "You can pick it up again whenever you like."}</p>
          <div className="recap-actions">
            {plan && !plan.done && <Button variant="primary" onClick={() => {
              setFailed(!save(plans.map(p => p.id === plan.id ? { ...p, done:true, doneAt:new Date().toISOString() } : p)));
            }}>Mark task complete</Button>}
            {next && <ButtonLink href={`/dashboard?plan=${next.id}`}>Next task, {next.minutes} min</ButtonLink>}
            <ButtonLink href="/progress">See progress</ButtonLink>
            {justDone && !sharing && <Button variant="ghost" onClick={() => setSharing(true)}>Share it</Button>}
          </div>
          {plan?.done && <p className="start-hint" role="status">Task complete. That’s one less thing to think about.</p>}
          {sharing && <ShareDone task={session.task} minutes={session.duration} onClose={() => setSharing(false)} />}
          {failed && <p className="form-error" role="alert">That didn’t save to your planner. Check your browser’s storage settings.</p>}
        </div>
      ) : (
        <h1 className="sr-only">Set your focus timer</h1>
      )}
      <StartForm preview={!review} key={String(again)} initial={again ? { task:session.task, minutes:session.duration } : undefined} conns={connections} onStarted={reload} idPrefix="lock" />
      {review && <button type="button" className="link" onClick={() => setAgain(!again)}>{again ? "Clear task" : "Use the same task again"}</button>}
      <DeviceChips conns={connections} />
    </section>
  );
}

/** The card for the block that just ended, with its measured focus when Chrome was there to see it. */
function ShareDone({ task, minutes, onClose }: { task: string; minutes: number; onClose: () => void }) {
  const [shared, setShared] = useState<Shared | null>(null);
  useEffect(() => {
    let stop = false;
    api<{ blocks: FocusBlock[]; stats: Stats }>(`/api/history?tz=${new Date().getTimezoneOffset()}`).then(({ blocks, stats }) => {
      const b = blocks.find((x) => x.task === task && x.outcome === "completed");
      if (!stop) setShared({ task, minutes: b?.focusMinutes || minutes, percent: b?.focusPercent ?? null, streak: stats.streakDays });
    }, () => { if (!stop) setShared({ task, minutes, percent: null, streak: 0 }); });
    return () => { stop = true; };
  }, [task, minutes]);
  return shared ? <ShareCard shared={shared} onClose={onClose} /> : null;
}

/** What's happened this session, in plain words. */
function SessionPanel({ live }: { live: Live }) {
  const since = Date.parse(live.session.startedAt) - 1000;
  const mine = live.events.filter((e) => Date.parse(e.occurredAt) >= since);
  const count = (t: string) => mine.filter((e) => e.type === t).length;
  const items = mine.map((e) => ({ e, text: friendly(e) })).filter((x): x is { e: PubEvent; text: string } => !!x.text).slice(-8).reverse();
  return (
    <section>
      <h2>This session</h2>
      <SessionFocus sessionKey={`${live.session.id}:${live.session.startedAt}`} />
      <p className="mini-stats">
        <span><b>{count("browser_distraction")}</b> tab {count("browser_distraction") === 1 ? "drift" : "drifts"}</span>
        <span><b>{count("break_started")}</b> {count("break_started") === 1 ? "break" : "breaks"}</span>
      </p>
      {items.length > 0 && (
        <ul className="activity">
          {items.map(({ e, text }) => <li key={e.eventId}><time>{new Date(e.occurredAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</time><span>{text}</span></li>)}
        </ul>
      )}
    </section>
  );
}

/** Measured working, distracted, idle and away time so far (needs the Chrome extension). */
function SessionFocus({ sessionKey }: { sessionKey: string }) {
  const block = useCurrentBlock(sessionKey);
  if (!block?.activity) return <p className="start-hint">Bodi measures how much of this session you’re actually working once Chrome is connected. Check back in a minute.</p>;
  return <FocusBreakdown activity={block.activity} focusPercent={block.focusPercent} title="focused so far" />;
}

function friendly(e: PubEvent): string | null {
  const d = e.data as Record<string, unknown>;
  switch (e.type) {
    case "session_started": return `Started ${d.duration} minutes`;
    case "break_started": return `Took a ${d.duration ?? 5} min break`;
    case "break_ended": return "Back from the break";
    case "browser_distraction": return `Drifted to ${d.domain}`;
    case "user_refocused": return "Back on task";
    case "session_completed": return "Session complete";
    case "session_stopped": return "Session ended";
    case "agent_reply": return "Bodi finished a request";
    default: return null;
  }
}
