#!/usr/bin/env python3
"""Cut the Midnight Penguin sheet into the Bodi sprite set.

    python3 scripts/slice_penguin.py        # then: python3 scripts/make_brand_outputs.py && python3 src/build.py

Input   assets/source/bodi-penguin-sheet.png   (one 1672x941 sheet on a flat #0D131E night background)
Output  assets/bodi/<category>/<id>.png (512), <id>-256.png, <id>.webp (512), <id>-256.webp
        assets/bodi/scene/scene-hero*.webp      (the cloud + laptop + lamp scene, kept rectangular)
        assets/bodi/manifest.json, contact-sheet.png

The sheet is small, so boxes are hand-measured (BOXES below). The background is close to the
penguin's navy, so the matte is: pixels clearly lighter than the background, holes filled, a soft
edge from the colour distance, and edge colours un-mixed from the background.
"""
import json, pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as ndi

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'assets' / 'source' / 'bodi-penguin-sheet.png'
OUT = ROOT / 'assets' / 'bodi'
BG = np.array([13, 19, 30], float)
SIZES = (512, 256)

# id: (category, (x0, y0, x1, y1) on the sheet, kind)
#   kind: body = standing figure on a baseline, tile = rounded app tile, mark = cream line mark
BOXES = {
    'brand-app-icon':     ('brand', (16, 18, 344, 334), 'tile'),
    'brand-silhouette':   ('brand', (366, 76, 606, 306), 'mark'),
    'brand-mark-small':   ('brand', (612, 199, 729, 308), 'tile'),
    'pose-front':         ('pose', (274, 364, 520, 628), 'body'),
    'pose-three-quarter': ('pose', (608, 366, 842, 628), 'body'),
    'pose-side':          ('pose', (916, 368, 1111, 628), 'body'),
    'pose-back':          ('pose', (1183, 366, 1404, 628), 'body'),
    'mood-watch':         ('mood', (11, 684, 184, 886), 'body'),
    'mood-focus':         ('mood', (191, 691, 397, 886), 'body'),
    'mood-proud':         ('mood', (402, 682, 582, 886), 'body'),
    'mood-amused':        ('mood', (580, 682, 759, 886), 'body'),
    'mood-unimpressed':   ('mood', (761, 686, 940, 886), 'body'),
    'mood-encourage':     ('mood', (939, 666, 1130, 886), 'body'),
    'mood-sleepy':        ('mood', (1138, 708, 1303, 886), 'body'),
    'mood-celebrate':     ('mood', (1310, 674, 1499, 886), 'body'),
    'mood-peek':          ('mood', (1501, 700, 1662, 886), 'body'),
}
SCENE = ('scene-hero', (760, 34, 1640, 326))   # inside the card's rounded border

META = {
    'brand-app-icon':     ('Bodi the penguin with headphones on a rounded navy tile. App, store and extension icon.', "Bodi's face, a navy penguin with headphones, on a rounded tile"),
    'brand-silhouette':   ('Cream line mark of the head and headphones. Logo, watermark, one-colour uses.', ''),
    'brand-mark-small':   ('The tile simplified for 16-32px. Favicon and the smallest toolbar icon.', 'Bodi'),
    'pose-front':         ('Turnaround: standing, front.', 'Bodi standing, facing you'),
    'pose-three-quarter': ('Turnaround: three-quarter view.', 'Bodi standing, turned slightly'),
    'pose-side':          ('Turnaround: side view.', 'Bodi standing, side on'),
    'pose-back':          ('Turnaround: back view. For walking away and back soon.', 'Bodi seen from behind'),
    'mood-watch':         ('Standing, eyes on you. The default presence.', 'Bodi watching'),
    'mood-focus':         ('Sitting at a laptop, working. Setup, focus blocks, thinking.', 'Bodi working on a laptop'),
    'mood-proud':         ('Eyes closed in happy arcs. Done, agreed, saved.', 'Bodi looking proud'),
    'mood-amused':        ('Side glance, dry amusement. Thinking it over, small errors.', 'Bodi giving a sideways look'),
    'mood-unimpressed':   ('Arms folded, flat eyes. Drift, redirect, lock.', 'Bodi with his arms folded, unimpressed'),
    'mood-encourage':     ('Waving a flipper with spark lines. Hello, nudges.', 'Bodi waving'),
    'mood-sleepy':        ('Eyes shut, dozing. Away, offline, rough day.', 'Bodi asleep'),
    'mood-celebrate':     ('Flipper up, happy eyes, sparks. Wins and streaks.', 'Bodi celebrating'),
    'mood-peek':          ('Peeking over a laptop. Corners and empty states.', 'Bodi peeking over a laptop'),
    'scene-hero':         ('Bodi on a cloud at night with a laptop and a lamp. Hero art.', 'Bodi sitting on a cloud at night, working on a laptop by lamplight'),
}

# Product moments -> asset. Keys are what the site and extension ask for; keep them stable.
MOMENTS = {
    'idle': 'mood-watch', 'block-running': 'mood-focus', 'setup': 'mood-focus', 'ai-thinking': 'mood-focus',
    'nudge': 'mood-encourage', 'redirect': 'mood-unimpressed', 'push-video': 'mood-unimpressed',
    'lock': 'mood-unimpressed', 'break': 'mood-amused', 'block-done': 'mood-proud', 'streak': 'mood-celebrate',
    'speaking': 'mood-watch', 'chat-thinking': 'mood-amused', 'off-task': 'mood-unimpressed',
    'snooze-twice': 'mood-unimpressed', 'error': 'mood-amused', 'agreed': 'mood-proud', 'hello': 'mood-encourage',
    'discord-welcome': 'mood-encourage', 'weekly-win': 'mood-celebrate', 'waitlist-success': 'mood-celebrate',
    'away': 'mood-sleepy', 'offline': 'mood-sleepy', 'budget-out': 'mood-sleepy', 'rough-day': 'mood-sleepy',
    'abandoned': 'pose-back', 'timer': 'mood-focus', 'corner': 'mood-peek', 'recipe-saved': 'mood-proud',
    'tab-groups': 'mood-focus', 'hero': 'mood-focus', 'social': 'pose-front',
    'brand-avatar': 'brand-mark-small', 'logo': 'brand-app-icon', 'celebrate': 'mood-celebrate', 'peek': 'mood-peek',
}
ALIASES = {'watch': 'idle', 'proud': 'block-done', 'done': 'block-done', 'thinking': 'ai-thinking', 'hi': 'hello', 'wave': 'hello'}


_SESSION = None


def saliency(rgb):
    """rembg (isnet-general-use) foreground mask, or None when rembg is not installed."""
    global _SESSION
    try:
        from rembg import remove, new_session
    except ImportError:
        return None
    if _SESSION is None:
        _SESSION = new_session('isnet-general-use')
    im = Image.fromarray(rgb)
    big = im.resize((im.width * 3, im.height * 3), Image.LANCZOS)
    m = remove(big, session=_SESSION, only_mask=True).resize(im.size, Image.LANCZOS)
    return np.asarray(m) > 128


def matte(rgb, kind):
    a = rgb.astype(float)
    if kind == 'mark':
        lum = a.mean(-1)
        alpha = np.clip((lum - 30) / 170, 0, 1)
        out = np.zeros(a.shape[:2] + (4,), np.uint8)
        out[..., :3] = (241, 226, 203)
        out[..., 3] = (alpha * 255).round()
        return out
    d = np.sqrt(((a - BG) ** 2).sum(-1))
    lighter = a.sum(-1) > BG.sum() - 2                      # the ground shadow is darker than the night: drop it
    d = d * lighter
    core = d > 10
    core = ndi.binary_opening(core, iterations=1)          # rim glow speckle off
    lab, n = ndi.label(core)
    if n:
        sizes = ndi.sum(core, lab, range(1, n + 1))
        keep = np.isin(lab, 1 + np.flatnonzero(sizes >= 40))   # sparks stay, speckle goes
    else:
        keep = core
    sal = saliency(rgb)
    if sal is not None:                                    # the model finds the dark head the colour key misses
        keep = keep | (sal & ndi.binary_dilation(keep, iterations=4))
    keep = ndi.binary_closing(keep, iterations=3)
    keep = ndi.binary_fill_holes(keep)
    if kind == 'body':
        # the ground shadow hangs under the feet: cut everything below the lowest orange foot pixel
        orange = (a[..., 0] > 150) & (a[..., 1] > 70) & (a[..., 2] < 110) & (a[..., 0] - a[..., 2] > 80)
        ys = np.flatnonzero(orange.any(1))
        if len(ys) and ys[-1] > 0.8 * len(a):
            keep[ys[-1]:] = False
    alpha = ndi.gaussian_filter(keep.astype(float), 0.9)
    alpha = np.clip((alpha - 0.15) / 0.7, 0, 1)
    # un-mix the night from the edge pixels
    al = np.maximum(alpha, 1e-3)[..., None]
    fg = np.where(al > 0.15, (a - (1 - al) * BG) / al, a)
    fg = np.clip(fg, 0, 255)
    out = np.zeros(a.shape[:2] + (4,), np.uint8)
    out[..., :3] = fg.round()
    out[..., 3] = (np.clip(alpha, 0, 1) * 255).round()
    return out


def trim(im):
    box = im.getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox()
    return im.crop(box)


def compose(im, kind, S):
    """Square canvas. Bodies stand on a shared baseline so they line up side by side."""
    cv = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    m = round(S * (0.04 if kind != 'body' else 0.06))
    k = min((S - 2 * m) / im.width, (S - 2 * m) / im.height)
    r = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    if k > 1.3:
        r = r.filter(ImageFilter.UnsharpMask(radius=1.6, percent=60, threshold=2))
    x = (S - r.width) // 2
    y = (S - r.height) // 2 if kind != 'body' else S - m - r.height
    cv.paste(r, (x, y), r)
    return cv, k


def save_set(cvs, aid, cat):
    d = OUT / cat
    d.mkdir(parents=True, exist_ok=True)
    files = {}
    for S, cv in cvs.items():
        stem = aid if S == 512 else f'{aid}-{S}'
        cv.save(d / f'{stem}.png', optimize=True)
        cv.save(d / f'{stem}.webp', quality=90, method=6, alpha_quality=100)
        files[f'png{S}'] = f'{cat}/{stem}.png'
        files[f'webp{S}'] = f'{cat}/{stem}.webp'
    return files


def checker(w, h, s=10):
    im = Image.new('RGB', (w, h), (18, 22, 31))
    dr = ImageDraw.Draw(im)
    for y in range(0, h, s):
        for x in range(0, w, s):
            if (x // s + y // s) % 2:
                dr.rectangle([x, y, x + s - 1, y + s - 1], fill=(40, 46, 60))
    return im


def main():
    sheet = Image.open(SRC).convert('RGB')
    arr = np.asarray(sheet)
    assets = {}
    thumbs = []
    for aid, (cat, (x0, y0, x1, y1), kind) in BOXES.items():
        cut = Image.fromarray(matte(arr[y0:y1, x0:x1], kind), 'RGBA')
        cut = trim(cut)
        cvs, ks = {}, {}
        for S in SIZES:
            cvs[S], ks[S] = compose(cut, kind, S)
        files = save_set(cvs, aid, cat)
        desc, alt = META[aid]
        assets[aid] = {'id': aid, 'category': cat, 'files': files, 'alt': alt, 'description': desc,
                       'quality': {'native_px': list(cut.size), 'upscale_at_512': round(ks[512], 2)}}
        thumbs.append((aid, cvs[256]))

    # the hero scene stays a rectangle with its own sky
    sid, (x0, y0, x1, y1) = SCENE
    sc = sheet.crop((x0, y0, x1, y1))
    d = OUT / 'scene'
    d.mkdir(parents=True, exist_ok=True)
    files = {}
    for w in (1760, 880):
        h = round(sc.height * w / sc.width)
        r = sc.resize((w, h), Image.LANCZOS)
        if w > sc.width:
            r = r.filter(ImageFilter.UnsharpMask(radius=1.6, percent=50, threshold=2))
        stem = sid if w == 1760 else f'{sid}-880'
        r.save(d / f'{stem}.webp', quality=88, method=6)
        r.save(d / f'{stem}.png', optimize=True)
        key = '512' if w == 1760 else '256'
        files['webp' + key] = f'scene/{stem}.webp'
        files['png' + key] = f'scene/{stem}.png'
    desc, alt = META[sid]
    assets[sid] = {'id': sid, 'category': 'scene', 'files': files, 'alt': alt, 'description': desc,
                   'size_px': [1760, round(sc.height * 1760 / sc.width)]}

    moments = {k: {'primary': v} for k, v in MOMENTS.items()}
    manifest = {'version': 2, 'character': 'The Midnight Penguin', 'generated_by': 'scripts/slice_penguin.py',
                'sizes': list(SIZES), 'moments': moments, 'aliases': ALIASES, 'assets': assets}
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=1) + '\n')

    cols, cw, ch = 6, 220, 262
    rows = -(-len(thumbs) // cols)
    cs = Image.new('RGB', (cols * cw, rows * ch), (18, 22, 31))
    dr = ImageDraw.Draw(cs)
    for i, (aid, im) in enumerate(thumbs):
        x, y = (i % cols) * cw, (i // cols) * ch
        t = im.resize((200, 200), Image.LANCZOS)
        bgc = checker(200, 200)
        bgc.paste(t, (0, 0), t)
        cs.paste(bgc, (x + 10, y + 10))
        dr.text((x + 10, y + 220), aid, fill=(240, 230, 210))
    cs.save(OUT / 'contact-sheet.png', optimize=True)
    print(f'{len(assets)} assets -> {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
