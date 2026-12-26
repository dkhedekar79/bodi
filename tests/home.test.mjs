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
  // the game: a nudge, then he closes it, then it locks and you have to ask
  const say = (re) => p.waitForFunction((s) => new RegExp(s).test(document.querySelector('#p-t').textContent), re, { timeout: 6000 }), wasted = async () => parseFloat(await p.textContent('#g-waste'));
  await at(p, '#play'); await p.click('[data-app="yt"]'); await say('That’s YouTube'); assert.ok(await wasted() > 0, 'the counter runs'); await p.click('#p-b button');
  assert.equal(await p.getAttribute('#play', 'data-on'), ''); const held2 = await wasted(); await p.waitForTimeout(400); assert.equal(await wasted(), held2, 'the counter stops with the page'); assert.equal(await p.getAttribute('#play', 'data-firm'), '2');
  await p.click('[data-app="x"]'); await say('Closed X'); await p.waitForFunction(() => document.querySelector('#play').dataset.firm === '3');
  await p.fill('#g-url', '<i>Tik</i>.com'); await p.click('#g-go button'); await p.waitForFunction(() => document.querySelector('#play').dataset.on === 'lock', null, { timeout: 4000 }); assert.match(await p.textContent('#p-h'), /<i>Tik<\/?i? can wait/i);
  const ask = async (q) => { await p.fill('.ask-f input', q); await p.click('.ask-go'); }; await p.click('#p-ask button:nth-child(2)');
  await ask('the demo'); assert.match(await p.textContent('#p-ask'), /What for, exactly/); await p.click('#p-ask .p-b button'); await ask('I am just bored'); assert.match(await p.textContent('#p-ask'), /Honest, but no/); await p.click('#p-ask button:nth-child(2)');
  await p.click('.ask-m button:nth-child(4)'); await ask('The demo clip for the launch post'); assert.match(await p.textContent('#p-ask'), /15 is a lot for that. Have 5/); await p.click('#p-ask .p-b button'); await say('left. I’m checking'); await p.click('#p-b button'); await p.click('#p-b button'); assert.equal(await wasted(), 0);
  await p.fill('#g-url', 'notion.so'); await p.click('#g-go button'); await say('is for the post'); assert.equal(await p.getAttribute('#play', 'data-on'), '');
  // the same page is open for one task and shut for the other
  const open_ = () => p.locator('#q-list li').evaluateAll((l) => l.map((e) => !e.classList.contains('no'))); const was = await open_(); await p.click('[data-q]:not([aria-pressed="true"])'); const now = await open_(); assert.ok(was.some((v, i) => v !== now[i]) && was.includes(false));
  await p.click('#d-pause');
  // the day: each moment by its button, by scrolling to it, and nothing runs over the words
  for (const [i, t] of [[0, '8:'], [1, '8:'], [2, '9:'], [3, '9:'], [4, '10:'], [5, '11:'], [6, '5:'], [7, '5:']]) { await p.click(`[data-cal="${i}"]`); await p.waitForFunction((i) => document.querySelector('#cal').dataset.d === String(i), i, { timeout: 6000 }); await p.waitForTimeout(700); await p.waitForFunction((t) => document.querySelector('#cal-now').textContent.startsWith(t), t, { timeout: 4000 }); assert.equal(await p.locator('[data-cal][aria-pressed="true"]').count(), 1);
    assert.deepEqual(await p.evaluate(() => { const b = (e) => e.getBoundingClientRect(), h = b(document.querySelector('#h-plan')), c = b(document.querySelector('.cd.on')), k = b(document.querySelector('.day-b')); return [h.bottom <= c.top + 1, c.bottom <= k.top + 1]; }), [true, true], 'heading, card and buttons at ' + i); }
  // the room
  await p.click('#room-b'); assert.match(await p.textContent('#room-t'), /^4[45]:/); await p.click('#room-b'); assert.equal(await p.textContent('#room-t'), 'Tom opened a room');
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
  assert.equal(await p.locator('#q-list.flat .yes').count() + await p.locator('#q-list.flat .no').count(), 6); assert.equal(await p.getAttribute('#play', 'data-on'), '');
  await p.evaluate(() => scrollTo(0, 0)); await p.click('.hero .js-cta'); assert.equal(await p.locator('#f-email').isVisible(), true); assert.deepEqual(errs, []);
});
