"""shot.json: one jump shot of the figure, from the catch at the chest to the arms at rest: down into the knees, up, the ball leaves
at the top, the wrist falls forward, the guiding hand stays where it was, he lands, and both arms come down together."""
import sys; from multiprocessing import Pool; from moves import *
R = .13 / 1.1; SIZE = .99; YAW = 1.20
AT = np.array([-1.22, 0, -1.92]) * .9; HOOP = np.array([.8, 1.4, -2.17]) * .9; G, FLIGHT = 6.2 * .9, .76
FEET = dict(left=(.115, 0, .02, .10, 0), right=(-.115, 0, .055, -.10, 0)); HIPS = .626
LEAVE, END = .60, 1.80
CHEST = np.array([-.03, .86, .30])
def own(v): c, s = np.cos(YAW), np.sin(YAW); return np.array([v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c]) / SIZE
# the shooting arm: shoulder forward and up, sideways, about itself; elbow; forearm; wrist sideways, wrist towards the palm
SET = np.array([-1.80, .40, 0, 1.40, -1.50, 0, -1.20])       # elbow under the ball, wrist bent back
OUT = np.array([-2.42, .36, 0, .22, -1.50, 0, -1.05])         # the ball leaves
THRU = np.array([-2.47, .40, 0, .03, -1.50, 0, 1.33])        # elbow up, arm straight, wrist down
GUIDE = np.array([-1.98, .10, 0, .32, 0, 0, 0])            # the other arm stays up beside it
def shot(_=0):
    n = int(END * HZ) + 1; T = np.arange(n) / HZ; go = round(LEAVE * HZ); at = round(.43 * HZ); late = lambda t: round(t * HZ)
    # the body: knees, jump, landing
    jump = lambda t: np.clip(1 - ((t - .655) / .165) ** 2, 0, None) * .085
    J = jump(T); h = soften(keys(n, [(0, HIPS), (.06, HIPS), (.24, .515), (.30, .525), (.47, .645), (.80, .640), (.90, .575), (1.0, .590), (1.18, .622), (END, HIPS)]), .035)[:, 0] + J
    lean = soften(keys(n, [(0, .05), (.24, .23), (.48, .02), (.66, -.03), (.90, .13), (1.2, .05), (END, .05)]), .04); twist = soften(keys(n, [(0, 0), (.24, -.08), (.58, .30), (.72, .44), (1.15, .38), (1.7, 0), (END, 0)]), .05); base = np.c_[np.zeros(n), h, soften(keys(n, [(0, 0), (.24, -.015), (.6, .02), (.9, .03), (1.5, 0), (END, 0)]), .05)[:, 0], np.zeros(n)]
    body = dict(waist_yaw=twist[:, 0], waist_pitch=lean[:, 0], waist_roll=np.zeros(n)); air = soften(keys(n, [(0, 0), (.42, 0), (.50, .55), (.60, .75), (.72, .60), (.82, .10), (.88, 0), (END, 0)]), .02)[:, 0]
    # where that arm holds the ball at two moments; `up`: how far the ball has rolled towards the fingers
    def held(q, i, up): p, a, d, _ = palm('right', {**{k: v[i] for k, v in body.items()}, **dict(zip([f'right_{k}' for k in ARM], q))}, base[i]); return p + d * (R + THICK) + a * up, a, d
    (ready, a1, d1), (rel, a2, d2) = held(SET, at, .005), held(OUT, go, .03)
    # the ball: down, up past the face, away
    to = own(HOOP - AT); g = np.array([0, -G / SIZE, 0]); v = (to - rel) / FLIGHT - g * FLIGHT / 2; K = {0: CHEST, 1: CHEST, 2: CHEST, late(.22): (-.06, .755, .275), at: ready}
    for i in range(3): K[go + i] = rel + v * i / HZ
    b = curve(go + 3, K, CHEST, .1); b = np.r_[b, [rel + v * s + g * s * s / 2 for s in T[go + 3:] - LEAVE]]
    square = lambda p, d: unit(p - (p * d).sum(1, keepdims=True) * d)
    blend = lambda points: unit(soften(keys(n, points), .02)); wait = lambda d, a, gap: (CHEST - d[0] * (R + THICK + gap), a[0], d[0])
    # the shooting hand: behind the ball, under it, behind it again; the ball rolls off its fingers
    d = blend([(0, (.40, .32, .85)), (.10, (.40, .32, .85)), (.40, d1), (.48, d1), (LEAVE, d2), (END, d2)]); a = square(blend([(0, (.1, .95, .15)), (.10, (.1, .95, .15)), (.40, a1), (.48, a1), (LEAVE, a2), (END, a2)]), d); roll = np.interp(T, [0, .46, LEAVE], [0, .005, .03])[:, None]; PR = b - d * (R + THICK) - a * roll
    # the guiding hand: beside the ball; it lets go a little earlier
    d3 = blend([(0, (-1, .12, .25)), (.12, (-1, .12, .25)), (.42, (-.80, .10, .59)), (END, (-.80, .10, .59))]); a3 = square(blend([(0, (0, .75, .65)), (.12, (0, .75, .65)), (.42, (0, .97, .25)), (END, (0, .97, .25))]), d3); PL = b - d3 * (R + THICK); off = late(.50)
    CATCH = dict(left=np.array([-.55, .15, 0, 1.75, 0, 0, 0]), right=np.array([-.55, -.12, 0, 1.75, 0, 0, 0]))
    rest = dict(right=keys(n, [(0, CATCH['right']), (.10, CATCH['right']), (.40, SET), (.46, SET), (LEAVE, OUT), (END, OUT)]), left=keys(n, [(0, CATCH['left']), (.12, CATCH['left']), (.42, np.array([-1.85, -.25, 0, .8, 0, 0, 0])), (.55, GUIDE), (END, GUIDE)]))
    feet = {s: np.array([(FEET[s][0], J[i], FEET[s][2] + base[i, 2] * min(1, J[i] / .03), FEET[s][3], air[i]) for i in range(n)]) for s in FEET}
    out, off_ = solve(n, body, base, dict(right=(PR, a, d), left=(PL, a3, d3)), feet, rest, tight=.03)
    # without the ball the joints go their own way: up and held, then both arms down together, open for the next ball
    last = {k: v[-1] for k, v in body.items()}
    for side, till, dd, aa, held_ in (('right', go, d, a, THRU), ('left', off, d3, a3, GUIDE)):
        N = [f'{side}_{k}' for k in ARM]; Q = np.stack([out[k] for k in N], 1); p, a_, d_ = wait(dd, aa, .05); end = Q[0].copy()
        for _ in range(12): end = arm(side, p, a_, d_, last, base[-1], end, CATCH[side], tight=.03)
        droop = np.array([.10, 0, 0, .06, 0, 0, -.05]) if side == 'right' else np.array([.10, 0, 0, .08, 0, 0, .10])
        G_ = {i: Q[i] for i in range(till + 1)}; G_.update({late(.70): held_, late(.80): held_, late(1.0): held_ + droop * .5, late(1.18): held_ + droop, late(1.72): end, n - 2: end, n - 1: end}); X = curve(n, G_, held_, .1)
        if side == 'right': X[late(.62):late(1.20), 3] = np.clip(X[late(.62):late(1.20), 3], .02, None)
        lo, hi = armrange(side); out.update({k: np.clip(X[:, j], lo[j], hi[j]) for j, k in enumerate(N)})
    k = lambda pts, s=.02: soften(keys(n, pts), s)[:, 0]; out['right_fingers'] = k([(0, .12), (LEAVE - .02, .04), (LEAVE + .08, .50), (1.18, .45), (1.5, .15), (END, .10)]); out['right_tips'] = out['right_fingers'] * .8 + .05; out['right_thumb'] = k([(0, -.1), (END, 0)]); out['left_fingers'] = k([(0, .10), (LEAVE, .04), (1.18, .08), (END, .08)]); out['left_tips'] = out['left_fingers'] * .8 + .05; out['left_thumb'] = k([(0, -.1), (END, 0)])
    return dict(n=n, start=0., end=END, leave=LEAVE, base=base, q=out, ball=b, off={s: (off_[s] * 1000).round().astype(int) for s in off_}, v=v, rel=rel, till=dict(right=go, left=off))
if __name__ == '__main__':
    import pickle, time; t = time.time(); v = shot(); pickle.dump(dict(shot=v), open(C + 'shot.pkl', 'wb')); print('palms off by, mm', {s: x[:v['till'][s] + 1:2].tolist() for s, x in v['off'].items()}, 'speed', v['v'].round(2), 'leaves at', v['rel'].round(3), round(time.time() - t, 1), 's')
