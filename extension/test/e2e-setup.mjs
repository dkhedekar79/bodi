// Essay setup recipe, run N times against a fake Worker. Run: node test/e2e-setup.mjs [--runs 20] [--shots dir] [--out results.md]
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { deriveTask, shortTitle } from '../lib/core.js';

const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const RUNS = +arg('--runs', 20);
const shotsDir = arg('--shots', null);
const outFile = arg('--out', null);
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const EXT = path.resolve(new URL('..', import.meta.url).pathname);

let mode = 'ok';
const outlineCalls = [];
const OUTLINE = { thesis: 'Inflation in the 2020s came from supply shocks first and demand second, and policy lagged both.', sections: [
  { heading: 'What inflation is and how it is measured', points: ['CPI basics (source 1)', 'Why 2% is the target'] },
  { heading: 'Supply shocks', points: ['Pandemic supply chains', 'Energy prices (source 2)'] },
  { heading: 'Demand and policy', points: ['Fiscal support', 'Interest rate lag'] },
  { heading: 'What it means', points: ['Who gained and lost'] }], first_step: 'Open the doc. Write the thesis sentence, even if it is ugly.' };
const server = http.createServer((req, res) => {
  if (req.url === '/outline' && req.method === 'POST') {
    let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
      outlineCalls.push(JSON.parse(b));
      res.setHeader('content-type', 'application/json');
      if (mode === 'budget') { res.statusCode = 429; return res.end(JSON.stringify({ ok: false, code: 'budget', line: "I'm out of juice for today. Timer and blocking still work." })); }
      if (mode === '500') { res.statusCode = 502; return res.end(JSON.stringify({ ok: false, code: 'upstream', line: 'I lost my train of thought. Try me again in a minute.' })); }
      if (mode === 'junk') return res.end(JSON.stringify({ ok: true, thesis: '' }));
      res.end(JSON.stringify({ ok: true, ...OUTLINE, quota: { used: 1, limit: 5 } }));
    });
    return;
  }
  res.setHeader('content-type', 'text/html');
  const t = new URL(req.url, 'http://x').searchParams.get('t') || 'Page';
  res.end(`<!doctype html><title>${t}</title><body style="font:20px Georgia;padding:40px"><h1>${t}</h1>`);
}).listen(0);
const port = server.address().port;
const at = (ip, p, t) => `http://${ip}:${port}${p}?t=${encodeURIComponent(t)}`;
const DOCS = at('127.0.0.5', '/document/d/new/edit', 'Untitled document');

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-setup-')), {
  channel: 'chromium', headless: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  viewport: { width: 1100, height: 700 },
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker');
const errors = [];
sw.on('console', (m) => { if (m.type() === 'error') errors.push('sw: ' + m.text()); });
const id = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// On a fresh install Bodi opens his welcome page. Close it so it can't get in the way of the test.
const closeWelcome = async () => { for (let i = 0; i < 20; i++) { const w = ctx.pages().find((p) => p.url().includes('welcome.html')); if (w) { await w.close(); return; } await sleep(250); } };
await closeWelcome();
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);

const ext = await ctx.newPage();
await ext.goto(`chrome-extension://${id}/popup/popup.html`);
ext.on('pageerror', (e) => errors.push('ext: ' + e.message));
const send = (m) => ext.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
await sw.evaluate(async ([port, docs]) => chrome.storage.local.set({
  dev: { workerUrl: `http://127.0.0.1:${port}`, secret: 's', docsUrl: docs },
  settings: { mode: 'redirect', blocklist: [], aiEnabled: false, allowlist: ['127.0.0.4'] },
}), [port, DOCS]);

const tabsNow = () => sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => ({ id: t.id, url: t.url, pinned: t.pinned, groupId: t.groupId, title: t.title })));
const homeUrl = `chrome-extension://${id}/`;

// 20 setups: varied sources, clutter, and failures. Each tab is [kind, host].
// kinds: junk (should close), allow (allowlisted site), src (shares a source's site), pin (pinned)
const PLAN = [];
const mk = (o) => PLAN.push({ junk: 2, allow: 0, srcTab: 0, pin: 0, sources: 3, mode: 'ok', block: true, ...o });
mk({}); mk({ junk: 0, sources: 0 }); mk({ junk: 4, allow: 1, sources: 5 }); mk({ junk: 1, pin: 1, sources: 1 });
mk({ junk: 3, srcTab: 1, sources: 3 }); mk({ junk: 0, allow: 2, sources: 2 }); mk({ mode: 'budget', junk: 2 });
mk({ junk: 6, sources: 6 }); mk({ block: false, junk: 2, sources: 4 }); mk({ junk: 2, sources: 8 });
mk({ junk: 1, allow: 1, pin: 1, srcTab: 1, sources: 2 }); mk({ junk: 5, sources: 0 }); mk({ mode: '500', junk: 3 });
mk({ junk: 2, sources: 3 }); mk({ junk: 0, sources: 1 }); mk({ mode: 'junk', junk: 2 });
mk({ block: 'existing', junk: 2, sources: 3 }); mk({ junk: 3, allow: 1, sources: 4 }); mk({ junk: 2, srcTab: 2, sources: 3 }); mk({ junk: 4, pin: 2, sources: 2 });
const plan = PLAN.slice(0, RUNS);

const PROMPT = 'Discuss the main causes of inflation in the 2020s. 1200 words, at least three sources, clear thesis.';
const rows = [];
for (let r = 0; r < plan.length; r++) {
  const p = plan[r];
  mode = p.mode; outlineCalls.length = 0;
  // reset
  await send({ type: 'end' });
  await sw.evaluate(() => chrome.storage.local.remove(['essay', 'log']));
  for (const t of ctx.pages()) if (t !== ext) await t.close().catch(() => {});
  await sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) if (t.url.startsWith('chrome-extension://')) await chrome.tabs.update(t.id, { pinned: true }); });
  if (p.block === 'existing') { await send({ type: 'start', task: 'already going', workTabId: null, length: 25 }); }

  const srcUrls = Array.from({ length: p.sources }, (_, i) => at('127.0.0.2', `/source/${i + 1}`, `Source ${i + 1}: inflation`));
  const pre = { junk: [], allow: [], src: [], pin: [] };
  const open = async (kind, url, pinned) => { const pg = await ctx.newPage(); await pg.goto(url); if (pinned) await sw.evaluate(async (u) => { const t = (await chrome.tabs.query({})).find((x) => x.url === u); await chrome.tabs.update(t.id, { pinned: true }); }, url); pre[kind].push(url); };
  for (let i = 0; i < p.junk; i++) await open('junk', at(i % 2 ? '127.0.0.3' : 'localhost', `/junk/${r}/${i}`, `Junk ${i}`));
  for (let i = 0; i < p.allow; i++) await open('allow', at('127.0.0.4', `/canvas/${r}/${i}`, `Course ${i}`));
  for (let i = 0; i < p.srcTab; i++) await open('src', at('127.0.0.2', `/already/${r}/${i}`, `Already open ${i}`));
  for (let i = 0; i < p.pin; i++) await open('pin', at('127.0.0.6', `/pinned/${r}/${i}`, `Pinned ${i}`), true);
  const anchor = await ctx.newPage(); await anchor.goto(at('127.0.0.4', '/anchor', 'Anchor')); await anchor.bringToFront();
  pre.allow.push(at('127.0.0.4', '/anchor', 'Anchor'));
  const t0 = Date.now();
  const res = await send({ type: 'setup-essay', task: r % 3 === 0 ? 'Econ essay' : '', prompt: PROMPT, sources: srcUrls.join('\n'), startBlock: p.block !== false, length: 45 });
  const tabsMs = Date.now() - t0;
  assert.equal(res.ok, true, 'setup replied ok');

  // wait for the outline step to finish
  let essay;
  for (let i = 0; i < 60; i++) { essay = await get('essay'); if (essay && essay.status !== 'working') break; await sleep(250); }
  const doneMs = Date.now() - t0;
  assert.ok(essay && essay.status !== 'working', 'outline step finished');

  await sleep(300);
  const tabs = await tabsNow();
  const urls = tabs.map((t) => t.url);
  // 1. a new Doc is open and active
  const doc = tabs.find((t) => t.url.startsWith(`http://127.0.0.5:${port}/document/`));
  assert.ok(doc, 'doc tab open');
  // 2. sources open, all in one group named after the task
  const expectTask = shortTitle(r % 3 === 0 ? 'Econ essay' : deriveTask(PROMPT));
  const srcOpen = tabs.filter((t) => srcUrls.includes(t.url));
  assert.equal(srcOpen.length, p.sources, `all ${p.sources} sources open`);
  let groupTitle = null;
  if (p.sources) {
    const gids = new Set(srcOpen.map((t) => t.groupId));
    assert.equal(gids.size, 1, 'one group');
    assert.ok([...gids][0] > 0, 'tabs are in a real group');
    groupTitle = await sw.evaluate(async (g) => (await chrome.tabGroups.get(g)).title, [...gids][0]);
    assert.equal(groupTitle, expectTask, 'group named after the task');
  }
  // 3. unrelated tabs closed, related ones kept
  for (const u of pre.junk) assert.ok(!urls.includes(u), 'junk closed: ' + u);
  for (const k of ['allow', 'src', 'pin']) for (const u of pre[k]) assert.ok(urls.includes(u), `${k} kept: ${u}`);
  const log = (await get('log')) || [];
  const batchEntries = log.filter((e) => e.cmd && !e.undone);
  assert.equal(batchEntries.length, pre.junk.length, 'every closed tab is in the action log');
  // 4. block
  const block = await get('block');
  if (p.block === false) assert.ok(!block, 'no block');
  else if (p.block === 'existing') { assert.equal(block.task, 'already going'); assert.equal(res.blockStarted, false); }
  else { assert.ok(block && block.workTabId === doc.id, 'block started on the doc'); assert.equal(block.length, 45); }
  // 5. outline
  const expectOk = p.mode === 'ok';
  assert.equal(essay.status, expectOk ? 'ready' : 'error', 'status ' + essay.status);
  if (expectOk) {
    assert.equal(outlineCalls.length, 1);
    assert.equal(outlineCalls[0].sources.length, p.sources);
    if (p.sources) assert.match(outlineCalls[0].sources[0].title, /^Source 1/);
    assert.match(essay.outline.thesis, /^Inflation/);
  } else {
    assert.ok(essay.line && essay.line.length > 10);
    if (p.mode === 'budget') assert.equal(essay.line, "I'm out of juice for today. Timer and blocking still work.");
  }
  // 6. panel renders
  const panel = await ctx.newPage();
  await panel.goto(`chrome-extension://${id}/panel/panel.html`);
  await sleep(300);
  if (expectOk) {
    assert.equal((await panel.textContent('#thesis')).slice(0, 9), 'Inflation');
    assert.equal(await panel.locator('#sections > li').count(), 4);
    assert.ok(await panel.locator('#copy').isVisible());
  } else assert.ok(await panel.locator('#error').isVisible());
  if (r === 0 && shotsDir) await panel.screenshot({ path: `${shotsDir}/setup-01-panel.png`, fullPage: true });
  if (r === 2 && shotsDir) await panel.screenshot({ path: `${shotsDir}/setup-02-panel-5-sources.png`, fullPage: true });
  if (p.mode === 'budget' && shotsDir) await panel.screenshot({ path: `${shotsDir}/setup-03-panel-no-outline.png`, fullPage: true });
  if (r === 0) { // copy button, once
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `chrome-extension://${id}` }).catch(() => {});
    await panel.click('#copy'); await sleep(300);
    assert.equal(await panel.textContent('#copied'), 'Copied. Paste it in your doc.');
    const clip = await panel.evaluate(() => navigator.clipboard.readText()).catch(() => null);
    if (clip) { assert.match(clip, /Working thesis: Inflation/); assert.match(clip, /First step:/); }
  }
  await panel.close();
  // 7. undo brings the closed tabs back
  if (pre.junk.length) {
    await send({ type: 'undo-batch', batch: batchEntries[0].batch });
    await sleep(1200);
    const after = (await tabsNow()).map((t) => t.url);
    for (const u of pre.junk) assert.ok(after.includes(u), 'undo restored ' + u);
  }
  rows.push({ run: r + 1, sources: p.sources, junk: pre.junk.length, kept: pre.allow.length + pre.src.length + pre.pin.length, mode: p.mode, block: p.block === false ? 'off' : p.block === 'existing' ? 'kept' : 'on', group: groupTitle || '-', tabsMs, doneMs, result: expectOk ? 'outline' : essay.line.slice(0, 28) });
  console.log(`ok run ${r + 1}/${plan.length}: ${p.sources} sources, ${pre.junk.length} unrelated closed + undone, ${pre.allow.length + pre.src.length + pre.pin.length} kept, worker=${p.mode}, tabs ${tabsMs}ms, outline ${doneMs}ms`);
}
assert.deepEqual(errors, []);
const md = ['| Run | Sources | Unrelated closed | Kept | Worker | Block | Tab group | Tabs ready | Outline ready | Result |', '|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map((x) => `| ${x.run} | ${x.sources} | ${x.junk} | ${x.kept} | ${x.mode} | ${x.block} | ${x.group} | ${x.tabsMs} ms | ${x.doneMs} ms | ${x.result} |`)].join('\n');
if (outFile) fs.writeFileSync(outFile, md + '\n');
console.log(`\n${rows.length}/${plan.length} runs passed, no console errors`);
await ctx.close(); server.close();
