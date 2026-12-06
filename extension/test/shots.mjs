// Screenshots of every screen with realistic demo data, for reviews and the store listing.
// Run: node test/shots.mjs ./shots   (set CHROME=/path/to/chrome to use a specific Chrome)
import { chromium } from 'playwright';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import http from 'node:http';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const OUT = path.resolve(process.argv[2] || './shots');
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launch = { headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--hide-scrollbars'], viewport: { width: 1440, height: 940 }, deviceScaleFactor: 1 };
if (process.env.CHROME) launch.executablePath = process.env.CHROME; else launch.channel = 'chromium';
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-shots-')), launch);
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).host;
await sleep(800);
for (const p of ctx.pages()) if (!p.url().startsWith('about:')) await p.close().catch(() => {});

// ---- demo data: a month of a real-looking person ----
// Stop the heartbeat first, so a tick in flight can't write over the demo data.
await sw.evaluate(async () => { await chrome.alarms.clearAll(); });
await sleep(600);
await sw.evaluate(async () => {
  const MIN = 60000, now = Date.now();
  const dk = (ts) => { const d = new Date(ts); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
  let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const activity = {}, stats = {}, days = [], recaps = [];
  const SITES = [['docs.google.com', 'work', 70], ['canvas.instructure.com', 'learning', 25], ['youtube.com', 'video', 30], ['notion.so', 'work', 18], ['reddit.com', 'social', 16], ['chatgpt.com', 'ai', 12], ['scholar.google.com', 'learning', 10], ['instagram.com', 'social', 9], ['gmail.com', 'mail', 8], ['spotify.com', 'music', 6]];
  const TASKS = ['Econ essay', 'Calc problem set 4', 'Bio lab report', 'History reading', 'Thesis intro'];
  for (let i = 27; i >= 0; i--) {
    const ts = now - i * 24 * 60 * MIN, k = dk(ts), dow = new Date(ts).getDay();
    const skip = dow === 5 && i > 2; const scale = (skip ? 0.3 : 1) * (i === 0 ? 0.55 : 0.7 + rnd() * 0.6);
    const a = { sites: {}, hours: {}, tasks: {} };
    for (const [h, cat, m] of SITES) { const ms = Math.round(m * MIN * scale * (0.6 + rnd() * 0.8)); a.sites[h] = { ms, active: Math.round(ms * (cat === 'video' ? 0.25 : 0.7)), clicks: Math.round(ms / 9000), keys: Math.round(ms / 4000), scrolls: Math.round(ms / 7000), cat }; }
    let locked = 0, off = 0;
    for (const h of [9, 10, 11, 13, 14, 15, 16, 20, 21, 22]) {
      const ms = Math.round((h >= 20 ? 40 : 48) * MIN * scale * (0.5 + rnd() * 0.5));
      const lk = h >= 9 && h <= 11 ? ms * 0.75 : h >= 20 ? ms * 0.15 : ms * 0.45; const of = h >= 21 ? ms * 0.5 : ms * 0.08;
      a.hours[h] = { ms, locked: Math.round(lk), off: Math.round(of) }; locked += lk; off += of;
    }
    const t1 = TASKS[i % TASKS.length], t2 = TASKS[(i + 2) % TASKS.length]; a.tasks[t1] = Math.round(locked * 0.6); a.tasks[t2] = Math.round(locked * 0.4);
    const finished = skip ? 0 : 2 + Math.round(rnd() * 2);
    stats[k] = { locked: Math.round(locked), off: Math.round(off), blocks: finished + 1, finished, drifts: 2 + Math.round(rnd() * 5), longest: Math.round((30 + rnd() * 40) * MIN) };
    activity[k] = a;
    if (finished && i < 12) days.push(k);
    for (let b = 0; b < finished + (rnd() > 0.7 ? 1 : 0); b++) {
      const len = [25, 45, 25, 90][b % 4], done = b < finished, end = ts - (b * 2 + 1) * 60 * MIN;
      recaps.push({ id: `r${i}-${b}`, task: TASKS[(i + b) % TASKS.length], length: len, startedAt: end - len * MIN, endedAt: end, completed: done, focusMs: Math.round(len * MIN * (done ? 0.92 : 0.4)), offMs: Math.round(len * MIN * 0.06), drifts: Math.round(rnd() * 3), closed: Math.round(rnd() * 3), streak: 0 });
    }
  }
  recaps.sort((a, b) => b.endedAt - a.endedAt);
  recaps[0] = { ...recaps[0], id: 'last', task: 'Econ essay', length: 45, completed: true, focusMs: 43 * MIN, drifts: 1, closed: 2, streak: 12, endedAt: now - 20 * MIN };
  const log = [
    { id: 'l1', ts: now - 9 * MIN, type: 'closed', title: 'YouTube Shorts', host: 'youtube.com', url: 'https://youtube.com/shorts/x', blockAt: 0 },
    { id: 'l2', ts: now - 26 * MIN, type: 'closed', title: 'r/ADHD - Reddit', host: 'reddit.com', url: 'https://reddit.com/r/adhd', blockAt: 0 },
    { id: 'l3', ts: now - 3 * 60 * MIN, type: 'action', tool: 'create_file', batch: 'b1', title: 'Calc problem set 4: scratch', blockAt: 0 },
    { id: 'l4', ts: now - 3 * 60 * MIN, type: 'action', tool: 'open_tabs', batch: 'b1', title: 'Desmos, Textbook ch. 7', blockAt: 0 },
  ];
  await chrome.storage.local.set({
    activity, stats, days, recaps, log, onboarded: true,
    settings: { mode: 'redirect', companion: true, nudgeLevel: 'normal', aiEnabled: true, schedules: [{ id: 's1', on: true, days: [1, 2, 3, 4, 5], time: '09:30', length: 45, task: 'Thesis writing' }, { id: 's2', on: true, days: [0], time: '16:00', length: 25, task: 'Plan the week' }] },
    today: { date: dk(now), asked: true, tasks: [{ id: 't1', text: 'Econ essay: finish the intro', done: true }, { id: 't2', text: 'Calc problem set 4', done: false }, { id: 't3', text: 'Email Prof. Alvarez about the extension', done: false }, { id: 't4', text: 'Bio lab report: methods section', done: false }] },
    memoryNotes: [{ id: 'm1', text: "I'm in my second year of an economics degree. Most deadlines are Friday at 5.", at: now - 6 * 24 * 60 * MIN }, { id: 'm2', text: 'Tough love works on me better than jokes.', at: now - 2 * 24 * 60 * MIN }],
    setups: [{ id: 'su1', title: 'Revise a subject', request: 'revise physics for the mock', how: 'Open my AQA spec and mathsgenie.co.uk, start a 45.', uses: 4, steps: [{ name: 'open_tabs', args: { urls: ['https://aqa.org.uk', 'https://mathsgenie.co.uk'], group_title: 'Revision' } }, { name: 'start_block', args: { task: 'Revision', minutes: 45 } }], createdAt: now - 9e8, updatedAt: now - 2e8 }, { id: 'su2', title: 'Problem set', request: 'calc problem set', how: 'Scratch doc, Desmos and the textbook PDF.', uses: 2, steps: [{ name: 'create_file', args: { kind: 'doc', title: 'scratch' } }, { name: 'open_tabs', args: { urls: ['https://desmos.com'] } }], createdAt: now - 5e8, updatedAt: now - 1e8 }],
    aiQuota: { day: dk(now), used: 7, limit: 300 },
  });
});

const page = await ctx.newPage();
const shot = async (name, url, wait = 1200, fn) => {
  await page.goto(url); await sleep(wait); if (fn) await fn(); await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false }); console.log('shot', name);
};
const app = (h) => `chrome-extension://${id}/app/app.html#${h}`;
await shot('01-home', app('home'), 1800);
await shot('03-recap', app('recap?id=last'), 1600);
await shot('04-setup', app('setup'));
await shot('05-insights', app('insights'), 2200);
await page.screenshot({ path: path.join(OUT, '05b-insights-full.png'), fullPage: true });
await shot('06-memory', app('memory'));
await shot('07-rules', app('rules?tab=drift'));
await shot('07b-rules-schedule', app('rules?tab=schedule'));
await shot('08-settings', app('settings'));
await sw.evaluate(() => chrome.storage.local.set({ onboardStep: 0 }));
await shot('09-onboard', `chrome-extension://${id}/onboard/onboard.html`, 1500);
await sw.evaluate(() => chrome.storage.local.set({ onboardStep: 3 }));
await shot('09b-onboard-mode', `chrome-extension://${id}/onboard/onboard.html`, 1500);
// a block running
await sw.evaluate(async () => { const now = Date.now(); await chrome.storage.local.set({ block: { task: 'Calc problem set 4', windowId: null, length: 45, startedAt: now - 17 * 60000, endsAt: now + 28 * 60000 - 12000, halfAt: now + 5 * 60000, halfShown: false, paused: false, snoozeUsed: false, snoozeUntil: 0, breakUntil: 0, unlocked: [], verdicts: {}, drifts: 2, offMs: 70000 } }); });
await shot('02-focus', app('focus'), 1800);
await page.setViewportSize({ width: 380, height: 600 });
await shot('10-popup', `chrome-extension://${id}/popup/popup.html`, 1500);
// ---- on a web page: the drift bubble, the Lock screen, chat ----
const server = http.createServer((req, res) => { res.setHeader('content-type', 'text/html'); res.end(`<!doctype html><title>The causes of inflation - Econ notes</title><body style="margin:0;font:16px/1.7 Georgia,serif;background:#fff;color:#222"><div style="max-width:720px;margin:60px auto;padding:0 24px"><h1 style="font-size:34px">The causes of inflation in the 2020s</h1>${'<p>Inflation in the early 2020s came from three directions at once: supply chains that seized up during the pandemic, a surge of demand as economies reopened, and an energy shock that pushed up the cost of nearly everything. Economists still argue about how much each one mattered.</p>'.repeat(6)}</div></body>`); }).listen(0);
const port = server.address().port;
await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`http://127.0.0.1:${port}/notes`); await sleep(1500);
const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url.startsWith(u)).id, `http://127.0.0.1:${port}/`);
const show = (payload) => sw.evaluate(async ([tabId, payload]) => { await chrome.scripting.executeScript({ target: { tabId }, files: ['content/bubble.js'] }); await chrome.tabs.sendMessage(tabId, { type: 'show', payload }); }, [tabId, payload]);
await show({ kind: 'drift', moment: 'push-video', text: "That's YouTube. 24 minutes left on calc problem set 4.", buttons: [{ id: 'back', label: 'Ok ok, back', primary: true }, { id: 'snooze', label: '2 more min' }, { id: 'ontask', label: "It's for the task" }], auto: { id: 'back', seconds: 30 } });
await sleep(1400); await page.screenshot({ path: path.join(OUT, '11-drift-bubble.png') }); console.log('shot 11-drift-bubble');
await sw.evaluate((tabId) => chrome.tabs.sendMessage(tabId, { type: 'hide' }), tabId); await sleep(300);
await show({ kind: 'lock', layout: 'lock', moment: 'lock', text: 'Instagram is locked until the block ends. 24 minutes to go.', buttons: [{ id: 'back', label: 'Ok ok, back to work', primary: true }, { id: 'unlockStart', label: 'Let me in' }] });
await sleep(1400); await page.screenshot({ path: path.join(OUT, '12-lock-screen.png') }); console.log('shot 12-lock-screen');
await sw.evaluate((tabId) => chrome.tabs.sendMessage(tabId, { type: 'hide' }), tabId); await sleep(300);
await sw.evaluate(async (tabId) => { await chrome.scripting.executeScript({ target: { tabId }, files: ['content/chat.js'] }); await chrome.tabs.sendMessage(tabId, { type: 'chat-toggle' }); }, tabId);
await sleep(900); await page.keyboard.type('how long left'); await page.keyboard.press('Enter'); await sleep(1500);
await page.screenshot({ path: path.join(OUT, '13-chat.png') }); console.log('shot 13-chat');
server.close();
await ctx.close();
