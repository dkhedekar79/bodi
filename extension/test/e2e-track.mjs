// Extension usage events: the right ones fire with the right properties, and no URL or page text ever goes out.
// Run: node test/e2e-track.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { TRACK_EVENTS } from '../lib/core.js';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const posts = [];
const server = http.createServer((req, res) => {
  const body = []; req.on('data', (d) => body.push(d)); req.on('end', () => {
    const raw = Buffer.concat(body).toString();
    if (req.url === '/i/v0/e/') { posts.push({ ...JSON.parse(raw), _raw: raw }); res.setHeader('content-type', 'application/json'); return res.end('{"status":"Ok"}'); }
    if (req.url === '/chat' || req.url === '/classify') {
      res.setHeader('content-type', 'application/json');
      const meta = { model: req.url === '/chat' ? 'claude-haiku-5-5' : 'claude-haiku-5-5', input_tokens: 812, output_tokens: 61, cost_usd: 0.000112 };
      if (req.url === '/classify') return res.end(JSON.stringify({ ok: true, on_task: false, why: 'unrelated entertainment video', quota: { used: 1, limit: 20 }, meta }));
      return res.end(JSON.stringify({ ok: true, reply: 'Ok. One ugly sentence.', quota: { used: 1, limit: 50 }, meta }));
    }
    res.setHeader('content-type', 'text/html');
    const t = new URL(req.url, 'http://x').searchParams.get('t') || 'Page';
    res.end(`<!doctype html><title>${t}</title><body style="font:20px Georgia;padding:40px"><h1>${t}</h1><p>Secret page text that must never leave.</p>`);
  });
}).listen(0);
const port = server.address().port;
const base = `http://localhost:${port}`, work = `http://127.0.0.1:${port}`;

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-trk-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1100, height: 700 },
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const errors = []; sw.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const id = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// On a fresh install Bodi opens his welcome page. Close it so it can't get in the way of the test.
const closeWelcome = async () => { let seen = 0; for (let i = 0; i < 20 && seen < 2; i++) { for (const w of ctx.pages().filter((p) => /welcome\.html|onboard\.html/.test(p.url()))) { await w.close(); seen++; } await sleep(250); } };
await closeWelcome();
const bubble = (p) => p.locator('#bodi-root-7f3a');
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
const names = () => posts.map((p) => p.event);
const setCfg = (settings) => sw.evaluate(async ([port, settings]) => chrome.storage.local.set({
  dev: { workerUrl: `http://127.0.0.1:${port}`, secret: 's', trackUrl: `http://127.0.0.1:${port}`, trackKey: 'phc_test', noWelcome: true }, settings }), [port, settings]);

await setCfg({ limit: 'redirect', redirectSeconds: 2, blocklist: ['localhost/shorts'], aiEnabled: true, shareUsage: true });
const ext = await ctx.newPage(); await ext.goto(`chrome-extension://${id}/popup/popup.html`);
const send = (m) => ext.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
const w = await ctx.newPage(); await w.goto(work + '/essay?t=Essay');
const wid = await sw.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url.startsWith(u)).id, work + '/essay');

await send({ type: 'start', task: 'the intro', workTabId: wid, length: 25 }); await sleep(600);
await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); block.drifts = 1; await chrome.storage.local.set({ block }); }); // the next drift is the second, so Bodi closes it
assert.ok(names().includes('lock_in_start')); assert.equal(posts.find((p) => p.event === 'lock_in_start').properties.length, 25);
ok('lock_in_start with length');

// local drift, redirect
const s1 = await ctx.newPage(); await s1.goto(base + '/shorts/abc?t=Secret%20Shorts%20Title'); await s1.bringToFront();
await s1.waitForEvent('close', { timeout: 12000 }); await sleep(800);
let d = posts.find((p) => p.event === 'drift_detected');
assert.deepEqual([d.properties.source, d.properties.category], ['local', 'other']);
assert.ok(names().includes('nudge_shown')); const rd = posts.find((p) => p.event === 'redirect'); assert.ok(rd && rd.properties.seconds >= 1 && rd.properties.seconds <= 10, 'redirect has seconds-to-back');
ok('drift_detected (local, category), nudge_shown, redirect');

// snooze -> nudge_action
await setCfg({ limit: 'nudge', blocklist: ['localhost/shorts'], aiEnabled: false, shareUsage: true });
const s2 = await ctx.newPage(); await s2.goto(base + '/shorts/two?t=Another'); await s2.bringToFront();
await bubble(s2).waitFor({ state: 'attached', timeout: 8000 });
await s2.evaluate(() => document.getElementById('bodi-root-7f3a').shadowRoot.querySelector('[data-id=snooze]').click()); await sleep(800);
assert.ok(posts.some((p) => p.event === 'nudge_action' && p.properties.action === 'snooze'));
ok('nudge_action snooze');
await s2.close();

// ignore: bubble shown, then user leaves
for (let t = 0; t < 4; t++) { // a handler may overwrite our edit: retry until it sticks
  await sleep(1200);
  await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); block.snoozeUntil = 0; await chrome.storage.local.set({ block }); });
  await sleep(300);
  if ((await sw.evaluate(async () => (await chrome.storage.local.get('block')).block.snoozeUntil)) === 0) break;
}
const s3 = await ctx.newPage(); await s3.goto(base + '/shorts/three?t=Third'); await s3.bringToFront();
await bubble(s3).waitFor({ state: 'attached', timeout: 8000 });
await s3.goto(base + '/fine?t=Fine'); await sleep(1500);
assert.ok(posts.some((p) => p.event === 'nudge_action' && p.properties.action === 'ignore'));
ok('nudge_action ignore when the user moves on');
await s3.close();

// AI drift
await setCfg({ limit: 'nudge', blocklist: ['localhost/shorts'], aiEnabled: true, shareUsage: true });
const s4 = await ctx.newPage(); await s4.goto(base + '/watch?t=Random%20video'); await s4.bringToFront();
await bubble(s4).waitFor({ state: 'attached', timeout: 14000 });
assert.ok(posts.some((p) => p.event === 'drift_detected' && p.properties.source === 'ai'));
const ai = posts.find((p) => p.event === 'ai_call');
assert.deepEqual([ai.properties.endpoint, ai.properties.model, ai.properties.input_tokens, ai.properties.output_tokens, ai.properties.cost_usd], ['classify', 'claude-haiku-5-5', 812, 61, 0.000112]);
ok('drift_detected (ai) and ai_call with endpoint, model, tokens, cost');
await s4.close();

// chat
const page = await ctx.newPage(); await page.goto(work + '/docs?t=Docs'); await page.bringToFront();
await send({ type: 'open-chat' }); await page.locator('#bodi-chat-5c1d').waitFor({ state: 'attached' });
const ask = (t) => page.evaluate((t) => { const i = document.getElementById('bodi-chat-5c1d').shadowRoot.getElementById('q'); i.value = t; i.closest('form').requestSubmit(); }, t);
await ask('how long left'); await sleep(700); await ask("I can't start"); await sleep(1200);
const cs = posts.filter((p) => p.event === 'chat_sent').map((p) => [p.properties.local, p.properties.command]);
assert.deepEqual(cs, [[true, 'time'], [false, undefined]]);
assert.ok(names().includes('chat_open'));
ok('chat_open, chat_sent (local command vs model)');

// undo + abandon
await send({ type: 'end' }); await sleep(600);
const ab = posts.find((p) => p.event === 'block_abandon'); assert.ok(ab && ab.properties.length === 25);
ok('block_abandon with minutes_done');
await send({ type: 'start', task: 'again', workTabId: wid, length: 25 }); await sleep(400);
for (let t = 0; t < 4 && !names().includes('block_complete'); t++) {
  await sw.evaluate(async () => { const { block } = await chrome.storage.local.get('block'); if (block) { block.endsAt = Date.now() - 1000; await chrome.storage.local.set({ block }); chrome.alarms.create('tick', { when: Date.now() + 200, periodInMinutes: 0.5 }); } });
  await sleep(2200);
}
const bc = posts.find((p) => p.event === 'block_complete'); assert.ok(bc && bc.properties.length === 25 && 'minutes_off' in bc.properties);
ok('block_complete with length and minutes_off');

// privacy invariants
for (const p of posts) {
  assert.ok(TRACK_EVENTS[p.event], 'known event ' + p.event);
  const allowed = new Set([...TRACK_EVENTS[p.event], '$lib', 'ext_version', '$geoip_disable']);
  for (const k of Object.keys(p.properties)) assert.ok(allowed.has(k), `${p.event} has unexpected property ${k}`);
  assert.match(p.distinct_id, /^[0-9a-f-]{36}$/);
}
const blob = posts.map((p) => p._raw).join('\n');
for (const bad of ['localhost', '127.0.0.1', '://', 'Secret', 'Shorts', 'Random video', 'the intro', 'Essay', 'unrelated entertainment', 'must never leave']) assert.ok(!blob.includes(bad), 'leaked: ' + bad);
ok(`no URL, title, task or page text in any of the ${posts.length} events sent`);

// toggle off
const before = posts.length;
await setCfg({ limit: 'nudge', blocklist: [], aiEnabled: false, shareUsage: false });
await send({ type: 'start', task: 'x', workTabId: wid, length: 25 }); await sleep(900);
await send({ type: 'end' }); await sleep(900);
assert.equal(posts.length, before);
ok('"Share anonymous usage" off: nothing is sent');

assert.deepEqual(errors, []); ok('no console errors');
console.log('events seen:', [...new Set(names())].join(', '));
await ctx.close(); server.close();
