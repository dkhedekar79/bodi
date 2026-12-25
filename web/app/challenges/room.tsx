"use client";
// A focus room: people in the group start a block together, on one countdown. Everyone keeps their own task private.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { RankedChallenge } from "@/lib/challenges";
import { clock, controls, markLaunchQueued, useLive, useNow } from "../app-client";
import { api, ApiError } from "../lib-client";
import { usePlans } from "../planner/plans";

const LENGTHS = [25, 45, 60, 90];

export function FocusRoom({ group, viewerId, refresh }: { group: RankedChallenge; viewerId: string; refresh: () => Promise<void> }) {
  const { live } = useLive(5000);
  const { plans } = usePlans(viewerId);
  const now = useNow();
  const router = useRouter();
  const [minutes, setMinutes] = useState(45);
  const [task, setTask] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { room } = group;
  const waited = useRef(""); // the room whose countdown this page has watched
  const started = useRef("");
  const running = live?.session.status === "active" || live?.session.status === "break";
  const untilStart = room && now ? Date.parse(room.startsAt) - now : 0;
  const left = room && now ? Math.round((Date.parse(room.endsAt) - now) / 60_000) : 0;
  const what = task.trim() || plans.find((p) => !p.done)?.task || "Focus block";

  const act = async (body: Record<string, unknown>) => {
    setBusy(true); setError(null);
    try { await api("/api/groups", { method: "POST", body }); await refresh(); }
    catch (e) {
      setError(e instanceof ApiError && e.code === "database_update_needed" ? "Focus rooms aren’t switched on yet." : e instanceof ApiError && e.status < 500 && e.status !== 429 ? e.message : "That didn’t go through. Try again.");
    } finally { setBusy(false); }
  };
  const begin = async (length: number) => {
    if (!room || !live) return;
    started.current = room.id;
    setBusy(true); setError(null);
    try {
      if (await controls.start(live.connections, what, Math.min(90, Math.max(1, length))) === "chrome") markLaunchQueued();
      router.push("/lockin");
    } catch { started.current = ""; setBusy(false); setError("Couldn’t start your timer. Press Start to try again."); }
  };

  useEffect(() => {
    if (!room?.joined || !now || !live) return;
    if (untilStart > 0) { waited.current = room.id; return; }
    // The countdown everyone is watching just ended. Someone already in a block keeps it.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (waited.current === room.id && started.current !== room.id && !running) void begin(room.minutes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.id, room?.joined, now, live, untilStart, running]);

  if (!room || left < 1) return (
    <section className="room" aria-labelledby="room-title">
      <div><h3 id="room-title">Start a block together</h3><p>Everyone who joins starts on the same countdown. What you’re each working on stays private.</p></div>
      <div className="room-start"><div className="seg-pick" role="group" aria-label="Block length">
        {LENGTHS.map((m) => <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} min</button>)}</div>
        <button type="button" className="btn-main" disabled={busy} onClick={() => void act({ action: "room", id: group.id, minutes })}>Open a room</button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
  const names = room.people.map((p) => (p.id === viewerId ? "you" : p.name || "someone")).join(", ");
  return (
    <section className="room" data-open="true" aria-labelledby="room-title">
      <div><h3 id="room-title">{untilStart > 0 ? `${room.minutes} minutes together, starting in ${clock(untilStart)}` : `A block is on, ${left} min left`}</h3>
        <p>{names ? `In the room: ${names}.` : "Nobody’s in yet."}{room.joined && untilStart > 0 && " Keep this page open and your timer starts by itself."}</p></div>
      {!running && <div className="room-start">
        {room.joined && <label className="room-task"><span className="sr-only">What will you work on?</span>
          <input className="task-input" value={task} maxLength={200} placeholder={`Working on: ${what}`} onChange={(e) => setTask(e.target.value)} /></label>}
        {!room.joined ? <button type="button" className="btn-main" disabled={busy} onClick={() => void act({ action: "room", id: group.id, minutes: room.minutes })}>Join the room</button>
          : <>{untilStart <= 0 && <button type="button" className="btn-main" disabled={busy} onClick={() => void begin(left)}>Start for the {left} min left</button>}
            <button type="button" className="btn-quiet" disabled={busy} onClick={() => void act({ action: "leave-room", id: room.id })}>Leave</button></>}
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
