// The Bodi app: Home, Focus, Recap, Insights (to the second), Set up (plan, ask first, run, undo, recipes), Memory, Rules with schedules, Settings.
// Run: node test/e2e-app.mjs [--shots dir]
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const EXT = path.resolve(new URL('..', import.meta.url).pathname);
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const planCalls = []; const created = []; const trashed = [];
const server = http.createServer((req, res) => {
  const chunks = []; req.on('data', (d) => chunks.push(d)); req.on('end', () => {
    const raw = Buffer.concat(chunks).toString(); const body = raw && raw[0] === '{' ? JSON.parse(raw) : {};
    const json = (o, code = 200) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    if (req.url === '/plan') {
      planCalls.push(body);
      const U = (p, t) => `http://127.0.0.7:${port}/${p}?t=${t}`;
      const known = (body.habits || []).find((h) => h.title === 'Revise a subject');
      if (/revise/.test(body.request)) {
        if (body.feedback) return json({ ok: true, reply: 'Spec and Maths Genie it is.', title: 'Revise a subject', matched: '', ask: '', steps: [{ name: 'open_tabs', args: { urls: [U('spec', 'AQA%20spec'), U('mathsgenie', 'Maths%20Genie')], group_title: 'Revision' } }, { name: 'start_block', args: { task: 'Revision', minutes: 45 } }] });
        if (known) return json({ ok: true, reply: 'Same as your physics setup.', title: 'Revise a subject', matched: known.id, ask: '', steps: [{ name: 'open_tabs', args: { urls: [U('chem-spec', 'Chem%20spec'), U('mathsgenie', 'Maths%20Genie')], group_title: 'Revision' } }, { name: 'start_block', args: { task: 'Revision', minutes: 45 } }] });
        return json({ ok: true, reply: "Physics revision. I'll open a past paper search and start a 45.", title: 'Revise a subject', matched: '', ask: 'Which exam board, and which pages do you want open?', steps: [{ name: 'open_tabs', args: { urls: [U('papers', 'Past%20papers')], group_title: 'Revision' } }, { name: 'start_block', args: { task: 'Revision', minutes: 45 } }] });
      }
      return json({ ok: true, reply: "Calc homework. I'll make a scratch doc, open Desmos, and start a 45.", steps: [
        { name: 'create_file', args: { kind: 'doc', title: 'Calc problem set 4: scratch', starter: '- Problem 1\n- Problem 2' } },
        { name: 'open_tabs', args: { urls: [`http://127.0.0.7:${port}/desmos?t=Desmos`, `http://127.0.0.7:${port}/textbook?t=Textbook`], group_title: 'Calc' } },
        { name: 'start_block', args: { task: 'Calc problem set 4', minutes: 45 } }], quota: { used: 1, limit: 20 } });
    }
    if (req.url === '/drive/v3/files' && req.method === 'POST') { created.push(body); return json({ id: 'file' + created.length }); }
    if (/^\/drive\/v3\/files\/\w+$/.test(req.url) && req.method === 'PATCH') { trashed.push(req.url); return json({}); }
    if (/:batchUpdate$/.test(req.url)) return json({ replies: [{}] });
    res.setHeader('content-type', 'text/html');
    res.end(`<!doctype html><title>${new URL(req.url, 'http://x').searchParams.get('t') || 'Page'}</title><body>x</body>`);
  });
}).listen(0);
const port = server.address().port;
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-app-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1280, height: 860 },
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const errors = []; sw.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const id = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
{ let seen = 0; for (let i = 0; i < 20 && seen < 2; i++) { for (const w of ctx.pages().filter((p) => /welcome\.html|onboard\.html/.test(p.url()))) { await w.close(); seen++; } await sleep(250); } }
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);
const shot = async (p, name) => { await sleep(500); if (shotsDir) await p.screenshot({ path: `${shotsDir}/${name}.png`, fullPage: false }); };
await sw.evaluate(async (port) => chrome.storage.local.set({ dev: { workerUrl: `http://127.0.0.1:${port}`, secret: 's', googleDrive: `http://127.0.0.1:${port}/drive/v3`, googleDocs: `http://127.0.0.1:${port}/docs/v1`, fakeToken: 't', docViewBase: `http://127.0.0.5:${port}/view/`, noWelcome: true }, settings: { limit: 'redirect', blocklist: ['reddit.com'], aiEnabled: false, nudgeLevel: 'off' } }), port);

// give Bodi something to have watched: a page open for a few real seconds, with a few clicks
const work = await ctx.newPage(); await work.goto(`http://127.0.0.1:${port}/essay?t=Econ%20notes`); await work.bringToFront();
await sleep(500); await work.mouse.click(300, 300); await sleep(7000);
const app = await ctx.newPage(); app.on('pageerror', (e) => errors.push('app: ' + e.message)); await app.setViewportSize({ width: 1280, height: 860 });
await app.goto(`chrome-extension://${id}/app/app.html#home`); await sleep(1500);

// 1. Home
assert.match(await app.textContent('.sky h1'), /Morning|Afternoon|Evening|Up late/);
await app.fill('#h-new', 'calc problem set 4; econ essay'); await app.press('#h-new', 'Enter'); await sleep(800);
assert.equal(await app.locator('#h-tasks li').count(), 2);
assert.match(await app.textContent('#h-say'), /2 things on the list/);
await app.click('#h-tasks input'); await sleep(700); assert.match(await app.textContent('#h-say'), /1 thing on the list/);
await shot(app, 'app-01-home'); ok('Home: add what needs to get done, check it off, Bodi\'s line updates');

// 2. Focus and recap
await app.fill('#h-task', 'econ essay'); await app.click('#h-go'); await app.waitForURL(/#focus/); await sleep(1200);
assert.match(await app.textContent('#f-left'), /^2[45]:\d\d$/); assert.equal(await app.textContent('.focus-task'), 'econ essay');
await app.click('#f-pause'); await sleep(900); assert.equal(await app.textContent('#f-state'), 'Paused'); await app.click('#f-pause'); await sleep(700);
await shot(app, 'app-02-focus');
app.once('dialog', (d) => d.accept()); await app.click('#f-end'); await app.waitForURL(/#recap/); await sleep(900);
assert.match(await app.textContent('.recap-h'), /still counts|Nice work/); assert.equal((await get('recaps')).length, 1); assert.equal((await get('recaps'))[0].task, 'econ essay');
await shot(app, 'app-03-recap'); ok('Focus: start, pause, resume and end a block; the recap saves and shows');

// 3. Insights, to the second
await app.goto(`chrome-extension://${id}/app/app.html#insights`); await sleep(1500);
await app.click('#i-range button[data-r="1"]'); await sleep(400);
const webT = () => app.evaluate(() => document.querySelectorAll('#i-tiles .tile .v')[2].textContent);
const t1 = await webT();
assert.ok(/\d+m \d\ds|\d+s/.test(t1), 'time on the web to the second: ' + t1);
assert.match(await app.textContent('#i-sites'), /127\.0\.0\.1/);
await sleep(2300); const t2 = await webT();
assert.notEqual(t1, t2, 'today ticks live: ' + t1 + ' -> ' + t2);
assert.equal(await app.locator('#i-hours .h').count(), 24);
await app.click('#i-range button[data-r="7"]'); await sleep(500); assert.equal(await app.locator('#i-trend-c').isVisible(), true); assert.equal(await app.locator('#i-trend .d').count(), 7);
assert.equal(await app.locator('.three p').count(), 3);
await shot(app, 'app-04-insights'); ok('Insights: to the second and ticking live, 24-hour chart, sites, 7-day trend, weekly three-liner (' + t1 + ' on the web)');
const act = Object.values(await get('activity'))[0].sites['127.0.0.1'];
assert.ok(act.ms >= 6000 && act.ms <= 30000, 'recorded about the right time: ' + act.ms + 'ms'); assert.ok(act.clicks >= 1);
ok('the time Bodi recorded (' + (act.ms / 1000).toFixed(1) + 's, ' + act.clicks + ' click) is accurate');

// 4. Set up anything
await app.goto(`chrome-extension://${id}/app/app.html#setup?task=calc%20problem%20set%204%2C%20due%20tonight`); await sleep(1000);
assert.equal(await app.inputValue('#p-text'), 'calc problem set 4, due tonight');
await app.click('#p-go'); await app.waitForSelector('#plan-card:not([hidden])', { timeout: 6000 });
assert.equal(planCalls.length, 1); assert.ok(planCalls[0].tabs.every((t) => !('url' in t)), 'only titles and sites are sent as tab context');
const steps = await app.locator('#plan-card .steps li').allTextContents();
assert.equal(steps.length, 3); assert.match(steps[0], /Google Doc: "Calc problem set 4: scratch"/); assert.match(steps[1], /Open 2 pages in a group called "Calc"/); assert.match(steps[2], /45 minute block/);
assert.equal(await app.locator('#plan-card .ask').isVisible(), true);
await shot(app, 'app-05-plan'); ok('Set up: from "calc problem set 4" Bodi plans a doc, tabs and a block');
assert.equal(created.length, 0, 'nothing made before the yes');
await app.click('#plan-always'); await app.waitForSelector('#plan-undo', { timeout: 8000 }); await sleep(800);
assert.equal(created.length, 1); assert.equal(created[0].mimeType, 'application/vnd.google-apps.document'); assert.equal(created[0].name, 'Calc problem set 4: scratch');
const tabs = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => ({ url: t.url, g: t.groupId })));
const calc = tabs.filter((t) => t.url.includes('127.0.0.7')); assert.equal(calc.length, 2); assert.ok(new Set(calc.map((t) => t.g)).size === 1 && calc[0].g > 0);
assert.ok(tabs.some((t) => t.url.includes('/view/file1/edit')), 'the new doc is open');
assert.equal((await get('block')).length, 45); assert.equal((await get('block')).task, 'calc problem set 4, due tonight');
assert.equal((await get('consent')).create_doc, 'always');
ok('plan ran: doc created in Drive, 2 tabs grouped as "Calc", 45 minute block started; "just do it" remembered');
await app.bringToFront(); await app.click('#plan-undo'); await sleep(1500);
assert.equal(trashed.length, 1); assert.ok(!(await get('block'))); assert.ok(!(await sw.evaluate(async () => (await chrome.tabs.query({})).some((t) => t.url.includes('127.0.0.7')))));
ok('Undo all of it: doc trashed, tabs closed, block ended');

// 4b. Learning: a first time asks how you'd want it, remembers the answer, and the next subject comes out your way
await app.goto(`chrome-extension://${id}/app/app.html#setup`); await sleep(800);
await app.fill('#p-text', 'revise physics'); await app.click('#p-go'); await app.waitForSelector('#plan-card:not([hidden])', { timeout: 6000 });
assert.equal(await app.textContent('#plan-card .badge'), 'First time');
assert.equal(await app.locator('#plan-how').isVisible(), true); assert.match(await app.textContent('#plan-card .fl > span'), /exam board/);
await shot(app, 'app-06-first-time');
await app.fill('#plan-how', 'open my AQA spec and mathsgenie.co.uk'); await app.click('#plan-redo');
await app.waitForFunction(() => /remember this next time/.test(document.getElementById('plan-card').textContent), null, { timeout: 6000 });
const fb = planCalls[planCalls.length - 1]; assert.equal(fb.feedback, 'open my AQA spec and mathsgenie.co.uk'); assert.equal(fb.previous.length, 2, 'the plan being changed goes back with the feedback');
assert.equal((await app.locator('#plan-card .steps li').allTextContents()).length, 2);
await app.click('#plan-yes'); await app.waitForSelector('#plan-undo', { timeout: 8000 }); await sleep(500);
assert.match(await app.textContent('#plan-out'), /remember how you like "Revise a subject"/);
const saved = (await get('setups')).find((x) => x.title === 'Revise a subject');
assert.ok(saved && /mathsgenie/.test(saved.how) && saved.steps.length === 2 && saved.uses === 1);
ok('first time: Bodi said so, asked how you want it, rebuilt the plan from your answer, and saved it');
await app.bringToFront(); await app.click('#plan-undo'); await sleep(1000);
await app.fill('#p-text', 'revise chemistry'); await app.click('#p-go'); await app.waitForFunction(() => (document.querySelector('#plan-card .badge') || {}).textContent === 'Your usual', null, { timeout: 6000 });
const next = planCalls[planCalls.length - 1];
assert.ok(next.habits.some((h) => h.id === saved.id && /AQA spec/.test(h.how)), 'what you taught it travels with the next request');
assert.equal(await app.locator('#plan-how').count(), 0); assert.equal(await app.locator('#plan-change').isVisible(), true);
ok('next subject: Bodi recognises the kind of job and does it your usual way, with no questions');
await app.click('#plan-yes'); await app.waitForSelector('#plan-undo', { timeout: 8000 }); await sleep(500);
assert.equal((await get('setups')).find((x) => x.id === saved.id).uses, 2); assert.match(await app.textContent('#plan-out'), /updated how I do/);
await app.bringToFront(); await app.click('#plan-undo'); await sleep(800);
// recipes: what it has learned, editable
await app.reload(); await sleep(800);
assert.equal(await app.locator('#s-body .chip[data-title]').first().isVisible(), true);
await app.click('[data-tab=recipes]'); await sleep(400);
assert.ok((await app.locator('#rc-list [data-id]').count()) >= 2);
const card = app.locator(`#rc-list [data-id="${saved.id}"]`); await card.locator('[data-edit]').click(); await card.locator('textarea').fill('just the spec'); await card.locator('[data-save]').click(); await sleep(400);
assert.equal((await get('setups')).find((x) => x.id === saved.id).how, 'just the spec');
app.once('dialog', (d) => d.accept()); await app.locator(`#rc-list [data-id="${saved.id}"] [data-del]`).click(); await sleep(500);
assert.ok(!(await get('setups')).some((x) => x.id === saved.id));
await shot(app, 'app-07-recipes');
ok('Recipes: edit what it learned, forget it');

// 5. Memory
await app.goto(`chrome-extension://${id}/app/app.html#memory`); await sleep(800);
await app.fill('#m-new', 'Tough love works on me.'); await app.click('#m-add button[type=submit]'); await sleep(500);
assert.equal((await get('memoryNotes'))[0].text, 'Tough love works on me.');
await app.locator('#m-mine [data-del]').first().click(); await sleep(400); assert.equal((await get('memoryNotes')).length, 0);
ok('Memory: add a note for chat, delete it');

// 6. Rules, schedules and settings
await app.goto(`chrome-extension://${id}/app/app.html#rules?tab=drift`); await sleep(900);
await app.click('input[value=lock]'); await sleep(300); assert.equal((await get('settings')).limit, 'lock');
await app.click('.chip[data-p="Video"]'); await sleep(400); assert.ok((await get('settings')).blocklist.includes('netflix.com') && (await get('settings')).blocklist.includes('youtube.com/shorts'));
await app.click('.chip[data-p="Video"]'); await sleep(400); assert.ok(!(await get('settings')).blocklist.includes('netflix.com'));
ok('Rules: mode ladder and one-tap blocklists by kind of site');
await app.click('[data-tab=schedule]'); await sleep(300);
await app.fill('#n-task', 'Thesis'); await app.fill('#n-time', '09:30'); await app.click('#n-add'); await sleep(500);
const sch = (await get('settings')).schedules; assert.equal(sch.length, 1); assert.equal(sch[0].time, '09:30'); assert.deepEqual(sch[0].days, [1, 2, 3, 4, 5]);
await shot(app, 'app-08-schedule'); ok('Rules: a scheduled block is saved for weekdays at 9:30');
await app.goto(`chrome-extension://${id}/app/app.html#settings`); await sleep(900);
await app.selectOption('#c-nudge', 'pushy'); await app.uncheck('#c-on'); await sleep(300);
const set = await get('settings'); assert.equal(set.nudgeLevel, 'pushy'); assert.equal(set.companion, false);
await shot(app, 'app-09-settings'); ok('Settings: how often Bodi speaks up, Bodi on/off');

assert.deepEqual(errors, []); ok('no console errors');
await ctx.close(); server.close();
