#!/usr/bin/env python3
"""Derived brand files from the sliced sprites: extension icons, site favicon, apple-touch icon, og.png.
Run after scripts/slice_bodi.py:   python3 scripts/make_brand_outputs.py
"""
import pathlib
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
B = ROOT / 'assets' / 'bodi'
SKY = (110, 178, 247)


def square(path, size, resample=Image.LANCZOS, margin=0.0):
    im = Image.open(path).convert('RGBA')
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())
    side = max(im.size)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
    inner = round(size * (1 - 2 * margin))
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    r = sq.resize((inner, inner), resample)
    out.paste(r, ((size - inner) // 2,) * 2, r)
    return out


def main():
    icon = B / 'brand' / 'brand-app-icon.png'
    pixel = B / 'brand' / 'brand-icon-pixel.png'
    ext = ROOT / 'extension' / 'icons'
    ext.mkdir(parents=True, exist_ok=True)
    square(pixel, 16, Image.BOX, 0.03).save(ext / 'icon16.png')      # pixel art holds up best at 16
    for s in (32, 48, 128):
        square(icon, s).save(ext / f'icon{s}.png')
    site = ROOT / 'bodi-site'
    fav = square(pixel, 32, Image.BOX, 0.03)
    fav.save(site / 'favicon.png')
    fav.save(site / 'favicon.ico', sizes=[(16, 16), (32, 32)])
    square(icon, 180).save(site / 'apple-touch-icon.png')

    # og.png: act-lean-window on the sky
    W, H = 1200, 630
    og = Image.new('RGB', (W, H), SKY)
    dr = ImageDraw.Draw(og)
    for y in range(H):                                    # soft vertical lift so it is not a flat slab
        t = y / H
        dr.line([(0, y), (W, y)], fill=tuple(round(c + (255 - c) * 0.16 * (1 - t)) for c in SKY))
    hero = Image.open(B / 'act' / 'act-lean-window.png').convert('RGBA')
    hero = hero.crop(hero.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())
    k = 470 / hero.height
    hero = hero.resize((round(hero.width * k), 470), Image.LANCZOS)
    og.paste(hero, (W - hero.width - 70, H - 470 - 70), hero)
    f1 = ImageFont.truetype(str(ROOT / 'extension/fonts/inter-600.ttf'), 120)
    f2 = ImageFont.truetype(str(ROOT / 'extension/fonts/inter-400.ttf'), 40)
    navy = (21, 42, 91)
    dr.text((80, 190), 'Bodi', font=f1, fill=navy)
    dr.text((84, 345), 'The AI that keeps you locked in.', font=f2, fill=navy)
    dr.text((84, 400), 'A Chrome extension for ADHD brains.', font=f2, fill=(21, 42, 91))
    og.save(site / 'og.png', optimize=True)
    print('icons, favicon, apple-touch-icon, og.png written')


if __name__ == '__main__':
    main()
