"""robots.glb: one node tree per robot, a mesh per moving body, joint axis and name in the extras."""
import sys
from kit import *; from glb import Glb, arrays
reset(); G = Glb(); budget = dict(g1=26000, fr3=16000, ur5e=13000, go2=17000); report = {}
for name, tri in budget.items():
    m, _, _ = model(name); q0 = pose(name); d = mujoco.MjData(m); d.qpos[:] = q0; mujoco.mj_kinematics(m, d)
    vis = [g for g in range(m.ngeom) if m.geom_group[g] == 2 and m.geom_type[g] == 7]
    size = {g: float(np.ptp(m.mesh_vert[m.mesh_vertadr[m.geom_dataid[g]]:][:m.mesh_vertnum[m.geom_dataid[g]]], axis=0).prod() ** (1 / 3)) for g in vis}
    faces = {g: int(m.mesh_facenum[m.geom_dataid[g]]) for g in vis}
    moving = {b: next((j for j in range(m.njnt) if m.jnt_bodyid[j] == b and m.jnt_type[j] == 3 and ('hand' not in m.joint(j).name or 'right_hand' in m.joint(j).name)), None) for b in range(m.nbody)}
    def owner(b):
        while moving[b] is None and m.body_parentid[b] != 0 and m.body_jntadr[b] >= 0 and m.jnt_type[m.body_jntadr[b]] == 3 or (moving[b] is None and m.body_parentid[b] != 0 and m.body_jntadr[b] < 0): b = m.body_parentid[b]
        return b
    S = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
    def gl(qm): w, x, y, z = qm; return (x, z, -y, w)
    root = G.node(name); nodes = {}
    wsum = sum(size[g] for g in vis)
    byb = {}
    for g in vis:
        want = max(120, tri * size[g] / wsum); o = bpy.data.objects.new('g', geom_mesh(name, g, min(1, want / faces[g]))); bpy.context.scene.collection.objects.link(o)
        T = np.eye(4); T[:3, :3] = d.geom_xmat[g].reshape(3, 3); T[:3, 3] = d.geom_xpos[g]; o.matrix_world = Matrix(T.tolist())
        mt = m.geom_matid[g]; c = [float(x) for x in (m.mat_rgba[mt] if mt >= 0 else m.geom_rgba[g])[:3]]; o.data.materials.clear(); o.data.materials.append(mat(tuple(min(x, .92) ** 1.4 for x in c)))
        byb.setdefault(owner(m.geom_bodyid[g]), []).append(o)
    if name == 'g1':  # the model leaves the face open: a dark visor behind the helmet's rim
        g = next(g for g in vis if m.mesh(m.geom_dataid[g]).name == 'head_link'); T = np.eye(4); T[:3, :3] = d.geom_xmat[g].reshape(3, 3); T[:3, 3] = d.geom_xpos[g]
        me = bpy.data.meshes.new('visor'); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1); bm.to_mesh(me); bm.free(); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.materials.append(mat((.012, .013, .015)))
        o = bpy.data.objects.new('visor', me); bpy.context.scene.collection.objects.link(o); o.matrix_world = Matrix(T.tolist()) @ Matrix.Translation((.0, 0, .012)) @ Matrix.Diagonal((.060, .064, .080, 1)); byb.setdefault(owner(m.geom_bodyid[g]), []).append(o)
    bpy.context.view_layer.update(); n = 0
    # how much each point is hidden in joints and seams, stored as a texture position
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.render.threads_mode = 'FIXED'; sc.render.threads = 2; sc.render.bake.target = 'VERTEX_COLORS'; sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.light_settings.distance = .22
    every = [o for l in byb.values() for o in l]; bpy.ops.object.select_all(action='DESELECT')
    for o in every:
        o.data = o.data.copy() if o.data.users > 1 else o.data; a = o.data.color_attributes.new('hid', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a; o.select_set(True)
    bpy.context.view_layer.objects.active = every[0]; bpy.ops.object.bake(type='AO')
    for o in every:
        c = np.empty(len(o.data.vertices) * 4, 'f4'); o.data.color_attributes['hid'].data.foreach_get('color', c); li = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', li); u = np.zeros((len(li), 2), 'f4'); u[:, 0] = np.round(np.clip(c.reshape(-1, 4)[li, 0], 0, 1), 2); o.data.uv_layers.new(name='ao').data.foreach_set('uv', u.ravel())
    for b in range(1, m.nbody):
        if owner(b) != b: continue
        par = m.body_parentid[b]; par = owner(par) if par else 0
        def fr(i): T = np.eye(4); T[:3, :3] = d.xmat[i].reshape(3, 3); T[:3, 3] = d.xpos[i]; return T
        # rest pose with the joint at zero
        j = moving[b]; rel = np.linalg.inv(fr(par)) @ fr(b) if par else (np.eye(4) if m.jnt_type[0] == 0 else fr(b)); quat = np.zeros(4)
        if j is not None:
            a = m.jnt_axis[j]; th = -q0[m.jnt_qposadr[j]]; K = np.array(Matrix.Rotation(th, 4, Vector(a))); rel = rel @ K
        mujoco.mju_mat2Quat(quat, rel[:3, :3].flatten()); mesh = None
        if b in byb:
            a = arrays(byb[b], Matrix(fr(b).tolist()), 'ao'); n += len(a[3]); mesh = G.mesh(*a[:5])
        ex = dict(body=m.body(b).name)
        if j is not None: ex.update(joint=m.joint(j).name, axis=(S @ m.jnt_axis[j]).tolist(), adr=int(m.jnt_qposadr[j]))
        nodes[b] = G.node(f'{name}:{m.body(b).name}', mesh, nodes.get(par, root), S @ rel[:3, 3], gl(quat), extras=ex)
    report[name] = (n, len(nodes))
G.save(C + 'robots.glb'); print(report)
