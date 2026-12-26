// Asking Bodi to open a site: the block page, his answer, the timer, and what happens when you wander off. Run: node test/e2e-ask.mjs [--shots dir]
// Two sites share one local server: localhost is the blocked one, 127.0.0.1 is work. Bodi's website is a small stand-in.
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const asked = [];
let next = null;
const server = http.createServer(async (req, res) => {
  if (req.url === '/api/unlock' && req.method === 'POST') {
    let raw = ''; for await (const c of req) raw += c;
    const body = JSON.parse(raw); asked.push(body);
    res.setHeader('content-type', 'application/json');
    if (body.op === 'check') return res.end(JSON.stringify({ fits: !/burgers|socks/.test(body.title) }));
    if (!next) { res.statusCode = 503; return res.end('{}'); }
    return setTimeout(() => res.end(JSON.stringify(next)), 300);
  }
  if (req.url.startsWith('/api/')) { res.setHeader('content-type', 'application/json'); return res.end('{"commands":[]}'); }
  const t = { '/webhooks': 'Stripe webhooks tutorial', '/burgers': 'I ate 100 burgers', '/socks': 'Ranking my socks', '/essay': 'Checkout notes', '/funny': 'Funny gameplay compilation' }[req.url.split('?')[0]] || 'Videos';
  res.setHeader('content-type', 'text/html');
  res.end(`<!doctype html><title>${t}</title><body style="font:20px Georgia;padding:40px"><h1>${t}</h1><a id="video" href="http://localhost:${server.address().port}/webhooks?v=1&t=2">The video</a> <a id="b" href="/burgers">Burgers</a> <a id="s" href="/socks">Socks</a></body>`);
}).listen(0);
const port = server.address().port, bad = `http://localhost:${port}`, good = `http://127.0.0.1:${port}`;
const errors = [];
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1280, height: 800 },
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
sw.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0, seen = 0; i < 16 && seen < 2; i++) { for (const w of ctx.pages().filter((p) => /welcome\.html|onboard\.html/.test(p.url()))) { await w.close(); seen++; } await sleep(250); }
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
const until = async (fn, what, ms = 12000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(150); } };
const shot = async (p, name) => { if (shotsDir) { await sleep(500); await p.screenshot({ path: `${shotsDir}/${name}.png` }); } };
const patch = (fn, arg) => sw.evaluate(fn, arg);
const root = (p, sel) => p.evaluate((sel) => document.getElementById('bodi-root-7f3a')?.shadowRoot?.querySelector(sel)?.textContent || '', sel).catch(() => '');
const press = (p, id) => p.evaluate((id) => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector(id).click(), id);
const shut = (p) => until(() => /blocked\/blocked\.html/.test(p.url()), 'Bodi’s page').then(() => p.locator('#title:not(:empty)').waitFor());
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
let failed = null;
try {
  await patch(async (site) => chrome.storage.local.set({ dev: { noWelcome: true }, webUrl: site, pairing: { token: 'be_x', sessionId: 's', site, pairedAt: 1 }, settings: { blocklist: ['localhost'] } }), good);
  const work = await ctx.newPage(); await work.goto(good + '/essay');
  const popup = await ctx.newPage(); await popup.goto(sw.url().replace('background.js', 'popup/popup.html'));
  await popup.evaluate(async (u) => { const w = (await chrome.tabs.query({})).find((t) => t.url.startsWith(u)); await chrome.runtime.sendMessage({ type: 'start', task: 'fix the checkout bug', length: 40, windowId: w.windowId }); }, good);
  await popup.close();
  // The third drift locks. Two are written in, the third is real.
  await until(async () => { await patch(async () => { const { block } = await chrome.storage.local.get('block'); block.drifts = 2; await chrome.storage.local.set({ block }); }); await sleep(600); return (await get('block')).drifts === 2; }, 'the count to stick');
  const tab = await ctx.newPage(); await tab.goto(bad + '/').catch(() => {});
  await until(async () => (await get('block')).locked, 'the lock');
  await shut(tab); await tab.close();

  // 1. A link to a blocked site leads to Bodi, not to the browser's own error page
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(good + '/essay'); await p.click('#video'); await shut(p);
  assert.match(await p.textContent('#title'), /can wait/); assert.match(await p.textContent('#sub'), /fix the checkout bug for another (39|40) minutes/);
  await shot(p, '1-shut');
  ok('clicking a link to a blocked site shows Bodi’s page, with the task and the time left');

  // 2. No website can ask for you: not by message, not in a frame
  const framed = await ctx.newPage(); await framed.goto(good + '/essay');
  await framed.evaluate((u) => { const f = document.createElement('iframe'); f.src = u; f.id = 'f'; document.body.append(f); }, p.url());
  await sleep(700);
  const inner = framed.frames().find((f) => /blocked\.html/.test(f.url()));
  if (inner) { assert.equal(await inner.evaluate(() => document.body.hidden), true); assert.equal(await inner.evaluate((u) => Promise.race([chrome.runtime.sendMessage({ type: 'pass-info', url: u }).then((r) => r ?? null, () => null), new Promise((r) => setTimeout(() => r(null), 1000))]), bad + '/'), null); }
  await framed.close();
  ok('the page stays blank inside another site');

  // 3. He asks one thing back, then says yes for less
  await p.click('#need'); await shot(p, '2-ask');
  next = { answer: 'question', minutes: 0, line: 'Which video?' };
  await p.fill('#want', 'a video'); await p.check('input[value="10"]'); await p.click('#send');
  await until(async () => (await p.textContent('#title')) === 'Which video?', 'his question'); await shot(p, '3-question');
  next = { answer: 'less', minutes: 5, line: 'Five will cover it.' };
  await p.fill('#want', 'the Stripe webhooks tutorial'); await p.press('#want', 'Enter');
  await p.getByRole('button', { name: 'Open Localhost' }).waitFor(); await shot(p, '4-less');
  assert.deepEqual([asked[1].minutes, asked[1].earlier, asked[1].task], [10, [{ said: 'a video', you: 'Which video?' }], 'fix the checkout bug']);
  assert.equal((await get('passes')).length, 0);
  ok('he can ask one thing back, then offers less time than you wanted');

  // 4. Going in: the page you were after, with a timer
  await p.getByRole('button', { name: 'Open Localhost' }).click();
  await p.waitForURL(bad + '/webhooks?v=1&t=2');
  assert.match(await until(() => root(p, '#clock'), 'the timer'), /^(5:00|4:5\d)$/);
  await until(async () => Object.values((await get('passes'))[0].pages)[0] === 'ok', 'his first look');
  assert.equal(asked.filter((x) => x.op === 'check').length, 0); await shot(p, '5-in');
  ok('it opens the exact page, a timer runs, and a page that fits needs no AI');

  // 5. Wandering off: one warning, your word once, then it's shut
  await p.click('#b');
  assert.match(await until(() => root(p, '#t'), 'the warning'), /You said .*Stripe webhooks tutorial.*doesn't look like it/); await shot(p, '6-warning');
  assert.deepEqual(Object.keys(asked.at(-1)).sort(), ['address', 'op', 'site', 'task', 'title', 'want']);
  await press(p, '[data-id=pass-honest]'); await until(() => root(p, '#clock'), 'the timer again');
  await p.click('#s'); await shut(p);
  assert.match(await p.textContent('#title'), /wasn’t what you said/); assert.equal((await get('passes')).length, 0); await shot(p, '7-strayed');
  await p.goto(good + '/essay'); await p.click('#video'); await shut(p);
  ok('one warning, one benefit of the doubt, then he shuts it');

  // 6. Time up, without the website: his own rules decide
  next = null;
  await p.click('#need'); await p.fill('#want', 'the Stripe webhooks tutorial again'); await p.click('#send');
  await p.getByRole('button', { name: 'Open Localhost' }).click(); await p.waitForURL(bad + '/webhooks?v=1&t=2');
  assert.equal((await get('passes'))[0].minutes, 3);
  await until(async () => Object.keys((await get('passes'))[0].pages).length, 'his look');
  await patch(async () => { const { passes } = await chrome.storage.local.get('passes'); passes[0].until = Date.now() - 1; await chrome.storage.local.set({ passes }); chrome.alarms.create('pass', { when: Date.now() + 100 }); });
  await shut(p); assert.match(await p.textContent('#title'), /Time’s up/); await shot(p, '8-time');
  ok('with the website down he still decides, gives less after last time, and shuts it when time is up');

  // 7. Two noes and he stops discussing it
  for (const i of [1, 2]) {
    if (i === 1) await p.click('#need'); else await p.getByRole('button', { name: 'Try once more' }).click();
    await p.fill('#want', 'im bored'); await p.click('#send');
    await until(async () => /can wait/.test(await p.textContent('#title')) && !(await p.locator('#answer').isHidden()), 'the no');
    if (i === 1) { await shot(p, '9-no'); await p.getByRole('button', { name: 'Save it for later' }).click(); await p.getByRole('button', { name: 'On your list' }).waitFor(); }
  }
  assert.equal(await p.getByRole('button', { name: 'Try once more' }).count(), 0);
  await p.reload(); await shut(p); assert.equal(await p.locator('#need').isVisible(), false);
  assert.ok((await get('today')).tasks.some((t) => t.text === 'im bored'));
  ok('boredom is a no, it can go on your list, and after two noes he stops');

  // 8. A page he judged himself, on a site that isn't on the list, gets the same page and can be asked for
  const own = await ctx.newPage(); await own.goto(`http://127.0.0.5:${port}/funny`).catch(() => {}); await shut(own);
  assert.match(await own.textContent('#sub'), /didn’t look like part of fix the checkout bug/); await shot(own, '10-judged');
  next = { answer: 'yes', minutes: 2, line: 'Go on then.' };
  await own.click('#need'); await own.fill('#want', 'the gameplay capture for the demo'); await own.click('#send');
  await own.getByRole('button', { name: /^Open/ }).click(); await own.waitForURL(`http://127.0.0.5:${port}/funny`);
  await until(() => root(own, '#clock'), 'the timer there'); await own.close();
  ok('pages he judges himself use the same page, not a card over the site');

  // 9. Back to work, and open again once the block ends
  const pages = ctx.pages().length; await p.click('#back'); await until(() => ctx.pages().length === pages - 1, 'the tab to close');
  const q = await ctx.newPage(); await q.goto(good + '/essay'); await q.click('#video'); await shut(q);
  const ext = await ctx.newPage(); await ext.goto(sw.url().replace('background.js', 'popup/popup.html')); await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'end' })); await ext.close();
  await q.bringToFront(); await q.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await until(async () => /open again/.test(await q.textContent('#title')), 'open again');
  await q.getByRole('button', { name: 'Open Localhost' }).click(); await q.waitForURL(bad + '/webhooks?v=1&t=2');
  assert.deepEqual(await patch(async () => (await chrome.declarativeNetRequest.getDynamicRules()).map((r) => r.id)), []);
  ok('"Back to work" closes it, and when the block ends the site opens again');
  assert.deepEqual(errors, []); ok('no errors');
} catch (e) { failed = e; console.error(e, errors); }
finally { await ctx.close().catch(() => {}); server.close(); }
process.exit(failed ? 1 : 0);
