import { chromium } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import assert from 'node:assert/strict';
const root = new URL('../bodi-site', import.meta.url).pathname;
const srv = http.createServer((req, res) => {
  const f = path.join(root, req.url.split('?')[0].replace(/^\/bodi\//, '/').replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
  const ext = path.extname(f); res.setHeader('content-type', { '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png', '.js': 'text/javascript', '.json': 'application/json' }[ext] || 'text/plain'); res.end(fs.readFileSync(f));
}).listen(0);
const base = `http://localhost:${srv.address().port}`;
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch();
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);

async function newPage(w, counts) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const posts = []; const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errs.push(m.text()); });
  await page.route('https://script.google.com/**', async (route) => {
    const r = route.request();
    if (r.method() === 'POST') { posts.push(Object.fromEntries(new URLSearchParams(r.postData()))); return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, code: 'abcd12' }) }); }
    const u = new URL(r.url());
    if (u.searchParams.get('action') === 'counts') {
      if (counts === 'fail') return route.fulfill({ status: 500, body: 'no' });
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: true, ...counts }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ ok: false }) });
  });
  await page.route(/fonts\.(googleapis|gstatic)\.com|cloudflareinsights/, (r) => r.abort());
  return { page, posts, errs, ctx };
}

// 1. Landing: eyebrow, meta, counts, "First 200", FAQ
{
  const { page, errs, ctx } = await newPage(1280, { founding: 312, lifetime: 47 });
  await page.goto(base + '/bodi/?utm_source=reddit&utm_campaign=r-adhd&ref=abc123');
  await page.waitForTimeout(800);
  assert.equal((await page.textContent('.hero9 .who')).trim(), 'A Chrome extension for ADHD brains, and anyone who struggles to start.');
  assert.match(await page.getAttribute('meta[name=description]', 'content'), /^Bodi is a Chrome extension for ADHD brains, and anyone who struggles to start\./);
  assert.match(await page.textContent('#pricing'), /Lifetime\s*First 200/);
  assert.equal((await page.textContent('[data-left=founding]')).trim(), '188 of 500 left');
  assert.equal((await page.textContent('[data-left=lifetime]')).trim(), '153 of 200 left');
  ok('hero eyebrow, meta description, "First 200", and counters 188 of 500 / 153 of 200 left');
  assert.match(await page.textContent('#faq'), /fair-use limit of up to 300 setups a month/);
  ok('FAQ has the fair-use line');
  assert.ok((await page.locator('footer a[href="privacy.html"]').count()) >= 1);
  ok('footer links to privacy');
  await page.locator('#pricing').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/site-pricing-1280.png` });
  await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/site-hero-1280.png` });
  assert.deepEqual(errs, []); await ctx.close();
}
// 2. Counter hides when the request fails
{
  const { page, ctx } = await newPage(1280, 'fail');
  await page.goto(base + '/bodi/'); await page.waitForTimeout(800);
  assert.equal(await page.locator('[data-left]:visible').count(), 0);
  ok('counter stays hidden when the request fails (no made-up number)');
  await ctx.close();
}
// 3. Mobile 390: hero, pricing, privacy, funnel
{
  const { page, posts, errs, ctx } = await newPage(390, { founding: 312, lifetime: 47 });
  await page.goto(base + '/bodi/?utm_source=reddit&utm_campaign=r-adhd&ref=abc123'); await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal scroll on index');
  await page.screenshot({ path: `${out}/site-hero-390.png` });
  await page.locator('#pricing').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/site-pricing-390.png` });
  // funnel: join, answer everything
  await page.locator('.p12-btn[data-join=lifetime]').click();
  await page.fill('#f-email', 'test@example.com'); await page.fill('#f-name', 'Tess');
  assert.match(await page.textContent('.ob-trust'), /We only email you about Bodi\. Unsubscribe anytime\. Privacy\./);
  await page.screenshot({ path: `${out}/funnel-1-email-390.png` });
  ok('funnel email step shows "We only email you about Bodi. Unsubscribe anytime. Privacy."');
  await page.click('#f-next'); await page.waitForTimeout(400);
  for (let i = 0; i < 5; i++) { await page.keyboard.press(i === 0 ? '1' : '1'); await page.waitForTimeout(i === 0 || i === 4 ? 150 : 350); if (i === 0 || i === 1) { const nx = page.locator('#f-next'); if (await nx.isEnabled()) await nx.click(); await page.waitForTimeout(350); } }
  await page.waitForTimeout(500);
  const q = await page.textContent('#f-title');
  console.log('   step now:', q);
  await page.screenshot({ path: `${out}/funnel-2-step-390.png` });
  await ctx.close();
}
// 4. Full funnel by clicking options; check POST payloads
{
  const { page, posts, errs, ctx } = await newPage(390, { founding: 1, lifetime: 1 });
  await page.goto(base + '/bodi/?utm_source=reddit&utm_campaign=r-adhd&ref=abc123'); await page.waitForTimeout(500);
  await page.locator('.p12-btn[data-join=founding]').click();
  await page.fill('#f-email', 'test@example.com'); await page.click('#f-next'); await page.waitForTimeout(500);
  const titles = [];
  for (let i = 0; i < 6; i++) {
    titles.push(await page.textContent('#f-title'));
    const opt = page.locator('#f-body .ob-opt').first();
    await opt.click(); await page.waitForTimeout(400);
    const nx = page.locator('#f-next'); if (await nx.count() && await nx.isEnabled()) await nx.click();
    await page.waitForTimeout(400);
    if (/leaderboard|waitlist/.test(page.url())) break;
  }
  console.log('   questions:', titles.join(' | '));
  assert.equal(titles[5], 'Want to test Bodi with a real person first?');
  assert.ok(posts.some((p) => p.stage === 'email' && p.utm_source === 'reddit' && p.utm_campaign === 'r-adhd' && p.ref === 'abc123'), 'email-stage post carries utm + ref');
  const done = posts.find((p) => p.stage === 'complete');
  assert.ok(done, 'complete post sent');
  assert.equal(done.pilot, 'yes'); assert.equal(done.utm_source, 'reddit'); assert.equal(done.utm_campaign, 'r-adhd'); assert.equal(done.ref, 'abc123');
  ok('every signup post carries utm_source, utm_campaign, ref; last question saved as pilot=yes');
  assert.equal(titles.filter((t) => /ADHD/.test(t)).length, 1);
  await ctx.close();
}
// 5. Waitlist page signup later, with no params: attribution remembered
{
  const { page, posts, ctx } = await newPage(390, { founding: 1, lifetime: 1 });
  await page.goto(base + '/bodi/?utm_source=tiktok&utm_campaign=video-1&ref=zzz999'); await page.waitForTimeout(300);
  await page.goto(base + '/bodi/waitlist.html'); await page.waitForTimeout(500);
  assert.match(await page.textContent('.wl3-fine'), /Unsubscribe anytime\. Privacy\./);
  await page.screenshot({ path: `${out}/waitlist-390.png` });
  await page.fill('#wl-email', 'later@example.com'); await page.click('#wl-go'); await page.waitForTimeout(800);
  const p = posts.find((x) => x.stage === 'email');
  assert.equal(p.utm_source, 'tiktok'); assert.equal(p.utm_campaign, 'video-1'); assert.equal(p.ref, 'zzz999');
  ok('waitlist signup on a later page still carries utm_source, utm_campaign, ref');
  await ctx.close();
}
// 6. Privacy page at both sizes
for (const w of [390, 1280]) {
  const { page, errs, ctx } = await newPage(w, 'fail');
  await page.goto(base + '/bodi/privacy.html'); await page.waitForTimeout(500);
  const t = await page.textContent('main');
  for (const k of ['What we collect', 'Where it\'s stored', 'We never sell it', 'Delete your data', 'Your rights', 'Cookies', 'UK and EU GDPR', '[your email address]']) assert.ok(t.includes(k), k);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal scroll at ' + w);
  await page.screenshot({ path: `${out}/privacy-${w}.png`, fullPage: w === 390 });
  assert.deepEqual(errs, []);
  await ctx.close();
}
ok('privacy page renders at 390 and 1280, no horizontal scroll, email placeholder in place');
await b.close(); srv.close();
