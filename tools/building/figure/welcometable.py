"""The left arm that shows the way in: where the gesture starts, before the chest, and where it ends. For src/building/handshake.ts."""
import json; from limbs import *
FREE = dict(left_shoulder_pitch=(-.3, .05, -1.9, .6), left_shoulder_roll=(.25, .08, -.35, 1.2), left_shoulder_yaw=(0, .05, -1.4, 1.4), left_elbow=(1.2, .05, .1, 2.1), left_forearm=(0, .06, -1.5, 1.5), left_wrist=(0, .2, -.9, .9)); BASE = dict(waist_yaw=.2, waist_pitch=.06)
for n, goal, point, look in (('from', (.13, .80, .27), (.2, .25, 1), (-.5, .8, .2)), ('to', (.36, .80, .17), (1, .12, .35), (-.1, .9, .4))):
    q, m = reach('left', np.array(goal), point, look, FREE, BASE, weight=(1., 1.)); print(n, m, q)
