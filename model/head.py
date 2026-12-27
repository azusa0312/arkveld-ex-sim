# 護鎖刃龍頭部：用 Blender 腳本生成模型與頂點色，並算出預覽圖
# 執行：blender -b -P head.py -- <輸出資料夾>
import bpy, math, random, sys, os
from mathutils import Vector, Matrix, noise

random.seed(7)
LOW = globals().get('LOW', False)  # 遊戲用的低面數版本
OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(__file__)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(hexstr):
    def f(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return Vector([f(int(hexstr[i:i + 2], 16)) for i in (0, 2, 4)])


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return a.lerp(b, t)


def material(name, rough=0.65, metal=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    attr = nt.nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'col'
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*emit, 1)
        bsdf.inputs['Emission Strength'].default_value = strength
        bsdf.inputs['Base Color'].default_value = (*emit, 1)
    else:
        nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    return m


MAT_SKIN = material('skin', 0.8)
MAT_SCALE = material('scale', 0.42, 0.3)
MAT_HORN = material('horn', 0.3, 0.35)
MAT_TOOTH = material('tooth', 0.35)
MAT_GLOW = material('glow', 0.4, emit=(0.32, 0.18, 1.0), strength=2.5)


def make_obj(name, verts, faces, cols, mat, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ca = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    for i, c in enumerate(cols):
        ca.data[i].color = (c[0], c[1], c[2], 1)
    for p in me.polygons:
        p.use_smooth = smooth
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def catmull(pts, t):
    n = len(pts) - 1
    x = max(0.0, min(0.999999, t)) * n
    i = int(x)
    u = x - i
    p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n)]
    return [0.5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u ** 3)
            for a, b, c, d in zip(p0, p1, p2, p3)]


# 斷面：(y, 中心 z, 半寬, 上半高, 下半高)，y 越小越靠吻端
SKULL = [(3.3, -0.35, 1.0, 0.95, 0.9), (2.5, 0.15, 0.82, 0.86, 0.75), (1.7, 0.45, 0.86, 0.9, 0.72),
         (0.95, 0.46, 1.06, 0.92, 0.68), (0.35, 0.36, 1.02, 0.86, 0.6), (-0.25, 0.22, 0.72, 0.72, 0.48),
         (-0.95, 0.04, 0.52, 0.6, 0.36), (-1.6, -0.2, 0.43, 0.54, 0.3), (-2.15, -0.52, 0.36, 0.48, 0.24),
         (-2.52, -0.95, 0.22, 0.3, 0.16), (-2.62, -1.38, 0.02, 0.03, 0.02)]
JAW = [(1.1, -0.38, 0.72, 0.28, 0.42), (0.35, -0.6, 0.66, 0.2, 0.36), (-0.4, -0.78, 0.42, 0.14, 0.26),
       (-1.15, -0.98, 0.3, 0.11, 0.2), (-1.75, -1.2, 0.2, 0.09, 0.15), (-2.05, -1.34, 0.02, 0.02, 0.02)]
JAW = [(y, z - max(0.0, 0.9 - y) * 0.27, w, ht, hb) for y, z, w, ht, hb in JAW]


def surf(prof, s, th):
    """斷面放樣表面點；th=0 為頂端，pi 為底部"""
    y, z, w, ht, hb = catmull(prof, s)
    c, sn = math.cos(th), math.sin(th)
    ex = 2 / 2.5
    x = w * math.copysign(abs(sn) ** ex, sn)
    zz = math.copysign(abs(c) ** ex, c) * (ht if c >= 0 else hb)
    # 頂部中脊與兩條眉脊
    zz += 0.10 * math.exp(-(math.atan2(sn, c) / 0.16) ** 2)
    brow = math.exp(-((abs(math.atan2(sn, c)) - 0.95) / 0.22) ** 2) * math.exp(-((y - 0.05) / 0.45) ** 2)
    x += math.copysign(0.2 * brow, sn)
    zz += 0.14 * brow
    return Vector((x * 1.22, y, z + zz))


def normal_at(prof, s, th):
    e = 0.004
    ds = surf(prof, min(s + e, 1), th) - surf(prof, max(s - e, 0), th)
    dt = surf(prof, s, th + e) - surf(prof, s, th - e)
    n = ds.cross(dt)
    if n.length < 1e-9:
        n = Vector((0, -1, 0))
    n.normalize()
    y, z = catmull(prof, s)[:2]
    if n.dot(surf(prof, s, th) - Vector((0, y, z))) < 0:
        n.negate()
    return n, ds.normalized()


def loft(name, prof, ns, nt, base, light):
    verts, cols, faces = [], [], []
    for i in range(ns + 1):
        s = i / ns
        for j in range(nt):
            th = j / nt * math.tau
            p = surf(prof, s, th)
            n, _ = normal_at(prof, s, th)
            r = noise.fractal(p * 3.4, 1.0, 2.0, 4)
            p = p + n * (0.05 * r if s < 0.93 else 0)
            verts.append(p)
            cols.append(mix(base, light, 0.45 + 0.7 * r))
    for i in range(ns):
        for j in range(nt):
            a, b = i * nt + j, i * nt + (j + 1) % nt
            faces.append((a, a + nt, b + nt, b))
    return make_obj(name, verts, faces, cols, MAT_SKIN, smooth=True)


loft('skull', SKULL, *((36, 24) if LOW else (90, 56)), lin('161a26'), lin('4a5266'))
loft('mouth', [(0.7, -0.4, 0.5, 0.2, 0.2), (0.0, -0.55, 0.42, 0.22, 0.25), (-0.9, -0.68, 0.22, 0.2, 0.22),
               (-1.6, -0.75, 0.04, 0.04, 0.04)], 30, 24, lin('06040a'), lin('1c0a10'))
loft('jaw', JAW, *((20, 16) if LOW else (50, 40)), lin('131723'), lin('3e4558'))

# ---------- 鱗甲：葉片形、表面有縱向溝紋 ----------
S_V, S_F, S_C = [], [], []
ROOT, MID, TIP = lin('0d101a'), lin('424b62'), lin('c3cde0')
US = [-0.12, 0.4, 0.82] if LOW else [-0.12, 0.14, 0.4, 0.66, 0.86]
VS = [-1.0, -0.45, 0.0, 0.45, 1.0] if LOW else [-1.0, -0.66, -0.33, 0.0, 0.33, 0.66, 1.0]
RIDGE = [-0.2, 0.5, 1.0, 0.5, -0.2] if LOW else [-0.2, 0.7, -0.3, 1.0, -0.3, 0.7, -0.2]


def plate(pos, normal, back, L, W, lift, tone, thick=0.13):
    x = back - normal * back.dot(normal)
    if x.length < 1e-6:
        return
    x.normalize()
    x = (x * math.cos(lift) + normal * math.sin(lift)).normalized()
    z = (normal - x * normal.dot(x)).normalized()
    y = z.cross(x)
    k = len(S_V)
    for u in US:
        hw = W * 0.55 * (0.8 + 0.5 * u if u < 0.4 else 1 - ((u - 0.4) / 0.6) ** 1.9)
        c = mix(ROOT, MID, max(u, 0) / 0.55) if u < 0.55 else mix(MID, TIP, (u - 0.55) / 0.4)
        for v, r in zip(VS, RIDGE):
            h = W * (thick * (1 - v * v) * (1 - 0.45 * u) + 0.07 * r * (1 - max(u, 0) * 0.6)) + L * 0.07 * max(u, 0) ** 2
            S_V.append(pos + x * (u * L) + y * (v * hw) + z * h)
            S_C.append(c * tone * (1.0 + 0.45 * r if r > 0 else 0.55))
    n = len(VS)
    for a in range(len(US) - 1):
        for b in range(n - 1):
            q = k + a * n + b
            S_F.append((q, q + n, q + n + 1, q + 1))
    tip = len(S_V)
    S_V.append(pos + x * (L * 1.06) + z * (L * 0.08))
    S_C.append(TIP * tone * 1.15)
    last = k + (len(US) - 1) * n
    for b in range(n - 1):
        S_F.append((last + b, tip, last + b + 1))


def s_at(prof, y):
    return min(range(401), key=lambda j: abs(catmull(prof, j / 400)[0] - y)) / 400


def on(prof, y, th):
    s = s_at(prof, y)
    n, _ = normal_at(prof, s, th)
    return surf(prof, s, th), n


def cover(prof, y_from, y_to, rows, L, W, lift, th_max, tone=1.0):
    for r in range(rows):
        y = y_from + (y_to - y_from) * r / max(rows - 1, 1)
        _, _, w, ht, hb = catmull(prof, s_at(prof, y))
        per = math.pi * (w + (ht + hb) / 2)
        cnt = max(3, int(per * (th_max / math.pi) * 2 / (W * 0.68)))
        for j in range(cnt + 1):
            th = -th_max + 2 * th_max * (j + 0.5 * (r % 2)) / cnt
            if th > th_max:
                continue
            p, nm = on(prof, y + random.uniform(-0.05, 0.05), th)
            back = Vector((0, 1, -0.12 - 0.35 * abs(math.sin(th))))
            plate(p, nm, back, L * random.uniform(0.75, 1.35), W * random.uniform(0.85, 1.2),
                  lift + random.uniform(-0.04, 0.1), tone * random.uniform(0.7, 1.2))


# 嘴邊細鱗、臉部中鱗、後腦大鱗
cover(SKULL, -2.35, -1.25, 9, 0.34, 0.2, 0.05, 2.45, 0.9)
cover(SKULL, -1.15, -0.35, 6, 0.55, 0.28, 0.07, 2.4)
cover(SKULL, -0.25, 0.9, 6, 0.72, 0.42, 0.07, 2.3)
cover(SKULL, 1.1, 3.0, 9, 1.05, 0.56, 0.12, 2.5)
cover(JAW, -1.85, -0.5, 8, 0.32, 0.18, 0.05, math.pi, 0.85)
cover(JAW, -0.4, 0.9, 5, 0.6, 0.3, 0.12, math.pi, 0.9)

# 鼻樑到額頭、眉上往後翹的大甲片
for i, y in enumerate([-1.75, -1.38, -1.0, -0.62, -0.25, 0.15, 0.55, 1.0, 1.5]):
    p, n = on(SKULL, y, 0.0)
    plate(p + n * 0.05, n, Vector((0, 1, 0.0)), 0.62 + min(i, 6) * 0.12, 0.42 + min(i, 6) * 0.06, 0.07 + min(i, 6) * 0.017, 1.25, 0.16)
for side in (-1, 1):
    for y, L, W, lift, th in [(-0.75, 0.8, 0.42, 0.1, 0.75), (-0.42, 1.05, 0.55, 0.2, 0.9), (-0.12, 1.4, 0.7, 0.22, 0.82),
                              (0.3, 1.5, 0.72, 0.2, 0.5), (0.45, 1.4, 0.66, 0.16, 1.3), (0.95, 1.6, 0.75, 0.2, 0.95),
                              (1.45, 1.75, 0.8, 0.22, 0.45), (1.6, 1.6, 0.7, 0.18, 1.4)]:
        p, n = on(SKULL, y, side * th)
        plate(p + n * 0.06, n, Vector((side * 0.14, 1, -0.02)), L, W, lift, 1.15, 0.16)


# ---------- 毛束：臉頰、下巴垂下的長鬃 ----------
L_V, L_F, L_C = [], [], []


LR, LM, LT = lin('4a5062'), lin('b4b8c4'), lin('f2f3f6')


def lock(pts, width, tone, seg=None, ring=None):
    seg, ring = seg or (6 if LOW else 12), ring or (6 if LOW else 8)
    k = len(L_V)
    path = [Vector(catmull(pts, i / seg)) for i in range(seg + 1)]
    for i, p in enumerate(path):
        t = i / seg
        tan = (path[min(i + 1, seg)] - path[max(i - 1, 0)]).normalized()
        out = Vector((p.x, 0, 0.15)) if abs(p.x) > 0.05 else Vector((1, 0, 0))
        nrm = (out - tan * out.dot(tan)).normalized()
        wide = tan.cross(nrm)
        r = width * (1 - t ** 1.6) * (0.75 + 0.5 * math.sin(math.pi * min(t * 1.4, 1))) + 0.004
        for j in range(ring):
            a = j / ring * math.tau
            ridge = math.cos((3 if LOW else 4) * a)
            rr = r * (1 + 0.3 * ridge)
            L_V.append(p + wide * math.cos(a) * rr + nrm * math.sin(a) * rr * 0.34)
            c = mix(LR, LM, t * 2.2) if t < 0.45 else mix(LM, LT, (t - 0.45) * 2.0)
            L_C.append(c * tone * (1.35 if ridge > 0 else 0.6))
    for i in range(seg):
        for j in range(ring):
            a, b = k + i * ring + j, k + i * ring + (j + 1) % ring
            L_F.append((a, b, b + ring, a + ring))


def hang(prof, y, th, length, width, back=0.55, flare=0.18):
    p, n = on(prof, y, th)
    side = 1 if p.x >= 0 else -1
    j = lambda: random.uniform(-0.1, 0.1)
    lock([p - n * 0.03,
          p + Vector((side * flare + j(), back * 0.45, -0.3)) * length,
          p + Vector((side * flare * 1.3 + j(), back * 0.85 + j(), -0.72)) * length,
          p + Vector((side * flare * 0.6 + j(), back * 1.0 + j(), -1.15)) * length],
         width, random.uniform(0.75, 1.2))


for side in (-1, 1):
    for _ in range(46):  # 臉頰到脖子
        y = random.uniform(-0.15, 2.8)
        hang(SKULL, y, side * random.uniform(1.75, 2.75), random.uniform(0.7, 1.35) * (0.8 + 0.25 * min(y, 1.6)),
             random.uniform(0.22, 0.34))
    for _ in range(34):  # 下巴
        y = random.uniform(-0.35, 1.0)
        hang(JAW, y, side * random.uniform(2.1, 3.1), random.uniform(0.7, 1.25) * (1.15 + 0.35 * y), random.uniform(0.15, 0.25),
             back=0.4, flare=0.08)

make_obj('scales', S_V, S_F, S_C, MAT_SCALE)
make_obj('locks', L_V, L_F, L_C, MAT_SCALE)


# ---------- 大彎角與鉤喙：寬扁、有稜紋的刃狀 ----------
def blade(name, pts, wide, thin, face, base, dark, seg=64, ring=28):
    if LOW:
        seg, ring = max(10, seg * 2 // 5), max(10, ring // 2)
    verts, cols, faces = [], [], []
    path = [Vector(catmull(pts, i / seg)) for i in range(seg + 1)]
    face = Vector(face).normalized()
    for i, p in enumerate(path):
        t = i / seg
        tan = (path[min(i + 1, seg)] - path[max(i - 1, 0)]).normalized()
        nrm = (face - tan * face.dot(tan)).normalized()
        w = tan.cross(nrm)
        taper = (1 - t ** 1.7) * (0.8 + 0.35 * math.sin(math.pi * min(t * 1.25, 1)))
        for j in range(ring):
            a = j / ring * math.tau
            groove = math.cos((4 if LOW else 7) * a + 1.5 * math.sin(t * 4))
            rr = 1 + 0.2 * groove + 0.09 * noise.noise(Vector((t * 9, a * 3, wide * 7)))
            verts.append(p + w * (math.cos(a) * (wide * taper + 0.006) * rr) + nrm * (math.sin(a) * (thin * taper + 0.005) * rr))
            streak = 0.7 + 0.6 * abs(noise.noise(Vector((a * 5, t * 2.5, 3.0))))
            cols.append(mix(base, dark, (t - 0.1) / 0.6) * streak * (1.35 if groove > 0.3 else 0.8))
    for i in range(seg):
        for j in range(ring):
            a, b = i * ring + j, i * ring + (j + 1) % ring
            faces.append((a, b, b + ring, a + ring))
    faces.append(tuple(range(ring))[::-1])
    faces.append(tuple(seg * ring + j for j in range(ring)))
    make_obj(name, verts, faces, cols, MAT_HORN)


HB, HD = lin('59607a'), lin('100d1a')
for side in (-1, 1):
    blade('tusk', [(side * x, y, z) for x, y, z in
                   [(0.6, -0.2, 0.08), (1.35, -0.85, -0.25), (1.95, -1.5, -0.85), (2.08, -1.95, -1.65),
                    (1.65, -2.3, -2.3), (0.95, -2.5, -2.5), (0.25, -2.6, -2.25)]],
          0.33, 0.13, (side * 0.15, -1, 0.1), HB, HD, ring=42)
    blade('chin', [(side * x, y, z) for x, y, z in [(0.55, 0.1, -0.7), (0.92, 0.3, -1.05), (0.98, 0.85, -1.2)]],
          0.15, 0.07, (side, 0, 0.2), HB, HD, seg=24)
blade('beak', [(0, -1.55, 0.14), (0, -2.15, 0.08), (0, -2.65, -0.3), (0, -2.85, -0.9), (0, -2.66, -1.45)],
      0.3, 0.23, (1, 0, 0), lin('78829c'), lin('1a1828'), seg=48)


# ---------- 牙齒與眼睛 ----------
def cone(base, tip, r, col, name='tooth', seg=8):
    axis = (tip - base).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    verts = [base + u * math.cos(j / seg * math.tau) * r + v * math.sin(j / seg * math.tau) * r for j in range(seg)]
    verts.append(tip)
    faces = [(j, (j + 1) % seg, seg) for j in range(seg)]
    make_obj(name, verts, faces, [col * 0.55] * seg + [col], MAT_TOOTH)


TC = lin('d8d6d0')


for side in (-1, 1):
    for i in range(10):
        y = 0.0 - i * 0.22
        s = min(range(401), key=lambda j: abs(catmull(SKULL, j / 400)[0] - y)) / 400
        a = surf(SKULL, s, side * 2.55)
        length = (0.52 if i in (4, 7) else 0.27) * random.uniform(0.85, 1.15)
        cone(a + Vector((side * 0.03, 0, 0.02)), a + Vector((side * 0.09, 0.06, -length)), 0.07, TC)
    for i in range(8):
        y = -0.15 - i * 0.22
        s = min(range(401), key=lambda j: abs(catmull(JAW, j / 400)[0] - y)) / 400
        a = surf(JAW, s, side * 0.7)
        cone(a, a + Vector((side * 0.05, 0.03, (0.38 if i == 6 else 0.22) * random.uniform(0.8, 1.3))), 0.055, TC)

tris = sum(len(p.vertices) - 2 for o in scene.objects if o.type == 'MESH' for p in o.data.polygons)
print('TRIANGLES', tris)

# ---------- 打光與算圖 ----------
world = bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
nt = world.node_tree
dim = nt.nodes['Background']
dim.inputs['Color'].default_value = (0.09, 0.09, 0.12, 1)
white = nt.nodes.new('ShaderNodeBackground')
white.inputs['Color'].default_value = (1, 1, 1, 1)
white.inputs['Strength'].default_value = 1.6
ray = nt.nodes.new('ShaderNodeLightPath')
sw = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(ray.outputs['Is Camera Ray'], sw.inputs['Fac'])
nt.links.new(dim.outputs['Background'], sw.inputs[1])
nt.links.new(white.outputs['Background'], sw.inputs[2])
nt.links.new(sw.outputs['Shader'], nt.nodes['World Output'].inputs['Surface'])


def sun(rot, energy, color):
    l = bpy.data.lights.new('sun', 'SUN')
    l.energy, l.color, l.angle = energy, color, 0.15
    o = bpy.data.objects.new('sun', l)
    o.rotation_euler = Vector(rot).normalized().to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(o)


sun((0.6, -0.7, 0.9), 4.2, (0.95, 0.96, 1.0))
sun((-0.9, -0.3, 0.2), 1.2, (0.65, 0.72, 1.0))
sun((-0.3, 0.9, 0.5), 3.0, (0.6, 0.45, 1.0))

cam = bpy.data.cameras.new('cam')
cam.lens = 65
co = bpy.data.objects.new('cam', cam)
scene.collection.objects.link(co)
scene.camera = co
scene.render.engine = 'CYCLES'
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1000, 800
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'


def shoot(name, pos, target):
    co.location = pos
    co.rotation_euler = (Vector(pos) - Vector(target)).to_track_quat('Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)


shoot('head_front34.png', (7.2, -12.2, 1.2), (0, -0.2, -0.55))
shoot('head_side.png', (15.5, -0.1, 0.2), (0, 0.1, -0.55))

