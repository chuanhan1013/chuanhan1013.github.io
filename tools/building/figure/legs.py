"""Trousers with seams, hems and the folds that gather over the shoes; shoes with a tongue, eyelets and crossed laces."""
import os, sys; sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from paths import WORK
from shapes import *
from shirt import source, edge
GREY, GREYT, WHITE, SOLE, LACE = np.array([.33, .315, .295]), np.array([.23, .22, .205]), np.array([.62, .61, .59]), np.array([.50, .49, .465]), np.array([.72, .71, .69])
def leg(V, F, s, levels=3):
    V, F = dense(V, F, levels); N = normals(V, F); y = V[:, 1]; b = np.linspace(.07, .64, 40); mid = [np.interp(y, b, np.convolve(np.pad([(V[np.abs(y - q) < .02, k].max() + V[np.abs(y - q) < .02, k].min()) / 2 for q in b], 2, mode='edge'), np.ones(5) / 5, 'valid')) for k in (0, 2)]
    R = np.c_[V[:, 0] - mid[0], np.zeros(len(V)), V[:, 2] - mid[1]]; ps = np.arctan2(R[:, 0] * s, R[:, 2]); out = unit(R); outer = step((N * out).sum(1), -.1, .35); S = np.c_[ps * .085, y]; d = np.zeros(len(V)); hem = edge(ps[outer > .5], y[outer > .5], (-math.pi, math.pi, 240)); dh = y - hem(ps)
    # ps: 0 front, + outside, - inside. The cloth breaks over the shoe, hangs from the knee and pulls at the hip
    for p0, y0, p1, y1, w, h, g in ((-2.3, .118, .75, .168, .0145, .0056, -.012), (2.5, .122, -.35, .205, .0150, .0050, .014), (-2.6, .205, .1, .238, .0150, .0038, -.012), (1.2, .150, 3.05, .118, .0130, .0044, .009), (3.0, .215, 1.0, .262, .0150, .0036, -.010), (-3.1, .165, -1.5, .205, .0130, .0036, .008),
        (.20, .255, .42, .560, .0145, .0040, .010), (-.80, .275, -.40, .470, .0140, .0036, -.010), (1.30, .270, 1.00, .540, .0150, .0042, .010), (2.25, .280, 1.95, .560, .0150, .0040, -.009), (-2.25, .260, -2.45, .530, .0145, .0036, .008), (-1.5, .590, .35, .500, .0125, .0050, .012), (-1.6, .545, -.35, .430, .0120, .0042, -.010), (-1.7, .600, -2.9, .520, .0120, .0040, .008), (.1, .330, 1.5, .385, .0130, .0030, -.010)): d += h * fold(S, (p0 * .085, y0), (p1 * .085, y1), w, g)
    d += .0014 * noise(V * [s, 1, 1], .05, 31) + .0005 * noise(V, .018, 32); d *= .35 + .65 * step(dh, .003, .022); d += .0035 * step(dh, .035, .005); W = V + out * (1.15 * d)[:, None]; N2 = normals(W, F); e = np.zeros(len(V)); th = np.zeros(len(V)); arc = ps * .078
    def sew(dist, along, on):
        nonlocal e, th
        a, t = stitch(dist, along, .0095, .0012); e += a * on; th = np.maximum(th, t * on)
    sew(dh - .0165, arc, outer); e += outer * (.0010 * step(dh, .0195, .0175) - .0007 * bell(dh - .0190, .0012)) + outer * .0005 * step(dh, .018, .012) * noise(np.c_[arc, 0 * dh, dh], .008, 33)
    for c, one in ((1.45, True), (-1.60, False)):       # outside seam, inside seam
        q = (ps - c) * .078; e += outer * (-.0013 * bell(q, .0012) + .0006 * bell(q - .0035, .0028))
        if one: sew(q - .0060, y, outer)
    k = th[:, None]; col = GREY * (1 - k) + GREYT * k; return W + N2 * e[:, None], F, np.clip(col * (1 + .05 * noise(V, .04, 34) + .04 * noise(V, .008, 35))[:, None], 0, 1), np.full(len(V), .88)
def shoe(up, sole, s):
    """`up`, `sole`: plain shapes of the source. Measured from the middle of the shoe: x outwards, z to the toe."""
    V, F = dense(*up, 3); N = normals(V, F); cx = s * .109; x, y, z = (V[:, 0] - cx) * s, V[:, 1], V[:, 2]; e = np.zeros(len(V)); th = np.zeros(len(V)); top = step(N[:, 1], .05, .45)
    def sew(dist, along, on=1.):
        nonlocal e, th
        a, t = stitch(dist, along, .0075, .0010); e += a * on; th = np.maximum(th, t * on)
    # the panel for the laces: a long U whose middle lies open over the tongue
    zz = np.clip(z, .050, .105); wide = .0265 - .0075 * step(z, .075, .115); panel = np.hypot(np.maximum(np.abs(x) - wide + .010, 0), z - zz) - .010; throat = np.hypot(np.maximum(np.abs(x) - .0075, 0), z - np.clip(z, -.02, .096)) - .0035
    e += top * (.0021 * step(panel, .0008, -.0008) - .0030 * step(throat, .0006, -.0012)); sew(panel + .0032, z, top); sew(throat - .0030, z, top * (z < .094))
    # toe cap, side panel, heel tab
    toe = z - .1165 + .42 * x ** 2 / .05; e += .0016 * step(toe, -.0008, .0008); sew(toe - .0032, x); sew(toe - .0062, x); q = np.where(np.abs(x) > .02, z + .012 + 1.1 * (y - .075), 9); e += (1 - top) * .0015 * step(q, .0008, -.0008); sew(q + .0032, y, 1 - top); heel = np.maximum(np.abs(x) - .017, -(z + .060)); on = z < -.05; e += on * .0016 * step(np.abs(x) - .015, .0008, -.0008); sew(np.where(on, np.abs(x) - .0118, 9), y)
    e += .0004 * noise(V, .012, 41); W = V + N * e[:, None]; k = th[:, None]; parts = [(W, F, (WHITE * (1 - k) + WHITE * .72 * k) * (1 + .03 * noise(V, .02, 42))[:, None], np.full(len(V), .50))]
    tree = cKDTree(np.c_[x, z][N[:, 1] > .15]); H = W[N[:, 1] > .15]
    def on(px, pz, up=0.): _, i = tree.query([px, pz], k=12); p = H[i].mean(0); return np.array([cx + s * px, p[1] + up, pz])
    rows = [.100, .086, .072, .058]; ex = lambda pz: .0150 + .0035 * step(pz, .10, .06); lace = lambda P, r=.0031: (*tube(P, r, 12, .62), LACE, .75)
    def path(pts, n=26):
        from scipy.interpolate import CubicSpline
        pts = np.array(pts); t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]; return CubicSpline(t, pts)(np.linspace(0, t[-1], n))
    for z0 in rows:
        for a in (-1, 1): c = on(a * ex(z0), z0, .0012); R = np.linspace(0, 2 * np.pi, 25); parts.append((*tube(np.c_[c[0] + .0036 * np.cos(R), np.full(25, c[1]) - a * s * .0036 * np.cos(R) * .45, c[2] + .0036 * np.sin(R)], .0011, 8), np.array([.42, .42, .42]), .3))
    a = ex(rows[0]); parts.append(lace(path([on(-a, rows[0], -.001), on(-a * .5, rows[0], .0040), on(0, rows[0], .0050), on(a * .5, rows[0], .0040), on(a, rows[0], -.001)])))
    for i in range(3):
        for k, a in enumerate((-1, 1)): lift = .0034 + .0030 * k; z0, z1 = rows[i], rows[i + 1]; parts.append(lace(path([on(a * ex(z0), z0, .0005), on(a * ex(z0) * .5, z0 * .75 + z1 * .25, .0038), on(0, (z0 + z1) / 2, lift), on(-a * ex(z1) * .5, z0 * .25 + z1 * .75, .0038), on(-a * ex(z1), z1, .0005)])))
    # the bow
    k = on(0, .049, .0060); parts.append((*solid(lambda P: ellipsoid(P, (0, 0, 0), (.0062, .0042, .0052)), (-.008, -.006, -.007), (.008, .006, .007), .0008), LACE, .75)); parts[-1] = (parts[-1][0] + k, *parts[-1][1:])
    for a in (-1, 1): parts.append(lace(path([k, k + [a * .012, .0070, .004], on(a * .024 * s, .064, .0085), on(a * .0280 * s, .054, .0055), on(a * .018 * s, .046, .0055), k + [0, .001, 0]], 40), .0028)); parts.append(lace(path([k, on(a * .012 * s, .064, .0085), on(a * .021 * s, .080, .0050), on(a * .024 * s, .090, .0030)], 30), .0026))
    V, F = dense(*sole, 3); N = normals(V, F); y = V[:, 1]; lo, hi = y.min(), y.max(); side = step(np.abs(N[:, 1]), .75, .4); arc = np.arctan2(V[:, 0] - cx, V[:, 2]) * .11; e = side * (-.0013 * bell(y - hi + .0085, .0012) - .0009 * bell(y - lo - .0095, .0011) + .0007 * step(y, lo + .0085, lo + .0075) * np.sign(np.sin(arc / .0040 * np.pi)) * step(V[:, 2], .045, .07)); parts.append((V + N * e[:, None], F, np.tile(SOLE, (len(V), 1)), np.full(len(V), .62))); return join(*parts)
def legs():
    src = source(); out = {}
    for L, s in (('L', 1), ('R', -1)):
        p = {m: (V, F) for a, m, V, F in src if a == f'Leg.{L}' and 'Chalk' not in m}; g = lambda w: next(v for k, v in p.items() if w in k); out['leg' + L] = leg(*g('grey'), s); out['shoe' + L] = shoe(g('Sneaker'), g('Rubber'), s)
    return out
if __name__ == '__main__':
    import time; t = time.time(); o = legs(); print({k: len(v[0]) for k, v in o.items()}, round(time.time() - t, 1)); peek(list(o.values()), WORK + 'l1.png', [(.45, .34, 1.7, .15, 0), (.5, .07, .70, .36, .02), (2.4, .30, 1.6, .15, 0)], 600, 14); print(round(time.time() - t, 1))
