import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, relevance, localVerdict, pickReturnTab, blocklistToRules, fmtHMS, casualLine, parseTaskList, NUDGE_EVERY_MIN, nudgeGapMs, takeReport, pushLimit, stepFor, sameVisit } from '../lib/focus.js';
import { matchBlocklist, DEFAULT_BLOCKLIST, urlKey } from '../lib/core.js';

test('relevance: task words found in the title or address', () => {
  assert.ok(relevance('econ essay on inflation', { title: 'Inflation explained | Macroeconomics', url: 'https://youtube.com/watch?v=1' }) >= 0.34);
  assert.equal(relevance('econ essay on inflation', { title: 'I survived 24 hours in a mall', url: 'https://youtube.com/watch?v=2' }), 0);
  assert.ok(relevance('calculus problem set 4', { title: 'Calculus Early Transcendentals', url: 'https://example.edu/textbook/calculus.pdf' }) > 0);
  assert.deepEqual(tokens('The essay on the causes of inflation'), ['causes', 'inflation']);
});
test('local verdicts: free and fast, null when unsure', () => {
  assert.equal(localVerdict('econ essay on inflation', { title: 'Why inflation happens', url: 'https://youtube.com/watch?v=1' }).on_task, true);
  assert.equal(localVerdict('econ essay on inflation', { title: 'FUNNY cat compilation', url: 'https://youtube.com/watch?v=2' }).on_task, false);
  assert.equal(localVerdict('econ essay on inflation', { title: 'Chapter 5 lecture notes: inflation and money', url: 'https://x.edu/a' }).on_task, true);
  assert.equal(localVerdict('econ essay on inflation', { title: 'Some page', url: 'https://example.com/x' }), null);
});
test('return tab: the one that fits the task and where you worked, not just the latest', () => {
  const now = 1_000_000_000;
  const tabs = [
    { id: 1, title: 'Calculus textbook, chapter 4', url: 'https://example.edu/calc.pdf', lastAccessed: now - 20 * 60000 },
    { id: 2, title: 'Gmail', url: 'https://mail.google.com/', lastAccessed: now - 10_000 },
    { id: 3, title: 'Weather', url: 'https://weather.com/', lastAccessed: now - 60_000 },
    { id: 4, title: 'Cats', url: 'https://www.reddit.com/r/cats', lastAccessed: now - 1000 },
  ];
  const opts = { task: 'calculus problem set 4', blocklist: DEFAULT_BLOCKLIST, now, urlKey, matchBlocklist, engaged: { 1: 25 * 60000 } };
  assert.equal(pickReturnTab(tabs, opts).id, 1, 'textbook wins over the newest tab');
  assert.equal(pickReturnTab(tabs.filter((t) => t.id !== 1), { ...opts, engaged: {} }).id, 2 /* newest of the rest */ );
  assert.equal(pickReturnTab([tabs[3]], opts), null, 'never a blocklisted tab');
});
test('lock rules: one per entry, whole sites and paths', () => {
  const rules = blocklistToRules(['reddit.com', 'youtube.com/shorts'], 1000, (h, id) => `/blocked/blocked.html?id=${id}&site=${h}`);
  assert.equal(rules.length, 2);
  assert.deepEqual(rules[0].condition.requestDomains, ['reddit.com']); 
  const path = new RegExp(rules[1].condition.regexFilter);
  for (const u of ['https://www.youtube.com/shorts/abc', 'https://youtube.com/shorts', 'http://m.youtube.com:80/shorts?x=1']) assert.ok(path.test(u), u);
  for (const u of ['https://www.youtube.com/watch?v=/shorts', 'https://www.youtube.com/shortstop', 'https://notyoutube.com/shorts', 'https://x.com/youtube.com/shorts']) assert.ok(!path.test(u), u);
  assert.match(rules[0].action.redirect.regexSubstitution, /site=reddit\.com#\\0$/);
  assert.deepEqual(rules.map((r) => r.id), [1000, 1001]);
});
test('durations to the second, and Bodi\'s casual lines', () => {
  assert.equal(fmtHMS(9000), '9s'); assert.equal(fmtHMS(247000), '4m 07s'); assert.equal(fmtHMS(3729000), '1h 02m 09s');
  const banned = /optimi[sz]e|productivity|leverage|session|\blowkey\b|\bngl\b/i;
  for (const k of ['off', 'list', 'none']) for (let i = 0; i < 5; i++) assert.ok(!banned.test(casualLine(k, { site: 'YouTube', minutes: 12, task: 'the essay', left: 2 }, () => i / 5)));
  assert.deepEqual(parseTaskList('econ essay; calc problem set 4\n- email prof'), ['econ essay', 'calc problem set 4', 'email prof']);
  assert.ok(NUDGE_EVERY_MIN.pushy < NUDGE_EVERY_MIN.normal && NUDGE_EVERY_MIN.normal < NUDGE_EVERY_MIN.gentle);
});

test('nudges back off: 45 seconds, 2 minutes, then every 5', () => {
  assert.deepEqual([1, 2, 3, 4, 12].map((n) => nudgeGapMs(n) / 1000), [45, 120, 300, 300, 300]);
});
test('a report takes whole seconds and keeps the rest for next time', () => {
  const meter = { working: 61500, idle: 400 };
  assert.deepEqual(takeReport(meter), { working: 61, distracted: 0, idle: 0, away: 0 });
  assert.equal(meter.working, 500); assert.equal(meter.idle, 400);
  assert.equal(takeReport(meter), null);
});

test('drifting: nudge, then redirect, then lock, with nothing to set up', () => {
  assert.equal(stepFor({ drifts: 1 }), 'nudge');
  assert.equal(stepFor({ drifts: 1, stayedMs: 44_000 }), 'nudge');
  assert.equal(stepFor({ drifts: 1, stayedMs: 45_000 }), 'redirect');
  assert.equal(stepFor({ drifts: 2 }), 'redirect');
  assert.equal(stepFor({ drifts: 3 }), 'lock');
  assert.equal(stepFor({ drifts: 0, locked: true }), 'lock');
});
test('Bodi never goes further than you let him', () => {
  assert.equal(stepFor({ drifts: 9, stayedMs: 1e6, limit: 'nudge' }), 'nudge');
  assert.equal(stepFor({ drifts: 9, limit: 'redirect' }), 'redirect');
  assert.equal(pushLimit({}), 'lock');
  assert.equal(pushLimit({ mode: 'redirect' }), 'lock');
  assert.equal(pushLimit({ mode: 'nudge' }), 'nudge');
  assert.equal(pushLimit({ mode: 'nudge', limit: 'redirect' }), 'redirect');
});
test('one visit is one drift: other pages of the site and reloads do not add up', () => {
  const v = { tabId: 1, host: 'reddit.com', at: 0 };
  assert.ok(sameVisit(v, { tabId: 1, host: 'reddit.com', now: 60_000 }));
  assert.ok(sameVisit({ ...v, left: 60_000 }, { tabId: 1, host: 'reddit.com', now: 63_000 }));
  assert.ok(!sameVisit({ ...v, left: 60_000 }, { tabId: 1, host: 'reddit.com', now: 70_000 }));
  assert.ok(!sameVisit(v, { tabId: 2, host: 'reddit.com', now: 1000 }));
  assert.ok(!sameVisit(v, { tabId: 1, host: 'x.com', now: 1000 }));
  assert.ok(!sameVisit(null, { tabId: 1, host: 'x.com', now: 1000 }));
});
