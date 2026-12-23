"""preview.py room[,room] WxH spp [night] -> one_<room>.png : a room by itself, seen from the visitor's place"""
import sys, time
import kit, tex; from sets import *; from look import *
rs, res, spp = sys.argv[1].split(','), tuple(map(int, sys.argv[2].split('x'))), int(sys.argv[3])
for k in rs:
    t = time.time(); reset(); kit._mats.clear(); tex._t.clear(); tex._p.clear()
    for v in kit._cache.values(): v[1].clear()
    W, H, s = SIZE[k]; FN[k](Group('S', (0, 0, 0), SIZE[k]), Group('M', (0, 0, 0), SIZE[k])); F = Group('F'); con = mat('#dfe2e2', .8)
    for x in (-1, 1): F.box((x * (W / 2 + .5), D / 2 - .05, H / 2), (1.0 - .04, D + .1, H + .6), con)
    F.box((0, D / 2 - .05, H + .3), (W + 2, D + .1, .5), con); F.box((0, D / 2 - .05, -.3), (W + 2, D + .1, .5), con); n = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    light_and_camera(res, spp, (0, -W * 1.75, H * .56), (0, 0, H * .49), 36 * 1.75 / 1.06, sun=(27, 40), sky='#dfe5e6', out=f'{C}one_{k}.png', exposure=.55); bpy.data.lights['sun'].energy = 7
    bpy.context.scene.render.threads_mode = 'FIXED'; bpy.context.scene.render.threads = 2; bpy.context.scene.render.resolution_y = int(res[0] * H / W * 1.02)
    bpy.ops.render.render(write_still=True); print(k, 'polys', n, 't', round(time.time() - t, 1), flush=True)
