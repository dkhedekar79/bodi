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
await sw.evaluate(async () => chrome.storage.local.set({ dev: { noWelcome: true }, settings: { mode: 'redirect', blocklist: ['127.0.0.9', 'localhost'], aiEnabled: false, nudgeLevel: 'pushy', redirectSeconds: 2 } }));
const ext = await ctx.newPage(); await ext.goto(`chrome-extension://${id}/popup/popup.html`);
const send = (m) => ext.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
const comp = (p) => p.locator('#bodi-companion-9e2');
const inShadow = (p, fn, arg) => p.evaluate(([src, a]) => (0, eval)(`(${src})`)(document.getElementById('bodi-companion-9e2').shadowRoot, a), [fn.toString(), arg]);

// 1. He's on the page
const page = await ctx.newPage(); await page.goto(at('127.0.0.1', '/docs', 'Econ notes')); await page.bringToFront();
await comp(page).waitFor({ state: 'attached', timeout: 8000 });
assert.ok(await inShadow(page, (r) => !!r.querySelector('#sp img')), 'sprite image');
ok('Bodi sits on the page');

// 2. Hover shows today's numbers
const box = await inShadow(page, (r) => { const b = r.getElementById('sp').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
await page.mouse.move(box.x, box.y); await page.waitForTimeout(900);
const card = await inShadow(page, (r) => r.getElementById('card') && r.getElementById('card').innerText);
assert.match(card, /locked in/i); assert.match(card, /off task/i); assert.match(card, /on this tab/i); assert.match(card, /streak/i);
assert.match(card, /\d+m \d\ds|\d+s/, 'times down to the second');
await shot(page, 'comp-01-hover'); ok('hover shows locked in, off task, time on this tab, streak, to the second');
await page.mouse.move(5, 5); await page.waitForTimeout(700);

// 3. Drag him; he stays put on the next page
await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.mouse.move(300, 200, { steps: 8 }); await page.mouse.up(); await sleep(400);
const saved = await get('companionPos'); assert.ok(saved && saved.x < 0.4 && saved.y < 0.4, JSON.stringify(saved));
const p2 = await ctx.newPage(); await p2.goto(at('127.0.0.1', '/other', 'Another page')); await p2.bringToFront(); await comp(p2).waitFor({ state: 'attached' }); await sleep(500);
const b2 = await inShadow(p2, (r) => { const b = r.getElementById('sp').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
assert.ok(Math.abs(b2.x - 300) < 30 && Math.abs(b2.y - 200) < 30, JSON.stringify(b2));
ok('drag Bodi anywhere, and he stays there on every page'); await p2.close();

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
await inShadow(page, (r) => r.querySelector('[data-i="0"]').click()); await sleep(1200);
const appPage = ctx.pages().find((p) => p.url().includes('/app/app.html'));
assert.ok(appPage && /#setup\?task=econ/.test(appPage.url()), 'opens the Setup view for that task: ' + (appPage && appPage.url()));
ok('"Set me up" opens setup for that task'); await appPage.close();

// 5. Casual nudge with a list, and an off-task nudge
await patch('nudgeState', { lastAt: 0 });
await patch('track', { engagedAt: 0 }, true);
await sw.evaluate(() => chrome.alarms.create('tick', { when: Date.now() + 200 })); await page.waitForTimeout(1500);
const casual = await inShadow(page, (r) => r.getElementById('say') && r.getElementById('say').innerText);
assert.match(casual, /econ essay on inflation/); ok('casual nudge with nothing due: "' + casual.split('\n')[0] + '"');
await inShadow(page, (r) => r.querySelector('.x').click());
const off = await ctx.newPage(); await off.goto(at('localhost', '/feed', 'Cat feed')); await off.bringToFront(); await comp(off).waitFor({ state: 'attached' });
await patch('nudgeState', { lastAt: 0 });
await patch('track', { tabSince: Date.now() - 4 * 60000, engagedAt: 0 }, true);
await sw.evaluate(() => chrome.alarms.create('tick', { when: Date.now() + 200 })); await off.waitForTimeout(1500);
const offSay = await inShadow(off, (r) => r.getElementById('say') && r.getElementById('say').innerText);
assert.ok(offSay && /I'm in/.test(offSay) && /localhost|productive|meant|what/i.test(offSay), offSay);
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
await sw.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, mode: 'lock' } }); });
await sleep(500);
await send({ type: 'start', task: 'lock test', length: 25, windowId: wind }); await sleep(700);
const rules = await sw.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).filter((r) => r.id >= 5000).length);
assert.ok(rules >= 2, 'lock rules installed: ' + rules);
const victim = await ctx.newPage(); await victim.goto(at('127.0.0.9', '/page', 'Locked site')).catch(() => {}); await sleep(600);
assert.match(victim.url(), /blocked\/blocked\.html.*lock=1/); assert.match(await victim.textContent('#t'), /locked until the block ends/i);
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
