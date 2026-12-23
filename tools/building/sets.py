"""The fifteen rooms, second edition: scanned materials, real furniture, one small story each."""
import random, json, os
from kit import *
from tex import tmat, prop
from decal import decal
FLOORS = [['astar', 'drl', 'han', 'egg'], ['vla', 'catch', 'safe', 'stomp', 'avoid'], ['sata', 'clean', 'tri', 'shot', 'court', 'open']]
ORDER = sum(FLOORS, [])
# width, height, scale; every floor adds up to 18 m, and its rooms share one height
SIZE = dict(astar=(4.6, 2.62, 1.18), drl=(5.0, 2.62, 1.18), han=(4.4, 2.62, 1.18), egg=(4.0, 2.62, 1.18),
            vla=(4.2, 2.36, 1.06), catch=(3.4, 2.36, 1.06), safe=(3.6, 2.36, 1.06), stomp=(3.4, 2.36, 1.06), avoid=(3.4, 2.36, 1.06),
            sata=(3.2, 2.12, .9), clean=(2.7, 2.12, .9), tri=(2.7, 2.12, .84), shot=(3.0, 2.12, .9), court=(3.4, 2.12, .9), open=(3.0, 2.12, .9))
STOMP = [(-.8 + 1.6 * t, 1.16, .7545 + .8 * math.sin(math.pi * t) ** .8) for t in [i / 48 for i in range(49)]]
MOT = json.load(open(C + 'motions.json')) if os.path.exists(C + 'motions.json') else {}
INTER = C + 'Inter.ttf'
# paint and metal
W1 = lambda: mat('#f1efea', .5); K1 = lambda: mat('#1a1b1d', .42); ST = lambda: mat('#a9acb0', .32, 1.); CH = lambda: mat('#d5d7da', .16, 1.); BR = lambda: mat('#c79a4b', .24, 1.)
plaster = lambda c: tmat('painted_plaster_wall', 1.6, c, rough=.95)
oak = lambda: tmat('oak_veneer_01', 1.1, rough=.8); walnut = lambda: tmat('oak_veneer_01', 1.1, '#6b3f26', rough=.7); ply = lambda: tmat('plywood', 1.2, '#d3a86c', rough=.9)
marble = lambda c='#efeeea': tmat('marble_01', 2.6, c, rough=.35, bump=.3); terrazzo = lambda c: tmat('terrazzo_tiles', 1.5, c, rough=.45, bump=.4)
concrete = lambda c='#b9bab8': tmat('concrete_floor_02', 2.4, c, rough=.7, bump=.6); parquet = lambda: tmat('herringbone_parquet', 1.5, rough=.55); court_floor = lambda: tmat('laminate_floor_03', 1.6, '#d59a55', tint=.6, rough=.4)

def lamp_strip(S, w, y=1.25):
    _, H, k = S.size; S.box((0, y, H / k - .03), (w, .07, .035), mat('#fff1dc', emit=5.0), bevel=0)
def shell(S, wall, floor, ceiling=None, skirt=None, strip=.5):
    W, H, k = S.size; t = .08; keep = S.M; S.M = Matrix.Translation(S.origin); ks = S.size; S.size = (W, H, 1.)
    c = ceiling or wall
    S.box((0, D + t / 2, H / 2), (W, t, H), wall, bevel=0)
    for s in (-1, 1): S.box((s * (W / 2 + t / 2 - .001), D / 2, H / 2), (t, D, H), wall, bevel=0)
    S.box((0, D / 2, -t / 2), (W, D, t), floor, bevel=0); S.box((0, D / 2, H + t / 2), (W, D, t), c, bevel=0)
    if skirt:
        S.box((0, D - .012, .055), (W, .024, .11), skirt, bevel=.004)
        for s in (-1, 1): S.box((s * (W / 2 - .012), D / 2, .055), (.024, D, .11), skirt, bevel=.004)
    S.M = keep; S.size = ks
    if strip: lamp_strip(S, W * strip / k)
def slats(S, m, x0, x1, z0, z1, pitch=.1, w=.055, d=.05, y=2.6):
    n = int((x1 - x0) / pitch)
    for i in range(n): S.box((x0 + pitch * (i + .5), y - d / 2, (z0 + z1) / 2), (w, d, z1 - z0), m, bevel=.012)
def curtain(S, m, x0, x1, z0, z1, y=2.45, folds=9, amp=.07, n=160):
    def f(bm):
        rows = []
        for z in (z0, z0 + (z1 - z0) * .5, z1):
            rows.append([bm.verts.new((x0 + (x1 - x0) * i / n, y + amp * (1.15 - .3 * (z - z0) / (z1 - z0)) * math.sin(i / n * folds * 2 * math.pi + .35 * math.sin(i * .21)), z)) for i in range(n + 1)])
        for a, b in zip(rows, rows[1:]):
            for i in range(n): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
    return S._bm(f, m, Matrix(), smooth=180)
def cone(S, x, y):
    o = mat('#e0461f', .5); S._bm(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=.13, radius2=.025, depth=.42), o, Matrix.Translation((x, y, .24))); S.box((x, y, .02), (.34, .34, .035), o); S.cyl((x, y, .27), .088, .08, W1(), r2=.07)
def ball(G, c, r, n=36):
    G.ball(c, r, tmat('leather_white', .25, '#c8571f', rough=1.1, bump=1.5), seg=n); k = mat('#1d130e', .8)
    for rot in ((.4, .3, 0), (math.pi / 2 + .4, 0, .3), (math.pi / 2, .9, 1.4)): G.ring(c, r * 1.002, r * .028, k, rot=rot, n=n)
def screen(S, x, y, z, w, h, r, stand=True):
    R = Euler((0, 0, r)); S.box((x, y, z), (w, .03, h), K1(), rot=(0, 0, r)); c = R @ Vector((0, -.017, 0)); S.box((x + c.x, y + c.y, z), (w - .03, .004, h - .03), mat('#0f1a16', .2, emit=.15), rot=(0, 0, r), bevel=0)
    if stand: c = R @ Vector((0, .06, 0)); S.box((x + c.x, y + c.y, z - h / 2 - .05), (.05, .02, .2), ST()); S.box((x + c.x, y + c.y, z - h / 2 - .14), (.22, .16, .012), ST())
    return R

# lamps: everything that lights a room at night is a thing you can see
WARM = '#ffd3a1'
def glow(e=10., c=WARM, shown=6.):
    """A lamp: `e` lights the room, `shown` is how bright the lamp itself looks on the page."""
    m = mat(c, .4, emit=e); m['glow'] = min(e, shown); return m
def lathe(G, c, prof, m, seg=40, rot=(0, 0, 0), smooth=40):
    """Turns the outline [(radius, height)] around a vertical axis through `c`."""
    def f(bm):
        rows = [[bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)] if r > 1e-6 else [bm.verts.new((0, 0, z))] for r, z in prof]
        for a, b in zip(rows, rows[1:]):
            for i in range(seg):
                j = (i + 1) % seg; q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]; q = list(dict.fromkeys(q))
                if len(q) > 2: bm.faces.new(q)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return G._bm(f, m, Matrix.Translation(c) @ Euler(rot), smooth=smooth)
def dome(S, x, y, z, r, paint, e=11., inside=None):
    """An enamel pendant; z is the height of its rim."""
    top = S.size[1] / S.size[2]; h = r * .62; S.rod((x, y, z + h), (x, y, top), .007, K1(), 8); S.cyl((x, y, top - .012), .05, .024, paint, seg=24)
    lathe(S, (x, y, z), [(r, 0), (r * .98, h * .25), (r * .82, h * .62), (r * .45, h * .93), (r * .2, h), (r * .2, h * 1.22), (0, h * 1.25)], paint, 40)
    lathe(S, (x, y, z), [(r * .985, .001), (r * .95, h * .25), (r * .78, h * .58), (r * .4, h * .86), (0, h * .88)], inside or W1(), 40)
    S.ball((x, y, z + r * .1), r * .42, glow(e), seg=20); S.cyl((x, y, z + r * .3), r * .3, .01, glow(e), seg=24)
def shop_light(S, x, y, z, w, e=11.):
    """A hooded tube on two chains."""
    top = S.size[1] / S.size[2]
    for s in (-1, 1): S.rod((x + s * w * .36, y, z + .05), (x + s * w * .36, y, top), .005, ST(), 6)
    S.poly([(-.11, 0), (-.105, 0), (-.03, .062), (.03, .062), (.105, 0), (.11, 0), (.035, .07), (-.035, .07)], w, W1(), Matrix.Translation((x + w / 2, y, z)) @ Euler((0, 0, math.pi / 2))); S.rod((x - w / 2 + .03, y, z + .01), (x + w / 2 - .03, y, z + .01), .026, glow(e), 14)
def bulkhead(S, x, y, z, r, e=9.):
    """A round opal lamp on the wall."""
    S.cyl((x, y - .02, z), r * 1.12, .04, K1(), rot=(math.pi / 2, 0, 0), seg=40); lathe(S, (x, y - .04, z), [(r, 0), (r * .96, r * .22), (r * .7, r * .42), (r * .35, r * .5), (0, r * .52)], glow(e), 32, rot=(math.pi / 2, 0, 0), smooth=180)
    for a in (0, math.pi / 2): S.tube([(x + r * 1.04 * math.cos(t) * math.cos(a), y - .045 - r * .57 * math.sin(t), z + r * 1.04 * math.cos(t) * math.sin(a)) for t in [math.pi * i / 14 for i in range(15)]], .011, K1(), 6)
def cove(S, x, w, e=16.):
    """A slim light behind the top edge of the opening: it lights faces, not backs."""
    y = 2.6 - 2.6 / S.size[2]; z = S.size[1] / S.size[2]; S.box((x, y + .09, z - .018), (w, .05, .02), glow(e), bevel=0); S.box((x, y + .055, z - .026), (w + .06, .012, .05), W1(), bevel=0)
def lit(objs, e):
    """Switches on the lamp of a scanned model."""
    for o in objs:
        for m in o.data.materials:
            n = m.name.lower()
            if m['glow'] or 'globe' in n or 'ceiling' in n and 'glass' in n:
                b = m.node_tree.nodes['Principled BSDF']; m['glow'] = 2.5; b.inputs['Emission Color'].default_value = (*lin(WARM), 1); b.inputs['Emission Strength'].default_value = e; b.inputs['Transmission Weight'].default_value = 0
                for l in list(b.inputs['Emission Color'].links): m.node_tree.links.remove(l)
    return objs
def label(G, s, size, m, c, rot=(math.pi / 2, 0, 0), align='CENTER', font=None):
    """Flat lettering with few triangles."""
    cu = bpy.data.curves.new('label', 'FONT'); cu.body = s; cu.size = size; cu.align_x = align; cu.resolution_u = 2; cu.font = bpy.data.fonts.load(font or INTER, check_existing=True)
    o = bpy.data.objects.new('label', cu); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o); bpy.data.objects.remove(o)
    return G.add(me, m, Matrix.Translation(c) @ Euler(rot))
def slab(G, c, s, r, m, bevel=.006, seg=6):
    """A plate with rounded corners; full size `s`, corner radius `r`."""
    pts = [(sx * (s[0] / 2 - r) + r * math.cos(a), sy * (s[1] / 2 - r) + r * math.sin(a)) for sx, sy, a0 in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)) for a in [math.pi / 2 * (a0 + i / seg) for i in range(seg + 1)]]
    def f(bm):
        rows = [[bm.verts.new((x * k, y * k, z)) for x, y in pts] for z, k in ((-s[2] / 2, 1), (s[2] / 2 - bevel, 1), (s[2] / 2, 1 - 2 * bevel / max(s[0], s[1])))]
        for a, b in zip(rows, rows[1:]):
            for i in range(len(pts)): j = (i + 1) % len(pts); bm.faces.new((a[i], a[j], b[j], b[i]))
        bm.faces.new(rows[-1]); bm.faces.new(rows[0][::-1])
    return G._bm(f, m, Matrix.Translation(c), smooth=40)

def drl(S, M):
    green = plaster('#1f5a44'); shell(S, green, terrazzo('#4b7d68'), skirt=BR(), strip=0)
    slats(S, green, -2.1, 2.1, .1, 2.22)
    for z, r, h in ((.03, .86, .06), (.3, .62, .48)): S.cyl((0, 1.5, z), r, h, marble(), seg=72)
    S.cyl((0, 1.5, .556), .63, .02, BR(), seg=72)
    robot(M, 'fr3', pose('fr3', {'joint1': .35, 'joint2': -.35, 'joint4': -2.0, 'joint6': 1.9, 'joint5': .4}), (0, 1.5, .57), -1.5, 1.5)
    for c, r, k in (((-.95, 1.0, 1.35), .15, '#e8542a'), ((1.05, 1.25, .95), .13, '#f1efea'), ((.85, 1.5, 1.85), .1, '#e8542a'), ((-1.2, 1.8, .66), .12, '#e3b23c')): i = len(M.nodes); M.at(f'b{i}', c, bake=False, r=r, shade=[(0, 0, 0, r)]); M.ball(c, r, mat(k, .18), seg=30)
    M.at('goal', (-.55, .72, .95), bake=False); M.ring((-.55, .72, .95), .14, .012, mat('#ffe9a8', emit=2.5), rot=(math.pi / 2, 0, 0))
    # the emergency stop every real arm has
    S.box((.42, 1.08, .605), (.13, .11, .08), mat('#f0b92a', .4), bevel=.012); S.cyl((.42, 1.08, .655), .024, .03, K1(), seg=20); lathe(S, (.42, 1.08, .665), [(.03, 0), (.046, .006), (.046, .02), (.03, .032), (0, .034)], mat('#d3261b', .3), 24)
    S.tube([(.48, 1.12, .58), (.55, 1.2, .572), (.5, 1.34, .572), (.3, 1.42, .572), (.16, 1.44, .59)], .009, K1(), 6)
    # gallery spots and a pair of brass wall lamps
    S.rod((-1.5, .9, 2.12), (1.5, .9, 2.12), .02, K1())
    for x in (-1.2, -.42, .42, 1.2):
        a, b = Vector((x, .9, 2.0)), Vector((x * .8, 1.03, 1.85)); S.rod((x, .9, 2.12), a, .012, K1()); S.rod(a, b, .055, K1(), 28); S.rod(b, b + (b - a) * .02, .047, glow(90), 24)
    for x in (-1.45, 1.02):
        S.cyl((x, 2.53, 1.42), .055, .04, BR(), rot=(math.pi / 2, 0, 0), seg=28); S.rod((x, 2.53, 1.42), (x, 2.44, 1.42), .012, BR()); S.cyl((x, 2.42, 1.42), .045, .62, glow(16), seg=24)
        for z in (1.1, 1.42, 1.74): S.cyl((x, 2.42, z), .05, .035, BR(), seg=24)
    # it all happens in simulation: a ground grid, a coordinate frame, the planned motion on a screen
    for i in range(-5, 6): S.box((i * .4, 1.5, .001), (.009, 2.2, .006), BR(), bevel=0)
    for i in range(6): S.box((0, .5 + i * .4, .001), (4.2, .009, .006), BR(), bevel=0)
    o = Vector((-1.6, 1.7, .03))
    for d, c in (((1, 0, 0), '#d6352a'), ((0, 1, 0), '#3f9a4d'), ((0, 0, 1), '#3566c8')): d = Vector(d); m = mat(c, .35); S.rod(o, o + d * .34, .018, m, 16); S._bm(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=.042, radius2=0, depth=.1), m, Matrix.Translation(o + d * .38) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4())
    S.ball(o, .034, W1(), seg=16)
    S.box((1.62, 2.05, .7), (.92, .5, .035), oak(), bevel=.01)
    for x in (1.22, 2.02): S.box((x, 2.05, .345), (.035, .46, .69), oak(), bevel=.006)
    sx, sy, sz = 1.6, 2.12, 1.12; R = screen(S, sx, sy, sz, .84, .56, -.2); put = lambda u, v: tuple(Vector((sx, sy, sz)) + R @ Vector((u, -.0215, v))); S.box((1.56, 1.88, .725), (.4, .13, .014), mat('#e9e6df', .5))
    ln, dim, gold, red = mat('#eaf4ec', emit=1.7), mat('#2f6b55', emit=.7), mat('#ffd36b', emit=2.), mat('#ff6a3c', emit=1.6)
    for k in range(5): S.rod(put(-.4 + k * .02, -.25 + k * .035), put(.4 - k * .02, -.25 + k * .035), .0018, dim, 4)
    for k in range(9): u = (k - 4) / 4; S.rod(put(u * .4, -.25), put(u * .32, -.11), .0018, dim, 4)
    J = [(-.2, -.19), (-.2, -.03), (-.25, .06), (-.13, .15), (-.03, .1), (-.03, .04)]
    for a, b in zip(J, J[1:]): S.rod(put(*a), put(*b), .0075, ln, 8)
    for a in J: S.cyl(put(*a), .0155, .008, ln, rot=(math.pi / 2, 0, -.2), seg=14)
    arc = [(-.03 + .31 * t, .04 - .1 * t + .2 * math.sin(math.pi * t)) for t in [i / 13 for i in range(14)]]
    for a in arc[1:-1]: S.cyl(put(*a), .0065, .006, gold, rot=(math.pi / 2, 0, -.2), seg=8)
    S.cyl(put(.12, .03), .05, .006, red, rot=(math.pi / 2, 0, -.2), seg=24); S.tube([put(.28 + .035 * math.cos(t), -.06 + .035 * math.sin(t)) for t in [2 * math.pi * k / 20 for k in range(20)]], .005, gold, 4, closed=True)

def screw(G, p, n, whole=False, seg=16):
    """A dark steel screw in a wall with normal `n`; `p` is where its head meets the wall."""
    p, n, z = Vector(p), Vector(n), Vector((0, 0, 1)); steel = mat('#4b4f55', .38, .5); yaw = math.atan2(n.y, n.x) + math.pi / 2
    G.rod(p - n * .002, p + n * .015, .039, steel, seg); G.rod(p + n * .014, p + n * .0185, .033, mat('#62676e', .34, .5), seg)
    for a in (0, math.pi / 2): G.box(p + n * .0188, (.054, .003, .0125), K1(), rot=(0, a, yaw), bevel=0)
    if whole:
        G.rod(p - n * .08, p, .015, ST(), 10)
        for k in range(5): G.rod(p - n * (.0155 + .014 * k), p - n * (.009 + .014 * k), .0195, ST(), 10)
def astar(S, M):
    shell(S, plaster('#e3a79f'), concrete('#aaa49c'), skirt=None, strip=0)
    # the wall with the panels stands across the corner, so that one sees the tool from the side
    A = math.radians(50); u, n = Vector((math.cos(A), math.sin(A), 0)), Vector((math.sin(A), -math.cos(A), 0)); mid = Vector((-.74, 1.87, 0))
    W = lambda s, z, d=0.: tuple(mid + u * s + n * d + Vector((0, 0, z)))   # along the wall, height, out of the wall
    panel = tmat('white_plaster_02', 1.2, '#f0ece4', rough=.8); off = {(0, 2), (1, 2)}; P = .66
    S.box(W(-.72, 1.06, -.085), (2.48, .03, 2.12), tmat('hessian_230', .5, '#8a6d52'), rot=(0, 0, A), bevel=0)
    for k in range(4): S.box(W(.33 - k * P, 1.1, -.055), (.045, .05, 2.02), ST(), rot=(0, 0, A))
    for z in (.11, .77, 1.43, 2.09): S.box(W(-.72, z, -.055), (2.2, .044, .045), ST(), rot=(0, 0, A))
    S.box(W(.42, 1.11, -.05), (.16, .11, 2.22), W1(), rot=(0, 0, A), bevel=.004); S.box(W(-.9, 2.17, -.05), (2.6, .11, .11), W1(), rot=(0, 0, A), bevel=.004); S.box(W(-.9, .04, -.05), (2.6, .1, .08), K1(), rot=(0, 0, A), bevel=.004)
    def board(G, c, rot, face=None):
        """One panel with its four dark holes."""
        G.box(c, (.62, .04, .62), panel, rot=rot)
        R = Euler(rot).to_3x3(); c = Vector(c)
        for a in (-.24, .24):
            for b in (-.24, .24): h = c + R @ Vector((a, -.0195, b)); G.rod(h, h + R @ Vector((0, -.0012, 0)), .017, K1(), 12)
    for i in range(3):
        for j in range(3):
            s, z = -i * P, .44 + j * P
            if (i, j) in off or (i, j) == (0, 1): continue
            S.box(W(s, z, -.02), (.62, .04, .62), panel, rot=(0, 0, A))
            for a in (-.24, .24):
                for b in (-.24, .24): screw(S, W(s + a, z + b), n, seg=14)
    # the panel that comes off next, and its screws: src/building/acts/astar.ts moves them
    M.at('panel', W(0, 1.1), bake=False, yaw=A); board(M, W(0, 1.1, -.02), (0, 0, A))
    for k, (a, b) in enumerate(((-.24, .24), (.24, .24), (.24, -.24), (-.24, -.24))): M.at(f's{k}', W(a, 1.1 + b), bake=False, yaw=A); screw(M, W(a, 1.1 + b), n, True, 20)
    # what the robot has found: a frame around the panel, a smaller one around the next screw
    f = mat('#35e58c', emit=1.8)
    for name, a, w, t, c in (('corners', .335, .13, .014, W(0, 1.1, .02)), ('aim', .078, .044, .011, W(-.24, 1.34, .02))):
        M.at(name, c, bake=False, yaw=A); c = Vector(c)
        for i in (-1, 1):
            for j in (-1, 1): M.box(c + u * i * (a - w / 2) + Vector((0, 0, j * a)), (w, .006, t), f, rot=(0, 0, A), bevel=0); M.box(c + u * i * a + Vector((0, 0, j * (a - w / 2))), (t, .006, w), f, rot=(0, 0, A), bevel=0)
    # panels that are off already lean in a rack
    r = -math.pi / 4; q = Vector((-math.sin(r), math.cos(r), 0)); R = Vector((.837, 1.925, .385))
    for k in range(3): board(S, R + q * .055 * k, (-.09, 0, r))
    S.box(R + q * .06 + Vector((0, 0, -.345)), (.7, .36, .045), K1(), rot=(0, 0, r), bevel=.01)
    for k in (-.3, .3): p = R + Vector((q.y, -q.x, 0)) * k; S.rod(p + q * .2 + Vector((0, 0, -.33)), p + q * .235 + Vector((0, 0, .1)), .014, ST(), 10)
    # the cart, seen from its middle: x away from the wall, y along it
    c, ra = mid + n * 1.18, A - math.pi / 2; F = lambda x, y, z: tuple(c + n * x + u * y + Vector((0, 0, z))); rot = (0, 0, ra)
    M.at('cart', F(0, 0, 0), bake=False, yaw=ra, shade=[(x, .2, z, .27) for x in (-.27, 0, .27) for z in (-.13, .13)])
    M.box(F(0, 0, .3), (.86, .58, .3), mat('#f1efea', .35), rot=rot, bevel=.06); M.box(F(0, 0, .16), (.89, .62, .08), K1(), rot=rot, bevel=.03); M.box(F(0, 0, .47), (.81, .53, .06), K1(), rot=rot, bevel=.012); M.box(F(0, -.295, .34), (.46, .02, .035), mat('#ffb45a', emit=2.5), rot=rot, bevel=.004)
    for x in (-.29, .29):
        for y in (-.3, .3): M.rod(F(x, y - .05, .13), F(x, y + .05, .13), .13, mat('#202124', .85), 28); M.rod(F(x, y * 1.17, .13), F(x, y * 1.2, .13), .062, CH(), 20)
    M.box(F(.3, .06, .6), (.18, .3, .2), W1(), rot=rot); M.cyl(F(.3, .06, .745), .06, .09, K1()); M.cyl(F(.3, .06, .75), .0615, .02, mat('#7dffb0', emit=1.5))
    # the tray for the screws, on a bracket in front
    ye, T = mat('#ffb62e', .45), lambda x, y, z: F(-.57 + x, -.16 + y, z)
    M.box(T(.09, .02, .515), (.2, .06, .02), K1(), rot=rot, bevel=.003); M.box(T(0, 0, .53), (.2, .28, .012), ye, rot=rot, bevel=.003)
    for x in (-.1, .1): M.box(T(x, 0, .552), (.01, .29, .055), ye, rot=rot, bevel=.003)
    for y in (-.14, .14): M.box(T(0, y, .552), (.21, .01, .055), ye, rot=rot, bevel=.003)
    # the tool: a screwdriver with a spinning bit, beside it a plain flat holder that comes forward
    q0 = [.149, -1.432, 1.417, 3.152, -1.719, -3.135]; at = mid + n * 1.08; robot(M, 'ur5e', q0, (at.x, at.y, .51), ra, 1.2)
    q, g = 1.25, 1.3; tip = Vector(W(-.24, 1.34)) + n * (.335 * q + .03); X = lambda t, s=0., z=0.: tuple(tip - n * t * q + u * s * q + Vector((0, 0, z * q))); da = mat('#2b2d31', .5); rod = lambda a, b, r, m, k=24, s=0.: M.rod(X(a, s), X(b, s), r * g, m, k)
    M.at('driver', X(0), bake=False, yaw=A); rod(-.004, .03, .046, K1()); rod(.03, .062, .036, ST()); rod(.06, .165, .05, da, 28); rod(.165, .192, .0515, ye, 28); rod(.192, .208, .044, da, 28)
    for k in range(4): rod(.075 + k * .02, .083 + k * .02, .0512, K1())
    M.box(X(.035, .085), (.15, .044, .062), K1(), rot=(0, 0, A), bevel=.006); M.box(X(.08, .14), (.058, .175, .058), W1(), rot=(0, 0, A), bevel=.006); M.box(X(.154, .14), (.064, .012, .064), K1(), rot=(0, 0, A), bevel=.003)
    M.at('bit', X(.21), bake=False, yaw=A); rod(.206, .252, .031, CH(), 6)
    for s in (-1, 1): M.box(X(.229, 0, .0282 * s), (.036, .056, .01), ye if s > 0 else K1(), rot=(0, 0, A), bevel=0)
    rod(.25, .264, .021, K1(), 12); rod(.262, .322, .0128, ST(), 6)
    for a in (0, math.pi / 2): M.box(X(.326), (.038, .024, .0095), ST(), rot=(0, a, A), bevel=0)
    M.at('holder', X(.16, .14), bake=False, yaw=A); M.box(X(.082, .14), (.026, .265, .026), ST(), rot=(0, 0, A), bevel=.003); M.box(X(.1885, .14), (.12, .015, .12), da, rot=(0, 0, A), bevel=.005)
    cove(S, .2, 2.7, 16)
    prop(S, 'ladder_sectioned_01', (1.6, 2.3, 0), yaw=-.4, scale=.92, faces=3000, tilt=(-.13, 0)); prop(S, 'hand_truck', (1.42, 1.5, 0), yaw=-.75, scale=.95, faces=2500)
    prop(S, 'hanging_industrial_lamp', (1.32, 1.35, 2.2), scale=.72, faces=2200); S.cyl((1.32, 1.35, 1.56), .1, .012, glow(110), seg=28); S.ball((1.32, 1.35, 1.565), .055, glow(110), seg=16)

def han(S, M):
    shell(S, plaster('#dd9f2a'), parquet(), skirt=walnut(), strip=0)
    S.box((0, 2.57, .55), (3.72, .05, .9), walnut())
    for i in range(7): S.box((-1.6 + i * .533, 2.535, .56), (.47, .03, .74), walnut(), bevel=.02)
    S.box((0, 2.54, 1.02), (3.72, .09, .05), walnut())
    S.box((.05, 1.35, .006), (2.7, 1.35, .012), tmat('hessian_230', .35, '#5d2a1e', rough=1), bevel=.004)
    S.box((.1, 1.6, .73), (2.1, .74, .045), walnut(), bevel=.012)
    for x in (-.86, 1.06):
        for y in (1.32, 1.88): S.rod((x, y, .71), (x + (.05 if x > 0 else -.05), y, 0), .018, BR())
    cove(S, 0, 2.9, 14)
    # three screens, three roles: one writes, one checks with real tools, one remembers
    ink, ok, am, pk = (mat(c, emit=1.6) for c in ('#f4efe2', '#7be0a3', '#f6c453', '#ff8a70'))
    for n, (x, r, name) in enumerate(((-.53, .32, 'Executor'), (.1, 0, 'Critic'), (.73, -.32, 'Memory'))):
        y = 1.78 - abs(r) * .25; R = screen(S, x, y, 1.13, .6, .38, r)
        put = lambda u, v: tuple(Vector((x, y, 1.13)) + R @ Vector((u, -.0215, v)))
        bar = lambda u, v, w, m, h=.014: M.box(put(u + w / 2, v), (w, .003, h), m, rot=(0, 0, r), bevel=0); M.at(f's{n}', put(0, 0), yaw=r)
        label(S, name, .058, ink, put(-.265, .118), rot=(math.pi / 2, 0, r), align='LEFT')
        if n == 0:
            for k, (i, w, m) in enumerate(((0, .2, am), (.03, .3, ink), (.03, .22, ok), (.06, .26, ink), (.06, .14, pk), (0, .1, am))): bar(-.262 + i, .075 - k * .043, w, m)
        elif n == 1:
            for k in range(4):
                bar(-.2, .068 - k * .062, (.3, .22, .34, .18)[k], ink, .012)
                for a, b in (((-.252, -.002), (-.24, -.014)), ((-.24, -.014), (-.217, .014))): M.rod(put(a[0], .068 - k * .062 + a[1]), put(b[0], .068 - k * .062 + b[1]), .0045, ok, 5)
        else:
            P = [(-.2, -.1), (-.13, .04), (-.02, -.04), (.08, .06), (.13, -.09), (.22, -.01)]
            for a, b in ((0, 1), (0, 2), (1, 2), (2, 3), (2, 4), (3, 5), (4, 5)): M.rod(put(*P[a]), put(*P[b]), .003, ink, 5)
            for k, p in enumerate(P): M.cyl(put(*p), .02, .006, (ok, am, pk)[k % 3], rot=(math.pi / 2, 0, r), seg=16)
    x, y = -.53, 1.78 - .08; R = Euler((0, 0, .32)); c = Vector((x, y, 1.13)) + R @ Vector((0, -.024, -.172)); M.at('lamp', tuple(c), bake=False, yaw=.32); M.box(c, (.5, .004, .012), mat('#ffe2a0', emit=5.), rot=(0, 0, .32), bevel=0)
    M.at('task', (.1, 1.5, 1.0), bake=False); M.box((.1, 1.5, 1.0), (.11, .014, .075), mat('#fff3d6', .5, emit=1.2), bevel=.004); M.box((.1, 1.492, 1.012), (.07, .004, .01), mat('#dd7a2f', .5), bevel=0); M.box((.09, 1.492, .99), (.05, .004, .01), mat('#6b6458', .5), bevel=0)
    S.box((.1, 1.4, .758), (.44, .14, .014), mat('#e9e6df', .5)); S.box((.42, 1.4, .756), (.06, .1, .012), K1(), bevel=.005)
    prop(S, 'desk_lamp_arm_01', (1.02, 1.72, .75), yaw=2.4, scale=.62, faces=1700); prop(S, 'potted_plant_04', (-.85, 1.6, .752), scale=.75, faces=1200)
    M.at('chair', (.12, .78, 0)); prop(M, 'mid_century_lounge_chair', (.12, .78, 0), yaw=math.pi, scale=.8, faces=4300)
    S.box((-1.5, 2.05, .85), (.5, .6, 1.7), K1(), bevel=.02)
    for k in range(9):
        S.box((-1.5, 1.745, .2 + k * .17), (.42, .02, .13), mat('#303236', .35, .6))
        S.box((-1.32, 1.733, .2 + k * .17), (.19, .006, .09), K1(), bevel=0)
        for j in range(3): M.at(f'led{(k * 5 + j * 2) % 3}'); M.box((-1.66 + j * .05, 1.733, .2 + k * .17), (.02, .01, .02), mat(['#7be0a3', '#f6c453', '#7be0a3'][(k + j) % 3], emit=6), bevel=0)
    for z in (1.35, 1.7): S.box((1.42, 2.45, z), (.8, .24, .03), walnut())
    prop(S, 'book_encyclopedia_set_01', (1.35, 2.46, 1.365), scale=.86, faces=2200); prop(S, 'ceramic_vase_02', (1.6, 2.45, 1.715), scale=.8, faces=700)
    c0 = (.05, 2.2, 1.86); nodes = [(-1.0, 2.2, 1.66), (-.48, 2.2, 2.03), (.62, 2.2, 2.03), (1.05, 2.2, 1.6), (-.1, 2.2, 1.52)]; S.rod((.05, 2.2, 2.22), c0, .008, BR()); S.ball(c0, .1, BR())
    for n in nodes: S.rod(c0, n, .01, BR()); S.ball(n, .068, glow(17), seg=20)

def open_(S, M):
    pw = tmat('beige_wall_001', 1.3, '#8fa892', rough=.9); shell(S, pw, parquet(), ceiling=tmat('beige_wall_001', 1.3, '#dfe3d6', rough=.9), skirt=pw, strip=0)
    # panelled wall
    S.box((-.7, 2.58, .86), (1.93, .035, .035), pw)
    for x, w in ((-1.24, .68), (-.34, .84)):
        for z, h in ((.48, .54), (1.52, 1.1)):
            for dx in (-1, 1): S.box((x + dx * w / 2, 2.59, z), (.028, .025, h), pw)
            for dz in (-1, 1): S.box((x, 2.59, z + dz * h / 2), (w + .028, .025, .028), pw)
    # the way in: light, a red door that opens towards you, a window above it
    for i in range(32):
        t = i / 31; h = 2.2 / 32; w = .5 + .5 * math.cos(math.pi * min(1, abs(t - .4) / .6)); c = [x * (1 - w) + y * w for x, y in zip(lin('#ffb03a'), lin('#ffe0a0'))]; m = mat(c, .5, emit=1.7 + 1.5 * w); S.box((.85, 2.62, h * (i + .5)), (.98, .05, h), m, bevel=0)
    for x in (.33, 1.37): S.box((x, 2.55, 1.1), (.08, .12, 2.2), W1())
    for z in (1.93, 2.2): S.box((.85, 2.546, z), (.97, .112, .07), W1())
    S.box((.85, 2.55, 2.26), (1.2, .13, .06), W1())
    for x in (.68, 1.02): S.box((x, 2.55, 2.07), (.025, .06, .24), W1())
    M.at('door', (1.33, 2.5, 0)); dm = plaster('#cf3a22'); M.box((.85, 2.48, .94), (.95, .045, 1.84), dm)
    for z, h in ((.44, .58), (1.4, .74)):
        for s in (-1, 1): M.box((.85, 2.48 + s * .025, z), (.66, .02, h), dm, bevel=.012)
    for s in (-1, 1): M.ball((.46, 2.48 + s * .06, .98), .035, BR(), seg=20); M.cyl((.46, 2.48 + s * .03, .98), .03, .03, BR(), rot=(math.pi / 2, 0, 0))
    # a letter slot: the way in is an e-mail
    M.box((.88, 2.452, .88), (.34, .012, .085), BR(), bevel=.005); M.box((.88, 2.444, .88), (.25, .008, .026), K1(), bevel=0)
    # the host, right hand out
    q = figure_pose({'left_shoulder_pitch': .05, 'left_shoulder_roll': -.1, 'left_elbow': .35, 'left_fingers': .25, 'left_tips': .3, 'neck_yaw': .1, 'waist_yaw': .439, 'waist_pitch': .103, 'right_shoulder_pitch': -.658, 'right_shoulder_roll': -.05, 'right_shoulder_yaw': -.267, 'right_elbow': 1.246, 'right_forearm': .348, 'right_wrist': -.069})
    figure(M, q, (.27, .78, 0), -.85, 1.2)
    # a seat kept free
    prop(S, 'modern_arm_chair_01', (-1.0, 1.72, 0), yaw=.5, scale=.98, faces=3900); prop(S, 'potted_plant_02', (-1.36, .62, 0), yaw=.8, scale=.8, faces=3700)
    S.cyl((-.4, 2.05, .47), .2, .028, oak(), seg=48); S.cyl((-.4, 2.05, .235), .022, .47, BR(), seg=16); S.cyl((-.4, 2.05, .012), .14, .024, BR(), seg=40)
    S.cyl((-.4, 2.05, .492), .062, .018, BR(), seg=32); S.cyl((-.4, 2.05, .56), .011, .14, BR(), seg=12); S.ball((-.4, 2.05, .71), .098, glow(8), seg=28)
    lit(prop(S, 'modern_ceiling_lamp_01', (-.8, .7, 1.6), scale=.82, faces=1500), 4.5)
    cove(S, 0, 2.7, 10)

def vla(S, M):
    red = plaster('#c9341f'); shell(S, red, terrazzo('#b98a7c'), skirt=red, strip=0)
    slats(S, red, 1.12, 1.95, 1.05, 2.22, pitch=.07, w=.05, d=.03)
    cove(S, -.2, 2.9, 16)
    # everything the robot works with is planned in its own metres (humanoid.py); it is shown T times as large
    from humanoid import CUBE, STONE, GREEN, RED, TABLE, MAT, SIDE
    T = 1.25; put = lambda p, z=0: (p[0] * T, p[1] * T, z * T)
    # a table with the things that a sentence can name, and two areas on the floor
    S.box((-1.31, 1.12, TABLE * T - .0225), (.92, .76, .045), oak(), bevel=.014)
    for x in (-1.7, -.92):
        for y in (.8, 1.44): S.rod((x, y, TABLE * T - .04), (x + (.03 if x > -1.3 else -.03), y, 0), .02, K1())
    for p, c in ((GREEN, '#1f9a50'), (RED, '#a80f0a')): S.box((p[0] * T, p[1] * T, MAT * T / 2), (.48, .44, MAT * T), tmat('cotton_jersey', .4, c), bevel=.02)
    a = SIDE * T; c = put(CUBE, TABLE + SIDE / 2); M.at('cube', c, bake=False, shade=[(0, 0, 0, .06)]); M.box(c, (a, a, a), mat('#2f5fd0', .35), bevel=.012)
    c = put(STONE, TABLE + .037); M.at('stone', c, bake=False, shade=[(0, 0, 0, .06)]); prop(M, 'moon_rock_02', (c[0], c[1], c[2] - .046), scale=.46, faces=700)
    x, y = -1.62, 1.3; z = TABLE * T; S.cyl((x, y, z + .085), .042, .17, mat('#e3a92c', .2)); S.cyl((x, y, z + .195), .018, .06, mat('#e3a92c', .2)); S.cyl((x, y, z + .23), .022, .022, K1(), seg=20)
    robot(M, 'g1', MOT['vla'][0], (0, 0, 0), 0, T); M.nobake.add('robot0')
    # its soft shadow: feet and hips
    M.at('under', (0, 0, 0), bake=False, shade=[(-.1, .12, 0, .17), (.1, .12, 0, .17), (0, .85, 0, .2)]); M.box((0, 0, .001), (.01, .01, .002), terrazzo('#b98a7c'), bevel=0)
    # the two sentences, above its head
    M.at('say0', (-.6, 2.56, 1.93)); M.box((-.6, 2.56, 1.93), (1.1, .05, .42), W1(), bevel=.02); M.poly([(-.5, 1.74), (-.34, 1.74), (-.44, 1.62)], .04, W1(), Matrix.Translation((0, 2.53, 0)))
    for i, w in enumerate(('Move the blue cube', 'into the green area')): label(M, w, .104, K1(), (-1.07, 2.533, 1.965 - i * .14), align='LEFT')
    M.at('say1', (.52, 2.56, 1.985)); M.box((.52, 2.56, 1.985), (.92, .05, .27), K1(), bevel=.02); M.poly([(.2, 1.87), (.34, 1.87), (.24, 1.77)], .04, K1(), Matrix.Translation((0, 2.53, 0))); label(M, '把石头送到红区域。', .088, W1(), (.12, 2.533, 1.953), align='LEFT', font='/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc')
    dome(S, 1.45, 1.9, 1.62, .25, K1(), 45); prop(S, 'potted_plant_02', (1.6, 2.1, 0), scale=.95, faces=3500)
    S.box((.3, 2.37, .3), (.9, .32, .6), oak()); prop(S, 'ceramic_vase_02', (.08, 2.36, .6), scale=.62, faces=900)

def catch(S, M):
    shell(S, plaster('#efc978'), tmat('rubber_tiles', 1.0, '#6b8074', rough=.9), skirt=W1(), strip=0); teal = mat('#23808a', .4)
    for x in (-1.45, -.95, .95, 1.45): S.box((x, 2.52, 1.1), (.06, .12, 2.1), oak())
    for k in range(12):
        for x in (-1.2, 1.2): S.rod((x - .25, 2.46, .2 + k * .17), (x + .25, 2.46, .2 + k * .17), .02, oak())
    S.box((0, 1.35, .02), (1.9, 1.3, .04), tmat('leather_white', .6, '#e9e0cf', rough=.8), bevel=.015)
    # the walker: a rolling frame with hand rails, a mast and a belt on cables
    f = CH(); w = .54
    for x in (-w, w):
        S.rod((x, .75, .14), (x, 1.95, .14), .032, f, 20); S.rod((x, 1.9, .14), (x, 1.9, 2.02), .032, f, 20); S.rod((x, .8, .14), (x, .8, 1.02), .028, f, 20); S.rod((x, .76, 1.03), (x, 1.9, 1.03), .034, K1(), 20)
        for y in (.78, 1.92): S.cyl((x, y, .075), .062, .045, K1(), rot=(0, math.pi / 2, 0)); S.cyl((x, y, .075), .03, .05, teal, rot=(0, math.pi / 2, 0), seg=20)
        for y, z in ((.8, 1.03), (1.9, 1.03), (.8, .14), (1.9, .14), (1.9, 2.02)): S.box((x, y, z), (.085, .085, .085), teal, bevel=.014)
    S.rod((-w, 1.9, 2.02), (w, 1.9, 2.02), .032, f, 20)
    for x in (-.3, .3): S.rod((x, 1.9, 2.02), (x, 1.3, 2.02), .028, f, 20); S.box((x, 1.3, 2.02), (.075, .075, .075), teal, bevel=.012)
    S.rod((-.3, 1.3, 2.02), (.3, 1.3, 2.02), .028, f, 20)
    q = pose('g1', {'left_hip_pitch': -.35, 'left_knee': .45, 'left_ankle_pitch': -.15, 'right_hip_pitch': .15, 'right_knee': .15, 'left_shoulder_pitch': .07, 'left_shoulder_roll': .61, 'left_shoulder_yaw': .57, 'left_elbow': 1.02, 'left_wrist_roll': -.55, 'left_wrist_pitch': -.34, 'left_wrist_yaw': -.68,
                    'right_shoulder_pitch': -.05, 'right_shoulder_roll': -.61, 'right_shoulder_yaw': -.52, 'right_elbow': 1.05, 'right_wrist_roll': .52, 'right_wrist_pitch': -.27, 'right_wrist_yaw': .69}); q[2] = .775; robot(M, 'g1', q, (0, 1.35, .04), -1.62, 1.28)
    belt = tmat('cotton_jersey', .3, '#e2532c', rough=.9); M.at('sling', (0, 1.33, 2.02)); M.ring((0, 1.33, 1.06), .19, .035, belt)
    for x in (-.28, .28): M.rod((x, 1.3, 2.0), (x * .68, 1.3, 1.09), .012, belt)
    M.at('arrow', (-1.0, 1.0, 1.25), bake=False); a = mat('#e2532c', .35); M.box((-1.14, 1.0, 1.25), (.42, .07, .11), a, bevel=.02); M._bm(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=32, radius1=.14, radius2=0, depth=.24), a, Matrix.Translation((-.82, 1.0, 1.25)) @ Euler((0, math.pi / 2, 0))); label(M, '180 N', .1, W1(), (-1.15, .962, 1.214))
    for c, r, k in (((1.2, 2.05, .19), .19, '#e8a33a'), ((1.32, 1.7, .13), .13, '#c4472c')): S.ball(c, r, tmat('leather_white', .4, k, rough=.8), seg=32)
    prop(S, 'wheelchair_01', (-1.12, 2.0, 0), yaw=.6, scale=.86, faces=3800); prop(S, 'vintage_crutches_01', (.8, 2.3, 0), yaw=.1, scale=1.0, faces=900, tilt=(-.1, .04))
    for x in (-.85, .85): S.cyl((x, 1.45, 2.2), .27, .05, W1(), seg=48); S.cyl((x, 1.45, 2.17), .245, .04, glow(9), seg=48)


def avoid(S, M):
    foam = tmat('hessian_230', .3, '#cf8794', rough=1.); shell(S, plaster('#ecb0ba'), tmat('hessian_230', .4, '#a3546a', rough=1.), strip=0)
    n = 12
    for i in range(n):
        for j in range(8):
            a, b = 3.208 / n, 2.226 / 8; S._bm(lambda bm: (bmesh.ops.create_cone(bm, cap_ends=False, segments=4, radius1=a * .7071, radius2=0, depth=.17), bmesh.ops.rotate(bm, matrix=Matrix.Rotation(math.pi / 4, 3, 'Z'), verts=bm.verts), bmesh.ops.scale(bm, vec=(1, b / a, 1), verts=bm.verts)), foam, Matrix.Translation((-1.604 + a * (i + .5), 2.515, b * (j + .5))) @ Euler((math.pi / 2, 0, 0)), smooth=1)
    # a ring of light behind the arm
    S.ring((.25, 2.36, 1.3), .78, .03, glow(6), rot=(math.pi / 2, 0, 0), n=72); S.ring((.25, 2.395, 1.3), .78, .04, W1(), rot=(math.pi / 2, 0, 0), n=48)
    S.cyl((.25, 1.6, .03), .62, .06, W1(), seg=72); S.cyl((.25, 1.6, .28), .4, .5, marble(), seg=72)
    robot(M, 'fr3', pose('fr3', {'joint1': -.5, 'joint2': -.75, 'joint3': .3, 'joint4': -2.5, 'joint6': 2.3}), (.25, 1.62, .53), -1.5, 1.5)
    M.at('ball', (-.62, 1.0, 1.22), bake=False, shade=[(0, 0, 0, .17)]); M.ball((-.62, 1.0, 1.22), .17, mat('#ff6a24', .2), seg=40)
    cove(S, .1, 1.7, 22)
    # the launcher
    for a in range(3): S.rod((-1.28, 1.35, .74), (-1.28 + .28 * math.cos(a * 2.09 + .5), 1.35 + .28 * math.sin(a * 2.09 + .5), 0), .016, K1())
    p, d = Vector((-1.42, 1.38, .72)), Vector((.36, -.11, .23)); M.at('gun', tuple(p)); M.rod(p, p + d, .115, W1(), 32); M.rod(p + d * .9, p + d * 1.06, .13, mat('#ff6a24', .3), 32); M.rod(p + d * 1.055, p + d * 1.065, .112, K1(), 32); S.box((-1.33, 1.36, .67), (.17, .17, .12), K1())

def safe(S, M):
    dark = tmat('black_oak_veneer', 1.0, '#3a3b3f', rough=.8); shell(S, dark, terrazzo('#4d4c4f'), strip=0)
    for i in range(7): S.box((-1.7 + i * .566, 2.585, 1.1), (.012, .02, 2.2), ST())
    g, r = mat('#7dffb0', emit=4), mat('#ff3b30', emit=4)
    for x in (-.78, .62): S.box((x, 1.25, 1.01), (.09, .16, 2.02), W1(), bevel=.02)
    for name, m, w in (('ok', g, .03), ('no', mat('#ff1206', emit=1.7), .07)):
        M.at(name, (-.08, 1.2, 1.01), bake=name == 'ok')
        for x in (-.78, .62): M.box((x + (.05 if x < 0 else -.05), 1.2, 1.01), (.012, .03, 1.92), m, bevel=0); M.box((x, 1.166, 1.01), (w, .012, 1.92), m, bevel=0)
    # a big button on a post: it sends an unsafe command
    S.cyl((.98, .72, .02), .13, .04, K1(), seg=40); S.cyl((.98, .72, .3), .035, .56, W1(), seg=24); S.cyl((.98, .72, .6), .115, .09, mat('#f0b92a', .4), seg=40)
    M.at('btn', (.98, .72, .645), bake=False); M.cyl((.98, .72, .66), .04, .05, K1(), seg=20); lathe(M, (.98, .72, .672), [(.06, 0), (.088, .008), (.09, .022), (.07, .046), (.035, .056), (0, .058)], mat('#e0281c', .28, emit=.12), 32)
    cove(S, 0, 2.6, 8)
    S.box((-.08, 1.25, 2.06), (1.49, .16, .09), W1(), bevel=.02); S.box((-.08, 1.25, 2.01), (1.24, .11, .02), glow(34), bevel=0)
    for i in range(11): S.box((-.78 + i * .14, .92, .004), (.07, .12, .008), mat('#e8b62c', .5), rot=(0, 0, .5), bevel=0)
    q = pose('g1', {'left_shoulder_pitch': -2.4, 'left_shoulder_roll': .35, 'left_elbow': .3, 'right_shoulder_pitch': .1, 'right_shoulder_roll': -.25, 'right_elbow': .7}); q[2] = .79; robot(M, 'g1', q, (-.08, 1.3, 0), -1.5, 1.2)
    q = pose('g1', {'left_shoulder_pitch': -1.4, 'left_shoulder_roll': 1.4, 'waist_roll': .45, 'right_shoulder_roll': -1.5, 'left_hip_pitch': -1.0, 'left_knee': .4}); q[2] = .79; robot(M, 'g1', q, (1.12, 1.9, 0), -2.0, 1.12, tint=mat('#ff3b30', .4, emit=.5, alpha=.42))
    # the console: every stage has to pass, or the motion stops here
    S.box((-1.3, 2.05, .45), (.62, .42, .9), W1(), bevel=.02); T_ = Matrix.Translation((-1.3, 1.95, 1.155)) @ Euler((-.2, 0, 0)); at = lambda u, v: tuple(T_ @ Vector((u, -.0175, v)))
    S.box((-1.3, 1.95, 1.155), (.58, .03, .46), K1(), rot=(-.2, 0, 0)); S.box((-1.3, 1.99, .92), (.3, .1, .05), K1(), bevel=.01); ink = mat('#e9f5ee', emit=1.2)
    for k, w in enumerate((.26, .32, .22, .3, .24, .34)): v = .165 - k * .066; bad = k == 5; S.box(at(-.2, v), (.036, .006, .036), r if bad else g, rot=(-.2, 0, 0), bevel=0); S.box(at(-.14 + w / 2, v), (w, .006, .015), r if bad else ink, rot=(-.2, 0, 0), bevel=0)
    prop(S, 'power_box_01', (-1.34, 2.5, 1.68), scale=.8, faces=2200); prop(S, 'security_camera_01', (1.35, 2.35, 1.85), yaw=math.pi - .5, scale=.9, faces=1800); S.cyl((-.08, 1.25, 2.15), .06, .08, mat('#ff3b30', emit=3)); S.cyl((-.08, 1.25, 2.115), .075, .03, K1())

def stomp(S, M):
    shell(S, tmat('grey_tiles', .84, '#1d7078', rough=.35, bump=1.3), tmat('floor_tiles_06', 1.6, '#c9c4ba', rough=.6), ceiling=plaster('#1d7078'), strip=0)
    S.box((0, 1.56, .3), (2.9, .96, .6), oak()); S.box((0, 1.54, .62), (3.0, 1.04, .045), marble(), bevel=.01); 
    for i in range(5): S.box((-1.16 + i * .58, 1.07, .31), (.55, .03, .5), oak(), bevel=.01); S.rod((-1.26 + i * .58, 1.04, .5), (-1.06 + i * .58, 1.04, .5), .009, BR())
    for r in range(4):
        for k in range(2): S.box((.16, 1.2 + k * .27 + (.07 if r % 2 else 0), .705 + r * .125), (.12, .255, .115), tmat('concrete_floor_02', .6, '#a8452c', rough=1.2), bevel=.012)
    robot(M, 'ur5e', MOT['stomp'][0], (0, 1.86, .64), 1.35, 1.6)
    S.tube(STOMP, .009, mat('#ffe08a', emit=2.2)); c = STOMP[0]; M.at('cup', c, bake=False); cup(M, c, .7); gripper(M, c)
    for x in (STOMP[0][0], STOMP[-1][0]): prop(S, 'wooden_cutting_board', (x, STOMP[0][1], .642), scale=.75, faces=400)
    cove(S, 0, 2.4, 14)
    # the kettle that stands in the way
    prop(S, 'vintage_electric_kettle', (.47, 1.32, .642), yaw=math.pi + .3, scale=1.0, faces=2200)
    S.box((-.95, 2.48, 1.55), (1.1, .22, .035), oak()); S.box((-.95, 2.46, 1.525), (1.0, .05, .016), glow(34), bevel=0); prop(S, 'tea_set_01', (-.95, 2.47, 1.57), scale=.85, faces=2400); prop(S, 'potted_plant_04', (1.28, 2.0, .645), scale=.9, faces=1400); lit(prop(S, 'modern_ceiling_lamp_01', (1.06, 1.15, 1.42), scale=.8, faces=1500), 11)
def cup(M, c, turn=0.):
    """`turn` = where the handle points, from the left towards the visitor."""
    w = mat('#f4f2ec', .18); M.cyl(c, .068, .16, w, r2=.085, seg=40); M.cyl((c[0], c[1], c[2] + .078), .078, .012, mat('#4a2413', .1), seg=40); M.ring((c[0] - .1 * math.cos(turn), c[1] - .1 * math.sin(turn), c[2]), .045, .012, w, rot=(math.pi / 2, 0, turn), n=28)
# a gripper that comes from behind and above, one finger on each side of the cup; motion.py uses the same numbers
TILT, LONG = math.radians(38), .262
def gripper(M, c):
    """`g(x, d, u)`: to the right, along the gripper from the flange, and up from its axis."""
    ct, st = math.cos(TILT), math.sin(TILT); g = lambda x, d, u=0.: (c[0] + x, c[1] - (d - LONG) * ct - u * st, c[2] - (d - LONG) * st + u * ct); r = (TILT, 0, 0)
    dark, pad, ye = mat('#2b2d31', .5), mat('#17181a', .9), mat('#ffb62e', .45); part = lambda x, d, u, w, l, h, m, b=.004: M.box(g(x, d, u), (w, l, h), m, rot=r, bevel=b)
    M.at('palm', g(0, 0), bake=False); M.rod(g(0, 0), g(0, .024), .06, ST(), 28); M.rod(g(0, .02), g(0, .04), .052, K1(), 28)
    part(0, .066, 0, .15, .068, .082, dark, .012); part(0, .066, 0, .152, .012, .084, ye, .012); part(0, .108, 0, .236, .02, .046, ST())
    for s, name in ((-1, 'f0'), (1, 'f1')):
        M.at(name, g(s * .1, .13), bake=False); part(s * .1, .124, 0, .044, .03, .058, dark, .006); part(s * .1025, .215, 0, .016, .17, .042, ST(), .005); part(s * .0865, .262, 0, .019, .082, .046, pad, .004)

GROUND = [.15, .2, .25, .18, .23, .14, .21]
def sata(S, M):
    shell(S, plaster('#e2eaa6'), tmat('forest_floor', 1.6, '#7f8a3e', rough=1.), strip=0)
    # painted scenery: hills cut from plywood, a lamp for the sun
    for y, h, c, a, b in ((2.5, 1.35, '#8fb04c', 1.3, .4), (2.3, 1.0, '#6c963a', 1.9, 2.0), (2.1, .66, '#4c7a2c', 2.4, 3.7)):
        pts = [(-1.78, 0)] + [(-1.78 + 3.56 * i / 30, h * (.72 + .28 * math.sin(a * i / 30 * 3.1 + b))) for i in range(31)] + [(1.78, 0)]; S.poly(pts, .04, tmat('plywood', 1.4, c, rough=.95), Matrix.Translation((0, y, 0)))
    S.cyl((.85, 2.55, 1.7), .29, .05, mat('#e8842c', .4), rot=(math.pi / 2, 0, 0), seg=64); S.cyl((.85, 2.52, 1.7), .262, .02, glow(1.7, '#ff8f1f', 1.7), rot=(math.pi / 2, 0, 0), seg=64)
    pl = ply(); low = tmat('plywood', 1.2, '#8a6338', rough=1.); M.at('ground', (0, 0, 0), bake=False)
    for i in range(11):
        for j in range(5):
            # height: the same rule as in src/building/acts/sata.ts
            h = GROUND[(i * 3 + j * 5) % len(GROUND)]; x, y = -1.9 + i * .38, .28 + j * .38; M.box((x, y, h - .03), (.37, .37, .06), pl, bevel=.008); M.box((x, y, (h - .06) / 2 - .1), (.362, .362, h + .14), low, bevel=0)
    S.box((0, 2.04, .05), (3.7, .12, .1), tmat('forest_floor', .8, '#5f6b30', rough=1.), bevel=0)
    robot(M, 'go2', MOT['sata'][0], (0, 1.04, .2), -2.55, 2.1)
    M.at('under', (0, 1.04, .5), bake=False, shade=[(.26, 0, 0, .3), (0, 0, 0, .3), (-.26, 0, 0, .3)]); M.box((0, 1.04, .8), (.06, .06, .06), K1(), bevel=0)
    prop(S, 'fern_02', (-1.3, 2.04, .1), scale=.5, faces=1600, only=['_a']); prop(S, 'fern_02', (1.42, 2.04, .1), scale=.55, faces=1600, only=['_a'], yaw=1)
    cove(S, 0, 2.9, 14)
    # footlights
    for i in range(7): x = -1.32 + i * .44; S.cyl((x, -.1, .022), .055, .044, BR(), seg=24); S.ball((x, -.1, .062), .04, glow(26), seg=16)

def egg(S, M):
    v = tmat('velour_velvet', .5, '#5a2148', rough=1.); shell(S, plaster('#4a1f3d'), terrazzo('#7a5a70'), strip=0); curtain(S, v, -1.68, 1.68, .02, 2.21)
    S.box((0, 1.35, .36), (2.3, 1.1, .7), tmat('white_plaster_02', 1.4, '#efeae2', rough=.6)); S.box((0, 1.35, .73), (2.4, 1.2, .05), marble(), bevel=.01); S.box((0, 1.35, .762), (2.16, .98, .02), K1(), bevel=.004); S.box((0, 1.35, .7685), (2.06, .88, .016), mat('#ffce8c', emit=3.2), bevel=0)
    shellm = [mat(c, .45, emit=e) for c, e in (('#ffa860', .42), ('#ffb878', .36), ('#ff9a4c', .48))]; dark = mat('#7a3a18', .5, emit=.1); odd = {(2, 0), (6, 1), (4, 2), (8, 0), (9, 2), (1, 2), (5, 3)}
    for i in range(10):
        for j in range(4): S.ball((-.9 + i * .2, 1.05 + j * .2, .875), .076, dark if (i, j) in odd else shellm[(i * 2 + j) % 3], s=(1, 1, 1.3), seg=14)
    for x in (-1.13, 1.13): S.box((x, 1.35, 1.2), (.05, .05, .9), ST())
    S.rod((-1.13, 1.35, 1.66), (1.13, 1.35, 1.66), .028, CH()); S.rod((-1.13, 1.43, 1.66), (1.13, 1.43, 1.66), .012, K1())
    M.at('cam', (0, 1.35, 1.6)); M.box((0, 1.37, 1.66), (.2, .16, .12), K1()); M.box((0, 1.35, 1.52), (.46, .18, .15), W1(), bevel=.02)
    for x, c in ((-.13, '#f2ead8'), (.13, '#c23b2e')): M.cyl((x, 1.35, 1.41), .065, .12, K1()); M.cyl((x, 1.35, 1.345), .05, .02, mat(c, .05))
    # the light goes through the egg under the camera: a good one glows, an odd one stays dark
    for name, c, e in (('lit', '#ffcf8a', 2.4), ('dull', '#8c1c08', .9)): M.at(name, (.1, 1.05, .875), bake=False); M.ball((.1, 1.05, .875), .0785, mat(c, .45, emit=e), s=(1, 1, 1.3), seg=18); M.ring((.1, 1.05, .79), .098, .0075, mat('#fffaf0', emit=5.), n=40)
    for name, x in (('cellv', -.39), ('cellh', .39)):
        M.at(name, (x, 2.172, 1.95), bake=False); w, h = .64 / 6, .38 / 4
        for t in (-1, 1): M.box((x, 2.172, 1.95 + t * h / 2), (w + .008, .005, .008), mat('#ffffff', emit=4.), bevel=0); M.box((x + t * w / 2, 2.172, 1.95), (.008, .005, h), mat('#ffffff', emit=4.), bevel=0)
    # the same tray, seen in visible light and in heat
    heat = ['#1b0b3a', '#3d1163', '#7a1f6d', '#b5325a', '#e2553c', '#f58b2c', '#fbc64a', '#fff3b0']; vis = ['#2a1206', '#5a2a0c', '#9a5418', '#c97a2c', '#e09a4a', '#eeb468', '#f6c987', '#fbdcaa']; nx, ny = 30, 20
    for sx, ramp in ((-.39, vis), (.39, heat)):
        screen(S, sx, 2.2, 1.95, .7, .43, 0, False); S.rod((sx, 2.23, 2.1), (sx, 2.23, 2.22), .014, ST()); cells = {}
        for i in range(nx):
            for j in range(ny):
                u, w = (i + .5) / nx * 6, (j + .5) / ny * 4; c = (int(u) + 2, 3 - int(w)); d = math.hypot((u % 1) - .5, ((w % 1) - .5) * .85); hot = .55 if c in odd else 1.25
                q = max(0, min(7, int(8 * hot * math.exp(-(d / .27) ** 2)))) if ramp is heat else (0 if d > .37 else 2 if c in odd else 7 if d < .2 else 5); cells.setdefault(q, []).append((i, j))
        for q, cs in cells.items():
            def f(bm, cs=cs):
                for i, j in cs:
                    a, b = -.32 + .64 * i / nx, -.19 + .38 * j / ny; bm.faces.new([bm.verts.new(p) for p in ((a, -.0205, b), (a + .64 / nx, -.0205, b), (a + .64 / nx, -.0205, b + .38 / ny), (a, -.0205, b + .38 / ny))])
            S._bm(f, mat(ramp[q], emit=1.4), Matrix.Translation((sx, 2.2, 1.95)))

def shot(S, M):
    shell(S, tmat('painted_brick', 1.9, '#e9e6dc', rough=.9, bump=.8), court_floor(), ceiling=plaster('#e4e2d8'), skirt=mat('#2f6b4f', .5), strip=0)
    hx = .8; S.box((hx, 2.5, 1.62), (.98, .05, .72), W1()); red = mat('#d2401f', .4)
    for z in (1.45, 1.76): S.box((hx, 2.47, z), (.42, .012, .03), red, bevel=0)
    for x in (-.2, .2): S.box((hx + x, 2.47, 1.605), (.03, .012, .34), red, bevel=0)
    for z in (1.275, 1.965): S.box((hx, 2.47, z), (.98, .012, .02), red, bevel=0)
    for x in (-.48, .48): S.box((hx + x, 2.47, 1.62), (.02, .012, .7), red, bevel=0)
    S.ring((hx, 2.17, 1.4), .23, .018, red); S.box((hx, 2.42, 1.4), (.14, .1, .06), red)
    for k in range(16):
        a = 2 * math.pi * k / 16
        for s in (-1, 1): b = a + s * .5; M.at('net', (hx, 2.17, 1.39), bake=False); P = [(hx + (.225 - .095 * t) * math.cos(a + s * .5 * t), 2.17 + (.225 - .095 * t) * math.sin(a + s * .5 * t), 1.39 - .35 * t) for t in (0, .33, .66, 1)]; M.tube(P, .0055, red, 4)
    M.at('ball', (-.12, 1.74, 1.93), bake=False, shade=[(0, 0, 0, .18)]); ball(M, (-.12, 1.74, 1.93), .13, 28)
    # a jointed mannequin arm holds the follow-through; two motion sensors sit on its black sleeve
    wood = oak(); slv = tmat('cotton_jersey', .3, '#26272a', rough=1.); s, e, w = Vector((-1.42, 1.5, 1.0)), Vector((-1.04, 1.45, 1.14)), Vector((-.94, 1.42, 1.6))
    M.at('stand', (-1.42, 1.5, 0), bake=False, shade=[(0, .02, 0, .19)])
    M.cyl((-1.42, 1.5, .02), .2, .04, K1(), seg=40); M.rod((-1.42, 1.5, .03), (-1.42, 1.5, .98), .02, BR(), 16); M.ball(s, .1, wood, seg=22); M.ball(e, .073, wood, seg=18)
    lathe(M, s, [(.08, .06), (.088, .18), (.068, .36)], slv, 24, rot=(e - s).to_track_quat('Z', 'Y').to_euler(), smooth=180)
    M.at('fore', tuple(e), bake=False); M.ball(w, .052, wood, seg=16); lathe(M, e, [(.062, .04), (.074, .14), (.05, .43)], slv, 24, rot=(w - e).to_track_quat('Z', 'Y').to_euler(), smooth=180)
    def sensor(G, p, d):
        r = (0, -math.atan2(d.z, d.x), 0); q = p + Vector((0, -.078, 0)); G.box(q, (.15, .02, .085), mat('#1f7a4d', .4), rot=r, bevel=.004); G.box(q + Vector((0, -.014, 0)), (.05, .012, .04), K1(), rot=r, bevel=.002); G.box(q + Euler(r) @ Vector((.055, -.013, .02)), (.014, .008, .014), mat('#7dffb0', emit=6), bevel=0)
    M.node = 'stand'; sensor(M, s.lerp(e, .55), e - s); M.node = 'fore'; sensor(M, e.lerp(w, .55), w - e)
    M.at('hand', tuple(w), bake=False); M._bm(lambda bm: (bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=8, radius=.075), bmesh.ops.scale(bm, vec=(1.15, .7, .72), verts=bm.verts)), wood, Matrix.Translation(w + Vector((.08, 0, .035))) @ Euler((0, .1, 0)), smooth=180)
    for k in range(4):
        t = .42 - k * .42; y = (k - 1.5) * .02; d1, d2 = Vector((math.cos(t), y * 2, math.sin(t))), Vector((math.cos(t - .5), y * 2, math.sin(t - .5))); a = w + Vector((.125, y, .062 - k * .024)); b = a + d1 * .082; c = b + d2 * .06
        M.rod(a, b, .0155, wood, 10); M.rod(b, c, .0135, wood, 10); M.ball(b, .0165, wood, seg=10); M.ball(c, .0135, wood, seg=8)
    a = w + Vector((.04, -.045, -.0)); b = a + Vector((.05, -.03, -.07)); M.rod(a, b, .0155, wood, 10); M.ball(b, .0155, wood, seg=10)
    a, b = s.lerp(e, .62) + Vector((0, -.09, .01)), e.lerp(w, .4) + Vector((0, -.09, 0)); M.at('cable', tuple(e), bake=False)
    for k, c in enumerate(('#d6352a', '#f0b92a', '#f4f2ec')): M.tube([tuple(a.lerp(b, t) + Vector((-.02 * k, -.03 - .02 * k, 0)) + Vector((.07 + .025 * k, 0, -.08)) * math.sin(math.pi * t)) for t in [i / 12 for i in range(13)]], .005, mat(c, .5), 6)
    # inside the room the figure stands in for the stand: it wears the two sensors (src/building/acts/shot.ts)
    player(M, (-1.22, 1.92, 0), 1.2, ((.115, .02), (-.115, .055)), 1.1); M.at('upper', bake=False); worn(M, 'right_shoulder_yaw', .150, .011); M.at('lower', bake=False); worn(M, 'right_forearm', .318, .009, (.062, .034))
    M.at('lead', bake=False)
    for k, c in enumerate(('#d6352a', '#f0b92a', '#f4f2ec')): M.tube([(.2 * t, .004 * (k - 1), -(.030 + .008 * k) * math.sin(math.pi * t)) for t in [i / 12 for i in range(13)]], .0028, mat(c, .5), 6)
    # the dashboard, as in the project: both sensors live above, below it the arm and the last three shots, cut out of the signal.
    # What moves on it lies flat here and is drawn by src/building/acts/dashboard.ts, which finds every point by its resting place.
    dx, dz = -.25, 1.31; S.box((dx, 2.555, dz), (1.10, .05, .86), K1(), bevel=.012); S.box((dx, 2.528, dz), (1.06, .006, .82), mat('#0d1620', .4, emit=.12), bevel=0); pane, line = mat('#16222e', .5, emit=.16), mat('#2c4052', .6, emit=.35)
    for u, v, w, h in ((0, .287, 1.01, .186), (0, .083, 1.01, .186), (-.365, -.205, .28, .35), *[(-.103 + k * .241, -.205, .223, .35) for k in range(3)]): S.box((dx + u, 2.524, dz + v), (w, .004, h), pane, bevel=0)
    for v in (.287, .083):
        S.box((dx, 2.5215, dz + v), (.99, .001, .002), line, bevel=0)
        for k in range(5): S.box((dx - .4 + k * .2, 2.5215, dz + v), (.002, .001, .17), line, bevel=0)
    for t, v in (('Upper arm', .350), ('Forearm', .146)): label(S, t, .034, mat('#b9c9d6', emit=.6), (dx - .49, 2.520, dz + v), align='LEFT')
    S.cyl((dx - .405, 2.5205, dz - .10), .033, .002, mat('#6d879a', emit=.4), rot=(math.pi / 2, 0, 0), seg=28); S.box((dx - .405, 2.5205, dz - .23), (.03, .001, .17), mat('#6d879a', emit=.4), bevel=0)
    rgb = ('#ff4a3d', '#2fd67a', '#3a9bff')
    def flat(n, m, quads):
        M.at(n, (dx, 2.516, dz), bake=False)
        for P, c in quads: M._bm(lambda bm: [bm.faces.new([bm.verts.new((x, 0, y)) for x, y in q]) for q in P], c, Matrix.Translation((dx, 2.516, dz)))
    strip = lambda k, n: [[(i, 2 * k - .5), (i + 1, 2 * k - .5), (i + 1, 2 * k + .5), (i, 2 * k + .5)] for i in range(n)]
    flat('traces', 0, [(strip(k, 120), mat(rgb[k % 3], emit=.95)) for k in range(6)])       # lines: x = which point, y = 2 x which line, +-.5 = its edges
    flat('cuts', 0, [(strip(k, 36), mat(rgb[k % 3], emit=.95)) for k in range(9)])
    ok = mat('#c9f76a', emit=1.); flat('marks', 0, [([[(e, 2 * k - .5), (e + 1, 2 * k - .5), (e + 1, 2 * k + .5), (e, 2 * k + .5)] for e in (0, 2, 4, 6)], ok) for k in range(3)])
    flat('stick', 0, [(strip(k, 1), mat('#e8eef2', emit=.8)) for k in range(3)] + [([[(0, 2 * k - .5), (1, 2 * k - .5), (1, 2 * k + .5), (0, 2 * k + .5)]], ok) for k in (3, 4)])
    S.box((-.25, 2.3, .4), (1.1, .3, .05), oak(), bevel=.01)
    for x in (-.7, .2): S.box((x, 2.3, .19), (.05, .26, .38), K1())
    ball(S, (.08, 2.28, .55), .125, 24); gr = mat('#2f6b4f', .35)
    for x in (-.55, .8): dome(S, x, 1.0, 2.0, .2, gr, 45)

def player(M, at, yaw, feet, k=1.2):
    """The owner's figure, only there while a visitor stands in the room: it gives and takes no stored light, and
    soft balls darken the floor under its two `feet` (sideways, forward) and its body. src/building/player.ts moves it (poses: playtable.py)."""
    figure(M, figure_pose(), at, yaw, k, sport=True); M.nobake.add(M.node); c, s = math.cos(yaw), math.sin(yaw); M.at('under', (at[0], at[1], 0), bake=False, shade=[(x * k * c + z * k * s, y * k, -x * k * s + z * k * c, r * k) for x, y, z, r in [(x, .045, z + d, .14) for x, z in feet for d in (-.015, .075)] + [(0, .42, 0, .36)]]); M.box((at[0], at[1], -.06), (.02, .02, .02), K1(), bevel=0)

def court(S, M):
    ox = plaster('#6c1824'); shell(S, ox, court_floor(), skirt=oak(), strip=0); w = mat('#f4f2ec', .4)
    S.tube([(1.15 * math.cos(a), 2.5 - 1.55 * math.sin(a), .004) for a in [math.pi * i / 48 for i in range(49)]], .012, w); S.box((0, 1.9, .003), (.03, 1.3, .004), w, bevel=0)
    lk = mat('#8d2a34', .35, .3)
    for i in range(5):
        x = .52 + i * .29; S.box((x, 2.38, .98), (.28, .42, 1.84), lk, bevel=.01); S.rod((x + .09, 2.155, 1.0), (x + .09, 2.155, 1.12), .008, CH())
        for k in range(4): S.box((x, 2.168, 1.62 + k * .045), (.16, .006, .012), K1(), bevel=0)
    S.box((-.95, 2.0, .43), (1.35, .34, .05), oak(), bevel=.012)
    for x in (-1.45, -.45): S.box((x, 2.0, .2), (.05, .3, .4), K1())
    # the team banner under a picture light
    bx = -.55; S.rod((bx - .56, 2.52, 2.06), (bx + .56, 2.52, 2.06), .014, BR()); S.ball((bx - .56, 2.52, 2.06), .025, BR(), seg=14); S.ball((bx + .56, 2.52, 2.06), .025, BR(), seg=14)
    M.at('banner', (bx, 2.5, 2.04)); M.box((bx, 2.5, 1.46), (1.0, .012, 1.16), tmat('cotton_jersey', .5, '#f3efe6', rough=1.), bevel=.003); decal(M, C + 'badge/uba.png', (bx, 2.4925, 1.47), (.96, .96))
    for x in (-.3, .3): S.tube([(bx + x, 2.59, 2.2), (bx + x, 2.4, 2.27), (bx + x, 2.24, 2.24)], .01, BR(), 6)
    S.rod((bx - .42, 2.22, 2.23), (bx + .42, 2.22, 2.23), .034, BR(), 20); S.box((bx, 2.226, 2.2), (.78, .036, .012), glow(34), bevel=0)
    for z in (.28, .68): 
        for y in (1.2, 1.44): S.rod((.98, y, z), (1.84, y, z), .012, CH())
        for k in range(3): ball(S, (1.13 + k * .28, 1.32, z + .1), .125, 18)
    for x in (.98, 1.84): S.rod((x, 1.32, 0), (x, 1.32, .9), .016, CH())
    M.at('ball', (.106, 1.084, .5), bake=False, shade=[(0, 0, 0, .18)]); ball(M, (.106, 1.084, .5), .125, 30)
    dome(S, .75, 1.15, 1.98, .24, BR(), 40, mat('#fff4e0', .5)); dome(S, -1.3, 1.15, 1.98, .24, BR(), 40, mat('#fff4e0', .5))
    player(M, (.406, 1.33, 0), 0, ((.185, .135), (-.185, -.115)))

def clean(S, M):
    tl = tmat('factory_brick', .95, '#f4f1e8', rough=.4, bump=.7); shell(S, plaster('#a8d5c8'), tmat('floor_tiles_06', 1.7, '#dcd8cc', rough=.45), strip=0)
    S.box((0, 2.58, .55), (3.0, .03, 1.1), tl, bevel=0); S.box((0, 2.565, 1.12), (3.0, .05, .05), oak())
    for s in (-1, 1): S.box((s * 1.485, 1.3, .55), (.03, 2.6, 1.1), tl, bevel=0)
    # the arena: a low wall to follow, a red zone to find
    for c, z in (((0, 2.28, .11), (2.7, .04, .22)), ((-1.33, 1.3, .11), (.04, 2.0, .22))): S.box(c, z, W1(), bevel=.008)
    S.box((.88, 1.05, .003), (.74, .74, .006), mat('#d3321f', .5), bevel=0); prop(S, 'WetFloorSign_01', (1.19, 2.1, 0), yaw=-.3, scale=.95)
    # the score of the final run
    S.box((0, 2.56, 1.72), (1.12, .06, .42), K1(), bevel=.02)
    for i, ch in enumerate('113'): x = -.4 + i * .2; S.box((x, 2.525, 1.72), (.18, .012, .32), mat('#f4efe2', .5), bevel=.004); label(S, ch, .3, K1(), (x, 2.517, 1.612)); S.box((x, 2.516, 1.72), (.18, .003, .006), K1(), bevel=0)
    label(S, '/ 120', .19, mat('#f4efe2', .5), (.33, 2.527, 1.652))
    for x in (-.98, .98): bulkhead(S, x, 2.6, 1.72, .15, 24)
    random.seed(2)
    # what lies on the floor: every piece moves by itself (src/building/acts/clean.ts places them)
    for q in range(20): M.at(f'd{q}', (.3 + .05 * q, .6, .022), bake=False); M.box((.3 + .05 * q, .6, .022), [(.05, .036, .036), (.036, .036, .044), (.058, .03, .026)][q % 3], mat(['#8a5a34', '#4a4a4a', '#b8863a', '#c9a06a'][q % 4], .9), rot=(0, 0, q * 1.3), bevel=.004)
    # the robot as it was built: wooden plates, loose wires, a webcam, an orange funnel, two yellow wheels
    k = 2.15; AX = .055
    def part(name, x=0., y=0., z=0., shade=()):
        o = (-.25 + x * k, 1.2 + y * k, z * k); M.at(name, o, bake=False, shade=list(shade)); b = Group('robot', (0, 0, 0)); b.size = M.size; b.node = name; b.objs = M.objs; b.M = M.M @ Matrix.Translation((-.25, 1.2, 0)) @ Matrix.Scale(k, 4); return b
    # it drives with the funnel ahead: the two wheels stand close behind it, a caster carries the tail
    b = part('bot', shade=[(AX * k, .19, .32, .2), (AX * k, .19, -.32, .2), (.43, .12, 0, .16), (-.1, .42, 0, .3)]); body = b
    wd = tmat('plywood', .35, '#dcb988', rough=1.); og = mat('#f0641e', .5); tyre = mat('#1e1f21', .85); rim = mat('#f5cf1b', .45); pcb = mat('#1c7a4c', .4); sq = math.pi / 2
    for z in (.115, .215): slab(b, (-.03, 0, z), (.42, .23, .012), .1, wd, .003)
    for x in (-.15, .08):
        for y in (-.085, .085): b.cyl((x, y, .165), .006, .1, BR(), seg=8)
    for y in (-.15, .15):
        b = part('wl' if y > 0 else 'wr', AX, y, .088); s = 1 if y > 0 else -1; b.cyl((AX, y, .088), .088, .04, tyre, rot=(sq, 0, 0), seg=30); b.cyl((AX, y + s * .0205, .088), .06, .004, rim, rot=(sq, 0, 0), seg=26)
        for q in range(16): a = q * math.pi / 8; b.box((AX + .088 * math.cos(a), y, .088 + .088 * math.sin(a)), (.012, .042, .012), tyre, rot=(0, -a, 0), bevel=0)
        for q in range(6): a = q * math.pi / 3; b.cyl((AX + .036 * math.cos(a), y + s * .0228, .088 + .036 * math.sin(a)), .0125, .003, tyre, rot=(sq, 0, 0), seg=8)
        b.cyl((AX, y + s * .025, .088), .012, .01, rim, rot=(sq, 0, 0), seg=10)
    b = body
    for y in (-.108, .108): b.box((AX - .03, y, .092), (.1, .03, .035), rim, bevel=.004)
    b.ball((-.19, 0, .026), .026, CH(), seg=18); b.cyl((-.19, 0, .046), .033, .034, K1(), seg=20); b.cyl((-.19, 0, .066), .04, .006, ST(), seg=20)
    for x, y in ((-.215, 0), (-.165, 0)): b.cyl((x, y, .088), .005, .045, BR(), seg=8)
    b.box((-.05, 0, .16), (.14, .08, .05), K1(), bevel=.005)
    b.box((-.13, .02, .232), (.13, .09, .008), pcb, bevel=0); b.box((-.16, .0, .245), (.04, .04, .02), CH(), bevel=.002); b.box((-.1, .045, .243), (.05, .02, .016), K1(), bevel=0); b.cyl((-.09, .0, .238), .007, .006, mat('#7dffb0', emit=5), seg=8)
    for x, y in ((.0, .045), (.03, -.05)): b.box((x, y, .23), (.13, .055, .018), W1(), bevel=.003)
    # popsicle sticks carry the camera over the funnel
    slab(b, (.19, 0, .226), (.045, .36, .008), .022, wd, .002); slab(b, (.13, -.06, .234), (.2, .03, .006), .014, wd, .002); slab(b, (.13, .06, .234), (.2, .03, .006), .014, wd, .002)
    for y in (-.075, .075): b.box((.185, y, .275), (.012, .035, .1), wd, bevel=.002)
    b.box((.215, 0, .262), (.032, .13, .052), K1(), bevel=.018, ); b.cyl((.233, .0, .264), .017, .008, mat('#3a3d42', .2), rot=(0, sq, 0), seg=20); b.cyl((.2375, .0, .264), .009, .004, mat('#0a0a0b', .05), rot=(0, sq, 0), seg=14)
    b.box((.2, 0, .318), (.01, .1, .042), mat('#17827c', .4), bevel=0)
    for y in (-.027, .027): b.cyl((.217, y, .318), .018, .03, CH(), rot=(0, sq, 0), seg=18); b.cyl((.2325, y, .318), .014, .002, K1(), rot=(0, sq, 0), seg=14)
    lathe(b, (.2, 0, .006), [(.074, 0), (.076, .008), (.04, .05), (.034, .068), (.05, .088), (.066, .125), (.07, .175), (.066, .214), (0, .215)], og, 36)
    random.seed(7)
    for q, c in enumerate(['#d6352a', '#f0b92a', '#2f8f5b', '#f4f2ec', '#e2662a', '#1a1b1d', '#7a4a2a', '#d6352a', '#f0b92a', '#2f8f5b', '#f4f2ec', '#8d7fb0']):
        a, e = Vector((random.uniform(-.18, -.05), random.uniform(-.06, .07), .24)), (Vector((.2, random.uniform(-.045, .045), .336)) if q < 5 else Vector((random.uniform(0, .09), random.uniform(-.08, .08), .24))); h, w = random.uniform(.09, .17) if q < 5 else random.uniform(.05, .13), random.uniform(-.07, .07)
        b.tube([tuple(a.lerp(e, t) + Vector((0, w * math.sin(math.pi * t), h * math.sin(math.pi * t) ** .8))) for t in [i / 9 for i in range(10)]], .0032, mat(c, .5), 4)

PADS = 24
def belt_at(u):
    """Place and direction of the track at `u` (0-1) around its two end wheels; the same rule as in src/building/acts/tri.ts."""
    half, r, top = .2, .088, .1; L = 4 * half + 2 * math.pi * r; s = (u % 1) * L
    if s < 2 * half: return (-half + s, top - r), -math.pi / 2
    s -= 2 * half
    if s < math.pi * r: a = -math.pi / 2 + s / r; return (half + r * math.cos(a), top + r * math.sin(a)), a
    s -= math.pi * r
    if s < 2 * half: return (half - s, top + r), math.pi / 2
    a = math.pi / 2 + (s - 2 * half) / r; return (-half + r * math.cos(a), top + r * math.sin(a)), a
def water(M):
    """The upper half of the water: a grid, so that waves can run through it."""
    M.at('water', (.82, 1.3, .38), bake=False); nx, ny = 26, 8; w, d, low = 1.04, .88, -.2
    def f(bm):
        g = [[bm.verts.new((-w / 2 + w * i / nx, -d / 2 + d * j / ny, 0)) for i in range(nx + 1)] for j in range(ny + 1)]
        for a, b in zip(g, g[1:]):
            for i in range(nx): bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        b = [bm.verts.new((-w / 2 + w * i / nx, -d / 2, low)) for i in range(nx + 1)]; t = [bm.verts.new((v.co.x, v.co.y, 0)) for v in g[0]]
        for i in range(nx): bm.faces.new((b[i], b[i + 1], t[i + 1], t[i]))
    M._bm(f, mat('#2c9a97', .04), Matrix.Translation((.82, 1.3, .38)), smooth=180)
def tri(S, M):
    shell(S, plaster('#d9793f'), concrete('#b7aa9c'), strip=0); p = ply()
    S.poly([(-1.6, 0), (-.72, 0), (-.72, .5), (-.95, .5)], .8, p, Matrix.Translation((0, .9, 0))); S.box((-.22, 1.3, .47), (1.0, .56, .05), p)
    for x in (-.55, .1): S.box((x, 1.3, .22), (.06, .4, .44), p)
    M.at('glass', (0, 0, 0), bake=False, glass=True); M.box((.82, .84, .28), (1.1, .02, .56), mat('#dff3f0', .05)); S.box((.82, 1.76, .28), (1.1, .03, .56), W1())
    for x in (.28, 1.36): S.box((x, 1.3, .28), (.035, .95, .56), W1())
    S.box((.82, 1.3, .1), (1.04, .88, .16), mat('#1f7a78', .2), bevel=0); water(M); S.box((.82, 1.3, .02), (1.2, 1.04, .04), p)
    # the four stages, numbered
    for n, (x, y, z) in enumerate(((-.84, .885, .3), (-.22, 1.012, .47), (.82, .815, .1), (1.14, 2.09, .7))): S.cyl((x, y, z), .062, .012, W1(), rot=(math.pi / 2, 0, 0), seg=28); label(S, str(n + 1), .09, K1(), (x, y - .008, z - .032))
    # pegboard, with the rosette for second place
    S.box((-.55, 2.57, 1.45), (1.7, .03, .95), tmat('plywood', 1.2, '#efe2c8'))
    for i in range(16):
        for j in range(8): S.box((-1.3 + i * .1, 2.553, 1.08 + j * .1), (.014, .004, .014), K1(), bevel=0)
    prop(S, 'Drill_01', (-1.1, 2.5, 1.35), scale=1.5, faces=1500)
    prop(S, 'pliers', (-.68, 2.53, 1.5), scale=1.7, faces=600); prop(S, 'screwdriver', (-.5, 2.53, 1.46), scale=1.7, faces=400); prop(S, 'adjustable_wrench', (-.3, 2.53, 1.36), scale=1.5, faces=700)
    sv = mat('#c9ccd0', .3, .8); gr = mat('#2f6b4f', .6); rx, rz = .06, 1.56
    for s in (-1, 1): S.poly([(-.035, 0), (.035, 0), (.035, -.27), (0, -.235), (-.035, -.27)], .006, gr, Matrix.Translation((rx + s * .04, 2.535, rz - .05)) @ Euler((0, -s * .18, 0)))
    S.cyl((rx, 2.525, rz), .125, .016, gr, rot=(math.pi / 2, 0, 0), seg=16); S.cyl((rx, 2.513, rz), .09, .012, sv, rot=(math.pi / 2, 0, 0), seg=32); label(S, '2nd', .085, K1(), (rx, 2.505, rz - .03))
    S.cyl((1.14, 2.12, 1.25), .4, .2, W1(), rot=(math.pi / 2, 0, -.4), seg=64); S.cyl((1.099, 2.024, 1.25), .355, .012, K1(), rot=(math.pi / 2, 0, -.4), seg=64); S.box((1.14, 2.14, .43), (.08, .08, .86), W1()); S.cyl((1.14, 2.14, .02), .24, .04, W1(), seg=48)
    M.at('fan', (1.085, 1.985, 1.25), yaw=-.4)
    for k in range(5): a = k * 2 * math.pi / 5; v = Euler((0, 0, -.4)) @ Vector((.18 * math.cos(a), -.0, .18 * math.sin(a))); M.box((1.085 + v.x, 1.985 + v.y, 1.25 + v.z), (.29, .01, .1), mat('#e9e6df', .35), rot=(.5, -a, -.4), bevel=.004)
    M.ball((1.085, 1.97, 1.25), .05, W1()); prop(S, 'caged_hanging_light', (-.35, 1.3, 2.52), scale=.95, faces=2400); S.rod((-.86, 1.3, 1.803), (.16, 1.3, 1.803), .02, glow(60), 12)
    # tracks, purple side plates, foam floats, paddles
    M.at('bot', (-.3, 1.3, .5), bake=False, shade=[(x, .16, z, .2) for x in (-.24, .24) for z in (-.23, .23)]); b = Group('robot'); b.size = M.size; b.node = 'bot'; b.M = M.M @ Matrix.Translation((-.3, 1.3, .5)) @ Matrix.Scale(1.55, 4)
    pur, rub, foam = mat('#7c2a6b', .4), mat('#202124', .85), tmat('white_plaster_02', .4, '#fbfaf6', rough=1.1, bump=1.6)
    wood_ = lambda: mat('#b98a4e', .6); b.box((-.08, 0, .385), (.3, .2, .055), foam, bevel=.012); b.box((-.1, 0, .385), (.15, .36, .05), foam, bevel=.012)
    for y in (-.085, .085): b.box((.03, y, .2), (.3, .014, .24), pur, bevel=.004)
    for x in (-.12, 0, .12): b.rod((x, -.085, .2), (x, .085, .2), .008, BR(), 8)
    b.box((-.1, 0, .27), (.09, .13, .17), K1(), bevel=.01); b.box((.09, 0, .235), (.07, .1, .05), mat('#1c7a4c', .4), bevel=.003)
    b.tube([(-.06, -.05, .33), (.03, -.1, .4), (.13, -.1, .38), (.14, -.05, .27)], .005, mat('#d6352a', .5), 5); b.tube([(-.02, .05, .32), (.04, .08, .37), (.11, .05, .26)], .004, mat('#f0b92a', .5), 5)
    for y in (-.15, .15):
        for x in (-.2, 0, .2):
            b.cyl((x, y, .1), .062, .07, W1(), rot=(math.pi / 2, 0, 0), seg=24); s = 1 if y > 0 else -1; b.cyl((x, y + s * .036, .1), .02, .006, K1(), rot=(math.pi / 2, 0, 0), seg=12)
        b.box((-.1, y * 1.5, .17), (.22, .08, .085), foam, bevel=.012); b.rod((-.24, y * 1.55, .19), (.1, y * 1.55, .19), .007, wood_(), 8)
    M.objs += b.objs
    # the parts that turn have their own places: the act puts them on the robot
    c = Group('track'); c.size = M.size; c.node = 'track'; c.M = b.M; M.at('track', (-.3, 1.3, .5), bake=False)
    for y in (-.15, .15):
        for i in range(PADS): (x, z), a = belt_at(i / PADS); c.box((x, y, z), (.024, .09, .04), rub, rot=(0, -a, 0), bevel=0)
    p = Group('paddle'); p.size = M.size; p.node = 'paddle'; p.M = b.M; M.at('paddle', (-.3 + .2 * 1.55, 1.3, .5 + .1 * 1.55), bake=False)
    for y in (-.225, .225):
        for k in range(6): p.box((.2 + .075 * math.cos(k * math.pi / 3), y, .1 + .075 * math.sin(k * math.pi / 3)), (.09, .05, .012), W1(), rot=(0, -k * math.pi / 3, 0), bevel=0)
    M.objs += c.objs + p.objs

# ---------------------------------------------------------------- the roof, behind the sign with the name
ROOF = (16.0, 2.6, 1.0)                     # width, height, scale; x = -8 .. 1.6 is behind the sign, right of it nothing is higher than half a metre
def roof(S, M):
    S.box((0, 1.3, -.04), (16, 2.6, .08), tmat('concrete_floor_02', 2.4, '#b4aea4', rough=1), bevel=0)
    for i in range(7): S.box((-4.55 + i * .74, .9, .012), (.72, 1.5, .024), tmat('plywood', 1.2, '#a9794a', rough=1), bevel=.006)
    S.box((0, 2.56, .07), (16, .08, .14), W1(), bevel=.01)
    # the way up: a small stair house with its own lamp
    hut, tr = plaster('#d98f6c'), W1(); x = -6.75
    S.poly([(-.9, 0), (.9, 0), (.9, 2.05), (-.9, 2.3)], 1.3, hut, Matrix.Translation((x, 1.6, 0)))
    S.box((x, 1.6, 2.215), (2.02, 1.56, .07), K1(), rot=(0, .138, 0), bevel=.01)
    S.box((x - .1, .93, .96), (.94, .05, 1.92), tr); S.box((x - .1, .905, .93), (.8, .03, 1.82), plaster('#2f6f63')); S.box((x - .1, .885, 1.42), (.42, .02, .46), glow(5, '#ffcf8f', 2.5), bevel=0)
    for d in (0, .23, -.23): S.box((x - .1 + d, .872, 1.42), (.025 if d == 0 else .03, .014, .5), K1(), bevel=0)
    S.ball((x + .22, .87, .92), .03, BR(), seg=14); S.box((x - .1, .72, .03), (1.0, .4, .06), concrete())
    S.cyl((x + .66, .9, 1.78), .035, .06, K1(), rot=(math.pi / 2, 0, 0), seg=16); S.ball((x + .66, .83, 1.74), .075, glow(40), seg=16); lathe(S, (x + .66, .83, 1.76), [(.03, .09), (.09, .05), (.13, .0)], K1(), seg=24)
    # water tank on legs
    x, y = -4.75, 1.7; wood = tmat('plywood', 1.0, '#8f5f3a', rough=1.)
    for dx in (-.42, .42):
        for dy in (-.42, .42): S.box((x + dx, y + dy, .55), (.07, .07, 1.1), K1(), bevel=0)
    for dx in (-.42, .42): S.rod((x + dx, y - .42, .15), (x + dx, y + .42, 1.0), .014, K1(), 6)
    for a, b in ((-.42, .42), (.42, -.42)): S.rod((x + a, y - .42, .15), (x + b, y - .42, 1.0), .014, K1(), 6)
    S.box((x, y, 1.12), (1.14, 1.14, .07), K1(), bevel=0); n = 22
    for i in range(n): a = 2 * math.pi * i / n; S.box((x + .52 * math.cos(a), y + .52 * math.sin(a), 1.6), (.03, .146, .9), wood, rot=(0, 0, a), bevel=0)
    for z in (1.28, 1.6, 1.92): S.ring((x, y, z), .538, .011, K1(), n=22)
    S.cyl((x, y, 2.17), .64, .26, tmat('metal_plate', 1.2, '#59686a', rough=1), r2=.03, seg=28); S.tube([(x + .3, y, 1.1), (x + .3, y, .5), (x + .3, y - .1, .14), (x + .9, y - .1, .1), (x + 1.4, y - .1, .1)], .022, K1(), seg=6)
    # machines
    prop(S, 'exterior_aircon_unit', (-2.65, 1.95, .14), scale=1.0, faces=2400)
    for a in (-3.15, -2.15): S.box((a, 1.93, .07), (.86, .44, .14), concrete('#8f8b83'))
    # a place to sit in the evening
    prop(S, 'outdoor_table_chair_set_01', (.2, 1.35, 0), yaw=math.pi / 2, scale=1.0, faces=3600)
    # light bulbs from the stair house over the tank to a post
    P = [(-5.85, 1.1, 2.16), (-3.9, 1.0, 2.4), (-1.4, 1.0, 2.3), (1.45, 1.0, 2.12)]; S.cyl((1.45, 1.0, 1.06), .024, 2.12, K1(), seg=12); S.cyl((-1.4, 1.0, 1.15), .024, 2.3, K1(), seg=12); S.cyl((-3.9, 1.0, 1.2), .024, 2.4, K1(), seg=12)
    for a, b, n, sag in ((P[0], P[1], 3, .16), (P[1], P[2], 6, .3), (P[2], P[3], 6, .3)):
        f = lambda t: Vector(a).lerp(Vector(b), t) - Vector((0, 0, sag * 4 * t * (1 - t))); S.tube([f(i / 14) for i in range(15)], .007, K1(), seg=5)
        for i in range(n): p = f((i + .5) / n); S.cyl(p - Vector((0, 0, .035)), .015, .05, K1(), seg=8); S.ball(p - Vector((0, 0, .092)), .042, glow(70), seg=10)
    # low troughs with clipped bushes, and path lights between them
    rust, leaf = mat('#94502f', .75), tmat('forest_floor', .5, '#5f8a3c', rough=1.)
    def bush(x, y, z, r, h, seed):
        random.seed(seed); k = [random.uniform(0, 6.28) for _ in range(6)]
        def f(bm):
            bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
            for v in bm.verts: c = v.co; n = 1 + .07 * math.sin(9 * c.x + k[0]) * math.sin(8 * c.y + k[1]) + .06 * math.sin(13 * c.z + k[2]) * math.sin(11 * c.x + k[3]) + random.uniform(-.035, .035); v.co = Vector((c.x * r * n, c.y * r * .8 * n, c.z * h * n))
        S._bm(f, leaf, Matrix.Translation((x, y, z)), smooth=180)
    for x, sizes in ((4.55, (.19, .15, .2)), (6.75, (.16, .21, .15))):
        S.box((x, 2.0, .11), (1.5, .36, .22), rust); S.box((x, 2.0, .216), (1.42, .28, .02), tmat('forest_floor', .8, '#4a3a28', rough=1), bevel=0)
        for i, r in enumerate(sizes): bush(x + (i - 1) * .46, 2.0, .25 + r * .3, r * 1.12, r * .86, i + int(x * 10))
    for x, y in ((3.72, .5), (5.65, 1.95), (7.7, 1.95)): S.cyl((x, y, .13), .02, .26, K1(), seg=10); S.cyl((x, y, .3), .06, .05, glow(30), seg=16); S.cyl((x, y, .335), .085, .02, K1(), seg=20)
    # one robot has climbed up to look at the view; the place on its left stays free
    q = pose('g1', {'left_hip_pitch': -1.5, 'right_hip_pitch': -1.5, 'left_hip_roll': .1, 'right_hip_roll': -.1, 'left_knee': 1.45, 'right_knee': 1.3, 'left_ankle_pitch': .35, 'right_ankle_pitch': .3, 'waist_pitch': .1,
                    'left_shoulder_pitch': .2, 'right_shoulder_pitch': .2, 'left_shoulder_roll': .31, 'right_shoulder_roll': -.31, 'left_elbow': .45, 'right_elbow': .45}); q[2] = .178
    robot(M, 'g1', q, (3.05, .31, 0), -math.pi / 2, 1.2)

FN = dict(drl=drl, astar=astar, han=han, open=open_, vla=vla, catch=catch, avoid=avoid, safe=safe, stomp=stomp, sata=sata, egg=egg, shot=shot, court=court, clean=clean, tri=tri)
SIZE['guide'] = (1.3, 1.5, 1.0)              # the figure beside the name; it sits .46 m above the bottom of its window
def guide(S, M):
    """The owner as a toy figure, sitting on the edge of the roof."""
    S.box((0, .3, -.2), (.05, .05, .05), concrete())     # every set needs one fixed part; this one is below the window
    # the roof and the lit windows under it: they give light, but are not part of the set
    for loc, size, rot, m in (((0, 3, -.3), 12, 0, concrete()), ((0, -1.4, -.1), 1.4, -.9, glow(9, WARM))):
        bpy.ops.mesh.primitive_plane_add(size=size, location=loc, rotation=(rot, 0, 0)); bpy.context.object.data.materials.append(m)
    sit = {'left_hip_pitch': -1.5, 'right_hip_pitch': -1.5, 'left_hip_roll': 0.1, 'right_hip_roll': -0.06, 'left_knee': 1.4, 'right_knee': 1.22, 'left_ankle': 0.1, 'right_ankle': 0.2, 'waist_pitch': 0.06, 'left_shoulder_pitch': -0.369, 'left_shoulder_roll': -0.298, 'left_shoulder_yaw': 0.644, 'left_elbow': 1.137, 'left_forearm': 0.491, 'left_wrist': -0.227, 'right_shoulder_pitch': -0.338, 'right_shoulder_roll': 0.319, 'right_shoulder_yaw': -0.669, 'right_elbow': 1.186, 'right_forearm': -0.518, 'right_wrist': -0.26, 'left_fingers': 0.12, 'right_fingers': 0.12, 'left_tips': 0.3, 'right_tips': 0.3, 'left_thumb': 0.1, 'right_thumb': 0.1}     # sitpose.py
    figure(M, figure_pose(sit, (0, 0, .127)), (0, .3, .46))
FN['guide'] = guide
