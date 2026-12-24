// Renders the screens in cards.html to WebP textures in bodi-site/film/cards/.
//   node film/cards.mjs      (needs: npm i playwright, and Google Chrome)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const { chromium } = createRequire(process.env.KIT ? path.join(process.env.KIT, 'x.js') : import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '../bodi-site/film/cards'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 }), q = await b.newPage();
await p.goto(pathToFileURL(path.join(here, 'cards.html')).href); await p.evaluate(() => document.fonts.ready);
const sizes = {};
for (const id of await p.$$eval('.c', (e) => e.map((x) => x.id))) {
  const el = p.locator('#' + id), box = await el.boundingBox(), round = await el.evaluate((e) => parseFloat(getComputedStyle(e).borderRadius) || 0);
  await el.evaluate((e) => { e.style.borderRadius = 0; });          // the 3D slab rounds the corners
  const png = await el.screenshot({ omitBackground: true });
  const s = Math.min(1, 1920 / (box.width * 2));
  const u = await q.evaluate(async ([d, s]) => { const i = new Image(); i.src = d; await i.decode(); const c = document.createElement('canvas'); c.width = Math.round(i.width * s); c.height = Math.round(i.height * s); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/webp', .9); }, ['data:image/png;base64,' + png.toString('base64'), s]);
  fs.writeFileSync(path.join(out, id + '.webp'), Buffer.from(u.split(',')[1], 'base64')); sizes[id] = [Math.round(box.width), Math.round(box.height), round];
}
fs.writeFileSync(path.join(here, 'cards.json'), JSON.stringify(sizes)); console.log(sizes); await b.close();
