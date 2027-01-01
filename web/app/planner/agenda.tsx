"use client";
import { useState } from "react";
import { Button, SwitchRow } from "../ui";
import type { Agenda, Kind, PlannerRequest } from "./calendar";

export type Ask = (request: PlannerRequest) => Promise<string | null>;
export const KINDS: Record<Kind, string> = { work: "Focused work", meeting: "Meeting", break: "Break", activity: "Activity" };
const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

const SOURCES = {
  google: {
    label: "Google Calendar", field: "Secret iCal address", placeholder: "https://calendar.google.com/calendar/ical/…",
    steps: <ol>
      <li>Open <a className="link" href="https://calendar.google.com/calendar/u/0/r/settings" target="_blank" rel="noreferrer">Google Calendar settings</a> on this computer.</li>
      <li>On the left, under “Settings for my calendars”, pick your calendar.</li>
      <li>Under “Integrate calendar”, copy the <strong>Secret address in iCal format</strong> and paste it here.</li>
    </ol>,
    note: "Notion Calendar shows your Google events, so this covers those too. Apple and Outlook iCal links also work. A school or work account may hide this address.",
  },
  notion: {
    label: "Notion tasks", field: "Notion token", placeholder: "ntn_…",
    steps: <ol>
      <li>Create a connection at <a className="link" href="https://www.notion.so/profile/integrations" target="_blank" rel="noreferrer">notion.so/profile/integrations</a> and copy its token. Read access is enough.</li>
      <li>In Notion, open each database you plan with, then ••• → Connections, and add it.</li>
      <li>Paste the token here. Bodi reads any database that has a date column.</li>
    </ol>,
    note: "This is for the Notion databases you see in Notion Calendar. Your ordinary events come in through Google Calendar.",
  },
} as const;

export function ConnectCalendar({ ask, first }: { ask: Ask; first: boolean }) {
  const [source, setSource] = useState<keyof typeof SOURCES | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = source && SOURCES[source];
  const pick = (next: typeof source) => { setSource(next === source ? null : next); setValue(""); setError(null); };
  return <div className="connect-cal">
    {first && <p>Bring your calendar in and Bodi will tell you when something’s coming up, offer to set it up, and ask if you want to lock in for the work ones.</p>}
    <div className="connect-pick">{(Object.keys(SOURCES) as (keyof typeof SOURCES)[]).map(k =>
      <button key={k} type="button" className={first && k === "google" && !source ? "btn-main" : "btn-quiet"} aria-expanded={source === k} onClick={() => pick(k)}>{first ? "Connect" : "Add"} {SOURCES[k].label}</button>)}</div>
    {s && <form onSubmit={async e => {
      e.preventDefault();
      setBusy(true); setError(null);
      const problem = await ask(source === "notion" ? { op: "notion", token: value.trim() } : { op: "link", url: value.trim() });
      setBusy(false);
      if (problem) setError(problem); else pick(null);
    }}>
      {s.steps}
      <div className="field"><label htmlFor="cal-secret">{s.field}</label>
        <input id="cal-secret" type="password" autoComplete="off" spellCheck={false} placeholder={s.placeholder} value={value} onChange={e => setValue(e.target.value)} required /></div>
      <button className="btn-main" disabled={busy || !value.trim()}>{busy ? "Reading it…" : "Connect"}</button>
      {error && <p className="form-error" role="alert">{error}</p>}
      <p className="start-hint">{s.note} It’s kept in this Chrome only and never sent to Bodi’s server. Bodi can read it, not change it.</p>
    </form>}
  </div>;
}

export function CalendarSettings({ agenda, ask }: { agenda: Agenda; ask: Ask }) {
  const { prefs } = agenda;
  return <div className="cal-settings">
      <ul>{agenda.calendars.map(c => <li key={c.id}><span>{c.name}{c.error ? <small className="cal-broken" role="alert">{c.error}</small> : <small>{c.type === "notion" ? "Notion" : "Calendar"}, read at {time(c.readAt)}</small>}</span>
        <Button variant="ghost" size="sm" onClick={() => void ask({ op: "remove", id: c.id })}>Remove</Button></li>)}</ul>
      <label className="setting-row"><span><b>Nudge me before something starts</b></span>
        <select className="select" value={prefs.lead} onChange={e => void ask({ op: "prefs", prefs: { lead: Number(e.target.value) } })}>
          {[0, 2, 5, 10, 15].map(n => <option key={n} value={n}>{n ? `${n} min before` : "Never"}</option>)}
        </select></label>
      <SwitchRow title="Start a session by itself for planned work" note="Off, Bodi only nudges you. On, he locks you in until it ends, but not for breaks, activities or meetings." checked={prefs.auto} onChange={e => void ask({ op: "prefs", prefs: { auto: e.target.checked } })} />
      <SwitchRow title="Let Bodi’s AI sort titles it can’t place" note="Sends the title, start time and length only." checked={prefs.ai} onChange={e => void ask({ op: "prefs", prefs: { ai: e.target.checked } })} />
      <ConnectCalendar ask={ask} first={false} />
  </div>;
}
