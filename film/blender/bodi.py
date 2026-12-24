"""Builds Bodi, the penguin, as a clean 3D model with separate moving parts.
   blender -b -P film/blender/bodi.py -- <out.glb> [preview.png]
Blender axes: z up, Bodi faces -y. He is 2 units tall with his feet at z = 0."""
import bpy, math, sys
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
col = bpy.context.scene.collection

def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c] + [1]
def mat(name, hexc, rough, metal=0, emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(hexc); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = srgb(hexc); b.inputs['Emission Strength'].default_value = emit
    return m
NAVY = mat('navy', '141B33', .62); FACE = mat('face', '0D1226', .58); CREAM = mat('cream', 'F6DCC0', .7)
EYE = mat('eye', 'FFF0DC', .4, 0, .55); ORANGE = mat('orange', 'F19A3E', .5)
BLUE = mat('blue', '4F8FE0', .34); DEEP = mat('deep', '27427F', .42); PAD = mat('pad', '161D38', .8)

def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None); col.objects.link(o); o.location = loc
    if parent: o.parent = parent
    return o
def mesh(name, verts, faces, m, parent=None, origin=(0, 0, 0)):
    """verts are in model space; origin is the pivot, in model space."""
    me = bpy.data.meshes.new(name); O = Vector(origin)
    me.from_pydata([Vector(v) - O for v in verts], [], faces); me.materials.append(m)
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    pw = Vector((0, 0, 0)); q = parent
    while q: pw += q.location; q = q.parent
    if name[:-1] in ('Eye', 'Happy', 'Wing', 'Foot'):      # moving parts hang off their own pivot
        piv = bpy.data.objects.new(name, None); col.objects.link(piv); piv.location = O - pw; piv.parent = parent; o.name = name + 'Mesh'; o.parent = piv; piv.name = name
    else: o.location = O - pw; o.parent = parent
    return o
def fix(o):
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(False)
    return o
def grid(fn, nu, nv, wrap=True):
    v = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu)]
    f = [(j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i) for j in range(nv) for i in range(nu)]
    return v, f

# ---- body: a pear, turned like a vase
PROFILE = [(0.03, .0), (.035, .3), (.09, .455), (.2, .535), (.36, .575), (.52, .57), (.68, .535), (.84, .485), (.98, .44), (1.1, .4), (1.2, .33), (1.28, .2), (1.32, 0)]
DEPTH = .9
def radius(z):
    P = PROFILE
    if z <= P[0][0]: return 0
    for i in range(len(P) - 1):
        z0, r0 = P[i]; z1, r1 = P[i + 1]
        if z <= z1:
            t = (z - z0) / (z1 - z0)
            m0 = (r1 - P[i - 1][1]) / (z1 - P[i - 1][0]) if i else (r1 - r0) / (z1 - z0) * 1.6
            m1 = (P[i + 2][1] - r0) / (P[i + 2][0] - z0) if i + 2 < len(P) else (r1 - r0) / (z1 - z0) * 1.6
            h = z1 - z0
            return max(0, (2*t**3 - 3*t**2 + 1)*r0 + (t**3 - 2*t**2 + t)*h*m0 + (-2*t**3 + 3*t**2)*r1 + (t**3 - t**2)*h*m1)
    return 0
root = empty('Bodi', (0, 0, 0)); torso = empty('Torso', (0, 0, .1), root)
Z0, Z1 = PROFILE[0][0], PROFILE[-1][0]
def bodyp(u, v):
    z = Z0 + (Z1 - Z0) * (.5 - .5 * math.cos(math.pi * v)); a = u * 2 * math.pi; r = max(radius(z), .0005)
    back = 1 + .05 * max(0, math.sin(a)) * math.exp(-((z - .35) / .3) ** 2)
    return (r * math.cos(a), r * math.sin(a) * DEPTH * back, z)
fix(mesh('Body', *grid(bodyp, 56, 40), NAVY, torso))
def bodyfront(x, z):
    r = radius(z); return -DEPTH * math.sqrt(max(0, r * r - x * x))

def patch(name, outline, front, m, parent, puff, origin, rings=14, seg=64):
    """A soft raised patch that hugs a curved surface. outline(a) -> (x, z), centre from origin."""
    cx, cz = origin[0], origin[2]; v = [(cx, front(cx, cz) - puff, cz)]; f = []
    for k in range(1, rings + 1):
        t = 1 - (1 - k / rings) ** 1.7
        for i in range(seg):
            ox, oz = outline(i / seg * 2 * math.pi); x = cx + (ox - cx) * t; z = cz + (oz - cz) * t
            e = max(0, 1 - t ** 9) ** .5
            v.append((x, front(x, z) - puff * e + .012 * (1 - e), z))
    for i in range(seg): f.append((0, 1 + i, 1 + (i + 1) % seg))
    for k in range(rings - 1):
        a = 1 + k * seg; b = a + seg
        for i in range(seg): f.append((a + i, b + i, b + (i + 1) % seg, a + (i + 1) % seg))
    return fix(mesh(name, v, f, m, parent, origin))
def belly(a):
    c, s = math.cos(a), math.sin(a); n = 3.6
    k = (abs(c) ** n + abs(s) ** n) ** (-1 / n); x, z = c * k, s * k
    zz = .585 + z * .475
    return (x * (.425 - .05 * max(0, z) - .0 * z), zz + (.035 * (1 - x * x) if z > 0 else 0))
patch('Belly', belly, bodyfront, CREAM, torso, .018, (0, 0, .58))
# tail
def tail(u, v):
    a = u * 2 * math.pi; p = v * math.pi; r = max(math.sin(p), .001)
    return (.1 * r * math.cos(a), .5 + .14 * math.cos(p) * 1.0, .2 + .07 * r * math.sin(a) + .05 * math.cos(p))
fix(mesh('Tail', *grid(tail, 20, 12), NAVY, torso))

# ---- head
HC = (0, -.01, 1.345); HR = (.55, .515, .485)
head = empty('Head', (0, 0, .95), torso)   # pivot at the neck, z = 1.05
def headp(u, v):
    a = u * 2 * math.pi; p = v * math.pi; r = max(math.sin(p), .0008); zz = -math.cos(p)
    w = 1 + .035 * max(0, -zz)     # slightly fuller cheeks
    return (HC[0] + HR[0] * r * math.cos(a) * w, HC[1] + HR[1] * r * math.sin(a) * w, HC[2] + HR[2] * zz)
fix(mesh('Skull', *grid(headp, 56, 36), FACE, head))
def headfront(x, z):
    q = 1 - (x / HR[0]) ** 2 - ((z - HC[2]) / HR[2]) ** 2
    return HC[1] - HR[1] * math.sqrt(max(0, q)) * (1 + .035 * max(0, -(z - HC[2]) / HR[2]))
def capsule(cx, cz, w, h):
    def f(a):
        # walk round the outline at an even pace: two straight sides, two half circles
        st = 2 * (h - w); arc_ = math.pi * w; d = (a / (2 * math.pi) * (2 * st + 2 * arc_) + st / 2) % (2 * st + 2 * arc_)
        if d < st: return (cx + w, cz - st / 2 + d)
        d -= st
        if d < arc_: t = d / w; return (cx + w * math.cos(t), cz + st / 2 + w * math.sin(t))
        d -= arc_
        if d < st: return (cx - w, cz + st / 2 - d)
        t = (d - st) / w; return (cx - w * math.cos(t), cz - st / 2 - w * math.sin(t))
    return f
for s, n in ((-1, 'R'), (1, 'L')):
    cx = s * .19; cz = 1.355
    patch('Eye' + n, capsule(cx, cz, .058, .16), headfront, EYE, head, .014, (cx, 0, cz), 8, 48)
    # smiling eye: a bent tube
    pts = [(cx + .1 * math.cos(t), cz - .035 + .1 * math.sin(t)) for t in [math.pi * k / 16 for k in range(17)]]
    v = []; f = []; N = 12
    for k, (x, z) in enumerate(pts):
        t = math.pi * k / 16; rad = .029 * (1 if 0 < k < 16 else .6)
        for j in range(N):
            b = 2 * math.pi * j / N; o = rad * math.cos(b)
            X, Z = x + o * math.cos(t), z + o * math.sin(t); v.append((X, headfront(X, Z) - .55 * rad * math.sin(b) - .004, Z))
    for k in range(16):
        for j in range(N): f.append((k * N + j, k * N + (j + 1) % N, (k + 1) * N + (j + 1) % N, (k + 1) * N + j))
    f += [tuple(range(N)), tuple(range(16 * N, 17 * N))]
    fix(mesh('Happy' + n, v, f, EYE, head, (cx, 0, cz)))
# beak: a soft little diamond
bz = 1.155; by = headfront(0, bz)
def beak(u, v):
    a = u * 2 * math.pi; p = v * math.pi / 2; r = math.cos(p) ** .8 if v < 1 else .0005; c, s = math.cos(a), math.sin(a)
    k = 1 / (abs(c) ** 1.35 + abs(s) ** 1.35) ** (1 / 1.35)
    return (.085 * r * c * k, by + .03 - .135 * math.sin(p), bz + .058 * r * s * k - .012 * math.sin(p))
fix(mesh('Beak', *grid(beak, 28, 10), ORANGE, head, (0, by, bz)))

# ---- headphones
hp = empty('Phones', (0, 0, .28), head)
BR, BZ = .655, 1.315
def band(u, v):
    t = math.pi * (.0 + 1.0 * v); a = u * 2 * math.pi; n = 3.2; c, s = math.cos(a), math.sin(a)
    k = (abs(c) ** n + abs(s) ** n) ** (-1 / n); rr = BR + .034 * c * k
    return (rr * math.cos(t), -.01 + .095 * s * k * (.8 + .2 * math.sin(t)), BZ + rr * 1.02 * math.sin(t))
fix(mesh('Band', *grid(band, 24, 48), DEEP, hp))
def band2(u, v):
    t = math.pi * (.16 + .68 * v); a = u * 2 * math.pi; n = 3.2; c, s = math.cos(a), math.sin(a)
    k = (abs(c) ** n + abs(s) ** n) ** (-1 / n) * min(1, (v * 24) ** .5, ((1 - v) * 24) ** .5) + .001; rr = BR + .03 + .016 * c * k
    return (rr * math.cos(t), -.01 + .062 * s * k, BZ + rr * 1.02 * math.sin(t))
fix(mesh('Trim', *grid(band2, 20, 48), BLUE, hp))
def lathe_x(side, prof):
    def f(u, v):
        i = min(int(v * (len(prof) - 1) + 1e-6), len(prof) - 1); x, r = prof[i]; a = u * 2 * math.pi
        return (side * x, -.01 + max(r, .0005) * math.cos(a), 1.3 + max(r, .0005) * 1.06 * math.sin(a))
    return grid(f, 48, len(prof) - 1)
def rounded(x0, x1, r, b, cap=True):
    P = [(x0, 0), (x0, r - b)] + [(x0 + b - b * math.cos(t), r - b + b * math.sin(t)) for t in [math.pi / 2 * k / 5 for k in range(1, 6)]]
    P += [(x1 - b + b * math.sin(t), r - b + b * math.cos(t)) for t in [math.pi / 2 * k / 5 for k in range(0, 6)]] + [(x1, (r - b) * .5), (x1, 0)]
    return P
for s, n in ((-1, 'R'), (1, 'L')):
    fix(mesh('Pad' + n, *lathe_x(s, rounded(.47, .6, .25, .05)), PAD, hp))
    fix(mesh('Cup' + n, *lathe_x(s, rounded(.575, .72, .285, .045)), DEEP, hp))
    fix(mesh('Disc' + n, *lathe_x(s, rounded(.66, .765, .215, .035)), BLUE, hp))

# ---- flippers, pivot at the shoulder
for s, n in ((-1, 'R'), (1, 'L')):
    P0 = Vector((s * .43, .0, .98)); L = .74
    def wing(u, v):
        a = u * 2 * math.pi; t = v; w = .165 * math.sin(math.pi * min(1, (t * .93 + .07)) ** .8) ** .62 if 0 < t < 1 else .001
        w *= 1 - .12 * t; th = .062 * (math.sin(math.pi * (t * .9 + .1)) ** .5 if t < 1 else .02) + .0005
        d = t * L; out = .2 * math.sin(t * 1.9) + .03
        return (P0.x + s * (out + th * math.cos(a)), P0.y + w * math.sin(a) + .02 * t, P0.z + .05 - d * .95)
    fix(mesh('Wing' + n, *grid(wing, 28, 28), NAVY, torso, P0))
# ---- feet, pivot at the ankle
for s, n in ((-1, 'R'), (1, 'L')):
    c = Vector((s * .245, -.2, .0))
    def foot(u, v):
        a = u * 2 * math.pi; p = v * math.pi; r = max(math.sin(p), .001); z = -math.cos(p)
        x, y = .2 * r * math.cos(a), .27 * r * math.sin(a)
        toe = 1 + (.05 * math.cos(3 * math.atan2(x, -y)) if y < 0 else 0)
        return (c.x + x * toe + s * .02, c.y + y * toe - .06, max(.0, .075 + .115 * z))
    fix(mesh('Foot' + n, *grid(foot, 36, 16), ORANGE, root, (s * .2, -.05, .1)))

for o in col.objects: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=args[0], export_format='GLB', export_yup=True, export_apply=True, export_materials='EXPORT')
print('tris', sum(len(o.data.loop_triangles) or sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == 'MESH'))
if len(args) > 1:
    sc = bpy.context.scene
    for n in ('HappyLMesh', 'HappyRMesh'): bpy.data.objects[n].hide_render = True
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.render.resolution_x = 1500; sc.render.resolution_y = 640
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.8, .88, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .9
    l = bpy.data.lights.new('s', 'SUN'); l.energy = 3; l.angle = .3; lo = bpy.data.objects.new('s', l); lo.rotation_euler = (.8, -.5, .2); col.objects.link(lo)
    sc.view_settings.view_transform = 'Standard'
    # four views by copying the parts
    src = [o for o in col.objects if o.type in ('MESH', 'EMPTY')]
    for i, ang in enumerate((-35, -90, 180)):
        mp = {o: o.copy() for o in src}
        for o, c in mp.items(): col.objects.link(c); c.parent = mp.get(o.parent)
        mp[root].location.x = 1.9 * (i + 1); mp[root].rotation_euler.z = math.radians(-ang)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); col.objects.link(cam); cam.location = (2.85, -14, 1.5); cam.rotation_euler = (math.radians(88), 0, 0); cam.data.lens = 62; sc.camera = cam
    sc.render.filepath = args[1]; bpy.ops.render.render(write_still=True)
