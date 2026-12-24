// Renders the screens in cards.html to WebP textures in bodi-site/film/cards/, and their sizes to cards.json: [width, height, corner, has a raised layer].
//   KIT=<folder> node film/cards.mjs      (needs: npm i playwright, and Google Chrome).   SHEET=<png> also saves them all on one picture.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const { chromium } = createRequire(process.env.KIT ? path.join(process.env.KIT, 'x.js') : import.meta.url)('playwright');
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '../bodi-site/film/cards'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 }), q = await b.newPage();
await p.goto(pathToFileURL(path.join(here, 'cards.html')).href); await p.evaluate(() => document.fonts.ready);
if (process.env.SHEET) { await p.addStyleTag({ content: 'body.sheet{width:1600px;background:#A9C6E6!important;columns:3;column-gap:20px;zoom:.8}.sheet .c{break-inside:avoid;zoom:var(--z,.9)}.sheet .win,.sheet .cal{--z:.5}' }); await p.evaluate(() => document.body.classList.add('sheet')); await p.screenshot({ path: process.env.SHEET, fullPage: true, scale: 'css' }); await p.evaluate(() => document.body.classList.remove('sheet')); }
await p.addStyleTag({ content: '.lo .up,.lo .up *{visibility:hidden}.hi,.hi *{visibility:hidden}.hi{background:none!important}.hi::after{display:none}.hi .up,.hi .up *{visibility:visible}' });
const sizes = {};
for (const id of await p.$$eval('.c', (e) => e.map((x) => x.id))) {
  const el = p.locator('#' + id), box = await el.boundingBox(), round = await el.evaluate((e) => parseFloat(getComputedStyle(e).borderRadius) || 0), up = await el.evaluate((e) => !!e.querySelector('.up'));
  await el.evaluate((e) => { e.style.borderRadius = 0; });          // the 3D slab rounds the corners
  const save = async (name) => { const png = await p.screenshot({ omitBackground: true, fullPage: true, clip: box }), s = Math.min(1, (box.width > 700 ? 1920 : 1000) / (box.width * 2));
    const u = await q.evaluate(async ([d, s]) => { const i = new Image(); i.src = d; await i.decode(); const c = document.createElement('canvas'); c.width = Math.round(i.width * s); c.height = Math.round(i.height * s); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = 'rgba(255,255,255,.008)'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/webp', .9); }, ['data:image/png;base64,' + png.toString('base64'), s]);
    fs.writeFileSync(path.join(out, name + '.webp'), Buffer.from(u.split(',')[1], 'base64')); };
  if (up) await el.evaluate((e) => e.classList.add('lo')); await save(id);
  if (up) { await el.evaluate((e) => { e.classList.remove('lo'); e.classList.add('hi'); }); await save(id + '_'); }
  sizes[id] = [Math.round(box.width), Math.round(box.height), round, up ? 1 : 0];
}
fs.writeFileSync(path.join(here, 'cards.json'), JSON.stringify(sizes)); console.log(Object.keys(sizes).length + ' cards'); await b.close();
