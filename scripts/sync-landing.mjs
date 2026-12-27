#!/usr/bin/env node
// Copies the built landing page (bodi-site/) into web/public/, so the app's own address opens on it too.
//   node scripts/sync-landing.mjs      (also run at the end of src/build.py)
// Don't edit the copies. web/proxy.ts shows landing.html at "/" to anyone without a workspace, and mobile.html to phones.
// Nothing here links to the app: until launch the public site is only the waitlist, and the app is
// reached by its own address (/onboarding).
import { cpSync, copyFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'bodi-site'), to = join(root, 'web', 'public');

copyFileSync(join(from, 'index.html'), join(to, 'landing.html'));
// The guides (src/guides/) come along too, so the footer's links work here. sitemap.xml, robots.txt, llms.txt, the share image and the IndexNow key are for search engines.
const search = ['sitemap.xml', 'robots.txt', 'llms.txt', 'og.png', ...readdirSync(from).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f))];
const guides = ['mobile.html', 'guides.html', 'guides.css', ...search, ...readdirSync(join(root, 'src', 'guides')).filter((f) => f.endsWith('.html'))];
for (const f of [...guides, 'waitlist.html', 'privacy.html', 'welcome.html', 'favicon.png', 'hero-night.webp', 'sky.webp', 'scene-dawn.webp', 'scene-dusk.webp']) copyFileSync(join(from, f), join(to, f));
for (const d of ['bodi', 'fonts', 'scenes']) cpSync(join(from, d), join(to, d), { recursive: true });
console.log('synced the landing page -> web/public');
