"""Sculpts Bodi, the penguin.   blender -b -P film/blender/bodi.py -- <out.glb>
He is modelled as smooth blended volumes (signed distance fields), so head, body, flippers and tail are one continuous
soft form with no seams. film/bodi.js then grows the down on him and bends him at the neck and shoulders.
Blender axes: z up, Bodi faces -y, his left is +x. He is about 2 units tall with his feet at z = 0."""
import bpy, math, sys
import numpy as np
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True); col = bpy.context.scene.collection
WING0 = .95                       # how far the flippers are held out while modelling, radians from straight down
SHOULDER = (.40, 0, 1.0)

# ---------- distance helpers: P is (n, 3) ----------
V = lambda *a: np.array(a, float)
def ell(P, c, r):
    q = P - V(*c); r = V(*r); a = np.linalg.norm(q / r, axis=1); b = np.linalg.norm(q / r ** 2, axis=1); return a * (a - 1) / np.maximum(b, 1e-6)
def cone(P, a, b, ra, rb):        # tapered capsule
    a, b = V(*a), V(*b); d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(P - a - t[:, None] * d, axis=1) - (ra + (rb - ra) * t)
def join(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def cut(a, b, k): return -join(-a, b, k)
ss = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mirror = lambda P: np.column_stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]])

def wing_local(M):                # along the flipper, across its thickness
    x, z = M[:, 0] - SHOULDER[0], M[:, 2] - SHOULDER[2]; s, c = math.sin(WING0), math.cos(WING0); return x * s - z * c, x * c + z * s
def head_body(P):
    M = mirror(P)
    f = ell(P, (0, .0, .60), (.55, .485, .575)); f = join(f, ell(P, (0, -.07, .47), (.49, .47, .42)), .12)
    f = join(f, ell(P, (0, .0, .98), (.40, .37, .30)), .2)
    h = ell(P, (0, -.01, 1.385), (.55, .505, .475)); h = join(h, ell(M, (.22, -.2, 1.22), (.25, .24, .19)), .16)
    return join(f, h, .13)
def skin(P):
    M = mirror(P); f = head_body(P)
    t, n = wing_local(M); L = .74; k = np.clip(t / L, 0, 1); bend = .05 * np.sin(k * math.pi)
    W = np.column_stack([t, M[:, 1] - .03 * k, n - bend]); taper = 1 - .22 * k ** 2; W[:, 1] /= taper
    f = join(f, ell(W, (L * .47, 0, 0), (L * .56, .165, .068)), .075)
    f = join(f, cone(P, (0, .36, .28), (0, .60, .17), .12, .035), .12)                      # tail
    f = join(f, cone(M, (.2, -.03, .2), (.2, -.06, .1), .15, .1), .08)                       # soft thighs
    return cut(f, ell(M, (.195, -.515, 1.4), (.09, .05, .165)), .035)                        # shallow eye sockets

# ---------- volume to mesh: surface nets, then slide every point onto the true surface ----------
def grad(f, P, e=2e-3):
    g = np.column_stack([f(P + V(*d) * e) - f(P - V(*d) * e) for d in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]); return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9), g / (2 * e)
def poly(f, lo, hi, cell, relax=6):
    n = [int(math.ceil((hi[i] - lo[i]) / cell)) + 1 for i in range(3)]; ax = [lo[i] + cell * np.arange(n[i]) for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1); D = f(G.reshape(-1, 3)).reshape(n); S = D < 0
    act = np.zeros([k - 1 for k in n], bool); allin = np.ones_like(act)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): q = S[a:n[0] - 1 + a, b:n[1] - 1 + b, c:n[2] - 1 + c]; act |= q; allin &= q
    act &= ~allin; idx = -np.ones(act.shape, int); idx[act] = np.arange(act.sum()); P = V(*lo) + (np.argwhere(act) + .5) * cell
    F = []
    for d in range(3):
        u, w = (d + 1) % 3, (d + 2) % 3; sl = [slice(1, -1)] * 3; sl[d] = slice(0, -1); s2 = list(sl); s2[d] = slice(1, None)
        A, B = S[tuple(sl)], S[tuple(s2)]; e = np.argwhere(A != B); off = np.ones(3, int); off[d] = 0; e = e + off; fl = A[A != B]
        def at(du, dw): q = e.copy(); q[:, u] += du; q[:, w] += dw; return idx[q[:, 0], q[:, 1], q[:, 2]]
        Q = np.column_stack([at(-1, -1), at(0, -1), at(0, 0), at(-1, 0)]); Q[~fl] = Q[~fl][:, ::-1]; F.append(Q)
    F = np.concatenate(F)
    def snap(P):
        for _ in range(3): g, raw = grad(f, P); P = P - g * np.clip(f(P) / np.maximum((raw * g).sum(1), .3), -cell, cell)[:, None]
        return P
    P = snap(P); E = np.concatenate([F[:, [i, (i + 1) % 4]] for i in range(4)])
    for _ in range(relax):        # even out the mesh along the surface
        s = np.zeros_like(P); c = np.zeros(len(P)); np.add.at(s, E[:, 0], P[E[:, 1]]); np.add.at(s, E[:, 1], P[E[:, 0]]); np.add.at(c, E[:, 0], 1); np.add.at(c, E[:, 1], 1); P = snap(P + .6 * (s / c[:, None] - P))
    return P, F, grad(f, P)[0]

mats = {}
def mat(n):
    if n not in mats: mats[n] = bpy.data.materials.new(n); mats[n].use_nodes = True
    return mats[n]
def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None); col.objects.link(o); w = Vector((0, 0, 0)); q = parent
    while q: w += q.location; q = q.parent
    o.location = Vector(loc) - w; o.parent = parent; return o
def add(name, P, F, m, parent=None, N=None, attr=None):
    w = Vector((0, 0, 0)); q = parent
    while q: w += q.location; q = q.parent
    me = bpy.data.meshes.new(name); me.from_pydata((np.asarray(P, float) - V(*w)).tolist(), [], [tuple(int(i) for i in f) for f in F]); me.materials.append(mat(m)); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if attr is not None: a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.asarray(attr, float).ravel()); me.color_attributes.active_color = a
    if N is not None: me.normals_split_custom_set_from_vertices(N.tolist())
    o = bpy.data.objects.new(name, me); col.objects.link(o); o.parent = parent
    if N is None:
        bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(False)
    return o
def blob(name, f, lo, hi, cell, m, parent, relax=4): P, F, N = poly(f, lo, hi, cell, relax); return add(name, P, F, m, parent, N)

root = empty('Bodi', (0, 0, 0)); torso = empty('Torso', (0, 0, .1), root); head = empty('Head', (0, 0, 1.05), torso)
for s, n in ((1, 'L'), (-1, 'R')): empty('Wing' + n, (s * SHOULDER[0], 0, SHOULDER[2]), torso)

# ---------- the skin, in two densities. Colour carries: belly, down length, head bend, flipper bend ----------
def skin_attr(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; t, _ = wing_local(mirror(P))
    n = 3.0; w = .435 - .05 * np.clip((z - .6) / .45, 0, 1); b = 1 - ((x / w) ** n + (np.abs(z - .60) / .475) ** n) ** (1 / n); b = np.minimum(b, (-y - .05) * 2)
    wingw = ss(t, .02, .2) * (x > .3) * ss(z, .36, .5) * ss(head_body(P), .0, .05); b = np.where(wingw > .2, -1, b)
    eye = np.sqrt((x - .195) ** 2 / .1 ** 2 + (z - 1.4) ** 2 / .175 ** 2) * (y < 0) + 9 * (y >= 0); bk = np.sqrt((x / .14) ** 2 + ((z - 1.185) / .085) ** 2) + 9 * (y > -.3)
    ear = np.sqrt((y / .3) ** 2 + ((z - 1.32) / .3) ** 2) + 9 * (x < .4)
    fur = (.62 + .38 * ss(z, 1.25, .9) - .12 * ss(b, 0, .2)) * (.12 + .88 * ss(eye, .92, 1.5)) * (.1 + .9 * ss(bk, .8, 1.6)) * (.35 + .65 * ss(ear, .75, 1.15)); fur *= 1 - .45 * wingw; fur *= .3 + .7 * ss(z, .06, .22)
    band = np.abs(y + .01) / .11 + 9 * (z < 1.55); fur *= .3 + .7 * ss(band, .8, 1.4)
    return np.column_stack([np.clip(.5 + b, 0, 1), np.clip(fur, 0, 1), ss(z, .93, 1.2) * (1 - (x > .42) * wingw), wingw])
for name, cell in (('Skin', .034), ('SkinLow', .062)):
    P, F, N = poly(skin, (-1.2, -.75, .02), (1.2, .85, 1.95), cell, 8); add(name, P, F, 'skin', None, N, skin_attr(P)); print(name, len(F) * 2, 'tris')

def front(x, z):                  # the face surface at a point, looking from the front
    a, b = -.9, -.1
    for _ in range(30): m = (a + b) / 2; a, b = (m, b) if skin(V([x, m, z]) if 0 else np.array([[x, m, z]]))[0] > 0 else (a, m)
    return b
# ---------- eyes: tall glossy beads sitting in the sockets ----------
for s, n in ((1, 'L'), (-1, 'R')):
    cx, cz = s * .195, 1.4; y0 = front(cx, cz); lean = (front(cx, cz + .1) - front(cx, cz - .1)) / .2; e = empty('Eye' + n, (cx, y0, cz), head); yaw = s * .30
    def eye(P):
        q = P - V(cx, y0 + .002, cz); c, k = math.cos(yaw), math.sin(yaw); q = np.column_stack([q[:, 0] * c + q[:, 1] * k, -q[:, 0] * k + q[:, 1] * c, q[:, 2]]); q[:, 1] -= q[:, 2] * lean
        z = q[:, 2] - np.clip(q[:, 2], -.075, .075); return ell(np.column_stack([q[:, 0], q[:, 1], z]), (0, 0, 0), (.066, .05, .068))
    blob('Eye' + n + 'Mesh', eye, (cx - .12, y0 - .12, cz - .2), (cx + .12, y0 + .12, cz + .2), .0135, 'eye', e)
    h = empty('Happy' + n, (cx, y0, cz), head); pts = [(cx + .098 * math.cos(t), cz - .045 + .105 * math.sin(t)) for t in np.linspace(.0, math.pi, 13)]; pts = [V(x, front(x, z) - .012, z) for x, z in pts]
    def smile(P): return np.min([cone(P, pts[i], pts[i + 1], .026, .026) for i in range(12)], axis=0)
    blob('Happy' + n + 'Mesh', smile, (cx - .16, y0 - .12, cz - .12), (cx + .16, y0 + .14, cz + .12), .012, 'eye', h)
# ---------- beak: two halves, a soft hook, small nostrils and the corners of a smile ----------
by = front(0, 1.19)
def beak(P):
    M = mirror(P); d = np.clip(by - P[:, 1] + .02, 0, .3); Q = P.copy(); Q[:, 2] += .9 * d ** 2 - 1.3 * M[:, 0] ** 2 * 1.2
    up = ell(Q, (0, by + .012, 1.200), (.088, .128, .046)); lo = ell(Q, (0, by + .018, 1.158), (.066, .092, .028)); up = cut(up, np.linalg.norm(M - V(.028, by - .066, 1.236), axis=1) - .011, .008); return join(up, lo, .006)
blob('Beak', beak, (-.16, by - .2, 1.05), (.16, by + .2, 1.3), .0115, 'beak', head, 3)
# ---------- feet: three webbed toes each, with claws ----------
for s, n in ((1, 'L'), (-1, 'R')):
    fx = s * .215; e = empty('Foot' + n, (s * .2, -.05, .1), root); toes = [(fx + s * .02 + d, -.40 - .035 * (d == 0), .058) for d in (-.125, 0, .125)]
    def foot(P):
        f = cone(P, (s * .2, .02, .2), (fx, -.08, .075), .085, .085)
        for t in toes: f = join(f, cone(P, (fx, -.1, .062), t, .078, .066), .06)
        f = join(f, ell(P, (fx + s * .02, -.255, .045), (.165, .165, .034)), .035); return cut(f, P[:, 2] - .004, .015) if 0 else -join(-f, P[:, 2] - .002, .012)
    blob('Foot' + n + 'Mesh', foot, (fx - .3, -.56, -.02), (fx + .3, .16, .33), .021, 'foot', e)
    def claws(P): return np.min([cone(P, (t[0], t[1] - .042, .06), (t[0], t[1] - .083, .026), .02, .006) for t in toes], axis=0)
    blob('Claws' + n, claws, (fx - .25, -.58, -.02), (fx + .25, -.36, .1), .0095, 'claw', e, 2)

# ---------- headphones ----------
hp = empty('Phones', (0, 0, 1.33), head); HZ = 1.33
def lathe(prof, seg=56, wob=None):          # prof: (x, radius) turned round the ear axis
    P = []; F = []; m = len(prof)
    for i in range(seg):
        a = i / seg * 2 * math.pi
        for x, r in prof: r = max(r, .0004) * (1 + (wob(a, x, r) if wob else 0)); P.append((x, r * math.cos(a), HZ + r * 1.05 * math.sin(a)))
    for i in range(seg):
        for j in range(m - 1): F.append((i * m + j, ((i + 1) % seg) * m + j, ((i + 1) % seg) * m + j + 1, i * m + j + 1))
    return np.array(P), F
arc = lambda cx, cr, r, a0, a1, k: [(cx + r * math.cos(a), cr + r * math.sin(a)) for a in np.linspace(a0, a1, k)]
flip = lambda P, s: np.asarray(P) * V(s, 1, 1)
def sweep(path, sect, close=False):          # path: (centre, across, up) frames; sect(k) -> [(u, w)]
    P = []; F = []; n = len(path)
    for k, (c, u, w) in enumerate(path): S = sect(k / (n - 1)); m = len(S); P += [V(*c) + V(*u) * a + V(*w) * b for a, b in S]
    for k in range(n - 1): F += [(k * m + j, k * m + (j + 1) % m, (k + 1) * m + (j + 1) % m, (k + 1) * m + j) for j in range(m)]
    F += [tuple(range(m)), tuple(range((n - 1) * m, n * m))]; return np.array(P), F
def sq(a, b, n=3.2, m=20): return [(a * math.copysign(abs(math.cos(t)) ** (2 / n), math.cos(t)), b * math.copysign(abs(math.sin(t)) ** (2 / n), math.sin(t))) for t in np.linspace(0, 2 * math.pi, m, endpoint=False)]
pi = math.pi
for s, n in ((1, 'L'), (-1, 'R')):
    tor = [(.565 + .068 * math.cos(a), .182 + .078 * math.sin(a)) for a in np.linspace(0, 2 * pi, 19)]
    P, F = lathe(tor, 84, lambda a, x, r: .012 * math.cos(21 * a) * max(0, (r - .15) / .1)); add('Cushion' + n, flip(P, s), F, 'leather', hp)
    sh = [(.60, .10), (.602, .205)] + arc(.628, .232, .028, pi, pi / 2, 5) + [(.662, .262)] + arc(.676, .232, .030, pi / 2, 0, 6) + [(.707, .222)]
    P, F = lathe(sh); add('Cup' + n, flip(P, s), F, 'shell', hp)
    ring = [(.700, .226)] + arc(.712, .214, .012, pi / 2, 0, 4) + [(.7245, .196)] + arc(.716, .192, .0085, .2, -pi / 2, 4) + [(.69, .183)]
    P, F = lathe(ring); add('Ring' + n, flip(P, s), F, 'metal', hp)
    dish = [(.694, .186), (.703, .182), (.706, .172), (.7035, .13), (.7015, .07), (.701, 0)]
    P, F = lathe(dish); add('Cap' + n, flip(P, s), F, 'cap', hp)
    def mark(P): Q = np.column_stack([np.abs(P[:, 0]) - .702, np.abs(P[:, 1]) - .036, P[:, 2] - HZ]); z = Q[:, 2] - np.clip(Q[:, 2], -.026, .026); return ell(np.column_stack([Q[:, 0], Q[:, 1], z]), (0, 0, 0), (.007, .0145, .0145))
    blob('Mark' + n, mark, (min(s * .68, s * .72), -.07, HZ - .06), (max(s * .68, s * .72), .07, HZ + .06), .0058, 'eye', hp, 1)
    # fork that holds the cup, its two pivots, and the slider up to the band
    R = .285; path = [((s * .664, R * math.cos(t), HZ + R * 1.05 * math.sin(t)), (1, 0, 0), (0, math.cos(t), math.sin(t))) for t in np.linspace(0, pi, 33)]
    P, F = sweep(path, lambda k: sq(.017, .0125)); add('Fork' + n, P, F, 'metal', hp)
    def piv(P): return np.min([np.maximum(np.hypot(P[:, 0] - s * .664, P[:, 2] - HZ) - .026, np.abs(P[:, 1] - q * .278) - .024) - .006 for q in (1, -1)], axis=0)
    blob('Pivot' + n, piv, (s * .664 - .05, -.33, HZ - .05), (s * .664 + .05, .33, HZ + .05), .0125, 'shell', hp, 2)
BR = .665; arcp = lambda a0, a1, k, r: [((r * math.cos(t), -.01, HZ + r * .985 * math.sin(t)), (0, 1, 0), (math.cos(t), 0, math.sin(t))) for t in np.linspace(a0, a1, k)]
for s, a in ((1, .40), (-1, pi - .40)): P, F = sweep(arcp(a, a + s * .36, 10, BR), lambda k: sq(.030, .008)); add('Slide' + ('L' if s > 0 else 'R'), P, F, 'metal', hp)
taper = lambda k, e=.05: min(1, max(.02, 1 - (1 - min(k, 1 - k) / e) ** 2) ** .5 if min(k, 1 - k) < e else 1)
P, F = sweep(arcp(.62, pi - .62, 49, BR + .006), lambda k: sq((.060 + .034 * math.sin(pi * k)) * (.6 + .4 * taper(k)), .021 * taper(k), 3.6, 24)); add('Band', P, F, 'shell', hp)
P, F = sweep(arcp(.72, pi - .72, 97, BR - .036), lambda k: sq((.058 + .036 * math.sin(pi * k)) * (.5 + .5 * taper(k, .08)), (.036 + .003 * math.cos(2 * pi * 13 * k)) * taper(k, .08), 2.4, 20)); add('BandPad', P, F, 'leather', hp)
P, F = sweep(arcp(.80, pi - .80, 41, BR + .028), lambda k: sq((.030 + .020 * math.sin(pi * k)) * (.5 + .5 * taper(k)), .006 * taper(k), 3, 14)); add('Trim', P, F, 'cap', hp)

bpy.ops.export_scene.gltf(filepath=args[0], export_format='GLB', export_yup=True, export_materials='EXPORT', export_vertex_color='ACTIVE', export_all_vertex_colors=False)
print('rest tris', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == 'MESH' and not o.name.startswith('Skin')))
