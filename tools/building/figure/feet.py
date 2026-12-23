"""Legs that stand on the floor: hips at a height, each foot flat at its own place."""
from limbs import *; from scipy.optimize import least_squares
def ankle(side, q, base):
    chain = []; i = name[side + '_ankle']
    while i > 0: chain.append(i); i = B[i]['p']
    R, p = np.eye(3), np.array([base[0], base[2], -base[1]], float)
    for i in chain[::-1]:
        b = B[i]; p = p + R @ np.array(b['t'], float); R = R @ turn(b['j'][1], q.get(b['j'][0], 0.)) if 'j' in b else R
    return p, R @ np.array([0, 0, 1.])
SOLE = {s: ankle(s, {}, (0, 0, .64))[0] for s in ('left', 'right')}
FLOOR = posed({})[f['m'] == 2][:, 1].min()
def legs(hips, **feet):
    """feet: side=(sideways, forward), metres -> joint angles"""
    out = {}
    for side, (x, z) in feet.items():
        s = 1 if side == 'left' else -1; goal = np.array([s * x, SOLE[side][1] - FLOOR, z]); N = [f'{side}_{k}' for k in ('hip_roll', 'hip_pitch', 'knee', 'ankle')]
        def off(v): p, a = ankle(side, dict(zip(N, v)), (0, 0, hips)); return np.r_[(p - goal) * 100, a[1] * 10]
        r = least_squares(off, [s * .08, -.5, .9, -.4], bounds=([-.6, -1.6, .02, -.9], [.6, .6, 2.2, .6])); out.update({k: round(float(v), 3) for k, v in zip(N, r.x)}); assert np.abs(r.fun).max() < .3, (side, hips, r.fun, r.x)
    return out
if __name__ == '__main__':
    print(SOLE, FLOOR, name.keys())
    for h in (.64, .60, .56, .53): print(h, legs(h, left=(.10, .07), right=(.13, -.07)))
