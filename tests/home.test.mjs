// The home page: the water rises and falls, every section plays by itself, signup carries the typed task, nothing overflows, and reduced motion holds still.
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
  await p.goto(url ); return { p, errs, posts }; }
// jump to a section, k screens past its top
const to = async (p, sel, k = 0) => { await p.evaluate(([s, k]) => scrollTo({ top: document.querySelector(s).getBoundingClientRect().top + scrollY + k * innerHeight, behavior: 'instant' }), [sel, k]); await p.waitForTimeout(700); };
for (const [name, viewport] of [['desktop', { width: 1440, height: 810 }], ['phone', { width: 390, height: 844 }]]) test(name, async () => {
  const { p, errs, posts } = await open({ viewport });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  // the hero turns by itself, and one button stops everything
  const word = () => p.textContent('#turn .on'), first = await word(); await p.waitForTimeout(3000); assert.notEqual(await word(), first, 'the headline changes');
  // what you type at the top goes into the sign-up, safely
  await p.fill('#try-t', 'My <b>essay</b>'); await p.click('#try button'); assert.match(await p.textContent('#f-body'), /My <b>essay<\/b>/); await p.click('#f-close'); await p.waitForSelector('#f-email', { state: 'hidden' });
  // the lake: away at the top, over the screen in the middle, away again at the end
  const water = () => p.evaluate(() => { const r = document.querySelector('.wtr').getBoundingClientRect(); return document.querySelector('#sea').style.visibility === 'hidden' || r.top > innerHeight ? 'out' : r.top <= 0 && r.bottom >= innerHeight ? 'full' : 'part'; });
  assert.equal(await water(), 'out'); await to(p, '.dive'); assert.equal(await water(), 'full');
  // the film sits in a box, never the full screen, and plays without sound
  await to(p, '#features'); await p.waitForFunction(() => { const v = document.querySelector('#film-v'); return !v.paused && v.currentTime > .3; }, null, { timeout: 9000 }); assert.equal(await p.evaluate(() => document.querySelector('#film-v').muted), true, 'the film starts without sound');
  assert.match(await p.evaluate(() => document.querySelector('#film-v').currentSrc), name === 'phone' ? /overview-4-s\.mp4$/ : /overview-4\.mp4$/);
  await to(p, '#features'); assert.equal(await p.evaluate(() => { const r = document.querySelector('#film-box').getBoundingClientRect(); return r.width < innerWidth - 8 && r.height < innerHeight * .85 && parseFloat(getComputedStyle(document.querySelector('#film-box')).borderRadius) > 12; }), true, 'the film is in a box'); await p.click('#film-s'); assert.equal(await p.evaluate(() => document.querySelector('#film-v').muted), false); await to(p, '#setup'); await p.waitForFunction(() => { const v = document.querySelector('#film-v'); return v.paused && v.muted; }, null, { timeout: 3000 });
  // the set-up plays by itself: a task, three things, the clock
  await p.waitForSelector('#set-c.go', { timeout: 6000 }); assert.equal(await p.locator('.pop').count(), 3);
  // distractions: nudge, cut one, lock the lot, and back again when you scroll up
  const step = async (at, k, cut) => { await to(p, '#how', at); await p.waitForFunction((k) => document.querySelector('#bait').dataset.k === k, k, { timeout: 4000 }); assert.equal(await p.locator('.hk.cut').count(), cut); await p.waitForTimeout(700); assert.equal(await p.locator('.bait-w>div').evaluateAll((l) => l.filter((e) => getComputedStyle(e).visibility === 'visible').length), 1); };
  await step(.2, '0', 0); await step(1.2, '1', 0); await step(2, '2', 1); await step(3, '3', 4); await step(1.2, '1', 0);
  // the calendar: eight features, one after the other. The current flows, and the pause button holds it
  await to(p, '#planning'); const clock = () => p.locator('#cur path').first().evaluate((e) => e.style.strokeDashoffset), t0 = await clock(); await p.waitForTimeout(1300); assert.notEqual(await clock(), t0, 'the current moves');
  for (let i = 0; i < 8; i++) { await p.evaluate((i) => { const s = document.querySelector('#planning'); scrollTo({ top: s.getBoundingClientRect().top + scrollY + (s.offsetHeight - innerHeight) * (i + .7) / 8.35, behavior: 'instant' }); }, i); await p.waitForFunction((i) => document.querySelector('#cal').dataset.k === String(i), i, { timeout: 4000 }); }
  assert.equal(await p.locator('.cal-n li').count(), 8);
  // every stat is spelled out by the time the section fills the screen
  await to(p, '.lit'); await p.waitForFunction(() => +document.querySelector('#lit-c').style.opacity === 1, null, { timeout: 4000 }); assert.equal(await p.locator('#lit-c>*').count(), 5); await to(p, '#planning', 2); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#d-pause').click()); assert.equal(await p.getAttribute('#d-pause', 'aria-label'), 'Play the animations'); await p.waitForTimeout(500); const t1 = await clock(); await p.waitForTimeout(1000); assert.equal(await clock(), t1); await p.evaluate(() => document.querySelector('#d-pause').click());
  await to(p, '#groups', .3); await p.waitForTimeout(2300); assert.deepEqual(await p.locator('#jel strong').allTextContents(), ['91', '87', '74', '58']);
  // nothing below the hero has to be clicked: only buttons that join, and the film's sound
  assert.deepEqual(await p.locator('main>section:not(.hero) button').evaluateAll((l) => l.filter((e) => !e.dataset.join).map((e) => e.id)), ['film-s']); assert.equal(await p.locator('main details, main>section:not(.hero) input').count(), 0);
  if (name === 'phone') { await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await p.waitForTimeout(500); await p.click('#menu-o'); await p.waitForTimeout(400); assert.equal(await p.locator('#menu').evaluate((e) => e.open), true); await p.click('#menu a[href="#faq"]'); assert.equal(await p.locator('#menu').evaluate((e) => e.open), false); }
  await to(p, '#pricing'); await p.waitForTimeout(500); await p.click('.plan-hi [data-join]'); await p.waitForSelector('#f-email'); await p.click('#f-close'); await p.waitForSelector('#f-email', { state: 'hidden' });
  await to(p, '#s-cta'); assert.equal(await water(), 'out', 'the last section is above the water'); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await p.waitForTimeout(400); await p.fill('#try-t', 'Ship <b>beta</b>'); await p.click('#try button');
  await p.fill('#f-email', 'test@example.com'); await p.click('#f-next'); await p.waitForSelector('.ob-opt');
  const last = posts.at(-1); assert.equal(last.get('stage'), 'email'); assert.equal(last.get('plan'), 'free');
  assert.equal(last.get('want'), 'To finish: Ship <b>beta</b>');
  const evs = await p.evaluate(() => window.evs); for (const e of ['page_view:', 'section_view:features', 'section_view:pricing', 'plan_click:pricing', 'waitlist_join:']) assert.ok(evs.includes(e), e + ' missing from ' + evs);
  assert.deepEqual(errs, []);
});
test('reduced motion holds still', async () => {
  const { p, errs } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }); await to(p, '#features', .4); assert.equal(await p.evaluate(() => { const v = document.querySelector('#film-v'); return v.paused && v.controls; }), true, 'the film waits for a press');
  await to(p, '#planning'); const at = () => p.locator('#cur path').first().evaluate((e) => e.style.strokeDashoffset), t = await at(); await p.waitForTimeout(900); assert.equal(await at(), t); await to(p, '#how', 3); assert.equal(await p.getAttribute('#bait', 'data-k'), '3');
  assert.equal(await p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0);
  await p.evaluate(() => scrollTo(0, 0)); await p.click('.hero .js-cta'); assert.equal(await p.locator('#f-email').isVisible(), true); assert.deepEqual(errs, []);
});
