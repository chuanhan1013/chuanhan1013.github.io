"""The basketball kit: a jersey with ribbed edges and side panels, loose shorts, bare shoulders and legs, crew socks.
Unlike the other clothes it is made from distance fields, in the axes of the finished figure (joints as in figure.py)."""
import os, sys; sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from paths import WORK
from shapes import *
from PIL import Image, ImageDraw
WHITE, RED, SOCK = np.array([.70, .69, .665]), np.array([.36, .020, .034]), np.array([.72, .71, .69])
super_ = lambda x, z, a, b, n=2.35: (np.abs(x / a) ** n + np.abs(z / b) ** n) ** (1 / n)
def spline(y, ys, vs):
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(ys, vs)(np.clip(y, ys[0], ys[-1]))
# ---- the body under the jersey: from the shoulders to the hips
Y = [.56, .62, .70, .78, .86, .93, .98, 1.02]; HALF, DEEP = [.137, .134, .129, .126, .127, .129, .125, .112], [.098, .095, .090, .086, .086, .086, .080, .068]
def body(P):
    x, y, z = P[..., 0], P[..., 1], P[..., 2]; a, b = spline(y, Y, HALF), spline(y, Y, DEEP); z = z - .004 - .004 * bell(y - .90, .09)
    side = (super_(x, z, a, b) - 1) * np.minimum(a, b) * 1.05; top = (y - (1.036 - .13 * np.abs(x) - .9 * z * z)) * .95; return smax(side, top, .030)
def bust():
    """Neck, collarbones and what the arm holes leave open."""
    def f(P): n = capsule(P, (0, .97, -.002), (0, 1.17, 0), .0500, .0425); q = P; arm = np.minimum(capsule(q, (.05, .980, 0), (.128, .978, 0), .0385, .0345), capsule(q, (-.05, .980, 0), (-.128, .978, 0), .0385, .0345)); pit = np.minimum(capsule(q, (.07, .930, 0), (.130, .950, 0), .030, .022), capsule(q, (-.07, .930, 0), (-.130, .950, 0), .030, .022)); return smin(smin(body(P) + .0065, n, .022), smin(arm, pit, .015), .014)
    V, F = solid(f, (-.18, .80, -.10), (.18, 1.16, .105), .0022); V = relax(V, F, 2, .4); keep = (V[F][:, :, 1] > .815).all(1) & (V[F][:, :, 1] < 1.150).all(1); F = F[keep]; used = np.unique(F); mp = np.zeros(len(V), int); mp[used] = np.arange(len(used)); V, F = V[used], mp[F]
    N = normals(V, F); x, y, z = V.T; d = np.zeros(len(V))
    for s in (-1, 1): q = capsule(V, (s * .016, 1.004, .078), (s * .088, 1.020, .050), 0); d += .0020 * bell(q, .012)      # collarbones
    d -= .0022 * bell(np.hypot(x, y - 1.004), .011) * (z > 0); return V + N * d[:, None], F
# ---- jersey: where it is cut
def cuts(P):
    """Distance to the nearest edge: neck, arm holes (positive = cloth)."""
    x, y, z = P[..., 0], P[..., 1], P[..., 2]; f = step(z, -.03, .05); neck = ((1.018 - .034 * f) + .052 * (np.abs(x) / .060) ** (2.0 - .3 * f) - y) * .72
    hole = (np.hypot((np.abs(x) - .157) / .058, (y - .952) / .073) - 1) * .058; hole = np.where(y > .952, np.minimum(hole, (.157 - .058 - np.abs(x)) + .35 * np.maximum(y - 1.0, 0)), hole); return neck, hole
def letters(text='NTU', w=420, h=150):
    """Straight varsity letters with cut corners -> picture 0..1"""
    k = 4; im = Image.new('L', (w * k, h * k)); d = ImageDraw.Draw(im); W, H, T, c = 118 * k, 150 * k, 33 * k, 14 * k; gap = 33 * k; p = lambda x0, pts: [(x0 + a, b) for a, b in pts]
    x = 0; d.polygon(p(x, [(0, 0), (T + 6 * k, 0), (W - T, H * .62), (W - T, 0), (W, 0), (W, H), (W - T - 6 * k, H), (T, H * .38), (T, H), (0, H)]), 255)
    x += W + gap; d.polygon(p(x, [(0, 0), (W, 0), (W, T), (W / 2 + T / 2, T), (W / 2 + T / 2, H), (W / 2 - T / 2, H), (W / 2 - T / 2, T), (0, T)]), 255)
    x += W + gap; d.polygon(p(x, [(0, 0), (T, 0), (T, H - T - c * .5), (T + c * .5, H - T), (W - T - c * .5, H - T), (W - T, H - T - c * .5), (W - T, 0), (W, 0), (W, H - c), (W - c, H), (c, H), (0, H - c)]), 255)
    return np.asarray(im.resize((w, h), Image.LANCZOS), float) / 255
def panel(x, z, y, wide): th = np.abs(np.arctan2(np.abs(x), z + .004) - math.pi / 2 - .04); return th * np.hypot(x, z) - wide      # distance to the coloured stripe at the side
def jersey(h=.0013):
    low = .588
    def f(P): d = np.abs(body(P)) - .0019; n, a = cuts(P); return smax(smax(d, -np.minimum(n, a), .0012), low - P[..., 1], .0014)
    V, F = solid(f, (-.142, low - .006, -.108), (.142, 1.052, .112), h); V = relax(V, F, 3, .45); N = normals(V, F); x, y, z = V.T; th = np.arctan2(x, z); out = unit(V * [1, 0, 1]); outer = (N * out).sum(1) + .7 * np.maximum(N[:, 1], 0); outer = step(outer, -.05, .35) * (body(V) > -.0006); n, a = cuts(V); edge = np.minimum(n, a); arc = th * .115; S = np.c_[arc, y]; d = np.zeros(len(V))
    # it hangs from the shoulders and is a size too big: long folds, a few pulled from the arm holes, slack over the waist
    fall = step(y, .95, .66)
    for k, (t, w, g, lean) in enumerate(((.35, .013, .0034, .05), (.80, .015, .0050, .04), (1.18, .014, .0042, -.05), (1.85, .017, .0050, .04), (2.35, .018, .0046, -.04), (2.85, .016, .0036, .03), (-.42, .013, .0036, -.05), (-.86, .015, .0048, -.03), (-1.25, .014, .0044, .05), (-1.90, .017, .0048, -.04), (-2.42, .018, .0044, .04), (-2.90, .015, .0034, -.03))): q = (th - t - lean * (1 - y) * 4) * .115 + .006 * noise(V, .11, 51); d += g * fall * (bell(q, w) - .5 * bell(np.abs(q) - 1.7 * w, w)) * (.8 + .2 * np.sin(k * 2.3 + y * 9))
    for s in (-1, 1):
        for p, q, w, g, sag in (((1.10, .880), (.50, .800), .0085, .0040, .010), ((1.22, .850), (.72, .735), .0095, .0036, -.012), ((1.95, .880), (2.55, .800), .0090, .0038, .011), ((1.2, .690), (.55, .655), .0085, .0034, .008), ((2.0, .680), (2.7, .650), .0095, .0034, -.008), ((.40, .940), (.92, .905), .0070, .0022, .004)): d += g * fold(S, (s * p[0] * .115, p[1]), (s * q[0] * .115, q[1]), w, sag * s)
    d += .0010 * noise(V, .045, 52) + .0004 * noise(V, .016, 53); dh = y - low; calm = (.25 + .75 * step(edge, .006, .035)) * (.45 + .55 * step(dh, .004, .03)); W = V + out * (d * calm)[:, None]; N2 = normals(W, F); e = np.zeros(len(V)); col = np.tile(WHITE, (len(V), 1)).astype(float); rough = np.full(len(V), .74); thread = np.zeros(len(V))
    def dye(m, c): nonlocal col; m = np.clip(m, 0, 1)[:, None]; col = col * (1 - m) + np.asarray(c) * m
    # side panels with a fine line beside them
    under = step(y, .905, .885); q = panel(x, z, y, .017 + .010 * step(y, .86, .60)); dye(step(q, .0006, -.0006) * under, RED); dye(step(np.abs(q - .0062), .0022, .0012) * under, RED); e -= .0006 * bell(q, .0010) * under * outer
    # letters on the chest
    im = letters(); hh, ww = im.shape; tall = .058; wide = tall * ww / hh * .97; arcx = np.arctan2(x, z + .02) * .118; u, v = arcx / wide + .5, (y - (.862 + 0 * x)) / tall; ink = map_coordinates(im, [np.clip(1 - v, 0, 1) * (hh - 1), np.clip(u, 0, 1) * (ww - 1)], order=1) * (u > 0) * (u < 1) * (v > 0) * (v < 1) * (z > 0) * (outer > .5); dye(ink, RED); e += .0005 * ink; rough -= .16 * ink
    # ribbed edges, sewn on; the hem
    along = np.where(n < a, np.arctan2(x, z) * .062, np.arctan2(y - .952, z) * .068); trim = step(edge, .0100, .0092); dye(trim, RED); e += outer * trim * (.0012 + .00030 * np.cos(along / .0026 * 2 * np.pi)); e -= .0009 * outer * bell(edge - .0104, .0009)
    def sew(dist, run, on):
        nonlocal e, thread
        g, t = stitch(dist, run, .0072, .0010); e += g * on; thread = np.maximum(thread, t * on)
    sew(edge - .0136, along, outer); sew(dh - .0135, arc, outer); e -= .0006 * outer * bell(dh - .0152, .0011)
    # open mesh of a sports cloth, only as a hint
    e += .00013 * outer * (1 - trim) * np.cos(arc / .0034 * 2 * np.pi) * np.cos(y / .0034 * 2 * np.pi); dye(thread * .35, col.mean(0) * .6); W = W + N2 * e[:, None]; return W, F, np.clip(col * (1 + .03 * noise(V, .04, 54))[:, None], 0, 1), rough
def shorts(h=.0018):
    low, top = .392, .655; hip, knee = np.array([.060, .600, .002]), np.array([.088, .370, .002])
    def tube_(P, s): q = P * [s, 1, 1]; t = np.clip((hip[1] - q[..., 1]) / (hip[1] - knee[1]), -.4, 1.2); cx = hip[0] + (knee[0] - hip[0]) * t; r = .0655 + .0125 * t; return (super_(q[..., 0] - cx, q[..., 2] - .002, r, r * 1.10, 2.2) - 1) * r
    def shape(P):
        y = P[..., 1]; slim = 1 - .10 * step(y, .592, .625); pel = np.maximum((super_(P[..., 0], P[..., 2] - .002, .1235 * slim, .0880 * slim) - 1) * .0900, .572 - y); return smin(smin(tube_(P, 1), tube_(P, -1), .010), pel, .022)
    def f(P): return smax(smax(np.abs(shape(P)) - .0020, low + .006 * np.cos(np.arctan2(np.abs(P[..., 0]) - .088, P[..., 2])) - P[..., 1], .0014), P[..., 1] - top, .002)
    V, F = solid(f, (-.182, low - .012, -.112), (.182, top + .004, .116), h); V = relax(V, F, 3, .45); N = normals(V, F); s = np.sign(V[:, 0] + 1e-9); x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]; t = np.clip((hip[1] - y) / (hip[1] - knee[1]), 0, 1.2); cx = (hip[0] + (knee[0] - hip[0]) * t) * step(-y, -.62, -.56); ps = np.arctan2(x - cx, z); out = unit(np.c_[(x - cx) * s, 0 * x, z]); outer = step((N * out).sum(1), -.05, .35) * (shape(V) > -.0006); S = np.c_[ps * .078, y]; d = np.zeros(len(V))
    for p0, y0, p1, y1, w, g, sag in ((.25, .405, .15, .600, .0125, .0050, .010), (-.75, .410, -.35, .560, .0120, .0040, -.010), (1.05, .405, .85, .610, .0130, .0052, .010), (2.0, .405, 1.8, .600, .0140, .0050, -.010), (2.75, .410, 2.6, .590, .0130, .0044, .010), (-2.4, .405, -2.5, .560, .0130, .0040, .008), (-1.2, .560, .55, .500, .0110, .0044, .012), (-1.3, .520, .10, .445, .0110, .0038, -.010), (-1.7, .570, -2.9, .505, .0115, .0040, .008), (1.6, .420, 1.45, .600, .0110, .0034, .006)): d += g * fold(S, (p0 * .078, y0), (p1 * .078, y1), w, sag)
    d += .0013 * noise(V, .05, 61) + .0004 * noise(V, .017, 62); hem = low + .006 * np.cos(np.arctan2(x - .088, z)); dh = y - hem; W = V + out * (d * (.5 + .5 * step(dh, .004, .03)) * step(-y, -.65, -.62))[:, None]; N2 = normals(W, F); e = np.zeros(len(V)); th = np.zeros(len(V)); col = np.tile(WHITE, (len(V), 1)).astype(float); arc = ps * .078
    def dye(m, c): nonlocal col; m = np.clip(m, 0, 1)[:, None]; col = col * (1 - m) + np.asarray(c) * m
    q = np.abs(ps - 1.53) * .078 - (.017 + .012 * step(y, .62, .40)); dye(step(q, .0006, -.0006), RED); dye(step(np.abs(q - .0062), .0022, .0012), RED); e -= .0006 * bell(q, .001) * outer; band = step(dh, .0092, .0084); dye(band, RED); e -= .0008 * outer * bell(dh - .0092, .0009); g, tt = stitch(dh - .0125, arc, .0072, .0010); e += g * outer; th = tt * outer
    e += .00013 * outer * np.cos(arc / .0034 * 2 * np.pi) * np.cos(y / .0034 * 2 * np.pi); dye(th * .35, WHITE * .6); W = W + N2 * e[:, None]; return W, F, np.clip(col * (1 + .03 * noise(V, .04, 63))[:, None], 0, 1), np.full(len(V), .74)
HIP, KNEE, ANKLE = np.array([.062, .615, 0.]), np.array([.086, .345, 0.]), np.array([.104, .105, -.02])
def limb(skin, h=.0016):
    """The left leg from under the shorts into the shoe, with its sock."""
    top = .212
    def f(P):
        d = smin(capsule(P, HIP, KNEE + [0, .02, 0], .052, .0425), capsule(P, KNEE - [0, .02, .001], ANKLE, .0385, .0265), .022); d = smin(d, ellipsoid(P, KNEE + [.001, .002, .0155], (.026, .031, .028)), .012); d = smin(d, ellipsoid(P, (.093, .262, -.017), (.032, .062, .030)), .018); sock = step(P[..., 1], top + .001, top - .001); return d - .0030 * sock
    V, F = solid(f, (.03, .085, -.075), (.155, .470, .070), h); V = relax(V, F, 2, .4); keep = ((V[F][:, :, 1] > .088) & (V[F][:, :, 1] < .466)).all(1); F = F[keep]; used = np.unique(F); mp = np.zeros(len(V), int); mp[used] = np.arange(len(used)); V, F = V[used], mp[F]; N = normals(V, F); x, y, z = V.T; d = np.zeros(len(V)); ps = np.arctan2(x - np.interp(y, [.105, .345], [.104, .086]), z + .008)
    sock = step(y, top + .0008, top - .0008); col = np.tile(skin, (len(V), 1)) * (1 - sock[:, None]) + SOCK * sock[:, None]; cuff = step(y, .172, .176)
    for a in (.200, .188): m = (step(np.abs(y - a), .0036, .0028) * sock)[:, None]; col = col * (1 - m) + RED * m
    d += sock * (.00060 * np.cos(ps * 44) * (.35 + .65 * cuff)) - .0008 * sock * bell(y - .172, .0012); d += (1 - sock) * (.0007 * bell(np.hypot(x - .086, y - .325), .018) * (z > 0) - .0010 * bell(np.hypot((x - .086) / 1.5, y - .318), .0045) * (z > 0)); S = np.c_[ps * .033, y]
    for p0, y0, p1, y1 in ((-1.2, .120, 1.3, .132), (2.8, .118, .4, .146), (-2.8, .135, -.5, .152)): d += sock * .0024 * fold(S, (p0 * .033, y0), (p1 * .033, y1), .0055, .003)
    warm = .35 * bell(np.linalg.norm((V - KNEE - [0, -.005, .035]) / [1, 1.2, 1], axis=1), .022) * (1 - sock); col = col * (1 - warm[:, None]) + np.array([.50, .235, .155]) * warm[:, None]; return V + N * d[:, None], F, col, np.where(sock > .5, .86, .52)
def kit(skin):
    V, F = bust(); return dict(jersey=jersey(), shorts=shorts(), limb=limb(skin), bust=(V, F, np.tile(skin, (len(V), 1)), np.full(len(V), .52)))
if __name__ == '__main__':
    import time; t = time.time(); skin = np.array([.50, .30, .19]); bpy.ops.wm.read_factory_settings(use_empty=True); o = kit(skin); L = o['limb']; o['limbR'] = (*mirror(*L[:2]), *L[2:]); print({k: len(v[0]) for k, v in o.items()}, round(time.time() - t, 1)); from legs import shoe, source; src = source()
    for l, s in (('L', 1), ('R', -1)): p = {m: (V, F) for a, m, V, F in src if a == f'Leg.{l}' and 'Chalk' not in m}; g = lambda w: next(v for k, v in p.items() if w in k); o['shoe' + l] = shoe(g('Sneaker'), g('Rubber'), s)
    print(round(time.time() - t, 1)); peek(list(o.values()), WORK + 'k1.png', [(.3, .60, 2.6, .10, 0), (1.5, .60, 2.6, .1, 0), (.5, .15, 1.0, .25, .05)], 640, 12); print(round(time.time() - t, 1))
