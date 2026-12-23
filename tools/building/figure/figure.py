"""figure.pkl: the owner as a toy figure, one light skin over many joints, from the four pieces of pieces.py
(run those first). glTF axes, metres; the figure stands on the floor and looks along +z."""
import os, sys; sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from paths import WORK
import sys, math, pickle
from shapes import *; import hand as hh
C = WORK
# ---- joints: name, parent, place, axis. One hinge per bone, so a shoulder is three bones in one place
LEAN = math.atan2(.212, .414); u = lambda s: np.array([s * math.sin(LEAN), -math.cos(LEAN), 0.])          # along a hanging arm
OUT = np.array([.025, .034, 0.]); SH, ELBOW, WRIST = np.array([.111, .951, 0.]) + OUT, .250, .375; HIP, KNEE, ANKLE = np.array([.062, .615, 0.]), np.array([.086, .345, .0]), np.array([.104, .105, -.02])
J = [('base', None, (0, .64, 0), None)]
def add(name, parent, place, axis): J.append((name, parent, tuple(map(float, place)), tuple(map(float, axis))))
add('waist_yaw', 'base', (0, .68, 0), (0, 1, 0)); add('waist_roll', 'waist_yaw', (0, .68, 0), (0, 0, 1)); add('waist_pitch', 'waist_roll', (0, .68, 0), (1, 0, 0))
add('neck_yaw', 'waist_pitch', (0, 1.10, 0), (0, 1, 0)); add('neck_roll', 'neck_yaw', (0, 1.10, 0), (0, 0, 1)); add('neck_pitch', 'neck_roll', (0, 1.10, 0), (1, 0, 0))
for side, s in (('left', 1), ('right', -1)):
    S = SH * [s, 1, 1]; bend = np.cross(u(s), [0, 0, 1.])
    add(f'{side}_shoulder_pitch', 'waist_pitch', S, (1, 0, 0)); add(f'{side}_shoulder_roll', f'{side}_shoulder_pitch', S, (0, 0, 1)); add(f'{side}_shoulder_yaw', f'{side}_shoulder_roll', S, u(s))
    add(f'{side}_elbow', f'{side}_shoulder_yaw', S + u(s) * ELBOW, bend); add(f'{side}_forearm', f'{side}_elbow', S + u(s) * ELBOW, u(s)); add(f'{side}_wrist', f'{side}_forearm', S + u(s) * WRIST, bend)
for side, s in (('left', 1), ('right', -1)):
    k = [s, 1, 1]
    add(f'{side}_hip_pitch', 'base', HIP * k, (1, 0, 0)); add(f'{side}_hip_roll', f'{side}_hip_pitch', HIP * k, (0, 0, 1)); add(f'{side}_hip_yaw', f'{side}_hip_roll', HIP * k, (0, 1, 0))
    add(f'{side}_knee', f'{side}_hip_yaw', KNEE * k, (1, 0, 0)); add(f'{side}_ankle', f'{side}_knee', ANKLE * k, (1, 0, 0))
# fingers: all four together at the knuckles and at their middle joints, and the thumb
IN, FRONT = lambda s: np.array([-s * math.cos(LEAN), -math.sin(LEAN), 0]), np.array([0, 0, 1.]); fingers, thumb = hh.bones()
def of_hand(q, s): q = np.asarray(q) + hh.MID; return SH * [s, 1, 1] + u(s) * q[0] + IN(s) * q[1] + FRONT * q[2]
turn = lambda q, s: s * np.cross(u(s) * q[0] + IN(s) * q[1] + FRONT * q[2], IN(s))      # curls towards the palm
for side, s in (('left', 1), ('right', -1)):
    add(f'{side}_fingers', f'{side}_wrist', of_hand((hh.KNUCKLE + .001, .001, 0), s), turn((1, 0, 0), s)); add(f'{side}_tips', f'{side}_fingers', of_hand((hh.KNUCKLE + .028, .004, 0), s), turn((1, 0, 0), s))
    d = unit(thumb[1] - thumb[0]); to = np.array([.15, .85, -.5]); to = unit(to - (to @ d) * d); ax = np.cross(u(s) * d[0] + IN(s) * d[1] + FRONT * d[2], u(s) * to[0] + IN(s) * to[1] + FRONT * to[2]); add(f'{side}_thumb', f'{side}_wrist', of_hand(thumb[0], s), ax)
ID = {a[0]: i for i, a in enumerate(J)}; POS = {a[0]: np.array(a[2]) for a in J}
def weights(name, P):
    """-> first bone, second bone, share of the second"""
    n = len(P); one = lambda b: (np.full(n, ID[b]), np.zeros(n, int), np.zeros(n)); side = 'left' if name[-1] == 'L' else 'right'; s = 1 if name[-1] == 'L' else -1
    if name in ('skin', 'earL', 'earR', 'cap') or name.startswith('lock'): return one('neck_pitch')
    if name.startswith(('arm', 'sleeve')):
        t = (P - SH * [s, 1, 1]) @ u(s); up, fore, hand = (ID[f'{side}_{x}'] for x in ('shoulder_yaw', 'forearm', 'wrist'))
        if name.startswith('sleeve'): return np.full(n, up), np.full(n, fore), .55 * step(t, .16, .29)
        far = t > .325; first, second, w = np.where(far, fore, up), np.where(far, hand, fore), np.where(far, step(t, .345, .40), step(t, .20, .30))
        Q = np.stack([t, (P - SH * [s, 1, 1]) @ IN(s), P[:, 2]], 1) - hh.MID; dist = lambda pts: np.min([np.linalg.norm(Q - p - np.clip(((Q - p) @ (q - p)) / ((q - p) @ (q - p)), 0, 1)[:, None] * (q - p), axis=1) for p, q in zip(pts[:-1], pts[1:])], axis=0)
        D = np.stack([dist(pts) / r for pts, r in fingers], 1); own = D.argmin(1); isth = (dist(list(thumb)) / .0115 < D.min(1)) & (Q[:, 0] > .385); F1, F2, TH = (ID[f'{side}_{x}'] for x in ('fingers', 'tips', 'thumb')); base = np.array([p[0][0] for p, _ in fingers])[own]; l = np.array([L for _, L, _ in hh.FINGERS])[own]; k = (Q[:, 0] - base) / l
        g = (Q[:, 0] > hh.KNUCKLE - .008) & ~isth; mid = k > .28; first = np.where(g, np.where(mid, F1, hand), first); second = np.where(g, np.where(mid, F2, F1), second); w = np.where(g, np.where(mid, step(k, .36, .58), step(k, -.12, .16)), w)
        d = unit(thumb[1] - thumb[0]); k = (Q - thumb[0]) @ d; g = isth & (k > -.008); return np.where(g, hand, first), np.where(g, TH, second), np.where(g, step(k, -.006, .012), w)
    y = P[:, 1]
    if name.startswith('leg'):
        hip, knee, foot = (ID[f'{side}_{x}'] for x in ('hip_yaw', 'knee', 'ankle')); low = y < .20; return np.where(low, knee, hip), np.where(low, foot, knee), np.where(low, .5 * step(-y, -.16, -.07), step(-y, -.42, -.27))
    if name.startswith('shoe'): return one(f'{side}_ankle')
    # the shirt swings with the chest; its hem stays with the hips
    return np.full(n, ID['base']), np.full(n, ID['waist_pitch']), step(y, .62, .80)
# ---- level, wide shoulders: the arms sit further out and higher, the cloth beside the neck lower
def shoulders(k, V):
    if k.startswith(('arm', 'sleeve')): return V + OUT * [1 if k[-1] == 'L' else -1, 1, 1]
    if not k.startswith(('shirt', 'collar', 'tee', 'neckband', 'button')): return V
    x, y = np.abs(V[:, 0]), V[:, 1]; wide, low, up = dict(collar=(-.012, .015, 0), shirt=(.024, .021, .010), butt=(0, 0, 0)).get(k[:4] if k[:4] == 'butt' else k, (.006, .022, 0)); top = step(y, .97, 1.05); high = step(y, .70, .93); out = V.copy()
    out[:, 0] = np.sign(V[:, 0]) * (x + wide * high * step(x, .065, .145)); out[:, 1] = y - low * top * step(x, .015, .075) * (1 - step(x, .095, .16)) + up * step(y, .92, 1.02) * step(x, .11, .15)
    return out
def moved(k, V, F, N):
    """Points and their normals (one per corner) after `shoulders`."""
    e, c = 1e-4, V[F].reshape(-1, 3); G = np.stack([(shoulders(k, c + d) - shoulders(k, c - d)) / (2 * e) for d in np.eye(3) * e], 2); n = np.einsum('nij,nj->ni', np.linalg.inv(G).transpose(0, 2, 1), N.reshape(-1, 3)); return shoulders(k, V), F, unit(n).reshape(N.shape)
# ---- the pieces: (name, picture, points, triangles, places in the picture, normals); some are the mirror of their twin
light = [pickle.load(open(C + f'fig/{i}.pkl', 'rb')) for i in range(4)]; parts = []
for i, d in enumerate(light):
    for k, (V, F, U, N) in d.items():
        twin = k in ('ear', 'arm', 'sleeveL', 'shoeL'); k = k.rstrip('L') + 'L' if twin else k; parts.append((k, i, V, F, U, N))
        if twin: parts.append((k[:-1] + 'R', i, V * [-1, 1, 1], F[:, ::-1], U[:, ::-1], N[:, ::-1] * [-1, 1, 1]))
parts = [(k, i, *moved(k, V, F, N)[:2], U, moved(k, V, F, N)[2]) for k, i, V, F, U, N in parts]
# ---- how much each point is hidden behind others
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.render.threads_mode = 'FIXED'; sc.render.threads = 4; sc.render.bake.target = 'VERTEX_COLORS'; sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = .16
cnt = np.cumsum([0] + [len(p[2]) for p in parts]); me = to_mesh(np.concatenate([p[2] for p in parts]), np.concatenate([p[3] + b for p, b in zip(parts, cnt)]), 'all'); o = bpy.data.objects.new('all', me); sc.collection.objects.link(o); me.shade_smooth(); me.color_attributes.active_color = me.color_attributes.new('hid', 'FLOAT_COLOR', 'POINT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='AO'); c = np.empty(cnt[-1] * 4, 'f4'); me.color_attributes['hid'].data.foreach_get('color', c); hid = np.clip(c.reshape(-1, 4)[:, 0], 0, 1)
# ---- arrays
from PIL import Image
paint = [np.asarray(Image.open(C + f'fig/paint{i}.png').convert('RGB').resize((128, 128), Image.BOX), float) / 255 for i in range(4)]; linear = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
out = {k: [] for k in ('P', 'N', 'T', 'C', 'K', 'm', 'seen', 'a', 'b', 'w')}; I = []; n = 0
for (k, i, V, F, U, N), base in zip(parts, cnt):
    seen = hid[base:base + len(V)]
    if i == 3: seen = seen * .6                         # the sky on black hair makes it grey
    if k == 'skin': seen = 1 - (1 - seen) * .5          # a little shade under the fringe is enough
    if i in (0, 1) and k != 'skin': seen = 1 - (1 - seen) * .55     # arms move: what is dark when they hang is not when they are raised
    a, b, w = weights(k, V); li = F.ravel(); uv = U.reshape(-1, 2); at = np.clip((np.c_[1 - uv[:, 1], uv[:, 0]] * 128).astype(int), 0, 127); L = len(li)
    for key, x in zip(out, (V[li], N.reshape(-1, 3), uv, np.ones((L, 3)), linear(paint[i][at[:, 0], at[:, 1]]), np.full(L, i), seen[li], a[li], b[li], w[li])): out[key].append(x)
    I.append(np.arange(L).reshape(-1, 3) + n); n += L
out = {k: np.concatenate(x) for k, x in out.items()}; I = np.concatenate(I)
key = np.concatenate([np.round(out['P'], 5), np.round(out['N'], 2), np.round(out['T'], 4), out['m'][:, None]], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); I = inv.ravel()[I].reshape(-1, 3); I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]; out = {k: x[first] for k, x in out.items()}
mats = [dict(tex=f'figure/{i}', rough=1., metal=0., glow=0.) for i in range(4)]; bodies = [dict(p=-1 if a[1] is None else ID[a[1]], t=np.round(POS[a[0]] - (POS[a[1]] if a[1] else 0), 5).tolist(), q=[0, 0, 0, 1], **({'j': [a[0], np.round(a[3], 5).tolist(), 6 + i]} if a[3] else {})) for i, a in enumerate(J)]
pickle.dump(dict(out, I=I, mats=mats, bodies=bodies), open(C + 'figure.pkl', 'wb')); print('points', len(out['P']), 'triangles', len(I), 'bones', len(J), 'height', out['P'][:, 1].max().round(3))
