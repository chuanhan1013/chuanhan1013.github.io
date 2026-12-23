"""The head: hair with strands that run along every lock, and the skin with a soft relief of brows, lids and lips."""
import os, sys; sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from paths import WORK
from shapes import *
from shirt import source
BLACK = np.array([.012, .011, .013]); BACK, FRONT = 1.36, .98
def deeper(V, back, front):
    """From the side the head was flat."""
    z = V[:, 2]; V = V.copy(); V[:, 2] = z * (back + (front - back) * step(z, -.05, .05)); return V
def rings_of(V, F):
    """Points of a closed tube as (rings, around): ring after ring from its first end, all starting on one line."""
    near = [set() for _ in V]
    for a, b, c in F: near[a] |= {b, c}; near[b] |= {a, c}; near[c] |= {a, b}
    # its two ends are the points with many neighbours
    ends = np.argsort([-len(x) for x in near])[:2]; level = {int(ends[0]): 0}; now = [int(ends[0])]; out = []
    while now:
        nxt = []
        for a in now:
            for b in near[a]:
                if b not in level and b != ends[1]: level[b] = level[a] + 1; nxt.append(b)
        now = nxt
        if not now: break
        ring = set(now); prev = out[-1] if out else None
        if prev is None: first = now[0]
        else: links = [b for b in near[prev[0]] if b in ring]; first = min(links, key=lambda b: np.linalg.norm(V[b] - V[prev[0]]))
        around = [first]; ways = [b for b in near[first] if b in ring]
        if prev is None: step_to = ways[0]
        else: step_to = min(ways, key=lambda b: np.linalg.norm(V[b] - V[prev[1]]))
        while step_to is not None: around.append(step_to); step_to = next((b for b in near[around[-1]] if b in ring and b not in (around[-2],) and b not in around), None)
        out.append(around)
    assert len({len(r) for r in out}) == 1 and sum(map(len, out)) == len(V) - 2, sorted({len(r) for r in out}); return np.array(out), int(ends[0]), int(ends[1])
def lock(V, F, seed, levels=2):
    """A lock is a stack of rings: the last two points are its ends. Strands follow the rings' points from end to end."""
    ids, first, last = rings_of(V, F); rings, seg = ids.shape; rng = np.random.default_rng(seed); G = V[ids]
    from scipy.interpolate import CubicSpline
    up = 5; m = seg * up; k = rings * 2; a = np.arange(seg + 1) / seg; r = np.arange(rings) / (rings - 1); H = CubicSpline(a, np.concatenate([G, G[:, :1]], 1), axis=1, bc_type='periodic')(np.arange(m) / m); H = CubicSpline(r, H, axis=0)(np.linspace(0, 1, k))
    c = H.mean(1, keepdims=True); R = H - c; along = np.linspace(0, 1, k)[:, None]; ang = np.arange(m)[None] / m * 2 * np.pi; drift = .55 * np.sin(along * 3.1 + rng.uniform(0, 6)) + .25 * np.sin(along * 7 + rng.uniform(0, 6)); e = np.zeros((k, m))
    for f, h in ((5, .34), (8, .30), (13, .26), (21, .20), (34, .12)):
        p = rng.uniform(0, 6); w = np.sin(f * (ang + drift * .35) + p + .8 * np.sin(along * (4 + f * .3) + p)); e += h * (1 - np.abs(w)) ** 1.5 * (.65 + .35 * np.sin(along * 9 + p * 2 + ang * 2))
    fade = step(np.minimum(along, 1 - along), 0, .10); e = (e - e.mean()) * fade; depth = np.minimum(np.linalg.norm(R, axis=2).mean(1, keepdims=True) * .11, .0030); H = H + unit(R) * (e * depth)[..., None]; W = np.concatenate([H.reshape(-1, 3), V[[first, last]]]); i, j = np.arange(k - 1)[:, None] * m + np.arange(m), np.arange(k - 1)[:, None] * m + (np.arange(m) + 1) % m; T = [np.c_[i.ravel(), j.ravel(), (j + m).ravel()], np.c_[i.ravel(), (j + m).ravel(), (i + m).ravel()]]; q = np.arange(m)
    s, t = len(W) - 2, len(W) - 1; T += [np.c_[(q + 1) % m, q, np.full(m, s)], np.c_[q + (k - 1) * m, (q + 1) % m + (k - 1) * m, np.full(m, t)]]; W, T = orient(W, np.concatenate(T))
    shade = np.r_[(1.1 + 1.0 * np.clip(e * 1.6, -.8, 1.4)).ravel(), 1, 1]; return W, T, BLACK * shade[:, None], np.full(len(W), .50)
def lock_low(V, F, around=11, along=13):
    """The same lock with few points, and its surface laid flat: width around, length along, in metres."""
    from scipy.interpolate import CubicSpline
    ids, first, last = rings_of(V, F); G = V[ids]; rings, seg = ids.shape; r = np.arange(rings) / (rings - 1); m, k = around, along; H = CubicSpline(np.arange(seg + 1) / seg, np.concatenate([G, G[:, :1]], 1), axis=1, bc_type='periodic')(np.arange(m) / m); H = CubicSpline(r, H, axis=0)(np.linspace(0, 1, k) ** 1.0); c = H.mean(1, keepdims=True); H = c + (H - c) * 1.03
    W = np.concatenate([H.reshape(-1, 3), V[[first, last]]]); wide = np.linalg.norm(np.roll(H, -1, 1) - H, axis=2).sum(1); long = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c[:, 0], axis=0), axis=1))]; T, U = [], []; at = lambda i, j: ((j / m - .5) * wide.max() * (.35 + .65 * wide[i] / wide.max()), long[i])
    for i in range(k - 1):
        for j in range(m): a, b, c2, d = i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j; T += [(a, b, c2), (a, c2, d)]; U += [(at(i, j), at(i, j + 1), at(i + 1, j + 1)), (at(i, j), at(i + 1, j + 1), at(i + 1, j))]
    for j in range(m): T += [((j + 1) % m, j, len(W) - 2), (j + (k - 1) * m, (j + 1) % m + (k - 1) * m, len(W) - 1)]; U += [(at(0, j + 1), at(0, j), (at(0, j + .5)[0], -.003)), (at(k - 1, j), at(k - 1, j + 1), (at(k - 1, j + .5)[0], long[-1] + .003))]
    T, U = np.array(T), np.array(U, float)
    if volume(W, T) < 0: T, U = T[:, ::-1], U[:, ::-1]
    return W, T, U
def cap(V, F):
    """The short hair under the locks: strands run from the crown down."""
    V, F = dense(V, F, 1); N = normals(V, F); top = np.array([.012, 1.30, -.045]); a = np.arctan2(V[:, 0] - top[0], V[:, 2] - top[2]); low = (top[1] - V[:, 1]); e = np.zeros(len(V))
    for f, h, p in ((28, .4, 1.), (47, .35, 2.2), (83, .25, .4)): e += h * (1 - np.abs(np.sin(f * .5 * (a + .05 * np.sin(low * 40 + p)) + p))) ** 1.4
    e = (e - e.mean()) * step(low, .0, .05); return V + N * (e * .0016)[:, None], F, BLACK * (1 + .5 * np.clip(e * 1.5, -.6, 1))[:, None], np.full(len(V), .55)
def skin(V, F, on_face, FACE, PLAIN, tone, linear, levels=2):
    """`on_face`: place in the square of the face picture, 0..1 from its lower left corner; FACE: that picture."""
    V, F = dense(V, F, levels); N = normals(V, F); q = on_face(V[:, 0], V[:, 1] - 1.103); S = len(FACE); at = [np.clip((1 - q[:, 1]) * S - .5, 0, S - 1.01), np.clip(q[:, 0] * S - .5, 0, S - 1.01)]; get = lambda im: map_coordinates(im, at, order=1)
    from scipy.ndimage import gaussian_filter
    g = FACE.mean(2); dark = np.clip((gaussian_filter(g, 9) - gaussian_filter(g, .8)) / .25, -1, 1); y, x = np.mgrid[:S, :S]; brow = dark * (y > 195) * (y < 240); lids = dark * (y > 240) * (y < 262); lips = dark * (y > 350) * (y < 400) * (np.abs(x - 235) < 70)
    # a fold of the lid above each eye
    face = step(N[:, 2], .1, .45); d = face * (.0006 * np.clip(get(brow), 0, 1) - .0008 * np.clip(get(lids), 0, 1) - .0016 * np.clip(get(lips), 0, 1))
    lens = lambda cx, cy, w, up, down: np.clip(1 - np.abs(x - cx) / w, 0, 1) ** .55 * np.where(y < cy, up, down) - np.abs(y - cy)
    eyes = sum(step(lens(235 + k * 78, 270, 39, 20, 17), -1.5, 3.5) for k in (-1, 1)); t = np.clip((.3 - N[:, 2]) / .5, 0, 1)[:, None]; col = np.stack([get(FACE[..., k]) for k in range(3)], 1); inside = (q > .01).all(1) & (q < .99).all(1); col = np.where(inside[:, None], col, PLAIN); col = tone(linear(col * (1 - t) + PLAIN * t)); rough = .52 + .48 * get(eyes) * face - .10 * np.clip(get(lips * 1.), 0, 1)     # the light in the eyes is painted: any other makes one of them cloudy
    # short hair fades out down the nape and behind the ears
    fade = step(-V[:, 2], -.012, .035) * step(V[:, 1], 1.088, 1.165) * step(N[:, 1], -.75, -.2); grain = .5 + .5 * noise(V, .0035, 77); col = col * (1 - fade * (.50 + .22 * grain))[:, None] + np.array([.012, .009, .008]) * fade[:, None]
    # ears: a second, inner rim
    ear = step(np.abs(V[:, 0]), .112, .122); warm = ear * step(V[:, 2], .02, -.0); col = col * (1 - .35 * warm[:, None] * np.array([0, .45, .5])); d += .00025 * noise(V, .02, 51); return V + N * d[:, None], F, np.clip(col, 0, 1), rough
def head(*face, which=('skin', 'hair')):
    src = [(m, V, F) for p, m, V, F in source() if p == 'Head']; out = {}; k = 0
    for m, V, F in src:
        if ('hair' if 'Ink' in m else 'skin') not in which: continue
        if 'Ink' not in m: out['skin' if len(V) > 5000 else f'ear{len(out)}'] = skin(deeper(V, BACK, 1.12), F, *face)
        elif len(V) > 5000: out['cap'] = cap(deeper(V, 1.34, FRONT), F)
        else: out[f'lock{k}'] = lock(deeper(V, 1.34, FRONT), F, k); k += 1
    return out
if __name__ == '__main__':
    import time; from face import on_face, FACE, PLAIN, tone, linear
    t = time.time(); o = head(on_face, FACE, PLAIN, tone, linear); print(len(o), sum(len(v[0]) for v in o.values()), round(time.time() - t, 1)); peek(list(o.values()), WORK + 'hd1.png', [(.3, 1.22, .95, .06, 0), (1.57, 1.22, .95, .06, 0), (2.7, 1.24, .95, .25, 0)], 620, 14); print(round(time.time() - t, 1))
