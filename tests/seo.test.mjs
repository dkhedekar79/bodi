// Checks every public page is ready for search: titles, descriptions, canonicals, structured data, links, sitemap.
// Run after python3 src/build.py:  node --test tests/seo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const root = new URL('../bodi-site/', import.meta.url).pathname;
const BASE = 'https://www.usebodi.com/';
const pages = readdirSync(root).filter((f) => f.endsWith('.html') && !['welcome.html', 'mobile.html'].includes(f)).map((f) => ({ f, h: readFileSync(root + f, 'utf8') }));
const one = (h, re) => { const m = [...h.matchAll(re)]; assert.equal(m.length, 1, `${re} found ${m.length} times`); return m[0][1]; };
const un = (s) => s.replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');

test('each page has its own title, description, canonical and one h1', () => {
  const seen = new Set();
  for (const { f, h } of pages) {
    const top = h.split('</head>')[0];
    const t = un(one(top, /<title>(.*?)<\/title>/g)), d = un(one(top, /<meta name="description" content="(.*?)">/g));
    assert.ok(t.length <= 70, `${f} title is ${t.length}`); assert.ok(d.length >= 70 && d.length <= 170, `${f} description is ${d.length}`);
    for (const x of [t, d]) { assert.ok(!seen.has(x), `${f} repeats: ${x}`); seen.add(x); }
    assert.equal(one(top, /<link rel="canonical" href="(.*?)">/g), BASE + (f === 'index.html' ? '' : f));
    assert.equal((h.match(/<h1[\s>]/g) || []).length, 1, `${f} h1`);
    assert.doesNotMatch(top, /noindex/);
  }
});
test('the phone home page is the same page to a search engine, and nothing on it moves', () => {
  const m = readFileSync(root + 'mobile.html', 'utf8'), d = readFileSync(root + 'index.html', 'utf8');
  for (const re of [/<title>(.*?)<\/title>/g, /<meta name="description" content="(.*?)">/g, /<link rel="canonical" href="(.*?)">/g]) assert.equal(one(m, re), one(d, re));
  assert.equal((m.match(/<h1[\s>]/g) || []).length, 1); assert.ok(m.includes('google-site-verification'));
  assert.doesNotMatch(m, /@keyframes|transition:|animation:|scroll-behavior|<video|<button|<dialog|<details/);
  for (const [, u] of m.replace(/<script.*?<\/script>/gs, '').matchAll(/(?:href|src)="([^"#]+)"|url\(([^)]+)\)/g).map((x) => [0, x[1] || x[2]])) if (!/^https?:/.test(u)) assert.ok(existsSync(root + (u.split(/[#?]/)[0].replace('./', '') || 'index.html')), u);
  const faq = JSON.parse(one(m, /<script type="application\/ld\+json">(.*?)<\/script>/gs))['@graph'].find((n) => n['@type'] === 'FAQPage'); assert.ok(faq.mainEntity.length >= 5);
  assert.equal(readFileSync(new URL('../web/public/mobile.html', import.meta.url), 'utf8'), m);
});
test('structured data parses and FAQ answers are on the page', () => {
  for (const { f, h } of pages) for (const [, j] of h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    const plain = un(h.replace(/<script.*?<\/script>/gs, '').replace(/<[^>]+>/g, ''));
    for (const n of JSON.parse(j)['@graph']) if (n['@type'] === 'FAQPage') { assert.ok(n.mainEntity.length); for (const q of n.mainEntity) assert.ok(plain.includes(q.acceptedAnswer.text), `${f}: ${q.name}`); }
  }
});
test('the home page tells Google the site is called Bodi, and the film it names exists', () => {
  const graph = JSON.parse(one(pages.find((p) => p.f === 'index.html').h, /<script type="application\/ld\+json">(.*?)<\/script>/gs))['@graph'];
  const of = (t) => graph.find((n) => n['@type'] === t);
  assert.equal(of('WebSite').name, 'Bodi'); assert.equal(of('WebSite').url, BASE); assert.ok(of('WebSite').alternateName.includes('usebodi.com'));
  for (const u of [of('VideoObject').contentUrl, of('VideoObject').thumbnailUrl]) assert.ok(existsSync(root + u.replace(BASE, '')), u);
});
test('every internal link and image exists, and nothing links to the app', () => {
  for (const { f, h } of pages) for (const [, u] of h.replace(/<script.*?<\/script>/gs, '').matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.doesNotMatch(u, /onboarding|bodi-gamma|daiwikkhedekar\.me/, f);
    if (/^(https?:|mailto:|data:|#)/.test(u)) continue;
    const p = u.replace(/^\.\//, '').split(/[#?]/)[0]; assert.ok(p === '' || existsSync(root + p), `${f} -> ${u}`);
  }
});
test('the Vercel copy has what search engines ask for', () => {
  const pub = new URL('../web/public/', import.meta.url).pathname;
  const key = readdirSync(root).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
  for (const f of ['sitemap.xml', 'robots.txt', 'llms.txt', 'og.png', key, ...pages.map((p) => p.f).filter((f) => f !== 'index.html')]) assert.ok(readFileSync(pub + f).equals(readFileSync(root + f)), f);
  assert.match(readFileSync(pub + 'robots.txt', 'utf8'), new RegExp(`Sitemap: ${BASE}sitemap.xml`));
});
test('the sitemap and llms.txt list every page', () => {
  const s = readFileSync(root + 'sitemap.xml', 'utf8'), l = readFileSync(root + 'llms.txt', 'utf8');
  for (const { f } of pages) { const u = BASE + (f === 'index.html' ? '' : f); assert.ok(s.includes(`<loc>${u}</loc>`), f); if (f !== 'guides.html') assert.ok(l.includes(u), f); }
});
