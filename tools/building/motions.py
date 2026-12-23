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
    return q, float(np.linalg.norm(E[:3]))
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
import rooms
# UR5e carries a cup over a wall, always upright. The gripper comes from behind and above; its fingers
# stand left and right of the cup.
at, yaw, k = (0, 1.86, .64), 1.35, 1.6; TILT = math.radians(38); OUT = (0, -math.cos(TILT), -math.sin(TILT)); UP = (0, -math.sin(TILT), math.cos(TILT)); LONG = .262
P = [np.array(c) - LONG * np.array(OUT) for c in rooms.STOMP]; rng = np.random.default_rng(3); best = None
def run(q, n, it, side):
    Q, worst = [], 0
    for i, s in enumerate(np.linspace(0, 1, n)):
        u = ease(s) * 48; a = int(min(u, 47)); p = P[a] * (1 - (u - a)) + P[a + 1] * (u - a)
        for _ in range(7 if i == 0 else 1): q, e = ik('ur5e', q, 'wrist_3_link', np.array([0, .1, 0]), local(p, at, yaw, k), axis=((0, 1, 0), ldir(OUT, yaw)), up=((0, 0, side), ldir(UP, yaw)), iters=150 if n == 90 or i == 0 else it)
        if i == 0 and abs(q).max() > math.pi: q = (q + math.pi) % (2 * math.pi) - math.pi; q, e = ik('ur5e', q, 'wrist_3_link', np.array([0, .1, 0]), local(p, at, yaw, k), axis=((0, 1, 0), ldir(OUT, yaw)), up=((0, 0, side), ldir(UP, yaw)), iters=150)  # no joint near its end
        worst = max(worst, e); Q.append(q)
        if worst > .02 and n < 90: break
    return Q, worst
for trial in range(120):
    side = 1 if trial % 2 else -1
    q = np.array([rng.uniform(-3, 3), rng.uniform(-2.4, -.4), rng.uniform(.6, 2.6) * rng.choice([-1, 1]), rng.uniform(-3, 3), rng.uniform(-3, 3), rng.uniform(-3, 3)]); Q, worst = run(q, 13, 40, side)
    if worst > .02 or len(Q) < 13: continue
    # elbow and wrist above the table but not far above the path, no sudden joint moves
    m, _, _ = model('ur5e'); d = mujoco.MjData(m); low, high = 9, 0
    for x in Q:
        d.qpos[:] = x; mujoco.mj_kinematics(m, d); z = [d.xpos[m.body(n).id][2] for n in ('forearm_link', 'wrist_1_link', 'wrist_2_link')]; low = min(low, *z); high = max(high, *z)
    jump = max(np.abs(np.diff(Q, axis=0)).max(1)); score = min(low, .25) * 2 - jump * .5 - max(0, high - .68) * 2
    if best is None or score > best[0]: best = (score, low, high, jump, Q[0], side); print('stomp start', trial, [round(float(v), 3) for v in best[:4]], side, flush=True)
keep('stomp', *run(best[4], 90, 60, best[5]))
# the humanoid: humanoid.py
import humanoid; out.update(humanoid.motions())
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
