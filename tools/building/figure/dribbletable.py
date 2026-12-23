"""dribble.json: the figure handles a ball. Every trick is a row of bounces from hand to hand; the ball's way follows from the
places and times written here, a palm pushes where the push comes from, and the rest of the body follows.
All tricks begin and end at the same moment, when a ball that the right hand has pushed is on the floor: they can follow each other."""
import sys, json; from multiprocessing import Pool; from moves import *
G = 7 / 1.08; R = .125 / 1.2; PAD = 2
FEET = dict(left=(.185, 0, .135, .22, 0), right=(-.185, 0, -.115, -.30, 0)); HIPS = .525
LOW = .415
# hold(hand, where the ball is caught, where it is pushed off, seconds, body): body = sway of the hips (x, height, z), waist yaw, pitch, roll
def hold(side, a, b, T=.19, at=(0, 0, 0), yaw=0, pitch=.30, roll=0, point=None): return dict(side=side, a=np.array(a, float), b=np.array(b, float), T=T, at=at, yaw=yaw, pitch=pitch, roll=roll, point=point)
def hop(x, z, down=.105, up=.125): return dict(x=x, z=z, down=down, up=up)
R_, L_ = 'right', 'left'
PR = lambda T=.165: hold(R_, (-.25, LOW, .20), (-.25, LOW, .205), T, (-.02, 0, 0), -.14, .36, .03); PL = lambda T=.165: hold(L_, (.255, LOW, .22), (.255, LOW, .225), T, (.025, 0, 0), .10, .36, -.04)
FR, FL = hop(-.25, .205), hop(.255, .22)
# in front of the body, from side to side: the hand reaches round the ball and pulls it across
XR = hold(R_, (-.265, LOW - .02, .215), (-.205, LOW - .03, .245), .18, (-.045, -.012, 0), .22, .42, .08); XL = hold(L_, (.27, LOW - .02, .225), (.21, LOW - .03, .25), .18, (.045, -.012, 0), -.24, .42, -.08); FX = hop(0, .27, .10, .115)
# between the legs: the left foot is in front, so the ball goes from the front right to the back left, and back
BR = hold(R_, (-.26, LOW, .185), (-.225, LOW - .05, .15), .18, (-.035, -.02, 0), .20, .42, .07); BL = hold(L_, (.255, LOW - .05, .0), (.235, LOW - .06, -.005), .18, (.035, -.02, 0), .22, .38, -.09); FB = hop(0, .04, .095, .11)
BR2 = hold(R_, (-.25, LOW - .05, .14), (-.23, LOW - .05, .14), .18, (-.035, -.02, 0), .20, .42, .07)
# behind the back
HR = hold(R_, (-.265, LOW, .12), (-.215, LOW - .03, -.095), .25, (.01, -.025, .05), -.50, .24, .05, (.15, -.85, -.35)); HL = hold(L_, (.23, LOW - .03, -.085), (.262, LOW, .14), .23, (-.005, -.02, .045), .46, .26, -.05, (-.15, -.85, .1)); FH = hop(0, -.31, .10, .12)
# down in the knees, quick and low, from hand to hand
def QR(k=1): return hold(R_, (-.205, LOW - .10, .235), (-.165, LOW - .11, .255), .135, (-.03, -.055 * k, -.02 * k), .20, .36 + .26 * k, .07)
def QL(k=1): return hold(L_, (.21, LOW - .10, .245), (.17, LOW - .11, .26), .135, (.03, -.055 * k, -.02 * k), -.20, .36 + .26 * k, -.07)
FQ = hop(0, .285, .075, .088)
TRICKS = dict(
    pound=[FR, PR(), FR],
    cross=[FR, XR, FX, XL, FX, XR, FX, PL(), FL, XL, FX, PR(), FR],
    legs=[FR, BR, FB, BL, FB, BR2, FB, BL, FB, PR(), FR],
    low=[FR, XR, FX, QL(.8), FQ, QR(), FQ, QL(), FQ, QR(), FQ, QL(), FQ, QR(.7), FX, XL, FX, PR(), FR],
    back=[FR, HR, FH, HL, FL, XL, FX, HR, FH, HL, FL, XL, FX, PR(), FR],
)
def ball(row):
    """-> pieces of the way (start, x y z as cubics in the seconds since then), holds, floor hits"""
    t, pieces, holds, hits = 0., [], [], [0.]; g = np.array([0, G, 0])
    for i in range(1, len(row), 2):
        f0, h, f1 = row[i - 1:i + 2]; F0, F1 = np.array([f0['x'], R, f0['z']]), np.array([f1['x'], R, f1['z']])
        u = f0['up']; v = (h['a'] - F0) / u + g * u / 2; pieces.append((t, np.array([F0, v, -g / 2, 0 * g]))); vin = v - g * u; t += u
        d = f1['down']; vout = (F1 - h['b']) / d + g * d / 2; T = h['T']; a, b = h['a'], h['b']; pieces.append((t, np.array([a, vin, (3 * (b - a) / T - 2 * vin - vout) / T, (2 * (a - b) / T + vin + vout) / T ** 2]))); holds.append((t, t + T, h)); t += T
        pieces.append((t, np.array([b, vout, -g / 2, 0 * g]))); t += d; hits.append(t)
    return pieces, holds, hits, t
def where(pieces, t, order=0):
    i = max(k for k, p in enumerate(pieces) if p[0] <= t + 1e-9); s = t - pieces[i][0]; c = pieces[i][1]
    return c[0] + s * (c[1] + s * (c[2] + s * c[3])) if order == 0 else 2 * c[2] + 6 * s * c[3]
HOVER = dict(left=(.255, .72, .27), right=(-.255, .70, .25)); FACE = dict(left=(-.55, -.70, .30), right=(.55, -.70, .30)); POINT = dict(left=(-.12, .12, 1), right=(.12, .12, 1))
def trick(key):
    pad = TRICKS['pound'][1:] * PAD; row = [FR] + pad + TRICKS[key][1:] + pad; pieces, holds, hits, end = ball(row); n = int(np.ceil(end * HZ)) + 1; T = np.arange(n) / HZ; hands = {}
    for side in ('left', 'right'):
        P, N, A = {}, {}, {}; w = np.ones(n)
        for a, b, h in holds:
            if h['side'] != side: continue
            for i in range(int(np.ceil(a * HZ)), int(b * HZ) + 1):
                t = i / HZ; push = where(pieces, t, 2) + [0, G, 0]; s = (t - a) / (b - a); nrm = -push; nrm[1] = max(nrm[1], 9.); nrm = unit(nrm); P[i] = where(pieces, t) + nrm * (R + THICK); N[i] = -nrm; A[i] = h['point'] or POINT[side]
                if h['point']: A[i] = unit(unit(POINT[side]) * (1 - abs(2 * s - 1)) ** .5 * 0 + np.array(h['point']))
        p = curve(n, P, HOVER[side], 2600); hands[side] = (p, unit(curve(n, A, unit(POINT[side]), 300)), unit(curve(n, N, unit(FACE[side]), 300)))
    mid = [((a + b) / 2, h) for a, b, h in holds]; K = [(t, (*h['at'], h['yaw'], h['pitch'], h['roll'])) for t, h in mid]; b = soften(keys(n, K), .06)
    beat = np.zeros((n, 1))
    for a, e, h in holds: beat[int(a * HZ):int(e * HZ + 3)] = 1     # the body gives with every push
    beat = soften(beat, .045); base = np.c_[b[:, 0], HIPS + b[:, 1] - .016 * beat[:, 0], b[:, 2], np.zeros(n)]
    base[:, 3] = .35 * b[:, 3]; body = dict(waist_yaw=.65 * b[:, 3], waist_pitch=b[:, 4] + .035 * beat[:, 0], waist_roll=b[:, 5])
    out, off = solve(n, body, base, hands, {s: np.repeat(np.array(FEET[s])[None], n, 0) for s in FEET})
    # fingers: open for a ball that comes, closing after it
    for side in ('left', 'right'):
        c = np.full((n, 1), .42)
        for a, e, h in holds:
            if h['side'] == side: c[int((a - .06) * HZ):int(e * HZ)] = .10; c[int(e * HZ):int((e + .09) * HZ)] = .75
        c = soften(c, .022)[:, 0]; out[f'{side}_fingers'] = c; out[f'{side}_tips'] = c * 1.05; out[f'{side}_thumb'] = -.1 + .3 * c
    a, z = hits[PAD], hits[-1 - PAD]; worst = {s: max(off[s][int(np.ceil(x * HZ)):int(y * HZ)].max() for x, y, h in holds if h['side'] == s) if any(h['side'] == s for *_, h in holds) else 0 for s in off}
    return key, dict(n=n, start=a, end=z, base=base, q=out, pieces=pieces, hits=hits, holds=[(x, y, h['side']) for x, y, h in holds], worst=worst)
def ready(_):
    """Without the ball: up a little, both hands in front of him."""
    n, H = 4, .575; one = lambda v: np.repeat(np.array(v, float)[None], n, 0); hands = {'left': (one((.235, .74, .27)), one(unit((-.10, .25, 1))), one(unit((-.80, -.45, .35)))), 'right': (one((-.235, .72, .26)), one(unit((.10, .25, 1))), one(unit((.80, -.45, .35))))}
    body = dict(waist_yaw=np.zeros(n), waist_pitch=np.full(n, .17), waist_roll=np.zeros(n)); base = one((0, H, 0, 0)); q, _ = solve(n, body, base, hands, {s: one(FEET[s]) for s in FEET}, near=.02); q.update(left_fingers=np.full(n, .3), right_fingers=np.full(n, .3)); return dict(hips=H, body={k: round(float(v[-1]), 3) for k, v in q.items()})
if __name__ == '__main__':
    import pickle, time; t = time.time()
    with Pool(4) as p: Z = p.apply_async(ready, (0,)); A = dict(p.map(trick, sys.argv[1:] or TRICKS)); Z = Z.get()
    json.dump(Z, open(C + 'ready.json', 'w'))
    pickle.dump(A, open(C + 'dribble.pkl', 'wb'))
    for k, v in A.items(): print(k, 'seconds %.2f' % (v['end'] - v['start']), 'hits a second %.2f' % ((len(v['hits']) - 1 - 2 * PAD) / (v['end'] - v['start'])), 'palms off by', {s: round(float(x), 3) for s, x in v['worst'].items()})
    print(round(time.time() - t), 's')
