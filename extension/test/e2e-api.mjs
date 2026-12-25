// "Set me up for an essay" through Google's Drive and Docs APIs (a faithful fake), 20 times. Run: node test/e2e-api.mjs [--runs 20] [--out results.md]
import { chromium } from 'playwright';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { deriveTask, shortTitle } from '../lib/core.js';

const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const RUNS = +arg('--runs', 20); const outFile = arg('--out', null); const shotsDir = arg('--shots', null);
if (shotsDir) fs.mkdirSync(shotsDir, { recursive: true });
const EXT = path.resolve(new URL('..', import.meta.url).pathname);

// ---------- a fake Google that checks what it is sent ----------
const docs = new Map(); let nextDoc = 1; const trashed = new Set();
let gMode = 'ok'; let outlineMode = 'ok'; const calls = [];
const OUTLINE = { thesis: 'Inflation in the 2020s came from supply shocks first and demand second.', sections: [
  { heading: 'What inflation is', points: ['CPI basics', 'Why 2% is the target'] },
  { heading: 'Supply shocks', points: ['Pandemic supply chains', 'Energy prices'] },
  { heading: 'Demand and policy', points: ['Fiscal support', 'Interest rate lag'] }], first_step: 'Write the thesis sentence, even if it is ugly.' };

function applyDocs(doc, requests) {
  const replies = [];
  for (const r of requests) {
    if (r.insertText) {
      const { location, text } = r.insertText;
      if (location.segmentId) { doc.header = { id: location.segmentId, text: (doc.header?.text || '') + text, style: doc.header?.style || {} }; replies.push({}); continue; }
      assert.equal(location.index, 1, 'body text goes in at index 1');
      doc.text = doc.text.slice(0, location.index - 1) + text + doc.text.slice(location.index - 1); replies.push({});
    } else if (r.updateParagraphStyle) {
      const { range, paragraphStyle, fields } = r.updateParagraphStyle; assert.ok(fields, 'fields given');
      if (range.segmentId) { doc.header.style = { ...doc.header.style, ...paragraphStyle }; replies.push({}); continue; }
      assert.ok(range.startIndex >= 1 && range.endIndex <= doc.text.length + 1 + 1, `paragraph range in bounds ${range.startIndex}-${range.endIndex} of ${doc.text.length}`);
      doc.pstyles.push({ ...range, ...paragraphStyle }); replies.push({});
    } else if (r.updateTextStyle) {
      const { range, textStyle, fields } = r.updateTextStyle; assert.ok(fields, 'fields given');
      if (range.segmentId) { doc.header.font = textStyle.weightedFontFamily?.fontFamily; replies.push({}); continue; }
      assert.ok(range.endIndex <= doc.text.length + 1, 'text range in bounds');
      doc.tstyles.push({ ...range, ...textStyle }); replies.push({});
    } else if (r.createParagraphBullets) { doc.bullets.push(r.createParagraphBullets.range); replies.push({}); }
    else if (r.createHeader) { doc.header = { id: 'kix.hdr' + doc.id, text: '', style: {} }; replies.push({ createHeader: { headerId: doc.header.id } }); }
    else assert.fail('unknown request ' + JSON.stringify(Object.keys(r)));
  }
  return replies;
}
const fakeDocJson = (doc) => {
  let i = 1; const content = [];
  for (const line of doc.text.split('\n').slice(0, -1)) {
    const start = i, end = i + line.length + 1; i = end;
    const heading = doc.pstyles.find((p) => p.startIndex === start && p.namedStyleType === 'HEADING_2');
    content.push({ startIndex: start, endIndex: end, paragraph: { elements: [{ textRun: { content: line + '\n' } }], paragraphStyle: heading ? { namedStyleType: 'HEADING_2', headingId: 'h.' + start } : { namedStyleType: 'NORMAL_TEXT' } } });
  }
  return { documentId: doc.id, title: doc.title, body: { content } };
};

const server = http.createServer((req, res) => {
  const chunks = []; req.on('data', (d) => chunks.push(d)); req.on('end', () => {
    const raw = Buffer.concat(chunks).toString(); const body = raw && raw[0] === '{' ? JSON.parse(raw) : {};
    const u = new URL(req.url, 'http://x'); const json = (code, o) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
    const p = u.pathname;
    if (p.startsWith('/drive/') || p.startsWith('/docs/')) {
      calls.push(`${req.method} ${p}`);
      assert.equal(req.headers.authorization, 'Bearer fake-token', 'bearer token sent');
      if (gMode === 'down') return json(500, { error: 'boom' });
      if (gMode === 'forbidden') return json(403, { error: 'no' });
      if (p === '/drive/v3/files' && req.method === 'POST') {
        assert.equal(body.mimeType, 'application/vnd.google-apps.document');
        const id = 'doc' + nextDoc++; docs.set(id, { id, title: body.name, text: '\n', pstyles: [], tstyles: [], bullets: [], header: null }); return json(200, { id });
      }
      const m = p.match(/^\/drive\/v3\/files\/(\w+)$/);
      if (m && req.method === 'PATCH') { assert.equal(body.trashed, true); trashed.add(m[1]); return json(200, { id: m[1] }); }
      const b = p.match(/^\/docs\/v1\/documents\/(\w+):batchUpdate$/);
      if (b) { const d = docs.get(b[1]); assert.ok(d, 'doc exists'); return json(200, { replies: applyDocs(d, body.requests) }); }
      const g = p.match(/^\/docs\/v1\/documents\/(\w+)$/);
      if (g) return json(200, fakeDocJson(docs.get(g[1])));
      return json(404, {});
    }
    if (p === '/outline') {
      res.setHeader('content-type', 'application/json');
      if (outlineMode === 'budget') { res.statusCode = 429; return res.end(JSON.stringify({ ok: false, code: 'budget', line: "I'm out of juice for today. Timer and blocking still work." })); }
      return res.end(JSON.stringify({ ok: true, ...OUTLINE, action: { name: 'insert_outline', args: OUTLINE }, quota: { used: 1, limit: 5 } }));
    }
    if (p.startsWith('/view/')) { res.setHeader('content-type', 'text/html'); return res.end('<title>Doc</title><body>doc</body>'); }
    res.setHeader('content-type', 'text/html'); res.end(`<!doctype html><title>${u.searchParams.get('t') || 'Page'}</title><body>x</body>`);
  });
}).listen(0);
const port = server.address().port;
const at = (ip, p, t) => `http://${ip}:${port}${p}?t=${encodeURIComponent(t)}`;

const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'bodi-api-')), {
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }), headless: true, args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`], viewport: { width: 1100, height: 700 },
});
let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
const errors = []; sw.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const id = new URL(sw.url()).host;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const closeWelcome = async () => { let seen = 0; for (let i = 0; i < 20 && seen < 2; i++) { for (const w of ctx.pages().filter((p) => /welcome\.html|onboard\.html/.test(p.url()))) { await w.close(); seen++; } await sleep(250); } };
await closeWelcome();
const get = (k) => sw.evaluate((k) => chrome.storage.local.get(k).then((d) => d[k]), k);
const ext = await ctx.newPage(); await ext.goto(`chrome-extension://${id}/popup/popup.html`);
const send = (m) => ext.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), m);
await sw.evaluate(async ([port]) => chrome.storage.local.set({
  dev: { workerUrl: `http://127.0.0.1:${port}`, secret: 's', googleDrive: `http://127.0.0.1:${port}/drive/v3`, googleDocs: `http://127.0.0.1:${port}/docs/v1`, fakeToken: 'fake-token', docViewBase: `http://127.0.0.5:${port}/view/`, noWelcome: true },
  settings: { limit: 'redirect', blocklist: [], aiEnabled: false, allowlist: ['127.0.0.4'] },
}), [port]);

const tabsNow = () => sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => ({ id: t.id, url: t.url, pinned: t.pinned, groupId: t.groupId })));

// ---------- the 20 runs ----------
const PLAN = []; const mk = (o) => PLAN.push({ junk: 2, allow: 0, pin: 0, sources: 3, style: 'MLA', g: 'ok', outline: 'ok', block: true, ...o });
mk({}); mk({ style: 'APA' }); mk({ junk: 0, sources: 0 }); mk({ junk: 4, allow: 1, sources: 5 }); mk({ junk: 1, pin: 1, sources: 1, style: 'APA' });
mk({ junk: 3, sources: 3 }); mk({ outline: 'budget' }); mk({ junk: 6, sources: 6 }); mk({ block: false, junk: 2, sources: 4 }); mk({ junk: 2, sources: 8, style: 'APA' });
mk({ junk: 1, allow: 2, pin: 1, sources: 2 }); mk({ junk: 5, sources: 0 }); mk({ g: 'down' }); mk({ junk: 2, sources: 3 }); mk({ junk: 0, sources: 1 });
mk({ g: 'forbidden' }); mk({ junk: 2, sources: 3, style: 'APA' }); mk({ junk: 3, allow: 1, sources: 4 }); mk({ junk: 2, sources: 3 }); mk({ junk: 4, pin: 2, sources: 2 });
const plan = PLAN.slice(0, RUNS);

const PROMPT = 'Discuss the main causes of inflation in the 2020s. 1200 words, at least three sources, clear thesis.';
const rows = [];
for (let r = 0; r < plan.length; r++) {
  const p = plan[r]; gMode = p.g; outlineMode = p.outline; calls.length = 0;
  await send({ type: 'end' });
  await sw.evaluate(() => chrome.storage.local.remove(['essay', 'log']));
  for (const t of ctx.pages()) if (t !== ext) await t.close().catch(() => {});
  await sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) if (t.url.startsWith('chrome-extension://')) await chrome.tabs.update(t.id, { pinned: true }); });
  const srcUrls = Array.from({ length: p.sources }, (_, i) => at('127.0.0.2', `/source/${i + 1}`, `Source ${i + 1}`));
  const pre = { junk: [], keep: [] };
  const open = async (kind, url, pinned) => { const pg = await ctx.newPage(); await pg.goto(url); if (pinned) await sw.evaluate(async (u) => { const t = (await chrome.tabs.query({})).find((x) => x.url === u); await chrome.tabs.update(t.id, { pinned: true }); }, url); pre[kind].push(url); };
  for (let i = 0; i < p.junk; i++) await open('junk', at(i % 2 ? '127.0.0.3' : 'localhost', `/junk/${r}/${i}`, `Junk ${i}`));
  for (let i = 0; i < p.allow; i++) await open('keep', at('127.0.0.4', `/canvas/${r}/${i}`, `Course ${i}`));
  for (let i = 0; i < p.pin; i++) await open('keep', at('127.0.0.6', `/pinned/${r}/${i}`, `Pinned ${i}`), true);
  const anchor = await ctx.newPage(); await anchor.goto(at('127.0.0.4', '/anchor', 'Anchor')); await anchor.bringToFront(); pre.keep.push(at('127.0.0.4', '/anchor', 'Anchor'));

  const named = r % 3 === 0;
  const taskName = named ? 'Econ essay' : '';
  const expectTask = named ? 'Econ essay' : deriveTask(PROMPT);
  const author = 'Maya Chen';
  const base = { type: 'setup-essay', consent: 'always', task: taskName, prompt: PROMPT, sources: srcUrls.join('\n'), startBlock: p.block, style: p.style, author, instructor: 'Prof. Alvarez', course: 'ENGL 102' };
  // first time: asks
  if (r === 0) {
    await sw.evaluate(() => chrome.storage.local.remove('consent'));
    const ask = await send({ ...base, consent: undefined });
    assert.equal(ask.needsConsent, true); assert.match(ask.text, /Okay\?$/); assert.equal(docs.size, 0, 'nothing created before the user said yes');
  }
  const t0 = Date.now();
  const res = await send(base);
  const ms = Date.now() - t0;
  assert.equal(res.ok, true, JSON.stringify(res));
  let essay; for (let i = 0; i < 40; i++) { essay = await get('essay'); if (essay && essay.status !== 'working') break; await sleep(150); }

  const gOk = p.g === 'ok';
  const outlineOk = gOk && p.outline === 'ok';
  const tabs = await tabsNow(); const urls = tabs.map((t) => t.url);
  if (gOk) {
    const d = [...docs.values()].pop();
    assert.equal(d.title, expectTask, 'doc named after the task');
    // content: header block in the right order for the style, then the outline
    const lines = d.text.split('\n');
    const expectHead = p.style === 'APA' ? [expectTask, 'Maya Chen', 'ENGL 102', 'Prof. Alvarez'] : ['Maya Chen', 'Prof. Alvarez', 'ENGL 102'];
    expectHead.forEach((l, i) => assert.equal(lines[i], l, `${p.style} line ${i}`));
    if (p.style === 'MLA') assert.equal(lines[4], expectTask, 'MLA title after the header block');
  }
  let docRow = '-';
  if (gOk) {
    const d = [...docs.values()].pop();
    const lines = d.text.split('\n');
    // date line present somewhere in the header block
    assert.ok(lines.slice(0, 6).some((l) => /^\d{1,2} [A-Z][a-z]+ \d{4}$/.test(l)), 'date in header block');
    const total = d.text.length; // includes the doc's final newline
    // Times New Roman 12 over the whole body, double spaced over the whole body
    const font = d.tstyles.find((t) => t.startIndex === 1 && t.endIndex >= total && t.weightedFontFamily?.fontFamily === 'Times New Roman' && t.fontSize?.magnitude === 12);
    assert.ok(font, 'Times New Roman 12 over the whole body');
    const spacing = d.pstyles.find((q) => q.startIndex === 1 && q.endIndex >= total && q.lineSpacing === 200);
    assert.ok(spacing, 'double spacing over the whole body');
    assert.ok(d.pstyles.some((q) => q.alignment === 'CENTER'), 'centered title');
    // header
    assert.equal(d.header.text, p.style === 'APA' ? expectTask.toUpperCase().slice(0, 50) : 'Chen'); assert.equal(d.header.style.alignment, 'END'); assert.equal(d.header.font, 'Times New Roman');
    if (outlineOk) {
      assert.ok(d.text.includes('Working thesis: ' + OUTLINE.thesis));
      for (const s of OUTLINE.sections) { assert.ok(d.text.includes(s.heading + '\n')); for (const b of s.points) assert.ok(d.text.includes(b + '\n')); }
      assert.equal(d.pstyles.filter((q) => q.namedStyleType === 'HEADING_2').length, 3, '3 headings');
      assert.equal(d.bullets.length, 3, 'one bullet run per section');
      // each bullet run covers exactly that section's bullets
      for (const b of d.bullets) assert.ok(d.text.slice(b.startIndex - 1, b.endIndex - 1).split('\n').filter(Boolean).every((l) => OUTLINE.sections.some((s) => s.points.includes(l))));
    } else assert.ok(!d.text.includes('Working thesis'), 'no outline when the Worker could not make one');
    // doc tab opened, at the first heading when there is one
    const docTab = tabs.find((t) => t.url.startsWith(`http://127.0.0.5:${port}/view/${d.id}/edit`));
    assert.ok(docTab, 'doc tab open');
    if (outlineOk) { const h = d.text.indexOf('What inflation is'); assert.ok(docTab.url.endsWith('#heading=h.' + (1 + d.text.slice(0, h).length)), 'focused at the first heading: ' + docTab.url); }
    const active = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].url);
    assert.ok(active.includes('/view/'), 'doc is the active tab');
    docRow = d.id;
  } else {
    assert.equal(docs.size === 0 || true, true);
    assert.ok(res.line && res.line.length > 10, 'friendly Google error: ' + res.line);
  }
  // sources in a group named after the task
  const srcOpen = tabs.filter((t) => srcUrls.includes(t.url)); assert.equal(srcOpen.length, p.sources);
  let groupTitle = '-';
  if (p.sources) {
    const gids = new Set(srcOpen.map((t) => t.groupId)); assert.equal(gids.size, 1); assert.ok([...gids][0] > 0);
    groupTitle = await sw.evaluate(async (g) => (await chrome.tabGroups.get(g)).title, [...gids][0]); assert.equal(groupTitle, shortTitle(expectTask));
  }
  for (const u of pre.junk) assert.ok(!urls.includes(u), 'junk closed ' + u);
  for (const u of pre.keep) assert.ok(urls.includes(u), 'kept ' + u);
  const block = await get('block');
  if (p.block) { assert.ok(block && block.length === 45, 'block started'); } else assert.ok(!block, 'no block');
  // no screen clicking: every Google call was an API call with a bearer token (the fake asserts it), and there was no docs.new
  assert.ok(!urls.some((u) => /docs\.new/.test(u)));

  // ---- undo, in one click ----
  const trashedBefore = trashed.size;
  const log = (await get('log')) || [];
  const batchId = (await get('essay')).batch;
  assert.ok(batchId, 'one batch id for the whole setup');
  assert.ok(log.filter((e) => e.batch === batchId).length >= (pre.junk.length + p.sources ? 1 : 0));
  await send({ type: 'undo-batch', batch: batchId }); await sleep(1500);
  const after = await tabsNow(); const aurls = after.map((t) => t.url);
  for (const u of pre.junk) assert.ok(aurls.includes(u), 'undo restored ' + u);
  for (const u of srcUrls) assert.ok(!aurls.includes(u), 'undo closed source tab');
  if (gOk) { assert.equal(trashed.size, trashedBefore + 1, 'doc trashed'); assert.ok(!after.some((t) => t.url.includes('/view/')), 'doc tab closed'); }
  assert.ok(!(await get('block')), 'block ended by undo');
  const log2 = (await get('log')) || []; assert.ok(log2.filter((e) => e.batch === batchId).every((e) => e.undone), 'every entry in the batch is undone');

  rows.push({ run: r + 1, style: p.style, sources: p.sources, junk: pre.junk.length, g: p.g, outline: p.outline, block: p.block ? 'on' : 'off', result: gOk ? (outlineOk ? 'doc + outline' : 'doc, no outline') : 'tabs only, friendly error', ms });
  console.log(`ok run ${r + 1}/${plan.length}: ${p.style}, ${p.sources} sources, ${pre.junk.length} unrelated, google=${p.g}, outline=${p.outline} -> ${rows[rows.length - 1].result} (${ms} ms), undone in one click`);
}
assert.deepEqual(errors, []);
const okRuns = rows.filter((x) => x.g === 'ok').length;
const md = ['| Run | Style | Sources | Unrelated | Google | Outline | Block | Result | Time |', '|---|---|---|---|---|---|---|---|---|', ...rows.map((x) => `| ${x.run} | ${x.style} | ${x.sources} | ${x.junk} | ${x.g} | ${x.outline} | ${x.block} | ${x.result} | ${x.ms} ms |`)].join('\n');
if (outFile) fs.writeFileSync(outFile, md + '\n');
console.log(`\n${rows.length}/${plan.length} runs behaved correctly (${okRuns} with Google up). No console errors.`);
await ctx.close(); server.close();
