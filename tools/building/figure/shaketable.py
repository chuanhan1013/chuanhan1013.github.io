"""handshake.json: the figure's joint angles that bring its right palm to each point of a small grid, solved here so
that the page only has to interpolate. Points are metres in the figure's own frame: forward, to its left, up."""
import json; from limbs import *
FREE = dict(waist_yaw=(.1, .6, -.1, .45), waist_pitch=(.06, .6, -.02, .16), right_shoulder_pitch=(-.5, .03, -1.9, .6), right_shoulder_roll=(-.22, .12, -1.2, -.05), right_shoulder_yaw=(0, .06, -1.2, 1.2), right_elbow=(.9, .08, .1, 2.1), right_forearm=(0, .1, -1.1, 1.1), right_wrist=(0, .3, -.6, .6))
BOX = dict(x=[.28, .40, 4], y=[-.18, -.02, 4], z=[.72, .90, 4]); axes = [np.linspace(*BOX[k]) for k in 'xyz']; to = lambda g, s=None: reach('right', np.array(g), (.05, .05, 1), (1, .25, 0), FREE, start=s)
mid, _ = to((-.10, .82, .385)); all_ = [to((y, z, x), mid) for x in axes[0] for y in axes[1] for z in axes[2]]
json.dump(dict(box=BOX, joints=list(FREE), poses=[list(p.values()) for p, _ in all_]), open(C + 'handshake.json', 'w')); G = np.array([list(p.values()) for p, _ in all_]).reshape(4, 4, 4, -1)
print('middle', mid); print('worst miss %.4f m' % max(m for _, m in all_), 'largest step', [np.abs(np.diff(G, axis=i)).max().round(2) for i in range(3)])
