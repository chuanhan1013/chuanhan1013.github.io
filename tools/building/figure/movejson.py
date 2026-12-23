"""moves.json for the page: every clip as whole numbers (milliradians, tenths of a millimetre), each the difference to the one before."""
import json, pickle; from moves import *; import dribbletable as D, shottable as S
FPS = 30; J = [f'{s}_{k}' for s in ('left', 'right') for k in ARM + LEG + ('fingers',)] + ['waist_yaw', 'waist_pitch', 'waist_roll']
def clip(v, a, b, meet=None):
    """from second a to b of a solved movement; `meet`: the pose in which it begins and ends"""
    n = round((b - a) * FPS); T = np.linspace(a, b, n + 1); t = np.arange(v['n']) / HZ; X = np.c_[v['base'], np.stack([v['q'].get(j, np.zeros(v['n'])) for j in J], 1)]; Y = np.stack([np.interp(T, t, X[:, i]) for i in range(X.shape[1])], 1)
    if meet is not None:
        k = 5; w = np.clip(1 - np.arange(n + 1) / k, 0, 1)[:, None]; w = w * w * (3 - 2 * w); Y = Y + w * (meet - Y[0]) + w[::-1] * (meet - Y[-1])
    return Y
def pack(Y):
    Z = np.round(Y * np.r_[[1e4] * 3, [1e3] * (Y.shape[1] - 3)]).astype(int); return [[int(c[0]), *np.diff(c).tolist()] for c in Z.T]
A = pickle.load(open(C + 'dribble.pkl', 'rb')); s = pickle.load(open(C + 'shot.pkl', 'rb'))['shot']; r = lambda x, d=4: [round(float(i), d) for i in np.ravel(x)]
p = A['pound']; meet = clip(p, p['start'], p['end'])[0]; clips = {}
for k, v in A.items():
    Y = clip(v, v['start'], v['end'], meet); a = v['start']; inside = [(t, c) for t, c in v['pieces'] if a - 1e-6 <= t < v['end'] - 1e-6]
    clips[k] = dict(seconds=round(v['end'] - a, 4), pose=pack(Y), ball=[[round(t - a, 4), *r(c)] for t, c in inside], hits=[round(h - a, 4) for h in v['hits'] if a + 1e-3 < h <= v['end'] + 1e-3])
Y = clip(s, 0, s['end']); go = round(s['leave'] * HZ); b = np.stack([np.interp(np.arange(0, s['leave'] + 1e-6, 1 / FPS), np.arange(go + 1) / HZ, s['ball'][:go + 1, i]) for i in range(3)], 1)
clips['shot'] = dict(seconds=s['end'], leave=s['leave'], pose=pack(Y), path=pack(b * 10)[0:0] or [[int(c[0]), *np.diff(c).tolist()] for c in np.round(b * 1e4).astype(int).T])
json.dump(dict(fps=FPS, joints=J, clips=clips, ready=json.load(open(C + 'ready.json'))), open(C + 'moves.json', 'w'), separators=(',', ':'))
import gzip, os; raw = open(C + 'moves.json', 'rb').read(); print(len(raw), 'gz', len(gzip.compress(raw)), {k: v['seconds'] for k, v in clips.items()})
