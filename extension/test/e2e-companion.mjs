// Bodi on your screen: draggable companion, hover stats, nudges when nothing is due, the right tab on redirect, a real lock.
// Run: node test/e2e-companion.mjs [--shots dir]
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
  const t = new URL(req.url, 'http://x').searchParams.get('t') || 'Page';
  res.end(`<!doctype html><title>${t}</title><body style="font:20px Georgia;padding:40px;height:3000px"><h1>${t}</h1><button id="b">click me</button>`);
}).listen(0);
const port = server.address().port;
const at = (ip, p, t) => `http://${ip}:${port}${p}?t=${encodeURIComponent(t)}`;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-comp-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1200, height: 760 },
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const errors = []; sw.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const id = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
{ let seen = 0; for (let i = 0; i < 20 && seen < 2; i++) { for (const w of ctx.pages().filter((p) => /welcome\.html|onboard\.html/.test(p.url()))) { await w.close(); seen++; } await sleep(250); } }
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
const patch = async (key, value, merge = false) => { // edit storage behind the worker's back, retrying until it sticks
  for (let i = 0; i < 3; i++) { await sleep(400); await sw.evaluate(async ([key, value, merge]) => { const old = (await chrome.storage.local.get(key))[key] || {}; await chrome.storage.local.set({ [key]: merge ? { ...old, ...value } : value }); }, [key, value, merge]); await sleep(250); }
};
const today = new Date().toLocaleDateString('en-CA');
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
const shot = async (p, name) => { await sleep(500); if (shotsDir) await p.screenshot({ path: `${shotsDir}/${name}.png` }); };
await sw.evaluate(async () => chrome.storage.local.set({ dev: { noWelcome: true }, settings: { limit: 'redirect', blocklist: ['127.0.0.9', 'localhost'], aiEnabled: false, nudgeLevel: 'pushy', redirectSeconds: 2 } }));
const ext = await ctx.newPage(); await ext.goto(`chrome-extension://${id}/popup/popup.html`);
const send = (m) => ext.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
const comp = (p) => p.locator('#bodi-companion-9e2');
// His shadow root is closed to pages, so look at it from the extension's own world.
const inShadow = async (p, fn, arg) => {
  const cdp = await ctx.newCDPSession(p);
  try {
    let world;
    cdp.on('Runtime.executionContextCreated', ({ context }) => { if (context.origin === `chrome-extension://${id}` && context.auxData?.type === 'isolated') world = context.id; });
    await cdp.send('Runtime.enable');
    for (let i = 0; i < 20 && !world; i++) await sleep(50);
    const r = await cdp.send('Runtime.evaluate', { contextId: world, returnByValue: true, awaitPromise: true, userGesture: true, expression: `(${fn})(globalThis.__bodiPet.root, ${JSON.stringify(arg ?? null)})` });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  } finally { await cdp.detach().catch(() => {}); }
};

// 1. He's on the page
const page = await ctx.newPage(); await page.goto(at('127.0.0.1', '/docs', 'Econ notes')); await page.bringToFront();
await comp(page).waitFor({ state: 'attached', timeout: 8000 });
assert.ok(await inShadow(page, (r) => !!r.querySelector('#sp img').naturalWidth), 'mascot image');
assert.equal(await page.evaluate(() => document.getElementById('bodi-companion-9e2').shadowRoot), null, 'the page cannot look inside');
ok('Bodi sits on the page, closed to it');

// 2. Hover shows today's numbers; clicking opens the chat; Esc closes it
const where = (p, sel = '#sp') => inShadow(p, (r, sel) => { const b = r.querySelector(sel).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }; }, sel);
const box = await where(page);
await page.mouse.move(box.x, box.y); await page.waitForTimeout(700);
const card = await inShadow(page, (r) => (r.getElementById('card').hidden ? '' : r.getElementById('card').innerText));
for (const label of [/today/i, /sessions/i, /streak/i, /focused/i, /Click to chat with Bodi/]) assert.match(card, label);
await shot(page, 'comp-01-hover'); ok('hover shows today, sessions, streak and focused');
await page.mouse.down(); await page.mouse.up(); await sleep(300);
assert.equal(await inShadow(page, (r) => r.activeElement?.id), 'msg', 'the message box has the keyboard');
await send({ type: 'start', task: 'econ notes', length: 25 });
await page.keyboard.type('how long left'); await page.keyboard.press('Enter'); await sleep(1500);
const chat = await inShadow(page, (r) => r.getElementById('pet-chat').innerText);
assert.match(chat, /how long left/); assert.match(chat, /2[45] min/); assert.match(chat, /Focusing on econ notes/i); assert.doesNotMatch(chat, /working…/);
await shot(page, 'comp-01b-chat'); ok('click opens the chat, and Bodi answers there');
{ const p = await ctx.newPage(); await p.goto(at('127.0.0.1', '/second', 'Second tab')); await p.bringToFront(); await sleep(900);
  const c = await where(p); await p.mouse.move(c.x, c.y); await sleep(500);
  assert.match(await inShadow(p, (r) => r.querySelector('.live').innerText), /Focusing · econ notes[\s\S]*2[45]:\d\d/i); await shot(p, 'comp-01c-hover-timer');
  await p.mouse.down(); await p.mouse.up(); await sleep(400);
  assert.match(await inShadow(p, (r) => r.getElementById('list').innerText), /how long left/); ok('the timer and the conversation follow you to another tab'); await p.close(); }
await page.bringToFront(); await where(page, '#msg').then((m) => page.mouse.click(m.x, m.y)); await page.keyboard.press('Escape'); await sleep(200);
assert.equal(await inShadow(page, (r) => r.getElementById('pet-chat').hidden), true); ok('Esc closes the chat');
await send({ type: 'end' }); await sleep(400);
await page.mouse.move(5, 5); await page.waitForTimeout(400);

// 3. Drag him; he stays put on the next page
await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.mouse.move(300, 200, { steps: 8 }); await page.mouse.up(); await sleep(400);
const saved = await get('companionPos'); assert.ok(saved && saved.x < 0.4 && saved.y < 0.4, JSON.stringify(saved));
const p2 = await ctx.newPage(); await p2.goto(at('127.0.0.1', '/other', 'Another page')); await p2.bringToFront(); await comp(p2).waitFor({ state: 'attached' }); await sleep(500);
const b2 = await where(p2);
assert.ok(Math.abs(b2.x - 300) < 30 && Math.abs(b2.y - 200) < 30, JSON.stringify(b2));
ok('drag Bodi anywhere, and he stays there on every page');
await p2.mouse.click(b2.x, b2.y); await sleep(400); await shot(p2, 'comp-01d-top-left');
const at2 = await inShadow(p2, (r) => { const b = r.getElementById('pet-chat').getBoundingClientRect(); return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; });
assert.ok(at2, 'the chat opens towards the middle, fully on screen');
const h = await where(p2, '#hide'); await p2.mouse.click(h.x, h.y); await sleep(700);
assert.equal((await get('settings')).companion, false); assert.equal(await inShadow(p2, (r) => r.querySelector('.pet').hidden), true);
await patch('settings', { companion: true }, true); await sleep(500); assert.equal(await inShadow(p2, (r) => r.querySelector('.pet').hidden), false);
ok('Hide turns him off everywhere, Settings turns him back on'); await p2.close();

// 4. Nothing due: he asks what needs to get done, then offers to set it up
await patch('nudgeState', { lastAt: 0 });
await patch('today', { date: today, tasks: [], asked: false });
await patch('activity', { [today]: { sites: { '127.0.0.1': { ms: 5 * 60000, cat: 'other' } }, tasks: {}, hours: {} } });
await sw.evaluate(() => chrome.alarms.create('tick', { when: Date.now() + 200 })); await page.waitForTimeout(1500);
const asked = await inShadow(page, (r) => r.getElementById('say') && r.getElementById('say').innerText);
assert.match(asked, /What do you need to get done by the end of today\?/);
await shot(page, 'comp-02-daily-ask');
await inShadow(page, (r) => { const q = r.getElementById('q'); q.value = 'econ essay on inflation; calc problem set 4'; q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
await sleep(900);
const tasks = (await get('today')).tasks.map((t) => t.text); assert.deepEqual(tasks, ['econ essay on inflation', 'calc problem set 4']);
const followUp = await inShadow(page, (r) => r.getElementById('say') && r.getElementById('say').innerText);
assert.match(followUp, /2 on the list/); assert.match(followUp, /Set me up/);
ok('daily question "what do you need to get done by the end of today?", answer saved as a list, offers to set up the first'); await shot(page, 'comp-03-after-ask');
const before = ctx.pages().length;
const webUrl = await get('webUrl'); await sw.evaluate((u) => chrome.storage.local.set({ webUrl: u }), 'http://localhost:9');
const opened = ctx.waitForEvent('request', (r) => r.url().includes('/dashboard'));
await inShadow(page, (r) => r.querySelector('[data-i="0"]').click()); await sleep(1200);
assert.match((await opened).url(), /^http:\/\/localhost:9\/dashboard\?task=econ/, 'opens the task on the website');
ok('"Set me up" opens the website with that task filled in');
for (const p of ctx.pages().slice(before)) await p.close();
await sw.evaluate((u) => chrome.storage.local.set({ webUrl: u }), webUrl); await page.bringToFront();

// 5. Casual nudge with a list, and an off-task nudge
await patch('nudgeState', { lastAt: 0 });
await patch('track', { engagedAt: 0 }, true);
await sw.evaluate(() => chrome.alarms.create('tick', { when: Date.now() + 200 })); await page.waitForTimeout(1500);
const casual = await inShadow(page, (r) => r.getElementById('say') && r.getElementById('say').innerText);
assert.match(casual, /econ essay on inflation/); ok('casual nudge with nothing due: "' + casual.split('\n')[0] + '"');
await inShadow(page, (r) => r.querySelector('.say .x').click());
const off = await ctx.newPage(); await off.goto(at('localhost', '/feed', 'Cat feed')); await off.bringToFront(); await comp(off).waitFor({ state: 'attached' });
await patch('nudgeState', { lastAt: 0 });
await patch('track', { tabSince: Date.now() - 4 * 60000, engagedAt: 0 }, true);
await sw.evaluate(() => chrome.alarms.create('tick', { when: Date.now() + 200 })); await off.waitForTimeout(1500);
const offSay = await inShadow(off, (r) => r.getElementById('say') && r.getElementById('say').innerText);
assert.ok(offSay && /I'm in/.test(offSay) && /localhost|productive|meant|what|nice break/i.test(offSay), offSay);
ok('on a distracting site with no block: "' + offSay.split('\n')[0] + '"'); await shot(off, 'comp-04-offtask-nudge');
await off.close();

// 6. Smart redirect: back to the right tab, and every distraction closed
await patch('nudgeState', { lastAt: Date.now() + 3600000 }); // quiet the chatter for the next part
await page.bringToFront();
await sw.evaluate(() => chrome.storage.local.set({ today: { date: new Date().toLocaleDateString('en-CA'), tasks: [], asked: true } }));
for (const p of ctx.pages()) if (p !== ext && p !== page) await p.close().catch(() => {});
const book = await ctx.newPage(); await book.goto(at('127.0.0.1', '/textbook.pdf', 'Calculus textbook chapter 4')); 
const mail = await ctx.newPage(); await mail.goto(at('127.0.0.1', '/mail', 'Inbox')); await mail.bringToFront();
const wind = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].windowId);
await send({ type: 'start', task: 'calculus problem set 4', length: 25, windowId: wind }); await sleep(500);
const bookId = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url.includes('textbook.pdf')).id, 'x');
await sw.evaluate(async (bookId) => { for (let i = 0; i < 3; i++) { const { block } = await chrome.storage.local.get('block'); block.engaged = { [bookId]: 25 * 60000 }; await chrome.storage.local.set({ block }); await new Promise((r) => setTimeout(r, 400)); } }, bookId);
const d1 = await ctx.newPage(); await d1.goto(at('localhost', '/a', 'Funny cats')); 
const d2 = await ctx.newPage(); await d2.goto(at('127.0.0.9', '/b', 'More distraction'));
const dist = await ctx.newPage(); await dist.goto(at('localhost', '/c', 'Reddit front page')); await dist.bringToFront();
await dist.waitForEvent('close', { timeout: 15000 });
await sleep(800);
const urls = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.url));
assert.ok(!urls.some((u) => u.includes('/a?') || u.includes('/b?') || u.includes('/c?')), 'all distractions closed: ' + urls.join(' '));
const active = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].url);
assert.ok(active.includes('textbook.pdf'), 'went to the textbook, not the newest tab: ' + active);
ok('redirect went to the textbook (not the most recent tab) and closed every distraction in the window');
const batchLog = (await get('log')).filter((e) => e.cmd); assert.ok(batchLog.length >= 2); ok('closed distractions are in the log, each undoable');
await send({ type: 'end' }); await sleep(500);

// 7. Real lock: blocked at the network level until the block ends
await sw.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, limit: 'lock' } }); });
await sleep(500);
await send({ type: 'start', task: 'lock test', length: 25, windowId: wind }); await sleep(700);
await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); block.drifts = 2; await chrome.storage.local.set({ block }); }); // the next drift is the third, so Bodi locks
const third = await ctx.newPage(); await third.goto(at('localhost', '/third', 'Third drift')).catch(() => {}); await sleep(1500);
const rules = await sw.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).filter((r) => r.id >= 5000).length);
assert.ok(rules >= 2, 'lock rules installed: ' + rules);
const victim = await ctx.newPage(); await victim.goto(at('127.0.0.9', '/page', 'Locked site')).catch(() => {}); await sleep(600);
assert.match(victim.url(), /blocked\/blocked\.html\?site=/); assert.match(await victim.textContent('#sub'), /You’re on lock test for another/);
await shot(victim, 'comp-05-locked-page');
ok('Lock mode blocks the site at the network level (declarativeNetRequest), not just with an overlay');
await send({ type: 'end' }); await sleep(800);
assert.equal(await sw.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).filter((r) => r.id >= 5000).length), 0);
ok('the lock is lifted the moment the block ends'); await victim.close();

// 8. Engagement is counted (clicks and keys as numbers only), and time to the second
await page.bringToFront(); await page.click('#b'); await page.keyboard.press('a'); await sleep(9500);
const day = Object.values(await get('activity'))[0]; const site = day.sites['127.0.0.1'];
assert.ok(site.clicks >= 1 && site.keys >= 1 && site.active > 0, JSON.stringify(site));
assert.ok(!JSON.stringify(await get('activity')).includes('click me'), 'only counts are stored');
ok('clicks and keys are counted as numbers (never what was typed); engaged time tracked: ' + Math.round(site.active / 1000) + 's active');

assert.deepEqual(errors, []); ok('no console errors');
await ctx.close(); server.close();
