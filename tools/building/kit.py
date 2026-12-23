"""Building blocks for the section model: materials, primitives, robots posed with MuJoCo."""
import os, bpy, bmesh, math, mujoco, numpy as np
from mathutils import Matrix, Vector
C = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'work', '')
W, H, D = 3.48, 2.22, 2.6          # room interior
PX, PZ = 3.6, 2.6                  # module pitch
SLAB = PZ - H

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c]

_mats = {}
def mat(color, rough=.7, metal=0., emit=0., name=None, alpha=1.):
    key = (color if isinstance(color, str) else tuple(round(c, 3) for c in color), rough, metal, emit, alpha)
    if key in _mats: return _mats[key]
    m = bpy.data.materials.new(name or f'm{len(_mats)}')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    c = lin(color) if isinstance(color, str) else list(color)
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = emit
    if alpha < 1: b.inputs['Alpha'].default_value = alpha
    m['tex'], m['col'], m['rough'], m['metal'], m['glow'] = 'flat', c, rough, metal, emit
    _mats[key] = m
    return m

class Group:
    """Collects objects in a local frame; `at` moves the frame."""
    def __init__(self, name, origin=(0, 0, 0), size=(3.48, 2.36, 1)):
        self.name, self.size, self.M, self.objs = name, size, Matrix.Translation((origin[0], origin[1] + D * (1 - size[2]), origin[2])) @ Matrix.Scale(size[2], 4), []
        self.origin, self.node, self.nodes, self.robots, self.nobake = origin, '', {}, [], set()
    def at(self, name, pivot=(0, 0, 0), bake=True, **extra):
        """Objects added from here on belong to the movable part `name`."""
        self.node = name; self.nodes[name] = dict(pivot=pivot, **extra)
        if not bake: self.nobake.add(name)
        return self
    def add(self, me, m, M=Matrix(), smooth=None):
        if len(me.polygons) < 20000 and 'tex' not in me.uv_layers:
            from tex import boxuv; boxuv(me, self.size[2])
        o = bpy.data.objects.new(f'{self.name}.{len(self.objs)}', me)
        bpy.context.scene.collection.objects.link(o)
        me.materials.clear(); me.materials.append(m)
        o.matrix_world = self.M @ M
        if smooth is not None:
            me.shade_smooth() if smooth >= 180 else me.set_sharp_from_angle(angle=math.radians(smooth))
        o['node'] = self.node
        self.objs.append(o)
        return o
    def _bm(self, fn, m, M, bevel=0, seg=2, smooth=40):
        bm = bmesh.new(); fn(bm)
        if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, affect='EDGES', profile=.5)
        me = bpy.data.meshes.new(self.name); bm.to_mesh(me); bm.free()
        for p in me.polygons: p.use_smooth = True
        return self.add(me, m, M, smooth)
    def box(self, c, s, m, rot=(0, 0, 0), bevel=.012):
        """Centre, full size."""
        M = Matrix.Translation(c) @ Euler(rot)
        def f(bm):
            bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=s, verts=bm.verts)
        return self._bm(f, m, M, min(bevel, min(s) * .45))
    def cyl(self, c, r, h, m, rot=(0, 0, 0), seg=32, r2=None, bevel=0):
        M = Matrix.Translation(c) @ Euler(rot)
        return self._bm(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h), m, M, 0)
    def ball(self, c, r, m, s=(1, 1, 1), seg=24):
        def f(bm):
            bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r); bmesh.ops.scale(bm, vec=s, verts=bm.verts)
        return self._bm(f, m, Matrix.Translation(c), smooth=180)
    def rod(self, a, b, r, m, seg=12):
        a, b = Vector(a), Vector(b); d = b - a
        M = Matrix.Translation((a + b) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        return self._bm(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=d.length), m, M)
    def tube(self, pts, r, m, seg=8, closed=False):
        cu = bpy.data.curves.new(self.name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = max(1, seg // 4)
        sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1); sp.use_cyclic_u = closed
        for p, q in zip(sp.points, pts): p.co = (*q, 1)
        o = bpy.data.objects.new(self.name, cu); bpy.context.scene.collection.objects.link(o)
        me = bpy.data.meshes.new_from_object(o); bpy.data.objects.remove(o)
        for p in me.polygons: p.use_smooth = True
        return self.add(me, m)
    def ring(self, c, R, r, m, rot=(0, 0, 0), n=48):
        M = Matrix.Translation(c) @ Euler(rot)
        return self.tube([M @ Vector((R * math.cos(2 * math.pi * i / n), R * math.sin(2 * math.pi * i / n), 0)) for i in range(n)], r, m, closed=True)
    def poly(self, pts, depth, m, M=Matrix(), bevel=0):
        """Extrudes a 2D outline (x, z) by `depth` along +y."""
        def f(bm):
            face = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in pts])
            ex = bmesh.ops.extrude_face_region(bm, geom=[face])
            bmesh.ops.translate(bm, vec=(0, depth, 0), verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)])
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self._bm(f, m, M, bevel)
    def text(self, s, size, m, c, rot=(math.pi / 2, 0, 0), depth=.02, font=None, align='LEFT', spacing=1., bevel=0):
        cu = bpy.data.curves.new(self.name, 'FONT'); cu.body = s; cu.size = size; cu.extrude = depth; cu.align_x = align
        cu.space_character = spacing; cu.bevel_depth = bevel; cu.resolution_u = 6
        if font: cu.font = bpy.data.fonts.load(font, check_existing=True)
        o = bpy.data.objects.new(self.name, cu); bpy.context.scene.collection.objects.link(o)
        bpy.context.view_layer.update()
        me = bpy.data.meshes.new_from_object(o); w = o.dimensions.x; bpy.data.objects.remove(o)
        r = self.add(me, m, Matrix.Translation(c) @ Euler(rot)); r['w'] = w
        return r

def Euler(r):
    from mathutils import Euler as E
    return E(r).to_matrix().to_4x4()

# ---------------------------------------------------------------- robots
MODELS = {'g1': 'unitree_g1/g1_with_hands.xml', 'go2': 'unitree_go2/go2.xml', 'ur5e': 'universal_robots_ur5e/ur5e.xml', 'fr3': 'franka_fr3/fr3.xml'}
_cache = {}
def model(name):
    if name not in _cache:
        m = mujoco.MjModel.from_xml_path(C + 'men/' + MODELS[name]); _cache[name] = (m, {}, {})
    return _cache[name]

CURL = {'left_hand_thumb_1': .3, 'left_hand_thumb_2': .3, 'left_hand_middle': -.55, 'left_hand_index': -.55, 'right_hand_thumb_1': -.3, 'right_hand_thumb_2': -.3, 'right_hand_middle': .55, 'right_hand_index': .55}
def pose(name, q=None, base=None):
    if name == 'g1': q = {**CURL, **(q or {})}
    """qpos from the keyframe with joints overridden by name; `base` = (xyz, yaw) for floating robots."""
    m, _, _ = model(name); d = mujoco.MjData(m)
    if m.nkey: mujoco.mj_resetDataKeyframe(m, d, 0)
    for k, v in (q or {}).items():
        hits = [j for j in range(m.njnt) if k in m.joint(j).name]
        assert hits, k
        for j in hits:
            s = -1 if ('right' in m.joint(j).name and 'left' not in k and 'right' not in k and any(t in k for t in ('roll', 'yaw')) ) else 1
            d.qpos[m.jnt_qposadr[j]] = v * s
    return d.qpos.copy()

def geom_mesh(name, g, ratio):
    m, meshes, _ = model(name); mid = m.geom_dataid[g]
    if mid in meshes: return meshes[mid]
    va, vn, fa, fn = m.mesh_vertadr[mid], m.mesh_vertnum[mid], m.mesh_faceadr[mid], m.mesh_facenum[mid]
    me = bpy.data.meshes.new(f'{name}{mid}')
    me.from_pydata(m.mesh_vert[va:va + vn].tolist(), [], m.mesh_face[fa:fa + fn].tolist()); me.update()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(me); bm.free()
    if len(me.polygons) * ratio > 60 and ratio < 1:
        o = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(o)
        mod = o.modifiers.new('d', 'DECIMATE'); mod.ratio = max(ratio, 80 / len(me.polygons))
        dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        bpy.data.objects.remove(o); me = me2
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(35))
    meshes[mid] = me
    return me

def robot(G, name, q, at=(0, 0, 0), yaw=0., scale=1., ratio=.12, tint=None):
    m, _, _ = model(name); d = mujoco.MjData(m); d.qpos[:] = q; mujoco.mj_forward(m, d)
    G.node = f'robot{len(G.robots)}'; G.robots.append(dict(model=name, q=[round(float(v), 4) for v in q], at=list(at), yaw=yaw, scale=scale, ghost=bool(tint)))
    base = Matrix.Translation(at) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(scale, 4)
    lo = 9
    out = []
    for g in range(m.ngeom):
        if m.geom_group[g] != 2 or m.geom_type[g] != 7: continue
        T = np.eye(4); T[:3, :3] = d.geom_xmat[g].reshape(3, 3); T[:3, 3] = d.geom_xpos[g]
        mt = m.geom_matid[g]; rgba = m.mat_rgba[mt] if mt >= 0 else m.geom_rgba[g]
        c = [float(x) for x in rgba[:3]]
        lum = sum(c) / 3
        mm = tint or mat(tuple(min(x, .9) ** 1.4 for x in c), rough=.38 if lum > .5 else .42, metal=.0)
        o = G.add(geom_mesh(name, g, ratio).copy(), mm, base @ Matrix(T.tolist())); out.append(o)
    return out
