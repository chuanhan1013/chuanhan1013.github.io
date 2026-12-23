"""usage: pieces.py <0..4>. One of the figure's five pictures: skin, shirt, trousers and shoes, hair, basketball kit. The fine model is
made, a light one is derived from it, laid flat, and everything that the light one lacks goes into its picture.
-> fig/<n>.pkl (light meshes), fig/paint<n>.png, fig/relief<n>.png"""
import os, sys; sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from paths import WORK
import os, sys, pickle, time
from shapes import *; from PIL import Image
C = WORK; n = int(sys.argv[1]); SIZE = 1024; t0 = time.time(); os.makedirs(C + 'fig', exist_ok=True); say = lambda *a: print(n, round(time.time() - t0, 1), *a, flush=True)
# ---- fine parts: name -> (points, triangles, colour, roughness); how many triangles are left; share of the picture
if n == 0:
    from head import head; from hand import arms; from shirt import shirt; from face import on_face, FACE, PLAIN, tone, linear, srgb
    fine = head(on_face, FACE, PLAIN, tone, linear, which=('skin',)); V, F = fine['ear1'][:2]; ears = [k for k in fine if k.startswith('ear')]; left = next(k for k in ears if fine[k][0][:, 0].mean() > 0); fine = {'skin': fine['skin'], 'ear': fine[left]}; bpy.ops.wm.read_factory_settings(use_empty=True); fine['arm'] = arms()[0]
    V, F = shirt()['yoke']; fine['yoke'] = (V, F, np.tile(tone(linear(PLAIN)), (len(V), 1)), np.full(len(V), .52)); WANT = dict(skin=6800, ear=560, arm=5000, yoke=1100); SHARE = dict(skin=1.5, ear=1.2, arm=1.0, yoke=.7)
    k = tone(linear(PLAIN)) / np.array([.55, .345, .235]); fine['arm'] = (*fine['arm'][:2], np.clip(fine['arm'][2] * k, 0, 1), fine['arm'][3])
elif n == 1:
    from shirt import shirt; fine = {k: v for k, v in shirt().items() if k in ('shirt', 'collar', 'sleeveL', 'button0', 'button1', 'button2')}; WANT = dict(shirt=7600, collar=2600, sleeveL=2300, button0=130, button1=130, button2=130); SHARE = dict(button0=1.3, button1=1.3, button2=1.3)
elif n == 2:
    from legs import legs; from shirt import shirt; o = shirt(); fine = dict({k: v for k, v in legs().items() if k != 'shoeR'}, tee=o['tee'], neckband=o['neckband']); WANT = dict(legL=3000, legR=3000, shoeL=4200, tee=1100, neckband=2600); SHARE = dict(shoeL=1.35, tee=.8)
elif n == 4:
    from sport import kit; from face import PLAIN, tone, linear; fine = kit(tone(linear(PLAIN))); WANT = dict(jersey=5600, shorts=4200, limb=1900, bust=1500); SHARE = dict(jersey=1.25, limb=.8, bust=.6)
else:
    from head import head, lock_low, deeper, FRONT; from shirt import source; from face import on_face, FACE, PLAIN, tone, linear
    fine = head(on_face, FACE, PLAIN, tone, linear, which=('hair',)); WANT = dict(cap=3600); SHARE = dict(cap=.75)
say('fine points', sum(len(v[0]) for v in fine.values()))
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2
def thing(V, F, name): o = bpy.data.objects.new(name, to_mesh(V, F, name)); sc.collection.objects.link(o); o.data.shade_smooth(); return o
def only(*o):
    bpy.ops.object.select_all(action='DESELECT')
    for x in o: x.select_set(True)
    bpy.context.view_layer.objects.active = o[-1]
# ---- light parts
light = {}
if n == 3:
    k = 0
    for p, m, V, F in source():
        if p == 'Head' and 'Ink' in m and len(V) < 5000: light[f'lock{k}'] = lock_low(deeper(V, 1.34, FRONT), F); k += 1
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2
for k, (V, F, c, r) in fine.items():
    if k in light: continue
    o = thing(V, F, k); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, WANT[k] / len(F)); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); W, G = from_mesh(me); bpy.data.objects.remove(o); light[k] = (W, G, None)
say('light triangles', sum(len(v[1]) for v in light.values()))
if n == 3:
    # hair that no one ever sees is left out: rays from the middle of each triangle
    from mathutils.bvhtree import BVHTree
    A = [(W, G) for W, G, _ in light.values()]; at = np.cumsum([0] + [len(W) for W, _ in A]); tree = BVHTree.FromPolygons(np.concatenate([W for W, _ in A]).tolist(), np.concatenate([G + b for (_, G), b in zip(A, at)]).tolist()); rng = np.random.default_rng(1); D = unit(rng.normal(size=(90, 3)))
    for k, (W, G, U) in light.items():
        N = unit(np.cross(W[G[:, 1]] - W[G[:, 0]], W[G[:, 2]] - W[G[:, 0]])); mid = W[G].mean(1); keep = np.zeros(len(G), bool)
        for i in range(len(G)):
            for q in (mid[i], *(W[G[i]] * .8 + mid[i] * .2)):
                p = Vector(q + N[i] * .0012)
                if any(tree.ray_cast(p, Vector(d), .5)[0] is None for d in D[(D @ N[i]) > .05]): keep[i] = True; break
        light[k] = (W, G[keep], U[keep] if U is not None else None)
    light = {k: v for k, v in light.items() if len(v[1])}; say('seen triangles', sum(len(v[1]) for v in light.values()))
# ---- laid flat
def flat(V, F, k):
    o = thing(V, F, 'u'); o.data.uv_layers.new(name='u'); only(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(72 if k in ('skin', 'arm') else 66), island_margin=0, area_weight=.3, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT'); u = np.empty(len(F) * 6); o.data.uv_layers['u'].data.foreach_get('uv', u); bpy.data.objects.remove(o); return u.reshape(-1, 3, 2)
def islands(F, U):
    key = {}; up = list(range(len(F)))
    def root(a):
        while up[a] != a: up[a] = up[up[a]]; a = up[a]
        return a
    for i, (f, u) in enumerate(zip(F, np.round(U, 5))):
        for a, b in ((0, 1), (1, 2), (2, 0)):
            e = tuple(sorted(((int(f[a]), *u[a]), (int(f[b]), *u[b])))); j = key.setdefault(e, i)
            if j != i: up[root(i)] = root(j)
    return np.array([root(i) for i in range(len(F))])
area2 = lambda U: np.abs((U[:, 1, 0] - U[:, 0, 0]) * (U[:, 2, 1] - U[:, 0, 1]) - (U[:, 1, 1] - U[:, 0, 1]) * (U[:, 2, 0] - U[:, 0, 0])) / 2; shift = 0.
for k, (V, F, U) in light.items():
    if U is None and k == 'skin':
        # the face in one piece, seen from the front; sides, back and the rest around it
        N = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); N = unit(N) * [1, 1, 1]; w = N * [.8, .7, 1.25]; ax = np.where(N[:, 2] > .34, 4, np.argmax(np.stack([w[:, 0], -w[:, 0], w[:, 1], -w[:, 1], w[:, 2], -w[:, 2]], 1), 1)); P = V[F]; U = np.empty((len(F), 3, 2))
        for a, (i, j, sx) in enumerate(((2, 1, -1), (2, 1, 1), (0, 2, 1), (0, 2, 1), (0, 1, 1), (0, 1, -1))): g = ax == a; U[g] = np.stack([P[g][..., i] * sx + a * 1., P[g][..., j]], -1)
        light[k] = (V, F, U); ids = islands(F, U)
        for i in np.unique(ids): U[ids == i] *= math.sqrt(SHARE[k]) * (1.18 if ax[ids == i][0] == 4 else .6); 
    else:
        U = flat(V, F, k) if U is None else U.copy(); ids = islands(F, U); A3 = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 2; A2 = area2(U); N = unit(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])); mid = V[F].mean(1)
        for i in np.unique(ids):
            g = ids == i; s = 1. if k.startswith('lock') else math.sqrt(A3[g].sum() / max(A2[g].sum(), 1e-12)); s *= math.sqrt(SHARE.get(k, 1.))
            if k in ('shirt', 'sleeveL', 'legL', 'legR', 'jersey'):      # the inside of the cloth is hardly seen
                c = V.mean(0) * [1, 0, 1] if k != 'sleeveL' else None; r = mid[g] - c * [1, 0, 1] if c is not None else mid[g] - np.array([.111, .951, 0]) - ((mid[g] - np.array([.111, .951, 0])) @ np.array([.456, -.890, 0]))[:, None] * np.array([.456, -.890, 0]); r = r * [1, 0, 1] if c is not None else r
                if (A3[g] * (unit(r) * N[g]).sum(1)).sum() / A3[g].sum() < -.25: s *= .4
            U[g] *= s
    # apart from each other, so that packing keeps them as they are
    for j, i in enumerate(np.unique(ids)): g = ids == i; U[g] += [shift - U[g][..., 0].min(), -U[g][..., 1].min()]; shift += np.ptp(U[g][..., 0]) + .01
    light[k] = (V, F, U)
cnt = 0; VV, FF = [], []
for V, F, U in light.values(): VV.append(V[F].reshape(-1, 3)); 
VV = np.concatenate(VV); allU = np.concatenate([U for _, _, U in light.values()]); K = np.concatenate([F + 0 for _, F, _ in light.values()])
# welded by place in the picture, so that packing sees islands
key = np.round(allU.reshape(-1, 2), 6); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); W = np.zeros((inv.max() + 1, 3)); W[inv] = np.c_[allU.reshape(-1, 2), np.zeros(len(inv))]; T = inv.reshape(-1, 3); o = bpy.data.objects.new('all', bpy.data.meshes.new('all')); o.data.from_pydata(W.tolist(), [], T.tolist()); sc.collection.objects.link(o); o.data.uv_layers.new(name='u'); o.data.uv_layers['u'].data.foreach_set('uv', allU.ravel()); assert len(o.data.polygons) == len(T)
only(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=.0045, shape_method='CONCAVE' if n != 3 else 'AABB'); bpy.ops.object.mode_set(mode='OBJECT'); u = np.empty(len(T) * 6); o.data.uv_layers['u'].data.foreach_get('uv', u); u = u.reshape(-1, 3, 2); bpy.data.objects.remove(o); at = 0
for k, (V, F, U) in light.items(): light[k] = (V, F, u[at:at + len(F)]); at += len(F)
say('laid flat; picture used', round(float(area2(u).sum()), 2))
# ---- what the light parts lack: from the fine ones into the picture
import warnings; warnings.filterwarnings('ignore'); mt = bpy.data.materials.new('fine'); mt.use_nodes = True; nt = mt.node_tree; em = nt.nodes.new('ShaderNodeEmission'); at_ = nt.nodes.new('ShaderNodeAttribute'); at_.attribute_name = 'c'; nt.links.new(at_.outputs['Color'], em.inputs['Color']); out = nt.nodes['Material Output']; bs = nt.nodes['Principled BSDF']
def look(kind): nt.links.new((bs.outputs['BSDF'] if kind == 'shape' else em.outputs['Emission']), out.inputs['Surface']); at_.attribute_name = 'r' if kind == 'rough' else 'c'
if n == 0:   # the face straight from the picture, not from the points
    Image.fromarray((srgb(tone(linear(FACE))) * 255 + .5).astype('u1')).resize((1024, 1024), Image.LANCZOS).save(C + 'figure_face.png'); im = bpy.data.images.load(C + 'figure_face.png'); ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = im; ti.interpolation = 'Cubic'; uvn = nt.nodes.new('ShaderNodeAttribute'); uvn.attribute_name = 'f'; mixn = nt.nodes.new('ShaderNodeMix'); mixn.data_type = 'RGBA'; ms = nt.nodes.new('ShaderNodeAttribute'); ms.attribute_name = 'p'
    nt.links.new(uvn.outputs['Vector'], ti.inputs['Vector']); nt.links.new(ms.outputs['Fac'], mixn.inputs['Factor']); nt.links.new(at_.outputs['Color'], mixn.inputs[6]); nt.links.new(ti.outputs['Color'], mixn.inputs[7]); nt.links.new(mixn.outputs[2], em.inputs['Color'])
mt.use_backface_culling = False; w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = .016
low = bpy.data.materials.new('light'); low.use_nodes = True; node = low.node_tree.nodes.new('ShaderNodeTexImage'); low.node_tree.nodes.active = node
buf = dict(shape=np.zeros((SIZE, SIZE, 3), 'f4'), paint=np.zeros((SIZE, SIZE, 3), 'f4'), rough=np.zeros((SIZE, SIZE, 3), 'f4'), ao=np.zeros((SIZE, SIZE, 3), 'f4')); done = np.zeros((SIZE, SIZE), bool); batches = [[k for k in light if k.startswith('lock') or k == 'cap']] if n == 3 else [[k] for k in light]
for names in batches:
    P = join(*[fine[k] for k in names]); hi = thing(P[0], P[1], 'hi'); me = hi.data; me.materials.append(mt); a = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[P[2], np.ones(len(P[0]))].astype('f4').ravel()); b = me.color_attributes.new('r', 'FLOAT_COLOR', 'POINT'); b.data.foreach_set('color', np.c_[np.repeat(P[3][:, None], 3, 1), np.ones(len(P[0]))].astype('f4').ravel())
    if n == 0:
        N = normals(P[0], P[1]); q = on_face(P[0][:, 0], P[0][:, 1] - 1.103); f = me.attributes.new('f', 'FLOAT_VECTOR', 'POINT'); f.data.foreach_set('vector', np.c_[q, np.zeros(len(q))].astype('f4').ravel()); s = me.attributes.new('p', 'FLOAT', 'POINT'); s.data.foreach_set('value', ((np.clip((N[:, 2] - .3) / .1, 0, 1) if names == ['skin'] else np.zeros(len(q))).astype('f4')))
    nV = np.cumsum([0] + [len(light[k][0]) for k in names]); LV = np.concatenate([light[k][0] for k in names]); LF = np.concatenate([light[k][1] + b for k, b in zip(names, nV)]); LU = np.concatenate([light[k][2] for k in names]); lo = thing(LV, LF, 'lo'); lo.data.set_sharp_from_angle(angle=math.radians(58)); lo.data.materials.append(low); lo.data.uv_layers.new(name='u'); lo.data.uv_layers['u'].data.foreach_set('uv', LU.ravel()); hi.hide_render = False; lo.hide_render = False
    for k in names: pass
    nn = np.empty(len(LF) * 9); lo.data.corner_normals.foreach_get('vector', nn); nn = nn.reshape(-1, 3, 3) @ BL; at = 0
    for k in names: g = len(light[k][1]); light[k] = (*light[k][:3], nn[at:at + g]); at += g
    mask = None
    for kind, typ, spp in (('shape', 'NORMAL', 12), ('paint', 'EMIT', 8), ('rough', 'EMIT', 4), ('ao', 'AO', 24)):
        look('shape' if kind in ('shape', 'ao') else kind); img = bpy.data.images.new('b', SIZE, SIZE, float_buffer=True, alpha=True); img.colorspace_settings.name = 'Non-Color'; img.pixels.foreach_set(np.full(SIZE * SIZE * 4, -9., 'f4')); img.update(); node.image = img; sc.cycles.samples = spp; only(hi, lo); d = .0022 if n in (0, 3) else .0036 if names[0] != 'button0' else .002
        bpy.ops.object.bake(type=typ, use_selected_to_active=True, cage_extrusion=d, max_ray_distance=d * 2.6, margin=0, use_clear=False, normal_space='TANGENT'); a = np.empty(SIZE * SIZE * 4, 'f4'); img.pixels.foreach_get(a); a = a.reshape(SIZE, SIZE, 4); bpy.data.images.remove(img); m = a[..., 0] > -5; mask = m if mask is None else mask; buf[kind][m] = a[m][:, :3]
    done |= mask; bpy.data.objects.remove(hi); bpy.data.objects.remove(lo); say('baked', names[0], len(names), 'share', round(float(mask.mean()), 3))
# ---- into the pictures; the gaps between the pieces take the nearest colour
from scipy.ndimage import distance_transform_edt
nor = buf['shape'] * 2 - 1; bad = done & (nor[..., 2] < .15); ok = done & ~bad; near = distance_transform_edt(~ok, return_distances=False, return_indices=True); take = lambda a: a[near[0], near[1]]
nor = take(nor); slope = np.clip(nor[..., :2] / np.maximum(nor[..., 2:], .3), -1, 1); ao = np.clip(take(buf['ao'])[..., :1], 0, 1); col = np.clip(take(buf['paint']) * (.55 + .45 * ao), 0, 1); rough = np.clip(take(buf['rough'])[..., 0], .05, 1); srgb_ = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055); save = lambda a, f: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')[::-1]).save(C + f'fig/{f}{n}.png')
save(srgb_(col), 'paint'); save(np.dstack([slope * .5 + .5, rough]), 'relief'); pickle.dump(light, open(C + f'fig/{n}.pkl', 'wb')); say('misses', round(float(bad.mean()), 4), {k: len(v[1]) for k, v in light.items() if not k.startswith('lock')})
