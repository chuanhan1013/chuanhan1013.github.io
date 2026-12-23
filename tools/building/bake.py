"""usage: bake.py room[,room] [spp] [threads] [--nobake]  -> room2/<name>.pkl (geometry, light, probes, reflections)"""
import sys, time, pickle
import kit, tex; from sets import *; from arr import arrays, AX; import pyoidn
RES = 512; EW, EH = 192, 96; os.makedirs(C + 'room2', exist_ok=True)
def denoise(a, lightmap=True):
    """Intel Open Image Denoise."""
    a = np.ascontiguousarray(np.maximum(a, 0).astype('f4')); return np.array(pyoidn.denoise(a, filter_type='RTLightmap') if lightmap else pyoidn.denoise(a, hdr=True))
def mode(kind, spp):
    sc = bpy.context.scene
    for mt in bpy.data.materials:
        b = mt.node_tree and mt.node_tree.nodes.get('Principled BSDF')
        if not b: continue
        e = b.inputs['Emission Strength']
        if 'e0' not in mt: mt['e0'] = e.default_value
        e.default_value = mt['e0'] if kind == 'lamp' else 0
        for n in mt.node_tree.nodes:
            if n.type == 'NORMAL_MAP': n.inputs['Strength'].default_value = 0
    sc.world.node_tree.nodes['Background'].inputs[1].default_value = .9 if kind in ('sky', 'day') else 0
    bpy.data.objects['sun'].hide_render = kind not in ('sun', 'day'); sc.cycles.samples = spp
def smooth(me, c, rounds=3):
    """Spreads the light of a mesh over neighbouring points that face the same way."""
    n = len(me.vertices); e = np.empty(len(me.edges) * 2, int); me.edges.foreach_get('vertices', e); e = e.reshape(-1, 2); N = np.empty(n * 3); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
    w = np.clip((N[e[:, 0]] * N[e[:, 1]]).sum(1), 0, 1) ** 4
    for _ in range(rounds):
        s, k = c.copy(), np.ones(n)
        for a, b in ((0, 1), (1, 0)): np.add.at(s, e[:, a], c[e[:, b]] * w[:, None]); np.add.at(k, e[:, a], w)
        c = s / k[:, None]
    return c
def run(k, spp, threads, dobake):
    t = time.time(); reset(); kit._mats.clear(); tex._t.clear(); tex._p.clear()
    for v in kit._cache.values(): v[1].clear()
    W0, H0, _ = SIZE[k]; S, M = Group('S', (0, 0, 0), SIZE[k]), Group('M', (0, 0, 0), SIZE[k]); FN[k](S, M)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = threads; sc.cycles.max_bounces = 8; sc.cycles.use_denoising = False; sc.cycles.sample_clamp_indirect = 6
    sc.world = bpy.data.worlds.new('w'); sc.world.use_nodes = True; sc.world.node_tree.nodes['Background'].inputs[0].default_value = (*lin('#dde1e0'), 1)
    s = bpy.data.lights.new('sun', 'SUN'); s.energy = 7; s.angle = .03; s.color = (1, .93, .84); so = bpy.data.objects.new('sun', s); sc.collection.objects.link(so)
    el, az = math.radians(27), math.radians(40); so.rotation_euler = Vector((-math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))).to_track_quat('Z', 'Y').to_euler()
    bpy.context.view_layer.update()
    out = dict(name=k, w=W0, h=H0, scale=SIZE[k][2], robots=[], nodes={}, light={}, env={}, probe={})
    for n, info in M.nodes.items():
        objs = [o for o in M.objs if o['node'] == n]
        if not objs: continue
        F = M.M @ Matrix.Translation(info['pivot']) @ Matrix.Rotation(info.get('yaw', 0), 4, 'Z'); out['nodes'][n] = dict(info, frame=np.array(F).tolist(), mesh=arrays(objs, F))
    for r in M.robots:
        F = M.M @ Matrix.Translation(r['at']) @ Matrix.Rotation(r['yaw'], 4, 'Z') @ Matrix.Scale(r['scale'], 4); out['robots'].append(dict(r, frame=np.array(F).tolist()))
    for o in M.objs:
        if o['node'] in M.nobake or any(r['ghost'] for i, r in enumerate(M.robots) if o['node'] == f'robot{i}'): o.hide_render = True
    props = [o for o in S.objs if 'prop' in o]; rest = [o for o in S.objs if 'prop' not in o]
    for o in props: o.data = o.data.copy()
    # everything built from simple shapes becomes one mesh with a light map
    bpy.ops.object.select_all(action='DESELECT')
    for o in rest: o.data = o.data.copy(); o.select_set(True)
    bpy.context.view_layer.objects.active = rest[0]; bpy.ops.object.join(); J = bpy.context.view_layer.objects.active
    J.data.uv_layers.new(name='lm'); J.data.uv_layers['lm'].active = True; J.data.uv_layers['lm'].active_render = False; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=.004, area_weight=0, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT'); J.data.uv_layers['lm'].active = True
    out['static'] = arrays([J], Matrix(), 'lm'); print(k, 'tris', len(out['static']['I']), 'props', sum(len(o.data.polygons) for o in props), {n: len(v['mesh']['I']) for n, v in out['nodes'].items()}, round(time.time() - t, 1), flush=True)
    if dobake:
        img = bpy.data.images.new('lm', RES, RES, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
        for sl in J.material_slots:
            nt = sl.material.node_tree; n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; nt.nodes.active = n
        vl = {o.name: {} for o in props}
        for o in props: a = o.data.color_attributes.new('light', 'FLOAT_COLOR', 'POINT'); o.data.color_attributes.active_color = a
        for kind, flt in (('sky', {'DIRECT', 'INDIRECT'}), ('sun', {'INDIRECT'}), ('lamp', {'DIRECT', 'INDIRECT'})):
            bpy.ops.object.select_all(action='DESELECT'); J.select_set(True); bpy.context.view_layer.objects.active = J; sc.render.bake.target = 'IMAGE_TEXTURES'
            n = int(spp * (3 if kind == 'lamp' else 1)); sc.cycles.sample_clamp_indirect = 2 if kind == 'lamp' else 6  # small lamps are noisy
            mode(kind, n); bpy.ops.object.bake(type='DIFFUSE', pass_filter=flt, margin=5, use_clear=True)
            a = np.empty(RES * RES * 4, 'f4'); img.pixels.foreach_get(a); out['light'][kind] = denoise(np.nan_to_num(a.reshape(RES, RES, 4)[..., :3])).astype('f2')
            if props:
                sc.render.bake.target = 'VERTEX_COLORS'; sc.cycles.samples = n * 2
                for o in props:
                    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type='DIFFUSE', pass_filter=flt)
                    c = np.empty(len(o.data.vertices) * 4, 'f4'); o.data.color_attributes['light'].data.foreach_get('color', c); vl[o.name][kind] = smooth(o.data, np.nan_to_num(c.reshape(-1, 4)[:, :3]).astype(float))
            print(k, kind, round(time.time() - t, 1), flush=True)
        if props: out['props'] = arrays(props, Matrix(), light={n: np.concatenate([v['sky'] + v['sun'], v['lamp'] @ np.array([[.2126], [.7152], [.0722]])], 1) for n, v in vl.items()}); a = np.concatenate([v['lamp'] for v in vl.values()]).mean(0); out['lampTint'] = (a / max(1e-4, a @ [.2126, .7152, .0722])).tolist()
        # what a shiny surface in the room reflects, and the light in the middle of it for things that move
        for o in M.objs: o.hide_render = True
        c = bpy.data.cameras.new('p'); c.type = 'PANO'; c.panorama_type = 'EQUIRECTANGULAR'; c.clip_start = .01; co = bpy.data.objects.new('p', c); sc.collection.objects.link(co); co.location = (0, 1.0, H0 * .5); co.rotation_euler = (math.pi / 2, 0, 0); sc.camera = co
        sc.render.resolution_x, sc.render.resolution_y = EW, EH; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '32'
        lon, lat = np.meshgrid((np.arange(EW) + .5) / EW * 2 * np.pi - np.pi, (np.arange(EH) + .5) / EH * np.pi - np.pi / 2); d = np.stack([np.sin(lon) * np.cos(lat), np.sin(lat), -np.cos(lon) * np.cos(lat)], -1); dw = np.cos(lat) * (2 * np.pi / EW) * (np.pi / EH)
        for kind in ('day', 'lamp'):
            mode(kind, 96); sc.render.filepath = f'{C}room2/p_{k}_{kind}.exr'; bpy.ops.render.render(write_still=True)
            im = bpy.data.images.load(sc.render.filepath); a = np.empty(EW * EH * 4, 'f4'); im.pixels.foreach_get(a); a = denoise(np.minimum(np.nan_to_num(a.reshape(EH, EW, 4)[..., :3]), 12), False); out['env'][kind] = a.astype('f2')
            out['probe'][kind] = [[float((a[..., q] * np.clip(d @ np.array(ax, float), 0, None) * dw).sum() / np.pi) for q in range(3)] for ax in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
    elif props: out['props'] = arrays(props, Matrix(), light={o.name: np.full((len(o.data.vertices), 4), .5) for o in props}); out['lampTint'] = [1, 1, 1]
    pickle.dump(out, open(f'{C}room2/{k}.pkl', 'wb')); print(k, 'done', round(time.time() - t, 1), flush=True)
if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if x[0] != '-']
    for k in a[0].split(','): run(k, int(a[1]) if len(a) > 1 else 64, int(a[2]) if len(a) > 2 else 4, '--nobake' not in sys.argv)
