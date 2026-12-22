"""Fits 1-2 capsules per link of the FR3 to its visual mesh (every vertex inside, minimum volume)."""
import sys, re, numpy as np
from multiprocessing import Pool
from scipy.optimize import minimize
A = sys.argv[1] + '/assets/'
FILES = {i: [f'link{i}'] for i in range(8)}
def verts(i):
    v = [l.split()[1:4] for l in open(A + f'link{i}.obj') if l.startswith('v ')]
    v = np.unique(np.array(v, float).round(3), axis=0)
    return v
def dist(V, p, q):
    u = q - p; t = np.clip((V - p) @ u / max(u @ u, 1e-9), 0, 1)
    return np.linalg.norm(V - (p + t[:, None] * u), axis=1)
def radii(x, V, k):
    c = x.reshape(k, 2, 3); D = np.stack([dist(V, *e) for e in c]); a = (D - x_r(D)).argmin(0)
    return c, np.array([D[j][a == j].max() if (a == j).any() else 0 for j in range(k)])
def x_r(D): return np.minimum(D.min(1, keepdims=True) * 0 + np.median(D, 1, keepdims=True), .12)
def cost(x, V, k):
    c, r = radii(x, V, k); L = np.linalg.norm(c[:, 1] - c[:, 0], axis=1)
    return float((np.pi * r**2 * L + 4 / 3 * np.pi * r**3).sum() * 1e3)
def fit(i):
    V = verts(i); full = V; rng = np.random.default_rng(i); V = V[rng.permutation(len(V))[:1200]]
    best = {}
    for k in (1, 2):
        b = (9e9, None)
        for s in range(14 if k == 2 else 4):
            x0 = V[rng.integers(len(V), size=2 * k)].ravel() * .7 + V.mean(0).repeat(2 * k).reshape(3, -1).T.ravel() * .3
            m = minimize(cost, x0, (V, k), method='Powell', options=dict(maxiter=12, xtol=1e-3, ftol=1e-3))
            if m.fun < b[0]: b = (m.fun, m.x)
        c, r = radii(b[1], full, k); best[k] = (cost(b[1], full, k), c, r)
    k = 2 if best[2][0] < .8 * best[1][0] else 1
    _, c, r = best[k]
    D = np.min([dist(full, *e) - rr for e, rr in zip(c, r)], axis=0)
    return i, k, best[1][0], best[2][0], c.round(3), (r + .001).round(3), D.max()
if __name__ == '__main__':
    with Pool(4) as p:
        for i, k, a, b, c, r, o in p.imap(fit, range(8)):
            print(f'// link{i}: vol1 {a:.2f} vol2 {b:.2f} outside {o:.4f}')
            for e, rr in zip(c, r): print(f'  [{i}, {e[0].tolist()}, {e[1].tolist()}, {rr}],')
