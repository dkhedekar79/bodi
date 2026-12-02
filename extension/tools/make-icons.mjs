// Renders icons/icon{16,48,128}.png from the Bodi SVG. Run: node tools/make-icons.mjs
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';
const ctx = {}; vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../shared/bodi-face.js', import.meta.url), 'utf8'), ctx);
const browser = await chromium.launch();
for (const size of [16, 48, 128]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  const svg = ctx.BodiFace.svg('watch', { size }).replace('<ellipse cx="60" cy="113"', '<ellipse cx="60" cy="113" opacity="0"');
  await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
  writeFileSync(new URL(`../icons/icon${size}.png`, import.meta.url), await page.screenshot({ omitBackground: true }));
}
await browser.close();
