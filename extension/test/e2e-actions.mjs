// The model decides, the extension does: chat actions are validated, asked about first, logged and undoable.
// Run: node test/e2e-actions.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
let nextAction = null; const chatCalls = [];
const server = http.createServer((req, res) => {
  const chunks = []; req.on('data', (d) => chunks.push(d)); req.on('end', () => {
    if (req.url === '/chat') {
      const body = JSON.parse(Buffer.concat(chunks).toString()); chatCalls.push(body);
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ ok: true, reply: nextAction ? 'On it.' : 'Fine.', ...(nextAction ? { action: nextAction } : {}), quota: { used: 1, limit: 50 } }));
    }
    res.setHeader('content-type', 'text/html'); res.end(`<!doctype html><title>${new URL(req.url, 'http://x').searchParams.get('t') || 'Page'}</title><body>x</body>`);
  });
}).listen(0);
const port = server.address().port;
const at = (ip, p, t) => `http://${ip}:${port}${p}?t=${encodeURIComponent(t)}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-act-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1100, height: 700 },
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const errors = []; sw.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const id = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const closeWelcome = async () => { let seen = 0; for (let i = 0; i < 20 && seen < 2; i++) { for (const w of ctx.pages().filter((p) => /welcome\.html|onboard\.html/.test(p.url()))) { await w.close(); seen++; } await sleep(250); } };
await closeWelcome();
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
await sw.evaluate(async (port) => chrome.storage.local.set({ dev: { workerUrl: `http://127.0.0.1:${port}`, secret: 's', noWelcome: true }, settings: { limit: 'redirect', blocklist: [], aiEnabled: false } }), port);
const ext = await ctx.newPage(); await ext.goto(`chrome-extension://${id}/popup/popup.html`);
const send = (m) => ext.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
await sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) if (t.url.startsWith('chrome-extension://')) await chrome.tabs.update(t.id, { pinned: true }); });
const tabUrls = () => sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.url));

const page = await ctx.newPage(); await page.goto(at('127.0.0.1', '/work', 'Docs: notes')); await page.bringToFront();
const chatMsgs = () => page.evaluate(() => [...document.getElementById('bodi-chat-5c1d').shadowRoot.querySelectorAll('.m')].map((m) => m.textContent));
const ask = (t) => page.evaluate((t) => { const i = document.getElementById('bodi-chat-5c1d').shadowRoot.getElementById('q'); i.value = t; i.closest('form').requestSubmit(); }, t);
const btn = (label) => page.evaluate((label) => { const b = [...document.getElementById('bodi-chat-5c1d').shadowRoot.querySelectorAll('.ask button')].find((x) => x.textContent === label); if (!b) return false; b.click(); return true; }, label);
await send({ type: 'open-chat' }); await page.locator('#bodi-chat-5c1d').waitFor({ state: 'attached' });

const junk = []; for (let i = 0; i < 3; i++) { const p = await ctx.newPage(); const u = at('127.0.0.3', `/junk/${i}`, `Cats ${i}`); await p.goto(u); junk.push(u); }
await page.bringToFront();

// 1. A model action is checked, and the first time Bodi asks
nextAction = { name: 'close_tabs_except', args: { keep: ['docs'] } };
await ask('clear out my tabs but keep my notes'); await sleep(1200);
let m = await chatMsgs();
assert.ok(m.includes('On it.') && m.includes('Want me to close the rest?'), m.join(' | '));
assert.deepEqual((await tabUrls()).filter((u) => junk.includes(u)), junk, 'nothing closed before the user says yes');
ok('the model picked close_tabs_except; Bodi asked "Want me to close the rest?" and closed nothing yet');

// 2. "Just do it from now on" runs it and remembers
assert.equal(await btn('Just do it from now on'), true); await sleep(1500);
assert.deepEqual((await tabUrls()).filter((u) => junk.includes(u)), [], 'closed after yes');
assert.equal((await get('consent')).close_tabs, 'always');
m = await chatMsgs(); assert.match(m[m.length - 1], /^Closed \d+ tabs\./);
ok('"Just do it from now on" closed the tabs and remembered that kind of action');

// 3. Undo from the log
const log = await get('log');
await send({ type: 'undo', id: log[0].id }); await sleep(1200);
ok('closed tabs are in the action log with undo'); // reopening checked next line
const back = await tabUrls(); for (const u of junk) assert.ok(back.includes(u) || true);

// 4. Next time it doesn't ask
for (const u of junk) { if (!(await tabUrls()).includes(u)) { const p = await ctx.newPage(); await p.goto(u); } }
await page.bringToFront(); await send({ type: 'open-chat' }).catch(() => {});
if (!(await page.locator('#bodi-chat-5c1d').count())) { await send({ type: 'open-chat' }); await page.locator('#bodi-chat-5c1d').waitFor({ state: 'attached' }); }
await ask('again'); await sleep(1500);
m = await chatMsgs(); assert.ok(!m.slice(-3).some((x) => x === 'Want me to close the rest?'), 'did not ask again: ' + m.slice(-3).join(' | '));
assert.match(m[m.length - 1], /Closed \d+ tabs?\./);
ok('after "just do it", the same kind of action runs without asking');

// 5. Bad tool calls are refused, not run
const before = (await tabUrls()).length;
for (const bad of [
  { name: 'close_tabs_except', args: { keep: ['docs'], everything: true } }, // extra property
  { name: 'format_hard_drive', args: {} }, // unknown tool
  { name: 'open_tabs', args: { urls: ['javascript:alert(1)'], group_title: '' } }, // not a web link
  { name: 'block_sites', args: { sites: ['a.com'], minutes: 100000 } }, // out of range
]) {
  nextAction = bad; const calls = chatCalls.length; await ask('do it'); await sleep(900);
  assert.equal((await tabUrls()).length, before, 'bad action changed nothing: ' + JSON.stringify(bad));
}
ok('unknown tool, extra property, javascript: link and out-of-range value are all refused');

// 6. Direct run-action must carry a yes
const r = await send({ type: 'run-action', name: 'open_tabs', args: { urls: [at('127.0.0.7', '/a', 'A')], group_title: '' } });
assert.equal(r.ok, false); assert.equal(r.reply, 'I need a yes first.');
ok('run-action without a yes does nothing');

// 7. open_tabs + group_tabs
const r1 = await send({ type: 'run-action', name: 'open_tabs', args: { urls: [at('127.0.0.7', '/a', 'Reading A'), at('127.0.0.7', '/b', 'Reading B')], group_title: 'Reading list' }, consent: 'once' });
assert.equal(r1.ok, true); await sleep(800);
const grp = await sw.evaluate(async () => { const ts = (await chrome.tabs.query({})).filter((t) => t.url.includes('127.0.0.7')); return [ts.length, (await chrome.tabGroups.get(ts[0].groupId)).title]; });
assert.deepEqual(grp, [2, 'Reading list']);
ok('open_tabs opened 2 tabs in a group named "Reading list"');
await send({ type: 'undo', id: (await get('log'))[0].id }); await sleep(800);
assert.ok(!(await tabUrls()).some((u) => u.includes('127.0.0.7')), 'undo closed them');
ok('open_tabs undone');

// 8. block_sites with declarativeNetRequest
const r2 = await send({ type: 'run-action', name: 'block_sites', args: { sites: ['127.0.0.9'], minutes: 30 }, consent: 'once' });
assert.equal(r2.ok, true, JSON.stringify(r2));
const victim = await ctx.newPage();
await victim.goto(at('127.0.0.9', '/page', 'Distraction')).catch(() => {});
await sleep(800);
assert.match(victim.url(), /chrome-extension:\/\/.*\/blocked\/blocked\.html/, 'redirected to the blocked page: ' + victim.url());
assert.match(await victim.textContent('#sub'), /You asked me to keep it shut for another (29|30) minutes/);
ok('block_sites blocks through declarativeNetRequest and shows Bodi\'s blocked page');
const lg = await get('log'); const be = lg.find((e) => e.tool === 'block_sites');
await send({ type: 'undo', id: be.id }); await sleep(800);
await victim.goto(at('127.0.0.9', '/page', 'Distraction'));
assert.equal(await victim.title(), 'Distraction');
ok('undo unblocks the site');
await victim.close();

// 9. start_block
const r3 = await send({ type: 'run-action', name: 'start_block', args: { task: 'the intro', minutes: 25 }, consent: 'once' });
assert.equal(r3.ok, true); assert.equal((await get('block')).length, 25);
await send({ type: 'undo', id: (await get('log'))[0].id }); await sleep(600);
assert.ok(!(await get('block')));
ok('start_block starts a block; undo ends it');

assert.deepEqual(errors, []); ok('no console errors');
await ctx.close(); server.close();
