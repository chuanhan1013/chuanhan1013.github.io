"""play.json: how the figure plays basketball, solved here so that the page only has to interpolate.
dribble: the right palm on top of a ball, by height. shoot: both palms at a ball in front of the chest or above the forehead,
by the ball's place; and the end of a throw. Metres in the figure's own frame (x to its left, y up, z forward)."""
import json, sys; from multiprocessing import Pool; from limbs import *; from feet import legs
unit = lambda v: np.array(v, float) / np.linalg.norm(v); step = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def limbs(side, **rest):
    s = 1 if side == 'left' else -1; R = dict(shoulder_pitch=(-.5, .03, -3.0, .9), shoulder_roll=(s * .25, .12, -.45, 1.3), shoulder_yaw=(0, .08, -1.5, 1.5), elbow=(1., .06, .05, 2.3), forearm=(0, .12, -1.5, 1.5), wrist=(0, .1, -1.15, 1.15)); out = {}
    for k, (r, t, lo, hi) in R.items():
        if k == 'shoulder_roll' and s < 0: lo, hi = -hi, -lo
        out[f'{side}_{k}'] = (rest.get(k, r), t, lo, hi)
    return out
# ---- dribbling: knees a little bent, the chest over the ball
CHEST = dict(waist_pitch=.24, waist_yaw=-.10)
def crouch(h): return dict(legs(h, left=(.13, .055), right=(.125, -.065)), **CHEST)
UP, DOWN = .588, .548; LOW, DEEP = crouch(UP), crouch(DOWN)     # he gives a little with every bounce; the hand's angles stay the same
SPOT, HAND = (-.255, .275), np.linspace(.60, .87, 8)     # the palm: to the side and forward; its heights
def dribble(h): q, base = LOW, (0, 0, UP); return reach('right', np.array([SPOT[0], h, SPOT[1]]), (.12, -.10 - .5 * step(h, .75, .95), 1), (.10, -1, -.05), limbs('right', shoulder_pitch=-.2, shoulder_roll=-.2, elbow=1.3), q, base, weight=(.8, 1.8))
# ---- shooting
R, SIDE, F, U = .1083, -.03, np.linspace(.25, .40, 4), np.linspace(.80, 1.33, 6); THICK = .012
STAND = dict(legs(.626, left=(.11, .03), right=(.11, -.03)), waist_pitch=.05); SB = (0, 0, .626)
def shoot(a):
    fw, u = a; q, base = STAND, SB; b = np.array([SIDE, u, fw]); up = step(u, .9, 1.32); d = unit(np.array([.45, .30, .85]) * (1 - up) + np.array([.12, .86, .50]) * up); point = unit(np.array([.1, .95, .15]) * (1 - up) + np.array([0, .45, -.9]) * up); point = unit(point - (point @ d) * d)
    r, m1 = reach('right', b - d * (R + THICK), point, d, limbs('right', shoulder_pitch=-.6 - 1.2 * up, elbow=1.7, shoulder_roll=-.15), q, base, weight=(.9, 1.2))
    d = unit([-1, .12, .10 + .25 * (1 - up)]); point = unit(np.array([0, .75, .65])); point = unit(point - (point @ d) * d); l, m2 = reach('left', b - d * (R + THICK), point, d, limbs('left', shoulder_pitch=-.6 - 1.0 * up, elbow=1.5, shoulder_roll=.1), q, base, weight=(.8, 1.0)); return {**r, **l}, max(m1, m2)
def end(_):
    """The follow-through: the arm beside the head, so that the face stays free; the wrist falls forward."""
    q, base = dict(legs(.632, left=(.11, .02), right=(.11, -.02)), waist_pitch=.04), (0, 0, .632)
    r, m1 = reach('right', np.array([-.262, 1.30, .185]), (.10, -.45, 1), (.1, -1, -.45), limbs('right', shoulder_pitch=-2.3, elbow=.25, shoulder_roll=-.5), q, base, weight=(1.3, .8)); l, m2 = reach('left', np.array([.17, .93, .27]), (-.1, .75, .65), (-.6, -.1, .5), limbs('left', shoulder_pitch=-1., elbow=1.1), q, base, weight=(.8, .8)); return {**r, **l}, max(m1, m2), q, base[2]
def rest(_):
    """Without a ball: the arms hang, a little bent."""
    r, m1 = reach('right', np.array([-.225, .63, .10]), (-.05, -.9, .5), (1, 0, .25), limbs('right', shoulder_pitch=0, elbow=.5, shoulder_roll=-.1), STAND, SB, weight=(.6, .6)); l, m2 = reach('left', np.array([.225, .63, .10]), (.05, -.9, .5), (-1, 0, .25), limbs('left', shoulder_pitch=0, elbow=.5, shoulder_roll=.1), STAND, SB, weight=(.6, .6)); return {**r, **l}, max(m1, m2)
if __name__ == '__main__':
    with Pool(4) as p: A, B_, E, Q = p.map_async(dribble, HAND), p.map_async(shoot, [(a, b) for a in F for b in U]), p.apply_async(end, (0,)), p.apply_async(rest, (0,)); A, B_, E, Q = A.get(), B_.get(), E.get(), Q.get()
    J1, J2 = list(A[0][0]), list(B_[0][0]); r3 = lambda v: round(float(v), 3)
    json.dump(dict(dribble=dict(at=list(SPOT), low=float(HAND[0]), high=float(HAND[-1]), hips=UP, body=LOW, deep=dict(hips=DOWN, body=DEEP), joints=J1, poses=[list(a.values()) for a, _ in A]),
                   shoot=dict(side=SIDE, forward=[.25, .40, 4], up=[.80, 1.33, 6], hips=SB[2], body=STAND, joints=J2, rest=[Q[0][k] for k in J2], poses=[list(a.values()) for a, _ in B_], end=dict(hips=r3(E[3]), body=E[2], pose=[E[0][k] for k in J2]))), open(C + 'play.json', 'w'))
    print('dribble worst %.4f' % max(m for _, m in A), 'shoot', np.array([m for _, m in B_]).reshape(4, 6).round(3).tolist(), 'end %.4f' % E[1], 'rest %.4f' % Q[1]); D = np.array([list(a.values()) for a, _ in A]); print('largest step', np.abs(np.diff(D, axis=0)).max(0).round(2)); G = np.array([list(a.values()) for a, _ in B_]).reshape(4, 6, -1); print(np.abs(np.diff(G, axis=0)).max((0, 1)).round(2), np.abs(np.diff(G, axis=1)).max((0, 1)).round(2))
