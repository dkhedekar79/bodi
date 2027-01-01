"use client";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { usePlans } from "../planner/plans";
import { Activity, Coffee, Maximize2, Minimize2, X } from "../icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "../app-shell";
import { chromeOnline, clock, controls, minutesLabel, useLaunchTime, useLive, useNow, type FocusBlock, type Live, type Stats } from "../app-client";
import { api, ApiError, type PubEvent } from "../lib-client";
import { ShareCard, type Shared } from "../share-card";
import { Scenery } from "../scenery";
import { isFocusTask } from "@/lib/worth-focus";
import { ideas } from "@/lib/home";
import { useStart } from "../use-start";
import { useStats } from "../use-stats";
import { Arc } from "./arc";
import "./lockin.css";
import { Button, ButtonLink, IconButton, Menu, Segmented, Skeleton } from "../ui";
import StartForm, { MinutesInput } from "../start-form";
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
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setTool(null); setDeep(false); }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  if (!me || !live) return <AppShell me={me} active="lockin"><div className="lock" role="status"><Scenery hour="night" /><span className="sr-only">Getting your session…</span><Skeleton shape="block" width="min(420px,80%)" height={150} /></div></AppShell>;
  return (
    <AppShell me={me} active="lockin" bare={quiet}>
      <div className="lock" data-running={running || undefined} data-quiet={quiet} data-awake={awake}>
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
  // A stopwatch has no end to fly to: the lantern sets off briskly and slows, always still on its way.
  const up = session.stopwatch && !onBreak;
  const focused = up ? Math.max(0, now ? now - Date.parse(session.startedAt) : 0) : 0;
  const along = (ms: number) => 1 - Math.exp(-ms / (40 * 60_000));
  const left = now ? Math.max(0, Date.parse(session.endsAt) - now) : total;
  const gone = up ? along(focused) : 1 - Math.min(1, Math.max(0, left / total));
  const time = up ? focused : left;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Show the time left in the tab title so it's visible from other tabs.
  useEffect(() => {
    if (!now) return;
    document.title = `${clock(time)} · ${onBreak ? "Break" : session.task} · Bodi`;
    return () => { document.title = "Lock in · Bodi"; };
  }, [now, time, onBreak, session.task]);
  const act = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name); setErr(null);
    try { await fn(); await reload(); } catch (e) { setErr(e instanceof ApiError ? "That didn’t go through. Let’s try again." : "You look offline. Try again."); }
    finally { setBusy(null); }
  };
  const endsLabel = new Date(session.endsAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const takeBreak = (minutes: number) => act("break", () => controls.break(connections, minutes));
  const began = up ? Date.parse(session.startedAt) : Date.parse(session.endsAt) - total;
  const drifts = onBreak ? [] : events.filter((e) => e.type === "browser_distraction").map((e) => { const ms = Date.parse(e.occurredAt) - began; return up ? along(ms) : ms / total; }).filter((t) => t > 0 && t < 1);
  return (
    <section className="flight" aria-label="Focus timer">
      <Scenery hour={onBreak ? "dusk" : "dawn"} sun={onBreak ? 0 : Math.max(.001, gone)} />
      <Arc at={gone} drifts={drifts} />
      <div className="flight-in">
        <p className="flight-task">{onBreak ? "Break. Go and look at something far away." : session.task}</p>
        <strong className="flight-time" data-long={time >= 3_600_000 || undefined} role="timer" aria-live="off">{clock(time)}</strong>
        <p className="ends-at">{up ? "Counting up. End it when you’re done." : left === 0 && now ? "Wrapping up…" : onBreak ? `Back to it at ${endsLabel}` : `Until ${endsLabel}`}</p>
      </div>
      <h1 className="sr-only">{onBreak ? "On a break" : `Focusing on ${session.task}`}</h1>
      <div className="flight-foot">
        <div className="flight-dock glass">
          {onBreak
            ? <Button variant="primary" size="lg" disabled={!!busy} busy={busy === "resume"} onClick={() => act("resume", () => controls.start(connections, session.task, Math.max(5, session.duration), session.stopwatch))}>{busy === "resume" ? "Starting" : "Back to it"}</Button>
            : <Menu side="top" trigger={(p) => <Button size="lg" disabled={!!busy} busy={busy === "break"} {...p}>{busy !== "break" && <Coffee size={18} strokeWidth={1.7} aria-hidden="true" />}Take a break</Button>}>
              {(close) => [5, 10].map((m) => <button key={m} type="button" role="menuitem" onClick={() => { close(); void takeBreak(m); }}>{m} minutes</button>)}
            </Menu>}
          <Button variant="ghost" size="lg" disabled={!!busy} busy={busy === "stop"} aria-live="polite" onClick={() => act("stop", () => controls.stop(session))}>{busy === "stop" ? "Ending" : session.stopwatch ? "Finish session" : "End session"}</Button>
        </div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <p className="note">{chromeOnline(connections) ? (drifts.length ? `Chrome is keeping you on task. ${drifts.length} ${drifts.length === 1 ? "drift" : "drifts"} so far.` : "Chrome is keeping you on task.") : <Link className="link" href="/account#devices">Connect Chrome to block distractions</Link>}</p>
      </div>
    </section>
  );
}

function StartPanel({ owner, live, reload }: { owner: string; live: Live; reload: () => Promise<void> }) {
  const { session, connections } = live;
  const now = useNow();
  const justDone = session.status === "completed" && !!now && now - Date.parse(session.endsAt) < 30 * 60_000 && session.task !== "Getting started";
  const { plans, save, ready } = usePlans(owner);
  const history = useStats(session.status);
  const selected = useSearchParams().get("plan");
  const plan = plans.find(p => p.id === selected && p.task === session.task);
  const [failed, setFailed] = useState(false);
  const [sharing, setSharing] = useState(false);
  const queued = useLaunchTime();
  const pending = queued && now - queued < 45000;
  const review = !pending && (justDone || plan);
  const minute = Math.floor(now / 60_000) * 60_000;
  const next = useMemo(() => (minute && ready ? ideas(plans.filter((p) => isFocusTask(p.task)), history?.blocks ?? [], minute) : []).filter((x) => !review || x.task !== session.task).slice(0, review ? 2 : 3), [plans, history, minute, ready, review, session.task]);
  const s = useStart({ conns: connections, onStarted: reload });
  return (
    <section className="lock-start" data-review={!!review || undefined}>
      <Scenery hour={review ? "dawn" : "night"} />
      {review ? (
        <div className="recap">
          <Image src={justDone || plan?.done ? "/bodi/mood/mood-celebrate.webp" : "/bodi/mood/mood-encourage.webp"} width={190} height={190} alt="" priority />
          <h1>{justDone ? `That’s ${minutesLabel(session.duration)} done.` : "Session ended."}</h1>
          <p className="recap-task">{justDone || plan?.done ? session.task : "You can pick it up again whenever you like."}</p>
          <div className="recap-actions">
            {plan && !plan.done && <Button variant="primary" size="lg" onClick={() => {
              setFailed(!save(plans.map(p => p.id === plan.id ? { ...p, done:true, doneAt:new Date().toISOString() } : p)));
            }}>Mark task complete</Button>}
            {justDone && !sharing && <Button size="lg" onClick={() => setSharing(true)}>Share it</Button>}
            <ButtonLink size="lg" variant="ghost" href="/progress">See progress</ButtonLink>
          </div>
          {plan?.done && <p className="prompt-note" role="status">Task complete. That’s one less thing to think about.</p>}
          {sharing && <ShareDone task={session.task} minutes={session.duration} onClose={() => setSharing(false)} />}
          {failed && <p className="form-error" role="alert">That didn’t save to your planner. Check your browser’s storage settings.</p>}
        </div>
      ) : (
        <><h1 className="sr-only">Set your focus timer</h1>
        {s.mode === "stopwatch" ? <><Arc at={0} /><p className="flight-time">00:00</p></>
          : <><Arc minutes={s.minutes} onMinutes={s.setMinutes} /><p className="flight-time"><MinutesInput value={s.minutes} onChange={s.setMinutes} /><small>min</small></p></>}
        <Segmented label="How to keep time" value={s.mode} onChange={s.setMode} options={[{ id: "timer", label: "Timer" }, { id: "stopwatch", label: "Stopwatch" }]} />
        <p className="mode-note">{s.mode === "stopwatch" ? "Counts up from zero until you finish." : "Drag the lantern, or press the number and type, up to 90."}</p></>
      )}
      <StartForm s={s} conns={connections} id="lock" time={!!review} placeholder={review ? "Ready for another?" : undefined}
        chips={[...next, ...(review && !plan?.done ? [{ task: session.task, minutes: session.duration }] : [])]} />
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
    case "session_started": return d.stopwatch ? "Started the stopwatch" : `Started ${d.duration} minutes`;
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
