import test from 'node:test';
import assert from 'node:assert/strict';
import { kindFromTitle, withKinds, workWindows, dueWork, dueNudge, nudgeFor, pruneFired, onNow } from '../lib/agenda.js';
import { readIcs, calendarUrl, notionColumns, notionItem, fetchNotion } from '../lib/calendar.js';
import { focusQuality } from '../lib/core.js';

const MIN = 60000, H = 60 * MIN, T = new Date(2026, 11, 28, 14, 0).getTime(); // a Monday, 2 PM here
const ev = (title, start, mins, extra = {}) => ({ id: title, title, start: T + start * MIN, end: T + (start + mins) * MIN, allDay: false, link: '', from: 'ical', ...extra });

test('titles are sorted into work, meetings, breaks and activities', () => {
  const want = { work: ['Chem revision', 'Study for finals', 'History essay', 'Deep work', 'Maths homework', 'Exam prep', 'Physics exam revision'], meeting: ['Team meeting', 'Call with Sam', 'Biology lecture', 'Chemistry exam', 'Maths class'],
    break: ['Lunch', 'Study break', 'Coffee', 'Rest'], activity: ['Football', 'Gym', 'Workout', 'Piano lesson with Jo'.replace(' lesson', ''), 'Dentist'] };
  for (const [kind, titles] of Object.entries(want)) for (const t of titles) assert.equal(kindFromTitle(t), kind, t);
  for (const t of ['Thing', 'Sam', 'Lunch meeting', '']) assert.equal(kindFromTitle(t), null, t);
});
test('your own choice beats the rules, and the AI only fills gaps', () => {
  const items = [ev('Football', 0, 60), ev('Thing', 0, 60), ev('Other', 0, 60, { from: 'planner' })];
  const got = withKinds(items, { football: { kind: 'work', by: 'you' }, thing: { kind: 'activity', by: 'ai' } });
  assert.deepEqual(got.map((x) => x.kind), ['work', 'activity', 'work']);
  assert.equal(withKinds(items, { football: { kind: 'work', by: 'ai' } })[0].kind, 'activity');
});
test('an errand from the planner is never something to lock in for', () => {
  const kinds = withKinds(['Buy milk', 'Do the laundry', 'Fix the shopping page', 'Email Sam'].map((t) => ev(t, 0, 30, { from: 'planner' }))).map((x) => x.kind);
  assert.deepEqual(kinds, ['activity', 'activity', 'work', 'work']);
});
test('focus mode skips breaks and activities inside a study block', () => {
  const items = withKinds([ev('Study', 0, 180), ev('Lunch', 60, 30), ev('Gym', 170, 60)]);
  assert.deepEqual(workWindows(items).map((w) => [(w.start - T) / MIN, (w.end - T) / MIN]), [[0, 60], [90, 170]]);
  assert.equal(dueWork(items, T + 70 * MIN), null);
  assert.equal(dueWork(items, T + 95 * MIN).item.title, 'Study');
  assert.equal(dueWork(items, T + 95 * MIN, { Study: { skipped: true } }), null);
  assert.equal(dueWork(items, T - MIN), null);
  assert.equal(workWindows(withKinds([ev('Football', 0, 60), ev('Lunch', 0, 60), ev('Team meeting', 0, 60), ev('Thing', 0, 60), ev('Study', 0, 0), ev('Study', 0, 60, { allDay: true })])).length, 0);
});
test('a nudge comes once, inside the lead time, and fits what is coming', () => {
  const items = withKinds([ev('Chem revision', 5, 60), ev('Holiday study', 3, 60, { allDay: true })]);
  assert.equal(dueNudge(items, T - MIN, 5), null);
  const x = dueNudge(items, T, 5); assert.equal(x.title, 'Chem revision');
  assert.equal(dueNudge(items, T, 5, { [x.id]: { nudged: true } }), null);
  assert.equal(dueNudge(items, T, 0), null);
  assert.equal(nudgeFor(x, T).text, 'Chem revision is coming up in 5 min. Want me to set it up?');
  assert.deepEqual(nudgeFor(x, T).buttons.map((b) => b.id), ['cal-setup', 'dismiss', 'cal-skip']);
  assert.match(nudgeFor({ ...x, kind: 'break', title: 'Lunch' }, T).text, /^Break in 5 min: Lunch/);
  assert.equal(nudgeFor({ ...x, kind: 'meeting', link: 'https://meet.google.com/abc-defg-hij' }, T).buttons[0].id, 'cal-join');
  assert.deepEqual(Object.keys(pruneFired({ a: { at: T }, b: { at: T - 72 * H } }, T)), ['a']);
});

const ics = (body, name = 'me@example.com') => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:${name}\r\nBEGIN:VTIMEZONE\r\nTZID:America/New_York\r\nBEGIN:DAYLIGHT\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400\r\nTZNAME:EDT\r\nDTSTART:19700308T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU\r\nEND:DAYLIGHT\r\nBEGIN:STANDARD\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500\r\nTZNAME:EST\r\nDTSTART:19701101T020000\r\nRRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n${body.trim().replace(/\n/g, '\r\n')}\r\nEND:VCALENDAR\r\n`;
const vevent = (uid, lines) => `BEGIN:VEVENT\nUID:${uid}\n${lines}\nEND:VEVENT\n`;
const from = Date.UTC(2026, 11, 21), to = Date.UTC(2026, 11, 28);

test('repeating events: time zones, a moved one, a removed one, a cancelled one', () => {
  const { name, items } = readIcs(ics(
    vevent('a', 'SUMMARY:Chem revision\nDTSTART;TZID=America/New_York:20240902T170000\nDTEND;TZID=America/New_York:20240902T180000\nRRULE:FREQ=DAILY\nEXDATE;TZID=America/New_York:20261223T170000')
    + vevent('a', 'SUMMARY:Chem revision (moved)\nRECURRENCE-ID;TZID=America/New_York:20261224T170000\nDTSTART;TZID=America/New_York:20261224T200000\nDTEND;TZID=America/New_York:20261224T210000')
    + vevent('a', 'SUMMARY:Chem revision\nSTATUS:CANCELLED\nRECURRENCE-ID;TZID=America/New_York:20261225T170000\nDTSTART;TZID=America/New_York:20261225T170000\nDTEND;TZID=America/New_York:20261225T180000')), from, to);
  assert.equal(name, 'me@example.com');
  assert.deepEqual(items.map((x) => new Date(x.start).toISOString().slice(5, 16)), ['12-21T22:00', '12-22T22:00', '12-25T01:00', '12-26T22:00', '12-27T22:00']);
  assert.equal(items[2].title, 'Chem revision (moved)');
  assert.equal(items[0].end - items[0].start, H);
});
test('all-day events, call links, and invitations you turned down', () => {
  const { items } = readIcs(ics(
    vevent('d', 'SUMMARY:Essay due\nDTSTART;VALUE=DATE:20261223\nDTEND;VALUE=DATE:20261224')
    + vevent('m', 'SUMMARY:Tutor\nDTSTART:20261223T150000Z\nDURATION:PT30M\nDESCRIPTION:Join https://meet.google.com/abc-defg-hij now\\nThanks')
    + vevent('n', 'SUMMARY:No thanks\nATTENDEE;PARTSTAT=DECLINED:mailto:me@example.com\nDTSTART:20261223T150000Z\nDTEND:20261223T160000Z')
    + vevent('o', 'SUMMARY:Old\nDTSTART:20200101T150000Z\nDTEND:20200101T160000Z')), from, to);
  assert.deepEqual(items.map((x) => x.title).sort(), ['Essay due', 'Tutor']);
  const [due, tutor] = ['Essay due', 'Tutor'].map((t) => items.find((x) => x.title === t));
  assert.equal(due.allDay, true); assert.equal(due.start, new Date(2026, 11, 23).getTime());
  assert.equal(tutor.link, 'https://meet.google.com/abc-defg-hij'); assert.equal(tutor.end - tutor.start, 30 * MIN);
});
test('a wrong link says what to do instead', () => {
  assert.throws(() => calendarUrl('hello'), /isn't a link/);
  assert.throws(() => calendarUrl('http://example.com/a.ics'), /https/);
  assert.throws(() => calendarUrl('https://calendar.google.com/calendar/u/0/r'), /Secret address/);
  assert.equal(calendarUrl('webcal://p1.icloud.com/x'), 'https://p1.icloud.com/x');
  assert.throws(() => readIcs('<!doctype html>', from, to), /didn't give me a calendar/);
});

test('Notion: finds the date column, skips finished tasks, reads dates and times', async () => {
  const properties = { Name: { type: 'title' }, Created: { type: 'date' }, Due: { type: 'date' }, Status: { type: 'status', status: { options: [{ id: '1', name: 'To do' }, { id: '2', name: 'Handed in' }], groups: [{ name: 'Complete', option_ids: ['2'] }] } } };
  const cols = notionColumns(properties);
  assert.equal(cols.date, 'Due'); assert.deepEqual(cols.done, ['Handed in']);
  assert.equal(notionColumns({ Name: { type: 'title' } }), null);
  const page = (id, start, status = 'To do', end = null) => ({ id, properties: { Name: { type: 'title', title: [{ plain_text: 'Essay ' + id }] }, Due: { type: 'date', date: { start, end } }, Status: { type: 'status', status: { name: status } } } });
  assert.equal(notionItem(page('x', '2026-12-23', 'Handed in'), cols), null);
  assert.equal(notionItem(page('x', '2026-12-23'), cols).start, new Date(2026, 11, 23).getTime());
  const calls = [], real = globalThis.fetch;
  globalThis.fetch = async (url, o) => { calls.push([url, o]); return new Response(JSON.stringify(String(url).endsWith('/search') ? { results: [{ id: 'ds1', properties }, { id: 'ds2', properties: {} }] } : { results: [page('a', '2026-12-23T15:00:00.000+00:00'), page('b', '2026-12-24')] })); };
  try {
    const { items } = await fetchNotion('ntn_x', from, to);
    assert.deepEqual(items.map((x) => [x.title, x.allDay]), [['Essay a', false], ['Essay b', true]]);
    assert.equal(items[0].end - items[0].start, H);
    assert.deepEqual(calls.map((c) => c[0]), ['https://api.notion.com/v1/search', 'https://api.notion.com/v1/data_sources/ds1/query']);
    assert.equal(calls[1][1].headers['notion-version'], '2026-03-11');
  } finally { globalThis.fetch = real; }
});
test('focus quality is the share of real work', () => {
  assert.equal(focusQuality({ working: 45 * MIN, idle: 10 * MIN, distracted: 5 * MIN }), 75);
  assert.equal(focusQuality({ working: 30000 }), null); assert.equal(focusQuality(null), null);
});
test('everything on right now is what ending a session turns off', () => {
  const now = 1e12, x = (id, start, end, more) => ({ id, start: now + start * MIN, end: now + end * MIN, ...more });
  const items = [x('on', -10, 60), x('twin', 0, 30, { kind: null }), x('over', -60, 0), x('later', 1, 60), x('day', -60, 600, { allDay: true })];
  assert.deepEqual(onNow(items, now).map((i) => i.id), ['on', 'twin']);
});
