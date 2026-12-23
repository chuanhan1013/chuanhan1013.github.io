"""Joint trajectories, solved with MuJoCo kinematics. Frames are full qpos vectors, saved as motions.json."""
import sys, json
from kit import *
import numpy as np
def ik(name, q, body, off, target, axis=None, joints=None, iters=120, rest=None, up=None, wrot=.25):
    """Damped least squares: `off` on `body` to `target`; tool `axis` = (local axis, world direction)."""
    m, _, _ = model(name); d = mujoco.MjData(m); q = np.array(q, float); b = m.body(body).id
    dof = [m.jnt_dofadr[j] for j in range(m.njnt) if m.jnt_type[j] == 3 and (joints is None or any(t in m.joint(j).name for t in joints))]
    adr = [m.jnt_qposadr[j] for j in range(m.njnt) if m.jnt_dofadr[j] in dof]; rng = [m.jnt_range[j] for j in range(m.njnt) if m.jnt_dofadr[j] in dof]
    rest = q[adr].copy() if rest is None else np.array(rest)[adr]
    for _ in range(iters):
        d.qpos[:] = q; mujoco.mj_kinematics(m, d); mujoco.mj_comPos(m, d)
        R = d.xmat[b].reshape(3, 3); p = d.xpos[b] + R @ off; Jp = np.zeros((3, m.nv)); Jr = np.zeros((3, m.nv)); mujoco.mj_jac(m, d, Jp, Jr, p, b)
        E, J = [np.array(target) - p], [Jp[:, dof]]
        for ax in (axis, up):
            if ax is None: continue
            a = R @ np.array(ax[0], float); E.append(wrot * np.cross(a, ax[1])); J.append(wrot * Jr[:, dof])
        E, J = np.concatenate(E), np.vstack(J); lam = 1e-3; H = J.T @ J + lam * np.eye(len(dof)); dq = np.linalg.solve(H, J.T @ E + lam * .15 * (rest - q[adr]))
        q[adr] = np.clip(q[adr] + np.clip(dq, -.2, .2), [r[0] for r in rng], [r[1] for r in rng])
    return q, float(np.linalg.norm(E[0]))
def local(p, at, yaw, k):
    v = (np.array(p) - at) / k; c, s = math.cos(-yaw), math.sin(-yaw); return np.array([c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]])
def ldir(v, yaw): c, s = math.cos(-yaw), math.sin(-yaw); return np.array([c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]])
ease = lambda t: t * t * t * (10 - 15 * t + 6 * t * t)
def track(name, q0, body, off, keys, at, yaw, k, fps=20, **kw):
    """keys: (seconds, point, tool direction). Returns frames and the worst tracking error."""
    Q, q, worst = [], np.array(q0, float), 0
    for (t0, p0, d0), (t1, p1, d1) in zip(keys, keys[1:]):
        n = max(1, round((t1 - t0) * fps))
        for i in range(n):
            s = ease(i / n); p = np.array(p0) * (1 - s) + np.array(p1) * s; v = np.array(d0, float) * (1 - s) + np.array(d1, float) * s; v /= np.linalg.norm(v)
            q, e = ik(name, q, body, off, local(p, at, yaw, k), axis=((0, 0, 1) if name == 'ur5e' else (1, 0, 0), ldir(v, yaw)), iters=60 if Q else 400, **kw); worst = max(worst, e); Q.append(q.copy())
    return Q, worst
out = {}
def keep(n, Q, w): out[n] = [[round(float(x), 4) for x in q] for q in Q]; print(n, len(Q), 'worst error', round(w, 4), flush=True)
# UR5e takes a panel off the wall and stacks it
Y, X = (0, 1, 0), (1, 0, 0); g = .1 * 1.2
import rooms
at, yaw, k = (.5, 1.6, .51), 2.2, 1.2; w = 2.415
keys = [(0, (.3, 1.98, 1.25), Y), (1.6, (.26, w - .03, 1.12), Y), (2.2, (.26, w - .03, 1.12), Y), (3.4, (.3, 1.98, 1.16), Y), (5.4, (1.05, 1.95, .95), X), (6.6, (1.2, 2.05, .62), X), (7.2, (1.2, 2.05, .62), X), (8.2, (1.02, 1.98, .9), X), (10, (.3, 1.98, 1.25), Y)]
q0 = pose('ur5e', {'shoulder_pan': 1.0, 'shoulder_lift': -1.6, 'elbow': 1.9, 'wrist_1': -.3, 'wrist_2': 1.57 - 3.14})
keep('astar', *track('ur5e', q0, 'wrist_3_link', np.array([0, 0.0, .1]), keys, at, yaw, k, up=None))
# UR5e carries a cup over a wall, always upright
at, yaw, k = (0, 1.86, .64), 1.35, 1.6; F = (0, -1, 0); P = [(x, y + .17, z) for x, y, z in rooms.STOMP]
rng = np.random.default_rng(3); best = None
def run(q, n, it):
    Q, worst = [], 0
    for i, s in enumerate(np.linspace(0, 1, n)):
        u = ease(s) * 48; a = int(min(u, 47)); p = np.array(P[a]) * (1 - (u - a)) + np.array(P[a + 1]) * (u - a)
        q, e = ik('ur5e', q, 'wrist_3_link', np.array([0, 0, .1]), local(p, at, yaw, k), axis=((0, 0, 1), ldir(F, yaw)), iters=200 if i == 0 else it); worst = max(worst, e); Q.append(q)
        if worst > .02 and n < 90: break
    return Q, worst
for _ in range(60):
    q = np.array([rng.uniform(-3, 3), rng.uniform(-2.4, -.6), rng.uniform(.8, 2.6), rng.uniform(-3, 3), rng.choice([-1.57, 1.57]), 0]); Q, worst = run(q, 13, 40)
    if worst > .02 or len(Q) < 13: continue
    # elbow well above the table, no sudden joint moves
    m, _, _ = model('ur5e'); d = mujoco.MjData(m); low = 9
    for x in Q: d.qpos[:] = x; mujoco.mj_kinematics(m, d); low = min(low, d.xpos[m.body('wrist_1_link').id][2], d.xpos[m.body('forearm_link').id][2])
    jump = max(np.abs(np.diff(Q, axis=0)).max(1)); score = low - jump * .3
    if best is None or score > best[0]: best = (score, low, jump, Q[0])
print('stomp start', best and best[:3])
keep('stomp', *run(best[3], 90, 60))
# G1 moves the cube to the green area
at, yaw, k = (.12, 1.92, 0), -math.pi / 2, 1.42; q0 = pose('g1', {'left_shoulder_pitch': .1, 'left_shoulder_roll': .25, 'left_elbow': .6, 'right_shoulder_pitch': -.3, 'right_shoulder_roll': -.2, 'right_elbow': .5, 'waist_pitch': .18}); q0[2] = .785
A, B, h = (-.1, 1.12), (.42, 1.1), .90; D1, D2 = (.15, -1, -.55), (.35, -1, -.55)
keys = [(0, (-.3, 1.3, 1.12), D1), (1.4, (*A, h + .12), D1), (2.2, (*A, h - .02), D1), (2.8, (*A, h - .02), D1), (3.8, (*A, h + .2), D1), (5.4, (*B, h + .2), D2), (6.2, (*B, h - .02), D2), (6.8, (*B, h - .02), D2), (7.6, (*B, h + .16), D2), (9.4, (-.3, 1.3, 1.12), D1)]
keep('vla', *track('g1', q0, 'right_wrist_yaw_link', np.array([.14, 0, 0]), keys, at, yaw, k, joints=('waist_yaw', 'waist_pitch', 'right_shoulder', 'right_elbow', 'right_wrist'), rest=q0, wrot=.12))
# Go2 trots on the spot
m, _, _ = model('go2'); q0 = pose('go2'); q0[2] = .29; d = mujoco.MjData(m); d.qpos[:] = q0; mujoco.mj_kinematics(m, d); legs = ('FL', 'FR', 'RL', 'RR'); foot = np.array([0, 0, -.213]); base = {l: d.xpos[m.body(l + '_calf').id] + d.xmat[m.body(l + '_calf').id].reshape(3, 3) @ foot for l in legs}
Q, worst, q = [], 0, q0
for i in range(24):
    q = q.copy(); ph = i / 24; q[2] = .29 + .008 * math.sin(4 * math.pi * ph); q[3:7] = 1, .012 * math.sin(2 * math.pi * ph), .02 * math.sin(4 * math.pi * ph + 1), 0; q[3:7] /= np.linalg.norm(q[3:7])
    for l in legs:
        a = (ph + (.5 if l in ('FR', 'RL') else 0)) % 1; b = base[l].copy(); b[2] = .022
        if a < .5: b[0] += .09 * (1 - 4 * a)
        else: s = (a - .5) * 2; b[0] += -.09 + .18 * ease(s); b[2] += .085 * math.sin(math.pi * s)
        q, e = ik('go2', q, l + '_calf', foot, b, joints=(l,), iters=60); worst = max(worst, e)
    Q.append(q)
keep('sata', Q, worst)
json.dump(out, open(C + 'motions.json', 'w'), separators=(',', ':'))
