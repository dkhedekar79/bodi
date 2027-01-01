// The extension and the backend together, in a real Chromium, with a scripted stand-in for the AI model.
// Starts web/ itself, with its in-memory store. Run `npm ci` in web/ once, then:
//   CHROME=/path/to/chrome node extension/test/e2e-cloud.mjs [--shots dir]
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const WEB = path.resolve(EXT, '../web');
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
async function until(fn, what, ms = 15000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await sleep(200); } }

// ---------- the stand-in model ----------
const seen = [];
const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const model = http.createServer(async (req, res) => {
  let body = ''; for await (const c of req) body += c;
  const { messages } = JSON.parse(body);
  const goal = JSON.parse(messages[1].content).request;
  const results = messages.filter((m) => m.role === 'tool').map((m) => JSON.parse(m.content));
  seen.push({ goal, results, first: JSON.parse(messages[1].content) });
  let message;
  if (/close the videos/.test(goal)) {
    if (!results.length) message = { content: null, tool_calls: [call('a', 'list_tabs', {})] };
    else if (results.length === 1) message = { content: null, tool_calls: [call('b', 'close_tabs', { tabIds: results[0].tabs.filter((t) => /Funny video/.test(t.title)).map((t) => t.id) })] };
    else message = { content: results[1].ok ? 'Closed the videos.' : results[1].unanswered ? 'No answer, so I left them.' : 'Left them open.' };
  } else if (/read my notes/.test(goal)) {
    if (!results.length) message = { content: null, tool_calls: [call('c', 'list_tabs', { query: 'Notes' })] };
    else if (results.length === 1) message = { content: null, tool_calls: [call('d', 'get_page_text', { tabId: results[0].tabs[0].id })] };
    else message = { content: `Your notes say: ${/mitochondria[^.]*/.exec(JSON.stringify(results[1]))[0]}.` };
  } else if (/break/.test(goal)) message = results.length ? { content: 'Break started.' } : { content: null, tool_calls: [call('e', 'start_break', { duration: 5 })] };
  else message = { content: 'Hello.' };
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify({ model: 'stand-in', usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }, choices: [{ message }] }));
}).listen(0);
const pages = http.createServer((req, res) => {
  res.setHeader('content-type', 'text/html');
  const t = req.url.startsWith('/video') ? 'Funny video' : 'Notes';
  res.end(`<!doctype html><title>${t}</title><body style="font:20px Georgia;padding:40px;background:#fff"><h1>${t}</h1><p>The mitochondria is the powerhouse of the cell.</p>`);
}).listen(0);
const base = `http://localhost:${pages.address().port}`;

// ---------- the backend ----------
const PORT = 3177, SITE = `http://localhost:${PORT}`;
const web = spawn('npx', ['next', 'dev', '-p', String(PORT)], {
  cwd: WEB, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, SUPABASE_URL: '', DATABASE_URL: '', ELEVENLABS_API_KEY: '', GROQ_API_KEY: '', NEBIUS_API_KEY: 'x', NEBIUS_MODEL_ID: 'stand-in', NEBIUS_BASE_URL: `http://localhost:${model.address().port}/v1` },
});
let webLog = ''; web.stdout.on('data', (d) => (webLog += d)); web.stderr.on('data', (d) => (webLog += d));

const errors = [];
let ctx, failed;
try {
  await until(() => fetch(`${SITE}/api/status`).then((r) => r.ok, () => false), 'the backend to start', 60000);
  ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-cloud-')), {
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1100, height: 760 },
  });
  let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent('serviceworker');
  sw.on('console', (m) => { if (m.type() === 'error') errors.push('sw: ' + m.text()); });
  const id = new URL(sw.url()).host;
  await sleep(2500);
  for (const p of ctx.pages().filter((p) => /onboarding|chrome-error/.test(p.url()))) await p.close();
  const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
  const shot = async (p, name) => { if (shotsDir) { await sleep(500); await p.screenshot({ path: `${shotsDir}/${name}.png` }); } };

  // 1. A workspace on the site, then pairing from the extension's Settings
  const site = await ctx.newPage();
  await site.goto(`${SITE}/privacy`);
  const siteApi = (p, body, method = body ? 'POST' : 'GET') => site.evaluate(async ([p, body, method]) => { const r = await fetch('/api' + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { ...(await r.json()), http: r.status }; }, [p, body, method]);
  const terms = /TERMS_VERSION\s*=\s*"([^"]+)"/.exec(fs.readdirSync(path.join(WEB, 'lib')).map((f) => fs.readFileSync(path.join(WEB, 'lib', f), 'utf8')).join('\n'))?.[1];
  const started = await siteApi('/start', { name: 'Sam', acceptTerms: true, termsVersion: terms });
  assert.ok(started.http < 300, JSON.stringify(started));
  // The setup page was open before Bodi pointed at it, so it can't see him yet. A code from his popup is all it takes.
  await sw.evaluate((webUrl) => chrome.storage.local.set({ webUrl }), SITE);
  const popup = await ctx.newPage();
  popup.on('pageerror', (e) => errors.push('popup: ' + e.message));
  await popup.goto(`chrome-extension://${id}/popup/popup.html`);
  await popup.waitForSelector('#connect:not([hidden])');
  const code = await until(async () => { const t = await popup.textContent('#paircode'); return /^([A-Z2-7]{5}-){5}[A-Z2-7]$/.test(t) && t; }, 'a code in the popup');
  await shot(popup, '0-code');
  assert.equal((await siteApi('/pair/claim', { pairingCode: 'WRONG-CODE' })).http, 400);
  assert.equal((await siteApi('/pair', { pairingCode: code, wait: true })).waiting, true, 'nobody gets a token for a code that is not claimed');
  await sleep(3000); assert.equal(await get('pairing'), undefined);
  ok('a wrong code is refused, and nothing connects until the code is claimed');
  await site.goto(`${SITE}/onboarding?step=chrome`);
  await site.click('summary:has-text("Use a code")'); await site.fill('#paste-code', code); await site.click('.paste-code button');
  await until(() => get('pairing'), 'the browser to connect', 15000);
  await popup.waitForSelector('#connect', { state: 'hidden' });
  ok("the popup's code, pasted into the setup page, connects this browser");
  assert.equal((await siteApi('/pair', { pairingCode: code })).http, 401);
  ok('the code works once');
  await popup.close();
  const settings = await ctx.newPage();
  settings.on('pageerror', (e) => errors.push('settings: ' + e.message));
  await settings.goto(`chrome-extension://${id}/app/app.html#settings`);
  await settings.waitForSelector('#w-on:not([hidden])');
  await settings.evaluate(() => document.getElementById('web-sec').scrollIntoView());
  await shot(settings, '1-connected');
  await site.reload();
  await until(() => site.evaluate(() => document.documentElement.dataset.bodiPaired === '1'), 'the site to see the extension');
  ok('the site sees the paired extension');

  // 2. Only Bodi's own site may change things
  const work = await ctx.newPage(); await work.goto(base + '/notes');
  assert.equal(await work.evaluate(() => document.documentElement.dataset.bodiExtension), undefined);
  ok('other sites cannot tell Bodi is installed');
  const bridge = (type, extra = {}) => site.evaluate(([type, extra]) => new Promise((res) => { const id = crypto.randomUUID(); addEventListener('message', function f(e) { if (e.data?.source === 'bodi-extension' && e.data.id === id) { removeEventListener('message', f); res(e.data); } }); postMessage({ source: 'bodi-site', type, id, ...extra }, location.origin); }), [type, extra]);
  const lists = await bridge('set_settings', { settings: { blockText: `${'example.org'}\nlocalhost.test/video`, allowText: 'khanacademy.org' } });
  assert.deepEqual(lists.data.alwaysBlock, ['example.org', 'localhost.test/video']);
  assert.deepEqual((await get('settings')).allowlist, ['khanacademy.org']);
  ok("the site's block and allow lists reach the extension");

  assert.ok(Array.isArray((await bridge('today')).data.sites));
  ok("the site can show where today's time went");

  // 3. A block started on the site runs in the extension, and its events come back
  assert.equal((await siteApi('/commands', { type: 'start_focus', payload: { task: 'biology notes', duration: 25 } })).http, 201);
  await bridge('poll');
  const block = await until(() => get('block'), 'the block to start');
  assert.equal(block.task, 'biology notes'); assert.equal(block.length, 25);
  await until(async () => (await siteApi('/session')).session?.status === 'active', 'the site to see the block');
  ok('a block started on the site runs in the extension');

  // 4. The agent reads a page
  const ext = await ctx.newPage(); await ext.goto(`chrome-extension://${id}/popup/popup.html`);
  const chat = (text, history = []) => ext.evaluate(([text, history]) => chrome.runtime.sendMessage({ type: 'chat-send', text, history }), [text, history]);
  let r = await chat('read my notes please', [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hey.' }, { role: 'user', content: 'read my notes please' }]);
  assert.match(r.reply, /mitochondria is the powerhouse/);
  assert.deepEqual(seen.find((s) => /read my notes/.test(s.goal)).first.conversation, [{ from: 'them', text: 'hi' }, { from: 'bodi', text: 'Hey.' }]);
  ok('chat goes to the agent, which reads an open tab: ' + r.reply);

  // 5. Closing tabs: no, then yes, by clicking the card on the page
  const open = async () => { const p = await ctx.newPage(); await p.goto(base + '/video/1'); return p; };
  let video = await open();
  await work.bringToFront();
  const card = () => work.locator('#bodi-approval-4b7');
  const click = async (yes) => { await card().waitFor({ state: 'attached' }); await sleep(400); await shot(work, yes ? '3-approve' : '2-approval'); await work.mouse.click(550 - 195 + (yes ? 75 : 215), 18 + 18 + 24 + 6 + 21 + 14 + 19); };
  let pending = chat('close the videos'); await click(false); r = await pending;
  assert.equal(r.reply, 'Left them open.'); assert.ok(!video.isClosed());
  ok('"No, keep them" closes nothing');
  pending = chat('close the videos'); await click(true); r = await pending;
  assert.equal(r.reply, 'Closed the videos.'); assert.ok(video.isClosed());
  assert.equal((await get('log'))[0].title, 'Funny video');
  r = await chat('undo');
  assert.match(r.reply, /Brought back 1 tab/);
  ok('"Yes" closes them, and undo brings them back');

  // 6. A page cannot press Yes for you
  await until(() => ctx.pages().find((p) => p.url().includes('/video/1')), 'the reopened tab');
  await work.bringToFront(); pending = chat('close the videos'); await card().waitFor({ state: 'attached' });
  assert.equal(await work.evaluate(() => document.getElementById('bodi-approval-4b7').shadowRoot), null);
  await click(false); await pending;
  ok('the page has no way into the yes/no card');

  // 7. A break stops the clock and it starts again by itself
  const before = await get('block');
  r = await chat('give me a break');
  let b = await get('block');
  assert.equal(b.paused, true); assert.ok(b.breakUntil > Date.now()); assert.ok(b.remainingMs > 24 * 60000);
  await until(async () => (await siteApi('/session')).session?.status === 'break', 'the site to see the break');
  await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); block.breakUntil = Date.now() - 1; await chrome.storage.local.set({ block }); chrome.alarms.create('breakEnd', { when: Date.now() + 200 }); });
  b = await until(async () => { const x = await get('block'); return x.paused ? null : x; }, 'the break to end', 45000);
  assert.ok(b.endsAt > before.endsAt); assert.equal(b.breakUntil, 0);
  await until(async () => (await siteApi('/session')).session?.status === 'active', 'the site to see the block resume');
  ok('a break pauses the block and it picks up again on its own');

  // 8. Ending it, and the history the site keeps
  await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'end' }));
  await until(async () => (await siteApi('/session')).session?.status === 'stopped', 'the site to see the end');
  ok('ending a block reaches the site');

  // A stopwatch started on the site: a break holds its time, "Back to it" carries on, and ending it finishes it
  const watch = { task: 'Stopwatch task', duration: 90, stopwatch: true };
  const live = async () => (await siteApi('/session')).session;
  const order = async (type, payload) => { await siteApi('/commands', { type, payload }); await bridge('poll'); };
  await order('start_focus', watch);
  await until(async () => (await live())?.stopwatch && (await live()).status === 'active', 'the site to see the stopwatch');
  await sw.evaluate(async () => { const { block: x } = await chrome.storage.local.get('block'); x.startedAt -= 600000; x.endsAt -= 600000; await chrome.storage.local.set({ block: x }); });
  await order('start_break', { duration: 5 });
  await until(async () => (await live()).status === 'break', 'the stopwatch break');
  await order('start_focus', watch);
  const on = await until(async () => { const s = await live(); return s.status === 'active' ? s : null; }, 'the stopwatch to carry on');
  const so = Date.now() - Date.parse(on.startedAt);
  assert.ok(on.stopwatch && so > 595000 && so < 660000, `ten minutes kept, got ${so}`);
  await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'end' }));
  const over = await until(async () => { const s = await live(); return s.status === 'active' ? null : s; }, 'the stopwatch to end');
  assert.equal(over.status, 'completed'); assert.ok(over.duration >= 10 && over.duration <= 11);
  ok('a stopwatch from the site counts up in Chrome, keeps its time over a break, and ends finished');

  // 9. Chat from the site's lock-in tab
  await siteApi('/commands', { type: 'agent_task', payload: { text: 'read my notes again' } });
  await bridge('poll');
  await until(async () => JSON.stringify((await siteApi('/me')).events).includes('powerhouse'), 'the reply in the site feed');
  ok("a request typed on the site runs here and the reply goes back to the site's chat");

  // 10. Revoked on the site: the extension forgets its token and keeps working alone
  await siteApi('/disconnect', {});
  await sw.evaluate(() => chrome.alarms.create('tick', { when: Date.now() + 100, periodInMinutes: 0.5 }));
  await until(async () => !(await get('pairing')), 'the extension to unpair', 40000);
  await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'start', task: 'alone', length: 25 }));
  assert.equal((await get('block')).task, 'alone');
  ok('after disconnecting on the site, blocks still run on their own');

  assert.deepEqual(errors, []);
  ok('no errors in the service worker or pages');
} catch (e) { failed = e; console.error(e); console.error(errors, webLog.slice(-1500)); }
finally {
  await ctx?.close().catch(() => {});
  try { process.kill(-web.pid); } catch { /* already gone */ }
  model.close(); pages.close();
}
process.exit(failed ? 1 : 0);
