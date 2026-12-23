// What Bodi works out about you, from data he already keeps on this device. Plain math, no AI, no network.
// Used by the app's Memory page, the weekly three-liner, the end-of-block recap and scheduled blocks.
import { dayKey } from './core.js';

const MIN = 60000;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const fmtMin = (ms) => {
  const m = Math.round((ms || 0) / MIN);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
};
const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'AM' : 'PM'}`;
export { hourLabel };

export function lastDays(n, now = Date.now()) {
  const out = [];
  for (let i = 0; i < n; i++) { const d = new Date(now); d.setDate(d.getDate() - i); out.push(dayKey(d.getTime())); }
  return out;
}

function hoursOf(activity, keys) {
  const hours = Array.from({ length: 24 }, () => ({ ms: 0, locked: 0, off: 0 }));
  for (const k of keys) {
    const a = activity[k]; if (!a) continue;
    for (const [h, v] of Object.entries(a.hours || {})) { const x = hours[+h]; if (!x) continue; x.ms += v.ms || 0; x.locked += v.locked || 0; x.off += v.off || 0; }
  }
  return hours;
}
function sitesOf(activity, keys) {
  const sites = {};
  for (const k of keys) {
    const a = activity[k]; if (!a) continue;
    for (const [h, v] of Object.entries(a.sites || {})) { const e = sites[h] || (sites[h] = { ms: 0, cat: v.cat, evening: 0 }); e.ms += v.ms || 0; }
  }
  return sites;
}

/** Bodi's notes on you: [{ id, title, detail, source }]. Each says how he knows. */
export function learnedNotes({ activity = {}, stats = {}, recaps = [], blocklist = [] } = {}, now = Date.now()) {
  const keys = lastDays(30, now), out = [];
  const daysWithData = keys.filter((k) => activity[k]).length;
  const hours = hoursOf(activity, keys);

  const best = hours.map((h, i) => ({ i, v: h.locked })).sort((a, b) => b.v - a.v)[0];
  if (best && best.v >= 10 * MIN) out.push({ id: 'best-hour', kind: 'time', title: `You focus best around ${hourLabel(best.i)}.`, detail: `${fmtMin(best.v)} locked in during that hour, more than any other. Put the hard stuff there.`, source: `from ${daysWithData} ${daysWithData === 1 ? 'day' : 'days'} of tracking` });

  const drift = hours.map((h, i) => ({ i, v: h.off })).sort((a, b) => b.v - a.v)[0];
  if (drift && drift.v >= 10 * MIN) out.push({ id: 'drift-hour', kind: 'drift', title: `You drift most around ${hourLabel(drift.i)}.`, detail: `${fmtMin(drift.v)} off task in that hour. I'll check in a little before it.`, source: `from ${daysWithData} ${daysWithData === 1 ? 'day' : 'days'} of tracking` });

  const sites = sitesOf(activity, keys);
  const trap = Object.entries(sites).filter(([, v]) => ['video', 'social', 'games', 'shopping', 'news'].includes(v.cat)).sort((a, b) => b[1].ms - a[1].ms)[0];
  if (trap && trap[1].ms >= 15 * MIN) {
    const listed = blocklist.some((x) => trap[0] === x || trap[0].endsWith('.' + x) || x.startsWith(trap[0]));
    out.push({ id: 'trap', kind: 'trap', site: trap[0], listed, title: `${trap[0]} is your biggest trap.`, detail: listed ? `${fmtMin(trap[1].ms)} there in the last 30 days. It's on your block list, so blocks keep you off it.` : `${fmtMin(trap[1].ms)} there in the last 30 days. Want it on your block list?`, source: 'from your site times' });
  }

  const done = recaps.filter((r) => r.completed), tried = recaps.length;
  if (tried >= 3) {
    const byLen = {};
    for (const r of recaps) { const e = byLen[r.length] || (byLen[r.length] = { n: 0, done: 0 }); e.n++; if (r.completed) e.done++; }
    const sticky = Object.entries(byLen).filter(([, v]) => v.n >= 2).sort((a, b) => b[1].done / b[1].n - a[1].done / a[1].n)[0];
    out.push({ id: 'finish-rate', kind: 'blocks', title: `You finish ${done.length} of every ${tried} blocks you start.`, detail: sticky ? `${sticky[0]}-minute blocks stick best (${Math.round((sticky[1].done / sticky[1].n) * 100)}% finished). I'll suggest those first.` : 'Shorter blocks are easier to finish. Start with 25 when it feels hard.', source: `from ${tried} blocks` });
    const driftsPer = recaps.reduce((n, r) => n + (r.drifts || 0), 0) / tried;
    out.push({ id: 'drifts-per', kind: 'drift', title: driftsPer < 0.5 ? 'You barely drift once you lock in.' : `You drift about ${Math.round(driftsPer * 10) / 10} times a block.`, detail: driftsPer < 0.5 ? 'Starting is the hard part for you, not staying. I\'ll keep setups quick.' : 'Normal. What matters is how fast you come back, and I handle that.', source: `from ${tried} blocks` });
  }

  const byDow = Array.from({ length: 7 }, () => ({ locked: 0, n: 0 }));
  for (const k of keys) { const s = stats[k]; if (!s) continue; const d = new Date(k + 'T12:00:00').getDay(); byDow[d].locked += s.locked || 0; byDow[d].n++; }
  const seen = byDow.map((v, i) => ({ i, avg: v.n ? v.locked / v.n : null, n: v.n })).filter((v) => v.n >= 2 && v.avg != null);
  if (seen.length >= 4) {
    const low = seen.slice().sort((a, b) => a.avg - b.avg)[0], high = seen.slice().sort((a, b) => b.avg - a.avg)[0];
    if (high.avg >= 20 * MIN && low.avg < high.avg / 3) out.push({ id: 'skip-day', kind: 'time', title: `${DAY_NAMES[low.i]}s are your skip day.`, detail: `${fmtMin(low.avg)} locked in on an average ${DAY_NAMES[low.i]}, against ${fmtMin(high.avg)} on ${DAY_NAMES[high.i]}s. A scheduled block could help.`, source: `from ${seen.reduce((n, v) => n + v.n, 0)} days` });
  }
  return out;
}

/** The weekly three-liner: one win, one pattern, one change. */
export function weekly({ activity = {}, stats = {}, recaps = [] } = {}, now = Date.now()) {
  const keys = lastDays(7, now), prev = lastDays(14, now).slice(7);
  const sum = (ks, f) => ks.reduce((n, k) => n + ((stats[k] || {})[f] || 0), 0);
  const locked = sum(keys, 'locked'), lockedPrev = sum(prev, 'locked'), finished = sum(keys, 'finished');
  const weekRecaps = recaps.filter((r) => r.endedAt >= now - 7 * 24 * 60 * MIN);
  let win;
  if (!locked && !finished) win = 'No blocks yet this week. One 25 is all it takes to start.';
  else if (lockedPrev && locked > lockedPrev) win = `${fmtMin(locked)} locked in, up ${fmtMin(locked - lockedPrev)} on last week.`;
  else win = `${fmtMin(locked)} locked in over ${finished} finished ${finished === 1 ? 'block' : 'blocks'}.`;
  const hours = hoursOf(activity, keys);
  const drift = hours.map((h, i) => ({ i, v: h.off })).sort((a, b) => b.v - a.v)[0];
  const sites = sitesOf(activity, keys);
  const trap = Object.entries(sites).filter(([, v]) => ['video', 'social', 'games'].includes(v.cat)).sort((a, b) => b[1].ms - a[1].ms)[0];
  const pattern = drift && drift.v >= 5 * MIN ? `You drift most around ${hourLabel(drift.i)}${trap ? `, usually to ${trap[0]}` : ''}.` : trap ? `${trap[0]} took ${fmtMin(trap[1].ms)} this week.` : 'Not enough drift to call a pattern. Nice.';
  const quit = weekRecaps.filter((r) => !r.completed).length;
  let change;
  if (quit >= 2 && quit >= weekRecaps.length / 2) change = "You ended a few blocks early. I'll suggest 25 minutes before 45 next week.";
  else if (drift && drift.v >= 5 * MIN) change = `I'll check in just before ${hourLabel(drift.i)} next week.`;
  else if (trap) change = `Put ${trap[0]} on your block list and blocks will keep you off it.`;
  else change = 'Same plan next week. It is working.';
  return { win, pattern, change, locked, finished, blocks: weekRecaps.length };
}

/** One line from Bodi for the end of a block. */
export function recapLine(r) {
  if (!r) return '';
  if (!r.completed) return r.focusMs >= 10 * MIN ? `${fmtMin(r.focusMs)} still counts. Pick it back up when you're ready.` : 'Ended early. No drama. Try a shorter one?';
  if (!r.drifts && r.quality != null && r.quality < 60) return `No drifts, but only ${r.quality}% of it was real work. Try a shorter one next?`;
  if (!r.drifts) return 'Not one drift. That was a clean block.';
  if (r.drifts === 1) return 'One drift, and you came straight back. Proud of you.';
  return `${r.drifts} drifts, and you still finished. That's the whole game.`;
}

/**
 * Which scheduled block, if any, should start now. A schedule is { id, on, days: [0-6], time: 'HH:MM', length, task }.
 * It fires once per day, inside a 10 minute window after its time (Chrome may be asleep at the exact minute).
 */
export function dueSchedule(schedules = [], now = Date.now(), fired = {}) {
  const d = new Date(now), today = dayKey(now);
  for (const s of schedules) {
    if (!s || s.on === false || !Array.isArray(s.days) || !s.days.includes(d.getDay())) continue;
    const m = /^(\d{1,2}):(\d{2})$/.exec(s.time || ''); if (!m) continue;
    const at = new Date(now); at.setHours(+m[1], +m[2], 0, 0);
    if (now >= at.getTime() && now < at.getTime() + 10 * MIN && fired[s.id] !== today) return s;
  }
  return null;
}

/** The next time any schedule starts, for "Next up" on Home. */
export function nextSchedule(schedules = [], now = Date.now()) {
  let best = null;
  for (const s of schedules) {
    if (!s || s.on === false || !Array.isArray(s.days) || !s.days.length) continue;
    const m = /^(\d{1,2}):(\d{2})$/.exec(s.time || ''); if (!m) continue;
    for (let i = 0; i < 8; i++) {
      const at = new Date(now); at.setDate(at.getDate() + i); at.setHours(+m[1], +m[2], 0, 0);
      if (at.getTime() > now && s.days.includes(at.getDay())) { if (!best || at.getTime() < best.at) best = { at: at.getTime(), s }; break; }
    }
  }
  return best;
}
