"""Pictures on flat quads: decal(S_or_M, image_path, centre, size) faces the visitor; `rot` turns it like any box."""
import os
from kit import *
DECALS = {}
def decal(G, path, c, size, rot=(0, 0, 0), rough=.8, glow=0., name=None):
    """`size` = (width, height) in the set's metres. The picture fills the quad (UV 0..1 in the UV map 'tex')."""
    key = 'decal/' + (name or os.path.splitext(os.path.basename(path))[0]); m = DECALS.get(key)
    try: m and m.name
    except ReferenceError: m = None
    if not m:
        m = bpy.data.materials.new(key); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; N, L = nt.nodes.new, nt.links.new
        uv = N('ShaderNodeUVMap'); uv.uv_map = 'tex'; i = N('ShaderNodeTexImage'); i.image = bpy.data.images.load(path, check_existing=True); i.extension = 'CLIP'
        L(uv.outputs[0], i.inputs[0]); L(i.outputs['Color'], b.inputs['Base Color']); L(i.outputs['Alpha'], b.inputs['Alpha']); b.inputs['Roughness'].default_value = rough
        if glow: L(i.outputs['Color'], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = glow
        m['tex'], m['col'], m['rough'], m['metal'], m['glow'], m['size'], m['path'] = key, [1., 1., 1.], rough, 0., glow, 1., path; DECALS[key] = m
    me = bpy.data.meshes.new(key); w, h = size[0] / 2, size[1] / 2; me.from_pydata([(-w, 0, -h), (w, 0, -h), (w, 0, h), (-w, 0, h)], [], [(0, 1, 2, 3)]); me.update()
    me.uv_layers.new(name='tex').uv.foreach_set('vector', [0, 0, 1, 0, 1, 1, 0, 1]); o = G.add(me, m, Matrix.Translation(c) @ Euler(rot)); o['decal'] = key; return o
