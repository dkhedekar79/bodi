// A stopwatch session counts up until you end it. It lives in the same session row as a timer, without a column of its own, so it
// needs no database change. Timers are at most 90 minutes, so while it runs its far-off end gives it away. At any other moment its
// start is moved back by MARK, and the gap between start and end, less MARK, is the time focused so far.
import type { SessionRow } from "./db";

const MIN = 60_000;
/** A stopwatch nobody ends stops here, so one left on overnight doesn't count as focus. */
export const STOPWATCH_MAX_MIN = 240;
/** What the row and its events carry as a length, since the database takes 1 to 90. */
export const STOPWATCH_DURATION = 90;
const CAP = STOPWATCH_MAX_MIN * MIN, MARK = 3650 * 86400_000;

type Row = Pick<SessionRow, "status" | "duration" | "started_at" | "ends_at">;
const iso = (ms: number) => new Date(ms).toISOString();
const span = (s: Row) => Date.parse(s.ends_at) - Date.parse(s.started_at);
const running = (s: Row) => s.status === "active";

export const isStopwatch = (s: Row) => (running(s) ? span(s) > (STOPWATCH_DURATION + 1) * MIN : span(s) >= MARK);
/** Focused milliseconds so far, breaks left out. */
export const elapsedOf = (s: Row, now: number) => Math.max(0, Math.min(CAP, running(s) ? now - Date.parse(s.started_at) : span(s) - MARK));

/** Starts it, or carries on from `elapsed` after a break. */
export const startStopwatch = (now: number, elapsed = 0) => {
  const from = now - Math.min(Math.max(0, elapsed), CAP);
  return { duration: STOPWATCH_DURATION, status: "active" as const, started_at: iso(from), ends_at: iso(from + CAP) };
};
export const breakStopwatch = (s: Row, now: number, minutes: number) => {
  const end = now + minutes * MIN;
  return { status: "break" as const, started_at: iso(end - elapsedOf(s, now) - MARK), ends_at: iso(end) };
};
/** Ending a stopwatch is finishing it, unless it was over before it began. */
export const finishStopwatch = (s: Row, now: number, end = now) => {
  const elapsed = elapsedOf(s, now);
  return {
    status: elapsed >= MIN ? "completed" as const : "stopped" as const, duration: Math.min(STOPWATCH_DURATION, Math.max(1, Math.round(elapsed / MIN))),
    started_at: iso(end - elapsed - MARK), ends_at: iso(end),
  };
};

/** The times and length as people should see them. */
export function timesOf(s: Row) {
  const stopwatch = isStopwatch(s);
  if (!stopwatch || running(s)) return { duration: s.duration, startedAt: s.started_at, endsAt: s.ends_at, stopwatch };
  const elapsed = span(s) - MARK;
  return { duration: s.status === "break" ? s.duration : Math.max(1, Math.round(elapsed / MIN)), startedAt: iso(Date.parse(s.ends_at) - elapsed), endsAt: s.ends_at, stopwatch };
}
