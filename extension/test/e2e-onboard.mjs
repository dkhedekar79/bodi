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

// 1. install opens onboarding
let ob = null;
for (let i = 0; i < 30 && !ob; i++) { ob = ctx.pages().find((p) => p.url().includes('onboard/onboard.html')); if (!ob) await sleep(250); }
assert.ok(ob, 'onboarding opened on install');
ob.on('pageerror', (e) => errors.push('onboard: ' + e.message));
await ob.waitForSelector('#next'); await sleep(500);
assert.match(await ob.textContent('h1'), /I'm Bodi/);
await shot(ob, 'ob-01-hello'); ok('fresh install opens onboarding');

// 2. step through
await ob.click('#next'); await ob.click('[data-work=school]'); await ob.click('#next');
assert.match((await get('memoryNotes'))[0].text, /student/);
await ob.click('[data-p=Shopping]'); await ob.fill('#extra', 'chess.com'); await ob.click('#next');
const bl = (await get('settings')).blocklist;
assert.ok(bl.includes('amazon.com') && bl.includes('chess.com') && bl.includes('instagram.com') && bl.includes('netflix.com'));
await ob.click('[data-limit=lock]'); await shot(ob, 'ob-02-mode'); await ob.click('#next'); assert.equal((await get('settings')).limit, 'lock');
await ob.click('[data-nudge=gentle]'); await ob.click('#next'); assert.equal((await get('settings')).nudgeLevel, 'gentle');
await ob.click('#next');
ok('answers saved as you go: work note, traps, Lock mode, gentle check-ins');

// 3. first block
await sw.evaluate(() => chrome.storage.local.set({ webUrl: 'http://localhost:9' }));
const left = ob.waitForRequest(/localhost:9/);
await ob.fill('#task', 'first paragraph'); await ob.click('#next');
assert.equal((await left).url(), 'http://localhost:9/onboarding?step=chrome', 'goes on to connect this browser on the website');
await sleep(500); await ob.goto(`chrome-extension://${new URL(sw.url()).host}/app/app.html#focus`); await sleep(1200);
assert.equal(await ob.textContent('.focus-task'), 'first paragraph');
assert.equal((await get('block')).task, 'first paragraph'); assert.equal(await get('onboarded'), true);
await shot(ob, 'ob-03-focus'); ok('first block starts and the website opens to connect');

// 4. a scheduled block starts by itself
await ob.evaluate(() => chrome.runtime.sendMessage({ type: 'end' }));
await sleep(500); assert.ok(!(await get('block')));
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
