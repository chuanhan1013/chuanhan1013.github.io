"""play.json: how the figure plays basketball, solved here so that the page only has to interpolate.
dribble: the right palm on top of a ball, by height. shoot: both palms at a ball in front of the chest or above the forehead,
by the ball's place; and the end of a throw. Metres in the figure's own frame (x to its left, y up, z forward)."""
import json, sys; from multiprocessing import Pool; from limbs import *
unit = lambda v: np.array(v, float) / np.linalg.norm(v); step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def stand(q):
    """How high the hips are when the soles are on the floor."""
    P = posed(q); return .64 - P[f['m'] == 2][:, 1].min()
def limbs(side, **rest):
    s = 1 if side == 'left' else -1; R = dict(shoulder_pitch=(-.5, .03, -3.0, .9), shoulder_roll=(s * .25, .12, -.45, 1.3), shoulder_yaw=(0, .08, -1.5, 1.5), elbow=(1., .06, .05, 2.3), forearm=(0, .12, -1.5, 1.5), wrist=(0, .1, -1.15, 1.15)); out = {}
    for k, (r, t, lo, hi) in R.items():
        if k == 'shoulder_roll' and s < 0: lo, hi = -hi, -lo
        out[f'{side}_{k}'] = (rest.get(k, r), t, lo, hi)
    return out
# ---- dribbling: knees a little bent, the chest over the ball
LOW = dict(left_hip_pitch=-.42, right_hip_pitch=-.42, left_knee=.72, right_knee=.72, left_ankle=-.30, right_ankle=-.30, left_hip_roll=.07, right_hip_roll=-.07, waist_pitch=.20, waist_yaw=-.10); LOW['base'] = None
def body(d): q = {k: v for k, v in d.items() if k != 'base'}; return q, (0, 0, float(stand(q)))
SPOT, HAND = (-.255, .275), np.linspace(.60, .87, 8)     # the palm: to the side and forward; its heights
def dribble(h): q, base = body(LOW); return reach('right', np.array([SPOT[0], h, SPOT[1]]), (.12, -.10 - .5 * step(h, .75, .95), 1), (.10, -1, -.05), limbs('right', shoulder_pitch=-.2, shoulder_roll=-.2, elbow=1.3), q, base, weight=(.8, 1.8))
# ---- shooting
R, SIDE, F, U = .1083, -.03, np.linspace(.25, .40, 4), np.linspace(.80, 1.33, 6); THICK = .012
STAND = dict(left_hip_pitch=-.16, right_hip_pitch=-.16, left_knee=.28, right_knee=.28, left_ankle=-.12, right_ankle=-.12, left_hip_roll=.05, right_hip_roll=-.05, waist_pitch=.04)
def shoot(a):
    fw, u = a; q, base = body(STAND); b = np.array([SIDE, u, fw]); up = step(u, .9, 1.32); d = unit(np.array([.45, .30, .85]) * (1 - up) + np.array([.12, .86, .50]) * up); point = unit(np.array([.1, .95, .15]) * (1 - up) + np.array([0, .45, -.9]) * up); point = unit(point - (point @ d) * d)
    r, m1 = reach('right', b - d * (R + THICK), point, d, limbs('right', shoulder_pitch=-.6 - 1.2 * up, elbow=1.7, shoulder_roll=-.15), q, base, weight=(.9, 1.2))
    d = unit([-1, .12, .10 + .25 * (1 - up)]); point = unit(np.array([0, .75, .65])); point = unit(point - (point @ d) * d); l, m2 = reach('left', b - d * (R + THICK), point, d, limbs('left', shoulder_pitch=-.6 - 1.0 * up, elbow=1.5, shoulder_roll=.1), q, base, weight=(.8, 1.0)); return {**r, **l}, max(m1, m2)
def end(_):
    q = dict(STAND, left_hip_pitch=-.03, right_hip_pitch=-.03, left_knee=.05, right_knee=.05, left_ankle=-.02, right_ankle=-.02, waist_pitch=.06); q, base = body(q); r, m1 = reach('right', np.array([-.105, 1.30, .25]), (.05, -.45, 1), (0, -1, -.45), limbs('right', shoulder_pitch=-2.3, elbow=.3), q, base, weight=(1.2, 1.2)); l, m2 = reach('left', np.array([.10, 1.13, .28]), (0, .8, .6), (-1, 0, 0), limbs('left', shoulder_pitch=-1.7, elbow=.9), q, base, weight=(1., 1.)); return {**r, **l}, max(m1, m2), q, base[2]
if __name__ == '__main__':
    with Pool(4) as p: A, B_, E = p.map_async(dribble, HAND), p.map_async(shoot, [(a, b) for a in F for b in U]), p.apply_async(end, (0,)); A, B_, E = A.get(), B_.get(), E.get()
    lowq, lowb = body(LOW); sq, sb = body(STAND); J1, J2 = list(A[0][0]), list(B_[0][0]); r3 = lambda v: round(float(v), 3)
    json.dump(dict(dribble=dict(at=list(SPOT), low=float(HAND[0]), high=float(HAND[-1]), hips=r3(lowb[2]), body=lowq, joints=J1, poses=[list(a.values()) for a, _ in A]),
                   shoot=dict(side=SIDE, forward=[.25, .40, 4], up=[.80, 1.33, 6], hips=r3(sb[2]), body=sq, joints=J2, poses=[list(a.values()) for a, _ in B_], end=dict(hips=r3(E[3]), body=E[2], pose=[E[0][k] for k in J2]))), open(C + 'play.json', 'w'))
    print('dribble worst %.4f' % max(m for _, m in A), 'shoot', np.array([m for _, m in B_]).reshape(4, 6).round(3).tolist(), 'end %.4f' % E[1], 'hips', lowb[2], sb[2], E[3]); D = np.array([list(a.values()) for a, _ in A]); print('largest step', np.abs(np.diff(D, axis=0)).max(0).round(2)); G = np.array([list(a.values()) for a, _ in B_]).reshape(4, 6, -1); print(np.abs(np.diff(G, axis=0)).max((0, 1)).round(2), np.abs(np.diff(G, axis=1)).max((0, 1)).round(2))
