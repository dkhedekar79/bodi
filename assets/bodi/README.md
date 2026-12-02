# Bodi assets

41 transparent sprites cut from the two character sheets in `assets/source/`.

| File | What |
| --- | --- |
| `manifest.json` | Source of truth: every asset (files, alt, description, `use_for`, quality flags) and the product-moment map. |
| `bodi.js` | Dependency-free ES module: `bodiAsset(moment, {size})`, `<bodi-sprite moment="nudge" size="96">`, `bodiHTML()` for content scripts. |
| `contact-sheet.png` | Every asset on a checkerboard with its id and flags. |
| `svg/`, `svg-compare.png` | vtracer SVG traces (icon, avatar, five moods) and a side-by-side check. |
| `_unused/` | The sheet's original `mood-lock` drawing, kept until the redraw replaces the placeholder. |

Regenerate everything after changing a sheet or `assets/source/bodi-meta.json`:

```bash
python3 scripts/slice_bodi.py          # slice, export, manifest, contact sheets (needs pillow numpy scipy vtracer cairosvg)
python3 scripts/make_brand_outputs.py  # extension icons, favicon, og.png
node scripts/sync-bodi.mjs             # copy runtime files into bodi-site/bodi and extension/bodi
```

`python3 src/build.py` runs the sync for you. Sizes: PNG and WebP at 512 and 256, named `<id>.png`, `<id>-256.png`, `<id>.webp`, `<id>-256.webp`.

To replace a placeholder (`mood-lock`): redraw it on the sheet, then remove its entry from `PLACEHOLDER` in `scripts/slice_bodi.py`.
