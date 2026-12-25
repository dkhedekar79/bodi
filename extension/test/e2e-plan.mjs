// Free vs Pro: the Worker says "free" and the app locks the Pro parts; it says "trial" and they open again.
// Run: node test/e2e-plan.mjs [--shots dir]
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
let PLAN = { plan: 'free', pro: false };
const LIMITS = { classify: 30, chat: 10, setup: 1 };
const server = http.createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/usage') return res.end(JSON.stringify({ ok: true, ...PLAN, limits: LIMITS, used: { classify: 4, chat: 3, setup: 1 } }));
  res.statusCode = 404; res.end('{}');
}).listen(0);
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-plan-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] /* never the live Worker: its answer would overwrite this test's plan */, viewport: { width: 1280, height: 860 },
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
const shot = async (p, name) => { await sleep(400); if (shotsDir) await p.screenshot({ path: `${shotsDir}/${name}.png`, fullPage: true }); };
await sw.evaluate(async (port) => chrome.storage.local.set({
  dev: { workerUrl: `http://127.0.0.1:${port}`, secret: 's', noWelcome: true, noOnboard: true }, onboarded: true,
  settings: { limit: 'lock', schedules: [{ id: 'a', on: true, days: [1, 2, 3, 4, 5], time: '09:30', length: 45, task: 'Thesis' }] },
}), port);
for (const p of ctx.pages().filter((p) => /welcome\.html|onboard\.html/.test(p.url()))) await p.close();

const app = await ctx.newPage(); const errors = []; app.on('pageerror', (e) => errors.push(e.message));
await app.goto(`chrome-extension://${id}/app/app.html#settings`); await sleep(1500);
assert.equal(await app.textContent('#p-name'), 'Free');
assert.match(await app.textContent('#p-meters'), /Setups today: 1 of 1/);
assert.equal((await sw.evaluate(() => chrome.storage.local.get('plan'))).plan.plan, 'free');
await shot(app, 'plan-01-settings-free'); ok('Settings: the Worker says Free, the plan card and today\'s allowances show');

await app.goto(`chrome-extension://${id}/app/app.html#rules`); await sleep(800);
assert.equal(await app.isDisabled('input[value=lock]'), true);
assert.equal(await app.isChecked('input[value=nudge]'), true);
assert.equal(await app.locator('.pro-lock').count(), 1);
await shot(app, 'plan-02-rules-free');
await app.click('[data-tab=schedule]'); await sleep(400);
assert.match(await app.textContent('#r-body'), /1 scheduled block saved/);
assert.equal((await sw.evaluate(() => chrome.storage.local.get('settings'))).settings.limit, 'lock', 'saved choice is kept');
ok('Rules: Redirect and Lock are Pro, scheduled blocks are paused, the saved choice is kept');

// the background acts on Nudge too
await sw.evaluate(() => new Promise((r) => chrome.runtime.sendMessage({ type: 'noop' }, r))).catch(() => {});
await app.goto(`chrome-extension://${id}/app/app.html#insights`); await sleep(900);
assert.equal(await app.locator('.pro-lock').count(), 1);
await app.click('#i-range [data-r="30"]'); await sleep(300);
assert.equal(await app.getAttribute('#i-range [data-r="7"]', 'aria-selected'), 'true');
await shot(app, 'plan-03-insights-free'); ok('Insights: 30 days and the weekly three lines are Pro');

await app.goto(`chrome-extension://${id}/app/app.html#setup`); await sleep(600);
await app.click('[data-tab=recipes]'); await sleep(400);
assert.match(await app.textContent('.pro-lock'), /One-tap recipes are on Pro/);
ok('Set up: recipes say they are Pro');

// Trial: everything opens again
PLAN = { plan: 'trial', pro: true, trialEndsAt: Date.now() + 5 * 86400000 };
await app.goto(`chrome-extension://${id}/app/app.html#settings`); await sleep(1500);
assert.match(await app.textContent('#p-name'), /Pro trial, 5 days left/);
await shot(app, 'plan-04-settings-trial');
await app.goto(`chrome-extension://${id}/app/app.html#rules?tab=drift`); await sleep(800);
assert.equal(await app.isDisabled('input[value=lock]'), false);
assert.equal(await app.isChecked('input[value=lock]'), true);
ok('Trial: the plan says so, and Lock is back as it was');

assert.deepEqual(errors, []); ok('no page errors');
await ctx.close(); server.close();
