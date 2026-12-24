"""Builds the Arctic valley Bodi flies through: height field, erosion, snow and rock, sunlight baked in.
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

bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; col = sc.collection
def gridmesh(name, V, ny, nxx):
    me = bpy.data.meshes.new(name); me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    i = np.arange((ny - 1) * (nxx - 1)); j, k = i // (nxx - 1), i % (nxx - 1); a = j * nxx + k; q = np.stack([a, a + 1, a + nxx + 1, a + nxx], 1).astype(np.int32)
    me.loops.add(q.size); me.loops.foreach_set('vertex_index', q.ravel()); me.polygons.add(len(q)); me.polygons.foreach_set('loop_start', np.arange(0, q.size, 4, dtype=np.int32))
    me.update(calc_edges=True); me.validate(); me.polygons.foreach_set('use_smooth', np.ones(len(q), bool)); o = bpy.data.objects.new(name, me); col.objects.link(o); return o
hi = gridmesh('hi', np.stack([X.ravel(), D.ravel(), H.ravel()], 1), nl, nx)

# snow lies on anything not too steep; steep faces show pale slate
m = bpy.data.materials.new('snow'); m.use_nodes = True; N = m.node_tree.nodes; K = m.node_tree.links; N.clear()
out = N.new('ShaderNodeOutputMaterial'); bs = N.new('ShaderNodeBsdfDiffuse'); K.new(bs.outputs[0], out.inputs[0])
geo = N.new('ShaderNodeNewGeometry'); sep = N.new('ShaderNodeSeparateXYZ'); K.new(geo.outputs['Normal'], sep.inputs[0])
tc = N.new('ShaderNodeTexCoord'); no = N.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = .35; no.inputs['Detail'].default_value = 9; no.inputs['Roughness'].default_value = .62; K.new(tc.outputs['Object'], no.inputs['Vector'])
ad = N.new('ShaderNodeMath'); ad.operation = 'MULTIPLY_ADD'; K.new(no.outputs[0], ad.inputs[0]); ad.inputs[1].default_value = .42; K.new(sep.outputs['Z'], ad.inputs[2])
rp = N.new('ShaderNodeValToRGB'); K.new(ad.outputs[0], rp.inputs[0]); e = rp.color_ramp.elements
e[0].position = .70; e[0].color = (.20, .27, .385, 1); e[1].position = .80; e[1].color = (.86, .91, .97, 1); K.new(rp.outputs[0], bs.inputs[0])
bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .35; bp.inputs['Distance'].default_value = .8; K.new(no.outputs[0], bp.inputs['Height'])
K.new(bp.outputs[0], bs.inputs['Normal']); hi.data.materials.append(m)

w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.46, .68, 1, 1); bg.inputs[1].default_value = .62
s = bpy.data.lights.new('s', 'SUN'); s.energy = 3.3; s.angle = .02; s.color = (1, .965, .92); so = bpy.data.objects.new('s', s); col.objects.link(so)
from mathutils import Vector
so.rotation_euler = Vector((-.80, -.38, .62)).to_track_quat('Z', 'Y').to_euler()    # from the left, a little behind the camera
sc.render.engine = 'CYCLES'; sc.cycles.samples = 24 if QUICK else 64; sc.cycles.max_bounces = 3
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices(); [setattr(d, 'use', True) for d in pr.devices]; sc.cycles.device = 'GPU'
except Exception as ex: print('cpu', ex)
sc.view_settings.view_transform = 'Standard'

lo = hi.copy(); lo.data = hi.data.copy(); lo.name = 'Terrain'; col.objects.link(lo); lo.data.materials.clear()
dm = lo.modifiers.new('d', 'DECIMATE'); dm.ratio = (90000 if not QUICK else 60000) / (len(lo.data.polygons) * 2)
bpy.context.view_layer.objects.active = lo; bpy.ops.object.select_all(action='DESELECT'); lo.select_set(True); bpy.ops.object.modifier_apply(modifier='d'); print('low tris', len(lo.data.polygons))
PADD, T, RES = 8., L / 3, (1024 if QUICK else 2048); imgs = []
for t_ in range(3):
    mt = bpy.data.materials.new('T%d' % t_); mt.use_nodes = True; im = bpy.data.images.new('terrain%d' % t_, RES, RES); tn = mt.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = im; mt.node_tree.nodes.active = tn; lo.data.materials.append(mt); imgs.append(im)
uv = lo.data.uv_layers.new(name='UVMap'); me = lo.data
for p in me.polygons:
    t_ = min(2, max(0, int((p.center.y + OFF) // T))); p.material_index = t_; p.use_smooth = True
    for li in p.loop_indices:
        c = me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv = ((c.x + 120) / 240, (c.y + OFF - t_ * T + PADD) / (T + 2 * PADD))
hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo; sc.render.bake.use_selected_to_active = True; sc.render.bake.cage_extrusion = 3; sc.render.bake.margin = 8
t = time.time(); bpy.ops.object.bake(type='COMBINED', use_selected_to_active=True, cage_extrusion=3, margin=8); print('baked', time.time() - t)
for im in imgs: im.filepath_raw = os.path.join(OUT, im.name + '.png'); im.file_format = 'PNG'; im.save()
for mt in lo.data.materials: mt.node_tree.nodes.clear()
bpy.ops.object.select_all(action='DESELECT'); lo.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'terrain.glb'), export_format='GLB', use_selection=True, export_yup=True, export_normals=False, export_materials='EXPORT', export_apply=True)

# ---- the far range, as a half panorama with a clear sky
hi.hide_render = lo.hide_render = True
na, nr = (1500, 90) if QUICK else (3600, 220); A = np.linspace(-math.pi * .52, math.pi * .52, na); R = np.linspace(300, 560, nr); AA, RR = np.meshgrid(A, R); PX, PY = RR * np.sin(AA), RR * np.cos(AA)
hh = ridged(PX / 105 + 40, PY / 105 + 12) * 135 * np.sin(np.clip((RR - 300) / 260, 0, 1) * math.pi) ** .8 * (.75 + .5 * noise(PX / 170, PY / 170 + 7)) - 6
far = gridmesh('far', np.stack([PX.ravel(), PY.ravel(), hh.ravel()], 1), nr, na); far.data.materials.append(m)
cam = bpy.data.cameras.new('c'); cam.type = 'PANO'; co = bpy.data.objects.new('c', cam); col.objects.link(co); co.location = (0, 0, 4); co.rotation_euler = (math.pi / 2, 0, 0); sc.camera = co; cam.clip_end = 5000
tgt = cam if hasattr(cam, 'panorama_type') else cam.cycles
tgt.panorama_type = 'EQUIRECTANGULAR'; tgt.latitude_min = math.radians(-2); tgt.latitude_max = math.radians(22); tgt.longitude_min = -math.pi / 2; tgt.longitude_max = math.pi / 2
sc.render.resolution_x = 1024 if QUICK else 4096; sc.render.resolution_y = int(sc.render.resolution_x * 24 / 180); sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'; sc.render.filepath = os.path.join(OUT, 'far.png'); bpy.ops.render.render(write_still=True)
