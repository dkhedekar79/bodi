// Renders the still pictures used when the film can't run (reduced motion, no WebGL): bodi-site/film/still/*.webp.
// Run after build.mjs.   KIT=<folder with node_modules> node film/stills.mjs
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), kit = process.env.KIT || path.join(here, '..'), { chromium } = createRequire(path.join(kit, 'x.js'))('playwright'), root = path.join(here, '../bodi-site');
const page = '<style>@font-face{font-family:Mona;src:url(/fonts/MonaSans-SemiBold.woff2);font-weight:600}body{margin:0}canvas{width:100vw;height:100vh;display:block}</style><canvas></canvas><script type=module>import{start}from"/film/film.js";await document.fonts.load("600 9px Mona");window.f=await start(document.querySelector("canvas"),{still:true});window.ready=1</script>';
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0]); if (q.url === '/') { r.setHeader('content-type', 'text/html'); return r.end(page); } if (!fs.existsSync(f)) { r.statusCode = 404; return r.end(); } r.setHeader('content-type', { '.js': 'text/javascript', '.webp': 'image/webp', '.woff2': 'font/woff2' }[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal'] }), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
await p.goto('http://localhost:' + srv.address().port); await p.waitForFunction('window.ready'); await p.waitForTimeout(1500); fs.mkdirSync(path.join(root, 'film/still'), { recursive: true });
for (const [n, t] of Object.entries({ hero: 0.4, setup: 4.0, lockin: 5.45, nudge: 7.6, block: 9.7, memory: 11.9, planner: 13.8, stakes: 15.35, groups: 17.2, summit: 19.1 })) {
  const d = await p.evaluate(([t]) => { f.render(t, 9000); return document.querySelector('canvas').toDataURL('image/webp', .82); }, [t]); fs.writeFileSync(path.join(root, 'film/still', n + '.webp'), Buffer.from(d.split(',')[1], 'base64')); }
// the opening shot, shown while the live scene loads: wider than any common screen, so it can be cropped to line up exactly
for (const [n, w, h, d] of [['poster', 1680, 720, 1.25], ['poster-tall', 560, 690, 1.6]]) {
  const q = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d }); await q.goto('http://localhost:' + srv.address().port); await q.waitForFunction('window.ready'); await q.waitForTimeout(1500);
  const u = await q.evaluate(() => { f.render(0, 0); return document.querySelector('canvas').toDataURL('image/webp', .8); }); fs.writeFileSync(path.join(root, 'film', n + '.webp'), Buffer.from(u.split(',')[1], 'base64')); await q.close(); }
await b.close(); srv.close();
