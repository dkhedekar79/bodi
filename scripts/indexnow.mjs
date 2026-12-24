#!/usr/bin/env node
// Tells Bing, Yandex and the other IndexNow search engines which pages to look at again. Runs after each deploy
// (.github/workflows/pages.yml). Google doesn't use IndexNow: it reads sitemap.xml instead.
// The key isn't a secret. It's the name of the .txt file in bodi-site/ that proves the site is ours.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'bodi-site');
const key = readdirSync(site).find((f) => /^[0-9a-f]{32}\.txt$/.test(f)).slice(0, -4);
const urlList = [...readFileSync(join(site, 'sitemap.xml'), 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
const body = { host: new URL(urlList[0]).host, key, keyLocation: `${urlList[0]}${key}.txt`, urlList };
if (process.argv.includes('--dry')) { console.log(body); process.exit(0); }
// Vercel publishes on its own clock, so wait (up to 4 minutes) until the live site has this version's sitemap and key.
const live = async (f) => { try { return (await (await fetch(urlList[0] + f, { cache: 'no-store' })).text()).trim() === readFileSync(join(site, f), 'utf8').trim(); } catch { return false; } };
for (let i = 0; !(await live('sitemap.xml') && await live(key + '.txt')); i++) {
  if (i === 24) { console.log('The live site never caught up, so nothing was sent.'); process.exit(1); }
  await new Promise((r) => setTimeout(r, 10000));
}
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
console.log(`IndexNow answered ${r.status} for ${urlList.length} pages`, await r.text());
if (!r.ok) process.exit(1);
