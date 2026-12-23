"""Tools for modelling with numbers: smooth solids from distance fields, fine meshes, folds and seams. Points are glTF
axes in metres: x to the figure's left, y up, z to the front."""
import math, bpy, bmesh, numpy as np
from mathutils import Matrix, Vector
from scipy.ndimage import map_coordinates
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
BL = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)      # glTF -> Blender: v @ BL.T
unit = lambda a: np.asarray(a, float) / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
def step(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
bell = lambda x, w: np.exp(-(x / w) ** 2)
# ---- distance fields
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def capsule(P, a, b, r0, r1=None):
    a, b = np.array(a, float), np.array(b, float); d = b - a; t = np.clip((P - a) @ d / (d @ d), 0, 1); return np.linalg.norm(P - a - t[..., None] * d, axis=-1) - (r0 if r1 is None else r0 + (r1 - r0) * t)
def ellipsoid(P, c, r): q = (P - np.array(c)) / np.array(r); n = np.linalg.norm(q, axis=-1); return (n - 1) * n / np.maximum(np.linalg.norm(q / np.array(r), axis=-1), 1e-9)
def rbox(P, half, r): q = np.abs(P) - (np.array(half) - r); return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r
def solid(f, lo, hi, h):
    """Surface where the field is 0, on a grid of width h."""
    axes = [np.arange(a, b + h, h) for a, b in zip(lo, hi)]; G = np.stack(np.meshgrid(*axes, indexing='ij'), -1); D = np.empty(G.shape[:3], 'f4')
    for i in range(len(axes[0])): D[i] = f(G[i])
    V, F, _, _ = marching_cubes(D, 0, spacing=(h, h, h)); V = V + np.array(lo); return orient(V, F)
# ---- meshes
def normals(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], n)
    return unit(N)
def volume(V, F): return np.einsum('ij,ij->', V[F[:, 0]], np.cross(V[F[:, 1]], V[F[:, 2]])) / 6
def orient(V, F): return (V, F) if volume(V, F) > 0 else (V, F[:, ::-1])
def mirror(V, F): return V * [-1, 1, 1], F[:, ::-1]
def to_mesh(V, F, name='m'):
    me = bpy.data.meshes.new(name); me.from_pydata((V @ BL.T).tolist(), [], np.asarray(F).tolist()); me.update(); return me
def from_mesh(me):
    me.calc_loop_triangles(); V = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', V); F = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('vertices', F); return V.reshape(-1, 3) @ BL, F.reshape(-1, 3)
def dense(V, F, levels):
    """The same shape, rounder and with many more points. Pairs of triangles become squares first."""
    me = to_mesh(V, F); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.join_triangles(bm, faces=bm.faces[:], angle_face_threshold=math.radians(50), angle_shape_threshold=math.radians(60)); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(o); m = o.modifiers.new('s', 'SUBSURF'); m.levels = levels; m.render_levels = levels; r = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); out = from_mesh(r); bpy.data.objects.remove(o); return out
def relax(V, F, rounds, f=.5):
    E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1), axis=0); c = np.zeros(len(V)); np.add.at(c, E.ravel(), 1)
    for _ in range(rounds):
        S = np.zeros_like(V); np.add.at(S, E[:, 0], V[E[:, 1]]); np.add.at(S, E[:, 1], V[E[:, 0]]); V = V + f * (S / np.maximum(c, 1)[:, None] - V)
    return V
def sheet(P, thick, rounds=2):
    """A leaf of cloth from a grid of points, with thickness and a soft rim."""
    n, m = P.shape[:2]; idx = np.arange(n * m).reshape(n, m); a, b, c, d = idx[:-1, :-1].ravel(), idx[1:, :-1].ravel(), idx[1:, 1:].ravel(), idx[:-1, 1:].ravel(); F = np.concatenate([np.c_[a, b, c], np.c_[a, c, d]]); V = P.reshape(-1, 3); N = normals(V, F); k = len(V)
    rim = np.concatenate([idx[0, :], idx[1:, -1], idx[-1, -2::-1], idx[-2:0, 0]]); r2 = np.roll(rim, -1); W = np.concatenate([V + N * thick / 2, V - N * thick / 2]); F = np.concatenate([F, F[:, ::-1] + k, np.c_[rim, rim + k, r2 + k], np.c_[rim, r2 + k, r2]]); return W, F
def tube(P, r, seg=10, flat=1., up=None):
    """A cord along points; `flat` presses it in the direction `up`."""
    P = np.asarray(P, float); T = unit(np.gradient(P, axis=0)); R = np.full(len(P), r) if np.isscalar(r) else np.asarray(r); u = np.array([0, 1., 0]) if up is None else np.asarray(up, float); S = unit(np.cross(T, u)); U = np.cross(S, T); a = np.arange(seg) * 2 * np.pi / seg
    V = (P[:, None] + (S[:, None] * np.cos(a)[None, :, None] + U[:, None] * (np.sin(a) * flat)[None, :, None]) * R[:, None, None]).reshape(-1, 3); n = len(P); F = []
    i = np.arange(n - 1)[:, None] * seg + np.arange(seg); j = np.arange(n - 1)[:, None] * seg + (np.arange(seg) + 1) % seg; F = np.concatenate([np.c_[i.ravel(), j.ravel(), (j + seg).ravel()], np.c_[i.ravel(), (j + seg).ravel(), (i + seg).ravel()]])
    V = np.concatenate([V, P[:1] - T[:1] * R[0] * .4, P[-1:] + T[-1:] * R[-1] * .4]); k = np.arange(seg); F = np.concatenate([F, np.c_[(k + 1) % seg, k, np.full(seg, len(V) - 2)], np.c_[k + (n - 1) * seg, (k + 1) % seg + (n - 1) * seg, np.full(seg, len(V) - 1)]]); return orient(V, F)
def join(*parts):
    """[(V, F, colour, roughness), ...] -> one"""
    out = [[], [], [], []]; n = 0
    for V, F, c, r in parts: out[0].append(V); out[1].append(np.asarray(F) + n); out[2].append(np.broadcast_to(np.asarray(c, float), (len(V), 3))); out[3].append(np.broadcast_to(np.asarray(r, float), (len(V),))); n += len(V)
    return tuple(np.concatenate(x) for x in out)
# ---- irregularity, folds and seams
_g = {}
def noise(P, size, seed=0):
    """Soft and irregular, about -1..1; `size` is the width of its hills."""
    if seed not in _g: _g[seed] = np.random.default_rng(seed).uniform(-1, 1, (24, 24, 24))
    return map_coordinates(_g[seed], (np.asarray(P) / size + 50).reshape(-1, P.shape[-1]).T, order=2, mode='grid-wrap').reshape(P.shape[:-1]) * 1.4
def fold(S, a, b, width, sag=0., sharp=1.):
    """A fold from a to b on an unrolled surface S (n, 2): a ridge with a shallow valley at its side, thin at the ends."""
    a, b = np.array(a, float), np.array(b, float); d = b - a; L = np.linalg.norm(d); d /= L; q = S - a; t = q @ d / L; side = q @ np.array([-d[1], d[0]]) - sag * 4 * t * (1 - t)
    end = np.sin(np.pi * np.clip(t, 0, 1)) ** .7 * (t > 0) * (t < 1); w = width * (.55 + .45 * end); return end * (bell(side, w * sharp) - .45 * bell(side - 1.5 * w, w) - .3 * bell(side + 1.7 * w, w * 1.2))
def stitch(dist, along, period=.0085, w=.0011):
    """-> height and thread (0..1) of a seam at dist = 0"""
    dash = step(np.abs((along / period) % 1 - .5), .42, .33); t = bell(dist, w) * dash; return .0007 * t - .0006 * bell(dist, w * 2.2) * (1 - dash) - .0004 * bell(dist, w * 3), t
# ---- a look at the result
def peek(parts, out, views, size=560, spp=24):
    """parts: [(V, F, colour (n,3), rough (n,))]; views: [(yaw, look_y, distance, up, x)]"""
    import pyoidn; sc = bpy.context.scene
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    mt = bpy.data.materials.new('v'); mt.use_nodes = True; nt = mt.node_tree; bs = nt.nodes['Principled BSDF']; at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'c'; ar = nt.nodes.new('ShaderNodeAttribute'); ar.attribute_name = 'r'; nt.links.new(at.outputs['Color'], bs.inputs['Base Color']); nt.links.new(ar.outputs['Fac'], bs.inputs['Roughness'])
    for V, F, c, r in parts:
        me = to_mesh(V, F); a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[np.broadcast_to(c, (len(V), 3)), np.ones(len(V))].astype('f4').ravel()); b = me.attributes.new('r', 'FLOAT', 'POINT'); b.data.foreach_set('value', np.broadcast_to(np.asarray(r, 'f4'), (len(V),)).astype('f4').copy()); me.materials.append(mt); me.shade_smooth(); o = bpy.data.objects.new('p', me); sc.collection.objects.link(o)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = spp; sc.cycles.use_denoising = False; sc.render.resolution_x = sc.render.resolution_y = size; sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = .3
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.62, .64, .62, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
    s = bpy.data.lights.new('s', 'SUN'); s.energy = 3.4; s.angle = .08; so = bpy.data.objects.new('s', s); sc.collection.objects.link(so); so.rotation_euler = Vector((.62, .75, -.75)).to_track_quat('-Z', 'Y').to_euler()
    c = bpy.data.cameras.new('c'); c.angle = math.radians(24); co = bpy.data.objects.new('c', c); sc.collection.objects.link(co); sc.camera = co; ims = []
    from PIL import Image
    for yaw, look, dist, up, x in views:
        at = np.array([x, look, 0]); eye = at + [math.sin(yaw) * dist, up, math.cos(yaw) * dist]; co.location = Vector(BL @ eye); co.rotation_euler = Vector(BL @ (at - eye)).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = out + '_t.png'; sc.render.image_settings.file_format = 'PNG'; bpy.ops.render.render(write_still=True); a = np.asarray(Image.open(sc.render.filepath).convert('RGB'), 'f4') / 255; ims.append(np.array(pyoidn.denoise(np.ascontiguousarray(a), hdr=False)))
    Image.fromarray((np.clip(np.concatenate(ims, 1), 0, 1) * 255).astype('u1')).save(out)
