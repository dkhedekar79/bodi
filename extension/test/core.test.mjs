import test from 'node:test';
import assert from 'node:assert/strict';
import { matchBlocklist, DEFAULT_BLOCKLIST, streak, dayKey, siteName, pickDriftLine, DRIFT_LINE_COUNT, cleanList } from '../lib/core.js';

test('blocklist: Shorts blocked, normal YouTube is not', () => {
  assert.equal(matchBlocklist('https://www.youtube.com/shorts/abc', DEFAULT_BLOCKLIST), 'youtube.com/shorts');
  assert.equal(matchBlocklist('https://youtube.com/watch?v=1', DEFAULT_BLOCKLIST), null);
  assert.equal(matchBlocklist('https://m.youtube.com/shorts', DEFAULT_BLOCKLIST), 'youtube.com/shorts');
  assert.equal(matchBlocklist('https://youtube.com/shortsfoo', DEFAULT_BLOCKLIST), null);
});
test('blocklist: subdomains match, lookalikes do not', () => {
  assert.equal(matchBlocklist('https://old.reddit.com/r/adhd', DEFAULT_BLOCKLIST), 'reddit.com');
  assert.equal(matchBlocklist('https://x.com/home', DEFAULT_BLOCKLIST), 'x.com');
  assert.equal(matchBlocklist('https://netflix.com', DEFAULT_BLOCKLIST), 'netflix.com');
  assert.equal(matchBlocklist('https://box.com', DEFAULT_BLOCKLIST), null);
  assert.equal(matchBlocklist('https://notreddit.com', DEFAULT_BLOCKLIST), null);
  assert.equal(matchBlocklist('chrome://newtab', DEFAULT_BLOCKLIST), null);
});
test('cleanList normalises and dedupes', () => {
  assert.deepEqual(cleanList(['https://www.Reddit.com/', 'reddit.com', ' ', 'bad host!']), ['reddit.com']);
});
test('streak counts days in a row, forgiving an empty today', () => {
  const now = new Date(2026, 11, 10, 9).getTime();
  const d = (n) => dayKey(new Date(2026, 11, 10 - n, 12).getTime());
  assert.equal(streak([], now), 0);
  assert.equal(streak([d(0)], now), 1);
  assert.equal(streak([d(1), d(2), d(3)], now), 3);
  assert.equal(streak([d(0), d(1), d(3)], now), 2);
  assert.equal(streak([d(2)], now), 0);
});
test('Bodi speaks plainly', () => {
  assert.equal(siteName('https://www.youtube.com/shorts/x'), 'YouTube');
  const banned = /optimi[sz]e|productiv|leverage|session|\blowkey\b|\bngl\b|\bfr\b/i;
  for (let i = 0; i < DRIFT_LINE_COUNT; i++) {
    const line = pickDriftLine({ site: 'YouTube', minLeft: 18, task: 'the intro' }, () => i / DRIFT_LINE_COUNT);
    assert.ok(!banned.test(line), line);
  }
  assert.equal(pickDriftLine({ site: 'YouTube', minLeft: 18, task: 'the intro' }, () => 0), "That's YouTube. 18 minutes left on the intro.");
});

import { isAllowlisted, neverSend, urlKey, aiDriftLine, ranMs, timeWord, LINES, DEFAULT_ALLOWLIST } from '../lib/core.js';
test('allowlist: work site, Docs, Canvas pass; random sites do not', () => {
  const work = 'https://www.example.edu/essay';
  assert.ok(isAllowlisted('https://docs.google.com/document/d/1', work, DEFAULT_ALLOWLIST));
  assert.ok(isAllowlisted('https://canvas.myuni.edu/courses/1', work, DEFAULT_ALLOWLIST));
  assert.ok(isAllowlisted('https://notion.so/page', work, DEFAULT_ALLOWLIST));
  assert.ok(isAllowlisted('https://library.example.edu/x', work, DEFAULT_ALLOWLIST));
  assert.ok(isAllowlisted('https://www.google.com/search?q=x', work, DEFAULT_ALLOWLIST));
  assert.ok(!isAllowlisted('https://www.google.com/maps', work, DEFAULT_ALLOWLIST));
  assert.ok(!isAllowlisted('https://www.youtube.com/watch?v=1', work, DEFAULT_ALLOWLIST));
});
test('never send mail, banking, messaging; URL key drops the hash', () => {
  assert.ok(neverSend('https://mail.google.com/mail/u/0'));
  assert.ok(neverSend('https://online.mybank.com/login'));
  for (const h of ['chase.com/', 'app.revolut.com/', 'outlook.office365.com/mail', 'web.telegram.org/a']) assert.ok(neverSend('https://' + h), h);
  assert.ok(!neverSend('https://www.youtube.com/watch?v=1'));
  assert.equal(urlKey('https://a.com/x?y=1#frag'), 'https://a.com/x?y=1');
});
test('AI drift line is plain and short', () => {
  assert.equal(aiDriftLine({ why: 'unrelated entertainment video', minLeft: 18, task: 'the intro' }), 'Unrelated entertainment video. 18 minutes left on the intro.');
});

import { parseCommand, tabMatches, wantsDeep } from '../lib/commands.js';
test('chat commands parse', () => {
  assert.deepEqual(parseCommand('How long left?'), { type: 'time' });
  assert.deepEqual(parseCommand('pause'), { type: 'pause' });
  assert.deepEqual(parseCommand('Close everything but Docs'), { type: 'close_but', arg: 'docs' });
  assert.deepEqual(parseCommand('close everything except my google docs tabs'), { type: 'close_but', arg: 'google docs' });
  assert.equal(parseCommand("what's a good thesis for my essay"), null);
  assert.equal(parseCommand('pause my music recommendations'), null);
});
test('tab matching and deep chat', () => {
  assert.ok(tabMatches('docs', { url: 'https://docs.google.com/document/d/1', title: 'x' }));
  assert.ok(tabMatches('docs', { url: 'https://example.com', title: 'Docs: notes' }));
  assert.ok(!tabMatches('docs', { url: 'https://youtube.com', title: 'cats' }));
  assert.ok(wantsDeep('check my thesis: x'));
  assert.ok(!wantsDeep("I can't start"));
});

import { parseSources, deriveTask as dt, outlineToText, shortTitle as st2 } from '../lib/core.js';
test('parseSources takes links, bare domains, trailing junk; ignores the rest', () => {
  assert.deepEqual(parseSources('https://a.com/x#frag\nb.org/path, (https://c.net/y).\nnot a link\nhttps://a.com/x'), ['https://a.com/x', 'https://b.org/path', 'https://c.net/y']);
  assert.deepEqual(parseSources('javascript:alert(1) ftp://x.com chrome://settings'), []);
  assert.equal(parseSources(Array.from({ length: 20 }, (_, i) => `https://s${i}.com`).join(' ')).length, 8);
});
test('task names and group titles', () => {
  assert.equal(dt('Discuss the causes of inflation. 1200 words.'), 'Discuss the causes of inflation');
  assert.equal(dt(''), 'my essay');
  assert.ok(dt('x'.repeat(10) + ' ' + 'word '.repeat(30)).length <= 49);
  assert.equal(st2('Discuss the main causes of inflation in the 2020s'), 'Discuss the main causes of…');
  assert.equal(st2('Econ essay'), 'Econ essay');
});
test('outline copies as plain text', () => {
  const t = outlineToText({ thesis: 'T', sections: [{ heading: 'A', points: ['x', 'y'] }], first_step: 'Go.' }, 'Essay');
  assert.equal(t, 'Essay\n\nWorking thesis: T\n\n1. A\n   - x\n   - y\n\nFirst step: Go.\n');
});

import { categoryFromPage, cleanTrack, siteCategory, TRACK_EVENTS } from '../lib/core.js';
test('tracking: only allowlisted events and plain-word values get through', () => {
  assert.equal(cleanTrack('page_text', { a: 1 }), null);
  assert.deepEqual(cleanTrack('lock_in_start', { length: 25, url: 'https://x.com' }), { length: 25 });
  assert.deepEqual(cleanTrack('drift_detected', { source: 'local', category: 'https://youtube.com/shorts' }), { source: 'local' });
  assert.deepEqual(cleanTrack('drift_detected', { source: 'ai', category: 'video' }), { source: 'ai', category: 'video' });
  assert.deepEqual(cleanTrack('nudge_action', { action: 'the user is reading about a medical condition today' }), {});
  assert.deepEqual(cleanTrack('ai_call', { endpoint: 'classify', model: 'claude-haiku-5-5', input_tokens: 800, output_tokens: 40, cost_usd: 0.0001 }), { endpoint: 'classify', model: 'claude-haiku-5-5', input_tokens: 800, output_tokens: 40, cost_usd: 0.0001 });
  assert.deepEqual(cleanTrack('setup_run', { recipe: 'essay', success: false, error: 'no_prompt', title: 'Secret' }), { recipe: 'essay', success: false, error: 'no_prompt' });
  for (const [e, keys] of Object.entries(TRACK_EVENTS)) for (const k of keys) assert.ok(!/url|title|text|task|page|email|name$/i.test(k) || k === 'name', `event ${e} has a risky key ${k}`);
});
test('site categories are coarse', () => {
  assert.deepEqual(['https://www.youtube.com/shorts/1', 'https://old.reddit.com/r/x', 'https://www.bbc.co.uk/news', 'https://example.com'].map(siteCategory), ['video', 'social', 'news', 'other']);
  assert.deepEqual(['https://docs.google.com/d/1', 'https://en.wikipedia.org/x', 'https://github.com/a', 'https://www.amazon.co.uk', 'https://claude.ai/new', 'https://music.youtube.com', 'https://www.google.com/search?q=a', 'https://lse.ac.uk', 'https://mail.google.com', 'https://roblox.com', 'https://my-school.sch.uk'].map(siteCategory), ['work', 'learning', 'dev', 'shopping', 'ai', 'music', 'search', 'learning', 'mail', 'games', 'learning']);
});

import { validate, sanitize, TOOLS } from '../lib/actions.js';
import { paragraphs, bodyRequests, headerText, firstHeadingId, lastName } from '../lib/docformat.js';
import { readFileSync } from 'node:fs';
test('tool schemas: extension copy matches the Worker copy byte for byte', () => {
  assert.equal(readFileSync(new URL('../lib/tools.js', import.meta.url), 'utf8'), readFileSync(new URL('../../worker/src/tools.js', import.meta.url), 'utf8'), 'run: npm run sync-tools');
  assert.deepEqual(Object.keys(TOOLS), ['open_tabs', 'close_tabs_except', 'group_tabs', 'block_sites', 'create_doc', 'format_doc', 'insert_outline', 'create_file', 'start_block']);
});
test('actions are validated against their strict schemas', () => {
  assert.ok(validate('close_tabs_except', { keep: ['docs'] }).ok);
  assert.ok(!validate('close_tabs_except', { keep: ['docs'], extra: 1 }).ok, 'extra property');
  assert.ok(!validate('close_tabs_except', {}).ok, 'missing keep');
  assert.ok(!validate('block_sites', { sites: ['a.com'], minutes: 100000 }).ok, 'range');
  assert.ok(!validate('start_block', { task: 'x', minutes: 30 }).ok, 'enum');
  assert.ok(!validate('rm_rf', {}).ok);
  assert.ok(!validate('open_tabs', { urls: 'https://a.com', group_title: '' }).ok, 'urls must be a list');
  assert.ok(validate('insert_outline', { thesis: 't', sections: [{ heading: 'h', points: ['p'] }], first_step: 's' }).ok);
  assert.ok(!validate('insert_outline', { thesis: 't', sections: [], first_step: 's' }).ok, 'needs a section');
});
test('sanitize keeps only web links and plain domains', () => {
  assert.deepEqual(sanitize('open_tabs', { urls: ['https://a.com', 'javascript:alert(1)', 'chrome://settings'], group_title: '' }).args.urls, ['https://a.com']);
  assert.ok(!sanitize('open_tabs', { urls: ['file:///etc/passwd'], group_title: '' }).ok);
  assert.deepEqual(sanitize('block_sites', { sites: ['https://www.YouTube.com/shorts', 'not a domain'], minutes: 30 }).args.sites, ['youtube.com']);
});
test('doc requests: MLA and APA headers, Times New Roman 12, double spacing, headings, bullets', () => {
  const outline = { thesis: 'T', sections: [{ heading: 'A', points: ['a1', 'a2'] }, { heading: 'B', points: ['b1'] }], first_step: 's' };
  const mla = paragraphs({ style: 'MLA', title: 'Essay', author: 'Maya Chen', instructor: 'Prof X', course: 'ENGL 102', date: '2 December 2026', outline });
  assert.deepEqual(mla.slice(0, 5).map((p) => p.text), ['Maya Chen', 'Prof X', 'ENGL 102', '2 December 2026', 'Essay']);
  const apa = paragraphs({ style: 'APA', title: 'Essay', author: 'Maya Chen', instructor: 'Prof X', course: 'ENGL 102', date: 'd' });
  assert.deepEqual(apa.map((p) => p.text), ['Essay', 'Maya Chen', 'ENGL 102', 'Prof X', 'd']);
  const { requests, text } = bodyRequests(mla);
  assert.equal(requests[0].insertText.location.index, 1);
  const end = text.length + 1;
  assert.ok(requests.some((r) => r.updateParagraphStyle && r.updateParagraphStyle.paragraphStyle.lineSpacing === 200 && r.updateParagraphStyle.range.endIndex === end));
  const font = requests.filter((r) => r.updateTextStyle).find((r) => r.updateTextStyle.textStyle.weightedFontFamily);
  assert.equal(font.updateTextStyle.textStyle.weightedFontFamily.fontFamily, 'Times New Roman'); assert.equal(font.updateTextStyle.textStyle.fontSize.magnitude, 12);
  // font comes after the heading styles so it isn't overridden
  assert.ok(requests.indexOf(font) > requests.findIndex((r) => r.updateParagraphStyle && r.updateParagraphStyle.paragraphStyle.namedStyleType === 'HEADING_2'));
  assert.equal(requests.filter((r) => r.createParagraphBullets).length, 2, 'one bullet run per section');
  assert.equal(headerText({ style: 'MLA', title: 'T', author: 'Maya Chen' }), 'Chen'); assert.equal(lastName(''), '');
  assert.equal(headerText({ style: 'APA', title: 'A short title', author: 'x' }), 'A SHORT TITLE');
  assert.equal(firstHeadingId({ body: { content: [{ paragraph: { paragraphStyle: { namedStyleType: 'NORMAL_TEXT' } } }, { paragraph: { paragraphStyle: { namedStyleType: 'HEADING_2', headingId: 'h.9' } } }] } }), 'h.9');
});

test('page data decides the category when the site name does not', () => {
  assert.equal(siteCategory('https://obscure-streams.tv.example/x', { title: 'Watch Episode 4 - Season 2 | Free Streaming', desc: 'Watch the latest episode online' }), 'video');
  assert.equal(siteCategory('https://thingsfor.sale', { title: 'Shop shoes - free shipping', desc: 'Add to cart. Great prices and deals.' }), 'shopping');
  assert.equal(siteCategory('https://notes.example.org', { title: 'GCSE Physics revision notes', desc: 'Free lessons, quizzes and flashcards for students' }), 'learning');
  assert.equal(categoryFromPage({ title: 'My page', ogType: 'video.other' }), 'video');
  assert.equal(siteCategory('https://example.org/', { title: 'Home' }), 'other');
  assert.equal(siteCategory('https://youtube.com/', { title: 'Shop deals' }), 'video'); // known site names win
});

test('a stopwatch counts time run, keeps it through a pause, and never says what is left', () => {
  const b = { stopwatch: true, length: 240, startedAt: 0, endsAt: 240 * 60000, paused: false };
  assert.equal(ranMs(b, 12 * 60000), 12 * 60000);
  assert.equal(timeWord(b, 12 * 60000), '12 minutes in');
  assert.equal(ranMs({ ...b, paused: true, remainingMs: 228 * 60000 }, 99 * 60000), 12 * 60000);
  assert.equal(timeWord({ length: 25, endsAt: 25 * 60000 }, 24 * 60000), '1 minute left');
  for (const r of [0, .3, .6, .9]) assert.doesNotMatch(pickDriftLine({ site: 'YouTube', minLeft: null, task: 'the intro' }, () => r), /\d|left|null|NaN/);
  assert.equal(LINES.closing({ site: 'YouTube', minLeft: null }), "That's YouTube. Closing it and taking you back.");
  assert.equal(aiDriftLine({ why: 'a vlog', minLeft: null, task: 'the intro' }), 'A vlog. Back to the intro.');
});
