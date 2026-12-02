#!/usr/bin/env node
// Copies the Bodi sprites and helper module from assets/bodi/ into the site and the extension.
//   node scripts/sync-bodi.mjs            (also run by `npm run bodi:sync` in extension/ and by src/build.py)
// Only runtime files go across: bodi.js, a manifest trimmed to the files that were copied, and the WebP
// sprites. Contact sheets, SVG comparisons and unused slices stay in assets/. Pass --png to ship PNGs too.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'assets', 'bodi');
const withPng = process.argv.includes('--png');
// The extension also gets the 256px PNGs: Chrome notification icons are safest as PNG.
const targets = [{ dir: join(root, 'bodi-site', 'bodi'), png256: false }, { dir: join(root, 'extension', 'bodi'), png256: true }];
const manifest = JSON.parse(readFileSync(join(src, 'manifest.json'), 'utf8'));
const keepFor = (t) => (k) => k.startsWith('webp') || (withPng && (k.startsWith('png') || k === 'svg')) || (t.png256 && k === 'png256');

for (const t of targets) {
  const dest = t.dir, keep = keepFor(t);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  const m = JSON.parse(JSON.stringify(manifest));
  delete m.generated_by; delete m.sizes;
  for (const v of Object.values(m.moments)) { delete v.label; if (!v.fallback) delete v.fallback; }
  let n = 0;
  for (const a of Object.values(m.assets)) {
    for (const [k, rel] of Object.entries(a.files)) {
      if (!keep(k)) { delete a.files[k]; continue; }
      mkdirSync(dirname(join(dest, rel)), { recursive: true });
      copyFileSync(join(src, rel), join(dest, rel));
      n++;
    }
    // runtime only needs id, category, files and alt; the rest stays in assets/bodi/manifest.json
    for (const k of Object.keys(a)) if (!['id', 'category', 'files', 'alt'].includes(k)) delete a[k];
  }
  copyFileSync(join(src, 'bodi.js'), join(dest, 'bodi.js'));
  writeFileSync(join(dest, 'manifest.json'), JSON.stringify(m) + '\n');
  console.log(`synced ${n} files + bodi.js + manifest.json -> ${dest.replace(root + '/', '')}`);
}
