# 護鎖刃龍全身：沿用 head.py 的頭部與造型工具，加上身體、翼臂、鎖刃、後腿、尾巴
# 執行：blender -b -P body.py -- <預覽圖資料夾> <輸出的 js 檔>
import base64, json, math, os, random, struct, sys
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = sys.argv[sys.argv.index('--') + 1:]
OUT, JS = ARGS[0], ARGS[1]

# ---------- 先生成頭部（低面數），不跑它的算圖段落 ----------
G = {'LOW': True, '__file__': os.path.join(HERE, 'head.py')}
src = open(G['__file__'], encoding='utf-8').read()
exec(compile(src[:src.index('# ---------- 打光與算圖')], 'head.py', 'exec'), G)
scene = bpy.context.scene
lin, mix, catmull, noise = G['lin'], G['mix'], G['catmull'], G['noise']
plate, lock, blade, make_obj = G['plate'], G['lock'], G['blade'], G['make_obj']
S_V, S_F, S_C, L_V, L_F, L_C = (G[k] for k in ('S_V', 'S_F', 'S_C', 'L_V', 'L_F', 'L_C'))
random.seed(11)

# 頭部移到脖子前端（遊戲座標 = Blender 的 (x, z, -y)）
bpy.context.view_layer.update()
HEAD_M = Matrix.Translation((0, -4.55, 4.05)) @ Matrix.Scale(0.95, 4)
for o in scene.objects:
    if o.type == 'MESH':
        o.matrix_world = HEAD_M @ o.matrix_world
        o['part'] = 'head'
for lst in (S_V, S_F, S_C, L_V, L_F, L_C):
    lst.clear()


def flush(part):
    """把累積的甲片與毛束做成物件，並標上屬於哪個部位"""
    if S_V:
        make_obj('scales', S_V, S_F, S_C, G['MAT_SCALE'])['part'] = part
    if L_V:
        make_obj('locks', L_V, L_F, L_C, G['MAT_SCALE'])['part'] = part
    for lst in (S_V, S_F, S_C, L_V, L_F, L_C):
        lst.clear()
    for o in scene.objects:
        if o.type == 'MESH' and 'part' not in o:
            o['part'] = part


# ---------- 管狀體：軀幹、四肢、尾巴共用 ----------
class Tube:
    def __init__(self, pts, radii):
        self.pts, self.radii = pts, radii
        self.length = sum((Vector(catmull(pts, (i + 1) / 40)) - Vector(catmull(pts, i / 40))).length for i in range(40))

    def frame(self, s):
        c = Vector(catmull(self.pts, s))
        t = (Vector(catmull(self.pts, min(s + 0.01, 1))) - Vector(catmull(self.pts, max(s - 0.01, 0)))).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((0, -1, 0))
        n1 = (up - t * up.dot(t)).normalized()
        return c, t, n1, t.cross(n1)

    def point(self, s, th, grow=1.0):
        c, t, n1, n2 = self.frame(s)
        rw, rh = catmull(self.radii, s)
        off = n1 * math.cos(th) * rh + n2 * math.sin(th) * rw
        normal = (n1 * math.cos(th) / rh + n2 * math.sin(th) / rw).normalized()
        return c + off * grow, normal, t

    def skin(self, ns=18, nt=14, base='141823', light='3a4254'):
        verts, cols, faces = [], [], []
        b, l = lin(base), lin(light)
        for i in range(ns + 1):
            for j in range(nt):
                p, n, _ = self.point(i / ns, j / nt * math.tau)
                r = noise.noise(p * 1.7)
                verts.append(p + n * r * 0.1)
                cols.append(mix(b, l, 0.45 + r))
        for i in range(ns):
            for j in range(nt):
                a, c = i * nt + j, i * nt + (j + 1) % nt
                faces.append((a, c, c + nt, a + nt))
        faces.append(tuple(range(nt))[::-1])
        faces.append(tuple(ns * nt + j for j in range(nt)))
        make_obj('skin', verts, faces, cols, G['MAT_SKIN'], smooth=True)

    def scales(self, L, W, lift=0.12, tone=1.0, th_max=math.pi, s0=0.0, s1=1.0, flow=1):
        rows = max(2, int(self.length * (s1 - s0) / (L * 0.5)))
        for r in range(rows):
            s = s0 + (s1 - s0) * (r + 0.3) / rows
            rw, rh = catmull(self.radii, s)
            per = math.pi * (rw + rh) * th_max / math.pi
            cnt = max(4, int(per / (W * 0.72)))
            for j in range(cnt):
                th = -th_max + 2 * th_max * (j + 0.5 * (r % 2) + 0.25) / cnt
                p, n, t = self.point(s, th)
                size = random.uniform(0.8, 1.3)
                plate(p, n, t * flow, L * size, W * random.uniform(0.85, 1.2), lift + random.uniform(-0.04, 0.1),
                      tone * random.uniform(0.75, 1.2))

    def fur(self, count, length, width, th0, th1, s0=0.0, s1=1.0, drop=1.0, trail=0.45, flare=0.2, tone=1.0):
        for _ in range(count):
            s = random.uniform(s0, s1)
            th = random.uniform(th0, th1) * random.choice((-1, 1))
            p, n, t = self.point(s, th)
            ln = length * random.uniform(0.7, 1.35)
            out = Vector((n.x, n.y, 0)) * flare
            jit = lambda: Vector((random.uniform(-0.1, 0.1), random.uniform(-0.1, 0.1), 0))
            pts = [p - n * 0.05,
                   p + (n * 0.25 + out + t * trail * 0.4 + Vector((0, 0, -0.25 * drop))) * ln + jit(),
                   p + (n * 0.3 + out + t * trail * 0.75 + Vector((0, 0, -0.65 * drop))) * ln + jit(),
                   p + (n * 0.2 + out + t * trail + Vector((0, 0, -1.05 * drop))) * ln + jit()]
            for q in pts[1:]:
                q.z = max(q.z, 0.08)
            lock(pts, width * random.uniform(0.8, 1.3), tone * random.uniform(0.8, 1.15))


# ---------- 岩石狀硬甲 ----------
def rock(base, direction, length, radius, tone=1.0, dark='1c2232', light='9aa6bd'):
    axis = direction.normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    k, n = len(S_V), 6
    d, l = lin(dark) * tone, lin(light) * tone
    for i, (h, r) in enumerate([(-0.1, 0.8), (0.3, 1.0), (0.68, 0.6)]):
        for j in range(n):
            a = j / n * math.tau + i * 0.4
            rr = radius * r * random.uniform(0.7, 1.25)
            S_V.append(base + axis * (h * length) + (u * math.cos(a) + v * math.sin(a) * 0.7) * rr)
            S_C.append(mix(d, l, i / 2.4) * random.uniform(0.7, 1.25))
    S_V.append(base + axis * length + u * random.uniform(-0.3, 0.3) * radius)
    S_C.append(l)
    for i in range(2):
        for j in range(n):
            a, b = k + i * n + j, k + i * n + (j + 1) % n
            S_F.append((a, b, b + n, a + n))
    for j in range(n):
        S_F.append((k + 2 * n + j, k + 2 * n + (j + 1) % n, len(S_V) - 1))


def claw(base, direction, length, radius):
    d = direction.normalized()
    blade('claw', [tuple(base), tuple(base + d * length * 0.55 + Vector((0, 0, length * 0.16))),
                   tuple(base + d * length + Vector((0, 0, -length * 0.3)))],
          radius, radius * 0.7, (1, 0, 0), lin('6a7186'), lin('0e0c14'), seg=30, ring=18)


# ---------- 鎖刃零件 ----------
def arrowhead(center, forward, length, width, thick, roll):
    """帶倒鉤的寬刃片：尖端朝鏈尾，上下各有一道脊"""
    t = forward.normalized()
    up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
    n = (up - t * up.dot(t)).normalized()
    w = t.cross(n)
    w, n = w * math.cos(roll) + n * math.sin(roll), n * math.cos(roll) - w * math.sin(roll)
    outline = [(0.66, 0.0), (0.36, 0.27), (0.02, 0.44), (-0.26, 0.42), (-0.6, 0.56), (-0.42, 0.2),
               (-0.52, 0.0), (-0.42, -0.2), (-0.6, -0.56), (-0.26, -0.42), (0.02, -0.44), (0.36, -0.27)]
    dark, edge = lin('0a0d15'), lin('596278')
    k, m = len(S_V), len(outline)
    for u, v in outline:
        S_V.append(center + t * u * length + w * v * width)
        S_C.append(edge * random.uniform(0.6, 1.15))
    for h, col in ((thick, lin('252b3b')), (-thick, dark)):
        S_V.append(center + t * 0.02 * length + n * h)
        S_C.append(col)
    for j in range(m):
        a, b = k + j, k + (j + 1) % m
        S_F.append((a, b, k + m))
        S_F.append((b, a, k + m + 1))


def cord(pts, radius, seg=30, ring=6):
    verts, cols, faces = [], [], []
    for i in range(seg + 1):
        c = Vector(catmull(pts, i / seg))
        t = (Vector(catmull(pts, min(i / seg + 0.01, 1))) - Vector(catmull(pts, max(i / seg - 0.01, 0)))).normalized()
        a = t.orthogonal().normalized()
        b = t.cross(a)
        for j in range(ring):
            ang = j / ring * math.tau
            verts.append(c + (a * math.cos(ang) + b * math.sin(ang)) * radius)
            cols.append(lin('222838'))
    for i in range(seg):
        for j in range(ring):
            x, y = i * ring + j, i * ring + (j + 1) % ring
            faces.append((x, y, y + ring, x + ring))
    make_obj('cord', verts, faces, cols, G['MAT_SKIN'], smooth=True)


# ---------- 軀幹與脖子 ----------
torso = Tube([(0, -2.6, 3.85), (0, -1.5, 3.7), (0, -0.2, 3.55), (0, 1.1, 3.1), (0, 2.3, 2.95), (0, 3.6, 2.7)],
             [(0.95, 0.95), (1.85, 1.6), (1.8, 1.55), (1.2, 1.15), (1.35, 1.1), (0.7, 0.7)])
torso.skin(24, 20)
torso.scales(1.05, 0.55, 0.14)
torso.fur(70, 1.25, 0.2, 1.5, 2.9, 0.0, 0.75, drop=0.9, trail=0.55)
torso.fur(46, 1.3, 0.2, 0.0, 0.9, 0.0, 0.5, drop=0.25, trail=1.1, flare=0.1, tone=0.95)
for i in range(15):  # 背脊的岩刺
    s = 0.04 + i / 15 * 0.93
    p, n, t = torso.point(s, 0.0)
    size = 0.55 + 0.85 * math.sin(math.pi * min(1, s * 1.15))
    rock(p, n + t * 0.75, size, size * 0.24, 0.95)
    if i % 2 == 0:
        for side in (-1, 1):
            p2, n2, t2 = torso.point(s + 0.02, side * 0.65)
            rock(p2, n2 + t2 * 0.9, size * 0.7, size * 0.2, 0.85)
neck = Tube([(0, -4.0, 3.95), (0, -3.0, 3.95), (0, -2.0, 3.8)], [(0.8, 0.8), (1.0, 1.0), (1.3, 1.25)])
neck.skin(8, 14)
neck.scales(0.9, 0.46, 0.18)
neck.fur(60, 1.25, 0.18, 1.6, 3.14, drop=1.0, trail=0.5, flare=0.1)
flush('body')

# ---------- 後腿 ----------
for side in (-1, 1):
    m = lambda pts: [(side * x, y, z) for x, y, z in pts]
    thigh = Tube(m([(1.0, 2.2, 3.0), (1.95, 1.6, 2.1), (2.15, 1.25, 1.35)]), [(0.95, 1.05), (0.72, 0.8), (0.48, 0.5)])
    shin = Tube(m([(2.15, 1.3, 1.45), (2.1, 2.4, 1.05), (2.1, 2.6, 0.75), (2.15, 2.1, 0.32)]),
                [(0.5, 0.52), (0.36, 0.36), (0.3, 0.3), (0.38, 0.28)])
    for tube, L, W in ((thigh, 0.75, 0.42), (shin, 0.55, 0.3)):
        tube.skin(10, 12)
        tube.scales(L, W, 0.14)
    thigh.fur(16, 1.0, 0.17, 0.6, 2.4, drop=1.0, trail=0.3)
    for i, x in enumerate((-0.32, 0.0, 0.32)):
        base = Vector((side * (2.15 + x), 1.85, 0.28))
        toe = Tube([(side * 2.15, 2.15, 0.34), (base.x, 1.7, 0.26)], [(0.24, 0.22), (0.15, 0.14)])
        toe.skin(3, 8)
        toe.scales(0.3, 0.18, 0.1)
        claw(Vector((base.x, 1.72, 0.3)), Vector((x * 0.5, -1, 0)), 0.7, 0.11)
flush('body')

# ---------- 尾巴 ----------
TAIL_ROOT = Vector((0, 3.3, 2.75))
tail = Tube([(0, 3.2, 2.75), (0, 5.0, 2.3), (0, 7.0, 1.65), (0, 9.0, 1.25), (0, 10.8, 1.15), (0, 12.2, 1.2)],
            [(0.78, 0.76), (0.62, 0.62), (0.5, 0.5), (0.38, 0.38), (0.26, 0.26), (0.13, 0.13)])
tail.skin(28, 12)
tail.scales(0.8, 0.4, 0.15, th_max=math.pi)
for i in range(14):
    s = 0.03 + i / 14 * 0.9
    p, n, t = tail.point(s, 0.0)
    size = 0.95 * (1 - s) + 0.3
    rock(p, n + t * 0.9, size, size * 0.23, 0.9)
tail.fur(26, 0.8, 0.13, 1.7, 3.0, 0.0, 0.55, drop=0.8, trail=0.7)
tail.fur(20, 0.9, 0.13, 0.4, 2.8, 0.82, 1.0, drop=0.15, trail=1.4, flare=0.35)
for dx, curve in ((-1, 0.75), (0, 0.0), (1, 0.75)):
    blade('tailblade', [(0, 11.7, 1.18), (dx * curve * 0.55, 12.7, 1.3), (dx * curve, 13.6, 1.45 if dx else 1.2),
                        (dx * curve * 0.7, 14.3 if dx else 14.8, 1.75 if dx else 1.1)],
          0.3 if dx == 0 else 0.2, 0.07, (0, 0, 1), lin('78829c'), lin('14111f'), seg=40, ring=20)
flush('tail')

# ---------- 翼臂＋鎖刃 ----------
PIVOT = {'head': Vector((0, -2.6, 4.0))}
for side, part in ((1, 'armL'), (-1, 'armR')):
    random.seed(23 + side)
    m = lambda pts: [(side * x, y, z) for x, y, z in pts]
    PIVOT[part] = Vector((side * 1.7, -1.55, 3.9))
    upper = Tube(m([(1.45, -1.55, 3.85), (3.0, -1.2, 4.35), (4.2, -0.9, 3.95)]), [(0.9, 0.95), (0.78, 0.8), (0.62, 0.64)])
    fore = Tube(m([(4.2, -0.9, 3.95), (4.55, -1.8, 2.55), (4.45, -2.85, 1.25), (4.3, -3.45, 0.62)]),
                [(0.66, 0.68), (0.7, 0.72), (0.58, 0.56), (0.45, 0.4)])
    for tube in (upper, fore):
        tube.skin(14, 14)
        tube.scales(0.72, 0.42, 0.14)
    # 外側的長毛像一面翼
    upper.fur(100, 1.65, 0.14, 0.8, 2.6, drop=1.0, trail=0.5, flare=0.12)
    fore.fur(90, 1.3, 0.12, 1.0, 2.6, 0.0, 0.75, drop=0.85, trail=0.55, flare=0.18)
    # 肩、肘、前臂上的大塊岩甲
    for tube, s, th, size in [(upper, 0.15, 0.2, 1.5), (upper, 0.5, -0.1, 1.9), (upper, 0.75, 0.3, 2.1),
                              (upper, 1.0, 0.0, 2.5), (upper, 0.9, 0.9, 1.7), (fore, 0.18, 0.1, 1.9),
                              (fore, 0.34, 0.8, 1.4), (fore, 0.45, -0.2, 1.3), (fore, 0.62, 0.5, 1.0),
                              (fore, 0.72, -0.4, 0.85), (fore, 0.12, -0.8, 1.2)]:
        p, n, t = tube.point(s, side * th)
        lean = Vector((side * 0.45, 0.6, 0.35))
        rock(p, n + lean, size, size * 0.3)
        rock(p + t * 0.25, n + lean * 1.4 + Vector((0, 0.4, 0)), size * 0.62, size * 0.2, 0.85)
    # 手掌與爪
    hand = Tube(m([(4.3, -3.35, 0.68), (4.25, -3.95, 0.42)]), [(0.55, 0.38), (0.62, 0.3)])
    hand.skin(5, 12)
    hand.scales(0.45, 0.3, 0.12)
    for x, fwd in ((-0.55, 0.8), (-0.18, 1.0), (0.2, 1.0), (0.56, 0.8)):
        base = Vector((side * (4.25 + x * 0.7), -4.05, 0.44))
        finger = Tube([(side * (4.25 + x * 0.35), -3.75, 0.5), (side * (4.25 + x), -4.25 - fwd * 0.2, 0.36)],
                      [(0.24, 0.22), (0.17, 0.15)])
        finger.skin(3, 8)
        finger.scales(0.32, 0.2, 0.14)
        claw(Vector((side * (4.25 + x), -4.25 - fwd * 0.2, 0.42)), Vector((side * x * 0.6, -1, 0)), 0.95 * fwd, 0.14)

    # 鎖刃：一節節帶倒鉤的寬刃片，用兩條筋串起來，末端是一叢大刃
    chain = m([(4.6, -1.9, 2.4), (6.0, -2.0, 1.2), (6.9, -0.7, 0.55), (6.7, 1.0, 0.55), (5.8, 2.1, 1.1),
               (5.8, 3.2, 2.4)])
    flush(part)
    links = 11
    for i in range(links):
        s = (i + 0.35) / links
        c = Vector(catmull(chain, s))
        t = (Vector(catmull(chain, min(s + 0.03, 1))) - Vector(catmull(chain, s - 0.03))).normalized()
        roll = (0.4 if i % 2 else -0.4) * side
        length, width = 1.5 - 0.25 * s, 1.25 - 0.25 * s
        # 十字交疊的兩片，外加左右往外翹的小片
        arrowhead(c, t, length, width, 0.3, roll)
        arrowhead(c, t, length * 0.82, width * 0.8, 0.22, roll + math.pi / 2)
        out = t.orthogonal().normalized()
        out = out * math.cos(i * 1.9) + t.cross(out) * math.sin(i * 1.9)
        for k in (-1, 1):
            d = (t + out * k * 0.8).normalized()
            arrowhead(c + out * k * width * 0.3, d, length * 0.6, width * 0.55, 0.16, roll * k)
    for dx in (-0.16, 0.16):
        cord([(x + dx * side, y, z) for x, y, z in chain], 0.085)
    end = Vector(chain[-1])
    t = (end - Vector(catmull(chain, 0.93))).normalized()
    across = t.orthogonal().normalized()
    other = t.cross(across)
    arrowhead(end + t * 1.0, t, 2.8, 1.8, 0.5, 0.0)
    arrowhead(end + t * 0.8, t, 2.4, 1.5, 0.4, math.pi / 2)
    for ring_i, (count, spread, length, width, ahead) in enumerate([(5, 0.55, 2.1, 1.15, 0.85), (6, 1.25, 1.6, 0.95, 0.35)]):
        for j in range(count):
            a = j / count * math.tau + ring_i * 0.5
            d = (t + (across * math.cos(a) + other * math.sin(a)) * spread).normalized()
            arrowhead(end + t * ahead * 0.4 + d * length * 0.42, d, length, width, 0.3, a)
    flush(part.replace('arm', 'chain'))
    PIVOT[part.replace('arm', 'chain')] = Vector(chain[0])

PIVOT['tail'] = TAIL_ROOT


# ---------- 匯出給遊戲 ----------
def to_game(v):
    return Vector((v.x, v.z, -v.y))


def srgb(c):
    c = max(0.0, min(1.0, c))
    return int(round(255 * (12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055)))


KIND = {'scale': 'flat', 'skin': 'smooth', 'horn': 'smooth', 'tooth': 'smooth', }
bpy.context.view_layer.update()
chunks, open_chunk, total = [], {}, 0


def new_chunk(key):
    c = {'key': key, 'p': [], 'c': [], 'i': [], 'map': {}}
    chunks.append(c)
    open_chunk[key] = c
    return c


for o in scene.objects:
    if o.type != 'MESH':
        continue
    me = o.data
    me.calc_loop_triangles()
    mat = me.materials[0].name
    key = (o['part'], KIND[mat.split('.')[0]])
    attr = me.color_attributes.get('col')
    world = o.matrix_world.copy()
    offset = to_game(PIVOT[o['part']]) if o['part'] in PIVOT else Vector()
    c = open_chunk.get(key) or new_chunk(key)
    for tri in me.loop_triangles:
        if len(c['p']) // 3 > 64000:
            c = new_chunk(key)
        for vi in tri.vertices:
            k = (o.name, vi)
            if k not in c['map']:
                c['map'][k] = len(c['p']) // 3
                p = to_game(world @ me.vertices[vi].co) - offset
                c['p'].extend(int(round(x * 1000)) for x in p)
                col = attr.data[vi].color if attr else (0.008, 0.007, 0.01)
                c['c'].extend(srgb(col[j]) for j in range(3))
            c['i'].append(c['map'][k])
        total += 1


def b64(fmt, data):
    return base64.b64encode(struct.pack('<%d%s' % (len(data), fmt), *data)).decode()


model = {
    'pivot': {k: [round(x, 3) for x in to_game(v)] for k, v in PIVOT.items()},
    'chunks': [{'part': c['key'][0], 'kind': c['key'][1], 'p': b64('h', c['p']), 'c': b64('B', c['c']),
                'i': b64('H', c['i'])} for c in chunks if c['i']],
}
with open(JS, 'w', encoding='utf-8', newline='\n') as f:
    f.write('/* 護鎖刃龍模型資料：由 model/body.py 用 Blender 產生，請勿手改 */\n')
    f.write('window.BOSS_MODEL = ' + json.dumps(model) + ';\n')
print('TRIANGLES', total, 'CHUNKS', len(model['chunks']), 'BYTES', os.path.getsize(JS))

# ---------- 預覽圖 ----------
world = bpy.data.worlds.new('w2')
scene.world = world
world.use_nodes = True
nt = world.node_tree
dim = nt.nodes['Background']
dim.inputs['Color'].default_value = (0.16, 0.16, 0.2, 1)
white = nt.nodes.new('ShaderNodeBackground')
white.inputs['Color'].default_value = (1, 1, 1, 1)
white.inputs['Strength'].default_value = 1.6
ray = nt.nodes.new('ShaderNodeLightPath')
sw = nt.nodes.new('ShaderNodeMixShader')
nt.links.new(ray.outputs['Is Camera Ray'], sw.inputs['Fac'])
nt.links.new(dim.outputs['Background'], sw.inputs[1])
nt.links.new(white.outputs['Background'], sw.inputs[2])
nt.links.new(sw.outputs['Shader'], nt.nodes['World Output'].inputs['Surface'])
for rot, energy, color in [((0.5, -0.7, 0.8), 4.0, (0.95, 0.96, 1.0)), ((-0.9, -0.3, 0.3), 1.6, (0.65, 0.72, 1.0)),
                           ((-0.3, 0.9, 0.6), 3.0, (0.6, 0.45, 1.0))]:
    light = bpy.data.lights.new('sun', 'SUN')
    light.energy, light.color, light.angle = energy, color, 0.15
    lo = bpy.data.objects.new('sun', light)
    lo.rotation_euler = Vector(rot).normalized().to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(lo)
cam = bpy.data.cameras.new('cam')
cam.lens = 70
co = bpy.data.objects.new('cam', cam)
scene.collection.objects.link(co)
scene.camera = co
scene.render.engine = 'CYCLES'
scene.cycles.samples = 40
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1200, 850
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'


def shoot(name, direction, dist, target):
    t = Vector(target)
    co.location = t + Vector(direction).normalized() * dist
    co.rotation_euler = (co.location - t).to_track_quat('Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(OUT, name)
    bpy.ops.render.render(write_still=True)


shoot('body_front34.png', (0.62, -1, 0.42), 34, (0, 0.6, 2.6))
shoot('body_front.png', (0.0, -1, 0.22), 32, (0, -1, 3.0))
shoot('body_top34.png', (0.9, -0.25, 1.1), 42, (0, 3.0, 1.5))
