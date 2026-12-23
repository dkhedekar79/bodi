// Reads your calendars. Google Calendar (and Apple, Outlook) through a calendar's private iCal link; Notion through its API.
// Read only, straight from this browser: links, tokens and events never go to Bodi's server.
import ICAL from './ical.min.js';

const DAY = 86400000, MAX_BYTES = 15e6, MAX_STEPS = 20000;
export const NOTION_VERSION = '2026-03-11';
export class CalendarError extends Error {}
const clip = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

/** The address to fetch, or an error that says what to paste instead. */
export function calendarUrl(value) {
  let u;
  try { u = new URL(String(value || '').trim().replace(/^webcals?:/i, 'https:')); } catch { throw new CalendarError("That isn't a link. Copy the whole address, starting with https."); }
  const local = u.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
  if ((u.protocol !== 'https:' && !local) || u.username || u.password) throw new CalendarError('The link needs to start with https.');
  if (u.hostname === 'calendar.google.com' && !u.pathname.startsWith('/calendar/ical/')) throw new CalendarError('That link opens the calendar page. Copy the one under "Secret address in iCal format".');
  return u.href;
}

const CALL = /https:\/\/(?:meet\.google\.com\/[a-z-]{6,}|(?:[\w-]+\.)?zoom\.us\/j\/[^\s<>"\\]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s<>"\\]+|teams\.live\.com\/meet\/[^\s<>"\\]+)/i;

/** Every event between two times, with repeats written out. */
export function readIcs(text, from, to) {
  if (!/^\s*BEGIN:VCALENDAR/i.test(String(text).replace(/^\uFEFF/, ''))) throw new CalendarError("That link didn't give me a calendar. Check it's the iCal one.");
  let root;
  try { root = new ICAL.Component(ICAL.parse(String(text).replace(/^\uFEFF/, ''))); } catch { throw new CalendarError("I couldn't read that calendar."); }
  if (root.name !== 'vcalendar') throw new CalendarError("I couldn't read that calendar.");
  const name = clip(root.getFirstPropertyValue('x-wr-calname'), 60);
  const items = [];
  const add = (ev, start, end) => {
    const c = ev.component, s = start.toJSDate().getTime();
    let e = end ? end.toJSDate().getTime() : s;
    if (start.isDate && e <= s) e = s + DAY;
    if (!(e > from && s < to) && !(s === e && s >= from && s < to)) return;
    if (String(c.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED') return;
    // Google names your main calendar after your address, which is how an invitation you turned down is recognised.
    if (c.getAllProperties('attendee').some((a) => a.getParameter('partstat') === 'DECLINED' && name && String(a.getFirstValue()).toLowerCase() === `mailto:${name.toLowerCase()}`)) return;
    items.push({ id: `${clip(ev.uid, 200)}@${s}`, title: clip(ev.summary, 120) || 'Busy', start: s, end: e, allDay: !!start.isDate,
      link: CALL.exec(`${ev.location || ''} ${ev.description || ''} ${c.getFirstPropertyValue('x-google-conference') || ''}`)?.[0] || '' });
  };
  const events = root.getAllSubcomponents('vevent');
  const alone = new Set(events.filter((c) => !c.hasProperty('recurrence-id')).map((c) => String(c.getFirstPropertyValue('uid'))));
  for (const c of events) {
    try {
      const ev = new ICAL.Event(c);
      // A changed repeat belongs to its series, unless the series itself isn't in this calendar.
      if (ev.isRecurrenceException() && alone.has(ev.uid)) continue;
      if (!ev.isRecurring()) { add(ev, ev.startDate, ev.endDate); continue; }
      const it = ev.iterator();
      for (let n = 0, next; n < MAX_STEPS && (next = it.next()); n++) {
        const d = ev.getOccurrenceDetails(next);
        add(d.item, d.startDate, d.endDate);
        if (next.toJSDate().getTime() > to + 31 * DAY) break; // a moved repeat can land up to a month early
      }
    } catch { /* one broken event doesn't hide the rest */ }
  }
  const seen = new Set();
  return { name, items: items.filter((x) => !seen.has(x.id) && seen.add(x.id)).sort((a, b) => a.start - b.start).slice(0, 400) };
}

export async function fetchIcs(url, from, to) {
  let res;
  try { res = await fetch(url, { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20000) }); } catch { throw new CalendarError("I couldn't reach that calendar."); }
  if (!res.ok) throw new CalendarError(res.status === 404 || res.status === 403 ? "That link doesn't work any more. Copy the secret address again." : `The calendar answered with an error (${res.status}).`);
  if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new CalendarError('That calendar is too big for me.');
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new CalendarError('That calendar is too big for me.');
  return readIcs(text, from, to);
}

// ---------- Notion ----------
const plain = (rich) => clip((Array.isArray(rich) ? rich : []).map((t) => t.plain_text || '').join(''), 120);
/** Which columns hold the date, and which say a task is finished. null if there is no date to plan by. */
export function notionColumns(properties = {}) {
  const all = Object.entries(properties).map(([key, p]) => ({ key, ...p }));
  const dates = all.filter((p) => p.type === 'date');
  const date = dates.find((p) => /due|deadline|when|do date|scheduled/i.test(p.key)) || dates.find((p) => /date|time/i.test(p.key)) || dates[0];
  if (!date) return null;
  const status = all.find((p) => p.type === 'status');
  const complete = (status?.status?.groups || []).find((g) => /complete|done/i.test(g.name));
  return { date: date.key, box: all.find((p) => p.type === 'checkbox' && /done|complete|finished/i.test(p.key))?.key,
    status: status?.key, done: (status?.status?.options || []).filter((o) => complete?.option_ids?.includes(o.id) || /^(done|complete|completed)$/i.test(o.name)).map((o) => o.name) };
}
export function notionItem(page, cols) {
  const p = page.properties || {}, date = p[cols.date]?.date;
  if (!date?.start || page.in_trash || page.archived) return null;
  if ((cols.box && p[cols.box]?.checkbox) || cols.done.includes(p[cols.status]?.status?.name)) return null;
  const allDay = !date.start.includes('T');
  const at = (v) => (v.includes('T') ? Date.parse(v) : new Date(v + 'T00:00:00').getTime());
  const start = at(date.start);
  if (!Number.isFinite(start)) return null;
  const title = plain(Object.values(p).find((x) => x.type === 'title')?.title) || 'Untitled';
  const end = date.end ? at(date.end) + (allDay ? DAY : 0) : start + (allDay ? DAY : 60 * 60000); // no end time: call it an hour
  return { id: `${page.id}@${start}`, title, start, end, allDay, link: '' };
}
export async function fetchNotion(token, from, to, base = 'https://api.notion.com') {
  const call = async (path, body) => {
    let res;
    try {
      res = await fetch(`${base}/v1${path}`, { method: 'POST', credentials: 'omit', signal: AbortSignal.timeout(20000), body: JSON.stringify(body),
        headers: { authorization: `Bearer ${token}`, 'notion-version': NOTION_VERSION, 'content-type': 'application/json' } });
    } catch { throw new CalendarError("I couldn't reach Notion."); }
    if (res.status === 401) throw new CalendarError("Notion didn't accept that token. Copy it again.");
    if (!res.ok) throw new CalendarError(`Notion answered with an error (${res.status}).`);
    return res.json();
  };
  const found = (await call('/search', { filter: { property: 'object', value: 'data_source' }, page_size: 50 })).results || [];
  const sources = found.map((d) => ({ id: d.id, cols: notionColumns(d.properties) })).filter((d) => d.cols).slice(0, 10);
  if (!sources.length) throw new CalendarError(found.length ? 'None of the databases you shared has a date column.' : "I can't see any databases yet. In Notion, open the database, then ••• > Connections, and add your connection.");
  const day = (t) => new Date(t).toISOString().slice(0, 10), items = [];
  for (const { id, cols } of sources) {
    const r = await call(`/data_sources/${encodeURIComponent(id)}/query`, { page_size: 100,
      filter: { and: [{ property: cols.date, date: { on_or_after: day(from) } }, { property: cols.date, date: { on_or_before: day(to) } }] } });
    for (const page of r.results || []) { const x = notionItem(page, cols); if (x) items.push(x); }
  }
  return { name: 'Notion', items: items.filter((x) => x.end > from && x.start < to).sort((a, b) => a.start - b.start) };
}
