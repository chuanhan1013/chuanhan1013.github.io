"""usage: assemble.py <outdir>  room2/*.pkl + robots.glb -> shapes-*.bin, building.json, light-*.webp, env-*.webp, paint-*.webp, relief-*.webp
Vertex streams: position u16x4, normal i8x4, texture i16x2, light-map u16x2, paint u8x4 (square root), surface u8x4."""
from paths import WORK
import sys, os, json, pickle, struct, glob
import numpy as np
from PIL import Image
C = WORK; OUT = sys.argv[1] + '/'; os.makedirs(OUT, exist_ok=True); PH = C + 'ph/'
FLOORS = [['astar', 'drl', 'han', 'egg'], ['vla', 'stomp', 'catch', 'safe', 'avoid'], ['sata', 'clean', 'tri', 'shot', 'court', 'open']]; EXTRA = ['guide']
RANGE = dict(day=2.5, lamp=4.0, env=5.0); N = 4; COLOURFUL = {'herringbone_parquet', 'oak_veneer_01', 'laminate_floor_03', 'forest_floor', 'factory_brick', 'red_brick_03', 'plywood', 'floor_tiles_06', 'rectangular_parquet', 'wood_floor'}
VLIT, CUT, GLOW = 1, 2, 4
AX = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
rooms = {k: pickle.load(open(f'{C}room2/{k}.pkl', 'rb')) for k in sum(FLOORS, []) + EXTRA if os.path.exists(f'{C}room2/{k}.pkl')}
# ---- lamps: every room gets the same amount of light from its own lamps
LAMP = .17
for k, d in rooms.items():
    if not d['light']: continue
    a = np.nan_to_num(d['light']['lamp'].astype('f4')) @ np.array([.2126, .7152, .0722]); full = (np.nan_to_num(d['light']['sky'].astype('f4')).sum(-1) + a) > 1e-5; g = float(LAMP / max(1e-4, np.minimum(a[full], np.percentile(a[full], 98)).mean())); d['gain'] = g
    d['light']['lamp'] = d['light']['lamp'].astype('f4') * g; d['env']['lamp'] = np.minimum(d['env']['lamp'].astype('f4') * min(g, 40), 8.)
    if 'props' in d: d['props']['C'] = d['props']['C'].copy(); d['props']['C'][:, 3] *= g
    d['probe'] = dict(d['probe'], lamp=(np.array(d['probe']['lamp']) * g).tolist()); print(k, 'lamp gain', round(g, 1))
# ---- textures: one layer per material that any mesh uses
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055)
bump = {}
for d in rooms.values():
    for m in [d['static'], *([d['props']] if 'props' in d else []), *[v['mesh'] for v in d['nodes'].values()]]:
        for x in m['mats']:
            if x['tex'] != 'skip': bump[x['tex']] = max(bump.get(x['tex'], 0), x['bump'])
bump.setdefault('concrete_floor_02', .6)
layers = ['flat'] + sorted(n for n in bump if n != 'flat'); index = {n: i for i, n in enumerate(layers)}; scale, cut = [], set()
def load(p, size, mode='RGB'): return np.asarray(Image.open(p).convert(mode).resize((size, size), Image.LANCZOS), 'f4') / 255
def layer(n, size):
    """-> colour (srgb 0..1), relief (normal x, normal y, roughness or cut-out), scale"""
    flat = np.full((size, size, 3), .5, 'f4')
    if n == 'flat': r = flat.copy(); r[..., 2] = 1; return np.full((size, size, 3), 1., 'f4'), r, 1.
    if n.startswith('decal/'):  # a picture; where it is transparent the wall behind shows
        im = Image.open(C + f'badge/{n[6:]}.png').convert('RGBA').resize((size, size), Image.LANCZOS); a = np.asarray(im, 'f4') / 255; r = flat.copy(); r[..., 2] = a[..., 3]; cut.add(n); solid = a[..., 3:] > .5
        return np.where(solid, a[..., :3], a[..., :3][solid[..., 0]].mean(0)), r, 1.
    if '/' not in n:
        p = lambda k: next(f for f in glob.glob(f'{PH}t/{n}_{k}.*')); c = lin(load(p('diff'), size)); lum = c @ np.array([.2126, .7152, .0722])
        q = c / c.mean((0, 1)) if n in COLOURFUL else np.repeat((lum / lum.mean())[..., None], 3, 2)
        r = load(p('nor'), size); b = bump[n]; r[..., :2] = .5 + (r[..., :2] - .5) * min(b, 1.6); r[..., 2] = load(p('rough'), size)[..., 0]; return srgb(np.clip(q * .5, 0, 1)), r, 2.
    model, name = n.split('/', 1); g = json.load(open(f'{PH}m/{model}/{model}.gltf')); m = next(x for x in g['materials'] if x['name'] == name); uri = lambda t: f"{PH}m/{model}/" + g['images'][g['textures'][t['index']]['source']]['uri']
    pb = m.get('pbrMetallicRoughness', {}); c = load(uri(pb['baseColorTexture']), size) if 'baseColorTexture' in pb else np.ones((size, size, 3), 'f4') * srgb(np.array(pb.get('baseColorFactor', [1, 1, 1, 1])[:3], 'f4')); r = flat.copy(); r[..., 2] = pb.get('roughnessFactor', 1)
    if 'normalTexture' in m: r[..., :2] = load(uri(m['normalTexture']), size)[..., :2]
    if 'metallicRoughnessTexture' in pb: a = load(uri(pb['metallicRoughnessTexture']), size); r[..., 2] = a[..., 1]; metal[n] = float(a[..., 2].mean()) if pb.get('metallicFactor', 1) else 0.
    if m.get('alphaMode') == 'MASK': cut.add(n); r[..., 2] = np.asarray(Image.open(uri(pb['baseColorTexture'])).convert('RGBA').resize((size, size), Image.LANCZOS), 'f4')[..., 3] / 255 if Image.open(uri(pb['baseColorTexture'])).mode == 'RGBA' else alpha_of(model, name, size)
    return c, r, 1.
def alpha_of(model, name, size):
    a = glob.glob(f'{PH}m/{model}/textures/{name}*alpha*') + glob.glob(f'{PH}m/{model}/textures/*alpha*'); return load(a[0], size, 'L') if a else np.ones((size, size), 'f4')
metal = {}
for size, tag, q in ((512, 'l', (68, 62)), (256, 's', (72, 66))):
    cols = 8; rows = -(-len(layers) // cols); A = np.zeros((rows * size, cols * size, 3), 'f4'); B = A.copy(); scale = []
    for i, n in enumerate(layers):
        c, r, s = layer(n, size); scale.append(s); y, x = i // cols * size, i % cols * size; A[y:y + size, x:x + size] = c; B[y:y + size, x:x + size] = r
    for a, name, qq in ((A, 'paint', q[0]), (B, 'relief', q[1])): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('u1')).save(f'{OUT}{name}-{tag}.webp', quality=qq, method=5)
print(len(layers), 'layers', layers, 'cut', cut, {k: round(v, 2) for k, v in metal.items() if v > .3})
# the figure has five pictures of its own, twice as fine
for size, tag in ((1024, 'l'), (512, 's')):
    for name, q in (('paint', 84), ('relief', 84)): Image.fromarray(np.concatenate([np.asarray(Image.open(C + f'fig/{name}{i}.png').resize((size, size), Image.LANCZOS)) for i in range(5)], 1)).save(f'{OUT}figure-{name}-{tag}.webp', quality=q, method=5)
# ---- meshes
raw = open(C + 'raw.bin', 'wb'); man = []; pos = 0
def put(a):
    global pos
    b = np.ascontiguousarray(a).tobytes(); raw.write(b); o = pos; pos += len(b); return [o, len(b)]
def mesh(m, lit=False, tile=None, bones=None, sets=None):
    P, N_, T, L, Cc, mi, I = m['P'], m['N'], m['T'], m['L'].copy(), m['C'].copy(), m['m'], m['I']
    mats = m['mats']; lay = np.array([int(x['tex'][7:]) if x['tex'].startswith('figure/') else index.get(x['tex'], 0) for x in mats]); fl = np.array([(VLIT if lit else 0) | (CUT if x['tex'] in cut else 0) | (GLOW if lit and x['glow'] > 0 else 0) for x in mats])
    rg = np.array([x['rough'] for x in mats]); mt = np.array([metal.get(x['tex'], x['metal']) for x in mats])
    leaf = np.array([x['tex'] in cut for x in mats])[mi][I[:, 0]]
    if leaf.any():  # leaves are seen from both sides
        n = len(P); back = I[leaf][:, ::-1] + n; P, T, L, Cc, mi = (np.concatenate([a, a]) for a in (P, T, L, Cc, mi)); N_ = np.concatenate([N_, -N_]); I = np.concatenate([I, back])
        used = np.unique(I); mp = np.full(len(P), -1); mp[used] = np.arange(len(used)); P, N_, T, L, Cc, mi, I = P[used], N_[used], T[used], L[used], Cc[used], mi[used], mp[I]
    lo = P.min(0); size = float((P.max(0) - lo).max()) or 1.; n = len(P); uvs = float(np.abs(T).max()) or 1.
    if lit: Cc = np.concatenate([np.sqrt(np.clip(Cc[:, :3] / RANGE['day'], 0, 1)), np.sqrt(np.clip(Cc[:, 3:] / RANGE['lamp'], 0, 1))], 1)
    else: Cc = np.concatenate([np.sqrt(np.clip(Cc[:, :3], 0, 1)), np.clip(Cc[:, 3:] / 8, 0, 1) ** .5], 1)
    if tile is not None: L = (np.clip(L, 0, 1) + tile) / N
    q = np.zeros((n, 4), '<u2'); q[:, :3] = np.round((P - lo) / size * 65535); no = np.zeros((n, 4), 'i1'); no[:, :3] = np.round(N_ * 127)
    info = np.stack([lay[mi], np.round(np.clip(rg[mi] / 2, 0, 1) * 255), np.round(np.clip(mt[mi], 0, 1) * 255), fl[mi]], 1).astype('u1')
    if bones is not None: info[:, 3] = bones
    s = dict(n=n, i=int(I.size), lo=[round(float(x), 5) for x in lo], size=round(size, 5), uv=round(uvs, 5), raw=[put(q), put(no), put(np.round(T / uvs * 32767).astype('<i2')), put(np.round(L * 65535).astype('<u2')), put(np.round(Cc * 255).astype('u1')), put(info), put(I.astype('<u4').ravel())])
    if sets is not None: s['sets'] = put(sets.astype('u1'))
    man.append(s); return len(man) - 1
import bpy; from mathutils import Matrix
def trs(F):
    F = np.array(F); k = float(np.linalg.norm(F[:3, 0])); R = AX @ (F[:3, :3] / k) @ AX.T; q = Matrix(R.tolist()).to_quaternion(); return [round(float(x), 5) for x in AX @ F[:3, 3]], [round(float(x), 5) for x in (q.x, q.y, q.z, q.w)], round(k, 5)
meta = dict(rooms={}, layers=[round(s, 2) for s in scale], names={n: i for n, i in index.items() if '/' not in n}, columns=8); RES = 512; mot = json.load(open(C + 'motions.json'))
atlas = {k: np.zeros((RES * N, RES * N, 3), 'f4') for k in ('day', 'lamp')}; EW, EH = 192, 96; env = {k: np.zeros((EH * N, EW * N, 3), 'f4') for k in ('day', 'lamp')}
order = sum(FLOORS, [])
for k, d in rooms.items():
    i = order.index(k) if k in order else 15; cx, cy = i % N, i // N; bak = bool(d['light'])
    parts = [mesh(d['static'], tile=np.array([cx, cy]))] + ([mesh(d['props'], lit=True)] if 'props' in d else [])
    if bak:
        L = {n: a.astype('f4') for n, a in d['light'].items()}
        for n, a in (('day', L['sky'] + L['sun']), ('lamp', L['lamp'])): atlas[n][cy * RES:(cy + 1) * RES, cx * RES:(cx + 1) * RES] = np.nan_to_num(a)
        for n, a in d['env'].items(): env[n][cy * EH:(cy + 1) * EH, cx * EW:(cx + 1) * EW] = a
    nodes = {}
    for n, v in d['nodes'].items():
        if not len(v['mesh']['I']): continue
        t, q, s = trs(v['frame']); nodes[n] = dict(mesh=mesh(v['mesh']), t=t, q=q, s=s, **{x: v[x] for x in ('r', 'glass', 'shade') if x in v})
    robots = [dict(zip('tqs', trs(a['frame'])), model=a['model'], pose=a['q'], ghost=a['ghost'], **({'outfit': a['outfit']} if 'outfit' in a else {})) for a in d['robots']]
    meta['rooms'][k] = dict(w=d['w'], h=d['h'], scale=d['scale'], cell=i, parts=parts, nodes=nodes, robots=robots, probe={n: [[round(x, 3) for x in c] for c in v] for n, v in d['probe'].items()}, lampTint=[round(x, 3) for x in d.get('lampTint', [1, 1, 1])])
# ---- robots: rigid bodies in one mesh each, vertices in the frame of their body
g = open(C + 'robots.glb', 'rb').read(); jl = struct.unpack('<I', g[12:16])[0]; J = json.loads(g[20:20 + jl]); B = g[28 + jl:]
def acc(i):
    a = J['accessors'][i]; v = J['bufferViews'][a['bufferView']]; ty = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]; k = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)[a['type']]; r = np.frombuffer(B, ty, a['count'] * k, v.get('byteOffset', 0) + a.get('byteOffset', 0)); return r.reshape(-1, k) if k > 1 else r
def local(n):
    x, y, z, w = n.get('rotation', [0, 0, 0, 1]); R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]); M = np.eye(4); M[:3, :3] = R * np.array(n.get('scale', [1, 1, 1])); M[:3, 3] = n.get('translation', [0, 0, 0]); return M
meta['robots'] = {}
for r in J['scenes'][0]['nodes']:
    bodies, PP, NN, CC, BB, II, UU = [], [], [], [], [], [], []; cnt = [0]
    def visit(i, parent, to):
        n = J['nodes'][i]; M = to @ local(n); body = parent; e = n.get('extras', {})
        if 'body' in e:
            R = M[:3, :3]; q = Matrix(R.tolist()).to_quaternion(); b = dict(p=parent, t=[round(float(x), 5) for x in M[:3, 3]], q=[round(float(x), 5) for x in (q.x, q.y, q.z, q.w)])
            if e.get('joint'): b['j'] = [e['joint'], e['axis'], e['adr']]
            bodies.append(b); body = len(bodies) - 1; M = np.eye(4)
        if 'mesh' in n:
            for p in J['meshes'][n['mesh']]['primitives']:
                a = p['attributes']; v = acc(a['POSITION']) @ M[:3, :3].T + M[:3, 3]; nn = acc(a['NORMAL']) @ np.linalg.inv(M[:3, :3]); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-9
                PP.append(v); NN.append(nn); CC.append(acc(a['COLOR_0'])[:, :3]); UU.append(acc(a['TEXCOORD_0'])[:, 0]); BB.append(np.full(len(v), body)); II.append(acc(p['indices']).reshape(-1, 3).astype(int) + cnt[0]); cnt[0] += len(v)
        for c in n.get('children', []): visit(c, body, M)
    root = J['nodes'][r]
    for c in root.get('children', []): visit(c, -1, np.eye(4))
    P, N_, Cc, b, I, seen = map(np.concatenate, (PP, NN, CC, BB, II, UU)); lum = Cc.mean(1)
    # two paints: the light shell is satin, dark parts are matt
    m = dict(P=P, N=N_, T=np.zeros((len(P), 2)), L=np.stack([1 - np.clip(seen, 0, 1), np.zeros(len(P))], 1), C=np.concatenate([Cc, np.zeros((len(P), 1))], 1), m=(lum < .3).astype(int), I=I, mats=[dict(tex='flat', rough=.34, metal=0., glow=0.), dict(tex='flat', rough=.42, metal=0., glow=0.)])
    meta['robots'][root['name']] = dict(mesh=mesh(m, bones=b), bodies=bodies)
# ---- the figure: one skin over all joints, so a point can follow two bones; the second one and its share are packed into one number
f = pickle.load(open(C + 'figure.pkl', 'rb')); two = f['b'] * 256 + np.round(f['w'] * 255)
m = dict(P=f['P'], N=f['N'], T=f['T'], L=np.stack([1 - f['seen'], two / 65535], 1), C=np.concatenate([f['C'], np.zeros((len(f['P']), 1))], 1), m=f['m'], I=f['I'], mats=[dict(x, tex=x['tex']) for x in f['mats']])
meta['robots']['figure'] = dict(mesh=mesh(m, bones=f['a'], sets=f['set']), bodies=f['bodies'], whole=True)
# ---- motions and the roof sign
meta['motions'] = {}
for n, Q in mot.items(): Q = np.array(Q); cols = np.where(np.ptp(Q, axis=0) > 1e-3)[0]; meta['motions'][n] = dict(rest=[round(float(x), 3) for x in Q[0]], cols=cols.tolist(), frames=[[round(float(x), 3) for x in f] for f in Q[:, cols]])
from kit import reset, Group, mat; from arr import arrays; import bpy
reset(); T = Group('sign'); T.M = Matrix(); T.text('Chuan-Han Li', 2.0, mat('#141414', .5), (0, 0, 0), depth=.1, font=C + 'sign.ttf', spacing=.97, bevel=.008); bpy.context.view_layer.update()
a = arrays(T.objs, Matrix()); x0, x1 = a['P'][:, 0].min(), a['P'][:, 0].max(); k = 1 / (x1 - x0); a['P'] = (a['P'] - [x0, 0, 0]) * k; meta['sign'] = dict(mesh=mesh(a), cap=round(float(a['P'][:, 1].max()), 4), low=round(float(a['P'][:, 1].min()), 4))
raw.close(); meta['range'] = RANGE; meta['meshes'] = man; json.dump(meta, open(C + 'raw.json', 'w'))
for n, a in atlas.items(): print(n, 'max', round(float(a.max()), 2), 'p99.9', round(float(np.percentile(a, 99.9)), 2)); Image.fromarray((np.sqrt(np.clip(a / RANGE[n], 0, 1)) * 255 + .5).astype('u1')[::-1]).save(f'{OUT}light-{n}.webp', quality=88, method=5)
def dirs(w, h): lon, lat = np.meshgrid((np.arange(w) + .5) / w * 2 * np.pi - np.pi, (np.arange(h) + .5) / h * np.pi - np.pi / 2); return np.stack([np.sin(lon) * np.cos(lat), np.sin(lat), -np.cos(lon) * np.cos(lat)], -1).reshape(-1, 3).astype('f4'), np.cos(lat).reshape(-1).astype('f4')
def blur(a, power):
    """Spreads a panorama over a lobe cos^power."""
    s = a.reshape(EH // 4, 4, EW // 4, 4, 3).mean((1, 3)); ds, ws = dirs(EW // 4, EH // 4); dt, _ = dirs(EW // 2, EH // 2); k = np.clip(dt @ ds.T, 0, 1) ** power * ws; o = (k @ s.reshape(-1, 3)) / k.sum(1, keepdims=True)
    return np.asarray([np.asarray(Image.fromarray(o.reshape(EH // 2, EW // 2, 3)[..., q].astype('f4')).resize((EW, EH), Image.BICUBIC)) for q in range(3)]).transpose(1, 2, 0)
for n, a in env.items():
    out = [a]
    for power in (90, 14, 3):
        b = np.zeros_like(a)
        for d in meta['rooms'].values(): cx, cy = d['cell'] % N, d['cell'] // N; b[cy * EH:(cy + 1) * EH, cx * EW:(cx + 1) * EW] = blur(a[cy * EH:(cy + 1) * EH, cx * EW:(cx + 1) * EW], power)
        out.append(b)
    Image.fromarray((np.sqrt(np.clip(np.concatenate(out) / RANGE['env'], 0, 1)) * 255 + .5).astype('u1')[::-1]).save(f'{OUT}env-{n}.webp', quality=86, method=5)
os.system(f'cd {C} && node {os.path.dirname(os.path.abspath(__file__))}/encode.mjs {os.path.abspath(OUT)}/ && ls -la {OUT}'); print('tris', {k: sum(man[p]['i'] // 3 for p in v['parts']) for k, v in meta['rooms'].items()}, {k: man[v['mesh']]['i'] // 3 for k, v in meta['robots'].items()})
