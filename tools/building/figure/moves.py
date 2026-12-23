"""Tools for whole movements of the figure: from a timetable (where the ball is held, thrown and bounced, how the body
leans) to joint angles for every moment. Frame: the figure's own, metres: x to its left, y up, z forward."""
from limbs import *
HZ = 60; THICK = .010
unit = lambda v: np.array(v, float) / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
def frames(q, base, upto):
    """Chain from the floor to body `upto`: -> rotation and place. base = (x, y, z, yaw)"""
    x, y, z, yaw = base; R, p = turn([0, 1, 0], yaw), np.array([x, y, z], float); chain = []; i = upto
    while i > 0: chain.append(i); i = B[i]['p']
    out = []
    for i in chain[::-1]:
        b = B[i]; p = p + R @ np.array(b['t'], float)
        if 'j' in b: out.append((b['j'][0], R @ np.array(b['j'][1], float), p)); R = R @ turn(b['j'][1], q.get(b['j'][0], 0.))
    return R, p, out
def palm(side, q, base):
    s = 1 if side == 'left' else -1; along = np.array([s * np.sin(LEAN), -np.cos(LEAN), 0]); inner = np.array([-s * np.cos(LEAN), -np.sin(LEAN), 0.])
    R, p, J = frames(q, base, name[side + '_flex']); return p + R @ (along * (PALM - .375) + inner * INSIDE), R @ along, R @ inner, J
# the last one, the hand towards the palm, is only used where a resting pose names it
ARM = ('shoulder_pitch', 'shoulder_roll', 'shoulder_yaw', 'elbow', 'forearm', 'wrist', 'flex')
def armrange(side):
    s = 1 if side == 'left' else -1; lo = np.array([-3.1, -.45, -1.6, .03, -1.6, -1.45, -1.3]); hi = np.array([1.25, 1.5, 1.6, 2.35, 1.6, 1.15, 1.35])
    if s < 0: lo[1], hi[1] = -hi[1], -lo[1]
    return lo, hi
def arm(side, goal, point, look, body, base, start, rest, w=(1., .55, 1.1), tight=.05, near=.10):
    """One arm at one moment: the palm at `goal`, facing `look`, fingers along `point`; close to `start` (a moment ago) and to `rest`."""
    m = len(rest); N = [f'{side}_{k}' for k in ARM[:m]]; lo, hi = (x[:m] for x in armrange(side)); q = np.clip(np.array(start, float), lo, hi); rest = np.array(rest, float); prev = q.copy(); point, look = unit(point), unit(look); lam = .01
    def res(q, jac=True):
        p, a, n, J = palm(side, {**body, **dict(zip(N, q))}, base); r = np.r_[(p - goal) / .004 * w[0], (a - point) * w[1] * 3, (n - look) * w[2] * 3, (q - rest) * tight * 6, (q - prev) * near * 10]
        if not jac: return r
        D = np.zeros((len(r), m)); ax = {k: (u, o) for k, u, o in J}
        for i, k in enumerate(N): u, o = ax[k]; D[:3, i] = np.cross(u, p - o) / .004 * w[0]; D[3:6, i] = np.cross(u, a) * w[1] * 3; D[6:9, i] = np.cross(u, n) * w[2] * 3; D[9 + i, i] = tight * 6; D[9 + m + i, i] = near * 10
        return r, D
    r, D = res(q)
    for _ in range(40):
        n = np.clip(q + np.linalg.solve(D.T @ D + lam * np.eye(m), -D.T @ r), lo, hi); r2, D2 = res(n)
        if (r2 ** 2).sum() < (r ** 2).sum(): done = np.abs(n - q).max() < 1e-5; q, r, D, lam = n, r2, D2, max(lam * .4, 1e-6)
        else: lam *= 5; done = lam > 1e6
        if done: break
    return q
LEG = ('hip_pitch', 'hip_roll', 'hip_yaw', 'knee', 'ankle')
_, SOLE, _ = frames({}, (0, .64, 0, 0), name['left_ankle']); FLOOR = posed({})[f['m'] == 2][:, 1].min(); LIFT = SOLE[1] - FLOOR
def leg(side, place, base, start):
    """place = (x, height of the sole, z, yaw of the foot, how far the heel is up)"""
    from scipy.optimize import least_squares; s = 1 if side == 'left' else -1; N = [f'{side}_{k}' for k in LEG]; x, h, z, yaw, heel = place
    # a foot that rolls over its toes: the ankle rises and moves forward
    toe = .085; c, k = np.cos(heel), np.sin(heel); up = LIFT * c + toe * k; fw = toe - toe * c + LIFT * k; goal = np.array([x + fw * np.sin(yaw), h + up, z + fw * np.cos(yaw)]); to = np.array([np.sin(yaw) * c, -k, np.cos(yaw) * c])
    def off(v): R, p, _ = frames(dict(zip(N, v)), base, name[side + '_ankle']); return np.r_[(p - goal) * 100, (R @ [0, 0, 1.] - to) * 8, (v[2] - 0) * .4, (v - start) * .15]
    return least_squares(off, np.clip(start, [-1.9, -.7, -.7, .02, -1.], [.7, .7, .7, 2.3, .8]), bounds=([-1.95, -.75, -.75, .01, -1.05], [.75, .75, .75, 2.35, .85]), max_nfev=30).x
# ---- smooth curves through what is given
def curve(n, given, rest, pull=600., weight=None):
    """Least jerk: exact where `given` (frame -> value), drawn to `rest` (n x d) elsewhere. pull: how strongly, per metre"""
    rest = np.asarray(rest, float); rest = np.repeat(rest[None], n, 0) if rest.ndim == 1 else rest; D = np.zeros((n - 3, n))
    for k, v in enumerate((-1, 3, -3, 1)): D[np.arange(n - 3), np.arange(n - 3) + k] = v
    D *= HZ ** 3; W = np.full(n, pull ** 2) * (1 if weight is None else weight); A = D.T @ D + np.diag(W); b = W[:, None] * rest
    for i, v in given.items():
        if 0 <= i < n: A[i, i] += 1e11; b[i] += 1e11 * np.asarray(v, float)
    return np.linalg.solve(A, b)
def soften(x, seconds):
    s = seconds * HZ; k = np.exp(-.5 * (np.arange(-int(4 * s) - 1, int(4 * s) + 2) / s) ** 2); k /= k.sum(); m = len(k) // 2; y = np.pad(np.asarray(x, float), ((m, m), (0, 0)), 'edge'); return np.stack([np.convolve(y[:, i], k, 'valid') for i in range(y.shape[1])], 1)
def keys(n, points):
    """points: (second, value or tuple) -> straight lines between them"""
    t = np.arange(n) / HZ; T = [p[0] for p in points]; V = np.array([np.atleast_1d(p[1]) for p in points], float); return np.stack([np.interp(t, T, V[:, i]) for i in range(V.shape[1])], 1)
REST = {'left': np.array([-.35, .22, 0, 1.05, 0, 0]), 'right': np.array([-.35, -.22, 0, 1.05, 0, 0])}
def solve(n, body, base, hands, feet, rest=REST, **how):
    """body: joint -> n angles; base: n x 4; hands: side -> (place, fingers, facing), n x 3 each; feet: side -> n x 5. -> joint -> n angles, how far the palms are off"""
    out = {k: np.asarray(v, float) for k, v in body.items()}; off = {}
    for side in ('left', 'right'):
        P, A, N = hands[side]; own = np.asarray(rest[side], float); own = np.repeat(own[None], n, 0) if own.ndim == 1 else own; q = own[0].copy(); Q = []; at = lambda i: {k: v[i] for k, v in body.items()}
        for _ in range(12): q = arm(side, P[0], A[0], N[0], at(0), base[0], q, own[0], **how)
        for i in range(n): q = arm(side, P[i], A[i], N[i], at(i), base[i], q, own[i], **how); Q.append(q)
        Q = soften(np.array(Q), .012); off[side] = np.array([np.linalg.norm(palm(side, {**at(i), **{f'{side}_{k}': Q[i, j] for j, k in enumerate(ARM[:Q.shape[1]])}}, base[i])[0] - P[i]) for i in range(n)]); out.update({f'{side}_{k}': Q[:, j] for j, k in enumerate(ARM[:Q.shape[1]])})
        v = np.array([-.5, 0, 0, .9, -.4]); L = []
        for i in range(n): v = leg(side, feet[side][i], base[i], v); L.append(v)
        L = np.array(L); out.update({f'{side}_{k}': L[:, j] for j, k in enumerate(LEG)})
    return out, off
