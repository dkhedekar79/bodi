// Smart drift against a fake Bodi Worker. Run: node test/e2e-ai.mjs [--shots dir]
// "Keeps the lecture, closes the Shorts."
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

const classifyCalls = [];
let budgetOut = false;
const server = http.createServer((req, res) => {
  if (req.url === '/classify' && req.method === 'POST') {
    let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
      const body = JSON.parse(b);
      classifyCalls.push({ body, headers: req.headers });
      res.setHeader('content-type', 'application/json');
      if (budgetOut) { res.statusCode = 429; return res.end(JSON.stringify({ ok: false, code: 'budget', line: "I'm out of juice for today. Timer and blocking still work." })); }
      const lecture = /lecture/i.test(body.title);
      res.end(JSON.stringify({ ok: true, on_task: lecture, why: lecture ? 'macro lecture on the essay topic' : 'unrelated entertainment video', quota: { used: classifyCalls.length, limit: 20 } }));
    });
    return;
  }
  if (req.url === '/usage') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ ok: true, plan: 'free', limits: { classify: 20 }, used: { classify: 7 } })); }
  res.setHeader('content-type', 'text/html');
  const q = new URL(req.url, 'http://x');
  const title = q.searchParams.get('t') || 'Essay draft';
  res.end(`<!doctype html><title>${title}</title><body style="font:20px Georgia;padding:40px"><h1>${title}</h1><p>${'Transcript text. '.repeat(100)}</p>`);
}).listen(0);
const base = `http://localhost:${server.address().port}`;
const workBase = base.replace('localhost', '127.0.0.1'); // a different site from the pages under test

const errors = [];
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-ai-')), {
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
const bubble = (p) => p.locator('#bodi-root-7f3a');
const say = (p) => p.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.getElementById('t').textContent);
const shot = async (p, n) => { await sleep(700); if (shotsDir) await p.screenshot({ path: `${shotsDir}/${n}.png` }); };
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);

await sw.evaluate(async (base) => {
  await chrome.storage.local.set({
    dev: { workerUrl: base, secret: 'test-secret' },
    settings: { limit: 'redirect', redirectSeconds: 3, aiEnabled: true, blocklist: ['localhost/shorts'], allowlist: ['127.0.0.1'] },
  });
}, base);

const work = await ctx.newPage();
await work.goto(workBase + '/essay?t=Essay%20draft');
const workId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url.startsWith(u)).id, workBase + '/essay');
const ext = await ctx.newPage();
await ext.goto(`chrome-extension://${id}/popup/popup.html`);
await ext.evaluate(async (workTabId) => {
  await new Promise((r) => chrome.runtime.sendMessage({ type: 'start', task: 'econ essay on inflation', workTabId, length: 25 }, r));
}, workId);
await ext.close();

// 1. The lecture passes, decided for free by the local check (its title matches the task): no AI call at all
const lecUrl = base + '/watch?v=1&t=Macroeconomics%20Lecture%2012%3A%20Inflation';
const lec = await ctx.newPage();
await lec.goto(lecUrl); await lec.bringToFront();
await sleep(7000);
assert.equal(classifyCalls.length, 0, 'the lecture is judged locally');
assert.equal(await bubble(lec).count(), 0);
ok('lecture on the block\'s subject is passed by the free local check, zero AI calls');

// 2. Same page again: still nothing to ask
await lec.reload(); await sleep(6500);
const lec2 = await ctx.newPage(); await lec2.goto(lecUrl); await lec2.bringToFront(); await sleep(6000);
assert.equal(classifyCalls.length, 0);
ok('same page is never checked twice in a block');
await lec2.close();

await sleep(800);
await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); block.drifts = 1; await chrome.storage.local.set({ block }); }); // the next drift is the second, so Bodi closes it
// 3. A random video is flagged, bubble explains, redirect closes it
const rndUrl = base + '/watch?v=2&t=I%20survived%2024%20hours%20in%20a%20mall';
const rnd = await ctx.newPage();
await rnd.goto(rndUrl); await rnd.bringToFront();
await bubble(rnd).waitFor({ state: 'attached', timeout: 14000 });
const line = await say(rnd);
console.log('   bubble says:', line);
assert.match(line, /^Unrelated entertainment video\. \d+ minutes? left on econ essay on inflation\.$/);
assert.equal(classifyCalls.length, 1);
const sent = classifyCalls[0];
assert.equal(sent.body.task, 'econ essay on inflation');
assert.match(sent.body.title, /survived/);
assert.ok(sent.body.excerpt.length > 0 && sent.body.excerpt.length <= 500, 'excerpt <= 500 chars');
assert.equal(sent.headers['x-bodi-secret'], 'test-secret');
assert.match(sent.headers['x-bodi-install'], /^[0-9a-f-]{36}$/);
const btns = await rnd.evaluate(() => [...document.getElementById('bodi-root-7f3a').shadowRoot.querySelectorAll('button')].map((b) => b.textContent));
assert.deepEqual(btns, ['Ok ok, back', '2 more min', "It's for the task"]);
await shot(rnd, 'ai-01-bubble');
ok('random video flagged with the AI\'s reason and an escape hatch');
await rnd.waitForEvent('close', { timeout: 9000 });
ok('redirect closed the random video');

// 4. "It's for the task" overrides the AI for that page
const rnd2 = await ctx.newPage();
for (let t = 0; t < 4; t++) { // a handler may overwrite our edit: retry until it sticks
  await sleep(500);
  await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); block.unlocked = []; await chrome.storage.local.set({ block }); });
  await sleep(300);
  if ((await sw.evaluate(async () => (await chrome.storage.local.get('block')).block.unlocked.length)) === 0) break;
}
await rnd2.goto(base + '/watch?v=3&t=Cat%20compilation'); await rnd2.bringToFront();
await bubble(rnd2).waitFor({ state: 'attached', timeout: 14000 });
await rnd2.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector('[data-id=ontask]').click());
await sleep(1500);
assert.equal(await bubble(rnd2).count(), 0);
await sleep(4000);
assert.ok(!rnd2.isClosed());
ok('"It\'s for the task" lets the page stay');
await rnd2.close();

// 5. Shorts are closed by local rules: no AI call
const before = classifyCalls.length;
const sh = await ctx.newPage();
await sh.goto(base + '/shorts/xyz'); await sh.bringToFront();
await bubble(sh).waitFor({ state: 'attached', timeout: 8000 });
await sh.waitForEvent('close', { timeout: 9000 });
await sleep(5000);
assert.equal(classifyCalls.length, before);
ok('Shorts closed by local rules, zero AI calls');

// 6. Allowlisted pages and the work tab's own site never reach the AI
const wk = await ctx.newPage();
await wk.goto(workBase + '/other?t=Another%20page%20on%20the%20work%20site'); await wk.bringToFront(); await sleep(6000);
assert.equal(classifyCalls.length, before);
ok('allowlisted sites are never sent to the AI');
await wk.close();

// 7. Settings show the count
const opt = await ctx.newPage();
opt.on('pageerror', (e) => errors.push('options: ' + e.message));
await opt.setViewportSize({ width: 800, height: 1100 });
await opt.goto(`chrome-extension://${id}/options/options.html`);
await sleep(1200);
assert.equal(await opt.textContent('#ai-usage'), 'AI checks used today: 7 of 20');
await shot(opt, 'ai-02-settings');
ok('settings show "AI checks used today: 7 of 20"');

// 8. Out of budget: Bodi says so once, stops asking, everything else still works
budgetOut = true;
await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); block.verdicts = {}; await chrome.storage.local.set({ block }); });
const calls0 = classifyCalls.length;
const late = await ctx.newPage();
await late.goto(base + '/watch?v=9&t=Another%20video'); await late.bringToFront();
await bubble(late).waitFor({ state: 'attached', timeout: 14000 });
assert.equal(await say(late), "I'm out of juice for today. Timer and blocking still work.");
await shot(late, 'ai-03-out-of-juice');
await late.goto(base + '/watch?v=10&t=Yet%20another'); await sleep(6000);
assert.equal(classifyCalls.length, calls0 + 1);
ok('out of budget: friendly line, no more calls');

assert.deepEqual(errors, []);
ok('no console errors');
await ctx.close(); server.close();
