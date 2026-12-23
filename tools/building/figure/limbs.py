"""Where the figure's hands are for given joint angles, and which angles bring a hand to a place. Frame: the figure's
own, metres: x to its left, y up, z forward."""
import os, sys; sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); from paths import WORK
import pickle, numpy as np
C = WORK; f = pickle.load(open(C + 'figure.pkl', 'rb')); B = f['bodies']; name = {b['j'][0]: i for i, b in enumerate(B) if 'j' in b}
LEAN = np.arctan2(.212, .414); PALM, INSIDE = .412, -.002     # middle of the palm: along the arm from the shoulder, and off the line of the joints
def turn(a, t): a = np.array(a, float); a /= np.linalg.norm(a); K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]]); return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K
def hand(side, q, base=(0, 0, .64)):
    """-> middle of the palm, where the fingers point, where the palm looks"""
    s = 1 if side == 'left' else -1; along = np.array([s * np.sin(LEAN), -np.cos(LEAN), 0]); inner = np.array([-s * np.cos(LEAN), -np.sin(LEAN), 0.]); chain = []; i = name[side + '_wrist']
    while i > 0: chain.append(i); i = B[i]['p']
    R, p = np.eye(3), np.array([base[0], base[2], -base[1]], float)
    for i in chain[::-1]:
        b = B[i]; p = p + R @ np.array(b['t'], float)
        if 'j' in b: R = R @ turn(b['j'][1], q.get(b['j'][0], 0.))
    return p + R @ (along * (PALM - .375) + inner * INSIDE), R @ along, R @ inner
def reach(side, goal, point, look, free, fixed={}, base=(0, 0, .64), weight=(1.4, 1.6), start=None):
    """free: joint -> (resting angle, how strongly it stays there, lowest, highest). -> angles, by name; how far the palm is off"""
    N = list(free); rest, tight, lo, hi = np.array([free[k] for k in N], float).T; unit = lambda v: np.array(v, float) / np.linalg.norm(v); point, look = unit(point), unit(look)
    def left(q): p, a, n = hand(side, {**fixed, **dict(zip(N, q))}, base); return np.r_[(p - goal) / .002, (a - point) * weight[0], (n - look) * weight[1], (q - rest) * tight * 6]
    q = np.clip(np.array([start[k] for k in N]) if start else rest.copy(), lo, hi); lam = 1.
    for _ in range(150):
        r = left(q); D = np.stack([(left(q + e) - r) / 1e-5 for e in np.eye(len(q)) * 1e-5], 1); step = np.linalg.solve(D.T @ D + lam * np.eye(len(q)), -D.T @ r); n = np.clip(q + step, lo, hi)
        if (left(n) ** 2).sum() < (r ** 2).sum(): lam = max(lam * .5, 1e-4); done = np.abs(n - q).max() < 1e-6; q = n
        else: lam *= 3; done = lam > 1e8
        if done: break
    out = {k: round(float(v), 3) for k, v in zip(N, q)}; return out, float(np.linalg.norm(hand(side, {**fixed, **out}, base)[0] - goal))
def posed(q, base=(0, 0, .64)):
    """All points of the figure in this pose."""
    M0, M1 = [], []
    for i, b in enumerate(B):
        t = np.array(b['t'], float); R, p = np.eye(3), t
        if i == 0: p = np.array([base[0], base[2], -base[1]], float)
        if 'j' in b: R = turn(b['j'][1], q.get(b['j'][0], 0.))
        A = np.eye(4); A[:3, :3], A[:3, 3] = R, p; Z = np.eye(4); Z[:3, 3] = t; M1.append(M1[b['p']] @ A if b['p'] >= 0 else A); M0.append(M0[b['p']] @ Z if b['p'] >= 0 else Z)
    M = np.array([a @ np.linalg.inv(b) for a, b in zip(M1, M0)]); P = np.c_[f['P'], np.ones(len(f['P']))]; mv = lambda k: np.einsum('nij,nj->ni', M[k], P)[:, :3]; w = f['w'][:, None]; return mv(f['a']) * (1 - w) + mv(f['b']) * w
