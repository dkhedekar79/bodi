// Checks every public page is ready for search: titles, descriptions, canonicals, structured data, links, sitemap.
// Run after python3 src/build.py:  node --test tests/seo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
const root = new URL('../bodi-site/', import.meta.url).pathname;
const BASE = 'https://daiwikkhedekar.me/bodi/';
const pages = readdirSync(root).filter((f) => f.endsWith('.html') && f !== 'welcome.html').map((f) => ({ f, h: readFileSync(root + f, 'utf8') }));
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
test('structured data parses and FAQ answers are on the page', () => {
  for (const { f, h } of pages) for (const [, j] of h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    const plain = un(h.replace(/<script.*?<\/script>/gs, '').replace(/<[^>]+>/g, ''));
    for (const n of JSON.parse(j)['@graph']) if (n['@type'] === 'FAQPage') { assert.ok(n.mainEntity.length); for (const q of n.mainEntity) assert.ok(plain.includes(q.acceptedAnswer.text), `${f}: ${q.name}`); }
  }
});
test('every internal link and image exists, and nothing links to the app', () => {
  for (const { f, h } of pages) for (const [, u] of h.replace(/<script.*?<\/script>/gs, '').matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.doesNotMatch(u, /onboarding|bodi-gamma/, f);
    if (/^(https?:|mailto:|data:|#)/.test(u)) continue;
    const p = u.replace(/^\.\//, '').split(/[#?]/)[0]; assert.ok(p === '' || existsSync(root + p), `${f} -> ${u}`);
  }
});
test('the sitemap and llms.txt list every page', () => {
  const s = readFileSync(root + 'sitemap.xml', 'utf8'), l = readFileSync(root + 'llms.txt', 'utf8');
  for (const { f } of pages) { const u = BASE + (f === 'index.html' ? '' : f); assert.ok(s.includes(`<loc>${u}</loc>`), f); if (f !== 'guides.html') assert.ok(l.includes(u), f); }
});
