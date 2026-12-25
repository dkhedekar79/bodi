// Bodi knows what you're doing: time per site, kept on the device, shown in the popup, summarised for chat.
// Run: node test/e2e-activity.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const chatCalls = [];
const server = http.createServer((req, res) => {
  const chunks = []; req.on('data', (d) => chunks.push(d)); req.on('end', () => {
    if (req.url === '/chat') { chatCalls.push(JSON.parse(Buffer.concat(chunks).toString())); res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ ok: true, reply: 'Yep. Mostly Docs.', quota: { used: 1, limit: 50 } })); }
    res.setHeader('content-type', 'text/html'); res.end(`<!doctype html><title>${new URL(req.url, 'http://x').searchParams.get('t') || 'Page'}</title><body>secret page text</body>`);
  });
}).listen(0);
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-act2-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1100, height: 700 },
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const errors = []; sw.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const id = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
{ let seen = 0; for (let i = 0; i < 20 && seen < 2; i++) { for (const w of ctx.pages().filter((p) => /welcome\.html|onboard\.html/.test(p.url()))) { await w.close(); seen++; } await sleep(250); } }
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
await sw.evaluate(async (port) => chrome.storage.local.set({ dev: { workerUrl: `http://127.0.0.1:${port}`, secret: 's', noWelcome: true }, settings: { limit: 'nudge', blocklist: [], aiEnabled: false } }), port);
const ext = await ctx.newPage(); await ext.goto(`chrome-extension://${id}/popup/popup.html`);
const send = (m) => ext.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);

// 1. Time on each site is counted, by site name only
const a = await ctx.newPage(); await a.goto(`http://127.0.0.1:${port}/essay/secret-path?t=Private%20Title`); await a.bringToFront();
await sleep(1500); await send({ type: 'start', task: 'x', length: 25 }); await sleep(100); await send({ type: 'end' });
for (let i = 0; i < 4; i++) { await sleep(1500); await sw.evaluate(() => chrome.alarms.create('tick', { when: Date.now() + 100, periodInMinutes: 0.5 })); }
await sleep(800);
const act1 = await get('activity'); const day = Object.values(act1)[0];
assert.ok(day.sites['127.0.0.1'] && day.sites['127.0.0.1'].ms >= 3000, JSON.stringify(day));
const b = await ctx.newPage(); await b.goto(`http://localhost:${port}/other?t=Other`); await b.bringToFront(); await sleep(2500);
await sw.evaluate(() => chrome.alarms.create('tick', { when: Date.now() + 100 })); await sleep(700);
const day2 = Object.values(await get('activity'))[0];
assert.ok(day2.sites.localhost && day2.sites.localhost.ms >= 1000, 'second site counted');
const raw = JSON.stringify(await get('activity'));
assert.ok(!raw.includes('secret-path') && !raw.includes('Private') && !raw.includes('/essay') && !raw.includes('secret page text'), 'only site names are stored');
ok('time per site is counted, and only site names are stored (no paths, titles or page text)');

// 2. The popup shows what you're doing now and where the time went
await sw.evaluate(async () => { const { activity } = await chrome.storage.local.get('activity'); const d = Object.keys(activity)[0]; activity[d].sites['docs.google.com'] = { ms: 42 * 60000, cat: 'other' }; activity[d].sites['youtube.com'] = { ms: 12 * 60000, cat: 'video' }; await chrome.storage.local.set({ activity }); });
const pop = await ctx.newPage(); await pop.setViewportSize({ width: 340, height: 700 }); await pop.goto(`chrome-extension://${id}/popup/popup.html`); await sleep(600);
await b.bringToFront(); await sleep(1800); // the popup stays open in the background while another tab is in front
assert.match(await pop.textContent('#now-text'), /^On localhost for \d+ min$/);
const rows = await pop.locator('#top-sites li span').allTextContents();
assert.deepEqual(rows.slice(0, 4), ['docs.google.com', '42 min', 'youtube.com', '12 min']);
await pop.screenshot({ path: process.argv.includes('--shot') ? process.argv[process.argv.indexOf('--shot') + 1] : '/tmp/act.png' });
ok('popup shows the site you are on now and the top sites today');

// 3. Chat knows (site names and minutes only)
await b.bringToFront(); await send({ type: 'open-chat' }); await b.locator('#bodi-chat-5c1d').waitFor({ state: 'attached' });
const ask = (t) => b.evaluate((t) => { const i = document.getElementById('bodi-chat-5c1d').shadowRoot.getElementById('q'); i.value = t; i.closest('form').requestSubmit(); }, t);
await ask('where did my time go today?'); await sleep(1200);
const act = chatCalls[0].activity;
assert.match(act, /^Today: docs\.google\.com 42m, youtube\.com 12m\./); assert.match(act, /Now on localhost/);
assert.ok(!/http|\/|Private|secret/.test(act.replace(/\d+m\./g, '')), 'no URLs or titles in the activity line: ' + act);
ok('chat gets "' + act + '"');

// 4. Switch it off: chat gets nothing
await sw.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, chatActivity: false } }); });
await ask('and now?'); await sleep(1200);
assert.ok(!chatCalls[1].activity, 'no activity when the toggle is off');
ok('"Let Bodi\'s chat see where my time went" off: nothing sent');

assert.deepEqual(errors, []); ok('no console errors');
await ctx.close(); server.close();
