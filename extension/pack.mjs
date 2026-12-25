// Packs the extension into zips. Run `node extension/pack.mjs` after changing anything in extension/.
//   web/public/bodi-extension.zip   what testers download: a bodi-extension folder for "Load unpacked"
//   with --store <file>             the Chrome Web Store upload, with the manifest at the top of the zip
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const SKIP = new Set(['test', 'node_modules', 'screenshots', 'README.md', 'package.json', 'pack.mjs', '.DS_Store']);
const work = mkdtempSync(join(tmpdir(), 'bodi-pack-'));
const dir = join(work, 'bodi-extension');
cpSync(here, dir, { recursive: true, filter: (src) => !SKIP.has(src.slice(here.length).split('/')[0]) && !src.endsWith('.DS_Store') });

// Google sign-in inside the extension needs a real OAuth client. Until there is one, don't ask for the permission.
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
if (manifest.oauth2?.client_id.startsWith('YOUR_')) {
  delete manifest.oauth2;
  manifest.permissions = manifest.permissions.filter((p) => p !== 'identity');
}
writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

function zip(out, cwd, what) {
  if (existsSync(out)) rmSync(out);
  execFileSync('zip', ['-X', '-q', '-r', '-9', out, what], { cwd });
  console.log(`${out} (Bodi ${manifest.version})`);
}
zip(join(here, '../web/public/bodi-extension.zip'), work, 'bodi-extension');
const store = process.argv.indexOf('--store');
if (store > 0) zip(resolve(process.argv[store + 1]), dir, '.');
rmSync(work, { recursive: true });
