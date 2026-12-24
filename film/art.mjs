// Prepares the two painted pictures in art/ for the film: cuts the sky out of the far range, crops and softens the cloud bank.
//   KIT=<folder with node_modules> node film/art.mjs
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '../bodi-site/film'), { chromium } = createRequire(path.join(process.env.KIT || here, 'x.js'))('playwright');
const b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage(), src = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(here, 'art', f)).toString('base64');
const save = (f, d) => { const x = Buffer.from(d.split(',')[1], 'base64'); fs.writeFileSync(path.join(out, f), x); console.log(f, x.length >> 10, 'KB'); };
save('range.webp', await p.evaluate(async (d) => {
  const i = new Image(); i.src = d; await i.decode(); const W = i.width, H = i.height, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const im = x.getImageData(0, 0, W, H), a = im.data;
  // the skyline: going down each column, the first place that stops looking like the sky above it
  const sky = [0, 0, 0]; for (let k = 0; k < 4e5; k += 4) for (let j = 0; j < 3; j++) sky[j] += a[k + j] / 1e5; const top = new Float32Array(W);
  const off = (X, Y) => { const k = (Y * W + X) * 4; return Math.abs(a[k] - sky[0]) + Math.abs(a[k + 1] - sky[1]) + Math.abs(a[k + 2] - sky[2]); };
  for (let X = 0; X < W; X++) { let y = 380; for (; y < H - 1; y++) { let n = 0; for (let q = 0; q < 5; q++) if (off(X, Math.min(H - 1, y + q)) > 15) n++; if (n >= 4) break; } top[X] = y; }
  const med = top.map((_, X) => { const s = []; for (let q = -2; q <= 2; q++) s.push(top[Math.min(W - 1, Math.max(0, X + q))]); return s.sort((m, n) => m - n)[2]; });
  for (let X = 0; X < W; X++) for (let y = 0; y < H; y++) { const k = (y * W + X) * 4 + 3; a[k] = 255 * Math.min(1, Math.max(0, (y - med[X] + .5) / 1.5)); }
  x.putImageData(im, 0, 0); const o = document.createElement('canvas'); o.width = W; o.height = H - 396; o.getContext('2d').drawImage(c, 0, -396); return o.toDataURL('image/webp', .9);
}, src('far-range.png')));
save('bank.webp', await p.evaluate(async (d) => {
  const i = new Image(); i.src = d; await i.decode(); const W = 1024, H = 208, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 60, 150, 2048, 416, 0, 0, W, H);
  return c.toDataURL('image/webp', .9);
}, src('cloud-bank.png')));
await b.close();
