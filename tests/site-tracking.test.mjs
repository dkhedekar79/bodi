// Every site event from docs/tracking.md fires with the right properties. Run: node tests/site-tracking.test.mjs [shotsDir]
import { chromium } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import assert from 'node:assert/strict';
const root = new URL('../bodi-site', import.meta.url).pathname;
const srv = http.createServer((req, res) => {
  const f = path.join(root, req.url.split('?')[0].replace(/^\/bodi\//, '/').replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', { '.html': 'text/html', '.webp': 'image/webp', '.png': 'image/png' }[path.extname(f)] || 'text/plain'); res.end(fs.readFileSync(f));
}).listen(0);
const base = `http://localhost:${srv.address().port}/bodi/`;
const b = await chromium.launch();
let n = 0; const ok = (m) => console.log(`ok ${++n} ${m}`);

async function open(url, w = 1280) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
  const page = await ctx.newPage();
  const ev = [];
  await page.addInitScript(() => { // keep events in sessionStorage so they survive the redirect to the waitlist page
    window.__bodiTrackSink = (e) => { const a = JSON.parse(sessionStorage.getItem('ev') || '[]'); a.push(e); sessionStorage.setItem('ev', JSON.stringify(a)); window.__bodiEvents = a; };
    window.__bodiEvents = JSON.parse(sessionStorage.getItem('ev') || '[]');
  });
  await page.route('https://script.google.com/**', (r) => r.request().method() === 'POST'
    ? r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true,"code":"abcd12"}' })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":false}' }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(url); await page.waitForTimeout(500);
  const events = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('ev') || '[]'));
  return { page, events, ctx };
}
const named = (evs, name) => evs.filter((e) => e.event === name);

// ---- landing page
{
  const { page, events, ctx } = await open(base + '?utm_source=reddit&utm_campaign=r-adhd&ref=abc123');
  let evs = await events();
  const pv = named(evs, 'page_view')[0];
  assert.ok(pv); assert.equal(pv.properties.utm_source, 'reddit'); assert.equal(pv.properties.utm_campaign, 'r-adhd'); assert.equal(pv.properties.ref, 'abc123');
  assert.equal(pv.properties.device, 'desktop'); assert.equal(pv.properties.page, 'index'); assert.match(pv.distinct_id, /^[a-z0-9]{6}$/);
  assert.equal(named(evs, 'ref_landing').length, 1);
  ok('page_view and ref_landing carry utm_source, utm_campaign, ref, device, page');

  for (const id of ['features', 'how', 'planning', 'groups', 'pricing', 'faq']) { await page.locator('#' + id).scrollIntoViewIfNeeded(); await page.waitForTimeout(250); }
  await page.locator('#s-cta').scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await page.waitForTimeout(300);
  evs = await events();
  const secs = named(evs, 'section_view').map((e) => e.properties.section);
  for (const s of ['hero', 'features', 'how', 'planning', 'groups', 'pricing', 'faq', 'cta']) assert.ok(secs.includes(s), 'section ' + s + ' in ' + secs);
  assert.equal(new Set(secs).size, secs.length, 'each section once');
  assert.deepEqual(named(evs, 'scroll_depth').map((e) => e.properties.percent).sort((a, c) => a - c), [25, 50, 75, 100]);
  ok('section_view for all 8 sections (once each) and scroll_depth 25/50/75/100');

  await page.locator('#pricing').scrollIntoViewIfNeeded();
  await page.click('[data-cur="USD"]'); await page.click('[data-cur="GBP"]');
  evs = await events();
  assert.deepEqual(named(evs, 'currency_toggle').map((e) => e.properties.currency), ['USD', 'GBP']);
  await page.click('details:has-text("What can he see?") summary'); await page.waitForTimeout(300);
  evs = await events();
  assert.equal(named(evs, 'faq_open')[0].properties.question, 'What can he see?');
  ok('currency_toggle and faq_open (with the question)');

  await page.evaluate(() => document.addEventListener('click', (e) => { if (e.target.closest('header.nav a')) e.preventDefault(); })); // stay on the page
  await page.click('.nav .js-cta'); await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.locator('.hero-in .js-cta').click(); await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.locator('#pricing [data-join=lifetime]').click(); await page.waitForTimeout(300);
  evs = await events();
  const cta = named(evs, 'cta_click').map((e) => e.properties.location);
  assert.ok(cta.includes('nav') && cta.includes('hero') && cta.includes('pricing'), cta.join());
  assert.ok(named(evs, 'cta_click').every((e) => e.properties.label.length > 0));
  assert.deepEqual(named(evs, 'plan_click').map((e) => e.properties.plan), ['free', 'free', 'lifetime']);
  ok('cta_click with location (nav, hero, pricing) and label; plan_click lifetime');

  // survey: email, then answer 3 and abandon
  await page.fill('#f-email', 'test@example.com'); await page.click('#f-next'); await page.waitForTimeout(500);
  await page.locator('#f-body .ob-opt').first().click(); await page.waitForTimeout(200);
  await page.click('#f-next'); await page.waitForTimeout(500);
  await page.locator('#f-body .ob-opt').nth(1).click(); await page.waitForTimeout(200);
  await page.click('#f-next'); await page.waitForTimeout(500);
  await page.locator('#f-body .ob-opt').first().click(); await page.waitForTimeout(500); // ADHD question, single choice auto-advances
  await page.click('#f-close'); await page.waitForTimeout(300);
  evs = await events();
  assert.equal(named(evs, 'waitlist_join')[0].properties.via, 'funnel');
  const steps = named(evs, 'survey_step');
  assert.deepEqual(steps.map((e) => e.properties.step), [1, 2, 3, 4]);
  assert.deepEqual(steps.map((e) => e.properties.question), ['email', 'struggle', 'want', 'adhd']);
  assert.equal(steps[3].properties.answer, '(not tracked)', 'ADHD answer is never sent');
  assert.ok(!JSON.stringify(evs).includes('test@example.com'), 'email never in events');
  assert.ok(!JSON.stringify(evs).includes('Diagnosed'), 'no ADHD answer in events');
  const ab = named(evs, 'survey_abandon');
  assert.equal(ab.length, 3); // the nav and hero funnels closed at step 1, then this one
  assert.equal(ab[0].properties.last_step, 1); assert.ok(ab[2].properties.last_step >= 4);
  ok('survey_step (number + answer), waitlist_join, survey_abandon with last step; no email, no ADHD answer');
  await ctx.close();
}
// ---- completing the survey fires signup_complete
{
  const { page, events, ctx } = await open(base + '?utm_source=tiktok');
  await page.locator('#pricing [data-join=founding]').click();
  await page.fill('#f-email', 'done@example.com'); await page.click('#f-next'); await page.waitForTimeout(500);
  for (let i = 0; i < 6; i++) {
    await page.locator('#f-body .ob-opt').first().click(); await page.waitForTimeout(350);
    const nx = page.locator('#f-next'); if (await nx.count() && await nx.isEnabled()) await nx.click(); await page.waitForTimeout(450);
  }
  await page.waitForTimeout(800);
  const evs = await events();
  const sc = named(evs, 'signup_complete');
  assert.equal(sc.length, 1); assert.equal(sc[0].properties.plan, 'founding'); assert.equal(sc[0].properties.utm_source, 'tiktok');
  assert.equal(named(evs, 'survey_abandon').length, 0);
  ok('signup_complete fires once, no abandon');
  await ctx.close();
}
// ---- waitlist page: join, share
{
  const { page, events, ctx } = await open(base + 'waitlist.html?utm_source=x&ref=zzz999', 390);
  assert.equal(named(await events(), 'page_view')[0].properties.device, 'mobile');
  await page.fill('#wl-email', 'w@example.com'); await page.click('#wl-go'); await page.waitForTimeout(1200);
  await page.waitForTimeout(800);
  // after reload the joined view shows share buttons
  await page.evaluate(() => { sessionStorage.setItem('ev', '[]'); });
  await page.click('#sh-x', { modifiers: [] }).catch(() => {}); // opens a new tab; fine
  await page.click('#wl-copy'); await page.click('#sh-wa').catch(() => {});
  const evs = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ev') || '[]'));
  const ch = named(evs, 'share_click').map((e) => e.properties.channel);
  assert.ok(ch.includes('copy') && ch.includes('post') && ch.includes('whatsapp'), ch.join());
  ok('share_click for copy, post, whatsapp');
  await ctx.close();
}
// waitlist_join on the waitlist page itself
{
  const { page, events, ctx } = await open(base + 'waitlist.html', 390);
  await page.fill('#wl-email', 'w@example.com'); await page.click('#wl-go'); await page.waitForTimeout(1500);
  assert.ok(named(await events(), 'waitlist_join').some((e) => e.properties.via === 'waitlist_page'));
  ok('waitlist_join fires from the waitlist page');
  await ctx.close();
}
// ---- welcome page links the site visitor to the install
{
  const { page, events, ctx } = await open(base + 'welcome.html?x=123e4567-e89b-42d3-a456-426614174000');
  const evs = await events();
  const al = named(evs, '$create_alias')[0];
  assert.equal(al.properties.alias, '123e4567-e89b-42d3-a456-426614174000');
  assert.equal(al.properties.distinct_id, al.distinct_id);
  assert.ok(named(evs, 'install_landing').length === 1 && named(evs, 'page_view')[0].properties.page === 'welcome');
  ok('welcome page sends $create_alias linking the site code to the install ID');
  await ctx.close();
}
// ---- Do Not Track: nothing fires
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => { Object.defineProperty(navigator, 'doNotTrack', { value: '1' }); window.__bodiEvents = []; window.__bodiTrackSink = (e) => window.__bodiEvents.push(e); });
  await page.route(/fonts\.|script\.google/, (r) => r.abort());
  await page.goto(base); await page.waitForTimeout(500);
  assert.equal((await page.evaluate(() => JSON.parse(sessionStorage.getItem('ev') || '[]'))).length, 0);
  ok('Do Not Track: no events');
  await ctx.close();
}
await b.close(); srv.close();
