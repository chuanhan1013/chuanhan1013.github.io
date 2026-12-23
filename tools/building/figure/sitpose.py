"""The figure sitting with its hands on its thighs: the angles for sets.py."""
from limbs import *
legs = dict(left_hip_pitch=-1.5, right_hip_pitch=-1.5, left_hip_roll=.1, right_hip_roll=-.06, left_knee=1.4, right_knee=1.22, left_ankle=.1, right_ankle=.2, waist_pitch=.06); base = (0, 0, .127); P = posed(legs, base); tr = f['m'] == 2; out = dict(legs)
for side, s, z, x in (('left', 1, .232, .112), ('right', -1, .222, .100)):
    g = tr & (np.abs(P[:, 0] - s * x) < .02) & (np.abs(P[:, 2] - z) < .02); top = P[g, 1].max(); goal = np.array([s * x, top + .015, z])
    q, miss = reach(side, goal, (-s * .12, -.35, 1), (-s * .55, -1, -.2), {f'{side}_shoulder_pitch': (-.4, .05, -1.6, .8), f'{side}_shoulder_roll': (s * .05, .5, -.6 if s > 0 else -.5, .5 if s > 0 else .6), f'{side}_shoulder_yaw': (0, .15, -1.2, 1.2), f'{side}_elbow': (.9, .05, .1, 2.1), f'{side}_forearm': (0, .3, -1.1, 1.1), f'{side}_wrist': (0, .1, -.9, .9)}, legs, base, weight=(1.4, 3)); print(side, 'thigh', top.round(3), 'miss', round(miss, 4), [v.round(2) for v in hand(side, {**legs, **q}, base)]); out.update(q)
out.update(left_fingers=.12, right_fingers=.12, left_tips=.3, right_tips=.3, left_thumb=.1, right_thumb=.1); print(out)
