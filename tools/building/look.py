from kit import *
import sys
def light_and_camera(res, samples, cam, target, lens, sun=(48, 38), sky='#dfe6ea', out='x.png', exposure=0):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples
    sc.cycles.use_denoising = True; sc.cycles.max_bounces = 6; sc.render.threads_mode = 'AUTO'
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.filepath = out
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = exposure
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (*lin(sky), 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    s = bpy.data.lights.new('sun', 'SUN'); s.energy = 4.2; s.angle = math.radians(1.2); s.color = (1, .93, .84)
    so = bpy.data.objects.new('sun', s); sc.collection.objects.link(so)
    el, az = map(math.radians, sun); d = Vector((-math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    so.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    c = bpy.data.cameras.new('c'); c.lens = lens; co = bpy.data.objects.new('c', c); sc.collection.objects.link(co); sc.camera = co
    co.location = cam; co.rotation_euler = (Vector(target) - Vector(cam)).to_track_quat('-Z', 'Y').to_euler()
    return co
