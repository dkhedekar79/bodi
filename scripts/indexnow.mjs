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
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) });
console.log(`IndexNow answered ${r.status} for ${urlList.length} pages`, await r.text());
if (!r.ok) process.exit(1);
