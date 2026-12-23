"""A small GLB writer: named nodes, one mesh each, vertex colours (alpha = glow) and one UV set."""
import json, struct, numpy as np
class Glb:
    def __init__(s): s.bin = b''; s.j = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[dict(name='m')])
    def acc(s, a, typ, ct, target, norm=False, mm=False):
        while len(s.bin) % 4: s.bin += b'\0'
        b = a.tobytes(); s.j['bufferViews'].append(dict(buffer=0, byteOffset=len(s.bin), byteLength=len(b), target=target)); s.bin += b
        d = dict(bufferView=len(s.j['bufferViews']) - 1, componentType=ct, count=len(a), type=typ)
        if norm: d['normalized'] = True
        if mm: d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        s.j['accessors'].append(d); return len(s.j['accessors']) - 1
    def mesh(s, pos, nor, col, idx, uv=None):
        at = dict(POSITION=s.acc(pos.astype('<f4'), 'VEC3', 5126, 34962, mm=True), NORMAL=s.acc(nor.astype('<f4'), 'VEC3', 5126, 34962), COLOR_0=s.acc(col.astype('<f4'), 'VEC4', 5126, 34962))
        if uv is not None: at['TEXCOORD_0'] = s.acc(uv.astype('<f4'), 'VEC2', 5126, 34962)
        s.j['meshes'].append(dict(primitives=[dict(attributes=at, indices=s.acc(idx.astype('<u4').ravel(), 'SCALAR', 5125, 34963), material=0)])); return len(s.j['meshes']) - 1
    def node(s, name, mesh=None, parent=None, t=None, q=None, k=None, extras=None):
        n = dict(name=name)
        if mesh is not None: n['mesh'] = mesh
        if t is not None: n['translation'] = [float(x) for x in t]
        if q is not None: n['rotation'] = [float(x) for x in q]
        if k is not None: n['scale'] = [float(k)] * 3
        if extras: n['extras'] = extras
        s.j['nodes'].append(n); i = len(s.j['nodes']) - 1
        if parent is None: s.j['scenes'][0]['nodes'].append(i)
        else: s.j['nodes'][parent].setdefault('children', []).append(i)
        return i
    def save(s, path):
        while len(s.bin) % 4: s.bin += b'\0'
        s.j['buffers'] = [dict(byteLength=len(s.bin))]; js = json.dumps(s.j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
        open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(s.bin)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(s.bin), 0x004E4942) + s.bin)

def arrays(objs, M, uvname=None):
    """Merged arrays of Blender objects in the frame M^-1; Blender axes -> glTF axes (x, z, -y)."""
    P, N, Cc, U, I, n = [], [], [], [], [], 0
    for o in objs:
        me = o.data; me.calc_loop_triangles(); L = len(me.loops)
        T = np.array(M.inverted() @ o.matrix_world); v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3) @ T[:3, :3].T + T[:3, 3]
        li = np.empty(L, int); me.loops.foreach_get('vertex_index', li); nn = np.empty(L * 3); me.corner_normals.foreach_get('vector', nn)
        R = np.linalg.inv(T[:3, :3]).T; nn = nn.reshape(-1, 3) @ R.T; nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
        tr = np.empty(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('loops', tr)
        mi = np.empty(len(me.polygons), int); me.polygons.foreach_get('material_index', mi); lt = np.empty(len(me.polygons), int); me.polygons.foreach_get('loop_total', lt)
        cols = []
        for mt in me.materials:
            b = mt.node_tree.nodes['Principled BSDF']; cols.append([*b.inputs['Base Color'].default_value[:3], min(1, b.inputs['Emission Strength'].default_value / 8)])
        c = np.array(cols)[np.repeat(mi, lt)]
        uv = np.zeros((L, 2))
        if uvname: a = np.empty(L * 2); me.uv_layers[uvname].uv.foreach_get('vector', a); uv = a.reshape(-1, 2)
        P.append(v[li]); N.append(nn); Cc.append(c); U.append(uv); I.append(tr + n); n += L
    P, N, Cc, U, I = map(np.concatenate, (P, N, Cc, U, I))
    key = np.concatenate([np.round(P, 4), np.round(N, 2), np.round(Cc, 3), np.round(U, 5)], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); I = inv.ravel()[I].reshape(-1, 3)
    I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]
    S = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
    return P[first] @ S.T, N[first] @ S.T, Cc[first], I, U[first]
