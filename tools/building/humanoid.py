"""The humanoid takes a thing from the table, walks with it and puts it on an area on the floor.
Whole-body kinematics, solved with MuJoCo: footsteps, pelvis, waist and arm; lengths in the robot's own metres.
Frames are full qpos vectors. Adds 'vla' and 'stone' to motions.json (python humanoid.py), or writes only t.json (--try)."""
import sys, json, math
from kit import *
import numpy as np
FPS = 15; K = 1.25                                    # the robot is shown 1.25 times as large
TABLE = .50; MAT = .06; SIDE = .09                     # heights of table and area, side of the cube
HOLD = np.array([.1165, 0, 0]) + np.array([0, .071, 0])  # middle of the thing in the frame of the right hand
CUBE, STONE = (-.80, .80), (-.97, .98); GREEN, RED = (.62, .43), (.10, .43)
m, _, _ = model('g1'); d = mujoco.MjData(m); J = {m.joint(j).name: j for j in range(m.njnt)}
adr = lambda n: m.jnt_qposadr[J[n + '_joint']]
LEG = ('hip_pitch', 'hip_roll', 'hip_yaw', 'knee', 'ankle_pitch', 'ankle_roll'); ARM = ('shoulder_pitch', 'shoulder_roll', 'shoulder_yaw', 'elbow', 'wrist_roll', 'wrist_pitch', 'wrist_yaw')
ease = lambda t: (lambda s: s * s * s * (10 - 15 * s + 6 * s * s))(np.clip(t, 0, 1))
def curve(keys):
    """Smooth through (time, value) without overshoot (monotone cubic)."""
    T = np.array([k[0] for k in keys], float); V = np.array([np.atleast_1d(k[1]) for k in keys], float); h = np.diff(T)[:, None]; s = np.diff(V, axis=0) / h; D = np.zeros_like(V)
    for i in range(1, len(T) - 1):
        a, b = s[i - 1], s[i]; w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]; ok = a * b > 0; D[i] = np.where(ok, (w1 + w2) / np.where(ok, w1 / np.where(a == 0, 1, a) + w2 / np.where(b == 0, 1, b), 1), 0)
    def f(t):
        t = np.clip(t, T[0], T[-1]); i = min(np.searchsorted(T, t, 'right') - 1, len(T) - 2); H = T[i + 1] - T[i]; x = (t - T[i]) / H
        return V[i] * (1 + 2 * x) * (1 - x) ** 2 + D[i] * H * x * (1 - x) ** 2 + V[i + 1] * x * x * (3 - 2 * x) + D[i + 1] * H * x * x * (x - 1)
    return f
def solve(q, body, off, p, R, joints, rest=None, wrot=.3, iters=40, soft=.02):
    """Damped least squares for position and orientation (columns of R; None = free axis)."""
    b = m.body(body).id; js = [J[n + '_joint'] for n in joints]; dof = [m.jnt_dofadr[j] for j in js]; a = [m.jnt_qposadr[j] for j in js]; lo, hi = m.jnt_range[js, 0], m.jnt_range[js, 1]; q = q.copy(); rest = q[a].copy() if rest is None else rest
    for _ in range(iters):
        d.qpos[:] = q; mujoco.mj_kinematics(m, d); mujoco.mj_comPos(m, d); B = d.xmat[b].reshape(3, 3); x = d.xpos[b] + B @ off; Jp, Jr = np.zeros((3, m.nv)), np.zeros((3, m.nv)); mujoco.mj_jac(m, d, Jp, Jr, x, b)
        w = sum(np.cross(B[:, i], R[:, i]) for i in range(3)) / 2; E = np.concatenate([p - x, wrot * w]); A = np.vstack([Jp[:, dof], wrot * Jr[:, dof]]); lam = 1e-3
        dq = np.linalg.solve(A.T @ A + lam * np.eye(len(dof)), A.T @ E + lam * soft * 10 * (rest - q[a])); q[a] = np.clip(q[a] + np.clip(dq, -.25, .25), lo, hi)
    return q, float(np.linalg.norm(p - x)), float(np.linalg.norm(w))
rot = lambda yaw: np.array([[math.cos(yaw), -math.sin(yaw), 0], [math.sin(yaw), math.cos(yaw), 0], [0, 0, 1.]])
def frame(x, y): x = np.array(x, float); x /= np.linalg.norm(x); y = np.array(y, float); y -= x * (x @ y); y /= np.linalg.norm(y); return np.stack([x, y, np.cross(x, y)], 1)
def quat(R): o = np.zeros(4); mujoco.mju_mat2Quat(o, R.flatten()); return o
def between(A, B, s):
    a, b, o = quat(A), quat(B), np.zeros(9); b = b if a @ b > 0 else -b; c = a * (1 - s) + b * s; mujoco.mju_quat2Mat(o, c / np.linalg.norm(c)); return o.reshape(3, 3)
def task(thing, area, height):
    """thing: where it lies on the table; area: middle of the area; height: of the thing's middle above what it lies on."""
    deg = math.radians; more = max(-.4, (area[0] - GREEN[0]) / .62)  # the red area is a few steps nearer
    ya, yb = deg(-148), deg(-34); h = lambda y: np.array([math.cos(y), math.sin(y)]); r = lambda y: np.array([math.sin(y), -math.cos(y)])
    A = np.array(thing) - .40 * h(ya) - .13 * r(ya); B = np.array(area) - .37 * h(yb) - .12 * r(yb)
    # ---- when: takes it, walks there, puts it down, walks back
    take, lift = 1.75, 2.9; go = 3.0; there = go + 2.8 + more; drop = there + 1.45; up = drop + 1.15; back = up + .1; home = back + 3.0 + more; end = home + .5
    x = lambda k: A[0] + (B[0] - A[0]) * k; way = lambda k: A[1] + (B[1] - A[1]) * k + .17 * math.sin(math.pi * k)
    base = curve([(0, (*A, ya)), (go, (*A, ya)), (go + .29 * (there - go), (x(.05), way(.05), deg(-85))), (go + .57 * (there - go), (x(.33), way(.33), deg(-14))), (there - .25 * (there - go), (x(.86), way(.86), deg(-8))), (there, (*B, yb)), (back, (*B, yb)),
                  (back + .3 * (home - back), (x(.9), way(.9), deg(-105))), (back + .57 * (home - back), (x(.62), way(.62), deg(-172))), (home - .2 * (home - back), (x(.1), way(.1), deg(-176))), (home, (*A, ya)), (end, (*A, ya))])
    # ---- footsteps: a foot stands where the hip will be in the middle of its stance
    STEP = .42; swings = {'left': [], 'right': []}
    for a, b, first in ((go, there, 'left'), (back, home, 'right')):
        n = round((b - a) / STEP); T = (b - a) / n; side = first
        for i in range(n): swings[side].append((a + i * T, a + (i + 1) * T, b if i >= n - 2 else a + (i + 1) * T + T * .5)); side = 'right' if side == 'left' else 'left'
    def nominal(side, t): v = base(t); s = 1 if side == 'left' else -1; return np.array([*(v[:2] + rot(v[2])[:2, 1] * s * .105 - h(v[2]) * .02), v[2] + s * .09])
    def foot(side, t):
        now = nominal(side, 0)
        for a, b, look in swings[side]:
            to = nominal(side, look)
            if t >= b: now = to; continue
            if t > a: s = ease((t - a) / (b - a)); return now * (1 - s) + to * s, .055 * math.sin(math.pi * np.clip((t - a) / (b - a), 0, 1)) ** 1.3
            break
        return now, 0.
    def sway(t):
        o = 0
        for side, s in (('left', -1), ('right', 1)):
            for a, b, _ in swings[side]:
                if a - .1 < t < b + .1: o += s * .03 * math.sin(math.pi * (t - a + .1) / (b - a + .2))
        return o
    walking = lambda t: max(np.clip((t - a) / .4, 0, 1) * np.clip((b - t) / .4, 0, 1) for a, b in ((go, there), (back, home)))
    # ---- how deep it bends: height of the pelvis, its pitch, pitch of the waist, how far it sits back
    S, P, F, C = (.772, .03, .03, 0), (.665, .34, .26, .07), (.43, .62, .46, .15), (.765, .05, .05, 0)
    body = curve([(0, S), (.25, S), (take - .25, P), (take + .35, P), (lift, C), (there - .35, C), (drop - .3, F), (drop + .35, F), (up, S), (end, S)])
    # ---- the hand: (time, point, fingers, palm), in the room ('w') or beside the robot ('b')
    top = TABLE + height; low = MAT + height + .004; down = np.array([0, 0, -1.])
    grasp = lambda y, dip: frame([*(h(y) * math.cos(dip)), -math.sin(dip)], [*(-h(y) * math.sin(dip)), -math.cos(dip)])
    GA, GB = grasp(ya - .25, .0), grasp(yb - .15, .1); carry = frame([1, .18, -.25], [-.2, .35, -1])
    hand = [(0, 'b', (.22, -.24, .70), frame([.8, 0, -.6], [-.2, .75, -.6])), (.85, 'w', (*thing, top + .15), GA), (take - .15, 'w', (*thing, top), GA), (take + .3, 'w', (*thing, top), GA), (take + .75, 'w', (*thing, top + .10), GA), (go + .3, 'b', (.30, -.13, .80), carry), (there - .5, 'b', (.30, -.13, .80), carry),
            (drop - .75, 'w', (*area, low + .16), GB), (drop - .1, 'w', (*area, low), GB), (drop + .25, 'w', (*area, low), GB), (drop + .65, 'w', (*(np.array(area) - .02 * h(yb)), low + .14), GB), (up + .3, 'b', (.20, -.24, .70), frame([.8, 0, -.6], [-.2, .75, -.6])), (end, 'b', (.22, -.24, .70), frame([.8, 0, -.6], [-.2, .75, -.6]))]
    def goal(t):
        v = base(t); W = rot(v[2])
        def world(k): _, kind, p, R = k; return (np.array(p, float), R) if kind == 'w' else (np.array([v[0], v[1], 0]) + W @ np.array(p), W @ R)
        i = max(0, min(sum(k[0] <= t for k in hand) - 1, len(hand) - 2)); (p0, R0), (p1, R1) = world(hand[i]), world(hand[i + 1]); s = float(ease((t - hand[i][0]) / (hand[i + 1][0] - hand[i][0]))); return p0 * (1 - s) + p1 * s, between(R0, R1, s)
    grip = curve([(0, .35), (.7, 0), (take - .1, 0), (take + .22, 1), (drop - .05, 1), (drop + .28, 0), (up, .1), (up + .5, .35), (end, .35)])
    Q, q, worst = [], pose('g1', {'left_shoulder_roll': .2, 'left_elbow': .7, 'hip_pitch': -.3, 'knee': .6, 'ankle_pitch': -.3}), {'hand': 0, 'turn': 0, 'foot': 0}; when = []
    armrest = np.array([.1, -.25, 0, .9, 0, 0, 0])
    for i in range(round(end * FPS) + 1):
        t = i / FPS; v, (z, pitch, waist, sit) = base(t), body(t); W = rot(v[2]); sw = sway(t); c, s = math.cos(pitch / 2), math.sin(pitch / 2)
        q[:3] = [*(v[:2] - h(v[2]) * sit - W[:2, 1] * sw), z - .006 * abs(math.sin(math.pi * t / STEP)) * walking(t)]; yq = np.array([math.cos(v[2] / 2), 0, 0, math.sin(v[2] / 2)]); mujoco.mju_mulQuat(q[3:7], yq, np.array([c, 0, s, 0]))
        q[adr('waist_pitch')] = waist; g = float(grip(t)[0]); w = walking(t); swing = .32 * w * math.sin(math.pi * t / STEP)
        for n, val in dict(thumb_0=0, thumb_1=.5 * (1 - g) - .02 * g, thumb_2=-.02, middle_0=.04 * g, index_0=.04 * g, middle_1=.15 + 1.32 * g, index_1=.15 + 1.32 * g).items(): q[adr('right_hand_' + n)] = val
        bend = np.clip((.75 - z) / .28, 0, 1)  # the left arm: swings, and goes back and out for balance when it bends
        for n, val in dict(shoulder_pitch=.12 + swing + .25 * bend, shoulder_roll=.22 + .55 * bend, shoulder_yaw=0, elbow=.75 - .35 * bend, wrist_roll=0, wrist_pitch=0, wrist_yaw=0).items(): q[adr('left_' + n)] = val
        for side in ('left', 'right'):
            f, lift_ = foot(side, t); start = q.copy(); q, e, _ = solve(q, side + '_ankle_roll_link', np.zeros(3), np.array([f[0], f[1], .035 + lift_]), rot(f[2]), [f'{side}_{n}' for n in LEG], iters=25 if i else 300)
            if e > .006:  # a new start from bent knees
                for n, val in zip(LEG, (-.4, 0, 0, .8, -.4, 0)): start[adr(f'{side}_{n}')] = val
                q, e, _ = solve(start, side + '_ankle_roll_link', np.zeros(3), np.array([f[0], f[1], .035 + lift_]), rot(f[2]), [f'{side}_{n}' for n in LEG], iters=120)
            worst['foot'] = max(worst['foot'], e); e > .01 and when.append((round(t, 2), side[0], round(e, 3), [round(float(x), 2) for x in q[[adr(f'{side}_{n}') for n in LEG]]]))
        p, R = goal(t); near = min(abs(t - take), abs(t - drop)) < .3
        q, e, o = solve(q, 'right_wrist_yaw_link', HOLD, p, R, ['waist_yaw', 'waist_roll'][:1] + ['right_' + n for n in ARM], rest=np.array([0, *armrest]), wrot=.16, iters=30 if i else 400)
        if min(abs(t - take), abs(t - drop)) < .026: print('  hand at', round(t, 2), 'off by', round(e, 4), 'turned', round(o, 3))
        if near: worst['hand'] = max(worst['hand'], e); worst['turn'] = max(worst['turn'], o)
        Q.append(q.copy())
    Q = np.array(Q); print({k: round(x, 3) for k, x in worst.items()}, 'fastest joint', round(np.abs(np.diff(Q[:, 7:], axis=0)).max() * FPS, 1), 'rad/s', 'late', when[::9], 'times', dict(take=take, drop=round(drop, 2), end=round(end, 2)), flush=True)
    return Q
def motions(): return {n: [[round(float(x), 4) for x in q] for q in Q] for n, Q in (('vla', task(CUBE, GREEN, SIDE / 2)), ('stone', task(STONE, RED, .037)))}
if __name__ == '__main__':
    if '--try' in sys.argv: json.dump(motions(), open(C + 't.json', 'w'), separators=(',', ':'))
    else: a = json.load(open(C + 'motions.json')); a.update(motions()); json.dump(a, open(C + 'motions.json', 'w'), separators=(',', ':'))
