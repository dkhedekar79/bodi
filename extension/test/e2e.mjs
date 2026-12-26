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

await setSettings({ blocklist: ['localhost/shorts', 'localhost/reddit'], redirectSeconds: 3 });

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
if (await popup.isVisible('#solo')) await popup.click('#solo'); // this browser isn't connected to the website
await popup.waitForSelector('#task', { state: 'visible' });
await popup.fill('#task', 'the intro');
const workId = await popup.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url.startsWith(u)).id, base + '/essay');
await popup.fill('#len', '25');
await popup.click('#go');
await popup.waitForSelector('#active:not([hidden])');
await shot(popup, '02-popup-active');
let block = await get('block');
assert.equal(block.task, 'the intro'); assert.equal(block.length, 25); assert.ok(block.windowId != null && block.workTabId === undefined, 'watches the whole window, no work tab');
ok('lock in starts a 25 min block on the chosen tab');
const badge = await sw.evaluate(() => chrome.action.getBadgeText({}));
assert.match(badge, /^2[45]m$/);
ok('badge shows minutes left: ' + badge);

// 2. First drift: a nudge with the time left. Nothing in the settings was changed.
const says = (p) => p.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.getElementById('t').textContent);
const press = (p, b) => p.evaluate((b) => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector(`[data-id=${b}]`).click(), b);
const counting = (p) => p.evaluate(() => !!document.getElementById('bodi-root-7f3a')?.shadowRoot.querySelector('.bar'));
const open = async (path) => { const p = await ctx.newPage(); await p.goto(base + path); await p.bringToFront(); return p; };
const until = async (fn, what, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) { const v = await fn().catch(() => null); if (v) return v; } throw new Error('timed out: ' + what); };
const drift = await open('/shorts/abc');
await bubble(drift).waitFor({ state: 'attached', timeout: 8000 });
console.log('   bubble says:', await says(drift));
assert.equal(await counting(drift), false);
await shot(drift, '03-bubble-nudge');
await sleep(3500);
assert.equal(await bubble(drift).count(), 1, 'a nudge closes nothing');
ok('first drift: a nudge, and nothing is closed');

// 3. More of the same site in that tab is the same drift
await drift.goto(base + '/shorts/def'); await sleep(1200);
assert.equal((await get('block')).drifts, 1);
ok('other pages of the site in the same tab are still one drift');

// 4. "It's for the task": the page stays open and the drift is taken back
await press(drift, 'ontask'); await sleep(600);
assert.equal((await get('block')).drifts, 0);
await drift.reload(); await sleep(1500);
assert.equal(await bubble(drift).count(), 0);
ok("\"It's for the task\" doesn't count, and the page is remembered");
await drift.close();

// 5. "2 more min" works once
const d1 = await open('/reddit');
await bubble(d1).waitFor({ state: 'attached', timeout: 8000 });
assert.equal((await get('block')).drifts, 1);
await sleep(700); // a real press comes later than the bubble
await press(d1, 'snooze'); await sleep(600);
block = await get('block');
assert.equal(block.snoozeUsed, true); assert.ok(block.snoozeUntil > Date.now());
assert.equal(await bubble(d1).count(), 0);
ok('"2 more min" snoozes, once per block');

// 6. Still there after 45 seconds: a countdown, the tab closes, back to work
await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); block.snoozeUntil = 0; block.visit.at -= 46000; await chrome.storage.local.set({ block }); chrome.alarms.create('linger', { when: Date.now() + 100 }); });
await until(() => counting(d1), 'the countdown');
await shot(d1, '04-bubble-redirect');
await d1.waitForEvent('close', { timeout: 9000 });
const active = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].url);
assert.ok(active.endsWith('/essay'), active);
assert.equal((await get('block')).drifts, 1);
ok('still there after 45 seconds: Bodi counts down, closes it and goes back to work');
let log = await get('log');
assert.equal(log[0].type, 'closed'); assert.ok(log[0].url.includes('/reddit'));
ok('action log has the closed tab');

// 6a. Second drift: straight to the countdown
const d2 = await open('/reddit/second');
await until(() => counting(d2), 'the countdown on the second drift');
await d2.waitForEvent('close', { timeout: 9000 });
assert.equal((await get('block')).drifts, 2);
ok('second drift: the tab closes without a nudge first');

// 6c. Third drift: locked until the block ends
const d3 = await open('/reddit/r/adhd');
await until(async () => (await get('block')).locked, 'the lock');
await until(() => d3.evaluate(() => !!document.getElementById('bodi-root-7f3a')?.shadowRoot.querySelector('.scrim')), 'the lock screen');
await shot(d3, '05-lock-overlay');
log = await get('log');
assert.equal(log[0].type, 'blocked');
assert.ok((await sw.evaluate(() => chrome.declarativeNetRequest.getDynamicRules())).some((r) => r.id >= 5000));
ok('third drift: the sites lock, with no settings changed');
await d3.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector('[data-id=unlockStart]').click());
await sleep(1500);
const label = await d3.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector('[data-id=unlockStart]').textContent);
assert.match(label, /Unlocking in \d+s/);
ok('"Let me in" starts the cooldown: ' + label);
const ask = (m) => popup.evaluate((m) => chrome.runtime.sendMessage(m), m);
await ask({ type: 'unblock-rule', id: 5000, start: true });
assert.equal((await ask({ type: 'unblock-rule', id: 5000 })).ok, false);
ok('the lock page cannot skip the 60 second wait');
await sw.evaluate(() => chrome.storage.session.set({ 'unblock:5000': Date.now() - 61000 }));
assert.equal((await ask({ type: 'unblock-rule', id: 5000 })).ok, true);
assert.deepEqual((await get('block')).unlocked, ['localhost/shorts']);
ok('after the wait the site stays open for the rest of the block');
await d3.close();

// 6d. Undo reopens a closed tab, and the site is let through
await popup.bringToFront();
await popup.evaluate(async () => { const { log } = await chrome.storage.local.get('log'); await chrome.runtime.sendMessage({ type: 'undo', id: log.find((e) => e.type === 'closed').id }); });
await sleep(1500);
const reopened = ctx.pages().find((p) => p.url().includes('/reddit/second'));
assert.ok(reopened, 'undo reopened the tab');
assert.equal(await bubble(reopened).count(), 0);
ok('undo reopens the tab and lets the site through');
await reopened.close();

// 6e. "Only nudge" is as far as he goes, and an ignored nudge comes back
await setSettings({ limit: 'nudge' });
await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); Object.assign(block, { unlocked: [], locked: false, visit: null }); await chrome.storage.local.set({ block }); });
const d5 = await open('/reddit/again');
await bubble(d5).waitFor({ state: 'attached', timeout: 8000 });
assert.equal(await counting(d5), false);
const nudged = () => sw.evaluate(async () => { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); return (await chrome.storage.session.get('shown')).shown[t.id].n; });
const driftsBefore = (await get('block')).drifts;
await sw.evaluate(async () => { // 46 seconds later, still on the page
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const { shown } = await chrome.storage.session.get('shown'); shown[t.id].at -= 46000; await chrome.storage.session.set({ shown });
  chrome.alarms.create('linger', { when: Date.now() + 100 });
});
await until(async () => (await nudged()) === 2, 'the second nudge');
assert.equal(await bubble(d5).count(), 1); assert.equal((await get('block')).drifts, driftsBefore);
ok('"only nudge": he never closes or locks, and an ignored nudge comes back once more');
await d5.close();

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
assert.equal((await get('settings')).limit, 'lock');
ok('settings save');

assert.deepEqual(errors, []);
ok('no console errors');
await ctx.close(); server.close();
