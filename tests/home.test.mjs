// The home page: the examples run, signup carries the typed task, the page counts its sections, nothing overflows, and reduced motion holds still.
//   KIT=<folder with node_modules/playwright> node --test tests/home.test.mjs      (needs Google Chrome; nothing is sent, the endpoint is faked)
import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../bodi-site'), { chromium } = createRequire(path.join(process.env.KIT || root, 'x.js'))('playwright');
const type = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', type[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch({ channel: 'chrome' });
test.after(async () => { await b.close(); srv.close(); });
async function open(opts) { const c = await b.newContext(opts), p = await c.newPage(), errs = [], posts = [];
  await p.addInitScript(() => { window.evs = []; window.__bodiTrackSink = (e) => window.evs.push(e.event + ':' + (e.properties.section || e.properties.location || '')); });
  await p.route(/script\.google\.com/, (r) => { if (r.request().method() === 'POST') posts.push(new URLSearchParams(r.request().postData())); return r.fulfill({ json: { ok: true, code: 'abcd12' } }); });
  p.on('pageerror', (e) => { if (!/waitlist/.test(p.url())) errs.push(e.message); }); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url + '?ref=zzz111'); return { p, errs, posts }; }
const at = (p, sel) => p.locator(sel).evaluate((e) => e.scrollIntoView({ behavior: 'instant', block: 'center' }));
for (const [name, viewport] of [['desktop', { width: 1440, height: 810 }], ['phone', { width: 390, height: 844 }]]) test(name, async () => {
  const { p, errs, posts } = await open({ viewport });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  // the hero story moves by itself, and stops when asked
  await at(p, '#demo'); await p.waitForFunction(() => document.querySelector('#demo').dataset.step === '1', null, { timeout: 9000 });
  await p.evaluate(() => scrollTo(0, 0)); const word = () => p.textContent('#turn .on'), first = await word(); await p.waitForTimeout(3000); assert.notEqual(await word(), first, 'the headline changes');
  await p.click('[data-go="2"]'); await p.click('#d-pause'); const held = await word(); await p.waitForTimeout(6000); assert.equal(await word(), held, 'pause holds the headline too'); assert.equal(await p.getAttribute('#demo', 'data-step'), '2');
  // each job shows its own picture, by mouse and by keyboard
  await p.click('#jt1'); assert.equal(await p.locator('.j1').isVisible(), true); await p.keyboard.press('ArrowDown'); assert.equal(await p.locator('.j2').isVisible(), true); assert.equal(await p.evaluate(() => document.activeElement.id), 'jt2');
  // the plan pops up and the visitor's yes is what sets off the work
  await p.click('#d-pause'); await p.click('[data-go="0"]'); await p.waitForFunction(() => document.querySelector('#demo').dataset.pop, null, { timeout: 5000 }); assert.equal(await p.locator('.demo [data-tab="doc"].open').count(), 0, 'nothing opens before the yes');
  await p.waitForSelector('.demo [data-tab="notes"].open', { timeout: 9000 }); assert.equal(await p.locator('.demo [data-tab="j1"].open').count(), 0, 'the old tabs are closed'); await p.click('#d-pause');
  // the same page is open for one task and shut for the other
  const open_ = () => p.locator('#q-list li').evaluateAll((l) => l.map((e) => !e.classList.contains('no'))); const was = await open_(); await p.click('[data-q]:not([aria-pressed="true"])'); const now = await open_(); assert.notDeepEqual(now, was); assert.ok(was.includes(true) && was.includes(false) && now.includes(true) && now.includes(false));
  // the calendar shows each moment when asked, and nothing overlaps at any of them
  for (const i of [0, 1, 2, 3]) { await p.click(`[data-cal="${i}"]`); assert.equal(await p.getAttribute('#cal', 'data-d'), String(i)); assert.equal(await p.locator('[data-cal][aria-pressed="true"]').count(), 1); await p.waitForTimeout(1500);
    assert.deepEqual(await p.evaluate(() => { const box = (e) => e.getBoundingClientRect(), day = box(document.querySelector('.book')), all = [...document.querySelectorAll('.bk')].sort((a, c) => box(a).top - box(c).top); return all.filter((e, i) => box(e).bottom > day.bottom || (all[i + 1] && box(e).bottom > box(all[i + 1]).top + 1)).map((e) => e.textContent); }), []); }
  assert.equal(await p.textContent('#cal-now'), '4:50');
  // currency, then the founding plan
  await p.click('[data-cur="GBP"]'); assert.match(await p.textContent('.plan-hi .price'), /£3\.99/); await p.click('.plan-hi [data-join]'); await p.waitForSelector('#f-email'); await p.click('#f-close');
  // the last box carries the task into the sign-up
  await p.fill('#ask-t', 'Ship <b>beta</b>'); await p.click('#ask button'); assert.match(await p.textContent('#f-body'), /Ship <b>beta<\/b>/);
  await p.fill('#f-email', 'test@example.com'); await p.click('#f-next'); await p.waitForSelector('.ob-opt');
  const last = posts.at(-1); assert.equal(last.get('stage'), 'email'); assert.equal(last.get('plan'), 'free'); assert.equal(last.get('ref'), 'zzz111');
  assert.equal(last.get('want'), 'To finish: Ship <b>beta</b>');
  const evs = await p.evaluate(() => window.evs); for (const e of ['page_view:', 'section_view:features', 'section_view:pricing', 'plan_click:pricing', 'waitlist_join:']) assert.ok(evs.includes(e), e + ' missing from ' + evs);
  assert.deepEqual(errs, []);
});
test('reduced motion holds still', async () => {
  const { p, errs } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }); await at(p, '#demo'); assert.equal(await p.getAttribute('#demo', 'data-step'), '1'); await p.waitForTimeout(6500); assert.equal(await p.getAttribute('#demo', 'data-step'), '1');
  await p.evaluate(() => scrollTo(0, 0)); await p.click('.hero-in [data-join]'); assert.equal(await p.locator('#f-email').isVisible(), true); assert.deepEqual(errs, []);
});
