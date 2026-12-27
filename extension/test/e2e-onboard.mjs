// Onboarding on a fresh install, then a scheduled block starting by itself.
// Run: node test/e2e-onboard.mjs [--shots dir]
import { chromium } from 'playwright';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-ob-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1280, height: 860 },
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
const errors = [];
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
const shot = async (p, name) => { await sleep(400); if (shotsDir) await p.screenshot({ path: `${shotsDir}/${name}.png` }); };

// 1. install opens the website's onboarding, and only that. The page itself is a stand-in: the real one is tested in e2e-cloud.
let ob = null;
for (let i = 0; i < 30 && !ob; i++) { ob = ctx.pages().find((p) => p.url() !== 'about:blank'); if (!ob) await sleep(250); }
assert.ok(ob, 'a page opened on install');
const opened = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.pendingUrl || t.url).filter((u) => u !== 'about:blank'));
assert.equal(opened.length, 1); assert.match(opened[0], /^(https:\/\/www\.usebodi\.com\/onboarding|chrome-error)/);
ok("a fresh install opens the website's onboarding, and nothing else");

// 2. what you answer there reaches Bodi
await ctx.route('https://www.usebodi.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Set up Bodi</title><h1>Set up</h1>' }));
await ob.goto('https://www.usebodi.com/onboarding');
await ob.waitForFunction(() => document.documentElement.dataset.bodiExtension);
ob.on('pageerror', (e) => errors.push('onboard: ' + e.message));
const answer = (settings) => ob.evaluate((settings) => new Promise((res) => { addEventListener('message', (e) => { if (e.data?.source === 'bodi-extension') res(e.data); }); postMessage({ source: 'bodi-site', type: 'set_settings', id: '1', settings }, location.origin); }), settings);
const r = await answer({ work: 'school', limit: 'nudge', traps: { on: ['chess.com', 'https://www.Amazon.com/'], off: ['netflix.com'] } });
assert.equal(r.ok, true); assert.equal(r.data.limit, 'nudge');
assert.match((await get('memoryNotes'))[0].text, /student/);
const s1 = await get('settings');
assert.equal(s1.limit, 'nudge');
assert.ok(['chess.com', 'amazon.com', 'instagram.com'].every((h) => s1.blocklist.includes(h)) && !s1.blocklist.includes('netflix.com'), 'only the sites it asked about change');
await answer({ work: 'job', limit: 'everything', traps: { on: 'x', off: [] } });
assert.equal((await get('settings')).limit, 'nudge'); assert.equal((await get('memoryNotes')).filter((m) => m.id === 'ob-work').length, 1);
ok('your answers become his rules, and a nonsense one changes nothing');

// 3. asking for the welcome again goes to the page that is already open
const app = await ctx.newPage(); await app.goto(`chrome-extension://${new URL(sw.url()).host}/app/app.html#settings`);
await app.waitForSelector('[data-site=welcome]');
ok('the extension opens on its own page, with a way back to the welcome');

// 4. a scheduled block starts by itself
await sw.evaluate(async () => {
  const d = new Date(); const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...settings, schedules: [{ id: 'x', on: true, days: [d.getDay()], time: t, length: 25, task: 'Scheduled thing' }] } });
});
let b = null; for (let i = 0; i < 80 && !(b && b.task === 'Scheduled thing'); i++) { await sleep(500); b = await get('block'); }
assert.equal(b && b.task, 'Scheduled thing', 'scheduled block started'); assert.equal(b.length, 25);
assert.equal(Object.values(await get('schedFired'))[0].length, 10);
ok('a scheduled block starts by itself, once');

assert.deepEqual(errors, []); ok('no console errors');
await ctx.close();
