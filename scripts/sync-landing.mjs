#!/usr/bin/env node
// Copies the built landing page (bodi-site/) into web/public/, so the app's own address opens on it too.
//   node scripts/sync-landing.mjs      (also run at the end of src/build.py)
// Don't edit the copies. The only difference is an "Open Bodi" link into the app, which the GitHub Pages
// version doesn't have. web/proxy.ts shows landing.html at "/" to anyone without a workspace.
import { cpSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'bodi-site'), to = join(root, 'web', 'public');

function swap(html, before, after) {
  if (html.split(before).length !== 2) throw new Error(`expected one place for the app link: ${before}`);
  return html.replace(before, after);
}
let home = readFileSync(join(from, 'index.html'), 'utf8');
home = swap(home, '<a class="nt-btn nt-btn-line nt-btn-sm" href="waitlist.html">Leaderboard</a>', '<a class="nt-btn nt-btn-line nt-btn-sm" href="/onboarding">Open Bodi</a>');
home = swap(home, '<a href="#faq">FAQ</a><a href="waitlist.html">Leaderboard</a>', '<a href="#faq">FAQ</a><a href="waitlist.html">Leaderboard</a><a href="/onboarding">Open Bodi</a>');
writeFileSync(join(to, 'landing.html'), home);

for (const f of ['waitlist.html', 'privacy.html', 'welcome.html', 'favicon.png', 'hero-night.webp', 'sky.webp', 'scene-dawn.webp', 'scene-dusk.webp']) copyFileSync(join(from, f), join(to, f));
for (const d of ['bodi', 'fonts']) cpSync(join(from, d), join(to, d), { recursive: true });
console.log('synced the landing page -> web/public');
