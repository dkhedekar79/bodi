# Bodi assets: The Midnight Penguin

16 transparent sprites and one hero scene, cut from `assets/source/bodi-penguin-sheet.png`.

| File | What |
| --- | --- |
| `manifest.json` | Source of truth: every asset (files, alt, description) and the product-moment map (`idle`, `nudge`, `lock`, `block-done`, ...). |
| `bodi.js` | Dependency-free ES module: `bodiAsset(moment, {size})`, `<bodi-sprite moment="nudge" size="96">`, `bodiHTML()` for content scripts. |
| `contact-sheet.png` | Every asset on a checkerboard with its id. |

Sets: `brand-` (app icon, cream line mark, small mark for 16-32px), `pose-` (front, three-quarter, side, back),
`mood-` (watch, focus, proud, amused, unimpressed, encourage, sleepy, celebrate, peek), `scene/scene-hero` (cloud, laptop, lamp; 1760 and 880 wide).

Regenerate after changing the sheet, boxes or moment map (all in `scripts/slice_penguin.py`):

```bash
python3 scripts/slice_penguin.py       # needs pillow numpy scipy; rembg (isnet-general-use) sharpens the matte when installed
python3 scripts/make_brand_outputs.py  # extension icons, favicon, apple-touch-icon, og.png (needs fonttools brotli)
python3 src/build.py                   # syncs into bodi-site/bodi and extension/bodi, rebuilds the site
```

The old hoodie set and `scripts/slice_bodi.py` are kept in git history only; `slice_bodi.py` no longer matches this folder.
