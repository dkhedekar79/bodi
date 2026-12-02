#!/usr/bin/env python3
"""Cut the Bodi character sheets into one transparent asset per drawing.

    python3 scripts/slice_bodi.py            # slice, export, manifest, contact sheet, SVG traces
    python3 scripts/slice_bodi.py --no-svg   # skip the vtracer step

Inputs   assets/source/bodi-sheet-1.png, bodi-sheet-2.png   (flat sky-blue background)
         assets/source/bodi-meta.json                       (names, copy, product-moment map)
Outputs  assets/bodi/<category>/<id>.png (512) , <id>-256.png , <id>.webp (512) , <id>-256.webp
         assets/bodi/manifest.json, contact-sheet.png, svg/ + svg-compare.png

Layout is found from the pixels: full-width background bands give the rows, then background bands
inside each row give the columns. Detached marks (speech bubbles, spark lines, zzz, flame, loader
ring) are kept with their drawing by merging bands closer than the smallest gap that gives the
expected count. If a count is wrong the script writes a debug image with the boxes and stops.
"""
import json, sys, pathlib, shutil, argparse
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'source'
OUT = ROOT / 'assets' / 'bodi'

# Expected layout, in sheet order (reading order, left to right, top to bottom).
SHEETS = {
    1: [
        ['brand-app-icon', 'brand-icon-pixel', 'brand-avatar', 'brand-silhouette', 'pose-front', 'pose-back'],
        ['eyes-calm', 'eyes-happy', 'eyes-unimpressed', 'eyes-suspicious', 'eyes-surprised', 'eyes-sleepy', 'eyes-determined', 'eyes-proud'],
        ['mood-watch', 'mood-setup', 'mood-nudge', 'mood-lock', 'mood-proud', 'mood-break'],
    ],
    2: [
        ['act-lean-window', 'act-close-tab', 'act-tab-stack', 'act-pin-doc', 'act-push-video', 'act-point-timer', 'act-peek-corner'],
        ['talk-bubble', 'talk-think', 'react-facepalm', 'react-shrug', 'react-thumbs-up', 'react-wave', 'react-clap'],
        ['state-asleep', 'state-loading', 'state-offline', 'state-streak', 'state-rough-day', 'react-high-five', 'state-walk-away'],
    ],
}

TILE = {'brand-app-icon', 'brand-avatar'}        # their blue tile / circle is part of the drawing
HARD = {'brand-icon-pixel'}                      # pixel art: hard alpha, nearest-neighbour scaling
HEAD_ONLY_PREFIX = ('brand-', 'eyes-')           # centred in the square; everything else stands on a baseline
CENTRED = {'act-peek-corner'}
PLACEHOLDER = {'mood-lock': 'mood-watch'}        # needs a redraw: built from another asset + padlock badge
SVG_IDS = ['brand-app-icon', 'brand-avatar', 'mood-watch', 'mood-setup', 'mood-nudge', 'mood-proud', 'mood-break']

MARGIN = 0.08
SIZES = (512, 256)
SOFT_UPSCALE = 2.0                               # content upscaled more than this at 512px reads soft


def log(*a):
    print(*a, flush=True)


# ------------------------------------------------------------------ layout
def bands(flags, merge_gap):
    """Runs of True in a 1-D bool array; runs closer than merge_gap are joined."""
    runs, start = [], None
    for i, v in enumerate(flags):
        if v and start is None:
            start = i
        elif not v and start is not None:
            runs.append([start, i]); start = None
    if start is not None:
        runs.append([start, len(flags)])
    merged = []
    for r in runs:
        if merged and r[0] - merged[-1][1] <= merge_gap:
            merged[-1][1] = r[1]
        else:
            merged.append(r)
    return merged


def find_bands(flags, expected, max_gap=70):
    """Smallest merge gap that gives the expected number of bands, else None."""
    last = None
    for g in range(0, max_gap):
        b = bands(flags, g)
        last = b
        if len(b) == expected:
            return b
        if len(b) < expected:
            break
    return None if last is None else (last if len(last) == expected else None)


def debug_image(sheet, fg, rows_found, cells, n, why):
    im = Image.fromarray(sheet).convert('RGB')
    dr = ImageDraw.Draw(im)
    font = ImageFont.load_default(size=16)
    for (y0, y1) in rows_found:
        dr.rectangle([0, y0, sheet.shape[1] - 1, y1], outline=(255, 0, 255), width=2)
    for k, (x0, y0, x1, y1) in enumerate(cells):
        dr.rectangle([x0, y0, x1, y1], outline=(255, 0, 0), width=2)
        dr.text((x0 + 3, y0 + 3), str(k), fill=(255, 255, 0), font=font)
    dr.text((8, 8), why, fill=(255, 255, 255), font=font)
    OUT.mkdir(parents=True, exist_ok=True)
    p = OUT / f'_debug-sheet-{n}.png'
    im.save(p)
    return p


def layout(n, sheet, bg):
    names = SHEETS[n]
    d = np.linalg.norm(sheet.astype(float) - bg, axis=2)
    fg = d > 30
    rows = find_bands(fg.any(1), len(names))
    if rows is None:
        raw = bands(fg.any(1), 8)
        p = debug_image(sheet, fg, raw, [], n, f'sheet {n}: expected {len(names)} rows, found {len(raw)}')
        sys.exit(f'Sheet {n}: expected {len(names)} rows, found {len(raw)}. Debug image: {p}')
    cells, per_row = [], []
    for ri, (y0, y1) in enumerate(rows):
        cols = find_bands(fg[y0:y1].any(0), len(names[ri]))
        if cols is None:
            raw = bands(fg[y0:y1].any(0), 8)
            for (x0, x1) in raw:
                cells.append((x0, y0, x1, y1))
            p = debug_image(sheet, fg, rows, cells, n, f'sheet {n} row {ri + 1}: expected {len(names[ri])}, found {len(raw)}')
            sys.exit(f'Sheet {n} row {ri + 1}: expected {len(names[ri])} drawings, found {len(raw)}. Debug image: {p}')
        # gaps give a safe padding so we never reach into a neighbour
        out = []
        for ci, (x0, x1) in enumerate(cols):
            left = x0 - (cols[ci - 1][1] if ci else 0)
            right = (cols[ci + 1][0] if ci + 1 < len(cols) else sheet.shape[1]) - x1
            pad = max(0, min(3, left // 2 - 1, right // 2 - 1))
            out.append((x0 - pad, y0, x1 + pad, y1))
        cells += out
        per_row.append(out)
    return rows, per_row


# ------------------------------------------------------------------ matting
def matte(rgb, bg, kind):
    """Sky-blue to transparency with an unmix against the known background, so edges carry no blue halo."""
    P = rgb.astype(float)
    d = np.linalg.norm(P - bg, axis=2)
    if kind == 'hard':
        a = (d > 45).astype(float)
        out = np.dstack([P, a * 255]).clip(0, 255).astype(np.uint8)
        return out

    st = np.ones((3, 3), bool)
    if kind == 'tile':
        core = d > 20                                         # the tile is only ~27 off the sky
        shadow = np.zeros_like(core)
    else:
        mid = (d > 35) & (d <= 95)                            # the flat ground shadow lives here
        fat = ndi.binary_opening(mid, structure=np.ones((5, 5), bool))
        shadow = ndi.binary_dilation(fat, structure=st, iterations=3)
        core = (d > 95) | ((d > 60) & ~shadow)

    if not core.any():
        return np.dstack([P, np.zeros(d.shape)]).astype(np.uint8)
    dist, idx = ndi.distance_transform_edt(~core, return_indices=True)
    F = P[idx[0], idx[1]]                                     # foreground colour of the nearest solid pixel
    F[core] = P[core]
    v = P - bg
    f = F - bg
    den = (f * f).sum(2)
    a = np.where(den > 1, (v * f).sum(2) / np.maximum(den, 1), 0).clip(0, 1)
    a[core] = 1
    a[shadow & ~core] = 0
    if kind != 'tile':
        a[(dist > 2.2) & ~core] = 0                           # real anti-aliasing is never further out than this: kills shadow tails
    # tiny speckle and the webp noise floor
    a = np.where(a < 0.06, 0, a)
    # un-premultiply: F is already a clean colour, so the edge keeps the sprite's own outline colour
    return np.dstack([F, a * 255]).clip(0, 255).astype(np.uint8)


def trim(rgba):
    a = rgba[..., 3]
    ys, xs = np.where(a > 8)
    return rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


# ------------------------------------------------------------------ compose + export
def full_body(aid):
    if aid in CENTRED or aid.startswith(HEAD_ONLY_PREFIX):
        return aid == 'brand-silhouette'
    return True


def compose(im, aid, S):
    w, h = im.size
    k = S * (1 - 2 * MARGIN) / max(w, h)
    nw, nh = max(1, round(w * k)), max(1, round(h * k))
    res = Image.NEAREST if aid in HARD else Image.LANCZOS
    sm = im.resize((nw, nh), res)
    cv = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    x = (S - nw) // 2
    y = round(S * (1 - MARGIN)) - nh if full_body(aid) else (S - nh) // 2
    cv.paste(sm, (x, y), sm)
    return cv, k


def padlock_badge(cv, S):
    """Small padlock badge, drawn 4x and scaled down, for the placeholder lock mood."""
    ss = 4
    big = cv.resize((S * ss, S * ss), Image.LANCZOS)
    dr = ImageDraw.Draw(big)
    navy, cream, orange = (21, 42, 91, 255), (250, 238, 214, 255), (255, 122, 26, 255)
    cx, cy, r = int(S * ss * 0.80), int(S * ss * 0.27), int(S * ss * 0.13)
    dr.ellipse([cx - r, cy - r, cx + r, cy + r], fill=cream, outline=navy, width=max(2, r // 7))
    bw, bh = int(r * 0.92), int(r * 0.70)
    top = cy - int(r * 0.02)
    sw = max(2, r // 6)
    sh = int(r * 0.62)                                           # shackle
    dr.arc([cx - sh // 2 - sw // 2, top - sh - sw, cx + sh // 2 + sw // 2, top + sh * 0.2], 180, 360, fill=navy, width=sw)
    dr.rounded_rectangle([cx - bw // 2, top, cx + bw // 2, top + bh], radius=max(2, r // 6), fill=orange, outline=navy, width=max(2, r // 9))
    kr = max(2, r // 9)
    dr.ellipse([cx - kr, top + bh // 2 - kr, cx + kr, top + bh // 2 + kr], fill=navy)
    return big.resize((S, S), Image.LANCZOS)


def save_set(cv_by_size, aid, cat):
    d = OUT / cat
    d.mkdir(parents=True, exist_ok=True)
    files = {}
    for S, cv in cv_by_size.items():
        stem = aid if S == 512 else f'{aid}-{S}'
        cv.save(d / f'{stem}.png', optimize=True)
        cv.save(d / f'{stem}.webp', quality=88, method=4, alpha_quality=100)
        files[f'png{S}'] = f'{cat}/{stem}.png'
        files[f'webp{S}'] = f'{cat}/{stem}.webp'
    return files


# ------------------------------------------------------------------ contact sheets
def checker(w, h, s=10):
    a = np.zeros((h, w, 3), np.uint8)
    yy, xx = np.indices((h, w))
    m = ((yy // s + xx // s) % 2).astype(bool)
    a[m] = (236, 236, 240)
    a[~m] = (212, 214, 222)
    return Image.fromarray(a)


def contact_sheet(entries, path, cols=8, cell=(200, 252), thumb=168, title=None):
    font = ImageFont.load_default(size=13)
    small = ImageFont.load_default(size=11)
    rows = (len(entries) + cols - 1) // cols
    top = 40 if title else 0
    sheet = Image.new('RGB', (cols * cell[0], rows * cell[1] + top), (250, 250, 252))
    dr = ImageDraw.Draw(sheet)
    if title:
        dr.text((12, 12), title, fill=(30, 40, 70), font=ImageFont.load_default(size=16))
    for i, e in enumerate(entries):
        x, y = (i % cols) * cell[0], (i // cols) * cell[1] + top
        bgc = checker(thumb, thumb)
        im = e['image'].resize((thumb, thumb), Image.LANCZOS)
        bgc.paste(im, (0, 0), im)
        sheet.paste(bgc, (x + (cell[0] - thumb) // 2, y + 10))
        dr.text((x + cell[0] // 2, y + thumb + 22), e['label'], fill=(20, 30, 60), font=font, anchor='mm')
        for j, (txt, col) in enumerate(e.get('flags', [])):
            dr.text((x + cell[0] // 2, y + thumb + 40 + j * 14), txt, fill=col, font=small, anchor='mm')
    path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(path)


def trace(vtracer, inp, outp):
    """Trace from a hard-alpha copy: near-zero alpha noise would otherwise come out as black specks."""
    import tempfile, os
    im = np.array(Image.open(inp).convert('RGBA'))
    im[..., 3] = np.where(im[..., 3] >= 128, 255, 0)
    fd, tmp = tempfile.mkstemp(suffix='.png'); os.close(fd)
    Image.fromarray(im).save(tmp)
    kw = dict(hierarchical='stacked', mode='spline', filter_speckle=6, color_precision=5, layer_difference=24,
              corner_threshold=60, length_threshold=4.0, max_iterations=10, splice_threshold=45, path_precision=1)
    try:
        if hasattr(vtracer, 'convert_image_to_svg_py'):      # vtracer <= 0.6
            vtracer.convert_image_to_svg_py(tmp, outp, colormode='color', **kw)
        else:                                                # vtracer 1.x
            vtracer.Config(clustering='color-cluster', **kw).convert_file(tmp, outp)
    finally:
        os.unlink(tmp)


def rasterise_svg(svg_path, size=512):
    try:
        import cairosvg
        import io
        png = cairosvg.svg2png(url=str(svg_path), output_width=size, output_height=size)
        return Image.open(io.BytesIO(png)).convert('RGBA')
    except Exception:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            b = p.chromium.launch()
            pg = b.new_page(viewport={'width': size, 'height': size})
            pg.set_content(f'<body style="margin:0;background:transparent"><img src="file://{svg_path}" style="width:{size}px;height:{size}px;display:block"></body>')
            pg.wait_for_timeout(200)
            data = pg.screenshot(omit_background=True)
            b.close()
        import io
        return Image.open(io.BytesIO(data)).convert('RGBA')


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--no-svg', action='store_true')
    args = ap.parse_args()
    meta = json.loads((SRC / 'bodi-meta.json').read_text())

    if OUT.exists():
        for child in OUT.iterdir():
            if child.name.startswith('_debug'):
                child.unlink()
    natives = {}
    cellinfo = {}
    for n, names in SHEETS.items():
        path = SRC / f'bodi-sheet-{n}.png'
        sheet = np.array(Image.open(path).convert('RGB'))
        corners = np.concatenate([sheet[:30, :30].reshape(-1, 3), sheet[:30, -30:].reshape(-1, 3),
                                  sheet[-30:, :30].reshape(-1, 3), sheet[-30:, -30:].reshape(-1, 3)])
        bg = np.median(corners, 0)
        log(f'sheet {n}: {sheet.shape[1]}x{sheet.shape[0]}, background {bg.astype(int).tolist()}')
        rows, per_row = layout(n, sheet, bg)
        log(f'  rows of {[len(r) for r in per_row]}')
        for ri, row in enumerate(per_row):
            for ci, (x0, y0, x1, y1) in enumerate(row):
                aid = names[ri][ci]
                kind = 'tile' if aid in TILE else 'hard' if aid in HARD else 'soft'
                rgba = trim(matte(sheet[y0:y1, x0:x1], bg, kind))
                natives[aid] = Image.fromarray(rgba, 'RGBA')
                cellinfo[aid] = {'sheet': n, 'row': ri + 1, 'col': ci + 1, 'box': [x0, y0, x1, y1]}

    missing = [a for a in meta['assets'] if a not in natives]
    if missing:
        sys.exit(f'bodi-meta.json names assets that are not on the sheets: {missing}')

    # export
    manifest_assets, thumbs, cats = {}, [], []
    order = [a for names in SHEETS.values() for row in names for a in row]
    use_for = {}
    for m, v in meta['moments'].items():
        use_for.setdefault(v['primary'], []).append(m)
        if v.get('fallback'):
            use_for.setdefault(v['fallback'], []).append(m + ' (fallback)')
    for aid in order:
        cat = aid.split('-')[0]
        src_id = PLACEHOLDER.get(aid, aid)
        im = natives[src_id]
        cvs, k512 = {}, None
        for S in SIZES:
            cv, k = compose(im, src_id, S)
            if S == 512:
                k512 = k
            if aid in PLACEHOLDER:
                cv = padlock_badge(cv, S)
            cvs[S] = cv
        if aid in PLACEHOLDER:
            orig, _ = compose(natives[aid], aid, 512)
            (OUT / '_unused').mkdir(parents=True, exist_ok=True)
            orig.save(OUT / '_unused' / f'{aid}-original.png', optimize=True)
        files = save_set(cvs, aid, cat)
        w, h = im.size
        flags = []
        entry = {
            'id': aid, 'category': cat, 'files': files,
            'description': meta['assets'][aid]['description'],
            'use_for': use_for.get(aid, []),
            'alt': meta['assets'][aid]['alt'],
            'source': cellinfo[src_id],
            'quality': {'native_px': [w, h], 'upscale_at_512': round(k512, 2), 'soft_at_512': bool(k512 > SOFT_UPSCALE and aid not in HARD)},
        }
        if aid in HARD:
            entry['quality']['note'] = 'pixel art, scaled with nearest-neighbour'
        if aid in PLACEHOLDER:
            entry['needs_redraw'] = True
            entry['placeholder'] = f'{src_id} + padlock badge. The drawn {aid} on the sheet has no padlock.'
            entry['original_slice'] = f'_unused/{aid}-original.png'
            flags.append(('NEEDS REDRAW (placeholder)', (200, 30, 30)))
        if entry['quality']['soft_at_512']:
            flags.append((f"soft at 512: x{k512:.1f} upscale", (190, 110, 0)))
        manifest_assets[aid] = entry
        thumbs.append({'label': aid, 'image': cvs[512], 'flags': flags})

    moments = {}
    for m, v in meta['moments'].items():
        for key in ('primary', 'fallback'):
            if v.get(key) and v[key] not in manifest_assets:
                sys.exit(f'moment {m}: unknown asset {v[key]}')
        moments[m] = {'label': v['label'], 'primary': v['primary'], 'fallback': v.get('fallback')}

    # SVG traces
    svg_info = {}
    if not args.no_svg:
        try:
            import vtracer
            (OUT / 'svg').mkdir(parents=True, exist_ok=True)
            pairs = []
            for aid in SVG_IDS:
                inp = OUT / manifest_assets[aid]['files']['png512']
                outp = OUT / 'svg' / f'{aid}.svg'
                trace(vtracer, str(inp), str(outp))
                manifest_assets[aid]['files']['svg'] = f'svg/{aid}.svg'
                svg_info[aid] = outp.stat().st_size
                pairs.append((aid, Image.open(inp).convert('RGBA'), rasterise_svg(outp.resolve())))
            cmp_entries = []
            for aid, png, svg in pairs:
                cmp_entries.append({'label': f'{aid}  PNG', 'image': png, 'flags': [(f'{OUT.joinpath(manifest_assets[aid]["files"]["png512"]).stat().st_size // 1024} KB', (60, 70, 100))]})
                cmp_entries.append({'label': f'{aid}  SVG', 'image': svg, 'flags': [(f'{svg_info[aid] // 1024} KB traced', (60, 70, 100))]})
            contact_sheet(cmp_entries, OUT / 'svg-compare.png', cols=4, title='PNG (left) vs vtracer SVG (right), same asset side by side')
            log(f'svg: traced {len(pairs)} -> assets/bodi/svg-compare.png')
        except ImportError:
            log('vtracer not installed, skipping SVG (pip install vtracer)')

    manifest = {
        'version': 1,
        'generated_by': 'scripts/slice_bodi.py',
        'sizes': {'png': [512, 256], 'webp': [512, 256]},
        'moments': moments,
        'aliases': meta.get('aliases', {}),
        'assets': manifest_assets,
    }
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    contact_sheet(thumbs, OUT / 'contact-sheet.png', cols=8, title='Bodi assets: ids as in manifest.json. Checkerboard = transparent.')
    soft = [a for a, e in manifest_assets.items() if e['quality']['soft_at_512']]
    log(f'done: {len(manifest_assets)} assets, {len(soft)} soft at 512, redraw: {[a for a, e in manifest_assets.items() if e.get("needs_redraw")]}')


if __name__ == '__main__':
    main()
