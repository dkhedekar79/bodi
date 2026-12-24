"""Builds the Arctic valley Bodi flies through: height field, erosion, and the maps film/land.js lights it with
(slope, sun and shadow, occlusion), plus tiling close-up textures (rock, wind-blown snow, lake ice; add 'tiles' to make only those).
   blender -b -P film/blender/terrain.py -- <outdir> [quick]
Web axes: x right, y up, camera flies towards -z. Blender: (x, -z, y). The valley floor follows cx(z), same as in film.js."""
import bpy, sys, math, os, time
import numpy as np
args = sys.argv[sys.argv.index('--') + 1:]; OUT = args[0]; QUICK = 'quick' in args; os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(11)
W, L, OFF, STEP = 240., 768., 60., (1. if QUICK else .5)
nx, nl = int(W / STEP) + 1, int(L / STEP) + 1
xs = np.linspace(-W / 2, W / 2, nx); ls = np.linspace(-OFF, L - OFF, nl)     # l = -z, distance down the valley
X, D = np.meshgrid(xs, ls)
cx = lambda l: 16 * np.sin(-l / 95)
def smooth(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
G = rng.random((256, 256)) * 2 * np.pi; GX, GY = np.cos(G), np.sin(G)
def noise(x, y):
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - xi, y - yi
    u, v = fx**3 * (fx * (fx * 6 - 15) + 10), fy**3 * (fy * (fy * 6 - 15) + 10)
    def g(a, b): i, j = (xi + a) & 255, (yi + b) & 255; return GX[j, i] * (fx - a) + GY[j, i] * (fy - b)
    return ((g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v) * 1.5
def ridged(x, y, o=7):
    s = 0; a = .55; w = 1
    for i in range(o):
        n = 1 - np.abs(noise(x + 31.7 * i, y - 17.3 * i)); n = n * n * w; s = s + n * a; w = np.clip(n * 1.8, 0, 1); x, y, a = x * 2.03, y * 2.03, a * .5
    return s
def height(X, D):
    wx = X + 9 * noise(X / 45, D / 45); wd = D + 9 * noise(X / 45 + 9, D / 45 + 4)
    r = ridged(wx / 62, wd / 62 + 3)
    d = np.abs(X - cx(D)); half = 15 + 4 * noise(D / 60, D * 0 + 5.5)
    wall = smooth(half, half + 78, d)
    big = .75 + .5 * noise(X / 150 + 3, D / 150)
    h = wall ** 1.15 * (18 + 62 * r * big) + smooth(half - 3, half + 14, d) * 3.2 * (r + .3)
    # the summit Bodi climbs to
    pd = np.hypot(X - cx(590.), (D - 590.) * .95) + 5 * noise(X / 22, D / 22)
    pk = 58 * np.clip(1 - pd / 78, 0, 1) ** 1.35 * (.82 + .3 * r)
    h = np.maximum(h, 0) + pk
    end = smooth(655, 700, D); h = h * (1 - end * .5)
    return h + .5 * noise(X / 18, D / 18) + .12 * noise(X / 5, D / 5)
def save(name, a):
    a = np.clip(a, 0, 1)[::-1]; h, w = a.shape; im = bpy.data.images.new(name, w, h); im.colorspace_settings.name = 'Non-Color'; px = np.ones((h, w, 4), np.float32); px[..., :3] = a[..., None]
    im.pixels.foreach_set(px.ravel()); im.filepath_raw = os.path.join(OUT, name + '.png'); im.file_format = 'PNG'; im.save()

# ---- tiling close-ups, as height
n = 512; u, v = np.meshgrid(np.arange(n) / n, np.arange(n) / n)
def tnoise(x, y, px, py, sd):
    xi, yi = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - xi, y - yi; a, b = fx**3 * (fx * (fx * 6 - 15) + 10), fy**3 * (fy * (fy * 6 - 15) + 10)
    def g(i, j): I, J = ((xi + i) % px + sd * 37) & 255, ((yi + j) % py + sd * 91) & 255; return GX[J, I] * (fx - i) + GY[J, I] * (fy - j)
    return ((g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b) * 1.5
def fbm(fx, fy, o, sd, f=lambda q: q): return sum(f(tnoise(u * fx * 2**i, v * fy * 2**i, fx * 2**i, fy * 2**i, sd + i)) * .5**i for i in range(o))
def cracks(m, sd):     # distance to the nearest edge between cells, which wander like real joints
    r2 = np.random.default_rng(sd); P = r2.random((m, m, 2)); uu, vv = u * m + .55 * tnoise(u * 6, v * 6, 6, 6, sd), v * m + .55 * tnoise(u * 6, v * 6, 6, 6, sd + 5); d1 = np.full_like(u, 9.); d2 = d1.copy(); cell = np.zeros_like(u); C = r2.random((m, m)); i0, j0 = np.floor(uu).astype(int), np.floor(vv).astype(int)
    for j in range(-2, 3):
        for i in range(-2, 3):
            I, J = (i0 + i) % m, (j0 + j) % m; d = np.hypot((i0 + i + P[J, I, 0] - uu), (j0 + j + P[J, I, 1] - vv) * .7); near = d < d1; d2 = np.where(near, d1, np.minimum(d2, d)); cell = np.where(near, C[J, I], cell); d1 = np.minimum(d1, d)
    return d2 - d1, cell
def norm(a): lo, hi = np.percentile(a, [.5, 99.5]); return (a - lo) / (hi - lo)
e1, c1 = cracks(5, 3); e2, c2 = cracks(13, 8)
rock = .55 * c1 + .22 * c2 + .55 * smooth(0, .12, e1) + .22 * smooth(0, .14, e2) + .5 * fbm(4, 7, 6, 2, lambda q: 1 - 2 * np.abs(q)) + .25 * fbm(3, 14, 5, 11)
wx = u * 6 + .5 * tnoise(u * 3, v * 3, 3, 3, 4); drift = 1 - np.abs(tnoise(wx, v * 14, 6, 14, 21))
snow = .8 * drift + .4 * (1 - np.abs(tnoise(u * 14, v * 34, 14, 34, 23))) + .22 * fbm(24, 24, 4, 31)
save('rock', norm(rock)); save('snow', norm(snow))
e3, c3 = cracks(3, 12); e4, c4 = cracks(8, 17)     # lake ice: long pale fractures, finer ones between, trapped cloudiness
save('ice', .85 * (1 - smooth(0, .035, e3)) + .5 * (1 - smooth(0, .03, e4)) * smooth(.35, .6, c3) + .16 * c3 + .22 * np.clip(fbm(4, 4, 5, 41) + .3, 0, 1))
if 'tiles' in args: sys.exit()

H = height(X, D)

def erode(H, drops, steps=48, batch=6000, k=1.):
    h = H / STEP; ny, nxx = h.shape
    for b in range(drops // batch):
        px, py = rng.random(batch) * (nxx - 3) + 1, rng.random(batch) * (ny - 3) + 1
        dx = dy = np.zeros(batch); sp = np.ones(batch); wa = np.ones(batch); sd = np.zeros(batch)
        for s in range(steps):
            i, j = px.astype(int), py.astype(int); u, v = px - i, py - j
            a, bb, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
            gx = (bb - a) * (1 - v) + (d - c) * v; gy = (c - a) * (1 - u) + (d - bb) * u; h0 = a * (1 - u) * (1 - v) + bb * u * (1 - v) + c * (1 - u) * v + d * u * v
            dx, dy = dx * .08 - gx * .92, dy * .08 - gy * .92; n = np.hypot(dx, dy) + 1e-6; dx, dy = dx / n, dy / n
            px2, py2 = np.clip(px + dx, 1, nxx - 3), np.clip(py + dy, 1, ny - 3); i2, j2 = px2.astype(int), py2.astype(int); u2, v2 = px2 - i2, py2 - j2
            h1 = h[j2, i2] * (1 - u2) * (1 - v2) + h[j2, i2 + 1] * u2 * (1 - v2) + h[j2 + 1, i2] * (1 - u2) * v2 + h[j2 + 1, i2 + 1] * u2 * v2
            dh = h1 - h0; cap = np.maximum(-dh, .01) * sp * wa * 4
            dep = np.where(dh > 0, np.minimum(dh, sd), np.where(sd > cap, (sd - cap) * .3, 0)); er = np.where((dh <= 0) & (sd <= cap), np.minimum((cap - sd) * .3, -dh), 0) * k
            q = dep - er; sd = sd - dep + er
            acc = np.zeros(ny * nxx)
            for (oy, ox, w) in ((0, 0, (1 - u) * (1 - v)), (0, 1, u * (1 - v)), (1, 0, (1 - u) * v), (1, 1, u * v)): acc += np.bincount((j + oy) * nxx + i + ox, q * w, ny * nxx)
            h += np.clip(acc, -.06, .05).reshape(ny, nxx)
            sp = np.sqrt(np.maximum(sp * sp - dh * 4, .01)); wa = wa * .97; px, py = px2, py2
    return h * STEP
def blur(h):
    p = np.pad(h, 1, mode='edge'); return (p[1:-1, 1:-1] * 4 + (p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) * 2 + p[:-2, :-2] + p[:-2, 2:] + p[2:, :-2] + p[2:, 2:]) / 16
t = time.time(); H = erode(H, 900000 if QUICK else 3600000); H = H * .55 + blur(H) * .45; print('eroded', time.time() - t, H.max())
# erosion fills the valley with snow; bring its floor back to zero, then comb the wind into the flat snow
fl = np.array([H[i][np.abs(xs - cx(ls[i])) < 7].mean() for i in range(nl)]); k500 = int((515 + OFF) / STEP); fl[k500:] = fl[k500]
ker = np.ones(int(41 / STEP) | 1); fl = np.convolve(np.pad(fl, len(ker) // 2, mode='edge'), ker / len(ker), 'valid'); H = H - fl[:, None]
gy, gx = np.gradient(H, STEP); calm = 1 - smooth(.15, .6, np.hypot(gx, gy)); wv = X / 1.0 + 3.5 * noise(X / 14, D / 14)
H = H + calm * (.30 * (1 - np.abs(noise(wv / 4.2, D / 13 + 2))) + .10 * (1 - np.abs(noise(wv / 1.7 + 8, D / 5.5))) - .3)
np.save(os.path.join(OUT, 'height.npy'), H.astype(np.float32))
near = np.where((np.abs(X - cx(D)) < 25) & (np.abs(D - 590) < 30), H, -1); r_, c_ = np.unravel_index(np.argmax(near), H.shape)
print('SUMMIT', X[r_, c_], H[r_, c_], -D[r_, c_])
import json; json.dump({'SUMMIT': {'x': round(float(X[r_, c_]), 3), 'y': round(float(H[r_, c_]), 3), 'z': round(float(-D[r_, c_]), 3)}}, open(os.path.join(OUT, 'world.json'), 'w'))


# ---- maps, one pixel every 25 cm. Crags and rock layers too fine for the mesh go into these
def up(a):
    for ax in (0, 1):
        a = np.moveaxis(a, ax, 0); p = np.pad(a, [(1, 2)] + [(0, 0)] * (a.ndim - 1), mode='edge'); mid = (-p[:-3] + 9 * p[1:-2] + 9 * p[2:-1] - p[3:]) / 16
        o = np.empty((a.shape[0] * 2,) + a.shape[1:]); o[0::2] = a; o[1::2] = mid; a = np.moveaxis(o, 0, ax)
    return a
Q = STEP / 2; F = up(H); X2, D2 = np.meshgrid(-W / 2 + np.arange(F.shape[1]) * Q, -OFF + np.arange(F.shape[0]) * Q)
gy, gx = np.gradient(F, Q); steep = smooth(.55, 1.15, np.hypot(gx, gy)); bend = 1.6 * noise(X2 / 11, D2 / 11)
F = F + steep * (1.5 * (ridged(X2 / 7.5 + bend * .3, D2 / 7.5, 4) - .55) + .42 * np.abs(np.modf((F + bend * 1.4) / 2.3)[0] * 2 - 1))
gy, gx = np.gradient(F, Q); nz = 1 / np.sqrt(gx * gx + gy * gy + 1); save('land_nx', -gx * nz * .5 + .5); save('land_nz', gy * nz * .5 + .5)    # web axes: z is minus D
def at(a, dx, dd):
    iy = np.clip(np.arange(a.shape[0]) + int(round(dd / Q)), 0, a.shape[0] - 1); ix = np.clip(np.arange(a.shape[1]) + int(round(dx / Q)), 0, a.shape[1] - 1); return a[iy][:, ix]
sun = np.ones_like(F); dist = .5
while dist < 150:
    sun = np.minimum(sun, (F + dist * .70 - at(F, -dist * .903, -dist * .429)) / (dist * .075) + .35); dist *= 1.07
save('land_sun', smooth(0, 1, sun))
ao = np.zeros_like(F)
for k in range(12):
    a = k / 12 * 2 * math.pi; hz = np.zeros_like(F)
    for r in (.5, 1, 2, 4, 7, 12, 20, 34): hz = np.maximum(hz, (at(F, math.cos(a) * r, math.sin(a) * r) - F) / r)
    ao += 1 - hz / np.sqrt(1 + hz * hz)
save('land_ao', ao / 12)

print('maps done')

bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; col = sc.collection
def gridmesh(name, V, ny, nxx):
    me = bpy.data.meshes.new(name); me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    i = np.arange((ny - 1) * (nxx - 1)); j, k = i // (nxx - 1), i % (nxx - 1); a = j * nxx + k; q = np.stack([a, a + 1, a + nxx + 1, a + nxx], 1).astype(np.int32)
    me.loops.add(q.size); me.loops.foreach_set('vertex_index', q.ravel()); me.polygons.add(len(q)); me.polygons.foreach_set('loop_start', np.arange(0, q.size, 4, dtype=np.int32))
    me.update(calc_edges=True); me.validate(); me.polygons.foreach_set('use_smooth', np.ones(len(q), bool)); o = bpy.data.objects.new(name, me); col.objects.link(o); return o
hi = gridmesh('hi', np.stack([X.ravel(), D.ravel(), H.ravel()], 1), nl, nx)

dm = hi.modifiers.new('d', 'DECIMATE'); dm.ratio = (90000 if not QUICK else 60000) / (len(hi.data.polygons) * 2); hi.name = 'Terrain'
bpy.context.view_layer.objects.active = hi; hi.select_set(True); bpy.ops.object.modifier_apply(modifier='d'); print('low tris', len(hi.data.polygons))
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'terrain.glb'), export_format='GLB', use_selection=True, export_yup=True, export_normals=False, export_materials='NONE', export_apply=True)
