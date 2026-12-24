# Outlines of 0-9 and the colon from Mona Sans SemiBold, for the ice numerals in the film.   python3 film/digits.py   (needs: pip install fonttools brotli)
import json, pathlib
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
here = pathlib.Path(__file__).parent; f = TTFont(here / '../bodi-site/fonts/MonaSans-SemiBold.woff2'); gs, cm = f.getGlyphSet(), f.getBestCmap(); cap = f['OS/2'].sCapHeight; out = {}
for ch in '0123456789:':
    pen = DecomposingRecordingPen(gs); gs[cm[ord(ch)]].draw(pen); c = []; r = lambda p: [round(p[0] / cap, 4), round(p[1] / cap, 4)]
    for op, a in pen.value:
        if op == 'moveTo': c.append(['M', *r(a[0])])
        elif op == 'lineTo': c.append(['L', *r(a[0])])
        elif op == 'curveTo': c.append(['C', *r(a[0]), *r(a[1]), *r(a[2])])
        elif op == 'qCurveTo':
            pts = list(a)
            for i, p in enumerate(pts[:-1]):
                e = pts[-1] if i == len(pts) - 2 else ((p[0] + pts[i + 1][0]) / 2, (p[1] + pts[i + 1][1]) / 2); c.append(['Q', *r(p), *r(e)])
    out[ch] = c
(here / 'digits.json').write_text(json.dumps(out, separators=(',', ':')))
