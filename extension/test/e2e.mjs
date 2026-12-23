// End-to-end check of the Lock-in loop in a real Chromium. Run: node test/e2e.mjs [--shots dir]
// Needs `playwright` resolvable (global install is fine via NODE_PATH-style symlink; see README).
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  const t = req.url.startsWith('/shorts') ? 'Random short' : req.url.startsWith('/reddit') ? 'Front page' : 'Essay draft';
  res.end(`<!doctype html><title>${t}</title><body style="font:20px Georgia;padding:40px;background:#fff"><h1>${t}</h1><p>${req.url}</p><video></video></body>`);
}).listen(0);
const port = server.address().port;
const base = `http://localhost:${port}`;

const errors = [];
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  viewport: { width: 1100, height: 700 },
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker');
sw.on('console', (m) => { if (m.type() === 'error') errors.push('sw: ' + m.text()); });
const id = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// On a fresh install Bodi opens his welcome page. Close it so it can't get in the way of the test.
const closeWelcome = async () => { let seen = 0; for (let i = 0; i < 20 && seen < 2; i++) { for (const w of ctx.pages().filter((p) => /welcome\.html|onboard\.html/.test(p.url()))) { await w.close(); seen++; } await sleep(250); } };
await closeWelcome();
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
const shot = async (p, name) => { await sleep(700); if (shotsDir) await p.screenshot({ path: `${shotsDir}/${name}.png` }); };
const bubble = (p) => p.locator('#bodi-root-7f3a');
const setSettings = (patch) => sw.evaluate(async (patch) => {
  const { settings = {} } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, ...patch } });
}, patch);

let n = 0;
const ok = (m) => console.log(`ok ${++n} ${m}`);

await setSettings({ blocklist: ['localhost/shorts', 'localhost/reddit'], mode: 'redirect', redirectSeconds: 3 });

// 1. Work tab and popup
const work = await ctx.newPage();
await work.goto(base + '/essay');
work.on('pageerror', (e) => errors.push('work: ' + e.message));
const popup = await ctx.newPage();
popup.on('pageerror', (e) => errors.push('popup: ' + e.message));
popup.on('console', (m) => { if (m.type() === 'error') errors.push('popup: ' + m.text()); });
await popup.setViewportSize({ width: 340, height: 560 });
await popup.goto(`chrome-extension://${id}/popup/popup.html`);
await shot(popup, '01-popup-idle');
await popup.fill('#task', 'the intro');
const workId = await popup.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url.startsWith(u)).id, base + '/essay');
await popup.click('.chip[data-len="25"]');
await popup.click('#go');
await popup.waitForSelector('#active:not([hidden])');
await shot(popup, '02-popup-active');
let block = await get('block');
assert.equal(block.task, 'the intro'); assert.equal(block.length, 25); assert.ok(block.windowId != null && block.workTabId === undefined, 'watches the whole window, no work tab');
ok('lock in starts a 25 min block on the chosen tab');
const badge = await sw.evaluate(() => chrome.action.getBadgeText({}));
assert.match(badge, /^2[45]m$/);
ok('badge shows minutes left: ' + badge);

// 2. Drift to Shorts, bubble appears (Redirect)
const drift = await ctx.newPage();
await drift.goto(base + '/shorts/abc');
await drift.bringToFront();
await bubble(drift).waitFor({ state: 'attached', timeout: 8000 });
const text = await drift.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.getElementById('t').textContent);
console.log('   bubble says:', text);
assert.ok(text.length > 5);
await shot(drift, '03-bubble-redirect');
ok('bubble appears on a blocked page');

// 3. Redirect closes the tab and focuses the work tab
await drift.waitForEvent('close', { timeout: 9000 });
const active = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].url);
assert.ok(active.endsWith('/essay'), active);
ok('redirect closed the tab and went back to work');
let log = await get('log');
assert.equal(log[0].type, 'closed'); assert.ok(log[0].url.includes('/shorts/abc'));
ok('action log has the closed tab');

// 4. Undo reopens it, and the site is let through for the rest of the block
await popup.bringToFront();
await popup.waitForSelector('#log button');
await popup.click('#log li button');
await sleep(1200);
const reopened = ctx.pages().find((p) => p.url().includes('/shorts/abc'));
assert.ok(reopened, 'undo reopened the tab');
await sleep(800);
assert.equal(await bubble(reopened).count(), 0);
ok('undo reopens the tab and lets the site through');
await reopened.close();

// 5. Nudge mode: bubble stays, snooze works once
await setSettings({ mode: 'nudge' });
const d2 = await ctx.newPage();
await d2.goto(base + '/reddit');
await d2.bringToFront();
await bubble(d2).waitFor({ state: 'attached', timeout: 8000 });
await sleep(3500);
assert.equal(await bubble(d2).count(), 1);
await shot(d2, '04-bubble-nudge');
ok('nudge mode leaves the bubble up');
const nudged = () => sw.evaluate(async () => { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); return (await chrome.storage.session.get('shown')).shown[t.id].n; });
const driftsBefore = (await get('block')).drifts;
await sw.evaluate(async () => { // 46 seconds later, still on the page
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const { shown } = await chrome.storage.session.get('shown'); shown[t.id].at -= 46000; await chrome.storage.session.set({ shown });
});
for (let i = 0; i < 70 && (await nudged()) !== 2; i++) await sleep(500);
assert.equal(await nudged(), 2); assert.equal(await bubble(d2).count(), 1);
assert.equal((await get('block')).drifts, driftsBefore);
ok('staying on the page brings a second nudge after 45 seconds, counted as one drift');
await d2.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector('[data-id=snooze]').click());
await sleep(600);
block = await get('block');
assert.equal(block.snoozeUsed, true); assert.ok(block.snoozeUntil > Date.now());
assert.equal(await bubble(d2).count(), 0);
ok('"2 more min" snoozes, once per block');
await d2.close();

// 6. Lock mode overlay
await setSettings({ mode: 'lock' });
await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); block.snoozeUntil = 0; block.unlocked = []; await chrome.storage.local.set({ block }); });
const d3 = await ctx.newPage();
await d3.goto(base + '/reddit/r/adhd');
await d3.bringToFront();
await bubble(d3).waitFor({ state: 'attached', timeout: 8000 });
await shot(d3, '05-lock-overlay');
log = await get('log');
assert.equal(log[0].type, 'blocked');
ok('lock mode blocks the page and logs it');
await d3.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector('[data-id=unlockStart]').click());
await sleep(1500);
const label = await d3.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector('[data-id=unlockStart]').textContent);
assert.match(label, /Unlocking in \d+s/);
ok('"Let me in" starts the cooldown: ' + label);
await d3.close();

// 6b. Halfway
await sleep(1500);
await work.bringToFront();
for (let tries = 0; tries < 4 && !(await get('block')).halfShown; tries++) {
  await sw.evaluate(async () => {
    const { block } = await chrome.storage.local.get('block');
    block.halfAt = Date.now() - 1000; await chrome.storage.local.set({ block });
    chrome.alarms.create('half', { when: Date.now() + 200 });
  });
  await sleep(1500);
}
await bubble(work).waitFor({ state: 'attached', timeout: 4000 });
assert.equal(await work.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.getElementById('t').textContent), "Halfway. Take 5, I'll call you back.");
await shot(work, '05b-halfway');
ok('halfway line shown');

// 7. Finish the block: streak counts
await sleep(1500); // let in-flight handlers settle before we edit storage behind their back
await setSettings({ mode: 'redirect' });
await work.bringToFront();
for (let tries = 0; tries < 4 && (await get('block')); tries++) { // retry: a handler may overwrite our edit
  await sw.evaluate(async () => {
    const { block } = await chrome.storage.local.get('block');
    if (!block) return;
    block.endsAt = Date.now() - 1000; await chrome.storage.local.set({ block });
    chrome.alarms.create('tick', { when: Date.now() + 200, periodInMinutes: 0.5 });
  });
  await sleep(2000);
}
assert.ok(!(await get('block')));
const days = await get('days');
assert.equal(days.length, 1);
const stats = await get('stats');
const today = Object.values(stats)[0];
assert.equal(today.finished, 1);
ok('block done: streak is 1 day, finished block counted');
await bubble(work).waitFor({ state: 'attached', timeout: 4000 });
const done = await work.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.getElementById('t').textContent);
assert.equal(done, 'Block done. Proud of you.');
await shot(work, '06-block-done');
ok('"Block done. Proud of you." shown');

// 7b. Off-task check-in outside a block
await sleep(1200);
await sw.evaluate(async () => { const { track } = await chrome.storage.local.get('track'); track.offOutside = 26 * 60000; await chrome.storage.local.set({ track }); });
const d4 = await ctx.newPage();
await d4.goto(base + '/reddit');
await d4.bringToFront();
await bubble(d4).waitFor({ state: 'attached', timeout: 8000 });
const ci = await d4.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.getElementById('t').textContent);
assert.equal(ci, "You've been off task for 25 minutes. Quick 20-minute block?");
await shot(d4, '06b-checkin');
ok('off-task check-in shown outside a block');
await d4.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector('[data-id=start20]').click());
await sleep(1500);
const b20 = await get('block');
assert.equal(b20.length, 20);
ok('"I\'m in" starts a 20-minute block');
await popup.reload();
await popup.bringToFront();
await shot(popup, '07-popup-after');
assert.equal(await popup.textContent('#s-streak'), '1');
ok('popup shows streak');

// 8. Rules page loads (Chrome's options link lands on the app's Settings; the drift ladder lives in Rules)
const opt = await ctx.newPage();
opt.on('pageerror', (e) => errors.push('options: ' + e.message));
await opt.setViewportSize({ width: 1200, height: 900 });
await opt.goto(`chrome-extension://${id}/options/options.html`);
await opt.waitForURL(/app\.html#settings/);
await opt.goto(`chrome-extension://${id}/app/app.html#rules?tab=drift`);
await opt.waitForSelector('input[value=lock]');
await shot(opt, '08-settings');
await opt.check('input[value=lock]');
await sleep(200);
assert.equal((await get('settings')).mode, 'lock');
ok('settings save');

assert.deepEqual(errors, []);
ok('no console errors');
await ctx.close(); server.close();
