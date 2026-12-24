// The home page: the film runs, every beat of words shows, signup goes through, nothing overflows, and the still version works.
//   KIT=<folder with node_modules/playwright> node --test tests/home.test.mjs      (needs Google Chrome; nothing is sent, the endpoint is faked)
import test from 'node:test'; import assert from 'node:assert/strict'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../bodi-site'), { chromium } = createRequire(path.join(process.env.KIT || root, 'x.js'))('playwright');
const type = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', type[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
test.after(async () => { await b.close(); srv.close(); });
async function open(opts) { const c = await b.newContext(opts), p = await c.newPage(), errs = [], posts = [];
  await p.addInitScript(() => { window.evs = []; window.__bodiTrackSink = (e) => window.evs.push(e.event + ':' + (e.properties.section || e.properties.location || '')); });
  await p.route(/script\.google\.com/, (r) => { if (r.request().method() === 'POST') posts.push(new URLSearchParams(r.request().postData())); return r.fulfill({ json: { ok: true, code: 'abcd12' } }); });
  p.on('pageerror', (e) => { if (!/waitlist/.test(p.url())) errs.push(e.message); }); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(url + '?ref=zzz111'); return { p, errs, posts }; }
for (const [name, viewport] of [['desktop', { width: 1440, height: 810 }], ['phone', { width: 390, height: 844 }]]) test(name, async () => {
  const { p, errs, posts } = await open({ viewport }); await p.waitForSelector('#film.ready');
  const seen = new Set(), [H, film] = await p.evaluate(() => { const n = parseFloat(document.documentElement.style.getPropertyValue('--film')); return [document.querySelector('#run').offsetHeight / (n + 1), n]; });
  for (let s = 0; s <= film; s += .5) { await p.evaluate((y) => scrollTo(0, y), s * H); await p.waitForTimeout(650); const h = await p.evaluate(() => document.querySelector('.beat.on h1,.beat.on h2')?.id); if (h) seen.add(h); }
  assert.equal(seen.size, await p.locator('.beat').count(), [...seen].join());
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  await p.evaluate(() => { location.hash = '#features'; }); await p.waitForTimeout(1500); assert.equal(await p.evaluate(() => document.querySelector('.beat.on h2')?.id), 'h-set');
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(1500); await p.click('#watch'); await p.waitForTimeout(1200); await p.keyboard.press('Shift'); await p.waitForTimeout(100);
  const y = await p.evaluate(() => scrollY); await p.waitForTimeout(400); assert.ok(y > 100); assert.equal(await p.evaluate(() => scrollY), y);
  await p.evaluate(() => { location.hash = '#pricing'; }); await p.waitForTimeout(1200); await p.click('.plan-hi [data-join]'); await p.fill('#f-email', 'test@example.com'); await p.click('#f-next'); await p.waitForSelector('.ob-opt');
  assert.deepEqual(posts.map((x) => x.get('stage')), ['click', 'email']); assert.equal(posts[1].get('plan'), 'founding'); assert.equal(posts[1].get('ref'), 'zzz111');
  const evs = await p.evaluate(() => window.evs); for (const e of ['page_view:', 'section_view:hero', 'section_view:features', 'section_view:pricing', 'plan_click:pricing', 'waitlist_join:']) assert.ok(evs.includes(e), e + ' missing from ' + evs);
  assert.deepEqual(errs, []);
});
test('reduced motion gets the still version', async () => {
  const { p, errs } = await open({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }); assert.equal(await p.locator('.still').first().isVisible(), true); assert.equal(await p.locator('#film').isVisible(), false);
  await p.click('.hero [data-join]'); assert.equal(await p.locator('#f-email').isVisible(), true); assert.deepEqual(errs, []);
});
