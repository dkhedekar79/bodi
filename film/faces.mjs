// Small round portraits for the leaderboard podium, from the Bodi renders.   KIT=<folder> node film/faces.mjs
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), { chromium } = createRequire(path.join(process.env.KIT, 'x.js'))('playwright'), out = path.join(here, '../bodi-site/film/faces'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
for (const n of ['you', 'leo', 'maya']) { const u = await p.evaluate(async (d) => { const i = new Image(); i.src = d; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 264; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 34, 24, 252, 252, 0, 0, 264, 264); return c.toDataURL('image/webp', .92); }, 'data:image/png;base64,' + fs.readFileSync(path.join(here, 'avatars', n + '.png')).toString('base64')); fs.writeFileSync(path.join(out, n + '.webp'), Buffer.from(u.split(',')[1], 'base64')); }
await b.close();
