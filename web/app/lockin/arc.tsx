"use client";
import { Lantern } from "../scenery";

/** Where a share of the way along sits, as percentages of the box. The curve below is drawn from the same sum. */
const spot = (t: number) => ({ left: `${t * 100}%`, top: `${(1 - 4 * t * (1 - t)) * 100}%` });
export const SHORTEST = 5, LONGEST = 90;
const share = (m: number) => Math.min(1, Math.max(0, (m - SHORTEST) / (LONGEST - SHORTEST)));

/** The lantern's way across the sky. While you choose, it's a slider for the length; once you start, it crosses by itself. */
export function Arc({ at, minutes, onMinutes, drifts = [] }: { /** 0 to 1, how much has passed. */ at?: number; minutes?: number; onMinutes?: (m: number) => void; /** When you drifted off, 0 to 1. */ drifts?: number[] }) {
  const t = at ?? share(minutes ?? 25);
  return (
    <div className="arc" data-set={!!onMinutes || undefined}>
      <div className="arc-in">
        {[false, true].map((full) => <svg key={String(full)} viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true" data-full={full || undefined} style={full ? { clipPath: `inset(-20px ${(1 - t) * 100}% -20px -20px)` } : undefined}><path d="M0 300Q500 -300 1000 300" /></svg>)}
        {onMinutes && [15, 25, 45, 60, 90].map((m) => <span key={m} className="arc-tick" data-on={m === minutes || undefined} style={spot(share(m))} aria-hidden="true">{m}</span>)}
        {drifts.map((d, i) => <span key={i} className="arc-drift" style={spot(d)} aria-hidden="true" />)}
        <span className="arc-lantern" style={spot(t)}><Lantern /></span>
      </div>
      {onMinutes && <input type="range" aria-label="How long" min={SHORTEST} max={LONGEST} step={5} value={minutes} aria-valuetext={`${minutes} minutes`} onChange={(e) => onMinutes(Number(e.target.value))} />}
    </div>
  );
}
