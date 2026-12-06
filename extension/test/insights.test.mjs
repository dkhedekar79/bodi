import test from 'node:test';
import assert from 'node:assert/strict';
import { learnedNotes, weekly, recapLine, dueSchedule, nextSchedule, fmtMin } from '../lib/insights.js';
import { dayKey } from '../lib/core.js';

const MIN = 60000;
const NOW = new Date('2026-12-09T15:30:00').getTime(); // a Wednesday

test('fmtMin: minutes, then hours', () => {
  assert.equal(fmtMin(5 * MIN), '5 min');
  assert.equal(fmtMin(60 * MIN), '1h');
  assert.equal(fmtMin(95 * MIN), '1h 35m');
});

test('notes: best hour, drift hour and trap come from activity, each with a source', () => {
  const activity = { [dayKey(NOW)]: { sites: { 'youtube.com': { ms: 40 * MIN, cat: 'video' }, 'docs.google.com': { ms: 90 * MIN, cat: 'work' } }, hours: { 10: { ms: 60 * MIN, locked: 50 * MIN, off: 0 }, 21: { ms: 40 * MIN, locked: 0, off: 30 * MIN } } } };
  const n = learnedNotes({ activity, blocklist: [] }, NOW);
  const ids = n.map((x) => x.id);
  assert.deepEqual(ids, ['best-hour', 'drift-hour', 'trap']);
  assert.match(n[0].title, /10 AM/);
  assert.match(n[1].title, /9 PM/);
  assert.match(n[2].detail, /block list\?/);
  for (const x of n) assert.ok(x.source);
});

test('notes: a trap already on the block list says so', () => {
  const activity = { [dayKey(NOW)]: { sites: { 'www.reddit.com': { ms: 30 * MIN, cat: 'social' } }, hours: {} } };
  const n = learnedNotes({ activity, blocklist: ['reddit.com'] }, NOW);
  assert.equal(n[0].listed, true);
});

test('notes: finish rate and the length that sticks', () => {
  const r = (length, completed, drifts = 0) => ({ length, completed, drifts, endedAt: NOW });
  const n = learnedNotes({ recaps: [r(25, true), r(25, true), r(45, false, 2), r(45, true, 1)] }, NOW);
  const f = n.find((x) => x.id === 'finish-rate');
  assert.match(f.title, /3 of every 4/);
  assert.match(f.detail, /25-minute/);
});

test('notes: nothing to say with no data', () => {
  assert.deepEqual(learnedNotes({}, NOW), []);
});

test('weekly: win, pattern, change', () => {
  const stats = { [dayKey(NOW)]: { locked: 50 * MIN, finished: 2 } };
  const w = weekly({ stats, recaps: [] }, NOW);
  assert.match(w.win, /50 min locked in over 2 finished blocks/);
  assert.ok(w.pattern && w.change);
  assert.match(weekly({}, NOW).win, /No blocks yet/);
});

test('recap line fits what happened', () => {
  assert.match(recapLine({ completed: true, drifts: 0 }), /clean block/);
  assert.match(recapLine({ completed: true, drifts: 3 }), /3 drifts/);
  assert.match(recapLine({ completed: false, focusMs: 2 * MIN }), /shorter/);
});

test('schedules: fire once inside the window on the right days', () => {
  const s = [{ id: 'a', on: true, days: [3], time: '15:25', length: 45, task: 'thesis' }];
  assert.equal(dueSchedule(s, NOW, {}).id, 'a');
  assert.equal(dueSchedule(s, NOW, { a: dayKey(NOW) }), null, 'already fired today');
  assert.equal(dueSchedule([{ ...s[0], days: [4] }], NOW, {}), null, 'wrong day');
  assert.equal(dueSchedule([{ ...s[0], time: '15:00' }], NOW, {}), null, 'window passed');
  assert.equal(dueSchedule([{ ...s[0], on: false }], NOW, {}), null, 'switched off');
});

test('next schedule: soonest start across schedules', () => {
  const n = nextSchedule([{ id: 'a', days: [4], time: '09:00' }, { id: 'b', days: [3], time: '18:00' }], NOW);
  assert.equal(n.s.id, 'b');
  assert.equal(nextSchedule([], NOW), null);
});
