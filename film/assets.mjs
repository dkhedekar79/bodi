// Shrinks Blender's output for the web: WebP textures and packed meshes.   KIT=<folder with node_modules> node film/assets.mjs <blender out> <bodi-site/film>
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const [src, out] = process.argv.slice(2), kit = process.env.KIT, { chromium } = createRequire(path.join(kit, 'x.js'))('playwright'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage();
for (const [f, w, q] of [['land_nx', 961, .5], ['land_nz', 961, .5], ['land_sun', 961, .5], ['land_ao', 961, .45], ['rock', 512, .82], ['snow', 512, .82], ['ice', 512, .82], ['cloud', 1024, .86]]) {
  if (!fs.existsSync(`${src}/${f}.png`)) continue;
  const u = await p.evaluate(async ([d, w, q]) => { const i = new Image(); i.src = d; await i.decode(); const c = document.createElement('canvas'); w = Math.min(w, i.width); c.width = w; c.height = Math.round(i.height * w / i.width); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/webp', q); }, ['data:image/png;base64,' + fs.readFileSync(`${src}/${f}.png`).toString('base64'), w, q]);
  fs.writeFileSync(`${out}/${f}.webp`, Buffer.from(u.split(',')[1], 'base64'));
}
await b.close();
for (const f of ['bodi', 'terrain']) if (fs.existsSync(`${src}/${f}.glb`)) execFileSync(path.join(kit, 'node_modules/.bin/gltf-transform'), ['meshopt', `${src}/${f}.glb`, `${out}/${f}.glb`, '--level', 'high', ...(f === 'terrain' ? ['--quantize-position', '16', '--quantize-texcoord', '14'] : [])], { stdio: 'inherit' });
if (fs.existsSync(`${src}/world.json`)) fs.copyFileSync(`${src}/world.json`, new URL('./world.json', import.meta.url).pathname);
