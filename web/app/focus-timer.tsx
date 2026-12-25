/** The time, large and plain, sitting in the landscape. The thin line under it fills as the block goes by. */
export function FocusTimer({ time, done, idle }: { time: string; /** 0 to 1: how much of the block has passed. */ done?: number; /** Showing a length, not counting. */ idle?: boolean }) {
  return (
    <div className="focus-timer" data-idle={idle || undefined}>
      <strong role={idle ? undefined : "timer"} aria-live="off">{time}</strong>
      {done !== undefined && <span className="focus-line" aria-hidden="true"><i style={{ transform: `scaleX(${done})` }} /></span>}
    </div>
  );
}
