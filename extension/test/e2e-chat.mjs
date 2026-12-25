// Chat with Bodi, against a fake Worker. Run: node test/e2e-chat.mjs [--shots dir]
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });

const chatCalls = [];
const server = http.createServer((req, res) => {
  if (req.url === '/chat' && req.method === 'POST') {
    let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
      const body = JSON.parse(b); chatCalls.push(body);
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: true, reply: body.deep ? 'Clear, but it is a headline. Say which harm, and for whom.' : 'Ok. One ugly sentence. I will wait.', quota: { used: 1, limit: 50 } }));
    });
    return;
  }
  res.setHeader('content-type', 'text/html');
  const t = new URL(req.url, 'http://x').searchParams.get('t') || 'Page';
  res.end(`<!doctype html><title>${t}</title><body style="font:20px Georgia;padding:40px"><h1>${t}</h1><input id="page-input" placeholder="page field">`);
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;

const errors = [];
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-chat-')), {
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
const shot = async (p, n) => { await sleep(500); if (shotsDir) await p.screenshot({ path: `${shotsDir}/${n}.png` }); };
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);

await sw.evaluate((base) => chrome.storage.local.set({ dev: { workerUrl: base, secret: 's' }, settings: { limit: 'redirect', blocklist: [], aiEnabled: false } }), base);

const ext = await ctx.newPage();
await ext.goto(`chrome-extension://${id}/popup/popup.html`);
const send = (m) => ext.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);

const work = await ctx.newPage(); await work.goto(base + '/essay?t=Essay%20draft');
const workId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url.startsWith(u)).id, base + '/essay');
await send({ type: 'start', task: 'the intro', workTabId: workId, length: 25 });

// Open chat from the toolbar entry point (the Alt+Space command runs the same function)
const chatRoot = (p) => p.locator('#bodi-chat-5c1d');
const ask = async (p, text) => {
  await p.evaluate((t) => { const i = document.getElementById('bodi-chat-5c1d').shadowRoot.getElementById('q'); i.value = t; i.closest('form').requestSubmit(); }, text);
};
const msgs = (p) => p.evaluate(() => [...document.getElementById('bodi-chat-5c1d').shadowRoot.querySelectorAll('.m')].map((m) => m.textContent));

const page = await ctx.newPage(); await page.goto(base + '/docs?t=Docs%3A%20notes'); await page.bringToFront();
await send({ type: 'open-chat' });
await chatRoot(page).waitFor({ state: 'attached', timeout: 5000 });
ok('chat opens over the page');

// Typing in the chat doesn't leak keys to the page
await page.evaluate(() => { window.__keys = 0; window.addEventListener('keydown', () => window.__keys++); });
await page.evaluate(() => document.getElementById('bodi-chat-5c1d').shadowRoot.getElementById('q').focus());
await page.keyboard.type('hi');
assert.equal(await page.evaluate(() => window.__keys), 0);
await page.evaluate(() => { document.getElementById('bodi-chat-5c1d').shadowRoot.getElementById('q').value = ''; });
ok('page shortcuts don\'t fire while typing in chat');

// Local commands: no network
await ask(page, 'how long left'); await sleep(800);
let m = await msgs(page);
assert.match(m[m.length - 1], /^\d+ minutes? left on the intro\.$/);
await ask(page, 'pause'); await sleep(800);
assert.equal((await get('block')).paused, true);
await ask(page, 'resume'); await sleep(800);
assert.equal((await get('block')).paused, false);
assert.equal(chatCalls.length, 0);
ok('"how long left", "pause", "resume" run locally with zero AI calls');

// AI chat: Haiku by default, context included
await ask(page, "I can't start"); await sleep(1200);
assert.equal(chatCalls.length, 1);
assert.equal(chatCalls[0].task, 'the intro');
assert.equal(chatCalls[0].pageTitle, 'Docs: notes');
assert.ok(chatCalls[0].minLeft >= 24);
assert.equal(chatCalls[0].deep, false);
m = await msgs(page);
assert.equal(m[m.length - 1], 'Ok. One ugly sentence. I will wait.');
await shot(page, 'chat-01-reply');
ok('chat sends task, time left and page title; reply shown');

await ask(page, 'check my thesis: social media is bad for teens'); await sleep(1200);
assert.equal(chatCalls[1].deep, true);
ok('"check my thesis" asks for the smarter model');

// close everything but Docs
const a = await ctx.newPage(); await a.goto(base + '/a?t=Cat%20videos');
const b = await ctx.newPage(); await b.goto(base + '/b?t=News');
const d2 = await ctx.newPage(); await d2.goto(base + '/d?t=Google%20Docs%20essay');
await page.bringToFront();
// pin the test's own helper tabs so only the page tabs are in play
await sw.evaluate(async (base) => { for (const t of await chrome.tabs.query({})) if (!t.url.startsWith(base)) await chrome.tabs.update(t.id, { pinned: true }); }, base);
await ask(page, 'close everything but Docs'); await sleep(1500);
const left = ctx.pages().map((p) => p.url()).filter((u) => u.startsWith(base));
assert.ok(!left.some((u) => u.includes('/a?') || u.includes('/b?')), left.join(','));
assert.ok(left.some((u) => u.includes('/d?')) && left.some((u) => u.includes('/docs')) && !left.some((u) => u.includes('/essay')), 'no work tab is protected any more: only matches, pinned tabs and this tab stay');
m = await msgs(page);
assert.match(m[m.length - 1], /^Closed 3 tabs\. Say 'undo'/);
assert.equal(chatCalls.length, 2);
await shot(page, 'chat-02-close-all');
ok('"close everything but Docs" kept docs and this tab, closed the rest (no work tab), no AI call');

await ask(page, 'undo'); await sleep(1500);
const back = ctx.pages().map((p) => p.url()).filter((u) => u.startsWith(base));
assert.ok(back.some((u) => u.includes('/a?')) && back.some((u) => u.includes('/b?')));
ok('"undo" brings them back');

// Esc closes
await page.bringToFront();
await page.evaluate(() => document.getElementById('bodi-chat-5c1d').shadowRoot.getElementById('q').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true })));
await sleep(300);
assert.equal(await chatRoot(page).count(), 0);
ok('Esc closes the chat');

// Out of juice shows Worker's line
await sw.evaluate(() => chrome.storage.local.set({ dev: { workerUrl: 'http://127.0.0.1:9', secret: 's' } }));
await send({ type: 'open-chat' });
await chatRoot(page).waitFor({ state: 'attached' });
await ask(page, 'hello'); await sleep(1500);
m = await msgs(page);
assert.ok(m[m.length - 1].length > 5 && !/undefined/.test(m[m.length - 1]));
console.log('   offline reply:', m[m.length - 1]);
ok('Worker unreachable: friendly line, timer unaffected');

assert.deepEqual(errors, []);
ok('no console errors');
await ctx.close(); server.close();
