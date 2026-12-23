"""The open shirt and the T-shirt under it: a camp collar, plackets, buttons, a pocket, seams and folds, worked into the
plain shells that the figure came with."""
import os, sys; sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from paths import WORK
from shapes import *
C = WORK
NAVY, THREAD, WHITE = np.array([.0165, .0215, .046]), np.array([.050, .063, .108]), np.array([.66, .65, .62])
def source():
    """The figure's own parts, joined points, in its axes: [(part, material, V, F)]"""
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=C + 'figure.glb'); out = []
    for o in [o for o in bpy.data.objects if o.type == 'MESH']:
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bm.verts.ensure_lookup_table(); M = np.array(o.matrix_world); P = np.array([v.co for v in bm.verts]) @ M[:3, :3].T + M[:3, 3]; P = P @ BL; seen = np.zeros(len(P), bool)
        for v in bm.verts:
            if seen[v.index]: continue
            st, g, fs = [v], [], set(); seen[v.index] = True
            while st:
                x = st.pop(); g.append(x.index); fs.update(f.index for f in x.link_faces)
                for e in x.link_edges:
                    y = e.other_vert(x)
                    if not seen[y.index]: seen[y.index] = True; st.append(y)
            g = sorted(g); at = {a: i for i, a in enumerate(g)}; bm.faces.ensure_lookup_table(); F = np.array([[at[q.index] for q in bm.faces[f].verts] for f in sorted(fs)]); out.append((o.name, o.data.materials[bm.faces[next(iter(fs))].material_index].name, P[g], F))
        bm.free()
    return out
def edge(key, val, bins, low=True, soft=3, fit=0):
    """Smooth outline: the lowest (or highest) value over a running key -> function"""
    b = np.clip(((key - bins[0]) / (bins[1] - bins[0]) * bins[2]).astype(int), 0, bins[2] - 1); e = np.full(bins[2], np.inf if low else -np.inf); (np.minimum if low else np.maximum).at(e, b, val)
    x = (np.arange(bins[2]) + .5) / bins[2] * (bins[1] - bins[0]) + bins[0]; ok = np.isfinite(e)
    if fit: c = np.polynomial.Polynomial.fit(x[ok], e[ok], fit); r = np.abs(c(x[ok]) - e[ok]); g = r < np.percentile(r, 85); c = np.polynomial.Polynomial.fit(x[ok][g], e[ok][g], fit); return c
    e = np.interp(x, x[ok], e[ok]); k = np.ones(2 * soft + 1) / (2 * soft + 1); e = np.convolve(np.pad(e, soft, mode='edge'), k, 'valid'); return lambda q: np.interp(q, x, e)
def torso(V, F, levels=3):
    V, F = dense(V, F, levels); N = normals(V, F); x, y, z = V.T; th = np.arctan2(x, z); out = unit(V * [1, 0, 1]); outer = step((N * out).sum(1), -.1, .4); d = np.zeros(len(V)); S = np.c_[th * .155, y]
    front = (np.abs(th) < 1.2) & (outer > .5); hem = edge(th[outer > .5], y[outer > .5], (-math.pi, math.pi, 360)); right = edge(y[front & (x < 0)], x[front & (x < 0)], (.56, 1.06, 160), low=False, fit=5); left = edge(y[front & (x > 0)], x[front & (x > 0)], (.56, 1.06, 160), fit=5)
    # long folds that fall from the chest and the shoulder blades, wider towards the hem
    fall = step(y, .97, .66); irregular = noise(V, .11, 1)
    for k, (a, w, h, lean) in enumerate(((.80, .013, .0042, .05), (1.12, .017, .0036, -.03), (1.55, .020, .0050, .05), (1.95, .016, .0040, -.06), (2.35, .021, .0052, .04), (2.80, .018, .0038, -.04), (-.70, .015, .0044, -.05), (-1.05, .014, .0034, .06), (-1.45, .021, .0050, -.03), (-1.90, .016, .0042, .05), (-2.32, .019, .0048, -.05), (-2.78, .017, .0036, .03))): q = (th - a - lean * (1 - y) * 4) * .155 + .006 * irregular; d += h * fall * (bell(q, w) - .5 * bell(np.abs(q) - 1.7 * w, w)) * (.8 + .2 * np.sin(k * 2.1 + y * 9))
    # pulled from the armholes, and slack over the waist
    for s in (-1, 1):
        for a, b, w, h, g in (((1.30, .905), (.62, .845), .0085, .0040, .010), ((1.32, .875), (.80, .775), .0095, .0036, -.012), ((1.75, .90), (2.45, .83), .0095, .0040, .012), ((1.72, .86), (2.25, .74), .0100, .0034, -.010), ((1.2, .70), (.66, .665), .0085, .0026, .008), ((1.9, .69), (2.6, .66), .0100, .0028, -.008), ((.70, .985), (1.15, .945), .0070, .0022, .004)):
            d += h * fold(S, (s * a[0] * .155, a[1]), (s * b[0] * .155, b[1]), w, g * s)
    d += .0011 * noise(V, .045, 2) * step(y, 1.02, .9); d += .0005 * noise(V, .017, 4)
    u, v = (th - .87) * .135 - .1 * (y - .865), y - .858; w, h = .0250, .0310; d *= 1 - .85 * step(np.hypot(u / w, v / h), 1.7, 1.1) * (th > 0)
    # fabric does not fold at its thick edges
    dh = y - hem(th); lead = np.where(x < 0, right(y) - x, x - left(y)); lead = np.where(np.abs(th) < 1.3, lead, 9.); d *= (.35 + .65 * step(dh, .004, .03)) * (.3 + .7 * step(lead, .004, .035))
    d *= 1.35 + .3 * step(np.abs(th), 1.5, 2.2); W = V + out * d[:, None]; N2 = normals(W, F); e = np.zeros(len(V)); thread = np.zeros(len(V)); arc = th * .155
    def sew(dist, along, on, both=False):
        nonlocal e, thread
        h, t = stitch(dist, along); e += h * on; thread = np.maximum(thread, t * on)
    on = outer * step(lead, 0, .004); sew(dh - .0125, arc, on); e -= on * .0005 * bell(dh - .0145, .0012); e += on * .0004 * step(dh, .016, .0125) * noise(np.c_[arc, dh * 0, dh], .007, 5)
    on = outer * (np.abs(th) < 1.2) * (y > .575) * (y < 1.0); sew(lead - .0165, y, on); sew(lead - .0035, y, on); e += .0009 * on * step(lead, .0200, .0180)
    # side seams, the yoke across the back
    for s in (-1, 1): q = (th - s * 1.60) * .155; on = outer * step(y, .90, .88); e -= .0011 * bell(q, .0011) * on; e += .0005 * bell(q - .004, .003) * on
    q = y - .985 - .012 * np.cos(th); on = outer * (np.abs(th) > 1.9); e -= .0011 * bell(q, .0011) * on; sew(q + .004, arc, on)
    # a patch pocket on the left of the chest
    low = np.abs(u) * .30 * step(v, -.012, -.03); q = np.maximum(np.abs(u) - w, np.abs(v + low * .35) - h); face = outer * (np.abs(th - .87) < .45); e += .0026 * face * step(q, .0012, -.0006); e -= .0008 * face * bell(q - .0012, .0010)
    sew(np.where(v < h - .006, q + .0040, 9), np.where(np.abs(u) - w > np.abs(v) - h, v, u), face * (q < 0)); sew(v - (h - .0105), u, face * (q < -.002)); e += .0007 * face * (q < 0) * step(v, h - .0125, h - .0095)
    # buttonholes on the left placket
    for by in (.94, .823, .708): bu, bv = lead - .0095, y - by; on = outer * (x > 0) * (np.abs(th) < 1.2); r = np.maximum(np.abs(bv) - .0052, 0); q = np.hypot(r, bu); e += on * (.0006 * bell(q - .0016, .0009) - .0012 * bell(q, .0009)); thread = np.maximum(thread, on * bell(q - .0016, .0010))
    W = W + N2 * e[:, None]; col = NAVY * (1 - thread[:, None]) + THREAD * thread[:, None]; col = col * (1 + .10 * noise(V, .05, 6) + .06 * noise(V, .009, 7))[:, None]; return W, F, np.clip(col, 0, 1), np.full(len(V), .82) - .15 * thread
def collar(shell):
    """One leaf that stands up at the neck and falls over the shoulders into two points."""
    V, F = dense(*shell, 1); N = normals(V, F); keep = (N * unit(V * [1, 0, 1] + [0, .35, 0])).sum(1) > .35; V, N = V[keep], N[keep]; tree = cKDTree(V); m = 260
    # half of it, from the middle of the back to the front: the edge at the neck, and the outer edge
    neck = np.array([[0, 1.088, -.074], [.034, 1.087, -.066], [.062, 1.083, -.040], [.074, 1.074, -.004], [.071, 1.058, .032], [.0585, 1.034, .066], [.047, 1.008, .090]]); rim = np.array([[0, 1.042, -.108], [.052, 1.040, -.099], [.095, 1.034, -.056], [.112, 1.026, .002], [.110, 1.006, .050], [.1085, .983, .080], [.094, .950, .106]])
    from scipy.interpolate import CubicSpline
    t = np.linspace(0, 1, 7); s = np.linspace(-1, 1, m); a = np.abs(s) ** .92; K = CubicSpline(t, neck, bc_type=((1, (.036 * 6, 0, 0)), 'not-a-knot'))(a); R = CubicSpline(t, rim, bc_type=((1, (.054 * 6, 0, 0)), 'not-a-knot'))(a); K[:, 0] *= np.sign(s + 1e-9); R[:, 0] *= np.sign(s + 1e-9); rows = []
    for w in np.linspace(0, 1, 44):
        if w < .16: p = K + np.array([0, -.016, 0]) * (1 - w / .16) - unit(K * [1, 0, 1]) * .0035 * (1 - w / .16)     # inside, behind the neck
        else:
            g = (w - .16) / .84; p = K + (R - K) * g; dist, i = tree.query(p, k=40); ww = np.exp(-(dist / .012) ** 2) + 1e-9; ww = (ww / ww.sum(1, keepdims=True))[..., None]; n = unit((N[i] * ww).sum(1)); q = (V[i] * ww).sum(1); q = p - ((p - q) * n).sum(1, keepdims=True) * n; above = .0042 + .0105 * (1 - g) ** 1.6 + .0014 * np.sin(np.pi * g); on = q + n * above; f = step(g, .05, .42); p = p * (1 - f) + on * f + np.array([0, .0075, 0]) * np.sin(np.pi * min(g * 1.6, 1)) * (1 - f)[..., None] if np.ndim(f) else p * (1 - f) + on * f + np.array([0, .0075 * math.sin(math.pi * min(g * 1.6, 1)) * (1 - f), 0])
        rows.append(p)
    P = np.array(rows); from scipy.ndimage import gaussian_filter1d
    even = lambda L, sg: L + (lambda D: gaussian_filter1d(np.concatenate([2 * D[:1] - D[60:0:-1], D, 2 * D[-1:] - D[-2:-62:-1]]), sg, axis=0)[60:-60] - D)(L - np.linspace(L[0], L[-1], len(L)))
    P[-1] = even(P[-1], 9); P[8:, 0], P[8:, -1] = (gaussian_filter1d(P[8:, i], 3, axis=0, mode='nearest') + (P[8:, i][-1:] - gaussian_filter1d(P[8:, i], 3, axis=0, mode='nearest')[-1:]) * np.linspace(0, 1, len(P) - 8)[:, None] for i in (0, -1))
    for _ in range(14): P[1:-1, 1:-1] += .5 * ((P[2:, 1:-1] + P[:-2, 1:-1] + P[1:-1, 2:] + P[1:-1, :-2]) / 4 - P[1:-1, 1:-1])
    # finer, then stitches along the outer edge and at the points
    from scipy.ndimage import zoom
    P = np.stack([zoom(P[..., k], (4, 4), order=3) for k in range(3)], -1); n, m2 = P.shape[:2]; W, G = sheet(P, .0036); outside = np.tile(np.arange(n)[:, None], (1, m2)).ravel(); NN = normals(W, G)
    run = np.cumsum(np.r_[0, np.linalg.norm(np.diff(P[-1], axis=0), axis=1)]); rise = np.cumsum(np.concatenate([np.zeros((1, m2)), np.linalg.norm(np.diff(P, axis=0), axis=2)]), axis=0); far = (rise[-1:] - rise).ravel(); side = np.minimum(run, run[-1] - run); along = np.tile(run, (n, 1)).ravel(); side = np.tile(side, (n, 1)).ravel(); side = np.cumsum(np.concatenate([np.zeros((n, 1)), np.linalg.norm(np.diff(P, axis=1), axis=2)], 1), axis=1); side = np.minimum(side, side[:, -1:] - side).ravel()
    h1, t1 = stitch(far - .0055, along); h2, t2 = stitch(side - .0055, far); use = far < side; h, t = np.where(use, h1, h2), np.where(use, t1, t2); h, t = np.tile(h, 2), np.tile(t, 2); top = np.r_[np.ones(n * m2), np.ones(n * m2)]; W = W + NN * (h * top + .0005 * noise(W, .02, 8))[:, None]; col = NAVY * 1.06 * (1 - t[:, None]) + THREAD * t[:, None]; return (*orient(W, G), col, np.full(len(W), .80))
def button(at, normal):
    def f(P): r = np.hypot(P[..., 0], P[..., 1]); z = P[..., 2]; d = np.maximum(r - .0068, np.abs(z) - .0013) - .0005; d = smin(d, np.hypot(r - .0060, z - .0012) - .0009, .0008); holes = np.min([np.hypot(P[..., 0] - a * .0018, P[..., 1] - b * .0018) for a in (-1, 1) for b in (-1, 1)], 0) - .00085; return smax(d, -holes, .0004)
    V, F = solid(f, (-.0085, -.0085, -.003), (.0085, .0085, .0035), .0003); z = unit(normal); x = unit(np.cross([0, 1., 0], z)); y = np.cross(z, x); V, F = orient(V @ np.stack([x, y, z]) + at, F); return V, F, np.array([.050, .058, .090]), .32
def sleeve(V, F, s, levels=3):
    SH = np.array([s * .111, .951, 0]); LEAN = math.atan2(.212, .414); a = np.array([s * math.sin(LEAN), -math.cos(LEAN), 0]); n = np.array([-s * math.cos(LEAN), -math.sin(LEAN), 0]); V, F = dense(V, F, levels); N = normals(V, F); Q = V - SH - n * -.014; t = Q @ a; R = Q - t[:, None] * a; ps = np.arctan2(R @ n, R[:, 2]); out = unit(R); outer = step((N * out).sum(1), -.1, .35); end = t[outer > .5].max(); S = np.c_[ps * .075, t]; d = np.zeros(len(V))
    d += .0045 * np.cos(3 * ps + 1.2 + 6 * t) * step(t, .09, .21) + .0028 * np.cos(5 * ps - .6) * step(t, .13, .22) - .0050 * step(t, .05, -.03)
    # inside of the arm: the cloth is pushed together; outside it falls from the shoulder
    for p0, t0, p1, t1, w, h, g in ((.55, .045, 1.75, .085, .0085, .0046, .006), (.45, .085, 1.9, .120, .0090, .0046, -.006), (.75, .125, 2.1, .150, .0080, .0036, .005), (2.0, .055, 2.95, .100, .0090, .0042, -.006), (-1.9, .035, -1.35, .165, .0110, .0036, .006), (-.9, .040, -.55, .175, .0105, .0036, -.006), (-2.7, .06, -2.3, .18, .0110, .0038, .005), (-.1, .06, .2, .17, .0100, .0030, .004)): d += h * fold(S, (p0 * .075, t0), (p1 * .075, t1), w, g)
    d += .0011 * noise(V, .035, 11) + .0005 * noise(V, .015, 12); W = V + out * (1.3 * d * (.45 + .55 * step(end - t, .003, .02)))[:, None]; N2 = normals(W, F); e = np.zeros(len(V)); h, th = stitch(end - t - .0135, ps * .078); e += outer * h - outer * .0006 * bell(end - t - .0155, .0012) + outer * .0008 * step(end - t, .0160, .0140); q = ps - 1.57; e -= outer * .0009 * bell(q * .07, .0011); W = W + N2 * e[:, None]; k = (th * outer)[:, None]; col = NAVY * (1 - k) + THREAD * k; return W, F, np.clip(col * (1 + .10 * noise(V, .05, 6) + .06 * noise(V, .009, 7))[:, None], 0, 1), np.full(len(V), .82)
def tee(V, F, levels=2):
    V, F = dense(V, F, levels); N = normals(V, F); x, y, z = V.T; S = np.c_[x, y]; d = np.zeros(len(V)); on = step(N[:, 2], 0, .5)
    for a, b, w, h, g in (((-.045, .97), (.030, .915), .0085, .0024, .006), ((.050, .965), (-.020, .885), .0090, .0022, -.006), ((-.050, .86), (.035, .82), .0100, .0024, .005), ((.045, .80), (-.035, .755), .0095, .0026, -.006), ((-.04, .715), (.04, .690), .0085, .0026, .004), ((.02, .665), (-.045, .640), .0080, .0022, .003)): d += h * on * fold(S, a, b, w, g)
    d += .0010 * noise(V, .04, 21) + .0004 * noise(V, .015, 22); W = V + N * d[:, None]; return W, F, np.tile(WHITE, (len(V), 1)) * (1 + .03 * noise(V, .03, 23))[:, None], np.full(len(V), .86)
# ---- the round neck of the T-shirt: where it is cut, its ribbed band, and the skin inside
def cut(x, z): return 1.053 - .23 * z + 1.7 * x * x
def neckline(V, F, m=720):
    """V, F: the closed shell that the figure came with -> the shell with a hole, points, outward and downward directions around the hole"""
    N = normals(V, F); out = (N[:, 1] > -.2) & (V[:, 1] > .97); T = V[out]; ph = np.linspace(-np.pi, np.pi, m, endpoint=False); a = np.arctan2(T[:, 0], T[:, 2]); r = np.hypot(T[:, 0], T[:, 2]); rows = []
    for p in ph:      # the cross-section of the shell in this direction, from the neck outwards
        g = np.abs((a - p + np.pi) % (2 * np.pi) - np.pi) < .05; o = np.argsort(r[g]); rr, yy = r[g][o], T[g, 1][o]; q = np.linspace(.050, .125, 60); y = np.interp(q, rr, np.convolve(np.pad(yy, 4, mode='edge'), np.ones(9) / 9, 'valid')); x, z = q * np.sin(p), q * np.cos(p); f = y - cut(x, z); i = max(1, int(np.argmax(f < 0))); t = f[i - 1] / (f[i - 1] - f[i] + 1e-12); rows.append((q[i - 1] + (q[i] - q[i - 1]) * t, y[i - 1] + (y[i] - y[i - 1]) * t, (y[min(i + 5, 59)] - y[max(i - 5, 0)]) / (q[min(i + 5, 59)] - q[max(i - 5, 0)])))
    from scipy.ndimage import gaussian_filter1d
    R, H, G = (gaussian_filter1d(np.array(c), 14, mode='wrap') for c in zip(*rows)); e = np.stack([np.sin(ph), 0 * ph, np.cos(ph)], 1); up = np.array([0, 1., 0]); down = unit(e + up * G[:, None]); face = unit(-e * G[:, None] + up); return e * R[:, None] + up * H[:, None], face, down, e
def ring(rows):
    """A closed strip from rows of points that each go once around."""
    P = np.array(rows); n, m = P.shape[:2]; i = np.arange(n - 1)[:, None] * m + np.arange(m); j = np.arange(n - 1)[:, None] * m + (np.arange(m) + 1) % m; F = np.concatenate([np.c_[i.ravel(), j.ravel(), (j + m).ravel()], np.c_[i.ravel(), (j + m).ravel(), (i + m).ravel()]]); return P.reshape(-1, 3), F
def neck_parts(V, F):
    P, face, down, e = neckline(V, F); m = len(P); run = np.cumsum(np.linalg.norm(np.roll(P, -1, 0) - P, axis=1)); count = round(run[-1] / .0026); wave = np.cos(run / run[-1] * count * 2 * np.pi)[:, None]
    # the band: a flat tube, ribbed on its outside; its lower edge is sewn to the shirt
    rows = []; w, t = .0068, .0024
    for a in np.linspace(0, 2 * np.pi, 49): c, s = np.sign(np.cos(a)) * abs(np.cos(a)) ** .75, np.sign(np.sin(a)) * abs(np.sin(a)) ** .75; on = step(s, 0, .5) * step(abs(c), .97, .75); rows.append(P + down * c * w + face * (s * t + .0008 + .0011 * (1 - c) / 2 + .00045 * wave * on))
    B, G = ring(rows); B, G = orient(B, G); band = (B, G, np.tile(WHITE * .95, (len(B), 1)), np.full(len(B), .90))
    # the neck, and the skin between it and the band
    rows = [e * r + np.array([0, h, 0]) for h, r in ((1.150, .0430), (1.135, .0436), (1.120, .0443), (1.105, .0452), (1.093, .0461))]; inner = e * .0470 + np.array([0, 1.082, 0])
    for q in np.linspace(0, 1, 26): out = P - face * .0052 + down * .010; low = inner * [1, 0, 1] + np.array([0, 1, 0]) * (out[:, 1:2] + .003); rows.append((1 - q) ** 2 * inner + 2 * q * (1 - q) * low + q * q * out)
    Y, G = ring(rows); yoke = (Y, G if (normals(Y, G) * e.repeat(1, 0)[np.tile(np.arange(m), 31)]).sum(1).mean() + normals(Y, G)[:, 1].mean() > 0 else G[:, ::-1]); return band, yoke
def shirt():
    """-> {name: (V, F, colour, rough)}"""
    src = source(); out = {}; body = next((V, F) for p, m, V, F in src if p == 'Torso' and 'navy' in m and len(V) > 5000); out['shirt'] = torso(*body); out['collar'] = collar(body)
    V, F = out['shirt'][:2]; N = normals(V, F); fr = np.where((V[:, 0] < 0) & (V[:, 2] > .05) & (N[:, 2] > .5))[0]
    for i, y in enumerate((.94, .823, .708)): b = fr[np.abs(V[fr, 1] - y) < .003]; edge_x = V[b, 0].max(); j = b[np.argmin(np.abs(V[b, 0] - edge_x + .0100))]; n = unit(N[b[np.abs(V[b, 0] - V[j, 0]) < .006]].mean(0)); out[f'button{i}'] = button(V[j] + n * .0016, n)
    for p, m, V, F in src:
        if p.startswith('Arm') and 'navy' in m: out['sleeve' + p[-1]] = sleeve(V, F, 1 if p[-1] == 'L' else -1)
        if p == 'Torso' and 'Chalk' in m and len(V) > 1500:
            W, G = dense(V, F, 2); out['neckband'], out['yoke'] = neck_parts(W, G); W, G, c, r = tee(V, F, 3); keep = (W[:, 1] < cut(W[:, 0], W[:, 2]) + .0015)[G].all(1); used = np.unique(G[keep]); mp = np.zeros(len(W), int); mp[used] = np.arange(len(used)); out['tee'] = (W[used], mp[G[keep]], c[used], r[used])
        if p == 'Torso' and 'Peach' in m: W, G = dense(V, F, 2); out['neck'] = (W, G, np.tile([.55, .345, .235], (len(W), 1)), np.full(len(W), .55))
    return out
if __name__ == '__main__':
    import time; t = time.time(); o = shirt(); o['yoke'] = (*o['yoke'], np.tile([.50, .30, .19], (len(o['yoke'][0]), 1)), np.full(len(o['yoke'][0]), .5)); print({k: len(v[0]) for k, v in o.items()}, round(time.time() - t, 1)); peek(list(o.values()), WORK + 's1.png', [(0, 1.0, .75, .06, 0), (.6, 1.0, .75, .10, 0), (0, 1.0, .75, .45, 0)], 640, 14); print(round(time.time() - t, 1))
