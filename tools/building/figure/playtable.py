"""play.json: both hands of the figure at a ball in front of the chest or above the forehead, by the ball's place, for a ball that a
visitor moves; the page only has to interpolate. Metres in the figure's own frame (x to its left, y up, z forward)."""
import json, sys; from multiprocessing import Pool; from limbs import *; from shottable import FEET, R, HIPS; from moves import leg
unit = lambda v: np.array(v, float) / np.linalg.norm(v); step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def limbs(side, **rest):
    s = 1 if side == 'left' else -1; R = dict(shoulder_pitch=(-.5, .03, -3.0, .9), shoulder_roll=(s * .25, .12, -.45, 1.3), shoulder_yaw=(0, .08, -1.5, 1.5), elbow=(1., .06, .05, 2.3), forearm=(0, .12, -1.5, 1.5), wrist=(0, .1, -1.15, 1.15)); out = {}
    for k, (r, t, lo, hi) in R.items():
        if k == 'shoulder_roll' and s < 0: lo, hi = -hi, -lo
        out[f'{side}_{k}'] = (rest.get(k, r), t, lo, hi)
    return out
# ---- shooting
SIDE, F, U = -.03, np.linspace(.25, .40, 4), np.linspace(.80, 1.33, 6); THICK = .012
SB = (0, 0, HIPS); STAND = {f'{s}_{k}': round(float(v), 3) for s in FEET for k, v in zip(('hip_pitch', 'hip_roll', 'hip_yaw', 'knee', 'ankle'), leg(s, FEET[s], (0, HIPS, 0, 0), np.array([-.3, 0, 0, .4, -.1])))}; STAND['waist_pitch'] = .05
def shoot(a):
    fw, u = a; q, base = STAND, SB; b = np.array([SIDE, u, fw]); up = step(u, .9, 1.32); d = unit(np.array([.45, .30, .85]) * (1 - up) + np.array([.12, .86, .50]) * up); point = unit(np.array([.1, .95, .15]) * (1 - up) + np.array([0, .45, -.9]) * up); point = unit(point - (point @ d) * d)
    r, m1 = reach('right', b - d * (R + THICK), point, d, limbs('right', shoulder_pitch=-.6 - 1.2 * up, elbow=1.7, shoulder_roll=-.15), q, base, weight=(.9, 1.2))
    d = unit([-1, .12, .10 + .25 * (1 - up)]); point = unit(np.array([0, .75, .65])); point = unit(point - (point @ d) * d); l, m2 = reach('left', b - d * (R + THICK), point, d, limbs('left', shoulder_pitch=-.6 - 1.0 * up, elbow=1.5, shoulder_roll=.1), q, base, weight=(.8, 1.0)); return {**r, **l}, max(m1, m2)
def rest(_):
    """Without a ball: the arms hang, a little bent."""
    r, m1 = reach('right', np.array([-.225, .63, .10]), (-.05, -.9, .5), (1, 0, .25), limbs('right', shoulder_pitch=0, elbow=.5, shoulder_roll=-.1), STAND, SB, weight=(.6, .6)); l, m2 = reach('left', np.array([.225, .63, .10]), (.05, -.9, .5), (-1, 0, .25), limbs('left', shoulder_pitch=0, elbow=.5, shoulder_roll=.1), STAND, SB, weight=(.6, .6)); return {**r, **l}, max(m1, m2)
if __name__ == '__main__':
    with Pool(4) as p: B_, Q = p.map_async(shoot, [(a, b) for a in F for b in U]), p.apply_async(rest, (0,)); B_, Q = B_.get(), Q.get()
    J = list(B_[0][0]); json.dump(dict(side=SIDE, forward=[.25, .40, 4], up=[.80, 1.33, 6], hips=SB[2], body=STAND, joints=J, rest=[Q[0][k] for k in J], poses=[list(a.values()) for a, _ in B_]), open(C + 'play.json', 'w'))
    print('palms off by', np.array([m for _, m in B_]).reshape(4, 6).round(3).tolist(), 'rest %.4f' % Q[1])
