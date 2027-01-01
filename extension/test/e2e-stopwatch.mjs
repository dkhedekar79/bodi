// The popup's two ways to keep time: minutes you type, and a stopwatch that counts up. Run: node test/e2e-stopwatch.mjs [--shots dir]
import { chromium } from 'playwright';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1100, height: 700 },
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
const until = async (fn, what) => { for (const t = Date.now(); Date.now() - t < 9000; await new Promise((r) => setTimeout(r, 100))) { const v = await fn(); if (v) return v; } throw new Error('timed out: ' + what); };
const errors = [];
const popup = await ctx.newPage();
popup.on('pageerror', (e) => errors.push(e.message));
await popup.setViewportSize({ width: 360, height: 600 });
await popup.goto(`chrome-extension://${new URL(sw.url()).host}/popup/popup.html`);
await popup.click('#solo');
const shot = (name) => shots && popup.screenshot({ path: `${shots}/${name}.png` });
/** Pretend the block began earlier. */
const age = (min) => sw.evaluate(async (ms) => { const { block: b } = await chrome.storage.local.get('block'); b.startedAt -= ms; b.endsAt -= ms; await chrome.storage.local.set({ block: b }); }, min * 60000);

await popup.fill('#task', 'the intro');
await popup.click('#mins'); await popup.keyboard.type('37'); await popup.keyboard.press('Enter');
assert.equal(await popup.inputValue('#mins'), '37');
await shot('popup-typed');
await popup.click('#go');
assert.equal((await until(() => get('block'), 'block')).length, 37);
await popup.click('#end'); await until(async () => !(await get('block')), 'end');
console.log('ok 1 typed minutes set the length');

await popup.click('#mode');
assert.ok(!(await popup.isVisible('#len')) && !(await popup.isVisible('#mins')));
await popup.click('#go');
assert.equal((await until(() => get('block'), 'block')).stopwatch, true);
await age(100);
await until(async () => /^1:40:/.test(await popup.textContent('#left')), 'counting up');
assert.ok(!(await popup.isVisible('#bar')));
await shot('popup-stopwatch');
console.log('ok 2 the stopwatch counts up, past 90 minutes');

await popup.click('#pause');
await until(async () => (await get('block')).paused, 'pause');
const held = await popup.textContent('#left'); await new Promise((r) => setTimeout(r, 2200));
assert.equal(await popup.textContent('#left'), held);
await popup.click('#pause'); await until(async () => !(await get('block')).paused, 'resume');
console.log('ok 3 a pause holds the time');

await popup.click('#end'); await until(async () => !(await get('block')), 'end');
const recap = await get('lastRecap');
assert.ok(recap.completed && recap.length === 100, JSON.stringify(recap));
console.log('ok 4 ending it is finishing it, with the minutes it ran');
assert.deepEqual(errors, []);
await ctx.close();
