#!/usr/bin/env python3
"""Derived brand files from the penguin sprites: extension icons, site favicon, apple-touch icon, og.png.
Run after scripts/slice_penguin.py:   python3 scripts/make_brand_outputs.py   (needs pillow, fonttools, brotli)
"""
import io, pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
B = ROOT / 'assets' / 'bodi'
NIGHT = (18, 22, 31)          # #12161F, the site background
CREAM = (241, 226, 203)


def square(path, size, margin=0.0):
    im = Image.open(path).convert('RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())
    side = max(im.size)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    inner = round(size * (1 - 2 * margin))
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    r = sq.resize((inner, inner), Image.LANCZOS)
    out.paste(r, ((size - inner) // 2,) * 2, r)
    return out


def font(name, size):
    """The site's self-hosted woff2, opened through fontTools so Pillow can draw with it."""
    from fontTools.ttLib import TTFont
    f = TTFont(str(ROOT / 'bodi-site' / 'fonts' / f'{name}.woff2'))
    f.flavor = None
    buf = io.BytesIO()
    f.save(buf)
    buf.seek(0)
    return ImageFont.truetype(buf, size)


def main():
    icon = B / 'brand' / 'brand-app-icon.png'
    small = B / 'brand' / 'brand-mark-small.png'     # drawn for 16-32px
    ext = ROOT / 'extension' / 'icons'
    ext.mkdir(parents=True, exist_ok=True)
    square(small, 16).save(ext / 'icon16.png')
    square(small, 32).save(ext / 'icon32.png')
    for s in (48, 128):
        square(icon, s).save(ext / f'icon{s}.png')
    site = ROOT / 'bodi-site'
    fav = square(small, 32)
    fav.save(site / 'favicon.png')
    fav.save(site / 'favicon.ico', sizes=[(16, 16), (32, 32)])
    # iOS draws its own rounded mask, so the touch icon is the tile on solid night, no transparency
    t = Image.new('RGB', (180, 180), NIGHT)
    ti = square(icon, 180, 0.02)
    t.paste(ti, (0, 0), ti)
    t.save(site / 'apple-touch-icon.png')

    # og.png: the cloud scene under the headline, on the site's night
    W, H = 1200, 630
    og = Image.new('RGB', (W, H), NIGHT)
    sc = Image.open(B / 'scene' / 'scene-hero.png').convert('RGB')
    k = W / sc.width
    sc = sc.resize((W, round(sc.height * k)), Image.LANCZOS)
    y0 = H - sc.height
    og.paste(sc, (0, y0))
    fade = Image.new('L', (1, 120))                      # melt the scene's top edge into the night
    for y in range(120):
        fade.putpixel((0, y), round(255 * (1 - y / 119)))
    og.paste(Image.new('RGB', (W, 120), NIGHT), (0, y0), fade.resize((W, 120)))
    dr = ImageDraw.Draw(og)
    dr.text((72, 54), 'Bodi', font=font('YoungSerif-Regular', 92), fill=CREAM)
    dr.text((76, 168), 'The AI buddy that keeps you locked in.', font=font('MonaSans-Regular', 38), fill=CREAM)
    og.save(site / 'og.png', optimize=True)
    print('icons, favicon, apple-touch-icon, og.png written')


if __name__ == '__main__':
    main()
