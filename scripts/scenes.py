"""Painted night scenes for the landing page.
python3 scripts/scenes.py  -> bodi-site/scene-*.svg (rasterised to .webp by scripts/scenes-render.js)
Each scene is layered SVG: sky, stars, clouds, far snowy range, mist, valley slopes, lake with reflection, shore with flowers."""
import random, math, pathlib
OUT = pathlib.Path(__file__).resolve().parent.parent / 'bodi-site'
W, H = 1600, 900

def ridge(x0, x1, y_at, rough, n=7, seed=0):
    rnd = random.Random(seed)
    pts = [(x0, y_at(x0)), (x1, y_at(x1))]
    amp = rough
    for _ in range(n):
        new = [pts[0]]
        for (ax, ay), (bx, by) in zip(pts, pts[1:]):
            mx = (ax + bx) / 2
            my = (ay + by) / 2 + rnd.uniform(-amp, amp) + (y_at(mx) - (y_at(ax) + y_at(bx)) / 2)
            new += [(mx, my), (bx, by)]
        pts = new
        amp *= 0.55
    return pts

def poly(pts, close_y=None):
    p = pts[:]
    if close_y is not None:
        p = p + [(pts[-1][0], close_y), (pts[0][0], close_y)]
    return 'M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in p) + ' Z'

def snow(pts, line_y, seed):
    rnd = random.Random(seed)
    out = []
    run = []
    for x, y in pts:
        if y < line_y:
            run.append((x, y))
        elif run:
            out.append(run); run = []
    if run: out.append(run)
    paths = []
    for r in out:
        if len(r) < 3: continue
        top = r
        bot=[]
        d=rnd.uniform(25,50)
        for x,y in reversed(r):
            d=max(12,min(90,d+rnd.uniform(-9,9)))
            bot.append((x,min(line_y+rnd.uniform(0,30),y+d)))
        paths.append('M' + ' L'.join(f'{x:.1f} {y:.1f}' for x, y in top + bot) + ' Z')
    return paths

def peaks(x, centers):
    # base mountain silhouette from a sum of gaussian-ish peaks
    y = 0
    for cx, h, w in centers:
        y = max(y, h * max(0, 1 - abs(x - cx) / w) ** 1.15)
    return y

def scene(name, P, seed):
    rnd = random.Random(seed)
    s = []
    a = s.append
    a(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">')
    a('<defs>')
    a(f'<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">' + ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in P['sky']) + '</linearGradient>')
    a(f'<radialGradient id="glow" cx="{P["glow"][0]}" cy="{P["glow"][1]}" r="0.55"><stop offset="0" stop-color="{P["glowc"]}" stop-opacity="{P["glowo"]}"/><stop offset="1" stop-color="{P["glowc"]}" stop-opacity="0"/></radialGradient>')
    a(f'<linearGradient id="far" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{P["far"][0]}"/><stop offset="1" stop-color="{P["far"][1]}"/></linearGradient>')
    a(f'<linearGradient id="mid" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{P["mid"][0]}"/><stop offset="1" stop-color="{P["mid"][1]}"/></linearGradient>')
    a(f'<linearGradient id="near" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{P["near"][0]}"/><stop offset="1" stop-color="{P["near"][1]}"/></linearGradient>')
    a(f'<linearGradient id="lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{P["lake"][0]}"/><stop offset="1" stop-color="{P["lake"][1]}"/></linearGradient>')
    a('<filter id="paint" x="-5%%" y="-5%%" width="110%%" height="110%%"><feTurbulence type="fractalNoise" baseFrequency="0.018 0.03" numOctaves="3" seed="%d"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter>' % seed)
    a('<filter id="soft"><feGaussianBlur stdDeviation="14"/></filter>')
    a('<filter id="mist"><feGaussianBlur stdDeviation="22"/></filter>')
    a('<filter id="refl" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.002 0.09" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="14"/><feGaussianBlur stdDeviation="1.6"/></filter>')
    a('<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="9"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .05 0"/></filter>')
    a('<filter id="brush"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.05" numOctaves="3" seed="12"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .5 -.18"/><feComposite in2="SourceGraphic" operator="in"/></filter>')
    a('</defs>')
    a(f'<rect width="{W}" height="{H}" fill="url(#sky)"/>')
    a(f'<rect width="{W}" height="{H}" fill="url(#glow)"/>')
    # stars
    for i in range(P.get('stars', 0)):
        x, y = rnd.uniform(0, W), rnd.uniform(0, 420) ** 1.0
        y = rnd.uniform(0, 1) ** 1.6 * 430
        r = rnd.choice([.5, .6, .7, .8, 1, 1.2, 1.5])
        a(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r}" fill="#fff" opacity="{rnd.uniform(.25,.9):.2f}"/>')
    # clouds
    for cx, cy, rx, ry, o in P['clouds']:
        a(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{P["cloudc"]}" opacity="{o}" filter="url(#soft)"/>')
        a(f'<ellipse cx="{cx+rx*.15}" cy="{cy-ry*.25}" rx="{rx*.6}" ry="{ry*.55}" fill="{P["cloudh"]}" opacity="{o*.8}" filter="url(#soft)"/>')
    hz = P['horizon']
    # far range
    far_c = [(180, 190, 260), (470, 300, 300), (700, 220, 230), (980, 280, 300), (1260, 230, 260), (1520, 260, 280)]
    fr = ridge(-40, W + 40, lambda x: hz - 40 - peaks(x, far_c), 55, 9, seed + 1)
    a(f'<g filter="url(#paint)"><path d="{poly(fr, hz + 40)}" fill="url(#far)"/>')
    for d in snow(fr, P['snowline'], seed + 2):
        a(f'<path d="{d}" fill="{P["snow"]}" opacity=".88"/>')
    a(f'<path d="{poly(fr, hz + 40)}" fill="{P["far"][0]}" filter="url(#brush)" opacity=".5"/></g>')
    # mist on far range
    a(f'<ellipse cx="800" cy="{hz-10}" rx="900" ry="34" fill="{P["mistc"]}" opacity=".35" filter="url(#mist)"/>')
    # valley slopes: left and right descending into a v
    L = ridge(-60, 860, lambda x: hz - 170 * max(0, 1 - (x + 60) / 900) ** 1.25 - 20, 50, 8, seed + 3)
    R = ridge(700, W + 60, lambda x: hz - 180 * max(0, (x - 700) / 960) ** 1.2 - 20, 50, 8, seed + 4)
    a('<g filter="url(#paint)">')
    for rg in (L, R):
        a(f'<path d="{poly(rg, hz + 30)}" fill="url(#mid)"/>')
        a(f'<path d="{poly(rg, hz + 30)}" fill="{P["midh"]}" filter="url(#brush)" opacity=".55"/>')
    a('</g>')
    # near slopes, darker, framing the lake
    NL = ridge(-60, 520, lambda x: hz + 10 - 200 * max(0, 1 - (x + 60) / 580) ** 1.4, 30, 7, seed + 6)
    NR = ridge(1080, W + 60, lambda x: hz + 10 - 210 * max(0, (x - 1080) / 580) ** 1.4, 30, 7, seed + 7)
    a('<g filter="url(#paint)">')
    for rg in (NL, NR):
        a(f'<path d="{poly(rg, hz + 30)}" fill="url(#near)"/>')
        a(f'<path d="{poly(rg, hz + 30)}" fill="{P["nearh"]}" filter="url(#brush)" opacity=".7"/>')
    a('</g>')
    # waterfall on the left slope
    if P.get('falls'):
        a(f'<path d="M150 {hz-120} q8 60 4 124" stroke="#E8EEF5" stroke-width="7" fill="none" opacity=".75" filter="url(#paint)"/>')
    # mid mist bands
    for cx, cy, rx in P['mists']:
        a(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="20" fill="{P["mistc"]}" opacity=".32" filter="url(#mist)"/>')
    # lake + reflection
    a(f'<rect x="0" y="{hz}" width="{W}" height="{H-hz}" fill="url(#lake)"/>')
    a(f'<g transform="translate(0 {2*hz}) scale(1 -1)" opacity=".42" filter="url(#refl)">')
    a(f'<path d="{poly(fr, hz + 40)}" fill="{P["far"][1]}"/>')
    for rg in (L, R):
        a(f'<path d="{poly(rg, hz + 30)}" fill="{P["mid"][1]}"/>')
    for rg in (NL, NR):
        a(f'<path d="{poly(rg, hz + 30)}" fill="{P["near"][1]}"/>')
    a('</g>')
    a(f'<rect x="0" y="{hz}" width="{W}" height="{H-hz}" fill="url(#lake)" opacity=".45"/>')
    for i in range(70):
        y = hz + 8 + rnd.uniform(0, 1) ** 1.5 * (H - hz - 20)
        x = rnd.uniform(200, 1400); w = rnd.uniform(30, 180) * (1 + (y - hz) / 200)
        a(f'<rect x="{x:.0f}" y="{y:.0f}" width="{w:.0f}" height="1.4" fill="{P["shine"]}" opacity="{rnd.uniform(.08,.3):.2f}"/>')
    # shore foreground with flowers
    shoreL = ridge(-40, 520, lambda x: H - 40 - 130 * max(0, 1 - (x + 40) / 560) ** 1.6, 20, 6, seed + 8)
    shoreR = ridge(1180, W + 40, lambda x: H - 30 - 110 * max(0, (x - 1180) / 460) ** 1.6, 20, 6, seed + 9)
    a('<g filter="url(#paint)">')
    for sh in (shoreL, shoreR):
        a(f'<path d="{poly(sh, H + 10)}" fill="{P["shore"]}"/>')
    a('</g>')
    def flowers(x0, x1, ytop, n):
        for i in range(n):
            x = rnd.uniform(x0, x1); y = rnd.uniform(ytop, H)
            k = rnd.random()
            if k < .35:  # lupin spike
                h = rnd.uniform(26, 60); c = rnd.choice(P['lupins'])
                a(f'<path d="M{x:.0f} {y:.0f} v-{h:.0f}" stroke="{P["stem"]}" stroke-width="1.6"/>')
                for j in range(9):
                    a(f'<ellipse cx="{x+rnd.uniform(-2.5,2.5):.1f}" cy="{y-h+j*h/11:.1f}" rx="{2.2+j*.35:.1f}" ry="2.6" fill="{c}" opacity=".95"/>')
            elif k < .6:  # daisy
                r = rnd.uniform(3, 6)
                a(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="#F2EFE6" opacity=".9"/><circle cx="{x:.0f}" cy="{y:.0f}" r="{r*.38:.1f}" fill="#E7B53B"/>')
            else:  # grass blade
                h = rnd.uniform(14, 40); dx = rnd.uniform(-10, 10)
                a(f'<path d="M{x:.0f} {y:.0f} q{dx/2:.0f} -{h/2:.0f} {dx:.0f} -{h:.0f}" stroke="{P["stem"]}" stroke-width="1.4" fill="none" opacity=".9"/>')
    flowers(-20, 330, H - 120, 120)
    flowers(1330, W + 10, H - 90, 90)
    a(f'<rect width="{W}" height="{H}" filter="url(#grain)"/>')
    a('</svg>')
    (OUT / f'scene-{name}.svg').write_text('\n'.join(s))

NIGHT = dict(
    sky=[(0, '#0D1220'), (.45, '#18223A'), (.62, '#26324F')], glow=('.72', '.2'), glowc='#7C8DB8', glowo='.28', stars=260,
    clouds=[(330, 330, 170, 22, .45), (1240, 300, 220, 18, .4), (720, 250, 120, 14, .3), (1500, 360, 160, 16, .35)], cloudc='#5D6C8E', cloudh='#9AA7C4',
    horizon=640, far=('#5A6B8E', '#2A3552'), snow='#D7E0EE', snowline=470, mistc='#B9C4DA',
    mid=('#2E4B4E', '#18292E'), midh='#4D6C62', near=('#20352F', '#0F1A1A'), nearh='#3B5B45',
    mists=[(420, 560, 380), (1180, 575, 420), (800, 610, 500)], lake=('#24304D', '#0C1222'), shine='#C6D2EA',
    shore='#0A1013', lupins=['#7F6BC8', '#9A86DA', '#B783C9'], stem='#2F4A38', falls=True)
DUSK = dict(
    sky=[(0, '#1C2140'), (.38, '#3E3E68'), (.58, '#A9667A'), (.7, '#E39A72')], glow=('.6', '.66'), glowc='#FFC08A', glowo='.55', stars=40,
    clouds=[(300, 210, 260, 24, .5), (1150, 170, 300, 26, .45), (800, 300, 200, 14, .4), (1450, 260, 180, 18, .4)], cloudc='#6A5878', cloudh='#E7A48A',
    horizon=650, far=('#7A5F80', '#40365A'), snow='#F1C9B2', snowline=455, mistc='#E8B4A0',
    mid=('#4A3B5C', '#2A2340'), midh='#8A6A80', near=('#2E2440', '#17132A'), nearh='#5A4560',
    mists=[(420, 570, 380), (1180, 585, 420), (800, 620, 500)], lake=('#5A4466', '#1A1530'), shine='#FFD2B0',
    shore='#120E1C', lupins=['#C97B9E', '#E2A0B4', '#9B7AC9'], stem='#3A2F45', falls=False)
DAWN = dict(
    sky=[(0, '#151B33'), (.4, '#2C3A62'), (.6, '#6E7FA8'), (.72, '#D8B9B4')], glow=('.35', '.7'), glowc='#FFE1C4', glowo='.45', stars=80,
    clouds=[(400, 260, 240, 20, .4), (1200, 220, 260, 22, .4), (900, 330, 160, 12, .35)], cloudc='#56628A', cloudh='#E3C6C0',
    horizon=650, far=('#7083A8', '#3A4A70'), snow='#EEF0F6', snowline=460, mistc='#DCD6E6',
    mid=('#34505A', '#1C2E38'), midh='#6E8C88', near=('#22383A', '#111D22'), nearh='#46655A',
    mists=[(420, 570, 380), (1180, 585, 420), (800, 620, 500)], lake=('#46557E', '#121A30'), shine='#F5DCCB',
    shore='#0B1215', lupins=['#8D7BD0', '#A992DE', '#C792C8'], stem='#2F4A38', falls=True)
scene('night', NIGHT, 7)
scene('dusk', DUSK, 21)
scene('dawn', DAWN, 33)
print('scenes written')
