# The home page film

The home page is one 3D scene that scrolling plays. Everything here builds into `bodi-site/film/`, which is committed, so the Pages build needs none of these tools.

| File | What it is |
|---|---|
| `film.js` | The film: camera path, Bodi's moves, every scene. All keyed to one clock, film time `t` (0 to 19.4, then up to 25.4 behind pricing and the FAQ) |
| `bodi.js` | Bodi: loads the sculpt, grows his down (22 thin shells of it), bends his neck and flippers |
| `land.js` | The ground's look: snow and rock worked out per pixel from the slope, sun and occlusion maps `terrain.py` makes |
| `lake.js` | The frozen lakes: one live mirror that moves to whichever lake is in view |
| `cards.html`, `cards.mjs` | The app screens seen in the film, drawn in HTML and saved as pictures |
| `blender/` | Python for Blender: Bodi (`bodi.py`), the valley (`terrain.py`), clouds (`cloud.py`) |
| `assets.mjs` | Shrinks Blender's output for the web and writes `world.json` (where the summit is) |
| `art/`, `art.mjs` | The painted far mountains and cloud bank, and the script that cuts them out for the film |
| `build.mjs`, `stills.mjs` | Bundles `film.js`. Renders the stills shown when the film can't run |

Words, scroll length and timing live in `src/home.html` (`data-t` is when each beat shows) and `src/home.js` (`WARP`: how much scrolling each moment gets).

After a change: `node film/build.mjs`, `node film/stills.mjs`, then `python3 src/build.py`. The tools are `three`, `esbuild`, `playwright` and `@gltf-transform/cli`; install them in any folder and pass it as `KIT=<folder>`. Test with `KIT=<folder> node --test tests/home.test.mjs`.

## Widgets and glass
- `cards.html` holds every app screen. `.g` is glass (see-through paint), `.gb` is blue glass, and anything marked `.up` is saved as a second picture (`<id>_.webp`) that floats in front of the slab.
- In `film.js`, `GLASS` lists the slabs that bend and frost what is behind them, `TINT` the solid ice ones (cheaper; used where several stack up). Slow machines fall back to plain see-through glass.
- `KIT=<folder> node film/avatars.mjs` renders the Bodi portraits used inside the screens. Run it before `cards.mjs` if Bodi changes.
- `digits.py` turns Mona Sans numerals into outlines (`digits.json`) for the ice timer in the lock-in scene. `level` in `film.js` is how full of blue they are.
- The menu (`#dock` in `src/home.html`) is a list of chapters. Each link points at a `.mark` whose `--at` is the screen it starts on.
- `faces.mjs` cuts the three podium portraits for the leaderboard page (`src/waitlist.*`).
- `stills.mjs` also renders `poster.webp` / `poster-tall.webp`, the opening shot the page shows while the 3D loads. Re-run it after changing the first scene.
- `small-maps.mjs` halves the land maps for phones; run it after `blender/terrain.py`.
