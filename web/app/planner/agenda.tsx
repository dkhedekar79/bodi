"use client";
import Link from "next/link";
import { useState } from "react";
import { minutesLabel } from "../app-client";
import type { Agenda, AgendaItem, Kind, PlannerRequest } from "./calendar";

type Ask = (request: PlannerRequest) => Promise<string | null>;
const KINDS: Record<Kind, string> = { work: "Focused work", meeting: "Meeting", break: "Break", activity: "Activity" };
const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
const dayOf = (start: number) => Math.max(midnight(start), midnight(Date.now())); // started earlier and still on: today

function dayName(day: number) {
  const days = Math.round((day - midnight(Date.now())) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Tomorrow" : new Date(day).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}

/** The week ahead: calendar events and timed tasks, and which of them turn focus mode on. */
export function AgendaList({ agenda, running, ask, onAdd }: { agenda: Agenda; running: boolean; ask: Ask; onAdd: (item: AgendaItem) => void }) {
  const [all, setAll] = useState(false);
  const days = new Map<number, AgendaItem[]>();
  for (const x of agenda.items) {
    const day = dayOf(x.start);
    days.set(day, [...(days.get(day) ?? []), x]);
  }
  const shown = [...days].sort(([a], [b]) => a - b).slice(0, all ? undefined : 2);
  if (!days.size) return <p className="start-hint">Nothing on for the next week.</p>;
  return <>
    {shown.map(([day, items]) => <div className="agenda-day" key={day}>
      <h3>{dayName(day)}</h3>
      <ul>{items.map(x => <li key={x.id} className="agenda-row" data-kind={x.kind ?? "unsure"}>
        <span className="agenda-time">{x.allDay ? "All day" : time(x.start)}</span>
        <div className="agenda-what">
          <strong>{x.title}</strong>
          <small>{x.allDay ? x.calendar : `${minutesLabel((x.end - x.start) / 60_000)} · ${x.calendar}`}
            {agenda.prefs.auto && x.focusMinutes > 0 && <> · <em>focus mode {x.focusMinutes < Math.round((x.end - x.start) / 60_000) ? `for ${minutesLabel(x.focusMinutes)}` : "on"}</em></>}</small>
        </div>
        {x.allDay ? <button type="button" className="btn-quiet" onClick={() => onAdd(x)}>Add to tasks</button> : <>
          {x.from === "schedule" ? <span className="agenda-time">Starts by itself</span> : <select aria-label={`What kind of thing is ${x.title}?`} value={x.kind ?? ""} onChange={e => void ask({ op: "kind", title: x.title, kind: e.target.value as Kind })}>
            {!x.kind && <option value="" disabled>Not sure</option>}
            {Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>}
          {!running && x.kind === "work" && <Link className="btn-quiet" href={`/dashboard?${new URLSearchParams({ task: x.title, minutes: String(Math.min(90, Math.max(1, Math.round((x.end - x.start) / 60_000)))) })}`}>Start now</Link>}
        </>}
      </li>)}</ul>
    </div>)}
    {days.size > 2 && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? "Show less" : "Show the whole week"}</button>}
  </>;
}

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
    {first && <p>Bring your calendar in and Bodi will tell you when something’s coming up, offer to set it up, and turn focus mode on for the work ones.</p>}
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
  const broken = agenda.calendars.filter(c => c.error);
  return <>
    {broken.map(c => <p key={c.id} role="alert" className="form-error">{c.name}: {c.error}</p>)}
    <details className="cal-settings"><summary>Calendars and nudges</summary>
      <ul>{agenda.calendars.map(c => <li key={c.id}><span>{c.name}<small>{c.type === "notion" ? "Notion" : "Calendar"} · read {time(c.readAt)}</small></span>
        <button type="button" className="btn-quiet" onClick={() => void ask({ op: "remove", id: c.id })}>Remove</button></li>)}</ul>
      <label><span>Nudge me before something starts</span>
        <select value={prefs.lead} onChange={e => void ask({ op: "prefs", prefs: { lead: Number(e.target.value) } })}>
          {[0, 2, 5, 10, 15].map(n => <option key={n} value={n}>{n ? `${n} min before` : "Never"}</option>)}
        </select></label>
      <label><span>Turn focus mode on during planned work<small>Breaks, activities and meetings don’t count.</small></span>
        <input type="checkbox" checked={prefs.auto} onChange={e => void ask({ op: "prefs", prefs: { auto: e.target.checked } })} /></label>
      <label><span>Let Bodi’s AI sort titles it can’t place<small>Sends the title, start time and length only.</small></span>
        <input type="checkbox" checked={prefs.ai} onChange={e => void ask({ op: "prefs", prefs: { ai: e.target.checked } })} /></label>
      <ConnectCalendar ask={ask} first={false} />
    </details>
  </>;
}
