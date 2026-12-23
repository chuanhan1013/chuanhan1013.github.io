"""The figure's bare arm with a real hand: palm, four fingers, thumb, nails and the creases of the joints."""
import os, sys; sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from paths import WORK
from shapes import *
LEAN = math.atan2(.212, .414); SH = np.array([.111, .951, 0.])
# axes of the hanging left arm: along it, out of the palm (towards the thigh), to the front (the thumb's side)
A = np.array([[math.sin(LEAN), -math.cos(LEAN), 0], [-math.cos(LEAN), -math.sin(LEAN), 0], [0, 0, 1.]])
MID = np.array([0, -.014, .004])                              # middle of the arm, off the line of the joints
FINGERS = [(.0278, .054, .0091), (.0094, .060, .0095), (-.0090, .055, .0091), (-.0264, .043, .0082)]   # place across, length, radius
KNUCKLE, WRIST = .4385, .375
SKIN, NAIL, WARM = np.array([.55, .345, .235]), np.array([.62, .40, .31]), np.array([.56, .27, .185])
def bent(base, angles, lengths, start=0.):
    """Points of a finger that curls towards the palm (second axis)."""
    p, a, out = np.array(base, float), start, [np.array(base, float)]
    for g, l in zip(angles, lengths): a += g; p = p + np.array([math.cos(a), math.sin(a), 0]) * l; out.append(p)
    return out
def bones():
    f = []
    for z, l, r in FINGERS: f.append((bent((KNUCKLE + .004 * (1 - abs(z) / .027), .001, z * .93), (.10, .20, .16), (l * .46, l * .30, l * .24)), r))
    # the fingers fan out a little
    f = [([p + np.array([0, 0, (p[0] - KNUCKLE) * z * 2.4]) for p in pts], r) for (pts, r), (z, _, _) in zip(f, FINGERS)]
    d1, d2 = unit(np.array([.72, .30, .62])), unit(np.array([.90, .30, .32])); t0 = np.array([.396, .004, .030]); t1 = t0 + d1 * .030; t2 = t1 + d2 * .027
    return f, (t0, t1, t2)
def field(P):
    Q = P - MID; f, th = bones()
    arm = capsule(Q, (.10, 0, 0), (.27, 0, 0), .0345, .0335); arm = smin(arm, capsule(Q, (.27, 0, 0), (.372, 0, 0), .0330, .0225), .02); arm = smin(arm, capsule(Q, -MID, (.125, .001, 0), .0432, .0338), .012)      # the shoulder is a ball around its joint
    q = Q - np.array([.409, 0, .0005]); half = .031 + .0035 * np.clip(q[..., 0] / .03, -1, 1); palm = rbox(q * np.stack([np.ones_like(half), np.ones_like(half), .0345 / half], -1), (.036, .0148, .0345), .0135)
    d = smin(arm, palm, .016); d = smin(d, ellipsoid(Q, (.399, .0095, .017), (.022, .0125, .014)), .010); d = smin(d, ellipsoid(Q, (.402, .0085, -.017), (.025, .0105, .012)), .010)
    fingers = np.full(d.shape, 9.)
    for pts, r in f:
        one = capsule(Q, pts[0], pts[1], r * 1.03, r); one = smin(one, capsule(Q, pts[1], pts[2], r, r * .97), .003); one = smin(one, capsule(Q, pts[2], pts[3], r * .97, r * .84), .003); fingers = smin(fingers, one, .0016)
    d = smin(d, fingers, .0045); thumb = smin(capsule(Q, th[0], th[1], .0142, .0118), capsule(Q, th[1], th[2], .0116, .0096), .004); return smin(d, thumb, .0085)
def hand():
    V, F = solid(field, (-.052, -.070, -.056), (.515, .064, .078), .0014); V = relax(V, F, 3, .4); Q = V - MID; N = normals(V, F); d = np.zeros(len(V)); col = np.tile(SKIN, (len(V), 1)); rough = np.full(len(V), .55); f, th = bones()
    warm = np.zeros(len(V))
    for pts, r in f + [(list(th), .0112)]:
        near = np.min([np.linalg.norm(Q - p - np.clip(((Q - p) @ (q - p)) / ((q - p) @ (q - p)), 0, 1)[:, None] * (q - p), axis=1) for p, q in zip(pts[:-1], pts[1:])], axis=0) < r * 1.5
        for k in range(1, len(pts) - 1):        # creases on the inside of each joint, a flat knuckle on the outside
            ax = unit(pts[k + 1] - pts[k - 1]); t = (Q - pts[k]) @ ax; inside = step(N[:, 1], -.1, .5); d -= near * inside * .0006 * bell(t, .0011); d -= near * step(-N[:, 1], .4, .9) * .00025 * (bell(t - .001, .0007) + bell(t + .0016, .0007)); warm = np.maximum(warm, near * .45 * bell(t, .006))
        # the nail
        a, b = pts[-2], pts[-1]; ax = unit(b - a); back = np.array([0, -1., 0]) if len(pts) == 4 else unit(np.array([-.35, -.75, .5])); back = unit(back - (back @ ax) * ax); across = np.cross(ax, back); q = Q - (b + ax * r * .02); u, v, w = q @ ax, q @ across, q @ back
        s = np.sqrt(np.maximum(np.abs(u) - .0022, 0) ** 2 * 1.1 + v ** 2) - r * .60; on = near & (w > r * .2) & (s < .004); plate = on * step(-s, -.0002, .0006); d += plate * .00035 - on * .0006 * bell(s - .0003, .0006); col = col * (1 - plate[:, None]) + NAIL * plate[:, None]; rough = rough * (1 - plate) + .28 * plate
        tip = np.linalg.norm(Q - b, axis=1); warm = np.maximum(warm, .55 * bell(tip, r * 1.5) * (1 - plate))
    # lines of the palm
    in_palm = step(N[:, 1], .5, .9) * (Q[:, 0] > .38) * (Q[:, 0] < .44)
    for c, rr in (((.392, .030), .0245), ((.447, .034), .030), ((.452, -.030), .034)): d -= in_palm * .0005 * bell(np.hypot(Q[:, 0] - c[0], Q[:, 2] - c[1]) - rr, .0008)
    d -= .0006 * step(N[:, 1], .2, .8) * (bell(Q[:, 0] - .373, .0009) + .7 * bell(Q[:, 0] - .3775, .0008))
    d += .0004 * noise(V, .018, 3) * step(Q[:, 0], .3, .36)
    col = col * (1 - warm[:, None] * .6) + WARM * warm[:, None] * .6; return V + N * d[:, None], F, col, rough
def arms():
    V, F, c, r = hand(); W = V @ A + SH; W, F = orient(W, F); return (W, F, c, r), (*mirror(W, F), c, r)
if __name__ == '__main__':
    import time; t = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True); L, R = arms(); print('points', len(L[0]), round(time.time() - t, 1)); peek([L], WORK + 'h1.png', [(-1.57, .57, .55, .0, .28), (1.4, .57, .55, 0, .28), (.2, .57, .55, 0, .28), (.6, .5, .45, -.25, .3)], 480, 20); print(round(time.time() - t, 1))
