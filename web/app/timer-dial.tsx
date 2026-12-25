const C = 2 * Math.PI * 140;

export function TimerDial({ pct, status, time, caption }: {
  pct: number; status: string; time: string; caption: string;
}) {
  return (
    <div className="timer-ring" data-status={status}>
      <svg viewBox="0 0 300 300" aria-hidden="true">
        <circle cx="150" cy="150" r="126" fill="none" stroke="var(--line2)" strokeWidth="5" strokeDasharray="1 5.859" />
        <circle className="track" cx="150" cy="150" r="140" fill="none" strokeWidth="6" />
        <circle className="prog" cx="150" cy="150" r="140" fill="none" strokeWidth="6" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} />
        <circle className="beacon" cx="290" cy="150" r="7" fill="var(--ink)" style={{ rotate: `${360 * pct}deg` }}/>
      </svg>
      <div className="ring-center" role={status === "preview" ? undefined : "timer"} aria-live="off">
        <strong>{time}</strong>
        <span>{caption}</span>
      </div>
    </div>
  );
}
