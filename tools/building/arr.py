"""Mesh arrays for the web: position, normal, texture position, light-map position, paint, surface."""
import numpy as np
AX = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
def arrays(objs, M, lm=None, light=None):
    """-> dict(P, N, T, L, C, mat, I); mat indexes `mats`, a list of surface descriptions."""
    out = {k: [] for k in 'PNTLCmI'}; mats, seen, n = [], {}, 0
    for o in objs:
        me = o.data; me.calc_loop_triangles(); L = len(me.loops)
        if not L: continue
        X = np.array(M.inverted() @ o.matrix_world); v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3) @ X[:3, :3].T + X[:3, 3]
        li = np.empty(L, int); me.loops.foreach_get('vertex_index', li); nn = np.empty(L * 3); me.corner_normals.foreach_get('vector', nn)
        nn = nn.reshape(-1, 3) @ np.linalg.inv(X[:3, :3]); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
        tr = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('loops', tr); tp = np.empty(len(me.loop_triangles), int); me.loop_triangles.foreach_get('material_index', tp)
        mi = np.empty(len(me.polygons), int); me.polygons.foreach_get('material_index', mi); lt = np.empty(len(me.polygons), int); me.polygons.foreach_get('loop_total', lt); mi = np.minimum(np.repeat(mi, lt), max(0, len(me.materials) - 1))
        ids, col, size, skip = [], [], [], []
        for mt in me.materials:
            d = dict(tex=mt['tex'], rough=float(mt['rough']), metal=float(mt['metal']), glow=float(mt['glow']), bump=float(mt.get('bump', 1)), prop='/' in mt['tex']); key = str(d)
            if key not in seen: seen[key] = len(mats); mats.append(d)
            ids.append(seen[key]); col.append(list(mt['col'])); size.append(float(mt.get('size', 1))); skip.append(mt['tex'] == 'skip')
        def uv(name):
            if name not in me.uv_layers: return np.zeros((L, 2))
            a = np.empty(L * 2); me.uv_layers[name].uv.foreach_get('vector', a); return a.reshape(-1, 2)
        own = [u.name for u in me.uv_layers if u.name not in ('tex', 'lm')]
        t = uv('tex') if 'tex' in me.uv_layers else uv(own[0]) if own else np.zeros((L, 2)); t = t / np.array(size)[mi][:, None]
        # keep repeating textures near zero, so they need fewer bits
        c = np.array(col)[mi] if light is None else light[o.name][li]
        if c.shape[1] == 3: c = np.concatenate([c, np.array([x['glow'] for x in mats])[np.array(ids)[mi]][:, None]], 1)
        I = tr.reshape(-1, 3); keep = ~np.array(skip)[np.minimum(tp, len(skip) - 1)]
        for k, x in zip('PNTLCmI', (v[li], nn, t, uv(lm) if lm else np.zeros((L, 2)), c, np.array(ids)[mi], I[keep] + n)): out[k].append(x)
        n += L
    P, N, T, Lm, Cc, mi, I = (np.concatenate(out[k]) for k in 'PNTLCmI')
    key = np.concatenate([np.round(P, 4), np.round(N, 2), np.round(T, 4), np.round(Lm, 5), np.round(Cc, 3), mi[:, None]], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); I = inv.ravel()[I].reshape(-1, 3); I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]
    used = np.unique(I); mp = np.full(len(first), -1); mp[used] = np.arange(len(used)); first = first[used]
    return dict(P=P[first] @ AX.T, N=N[first] @ AX.T, T=T[first], L=Lm[first], C=Cc[first], m=mi[first], I=mp[I], mats=mats)
