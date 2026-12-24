// Half-size land maps for phones: land_*_s.webp. Run after blender/terrain.py.   KIT=<folder with node_modules> node film/small-maps.mjs
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const d = path.join(path.dirname(fileURLToPath(import.meta.url)), '../bodi-site/film'), { chromium } = createRequire(path.join(process.env.KIT, 'x.js'))('playwright');
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
for (const n of ['land_nx', 'land_nz', 'land_sun', 'land_ao']) {
  const u = await p.evaluate(async (s) => { const i = new Image(); i.src = s; await i.decode(); const c = document.createElement('canvas'); c.width = i.width >> 1; c.height = i.height >> 1; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/webp', .84); }, 'data:image/webp;base64,' + fs.readFileSync(path.join(d, n + '.webp')).toString('base64'));
  fs.writeFileSync(path.join(d, n + '_s.webp'), Buffer.from(u.split(',')[1], 'base64')); }
await b.close();
