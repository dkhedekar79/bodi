// The planner end to end, in a real Chromium: a calendar and Notion come in, Bodi speaks up before things start,
// focus mode turns on for planned work and off for breaks, and idle time is told apart from work.
// Starts web/ itself, with its in-memory store:  node extension/test/e2e-planner.mjs [--shots dir]
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname), WEB = path.resolve(EXT, '../web');
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), MIN = 60000;
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
async function until(fn, what, ms = 15000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(200); } }

// ---------- a calendar, Notion and an ordinary page ----------
const utc = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
let events = [];
const ics = () => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-CALNAME:School\r\n${events.map(([uid, title, start, mins, extra = '']) => `BEGIN:VEVENT\r\nUID:${uid}\r\nSUMMARY:${title}\r\nDTSTART:${utc(start)}\r\nDTEND:${utc(start + mins * MIN)}\r\n${extra}END:VEVENT\r\n`).join('')}END:VCALENDAR\r\n`;
const server = http.createServer((req, res) => {
  if (req.url === '/secret-abc/basic.ics') return res.end(ics());
  if (req.url === '/v1/search') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ results: [{ id: 'ds1', properties: { Name: { type: 'title' }, Due: { type: 'date' } } }] })); }
  if (req.url === '/v1/data_sources/ds1/query') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ results: [{ id: 'p1', properties: { Name: { type: 'title', title: [{ plain_text: 'Lab report due' }] }, Due: { type: 'date', date: { start: new Date(Date.now() + 86400000).toISOString().slice(0, 10), end: null } } } }] })); }
  if (req.url !== '/page') { res.statusCode = 404; return res.end('no'); }
  res.setHeader('content-type', 'text/html'); res.end('<!doctype html><title>Chem revision notes</title><body style="height:3000px"><h1>Notes</h1>');
}).listen(0);
const base = `http://localhost:${server.address().port}`;

const PORT = 3188, SITE = `http://localhost:${PORT}`;
const web = spawn('npx', ['next', 'dev', '-p', String(PORT)], { cwd: WEB, detached: true, stdio: 'ignore',
  env: { ...process.env, SUPABASE_URL: '', DATABASE_URL: '', ELEVENLABS_API_KEY: '', GROQ_API_KEY: '', NEBIUS_API_KEY: '' } });
const errors = [];
let ctx, failed;
try {
  await until(() => fetch(`${SITE}/api/status`).then((r) => r.ok, () => false), 'the site to start', 60000);
  ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-planner-')), {
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1200, height: 900 },
  });
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent('serviceworker');
  const EXT_URL = `chrome-extension://${new URL(sw.url()).host}`;
  sw.on('console', (m) => { if (m.type() === 'error') errors.push('sw: ' + m.text()); });
  await sleep(2500);
  for (const p of ctx.pages().filter((p) => /onboarding|chrome-error/.test(p.url()))) await p.close();
  const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
  const set = (o) => sw.evaluate((o) => chrome.storage.local.set(o), o);
  const tick = () => sw.evaluate(() => chrome.alarms.create('tick', { when: Date.now() + 50, periodInMinutes: 0.5 }));
  const shot = async (p, name) => { if (shotsDir) await p.screenshot({ path: `${shotsDir}/${name}.png`, fullPage: !/nudge|focus-on/.test(name) }); };
  await set({ webUrl: SITE, dev: { notionUrl: base, noWelcome: true }, settings: { limit: 'nudge', blocklist: ['blocked.test'], aiEnabled: false } });

  // 1. A workspace, paired
  const site = await ctx.newPage(); site.on('pageerror', (e) => errors.push('site: ' + e.message));
  await site.goto(`${SITE}/privacy`);
  const siteApi = (p, body, method = 'POST') => site.evaluate(async ([p, body, method]) => (await fetch('/api' + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json(), [p, body, method]);
  const terms = /TERMS_VERSION\s*=\s*"([^"]+)"/.exec(fs.readFileSync(path.join(WEB, 'lib/accounts.ts'), 'utf8'))[1];
  await siteApi('/start', { name: 'Sam', acceptTerms: true, termsVersion: terms });
  await siteApi('/me', { onboarded: true }, 'PATCH');
  const { pairingCode } = await siteApi('/pair/code', {});
  const bridge = (type, extra = {}) => site.evaluate(([type, extra]) => new Promise((res) => { const id = crypto.randomUUID(); addEventListener('message', function f(e) { if (e.data?.source === 'bodi-extension' && e.data.id === id) { removeEventListener('message', f); res(e.data); } }); postMessage({ source: 'bodi-site', type, id, ...extra }, location.origin); }), [type, extra]);
  assert.ok((await bridge('pair', { code: pairingCode })).ok);

  // 2. The dashboard's main button
  await site.goto(`${SITE}/dashboard`);
  await site.fill('#start-task', 'chem revision');
  const main = site.locator('.prompt .btn-main');
  assert.match(await main.textContent(), /See what Bodi can do for you/);
  await shot(site, '1-dashboard');
  await site.press('#start-task', 'Enter');
  await site.locator('.plan-msg').waitFor();
  assert.equal(await get('block') ?? null, null);
  assert.ok(await site.getByRole('button', { name: 'Just start' }).first().isVisible());
  ok('"See what Bodi can do for you" is the main button, and Enter presses it');

  // 3. Connecting a calendar
  const now = Date.now();
  events = [['chem', 'Chem revision', now + 4 * MIN, 120], ['lunch', 'Lunch', now + 64 * MIN, 30], ['foot', 'Football', now + 200 * MIN, 60], ['sam', 'Sam', now + 300 * MIN, 30]];
  await site.goto(`${SITE}/planner`);
  await site.locator('.tour').waitFor(); // opens by itself the first time
  await shot(site, '2-tour');
  await site.keyboard.press('Escape');
  await site.locator('.planner-pills button').first().click();
  await site.getByRole('button', { name: 'Connect Google Calendar' }).click();
  await site.fill('#cal-secret', `${base}/wrong.ics`); await site.locator('.connect-cal form .btn-main').click();
  await site.getByText("That link doesn't work any more", { exact: false }).waitFor();
  await shot(site, '2-connect');
  await site.fill('#cal-secret', `${base}/secret-abc/basic.ics`); await site.locator('.connect-cal form .btn-main').click();
  const row = (t) => site.locator('.plan-event', { hasText: t }).first();
  await site.locator('.cal-settings').waitFor(); await site.getByRole('button', { name: 'Close' }).click();
  await row('Chem revision').waitFor();
  assert.deepEqual(await Promise.all(['Chem revision', 'Lunch', 'Football', 'Sam'].map((t) => row(t).getAttribute('data-kind'))), ['work', 'break', 'activity', 'unsure']);
  assert.doesNotMatch(await row('Chem revision').textContent(), /focus mode/); // off until you turn it on
  ok('a calendar link is checked, then its events land in the planner, sorted by kind');
  assert.ok(!JSON.stringify(await bridge('planner', { request: { op: 'get' } })).includes('secret-abc'));
  ok('the site never gets the private link back');

  // 4. Notion, a timed task, and correcting a kind
  await site.locator('.planner-pills button').first().click();
  await site.getByRole('button', { name: 'Add Notion tasks' }).click();
  await site.fill('#cal-secret', 'ntn_' + 'a'.repeat(40)); await site.locator('.connect-cal form .btn-main').click();
  await site.locator('.cal-settings li', { hasText: 'Notion', has: site.getByRole('button', { name: 'Remove' }) }).waitFor(); await site.getByRole('button', { name: 'Close' }).click();
  await site.locator('.week button').nth(1).click(); // due tomorrow
  await site.getByText('Lab report due').first().waitFor();
  await site.locator('.week button').first().click();
  await row('Sam').locator('select').selectOption('work');
  await until(async () => (await row('Sam').getAttribute('data-kind')) === 'work', 'the new kind');
  await site.fill('#plan-task', 'Email the tutor');
  await site.locator('.pick-open').first().click();
  await site.fill('.pick-list input', await site.evaluate((t) => new Date(t - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16), now + 400 * MIN));
  await site.locator('.plan-add .btn-main').click();
  await site.locator('.plan-row', { hasText: 'Email the tutor' }).first().waitFor();
  await shot(site, '3-planner');
  ok('Notion tasks and timed tasks join in, and you can correct what something is');

  // 5. The nudge, a few minutes before: a notification on Bodi's own site, a bubble everywhere else
  const notes = Object.keys(await sw.evaluate(() => chrome.notifications.getAll()));
  assert.ok(notes.some((x) => x.startsWith('bodi-plan:chem@')), notes.join());
  const page = await ctx.newPage(); await page.goto(`${base}/page`); await page.bringToFront(); await sleep(1200);
  await set({ plannerFired: {} }); // only once he's on the page: any earlier and it's a notification again
  await tick();
  // His shadow root is closed to pages, so look at it from the extension's own world.
  const inPet = async (fn) => {
    const cdp = await ctx.newCDPSession(page);
    try {
      let world;
      cdp.on('Runtime.executionContextCreated', ({ context }) => { if (context.origin === EXT_URL && context.auxData?.type === 'isolated') world = context.id; });
      await cdp.send('Runtime.enable');
      for (let i = 0; i < 20 && !world; i++) await sleep(50);
      return (await cdp.send('Runtime.evaluate', { contextId: world, returnByValue: true, expression: `(${fn})(globalThis.__bodiPet.root)` })).result.value;
    } finally { await cdp.detach(); }
  };
  const bubble = () => inPet((r) => r.querySelector('.say')?.innerText || '');
  const text = await until(bubble, 'the nudge');
  assert.match(text, /Chem revision is coming up in \d min\. Want me to set it up\?/); assert.match(text, /Set it up/);
  await shot(page, '4-nudge');
  assert.equal(await get('block') ?? null, null);
  ok('a few minutes before: ' + text.split('\n')[0]);

  // 5b. Planned work starts: he asks, and nothing is blocked until you say yes. An auto: true left by an older version isn't a yes.
  await set({ plannerPrefs: { lead: 5, auto: true, ai: true } });
  const shift = async (mins) => { events = events.map(([id, t, s, ...x]) => [id, t, s - mins * MIN, ...x]); await set({ calendars: (await get('calendars')).map((c) => ({ ...c, triedAt: 0 })) }); await tick(); };
  const press = (label) => inPet(`(r) => [...r.querySelectorAll('.say button')].find((b) => b.innerText === '${label}')?.click()`);
  const rules = () => sw.evaluate(() => chrome.declarativeNetRequest.getDynamicRules().then((r) => r.map((x) => x.id)));
  await shift(6);
  assert.match(await until(async () => { const t = await bubble(); return /is on until/.test(t) && t; }, 'the offer'), /Want to lock in\?/);
  await tick(); await sleep(1500);
  assert.equal(await get('block') ?? null, null); assert.deepEqual(await rules(), []);
  ok('planned work only nudges by default: no session starts and nothing is blocked');
  await press('Lock me in');
  const mine = await until(() => get('block'), 'the session you said yes to');
  assert.equal(mine.task, 'Chem revision'); assert.ok(Math.abs(mine.length - 58) <= 1, String(mine.length));
  const act = await ctx.newPage(); await act.goto(`${EXT_URL}/app/app.html#focus`);
  await act.evaluate(() => chrome.runtime.sendMessage({ type: 'run-action', name: 'block_sites', args: { sites: ['asked.test'], minutes: 60 }, consent: 'once' }));
  await until(async () => (await rules()).length === 1, 'the block you asked for');
  await sw.evaluate(() => chrome.declarativeNetRequest.updateDynamicRules({ addRules: [{ id: 5000, priority: 2, action: { type: 'block' }, condition: { urlFilter: '||left.test', resourceTypes: ['main_frame'] } }] }));
  await act.evaluate(() => chrome.runtime.sendMessage({ type: 'end' }));
  await until(async () => !(await get('block')) && !(await rules()).length, 'everything to open again');
  await sw.evaluate(() => chrome.declarativeNetRequest.updateDynamicRules({ addRules: [{ id: 5000, priority: 2, action: { type: 'block' }, condition: { urlFilter: '||left.test', resourceTypes: ['main_frame'] } }] }));
  await tick(); await until(async () => !(await rules()).length, 'a leftover lock to go');
  await act.close(); await page.bringToFront();
  ok('"Lock me in" starts it, ending it opens everything, and a leftover lock is cleared');

  // 6. With the switch on, focus mode comes on when the event starts, up to the planned break
  assert.ok((await bridge('planner', { request: { op: 'prefs', prefs: { auto: true } } })).ok);
  await set({ plannerFired: {} }); await tick();
  const block = await until(() => get('block'), 'focus mode');
  assert.equal(block.task, 'Chem revision'); assert.ok(Math.abs(block.length - 58) <= 1, String(block.length));
  assert.match(await until(async () => { const t = await bubble(); return /is on/.test(t) && t; }, 'the note'), /You're locked in until/);
  await shot(page, '5-focus-on');
  await until(async () => (await siteApi('/session', undefined, 'GET')).session?.status === 'active', 'the site to see it');
  ok('focus mode turns on by itself and stops at the planned break');

  // 7. Working, idle, and a session that shows both
  await set({ block: { ...(await get('block')), focus: { working: 20 * MIN }, meter: { working: 20 * MIN } } });
  await sw.evaluate(() => { const q = chrome.idle.queryState; chrome.idle.queryState = async () => 'idle'; globalThis.__q = q; });
  await tick();
  const f = await until(async () => { const b = await get('block'); return b.focus?.idle >= 90000 && b.focus; }, 'idle time');
  assert.ok(f.working < 19.6 * MIN);
  const snap = () => sw.evaluate(() => chrome.storage.local.get('track').then((d) => d.track.idle));
  assert.equal(await snap(), 'idle');
  await sw.evaluate(() => { chrome.idle.queryState = globalThis.__q; });
  await set({ track: { ...(await get('track')), idle: 'active' } });
  ok('hands off for 90 seconds counts as idle, including the 90 seconds');

  // 8. Ending it means not now: it doesn't start again
  await site.evaluate(() => 0);
  const ext = await ctx.newPage(); ext.on('pageerror', (e) => errors.push('app: ' + e.message));
  await ext.goto(`${EXT_URL}/app/app.html#focus`); await sleep(1500); await shot(ext, '6-focus-page');
  await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'end' }));
  await page.bringToFront(); await tick(); await sleep(2500);
  assert.equal(await get('block') ?? null, null);
  const [recap] = await get('recaps'); assert.ok(recap.quality > 80 && recap.quality < 100, String(recap.quality));
  await ext.goto(`${EXT_URL}/app/app.html#recap`); await ext.reload(); await sleep(1500); await shot(ext, '7-recap');
  await ext.goto(`${EXT_URL}/app/app.html#insights`); await ext.reload(); await sleep(1500); await shot(ext, '8-insights');
  ok(`ending a planned block early keeps it off; the recap says ${recap.quality}% focus quality`);

  // 8b. The same when you started it yourself and two things are on: your calendar doesn't lock you back in
  const running = [['mine', 'Essay writing', Date.now() - 10 * MIN, 100], ['twin', 'History revision', Date.now() - 5 * MIN, 90]], before = events;
  await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'start', task: 'my own thing', length: 25 }));
  await until(async () => (await get('block'))?.task === 'my own thing', 'your own session');
  events = [...events, ...running]; await shift(0);
  await until(async () => Object.values(await get('calendarItems')).flat().some((x) => x.title === 'History revision'), 'the new events');
  assert.equal((await get('block')).plan, undefined);
  await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'end' }));
  await page.bringToFront(); await tick(); await sleep(2500);
  assert.equal(await get('block') ?? null, null);
  assert.equal(await sw.evaluate(() => chrome.declarativeNetRequest.getDynamicRules().then((r) => r.length)), 0);
  events = [...before, ['later', 'Biology revision', Date.now() - MIN, 60]]; await shift(0);
  await until(async () => (await get('block'))?.task === 'Biology revision', 'a later event to still start');
  await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'end' }));
  events = before; await shift(0); await sleep(1500);
  assert.equal(await get('block') ?? null, null);
  ok('ending your own session keeps everything on now off, and something new still starts');

  // 9. Breaks and activities never lock you in
  await page.bringToFront();
  await shift(65); // moved events count as new ones, so nothing here has been turned down
  await until(async () => (await get('calendarItems')) && Object.values(await get('calendarItems')).flat().some((x) => x.title === 'Lunch' && x.start < Date.now()), 'lunch to start');
  await tick(); await sleep(2000);
  assert.equal(await get('block') ?? null, null);
  ok('nothing locks you in at lunch, even inside a study block');

  // 10. Removing it
  await site.bringToFront(); await site.reload(); await site.locator('.planner-pills button').first().click();
  await site.locator('.cal-settings li', { hasText: 'School' }).getByRole('button', { name: 'Remove' }).click();
  await until(async () => (await get('calendars')).length === 1, 'the calendar to go');
  assert.ok(!JSON.stringify(await sw.evaluate(() => chrome.storage.local.get(null))).includes('secret-abc'));
  ok('removing a calendar removes its link and events');
  assert.deepEqual(errors, []); ok('no errors in the service worker or pages');
} catch (e) { failed = e; console.error(e, errors); }
finally { await ctx?.close().catch(() => {}); try { process.kill(-web.pid); } catch { /* already gone */ } server.close(); }
process.exit(failed ? 1 : 0);
