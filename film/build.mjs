// Bundles the film (Three.js included) into one file: bodi-site/film/film.js.   KIT=<folder with node_modules> node film/build.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), kit = process.env.KIT || path.join(here, '..'), esbuild = createRequire(path.join(kit, 'x.js'))('esbuild');
const r = await esbuild.build({ entryPoints: [path.join(here, 'film.js')], bundle: true, minify: true, format: 'esm', target: 'es2022', nodePaths: [path.join(kit, 'node_modules')], outfile: path.join(here, '../bodi-site/film/film.js'), legalComments: 'none', metafile: true });
console.log(Object.entries(r.metafile.outputs).map(([f, o]) => f + ' ' + (o.bytes / 1024 | 0) + ' KB').join('\n'));
