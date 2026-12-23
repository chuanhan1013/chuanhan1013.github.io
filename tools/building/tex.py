"""Scanned materials (Poly Haven, CC0) and furniture for the sets."""
import bpy, os, json, math
import numpy as np
from mathutils import Matrix, Vector
PH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', 'ph', '')
_t = {}
def f(n, kind):
    for e in ('jpg', 'png'):
        p = f'{PH}t/{n}_{kind}.{e}'
        if os.path.exists(p): return p
def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]
def tmat(name, size=1., color=None, tint=0., rough=1., bump=1., metal=0., sheen=0.):
    """Material `name`, one repeat every `size` metres. With `color`, the scan only shades the paint."""
    key = (name, size, color, tint, rough, bump, metal)
    if key in _t: return _t[key]
    m = bpy.data.materials.new('t_' + name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; N, L = nt.nodes.new, nt.links.new
    uv = N('ShaderNodeUVMap'); uv.uv_map = 'tex'; mp = N('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / size,) * 3; L(uv.outputs[0], mp.inputs[0])
    def img(kind, data):
        i = N('ShaderNodeTexImage'); i.image = bpy.data.images.load(f(name, kind), check_existing=True); i.image.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; L(mp.outputs[0], i.inputs[0]); return i
    d = img('diff', False)
    if color:
        im = d.image; px = np.empty(len(im.pixels), 'f4'); im.pixels.foreach_get(px); avg = (px.reshape(-1, 4)[::97, :3] ** 2.2).mean(0) + 1e-3; c = lin(color)
        mx = N('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs['Factor'].default_value = 1
        bw = N('ShaderNodeMix'); bw.data_type = 'RGBA'; bw.inputs['Factor'].default_value = 1 - tint; g = N('ShaderNodeRGBToBW'); L(d.outputs[0], g.inputs[0]); L(d.outputs[0], bw.inputs['A']); L(g.outputs[0], bw.inputs['B'])
        lum = float(avg @ [.2126, .7152, .0722]); k = [c[i] / (lum if tint < .5 else avg[i]) for i in range(3)]
        L(bw.outputs['Result'], mx.inputs['A']); mx.inputs['B'].default_value = (*k, 1); mx.clamp_factor = False; L(mx.outputs['Result'], b.inputs['Base Color'])
    else: L(d.outputs[0], b.inputs['Base Color'])
    r = img('rough', True); mr = N('ShaderNodeMath'); mr.operation = 'MULTIPLY'; mr.inputs[1].default_value = rough; mr.use_clamp = True; L(r.outputs[0], mr.inputs[0]); L(mr.outputs[0], b.inputs['Roughness'])
    n = img('nor', True); nm = N('ShaderNodeNormalMap'); nm.uv_map = 'tex'; nm.inputs['Strength'].default_value = bump; L(n.outputs[0], nm.inputs['Color']); L(nm.outputs[0], b.inputs['Normal'])
    b.inputs['Metallic'].default_value = metal
    if sheen: b.inputs['Sheen Weight'].default_value = sheen
    if color: col = c
    else: im = d.image; px = np.empty(len(im.pixels), 'f4'); im.pixels.foreach_get(px); q = px.reshape(-1, 4)[::97, :3]; col = [float(x) for x in np.where(q <= .04045, q / 12.92, ((q + .055) / 1.055) ** 2.4).mean(0)]
    m['tex'], m['col'], m['rough'], m['metal'], m['glow'], m['size'], m['bump'] = name, col, rough, metal, 0., size, bump
    _t[key] = m; return m
def boxuv(me, scale=1.):
    """Box projection in metres, stored as the UV map 'tex'."""
    uv = me.uv_layers.new(name='tex') if 'tex' not in me.uv_layers else me.uv_layers['tex']
    nl = len(me.loops); vi = np.empty(nl, int); me.loops.foreach_get('vertex_index', vi); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)[vi] * scale
    n = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('normal', n); lt = np.empty(len(me.polygons), int); me.polygons.foreach_get('loop_total', lt); n = np.repeat(np.abs(n.reshape(-1, 3)), lt, axis=0); ax = n.argmax(1)
    out = np.where((ax == 0)[:, None], co[:, [1, 2]], np.where((ax == 1)[:, None], co[:, [0, 2]], co[:, [0, 1]])); uv.uv.foreach_set('vector', out.ravel())
_p = {}
def prop(G, name, at, yaw=0., scale=1., faces=6000, only=None, tilt=(0, 0)):
    """Places a Poly Haven model, reduced to about `faces` triangles."""
    if name not in _p:
        before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{PH}m/{name}/{name}.gltf'); new = [o for o in bpy.data.objects if o not in before]
        bpy.context.view_layer.update(); parts = []
        ms = [o for o in new if o.type == 'MESH' and (not only or any(s in o.name for s in only))]; tot = sum(len(o.data.polygons) for o in ms)
        for o in ms:
            if tot > faces:
                d = o.modifiers.new('d', 'DECIMATE'); d.ratio = faces / tot
            me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(o.matrix_world); parts.append(me)
        for o in new: bpy.data.objects.remove(o)
        for me in parts:
            for mt in me.materials:
                if 'tex' in mt: continue
                b = mt.node_tree.nodes.get('Principled BSDF'); low = mt.name.lower(); glass = b.inputs['Transmission Weight'].default_value > .3 or 'glass' in low and 'ceiling' not in low; lit = 'globe' in low or low.endswith('_light')
                mt['tex'], mt['col'], mt['rough'], mt['metal'], mt['glow'], mt['size'] = ('skip' if glass else f'{name}/{mt.name.split(".")[0]}'), [1., 1., 1.], 1., 0., (2.5 if lit else 0.), 1.
                if lit: b.inputs['Emission Color'].default_value = (1, .86, .68, 1); b.inputs['Emission Strength'].default_value = 2.5
        _p[name] = parts
    from kit import Euler
    M = Matrix.Translation(at) @ Euler((*tilt, yaw)) @ Matrix.Scale(scale, 4); out = []
    for me in _p[name]:
        o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); o.matrix_world = G.M @ M; o['node'] = G.node; o['prop'] = name; G.objs.append(o); out.append(o)
    return out
