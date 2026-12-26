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
  // the story moves by itself, and one button stops everything
  await at(p, '#film-box'); await p.waitForFunction(() => { const v = document.querySelector('#film-v'); return !v.paused && v.currentTime > .3; }, null, { timeout: 9000 }); assert.equal(await p.evaluate(() => document.querySelector('#film-v').muted), true, 'the film starts without sound');
  assert.match(await p.evaluate(() => document.querySelector('#film-v').currentSrc), name === 'phone' ? /overview-3-s\.mp4$/ : /overview-3\.mp4$/);
  await p.click('#film-s'); assert.equal(await p.evaluate(() => document.querySelector('#film-v').muted), false); await p.click('#film-s'); await p.click('#film-p'); await p.waitForSelector('#film-p[aria-label="Play the film"]', { timeout: 3000 }); await p.click('#film-p');
  await p.evaluate(() => scrollTo(0, 0)); const word = () => p.textContent('#turn .on'), first = await word(); await p.waitForTimeout(3000); assert.notEqual(await word(), first, 'the headline changes');
  await p.click('#d-pause'); assert.equal(await p.getAttribute('#d-pause', 'aria-label'), 'Play the animations'); const held = await word(), clock = await p.textContent('#q-time'); await p.waitForTimeout(3300); assert.equal(await word(), held); assert.equal(await p.textContent('#q-time'), clock);
  assert.equal(await p.evaluate(() => document.querySelector('#film-v').paused), true, 'the film stops with everything else');
  // what you type at the top goes into the sign-up, safely
  await p.evaluate(() => scrollTo(0, 0)); await p.fill('#try-t', 'My <b>essay</b>'); await p.click('#try button'); assert.match(await p.textContent('#f-body'), /My <b>essay<\/b>/); await p.click('#f-close');
  // getting distracted: he nudges, then pushes it off the screen, then locks it and you have to ask
  const how = (k) => p.getAttribute('#how', k), says = (re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector('#g-say').textContent), re, { timeout: 6000 }), press = () => p.click('#g-app', { force: true }), pick = async (t) => { await p.waitForTimeout(800); await p.click(`#g-b button:text-is("${t}")`, { force: true }); }; await p.waitForSelector('#f-email', { state: 'hidden' });
  await p.locator('#how').evaluate((e) => e.scrollIntoView({ behavior: 'instant', block: 'start' })); const tall = () => p.evaluate(() => document.querySelector('#how').offsetHeight), h = await tall();
  await press(); await says('for the launch post'); assert.equal(await how('data-on'), 'open'); await pick('No, take me back'); assert.equal(await how('data-firm'), '2');
  await press(); await says('Closed it for you'); assert.equal(await how('data-on'), 'back'); assert.equal(await how('data-firm'), '3'); assert.equal(await p.evaluate(() => document.activeElement.id), 'g-app', 'the keyboard stays on the app');
  await p.waitForTimeout(1100); await press(); await says('YouTube can wait'); assert.equal(await how('data-on'), 'lock'); await pick('I need it for something'); await pick('I’m just bored'); await says('Honest, but no'); await pick('Ask again'); await pick('The demo clip'); await pick('Open YouTube'); await says('^5:00'); await pick('I’m done with it'); assert.equal(await how('data-firm'), '1');
  await p.waitForTimeout(500); await p.click('[data-l="rd"]', { force: true }); await says('Open Reddit'); await p.click('#how [data-f="3"]', { force: true }); await press(); await says('Reddit can wait'); await pick('Start again'); assert.equal(await tall(), h, 'the section never changes height under you');
  // the same page is open for one task and shut for the other
  const open_ = () => p.locator('#q-list li').evaluateAll((l) => l.map((e) => !e.classList.contains('no'))); const was = await open_(); await p.click('[data-q]:not([aria-pressed="true"])'); const now = await open_(); assert.ok(was.some((v, i) => v !== now[i]) && was.includes(false));
  await p.click('#d-pause');
  // the day: each moment by its button, by scrolling to it, and nothing runs over the words
  for (const [i, t] of [[0, '8:'], [1, '8:'], [2, '9:'], [3, '9:'], [4, '10:'], [5, '11:'], [6, '5:'], [7, '5:']]) { await p.click(`[data-cal="${i}"]`); await p.waitForFunction((i) => document.querySelector('#cal').dataset.d === String(i), i, { timeout: 6000 }); await p.waitForTimeout(700); await p.waitForFunction((t) => document.querySelector('#cal-now').textContent.startsWith(t), t, { timeout: 4000 }); assert.equal(await p.locator('[data-cal][aria-pressed="true"]').count(), 1);
    assert.deepEqual(await p.evaluate(() => { const b = (e) => e.getBoundingClientRect(), h = b(document.querySelector('#h-plan')), c = b(document.querySelector('.cd.on')), k = b(document.querySelector('.day-b')); return [h.bottom <= c.top + 1, c.bottom <= k.top + 1]; }), [true, true], 'heading, card and buttons at ' + i); }
  // the room
  await p.click('#room-b'); assert.match(await p.textContent('#room-t'), /^4[45]:/); await p.click('#room-b'); assert.equal(await p.textContent('#room-t'), 'Tom opened a room');
  // phones have their own menu, and show one plan at a time
  if (name === 'phone') { await p.evaluate(() => scrollTo(0, 0)); await p.click('#menu-o'); await p.waitForTimeout(400); assert.equal(await p.locator('#menu').evaluate((e) => e.open), true); await p.click('#menu a[href="#pricing"]'); assert.equal(await p.locator('#menu').evaluate((e) => e.open), false); await p.waitForFunction(() => Math.abs(document.querySelector('#pricing').getBoundingClientRect().top) < 120);
    for (const w of ['free', 'life', 'pro']) { await p.click(`[data-w="${w}"][aria-pressed]`); assert.deepEqual(await p.locator('.plan').evaluateAll((l) => l.filter((e) => e.offsetHeight).map((e) => e.dataset.p)), [w]); } }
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
  const { p, errs } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }); await at(p, '#film-box'); await p.waitForTimeout(1200); assert.equal(await p.evaluate(() => document.querySelector('#film-v').currentSrc), '', 'the film waits for a press'); await p.click('#film-p'); await p.waitForFunction(() => !document.querySelector('#film-v').paused);
  assert.equal(await p.locator('#q-list.flat .yes').count() + await p.locator('#q-list.flat .no').count(), 6); await p.click('#how [data-f="2"]'); await p.click('#g-app'); await p.waitForSelector('#how[data-on="back"]', { timeout: 1500 });
  await p.evaluate(() => scrollTo(0, 0)); await p.click('.hero .js-cta'); assert.equal(await p.locator('#f-email').isVisible(), true); assert.deepEqual(errs, []);
});
