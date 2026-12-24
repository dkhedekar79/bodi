"""One soft bank of cloud, rendered as a volume on a clear background.   blender -b -P film/blender/cloud.py -- <out.png>"""
import bpy, sys
from mathutils import Vector
out = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.scale = (10, 4, 4); m = bpy.data.materials.new('c'); m.use_nodes = True; N = m.node_tree.nodes; K = m.node_tree.links; N.clear(); o.data.materials.append(m)
O = N.new('ShaderNodeOutputMaterial'); V = N.new('ShaderNodeVolumePrincipled'); K.new(V.outputs[0], O.inputs['Volume']); V.inputs['Color'].default_value = (.97, .985, 1, 1); V.inputs['Anisotropy'].default_value = .25
T = N.new('ShaderNodeTexCoord')
def math_(op, a, b, clamp=False):
    n = N.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
    for i, x in enumerate((a, b)):
        if x is None: continue
        if hasattr(x, 'links'): K.new(x, n.inputs[i])
        else: n.inputs[i].default_value = x
    return n.outputs[0]
S = N.new('ShaderNodeSeparateXYZ'); K.new(T.outputs['Object'], S.inputs[0])
ns = N.new('ShaderNodeTexNoise'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (5.2, 2.1, 2.3); mp.inputs['Location'].default_value = (3.3, 1, 7); K.new(T.outputs['Object'], mp.inputs[0]); K.new(mp.outputs[0], ns.inputs['Vector']); ns.inputs['Scale'].default_value = 1.05; ns.inputs['Detail'].default_value = 10; ns.inputs['Roughness'].default_value = .6
x2 = math_('POWER', math_('ABSOLUTE', math_('MULTIPLY', S.outputs[0], 2.05), None), 2.2); y2 = math_('POWER', math_('ABSOLUTE', math_('MULTIPLY', S.outputs[1], 2.1), None), 2)
zz = math_('ADD', S.outputs[2], .16); z2 = math_('MULTIPLY', math_('POWER', math_('ABSOLUTE', zz, None), 2), 9.5)
shape = math_('SUBTRACT', 1, math_('ADD', math_('ADD', x2, y2), z2)); d = math_('ADD', math_('MULTIPLY', shape, .5), math_('MULTIPLY', math_('SUBTRACT', ns.outputs[0], .62), 2.3))
K.new(math_('MULTIPLY', math_('MAXIMUM', d, 0), 9), V.inputs['Density'])
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.74, .86, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .95
s = bpy.data.lights.new('s', 'SUN'); s.energy = 4.6; so = bpy.data.objects.new('s', s); sc.collection.objects.link(so); so.rotation_euler = Vector((-.6, -.55, .8)).to_track_quat('Z', 'Y').to_euler()
c = bpy.data.cameras.new('c'); c.type = 'ORTHO'; c.ortho_scale = 10; co = bpy.data.objects.new('c', c); co.location = (0, -20, 0); co.rotation_euler = (1.5708, 0, 0); sc.collection.objects.link(co); sc.camera = co
sc.render.engine = 'CYCLES'; sc.cycles.samples = 128; sc.cycles.volume_bounces = 6; sc.cycles.max_bounces = 8; sc.cycles.use_denoising = True; sc.render.resolution_x = 1024; sc.render.resolution_y = 512; sc.render.film_transparent = True; sc.render.image_settings.color_mode = 'RGBA'; sc.view_settings.view_transform = 'Standard'
try:
    pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'METAL'; pr.get_devices(); [setattr(d_, 'use', True) for d_ in pr.devices]; sc.cycles.device = 'GPU'
except Exception as ex: print('cpu', ex)
sc.render.filepath = out; bpy.ops.render.render(write_still=True)
