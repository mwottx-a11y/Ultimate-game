# Wild Chorus creature art. Builds every species in tools/blender/species.json as a faceted low-poly model and renders
# it to art/creatures/<species>.png, which the game uses in place of the drawn sprite (see art/creatures/README.md).
#
#   blender -b -P tools/blender/creatures.py -- all            every species
#   blender -b -P tools/blender/creatures.py -- cindkit rivet  some of them
#   blender -b -P tools/blender/creatures.py -- anim all       every species' frames of movement (art/anim/, see pose())
#
# or, inside a running Blender:  import creatures; creatures.render(['cindkit'])
#
# The look follows the game's: nothing is round (every mass is a cut stone with flat faces), one lamp up and to the
# left, hard shadows from parts in front onto parts behind, one thin dark outline. A model is put together from a few
# kinds of solid (see ico, octa, cone, tube, box, fan) by the body plan the species names, coloured by its three
# colours and dressed by its `look`. Everything random is seeded by the species, so a render is repeatable.
import bpy, bmesh, json, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'art', 'creatures')
COLL = 'WildChorus'
TALL = 288            # pixels: the most the game uses (16 to the art unit, 18 units)
SS = 2                # rendered this many times finer, then averaged down
YAW = 20              # degrees the creature is turned towards the right of the picture
V = Vector


# ---------------------------------------------------------------- colour
def hexrgb(h):
    h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
def lin1(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def lin(c): return tuple(lin1(x) for x in c)
def mix(a, b, t): return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
def mul(a, k): return tuple(min(1, x * k) for x in a)
WHITE, BLACK, INK = (1, 1, 1), (0, 0, 0), hexrgb('#14101f')


# ---------------------------------------------------------------- scene
class Ctx:
    """What one creature is being built from: its species, its palette, its random stream and its parts."""
    def __init__(self, sp):
        self.sp, self.L, self.r = sp, sp.get('look') or {}, random.Random(sp['seed'])
        self.c1, self.c2, self.c3 = (hexrgb(c) for c in sp['col'])
        self.elem, self.mats, self.parts, self.fly = sp['elem'], {}, [], bool((sp.get('look') or {}).get('fly'))
        self.g = None     # the group parts are being added to (see GROUP); None lets a part's name decide
        coll = bpy.data.collections.get(COLL)
        if not coll: coll = bpy.data.collections.new(COLL); bpy.context.scene.collection.children.link(coll)
        self.coll = coll

    # one material per (colour, finish); finish is what the element or the part asks for
    def mat(self, rgb, kind='body', emit=0.0):
        key = (tuple(round(x, 3) for x in rgb), kind, emit)
        if key in self.mats: return self.mats[key]
        m = bpy.data.materials.new('wc_' + kind)
        try: m.use_nodes = True
        except Exception: pass
        nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        rough, metal, spec, coat, grad = 0.62, 0.0, 0.4, 0.0, True
        if kind == 'body':
            if self.elem == 'steel': rough, metal, spec = 0.4, 0.5, 0.6; rgb = mix(rgb, WHITE, 0.08)
            elif self.elem == 'frost': rough, spec, coat = 0.3, 0.7, 0.4
            elif self.elem == 'void': rough, spec = 0.42, 0.6
            elif self.elem == 'arcane': rough, spec = 0.4, 0.55
        elif kind == 'soft': rough, spec = 0.85, 0.15                      # fur, leaf, cloth
        elif kind == 'metal': rough, metal, spec = 0.3, 0.9, 0.6
        elif kind == 'horn': rough, spec = 0.35, 0.6
        elif kind == 'eye': rough, spec, coat, grad = 0.08, 1.0, 1.0, False
        elif kind == 'glow': grad = False
        elif kind == 'flat': rough, spec, grad = 1.0, 0.0, False
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        b.inputs['Specular IOR Level'].default_value = spec
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.1
        col = (*lin(rgb), 1)
        if grad:   # feet in shade: the colour darkens towards the ground, as the drawn creatures do
            geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); mr = nt.nodes.new('ShaderNodeMapRange'); vm = nt.nodes.new('ShaderNodeVectorMath')
            nt.links.new(geo.outputs['Position'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
            mr.inputs['From Min'].default_value, mr.inputs['From Max'].default_value = 0.0, 1.1
            mr.inputs['To Min'].default_value, mr.inputs['To Max'].default_value = 0.66, 1.0
            vm.operation = 'SCALE'; vm.inputs[0].default_value = col[:3]; nt.links.new(mr.outputs['Result'], vm.inputs['Scale'])
            nt.links.new(vm.outputs['Vector'], b.inputs['Base Color'])
        else: b.inputs['Base Color'].default_value = col
        if emit:
            b.inputs['Emission Color'].default_value = col; b.inputs['Emission Strength'].default_value = emit
        self.mats[key] = m; return m

    def add(self, name, bm, mat, smooth=False):
        me = bpy.data.meshes.new('wc_' + name); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new('wc_' + name, me); self.coll.objects.link(ob)
        if mat: me.materials.append(mat)
        ob['g'] = 'fx' if name == 'mote' else self.g or GROUP.get(name, 'body')
        if smooth:
            for p in me.polygons: p.use_smooth = True
        self.parts.append(ob); return ob


# What a part belongs to, by its name, when the plan has not said (cx.g): a pose moves a creature a group at a time.
# leg, hleg, arm and wing are split into the two sides by where the part lies.
GROUP = {'tail': 'tail', 'tail_tip': 'tail', 'wing': 'wing', 'wing_bone': 'wing', 'wing_vein': 'wing', 'feather': 'wing', 'leg': 'leg', 'paw': 'leg', 'foot': 'leg', 'toe': 'leg', 'shin': 'leg',
         'arm': 'arm', 'hand': 'arm', 'fist': 'arm', 'shoulder': 'arm', 'pauldron': 'arm', 'feeler': 'head', 'feeler_tip': 'head', 'jaw': 'head'}

def clear():
    coll = bpy.data.collections.get(COLL)
    if coll:
        for ob in list(coll.objects):
            me = ob.data; bpy.data.objects.remove(ob, do_unlink=True)
            if me and me.users == 0 and isinstance(me, bpy.types.Mesh): bpy.data.meshes.remove(me)
    for m in list(bpy.data.materials):
        if m.name.startswith('wc_') and m.users == 0: bpy.data.materials.remove(m)


def rot(x=0, y=0, z=0): return Euler((math.radians(x), math.radians(y), math.radians(z)), 'XYZ').to_matrix().to_4x4()
def frame(a, b, roll=0):
    """A matrix that carries local +Z onto the line from a to b, starting at a."""
    d = V(b) - V(a); q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    return Matrix.Translation(V(a)) @ q @ rot(z=roll), d.length


# ---------------------------------------------------------------- solids
def ico(cx, c, s, mat, sub=2, jit=0.045, r=None, name='ico', smooth=False):
    """A cut stone: an icosphere at c, scaled by s (a number or three), its corners nudged in and out."""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    if jit:
        for v in bm.verts: v.co *= 1 + cx.r.uniform(-jit, jit)
    s = (s, s, s) if isinstance(s, (int, float)) else s
    bm.transform(Matrix.Translation(V(c)) @ (r or Matrix.Identity(4)) @ Matrix.Diagonal((*s, 1)))
    return cx.add(name, bm, mat, smooth)

def octa(cx, a, b, w, t, mat, waist=0.35, roll=0, name='octa', flat=None):
    """A long eight-faced crystal from a to b, w wide and t thick at its waist: spikes, feathers, flames, leaves, ears.
    flat names the way its thin side should face (a blade shown to the camera is flat=(0, 1, 0))."""
    M, L = frame(a, b, roll); bm = bmesh.new()
    if flat is not None:
        z = (V(b) - V(a)).normalized(); y = V(flat) - z * V(flat).dot(z); y = y.normalized() if y.length > 1e-4 else z.orthogonal().normalized(); x = y.cross(z)
        M = Matrix.Translation(V(a)) @ Matrix((x, y, z)).transposed().to_4x4() @ rot(z=roll)
    vs = [bm.verts.new(p) for p in ((0, 0, 0), (w / 2, 0, L * waist), (0, t / 2, L * waist), (-w / 2, 0, L * waist), (0, -t / 2, L * waist), (0, 0, L))]
    for i in range(4):
        j = (i + 1) % 4; bm.faces.new((vs[0], vs[1 + j], vs[1 + i])); bm.faces.new((vs[5], vs[1 + i], vs[1 + j]))
    bm.normal_update(); bm.transform(M); return cx.add(name, bm, mat)

def cone(cx, a, b, r1, r2, mat, segs=6, roll=0, name='cone'):
    """A tapered prism from a (radius r1) to b (radius r2)."""
    M, L = frame(a, b, roll); bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=max(r1, 1e-4), radius2=max(r2, 1e-4), depth=L)
    bm.transform(M @ Matrix.Translation((0, 0, L / 2))); return cx.add(name, bm, mat)

def tube(cx, pts, radii, mat, segs=6, name='tube', flat=1.0):
    """A prism swept along pts, radii[i] thick at each: tails, necks, legs, coils. flat squashes it sideways."""
    pts = [V(p) for p in pts]; bm = bmesh.new(); rings = []; up = V((0, 0, 1))
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        x = d.cross(up);
        if x.length < 1e-3: x = d.cross(V((0, 1, 0)))
        x.normalize(); y = d.cross(x).normalized(); up = x.cross(d)       # carry the frame along so the tube does not twist
        rings.append([bm.verts.new(p + (x * math.cos(k / segs * 6.2832) * flat + y * math.sin(k / segs * 6.2832)) * radii[i]) for k in range(segs)])
    for i in range(len(rings) - 1):
        for k in range(segs):
            a, b = rings[i], rings[i + 1]; bm.faces.new((a[k], a[(k + 1) % segs], b[(k + 1) % segs], b[k]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return cx.add(name, bm, mat)

def box(cx, c, size, mat, bevel=0.08, r=None, jit=0.0, name='box'):
    """A block with its edges cut."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bm.transform(Matrix.Diagonal((*size, 1)))
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=1, affect='EDGES', profile=0.5)
    if jit:
        for v in bm.verts: v.co += V((cx.r.uniform(-jit, jit), cx.r.uniform(-jit, jit), cx.r.uniform(-jit, jit)))
    bm.transform(Matrix.Translation(V(c)) @ (r or Matrix.Identity(4))); return cx.add(name, bm, mat)

def fan(cx, root, tips, mat, ridge=0.05, scallop=0.0, name='fan'):
    """A membrane from root out to each of tips, creased along every finger: wings and fins. scallop pulls the edge in between fingers."""
    root = V(root); tips = [V(t) for t in tips]; bm = bmesh.new(); n = (tips[1] - root).cross(tips[0] - root).normalized()
    r0 = bm.verts.new(root); tv = [bm.verts.new(t + n * (ridge if i % 2 == 0 else -ridge)) for i, t in enumerate(tips)]
    for i in range(len(tips) - 1):
        if scallop:
            m = bm.verts.new((tips[i] + tips[i + 1]) / 2 * (1 - scallop) + root * scallop); bm.faces.new((r0, tv[i], m)); bm.faces.new((r0, m, tv[i + 1]))
        else: bm.faces.new((r0, tv[i], tv[i + 1]))
    bm.normal_update(); return cx.add(name, bm, mat)

def paint(ob, mat, pred):
    """Give the faces of ob that pred(centre, normal) picks another material: bellies, stripes, spots, bands."""
    me = ob.data; me.materials.append(mat); k = len(me.materials) - 1
    for p in me.polygons:
        if pred(p.center, p.normal): p.material_index = k

def cracks(cx, ob, mat, n=5, steps=5, width=0.035):
    """Open glowing seams along random walks over ob's edges."""
    me = ob.data; me.materials.append(mat); k = len(me.materials) - 1; bm = bmesh.new(); bm.from_mesh(me); bm.edges.ensure_lookup_table(); picked = set()
    for _ in range(n):
        e = cx.r.choice(bm.edges[:]); v = e.verts[0]
        for _ in range(steps):
            picked.add(e); v = e.other_vert(v); nxt = [x for x in v.link_edges if x not in picked]
            if not nxt: break
            e = cx.r.choice(nxt)
    res = bmesh.ops.bevel(bm, geom=list(picked), offset=width, segments=1, affect='EDGES', profile=0.5)
    for f in res['faces']: f.material_index = k
    bm.to_mesh(me); bm.free()

def surf(c, s, d):
    """The point on the ellipsoid (centre c, radii s) in direction d, and the way the surface faces there."""
    d = V(d).normalized(); k = 1 / math.sqrt(sum((d[i] / s[i]) ** 2 for i in range(3))); p = d * k
    return V(c) + p, V((p[0] / s[0] ** 2, p[1] / s[1] ** 2, p[2] / s[2] ** 2)).normalized()
def dirv(az, el):
    """A direction: az degrees round from straight ahead (-Y) towards +X, el degrees up."""
    a, e = math.radians(az), math.radians(el); return V((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


# ---------------------------------------------------------------- features
def eyes(cx, c, s, style=None, el=4, spread=30, size=1.0):
    """Eyes on the head ellipsoid (c, s). Styles as in the bestiary: cute, dot, glow, one, many."""
    style = style or 'cute'; dark = cx.mat(mix(INK, cx.c1, 0.12), 'eye'); white = cx.mat(WHITE, 'glow', 1.6); R = min(s[0], s[2]) * size
    def ball(az, e, rad, tall=1.15, m=dark, sink=0.45, hi=True, tilt=0):
        p, n = surf(c, s, dirv(az, e)); M = n.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ rot(z=tilt)
        ico(cx, p - n * rad * sink * 0.3, (rad, rad * tall, rad * sink), m, sub=2, jit=0, r=M, name='eye', smooth=True)
        if hi:
            ico(cx, p + n * rad * sink * 0.75 + V((-rad * 0.3, 0, rad * 0.38)), rad * 0.3, white, sub=1, jit=0, name='glint')
            ico(cx, p + n * rad * sink * 0.8 + V((rad * 0.3, 0, -rad * 0.34)), rad * 0.14, white, sub=1, jit=0, name='glint')
        return p, n
    if style == 'one':
        p, n = surf(c, s, dirv(0, el + 2)); M = n.to_track_quat('Z', 'Y').to_matrix().to_4x4(); rad = R * 0.5
        ico(cx, p - n * rad * 0.2, (rad, rad, rad * 0.5), cx.mat(WHITE, 'eye'), sub=2, jit=0, r=M, name='eye', smooth=True)
        ico(cx, p + n * rad * 0.2, (rad * 0.6, rad * 0.6, rad * 0.3), cx.mat(cx.c3, 'glow', 1.2), sub=2, jit=0, r=M, name='iris', smooth=True)
        ico(cx, p + n * rad * 0.34, (rad * 0.3, rad * 0.36, rad * 0.2), dark, sub=2, jit=0, r=M, name='pupil', smooth=True)
        ico(cx, p + n * rad * 0.5 + V((-rad * 0.28, 0, rad * 0.3)), rad * 0.16, white, sub=1, jit=0, name='glint')
        return
    for sg in (-1, 1):
        if style == 'dot': ball(sg * spread, el, R * 0.15, 1.25)
        elif style == 'glow':
            p, n = surf(c, s, dirv(sg * spread, el)); M = n.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ rot(z=-sg * 30)     # slanted slits, lit from within
            octa(cx, p - M.to_3x3() @ V((R * 0.36, 0, 0)) + n * R * 0.04, p + M.to_3x3() @ V((R * 0.36, 0, 0)) + n * R * 0.04, R * 0.3, R * 0.1, cx.mat(mix(INK, cx.c1, 0.1), 'flat'), waist=0.5, name='eye_socket', flat=n)
            octa(cx, p - M.to_3x3() @ V((R * 0.3, 0, 0)) + n * R * 0.09, p + M.to_3x3() @ V((R * 0.3, 0, 0)) + n * R * 0.09, R * 0.19, R * 0.1, cx.mat(mix(cx.c3, WHITE, 0.12), 'glow', 2.4), waist=0.5, name='eye', flat=n)
        elif style == 'many':
            ball(sg * spread * 0.8, el, R * 0.17, 1.1)
            ball(sg * spread * 1.75, el + 12, R * 0.11, 1.0, hi=False); ball(sg * spread * 1.2, el + 24, R * 0.09, 1.0, hi=False); ball(sg * spread * 0.45, el + 26, R * 0.075, 1.0, hi=False)
        else: ball(sg * spread, el, R * 0.24, 1.22)

def ears(cx, c, s, kind, inner=None):
    if not kind or kind == 'none': return
    m, mi = cx.mat(cx.c1), cx.mat(inner or cx.c2, 'soft')
    for sg in (-1, 1):
        if kind == 'point':
            a, _ = surf(c, s, dirv(sg * 58, 48)); a -= V((0, 0, s[2] * 0.25)); b = a + V((sg * s[0] * 0.42, 0.04, s[2] * 0.95))
            octa(cx, a, b, s[0] * 0.62, s[0] * 0.3, m, waist=0.28, roll=sg * 20, name='ear')
            octa(cx, a + V((0, -s[0] * 0.1, s[2] * 0.12)), a + (b - a) * 0.78 + V((0, -s[0] * 0.09, 0)), s[0] * 0.36, s[0] * 0.14, mi, waist=0.3, roll=sg * 20, name='ear_in')
        elif kind == 'round':
            p, _ = surf(c, s, dirv(sg * 62, 52)); p += V((sg * s[0] * 0.08, 0, s[2] * 0.12))
            ico(cx, p, (s[0] * 0.3, s[0] * 0.14, s[0] * 0.3), m, sub=1, jit=0.03, name='ear')
            ico(cx, p + V((0, -s[0] * 0.09, -s[0] * 0.02)), (s[0] * 0.18, s[0] * 0.08, s[0] * 0.18), mi, sub=1, jit=0, name='ear_in')
        elif kind == 'long':
            a, _ = surf(c, s, dirv(sg * 40, 62)); a -= V((0, 0, s[2] * 0.2)); b = a + V((sg * s[0] * 0.3, 0.1, s[2] * 1.75))
            octa(cx, a, b, s[0] * 0.44, s[0] * 0.24, m, waist=0.55, roll=sg * 12, name='ear')
            octa(cx, a + V((0, -s[0] * 0.09, s[2] * 0.2)), a + (b - a) * 0.86 + V((0, -s[0] * 0.08, 0)), s[0] * 0.24, s[0] * 0.1, mi, waist=0.55, roll=sg * 12, name='ear_in')

def horns(cx, c, s, n, size=1.0, col=None):
    if not n: return
    m = cx.mat(col or mix(cx.c3, WHITE, 0.25), 'horn')
    if n == 1:
        a, _ = surf(c, s, dirv(0, 62)); a -= V((0, 0, s[2] * 0.15)); octa(cx, a, a + V((0, -s[1] * 0.25, s[2] * 0.95 * size)), s[0] * 0.3, s[0] * 0.3, m, waist=0.22, name='horn'); return
    for sg in (-1, 1):
        a, _ = surf(c, s, dirv(sg * 42, 58)); a -= V((0, 0, s[2] * 0.12)); mid = a + V((sg * s[0] * 0.38, 0, s[2] * 0.42)) * size; tip = mid + V((sg * s[0] * 0.02, -s[1] * 0.12, s[2] * 0.52)) * size
        tube(cx, [a, mid, tip], [s[0] * 0.17, s[0] * 0.12, 0.012], m, segs=5, name='horn')

def crest(cx, c, s, col=None, n=3, size=1.0, glow=0.0):
    m = cx.mat(col or cx.c3, 'glow' if glow else 'soft', glow)
    for i in range(n):
        t = (i - (n - 1) / 2); el = 78 - abs(t) * 4; a, _ = surf(c, s, dirv(0, el)); a += V((0, t * s[1] * 0.3 + s[1] * 0.1, -s[2] * 0.12))
        b = a + V((0, s[1] * (0.28 + 0.2 * t), s[2] * (0.78 - 0.14 * abs(t)) * size)); octa(cx, a, b, s[0] * 0.2, s[1] * 0.34, m, waist=0.4, name='crest')

def flame(cx, p, h, col=None, n=3):
    """A cluster of flame tongues standing on p, h tall: hot at the heart."""
    c = col or cx.c3; hot = cx.mat(mix(c, WHITE, 0.6), 'glow', 5.0); mid = cx.mat(c, 'glow', 2.6); out = cx.mat(mix(c, (1, 0.25, 0.1), 0.45), 'glow', 1.4); p = V(p)
    octa(cx, p - V((0, 0, h * 0.12)), p + V((0.02 * h, 0, h)), h * 0.52, h * 0.46, out, waist=0.3, name='flame')
    for i in range(n - 1):
        a = cx.r.uniform(0, 6.28); o = V((math.cos(a), math.sin(a) * 0.6, 0)) * h * 0.2; octa(cx, p + o - V((0, 0, h * 0.08)), p + o * 1.8 + V((0, 0, h * cx.r.uniform(0.5, 0.7))), h * 0.3, h * 0.28, out, waist=0.3, name='flame')
    octa(cx, p - V((0, -h * 0.02, h * 0.05)) + V((0, -h * 0.1, 0)), p + V((0, -h * 0.1, h * 0.66)), h * 0.32, h * 0.3, mid, waist=0.32, name='flame')
    octa(cx, p + V((0, -h * 0.2, 0.0)), p + V((0, -h * 0.2, h * 0.36)), h * 0.17, h * 0.16, hot, waist=0.35, name='flame')

def bolt(cx, a, size, col=None, lean=1):
    """A lightning-bolt of three crystals, from a upwards."""
    m = cx.mat(col or cx.c3, 'glow', 1.6); a = V(a); p1 = a + V((0.34 * lean, 0, 0.3)) * size; p2 = p1 + V((-0.22 * lean, 0, 0.22)) * size; p3 = p2 + V((0.4 * lean, 0, 0.5)) * size
    for u, w, wd in ((a, p1, 0.2), (p1, p2, 0.24), (p2, p3, 0.26)): octa(cx, u - (w - u) * 0.12, w + (w - u) * 0.12, wd * size, 0.13 * size, m, waist=0.5, name='bolt')

def gem(cx, p, size, col=None, n=None):
    """A cut jewel that shines: on a brow, a chest, or afloat."""
    c = col or cx.c3; p = V(p)
    octa(cx, p - V((0, 0, size)), p + V((0, 0, size)), size * 1.25, size * 1.25, cx.mat(mix(c, WHITE, 0.1), 'glow', 1.3), waist=0.5, name='gem')
    octa(cx, p + V((-size * 0.25, -size * 0.5, size * 0.1)), p + V((-size * 0.25, -size * 0.5, size * 0.55)), size * 0.3, size * 0.3, cx.mat(WHITE, 'glow', 3.0), waist=0.5, name='gem_glint')

def lathe(cx, profile, mat, segs=10, hem=0.0, jit=0.03, name='lathe'):
    """A turned shape: profile is [(z, radius)...] from the bottom up, closing to a point at the top. hem tatters the bottom edge."""
    bm = bmesh.new(); rings = []
    for i, (z, rad) in enumerate(profile):
        ring = []
        for k in range(segs):
            a = (k + 0.5 * (i % 2)) / segs * 6.2832; rr, zz = rad * (1 + cx.r.uniform(-jit, jit)), z
            if i == 0 and hem and k % 2: rr, zz = rr * 0.86, z + hem
            ring.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, zz)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(segs):
            k2 = (k + 1) % segs
            if i % 2 == 0: bm.faces.new((a[k], a[k2], b[k])); bm.faces.new((a[k2], b[k2], b[k]))
            else: bm.faces.new((a[k], a[k2], b[k2])); bm.faces.new((a[k], b[k2], b[k]))
    top = bm.verts.new((0, 0, profile[-1][0] + profile[-1][1] * 0.5)); bot = bm.verts.new((0, 0, profile[0][0] + 0.12))
    for k in range(segs): bm.faces.new((rings[-1][k], rings[-1][(k + 1) % segs], top)); bm.faces.new((rings[0][(k + 1) % segs], rings[0][k], bot))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return cx.add(name, bm, mat)

def leaf(cx, a, b, w, col=None, t=0.1, roll=0, name='leaf'):
    return octa(cx, a, b, w, w * t + 0.03, cx.mat(col or cx.c2, 'soft'), waist=0.45, roll=roll, name=name, flat=(0, 1, 0))

def motes(cx, pts, size, col=None, glow=3.0):
    """Small bright crystals hung in the air round a creature."""
    m = cx.mat(mix(col or cx.c3, WHITE, 0.35), 'glow', glow)
    for p in pts:
        p = V(p); s = size * cx.r.uniform(0.7, 1.2); octa(cx, p - V((0, 0, s)), p + V((0, 0, s)), s * 0.9, s * 0.9, m, waist=0.5, name='mote')

def tail(cx, *a, **k): g, cx.g = cx.g, cx.g or 'tail'; _tail(cx, *a, **k); cx.g = g
def _tail(cx, root, kind, size=1.0, side=-1):
    """A tail from root, sweeping out to the side and up. (The creature is turned to its left, so its right side shows.)"""
    if not kind or kind == 'none': return
    r0 = V(root); s = size; m = cx.mat(cx.c1)
    def path(pts): return [r0 + V((x * side, y, z)) * s for x, y, z in pts]
    if kind == 'bush':
        pts = path([(0, 0, 0), (0.34, 0.12, 0.0), (0.66, 0.16, 0.22), (0.82, 0.14, 0.6), (0.74, 0.1, 0.98)])
        tube(cx, pts[:4], [0.13 * s, 0.22 * s, 0.3 * s, 0.28 * s], m, segs=6, name='tail')
        ico(cx, pts[3] + V((0, 0, 0.08 * s)), 0.32 * s, m, sub=1, jit=0.06, name='tail'); octa(cx, pts[3] + V((0, 0, 0.05 * s)), pts[4] + V((0.08 * side, 0, 0.2)) * s, 0.5 * s, 0.46 * s, cx.mat(cx.c2, 'soft'), waist=0.25, name='tail_tip')
    elif kind == 'thin':
        pts = path([(0, 0, 0), (0.34, 0.12, -0.06), (0.68, 0.14, 0.06), (0.88, 0.1, 0.4), (0.84, 0.06, 0.78)])
        tube(cx, pts, [0.08 * s, 0.07 * s, 0.062 * s, 0.052 * s, 0.04 * s], m, segs=5, name='tail'); octa(cx, pts[4] - V((0, 0, 0.06 * s)), pts[4] + V((0.06 * side, 0, 0.3)) * s, 0.24 * s, 0.2 * s, cx.mat(cx.c3, 'glow', 0.8), waist=0.4, name='tail_tip')
    elif kind == 'flame':
        pts = path([(0, 0, 0), (0.34, 0.12, -0.04), (0.68, 0.14, 0.1), (0.84, 0.1, 0.42)])
        tube(cx, pts, [0.09 * s, 0.08 * s, 0.07 * s, 0.06 * s], m, segs=5, name='tail'); flame(cx, pts[3], 0.8 * s)
    elif kind == 'bolt':
        pts = path([(0, 0, 0), (0.32, 0.12, -0.02), (0.56, 0.12, 0.1)])
        tube(cx, pts, [0.08 * s, 0.07 * s, 0.06 * s], m, segs=5, name='tail'); bolt(cx, pts[2] - V((0.04 * side, 0, 0.04)) * s, 0.95 * s, lean=side)

def wings(cx, root, size, kind='bat', col=None, edge=None, back=0.18):
    """A pair of wings from either side of root. bat: a creased membrane; feather: overlapping blades; fly: glassy leaves."""
    root = V(root); s = size; c = col or cx.c2
    for sg in (-1, 1):
        o = root + V((sg * 0.12 * s, back, 0))
        if kind == 'bat':
            tips = [o + V((sg * x, y, z)) * s for x, y, z in ((0.5, 0.06, 0.78), (0.98, 0.1, 0.5), (0.9, 0.1, 0.04), (0.5, 0.06, -0.26), (0.14, 0.02, -0.3))]
            fan(cx, o, tips, cx.mat(c, 'soft'), ridge=0.03 * s, scallop=0.16, name='wing')
            for t in tips[:3]: tube(cx, [o, t], [0.035 * s, 0.012 * s], cx.mat(edge or cx.c3, 'horn'), segs=4, name='wing_bone')
        elif kind == 'feather':
            for i in range(5):
                a = math.radians(62 - i * 30); ln = (1.0 - 0.1 * abs(i - 1)) * s; t = o + V((sg * math.cos(a) * ln, 0.03 * i, math.sin(a) * ln))
                octa(cx, o + V((0, 0.02 * i, 0)), t, 0.36 * s, 0.07 * s, cx.mat(c if i % 2 == 0 else mix(c, cx.c3, 0.4), 'soft'), waist=0.55, roll=sg * 10, name='feather', flat=(0, 1, 0))
        else:   # insect and fairy wings: two leaves a side, a vein down each
            for (ax, ln, w, zz) in ((50, 1.05, 0.6, 0.0), (-16, 0.76, 0.5, -0.06)):
                a = math.radians(ax); t = o + V((sg * math.cos(a) * ln * s, 0.05, math.sin(a) * ln * s + zz * s))
                octa(cx, o, t, w * s, 0.06 * s, cx.mat(c, 'body'), waist=0.62, roll=sg * 12, name='wing', flat=(0, 1, 0))
                octa(cx, o + V((0, -0.04 * s, 0)), o + (t - o) * 0.84 + V((0, -0.04 * s, 0)), w * 0.34 * s, 0.03 * s, cx.mat(edge or cx.c3, 'glow', 0.9), waist=0.62, roll=sg * 12, name='wing_vein', flat=(0, 1, 0))

def spikes(cx, c, s, rows=2, n=5, size=1.0, cols=None, arc=(20, 80), spread=64):
    """Quills over the back of the ellipsoid (c, s)."""
    cols = cols or (cx.c2, cx.c3)
    for j in range(rows):
        for i in range(n):
            az = 180 + (i - (n - 1) / 2) * (spread / max(1, n - 1)) * 2 + (j % 2) * 9; el = arc[0] + (arc[1] - arc[0]) * (j / max(1, rows - 1)) if rows > 1 else arc[1]
            p, nrm = surf(c, s, dirv(az, el)); ln = min(s) * 0.62 * size * cx.r.uniform(0.85, 1.15)
            octa(cx, p - nrm * ln * 0.25, p + (nrm + V((0, 0, 0.35))).normalized() * ln, ln * 0.34, ln * 0.34, cx.mat(cols[(i + j) % 2], 'horn'), waist=0.25, name='spike')

def pattern(cx, ob, kind, c, s):
    """The marks a species wears on its coat, painted onto the faces of ob (an ellipsoid at c with radii s)."""
    if kind == 'stripes': paint(ob, cx.mat(cx.c2), lambda p, n: abs(p.x - c[0]) > s[0] * 0.18 and ((p.z - c[2]) / s[2] * 2.6 + abs(p.x - c[0]) / s[0] * 0.9) % 1.0 < 0.42)
    elif kind == 'spots':
        pts = [surf(c, s, dirv(cx.r.uniform(62, 298), cx.r.uniform(-5, 75)))[0] for _ in range(10)]; rr = [min(s) * cx.r.uniform(0.2, 0.32) for _ in pts]     # on the back and flanks, never the face
        paint(ob, cx.mat(cx.c2), lambda p, n: any((p - q).length < r for q, r in zip(pts, rr)))
    elif kind == 'plates':    # armour: a brow plate, pauldrons and a row down the spine, riveted
        pm = cx.mat(cx.c2, 'metal'); rv = cx.mat(cx.c3, 'glow', 1.2)
        for az, el, w, h in ((0, 52, 0.46, 0.3), (-74, 30, 0.34, 0.34), (74, 30, 0.34, 0.34), (180, 34, 0.36, 0.3), (180, 68, 0.3, 0.26), (-128, 44, 0.3, 0.3), (128, 44, 0.3, 0.3)):
            p, n = surf(c, s, dirv(az, el)); M = n.to_track_quat('Z', 'Y').to_matrix().to_4x4(); k = min(s) / 0.6
            ico(cx, p + n * 0.02 * k, (w * k, h * k, 0.075 * k), pm, sub=1, jit=0.02, r=M, name='plate'); ico(cx, p + n * 0.1 * k, 0.04 * k, rv, sub=1, jit=0, name='rivet')
    elif kind == 'stars':
        gm = cx.mat(mix(cx.c3, WHITE, 0.3), 'glow', 3.0)
        for _ in range(14):
            p, n = surf(c, s, dirv(cx.r.uniform(-110, 110), cx.r.uniform(-35, 75))); r = min(s) * cx.r.uniform(0.05, 0.1); octa(cx, p - n * r * 0.5, p + n * r * 0.9, r * 1.5, r * 1.5, gm, waist=0.5, name='star')
    elif kind == 'cracks': cracks(cx, ob, cx.mat(mix(cx.c2, cx.c3, 0.4), 'glow', 3.5), n=7, steps=5, width=min(s) * 0.045)


# ---------------------------------------------------------------- body plans
def beast(cx):
    L, r = cx.L, cx.r; m1, m2 = cx.mat(cx.c1), cx.mat(cx.c2, 'soft'); belly = L.get('pattern') == 'belly'
    hc, hs = (0, -0.1, 1.36), (0.72, 0.63, 0.6); bc, bs = (0, 0.16, 0.62), (0.6, 0.6, 0.6)
    tail(cx, (-0.3, 0.5, 0.3), L.get('tail', 'thin'), 1.0)
    if L.get('wings'): wings(cx, (0, 0.5, 0.95), 0.85, 'bat', col=cx.c2, edge=cx.c3)
    body = ico(cx, bc, bs, m1, name='body')
    for sg in (-1, 1):
        cx.g = 'hleg'; ico(cx, (sg * 0.5, 0.2, 0.34), (0.3, 0.42, 0.34), m1, name='haunch')
        ico(cx, (sg * 0.56, -0.32, 0.1), (0.2, 0.3, 0.12), m2 if belly else m1, sub=1, name='foot'); cx.g = None
        cone(cx, (sg * 0.26, -0.3, 0.74), (sg * 0.28, -0.46, 0.14), 0.17, 0.14, m1, name='leg')
        ico(cx, (sg * 0.28, -0.54, 0.1), (0.19, 0.24, 0.12), m2 if belly else m1, sub=1, name='paw')
    if belly: ico(cx, (0, -0.2, 0.6), (0.38, 0.36, 0.42), m2, name='belly')
    if L.get('spikes'): spikes(cx, bc, (0.66, 0.66, 0.66), rows=3, n=6, size=1.1, arc=(8, 62), spread=100)
    cx.g = 'head'
    if L.get('spikes'): spikes(cx, hc, hs, rows=3, n=5, size=0.85, arc=(34, 80), spread=70)
    head = ico(cx, hc, hs, m1, name='head')
    if L.get('ears', 'point') == 'point':
        for sg in (-1, 1): octa(cx, (sg * 0.52, -0.08, 1.2), (sg * 0.86, -0.04, 1.06), 0.3, 0.2, m2 if belly else m1, waist=0.4, name='cheek')
    light = belly
    ico(cx, (0, -0.6, 1.2), (0.3, 0.22, 0.2), m2 if light else cx.mat(mix(cx.c1, WHITE, 0.18)), sub=1, jit=0.02, name='muzzle')
    ico(cx, (0, -0.8, 1.28), (0.09, 0.06, 0.065), cx.mat(mix(INK, cx.c1, 0.15), 'eye'), sub=1, jit=0, name='nose')
    ears(cx, hc, hs, L.get('ears', 'point')); horns(cx, hc, hs, L.get('horns', 0))
    eyes(cx, hc, hs, L.get('eyes'), el=6, spread=31)
    if L.get('gem'): gem(cx, surf(hc, hs, dirv(0, 38))[0] + V((0, -0.03, 0)), 0.1)
    pat = L.get('pattern')
    if pat not in (None, 'belly'):
        cx.g = None; pattern(cx, body, pat, bc, bs); cx.g = 'head'
        if pat == 'stripes': pattern(cx, head, pat, hc, hs)
        elif pat == 'plates': p, n = surf(hc, hs, dirv(0, 50)); ico(cx, p + n * 0.02, (0.4, 0.26, 0.075), cx.mat(cx.c2, 'metal'), sub=1, jit=0.02, r=n.to_track_quat('Z', 'Y').to_matrix().to_4x4(), name='plate'); ico(cx, p + n * 0.1, 0.045, cx.mat(cx.c3, 'glow', 1.2), sub=1, jit=0, name='rivet')

def bird(cx):
    L = cx.L; m1, m2, m3 = cx.mat(cx.c1, 'soft'), cx.mat(cx.c2, 'soft'), cx.mat(cx.c3, 'horn'); owl = L.get('ears') == 'point'
    hc, hs = (0, -0.06, 1.4), (0.58, 0.54, 0.52); bc, bs = (0, 0.1, 0.72), (0.62, 0.6, 0.64)
    # tail: a fan of feathers out behind, to the side that shows
    if L.get('tail') == 'bolt': bolt(cx, (-0.3, 0.6, 0.5), 0.9, lean=-1)
    for i in range(4):
        a = V((-0.1, 0.5, 0.56)); b = a + V((-0.5 - 0.16 * i, 0.5, -0.2 + 0.3 * i))
        if L.get('tail') == 'flame': octa(cx, a, a + (b - a) * 1.25, 0.36, 0.14, cx.mat(mix(cx.c3, (1, 0.3, 0.05), 0.28 * (3 - i)), 'glow', 1.2 + 0.9 * i), waist=0.6, name='tail', flat=(0, 1, 0), roll=10)
        else: octa(cx, a, b, 0.32, 0.1, m2 if i % 2 else cx.mat(mix(cx.c1, INK, 0.2), 'soft'), waist=0.65, name='tail', flat=(0, 1, 0), roll=10)
    ico(cx, bc, bs, m1, name='body'); ico(cx, (0, -0.18, 0.64), (0.42, 0.4, 0.46), m2, name='belly')
    for sg in (-1, 1):   # folded wings: three feathers a side, the longest outermost
        sh = V((sg * 0.5, 0.12, 1.0))
        for i, (dx, dz, w) in enumerate(((0.34, -0.86, 0.5), (0.2, -0.72, 0.44), (0.06, -0.56, 0.38))):
            octa(cx, sh + V((0, -0.05 * i, 0.05)), sh + V((sg * dx, 0.1 - 0.06 * i, dz)), w, 0.2, cx.mat(mix(cx.c1, cx.c2, 0.25 + 0.3 * i) if not i else mix(cx.c1, INK, 0.22), 'soft'), waist=0.35, roll=sg * 15, name='wing')
        for t in (-1, 0, 1): cone(cx, (sg * 0.24, -0.1, 0.1), (sg * 0.24 + t * 0.12, -0.42, 0.03), 0.055, 0.02, m3, segs=4, name='toe')
        cone(cx, (sg * 0.24, -0.08, 0.34), (sg * 0.24, -0.1, 0.08), 0.05, 0.06, m3, segs=4, name='shin')
    cx.g = 'head'; ico(cx, hc, hs, m1, name='head')
    if owl:
        for sg in (-1, 1):
            ico(cx, (sg * 0.25, -0.4, 1.42), (0.27, 0.14, 0.29), m2, sub=1, jit=0.02, name='face')
            a, _ = surf(hc, hs, dirv(sg * 50, 50)); octa(cx, a - V((0, 0, 0.12)), a + V((sg * 0.26, 0.02, 0.5)), 0.34, 0.2, m1, waist=0.3, name='tuft')
    octa(cx, (0, -0.44, 1.3), (0, -0.92, 1.2), 0.3, 0.2, m3, waist=0.2, name='beak'); octa(cx, (0, -0.44, 1.22), (0, -0.74, 1.14), 0.2, 0.1, cx.mat(mul(cx.c3, 0.72), 'horn'), waist=0.25, name='beak')
    if L.get('crest'): crest(cx, hc, hs, col=cx.c3, n=3, size=1.0, glow=1.5 if L.get('tail') == 'flame' else 0)
    if L.get('horns'): horns(cx, hc, hs, 1, 1.2, col=mix(cx.c2, WHITE, 0.2))
    eyes(cx, hc, hs, L.get('eyes'), el=8, spread=34, size=1.05 if owl else 0.95)

def biped(cx):
    L = cx.L; m1, m2 = cx.mat(cx.c1), cx.mat(cx.c2, 'soft'); hc, hs = (0, -0.05, 1.42), (0.66, 0.58, 0.56); bc, bs = (0, 0.05, 0.74), (0.46, 0.4, 0.44)
    tail(cx, (-0.2, 0.36, 0.5), L.get('tail'), 0.95)
    if L.get('wings'): wings(cx, (0, 0.36, 1.0), 0.95, 'bat', col=cx.c2, edge=cx.c3)
    for sg in (-1, 1):
        cone(cx, (sg * 0.22, 0.05, 0.52), (sg * 0.24, 0.0, 0.12), 0.16, 0.14, m1, name='leg'); ico(cx, (sg * 0.25, -0.12, 0.1), (0.2, 0.3, 0.12), m2, sub=1, name='foot')
    ico(cx, bc, bs, m1, name='body'); ico(cx, (0, -0.15, 0.7), (0.3, 0.27, 0.32), m2, name='belly')
    for sg in (-1, 1):
        tube(cx, [(sg * 0.4, 0, 0.92), (sg * 0.64, -0.06, 0.7), (sg * 0.62, -0.2, 0.48)], [0.13, 0.115, 0.1], m1, segs=6, name='arm'); ico(cx, (sg * 0.62, -0.24, 0.42), 0.14, m2, sub=1, name='hand')
    cx.g = 'head'; ico(cx, hc, hs, m1, name='head'); ico(cx, (0, -0.52, 1.26), (0.22, 0.14, 0.14), cx.mat(mix(cx.c1, WHITE, 0.2)), sub=1, jit=0.02, name='muzzle')
    ico(cx, (0, -0.63, 1.2), (0.09, 0.04, 0.03), cx.mat(mix(INK, cx.c1, 0.15), 'eye'), sub=1, jit=0, name='mouth')
    ears(cx, hc, hs, L.get('ears', 'round')); horns(cx, hc, hs, L.get('horns', 0), 1.0)
    eyes(cx, hc, hs, L.get('eyes'), el=8, spread=30); cx.g = None
    if L.get('gem'): gem(cx, (0, -0.44, 0.84), 0.13); ico(cx, (0, -0.38, 0.84), (0.2, 0.08, 0.2), cx.mat(mix(cx.c2, INK, 0.35), 'metal'), sub=1, jit=0, name='setting')
    var = VARIANT.get(cx.sp['id']); cx.g = 'head' if var == 'nurse' else 'arm'     # a cap is worn; a book or a wand is carried
    if var == 'nurse':    # a cap with a cross, and an aerial
        box(cx, (0, -0.16, 1.98), (0.56, 0.36, 0.22), cx.mat(mix(cx.c1, WHITE, 0.5), 'soft'), 0.05, r=rot(x=-14), name='cap')
        for size in ((0.2, 0.04, 0.07), (0.07, 0.04, 0.2)): box(cx, (0, -0.37, 1.94), size, cx.mat(cx.c2, 'glow', 1.2), 0.0, r=rot(x=-14), name='cross')
        tube(cx, [(0.2, 0.1, 1.9), (0.3, 0.1, 2.2)], [0.025, 0.02], cx.mat(mix(cx.c1, INK, 0.4), 'metal'), segs=4, name='aerial'); ico(cx, (0.3, 0.1, 2.24), 0.06, cx.mat(cx.c3, 'glow', 3.0), sub=1, jit=0, name='aerial_tip')
    elif var == 'book':   # a grimoire under one arm
        M = Matrix.Translation((0.66, -0.4, 0.62)) @ rot(x=-16, y=-10, z=-18)
        for size, col, kind, dy in (((0.5, 0.12, 0.6), mix(cx.c1, INK, 0.45), 'soft', 0), ((0.42, 0.1, 0.52), cx.c2, 'soft', 0.0), ((0.5, 0.03, 0.6), mix(cx.c1, INK, 0.45), 'soft', -0.06)):
            ob = box(cx, (0, 0, 0), size, cx.mat(col, kind), 0.015, name='book'); ob.data.transform(M @ Matrix.Translation((0.03 if size[0] < 0.5 else 0, dy, 0)))
        g = M @ V((0, -0.1, 0.02)); gem(cx, g, 0.1, col=cx.c3)
    elif var == 'wand':
        tube(cx, [(0.6, -0.26, 0.4), (0.84, -0.42, 1.16)], [0.035, 0.028], cx.mat(mix(cx.c2, INK, 0.3), 'horn'), segs=5, name='wand'); gem(cx, (0.86, -0.43, 1.28), 0.13); motes(cx, [(1.06, -0.4, 1.42), (0.7, -0.4, 1.5), (1.04, -0.4, 1.1)], 0.045)

def golem(cx):
    L = cx.L; rock = cx.mat(cx.c1, 'body'); dark = cx.mat(mix(cx.c1, INK, 0.3), 'body'); lit = cx.mat(mix(cx.c1, cx.c2, 0.5), 'metal' if cx.elem == 'steel' else 'body'); pat = L.get('pattern'); j = 0.025; big = []
    for sg in (-1, 1): big.append(box(cx, (sg * 0.3, 0.05, 0.24), (0.38, 0.46, 0.48), dark, 0.07, jit=j, name='leg'))
    torso = box(cx, (0, 0.05, 0.94), (1.16, 0.78, 0.98), rock, 0.15, r=rot(x=-4), jit=j * 1.4, name='torso'); big.append(torso)
    box(cx, (0, 0.0, 0.5), (0.92, 0.66, 0.2), lit, 0.05, jit=j, name='belt')
    for sg in (-1, 1):
        big.append(box(cx, (sg * 0.74, 0.05, 1.3), (0.56, 0.62, 0.52), rock, 0.12, r=rot(y=sg * 14), jit=j * 1.4, name='shoulder'))
        box(cx, (sg * 0.86, 0.0, 0.84), (0.34, 0.38, 0.5), dark, 0.07, r=rot(y=sg * 6), jit=j, name='arm')
        big.append(box(cx, (sg * 0.9, -0.1, 0.38), (0.5, 0.54, 0.5), lit, 0.1, r=rot(y=sg * 8, z=sg * 10), jit=j * 1.4, name='fist'))
    cx.g = 'head'; hc, hs = (0, -0.08, 1.62), (0.33, 0.3, 0.26); head = box(cx, hc, (0.66, 0.6, 0.52), rock, 0.1, jit=j, name='head'); big.append(head)
    box(cx, (0, -0.2, 1.49), (0.5, 0.42, 0.14), dark, 0.04, name='jaw'); cx.g = None
    # the heart: a jewel in a socket
    ico(cx, (0, -0.4, 0.98), (0.27, 0.1, 0.27), cx.mat(mix(cx.c1, INK, 0.55), 'body'), sub=1, jit=0, name='socket'); gem(cx, (0, -0.47, 0.98), 0.2, col=cx.c3 if pat != 'cracks' else cx.c2)
    if pat == 'cracks':
        for ob in big: cx.g = ob['g']; cracks(cx, ob, cx.mat(mix(cx.c2, cx.c3, 0.35), 'glow', 4.0), n=4, steps=3, width=0.03)
        cx.g = None
    if pat == 'plates':
        rv = cx.mat(cx.c2, 'metal')
        for sg in (-1, 1):
            for z in (0.68, 1.26): ico(cx, (sg * 0.44, -0.37, z), 0.06, rv, sub=1, jit=0, name='rivet')
            box(cx, (sg * 0.74, -0.02, 1.58), (0.4, 0.5, 0.1), rv, 0.04, r=rot(y=sg * 14), name='pauldron')
        box(cx, (0, -0.36, 1.28), (0.7, 0.08, 0.12), rv, 0.03, name='band')
    if L.get('horns'):
        wood = cx.mat(mix(cx.c1, cx.c3, 0.35), 'horn'); cx.g = 'head'
        for sg in (-1, 1):
            a = V((sg * 0.26, 0, 1.82)); b = a + V((sg * 0.3, 0.02, 0.3)); c = b + V((sg * 0.06, 0, 0.36)); tube(cx, [a, b, c], [0.1, 0.075, 0.02], wood, segs=5, name='horn'); tube(cx, [b, b + V((sg * 0.26, 0, 0.14))], [0.06, 0.015], wood, segs=5, name='horn')
            if cx.elem == 'nature': leaf(cx, c - V((0, 0, 0.1)), c + V((sg * 0.3, -0.05, 0.16)), 0.2); leaf(cx, b, b + V((sg * 0.4, -0.08, -0.02)), 0.18)
    cx.g = None
    if VARIANT.get(cx.sp['id']) == 'cog': cog(cx, (-0.62, 0.5, 1.62), 0.42, cx.mat(cx.c2, 'metal')); cog(cx, (0.7, 0.5, 1.7), 0.28, cx.mat(mix(cx.c2, cx.c1, 0.4), 'metal'), teeth=6)
    if cx.elem == 'nature':
        for p, d in (((-0.5, -0.36, 1.2), (-0.26, -0.1, 0.2)), ((0.5, -0.3, 0.72), (0.24, -0.14, 0.14)), ((-0.88, -0.3, 0.6), (-0.2, -0.1, 0.2))): leaf(cx, p, V(p) + V(d), 0.18)
    cx.g = 'head'; eyes(cx, hc, (0.34, 0.31, 0.26), L.get('eyes', 'glow'), el=4, spread=30, size=1.5 if L.get('eyes') == 'one' else 1.25)

def ghost(cx):
    L = cx.L; m1 = cx.mat(cx.c1, 'body'); m2 = cx.mat(cx.c2, 'body'); hc, hs = (0, 0, 1.2), (0.68, 0.68, 0.6)
    body = lathe(cx, [(0.14, 0.74), (0.42, 0.72), (0.8, 0.7), (1.18, 0.68), (1.5, 0.54), (1.72, 0.3)], m1, segs=10, hem=0.24, name='shroud')
    paint(body, m2, lambda p, n: p.z < 0.62 + 0.1 * math.sin(math.atan2(p.y, p.x) * 5))
    for x, z, s in ((-0.92, 0.34, 0.2), (-1.12, 0.6, 0.13), (-1.2, 0.86, 0.08)): octa(cx, (x, 0.3, z - s), (x - 0.06, 0.3, z + s * 1.6), s * 1.3, s * 1.3, m2, waist=0.35, name='wisp')
    for sg in (-1, 1): tube(cx, [(sg * 0.56, -0.1, 1.02), (sg * 0.84, -0.3, 0.9), (sg * 0.9, -0.42, 0.74)], [0.17, 0.15, 0.05], m1, segs=6, name='arm')
    if L.get('crest') or L.get('tail') == 'flame':
        cone(cx, (0, 0, 1.78), (0, 0, 1.98), 0.07, 0.05, cx.mat(mix(cx.c1, INK, 0.5)), segs=5, name='wick'); flame(cx, (0, 0, 1.96), 0.62, col=cx.c2 if cx.elem == 'fire' else cx.c3)
    if L.get('horns'): horns(cx, (0, 0, 1.3), (0.6, 0.6, 0.5), 2, 1.0)
    eyes(cx, hc, hs, L.get('eyes', 'dot'), el=6, spread=28, size=1.3 if L.get('eyes') in (None, 'dot') else 1.05)
    if L.get('eyes') != 'one': ico(cx, surf(hc, hs, dirv(0, -14))[0], (0.11, 0.05, 0.08), cx.mat(mix(INK, cx.c1, 0.2), 'eye'), sub=1, jit=0, name='mouth')
    cx.fly = True

def bug(cx):
    L = cx.L; m1, m2 = cx.mat(cx.c1), cx.mat(cx.c2); dk = cx.mat(mix(INK, cx.c1, 0.3), 'horn'); spider = L.get('eyes') == 'many' and not L.get('wings')
    hc, hs = (0, -0.14, 1.36), (0.58, 0.52, 0.5); ac, as_ = (0, 0.3, 0.56), (0.54, 0.6, 0.5)
    if L.get('wings'): wings(cx, (0, 0.22, 1.02), 1.0, 'fly', col=mix(cx.c3, WHITE, 0.25), edge=cx.c2 if cx.elem != 'volt' else cx.c3)
    ab = ico(cx, ac, as_, m1, name='abdomen'); paint(ab, m2, lambda p, n: ((p.z - 0.06) * 4.2) % 1.0 < 0.42)
    octa(cx, (0, 0.6, 0.5), (-0.1, 1.05, 0.34), 0.2, 0.2, dk, waist=0.3, name='sting')
    ico(cx, (0, 0.0, 0.94), (0.4, 0.38, 0.36), m1, name='thorax')
    if L.get('pattern') == 'plates':
        for sg in (-1, 1): ico(cx, (sg * 0.2, 0.26, 0.74), (0.34, 0.5, 0.42), cx.mat(cx.c2, 'metal'), sub=1, jit=0.02, r=rot(y=sg * 20), name='wingcase')
    n = 4 if spider else 3
    for sg in (-1, 1):
        for i in range(n):
            t = i / (n - 1); a = V((sg * 0.3, -0.12 + 0.24 * t, 0.9))
            if L.get('fly'): k = a + V((sg * 0.26, -0.2 + 0.2 * t, -0.16)); f = k + V((sg * -0.04, -0.12, -0.24))               # tucked up in flight
            else: k = V((sg * (0.8 + 0.1 * t), -0.5 + 0.9 * t, 1.22 if spider else 0.84)); f = V((sg * (1.3 + 0.12 * t), -0.8 + 1.4 * t, 0.03))   # arched, feet planted wide
            tube(cx, [a, k, k + (f - k) * 0.55 + V((sg * 0.08, 0, 0)), f], [0.075, 0.065, 0.05, 0.02], dk, segs=5, name='leg')
        a, _ = surf(hc, hs, dirv(sg * 24, 62)); tube(cx, [a - V((0, 0, 0.1)), a + V((sg * 0.16, -0.1, 0.34)), a + V((sg * 0.36, -0.3, 0.42))], [0.035, 0.03, 0.022], dk, segs=4, name='feeler')
        ico(cx, a + V((sg * 0.38, -0.32, 0.43)), 0.07, cx.mat(cx.c3, 'glow', 2.0), sub=1, jit=0, name='feeler_tip')
        octa(cx, (sg * 0.16, -0.52, 1.14), (sg * 0.06, -0.66, 0.92), 0.14, 0.1, cx.mat(cx.c3, 'horn'), waist=0.3, name='jaw')
    cx.g = 'head'; ico(cx, hc, hs, m1, name='head')
    eyes(cx, hc, hs, L.get('eyes', 'dot'), el=8, spread=36, size=1.7 if L.get('eyes') in (None, 'dot') else 1.15)

def serpent(cx):
    L = cx.L; m1, m2 = cx.mat(cx.c1), cx.mat(cx.c2); hc, hs = (0.04, -0.3, 1.58), (0.44, 0.5, 0.36)
    pts = [(-1.2, 0.2, 0.42), (-1.0, -0.12, 0.2), (-0.62, -0.5, 0.2), (0.0, -0.7, 0.24), (0.6, -0.36, 0.26), (0.7, 0.24, 0.28), (0.2, 0.68, 0.32), (-0.44, 0.5, 0.44), (-0.6, 0.0, 0.58), (-0.24, -0.36, 0.7), (0.3, -0.2, 0.8), (0.36, 0.22, 0.98), (0.1, 0.34, 1.2), (0.02, 0.12, 1.42), (0.04, -0.12, 1.56)]
    rad = [0.05, 0.11, 0.19, 0.24, 0.26, 0.26, 0.26, 0.25, 0.25, 0.24, 0.24, 0.23, 0.22, 0.22, 0.22]
    body = tube(cx, pts, rad, m1, segs=8, name='coil'); paint(body, m2, lambda p, n: n.z < -0.25 or (p.z > 0.86 and n.y < -0.5) or (p.z < 0.86 and (p.x * 3.1 + p.y * 2.3) % 1.0 < 0.22 and n.z > 0.5))
    ico(cx, (-1.24, 0.24, 0.5), 0.1, cx.mat(cx.c3, 'glow', 1.2), sub=1, jit=0, name='rattle')
    if L.get('wings'): wings(cx, (0.1, 0.42, 1.24), 0.8, 'bat', col=cx.c2, edge=cx.c3)
    ico(cx, hc, hs, m1, name='head'); ico(cx, (0.04, -0.66, 1.5), (0.3, 0.26, 0.2), m1, sub=1, jit=0.03, name='snout'); ico(cx, (0.04, -0.6, 1.4), (0.26, 0.24, 0.1), m2, sub=1, jit=0.02, name='jaw')
    for sg in (-1, 1): ico(cx, (0.04 + sg * 0.1, -0.9, 1.56), 0.03, cx.mat(INK, 'eye'), sub=1, jit=0, name='nostril')
    if L.get('crest'):
        fin = cx.mat(cx.c3, 'soft')
        for i, (y, z, h) in enumerate(((-0.34, 1.9, 0.42), (-0.08, 1.9, 0.5), (0.16, 1.78, 0.44), (0.3, 1.5, 0.36), (0.44, 1.22, 0.3))): octa(cx, (0.04 if i < 3 else 0.08, y, z - 0.14), (0.04 if i < 3 else 0.08, y + 0.22, z - 0.14 + h), 0.36, 0.1, fin, waist=0.4, name='fin', flat=(1, 0, 0))
    if L.get('horns'): horns(cx, hc, hs, L['horns'], 0.9)
    if L.get('gem'): gem(cx, surf(hc, hs, dirv(0, 50))[0] + V((0, -0.04, 0.02)), 0.11)
    eyes(cx, hc, hs, L.get('eyes'), el=14, spread=44, size=1.25)

def cog(cx, c, r, mat, teeth=8, thick=0.12):
    """A toothed wheel, facing the camera."""
    c = V(c); cone(cx, c - V((0, thick / 2, 0)), c + V((0, thick / 2, 0)), r, r, mat, segs=teeth * 2, name='cog')
    for i in range(teeth): a = i / teeth * 360; ob = box(cx, (0, 0, 0), (r * 0.36, thick, r * 0.4), mat, 0.01, name='tooth'); ob.data.transform(Matrix.Translation(c) @ rot(y=a) @ Matrix.Translation((0, 0, r * 1.08)))
    cone(cx, c - V((0, thick * 0.7, 0)), c + V((0, thick * 0.7, 0)), r * 0.34, r * 0.34, cx.mat(mix(cx.c1, INK, 0.5), 'metal'), segs=8, name='hub')

# species that are more than their plan: what each is, for the plan to act on
VARIANT = {'driftcap': 'cap', 'scorchid': 'bloom', 'budlet': 'bud', 'croakwatt': 'frog', 'oraclam': 'clam', 'hearthling': 'hearth', 'wrenchit': 'nurse', 'tomekin': 'book', 'wandlet': 'wand', 'cogling': 'cog'}

def plant(cx):
    L = cx.L; var = VARIANT.get(cx.sp['id']); m1, m2, m3 = cx.mat(cx.c1, 'soft'), cx.mat(cx.c2, 'soft'), cx.mat(cx.c3, 'soft'); hc, hs = (0, 0, 0.66), (0.68, 0.62, 0.6)
    for sg in (-1, 1): ico(cx, (sg * 0.3, -0.16, 0.1), (0.22, 0.3, 0.12), cx.mat(mix(cx.c1, INK, 0.25), 'soft'), sub=1, name='foot')
    if var == 'cap':    # a mushroom: a pale stalk with a face, under a broad spotted cap
        ico(cx, hc, (0.5, 0.48, 0.62), m2, name='stalk'); hs = (0.5, 0.48, 0.62)
        cap = lathe(cx, [(1.0, 1.0), (1.14, 0.98), (1.4, 0.74), (1.6, 0.4)], m1, segs=10, hem=-0.12, name='cap'); ico(cx, (0, 0, 1.06), (0.84, 0.84, 0.08), cx.mat(mix(cx.c2, cx.c3, 0.4), 'soft'), sub=1, jit=0, name='gills')
        for az, el, s in ((-30, 40, 0.15), (30, 52, 0.12), (-80, 46, 0.11), (75, 34, 0.14), (0, 66, 0.1)): p, n = surf((0, 0, 1.08), (0.9, 0.9, 0.66), dirv(az, el)); ico(cx, p, (s, s, s * 0.5), cx.mat(cx.c3, 'glow', 1.0), sub=1, jit=0, r=n.to_track_quat('Z', 'Y').to_matrix().to_4x4(), name='spot')
        motes(cx, [(-0.9, -0.2, 0.7), (0.95, -0.1, 0.5), (0.7, -0.3, 1.0)], 0.05, col=cx.c3)
    else:
        for sg in (-1, 1):
            leaf(cx, (sg * 0.46, 0.05, 0.6), (sg * 1.16, 0.0, 1.0), 0.52, roll=sg * 25); leaf(cx, (sg * 0.5, 0.0, 0.4), (sg * 1.1, -0.16, 0.3), 0.4, roll=sg * 20, col=mix(cx.c2, cx.c1, 0.4))
        body = ico(cx, hc, hs, m1, name='bulb'); paint(body, cx.mat(mix(cx.c1, cx.c2, 0.45), 'soft'), lambda p, n: p.z < 0.42 + 0.1 * math.sin(math.atan2(p.y, p.x) * 6))
        top = V((0.03, 0, 1.56)); tube(cx, [(0, 0, 1.2), (0.0, 0.02, 1.4), top], [0.07, 0.055, 0.045], m2, segs=5, name='stem')
        if var == 'bloom':
            for i in range(6): a = i / 6 * 6.2832; octa(cx, top, top + V((math.cos(a) * 0.5, math.sin(a) * 0.5 - 0.06, 0.26)), 0.3, 0.1, cx.mat(cx.c1 if i % 2 else mix(cx.c1, cx.c2, 0.5), 'soft'), waist=0.55, name='petal')
            flame(cx, top + V((0, 0, 0.04)), 0.5, col=cx.c2)
        elif var == 'bud':
            for i in range(5): a = i / 5 * 6.2832; octa(cx, top - V((0, 0, 0.06)), top + V((math.cos(a) * 0.1, math.sin(a) * 0.1, 0.5)), 0.26, 0.2, m3 if i % 2 else cx.mat(mix(cx.c3, WHITE, 0.3), 'soft'), waist=0.4, name='petal')
            for sg in (-1, 1): leaf(cx, top - V((0, 0, 0.12)), top + V((sg * 0.42, 0, 0.0)), 0.24)
        else:
            for sg in (-1, 1): leaf(cx, top - V((0, 0, 0.04)), top + V((sg * 0.5, -0.04, 0.26)), 0.34, roll=sg * 10)
            ico(cx, top + V((0, -0.02, 0.1)), 0.11, cx.mat(cx.c3, 'glow', 0.8), sub=1, jit=0, name='bud')
    eyes(cx, hc, hs, L.get('eyes'), el=4, spread=28, size=1.0)
    ico(cx, surf(hc, hs, dirv(0, -14))[0], (0.08, 0.04, 0.045), cx.mat(mix(INK, cx.c1, 0.2), 'eye'), sub=1, jit=0, name='mouth')

def fairy(cx):
    L = cx.L; m1, m2 = cx.mat(cx.c1), cx.mat(cx.c2, 'soft'); hc, hs = (0, -0.04, 1.36), (0.54, 0.5, 0.48); bat = L.get('ears') == 'point'
    if bat: wings(cx, (0, 0.2, 1.0), 1.15, 'bat', col=cx.c2, edge=cx.c3)
    else: wings(cx, (0, 0.2, 1.0), 1.2, 'fly', col=cx.c2, edge=cx.c3)
    ico(cx, (0, 0.02, 0.72), (0.28, 0.25, 0.36), m1, name='body'); ico(cx, (0, -0.1, 0.7), (0.18, 0.16, 0.24), m2, sub=1, name='belly')
    for sg in (-1, 1):
        cone(cx, (sg * 0.12, 0, 0.44), (sg * 0.16, -0.06, 0.14), 0.08, 0.05, m1, segs=5, name='leg')
        tube(cx, [(sg * 0.24, 0, 0.9), (sg * 0.42, -0.1, 0.74), (sg * 0.4, -0.22, 0.6)], [0.07, 0.06, 0.05], m1, segs=5, name='arm')
        if not bat:
            a, _ = surf(hc, hs, dirv(sg * 20, 66)); tube(cx, [a - V((0, 0, 0.08)), a + V((sg * 0.14, -0.04, 0.36)), a + V((sg * 0.34, -0.12, 0.46))], [0.03, 0.026, 0.02], cx.mat(mix(cx.c1, INK, 0.35)), segs=4, name='feeler'); ico(cx, a + V((sg * 0.36, -0.13, 0.48)), 0.075, cx.mat(cx.c3, 'glow', 3.0), sub=1, jit=0, name='feeler_tip')
    cx.g = 'head'; ico(cx, hc, hs, m1, name='head')
    if bat: ears(cx, hc, hs, 'point'); ico(cx, (0, -0.5, 1.26), (0.1, 0.06, 0.07), cx.mat(mix(INK, cx.c1, 0.2), 'eye'), sub=1, jit=0, name='nose')
    eyes(cx, hc, hs, L.get('eyes'), el=4, spread=32, size=1.05)
    motes(cx, [(-1.0, -0.3, 0.5), (1.05, -0.2, 0.3), (0.8, -0.4, 1.9), (-0.7, -0.3, 2.0)], 0.06)
    cx.fly = True

def blob(cx):
    L = cx.L; var = VARIANT.get(cx.sp['id']); m1, m2 = cx.mat(cx.c1, 'body'), cx.mat(cx.c2, 'body'); hc, hs = (0, 0, 0.74), (0.7, 0.64, 0.62)
    if var == 'clam':   # a shell ajar, the creature and its pearl inside
        sh = cx.mat(cx.c1, 'horn'); rim = cx.mat(cx.c2, 'horn')
        lo = lathe(cx, [(0.02, 0.5), (0.14, 0.86), (0.36, 1.0)], sh, segs=10, name='shell'); up = lathe(cx, [(0.0, 1.0), (0.2, 0.9), (0.42, 0.6), (0.54, 0.26)], sh, segs=10, name='shell'); up.data.transform(Matrix.Translation((0, 0.5, 0.78)) @ rot(x=-52) @ Matrix.Translation((0, -0.4, 0)))
        for ob in (lo, up): paint(ob, rim, lambda p, n: (math.atan2(p.y, p.x) * 10 / 6.2832) % 1.0 < 0.3)
        hc, hs = (0, -0.1, 0.62), (0.56, 0.5, 0.4); ico(cx, hc, hs, m2, name='body'); gem(cx, (0, 0.1, 1.06), 0.17)
        for i in range(5): az = 180 + (i - 2) * 26; p, n = surf((0, 0.5, 0.9), (0.9, 0.5, 0.7), dirv(az, 40)); octa(cx, p - n * 0.1, p + n * 0.34, 0.16, 0.16, cx.mat(cx.c3, 'horn'), waist=0.25, name='spike')
    else:
        base = ico(cx, (0, 0, 0.4), (0.9, 0.8, 0.42), m1, name='base'); dome = ico(cx, hc, hs, m1, name='dome')
        for ob in (base, dome): paint(ob, m2, lambda p, n: p.z < 0.3 + 0.07 * math.sin(math.atan2(p.y, p.x) * 7))
        for x, y, s in ((-0.98, -0.2, 0.14), (0.9, -0.5, 0.11), (1.04, 0.1, 0.09)): ico(cx, (x, y, s * 0.7), (s, s, s * 0.7), m1, sub=2, jit=0.03, name='drip')
        octa(cx, (-0.36, -0.44, 1.02), (-0.2, -0.52, 1.2), 0.16, 0.05, cx.mat(WHITE, 'glow', 2.0), waist=0.5, name='shine')
        if var == 'frog':
            for sg in (-1, 1): ico(cx, (sg * 0.34, -0.1, 1.28), 0.25, m1, sub=1, jit=0.03, name='brow'); ico(cx, (sg * 0.8, -0.3, 0.2), (0.3, 0.36, 0.18), m1, sub=1, name='foot'); bolt(cx, (sg * 0.5, 0.3, 1.0), 0.5, lean=sg)
        if var == 'hearth': flame(cx, (0, 0, 1.3), 0.7, col=cx.c3)
        elif L.get('gem'): gem(cx, (0, 0, 1.72 if L.get('fly') else 1.4), 0.17); ico(cx, (0, 0, 1.36), (0.2, 0.2, 0.08), m2, sub=1, jit=0, name='setting') if not L.get('fly') else None
        if L.get('horns'): horns(cx, hc, hs, L['horns'], 1.0)
        if L.get('spikes') and var != 'frog': spikes(cx, hc, hs, rows=3, n=5, size=0.8, arc=(20, 78), spread=80, cols=(cx.c2, cx.c3))
    if var == 'frog':
        eyes(cx, (0, -0.1, 1.28), (0.6, 0.32, 0.26), 'cute', el=4, spread=40, size=2.7); ico(cx, surf(hc, hs, dirv(0, 0))[0], (0.34, 0.05, 0.035), cx.mat(mix(INK, cx.c1, 0.2), 'eye'), sub=1, jit=0, name='mouth')
    else: eyes(cx, hc, hs, L.get('eyes'), el=6, spread=30, size=1.0)
    if L.get('eyes') != 'one' and var != 'frog': ico(cx, surf(hc, hs, dirv(0, -16))[0], (0.12, 0.05, 0.04), cx.mat(mix(INK, cx.c1, 0.2), 'eye'), sub=1, jit=0, name='mouth')
    if L.get('fly'): motes(cx, [(-0.95, -0.2, 1.3), (0.9, -0.3, 1.5), (0.7, -0.2, 0.2)], 0.06)

def flourish(cx):
    """A little of its element beside each creature, low and to the side so that it never sets the height of the picture."""
    xs = [v.co.x for ob in cx.parts for v in ob.data.vertices]; x1, x0 = max(xs) * 0.9, min(xs) * 0.9; e = cx.elem; r = cx.r
    if e == 'frost':
        ice = cx.mat(mix(cx.c2, WHITE, 0.55), 'glow', 0.35)
        for dx, h, lean in ((0.0, 0.52, 0.1), (0.2, 0.34, 0.2), (-0.16, 0.26, -0.14)): octa(cx, (x1 + dx, -0.42, -0.02), (x1 + dx + lean, -0.44, h), h * 0.42, h * 0.38, ice, waist=0.45, name='ice')
    elif e == 'fire': motes(cx, [(x1 + 0.05, -0.4, 0.3), (x1 + 0.2, -0.3, 0.72), (x0 - 0.02, -0.4, 1.0)], 0.055, col=mix(cx.c3, (1, 0.45, 0.1), 0.5), glow=4.0)
    elif e == 'volt':
        sp = cx.mat(mix(cx.c3, WHITE, 0.4), 'glow', 4.0)
        for p, s in (((x1 + 0.12, -0.4, 0.9), 0.13), ((x0 - 0.05, -0.4, 0.46), 0.1)):
            p = V(p)
            for d in (V((1, 0, 0)), V((0, 0, 1)), V((0.7, 0, 0.7)), V((-0.7, 0, 0.7))): k = s if abs(d.x * d.z) < 0.1 else s * 0.55; octa(cx, p - d * k, p + d * k, s * 0.22, s * 0.22, sp, waist=0.5, name='spark')
    elif e == 'arcane' and not any(o.name.startswith('wc_mote') for o in cx.parts): motes(cx, [(x1 + 0.1, -0.4, 0.5), (x0 - 0.06, -0.4, 1.1), (x1 + 0.0, -0.3, 1.34)], 0.06)
    elif e == 'void':
        wm = cx.mat(mix(cx.c2, cx.c3, 0.3), 'glow', 1.4)
        for dx, z, s in ((0.04, 0.22, 0.13), (0.2, 0.56, 0.09), (0.08, 0.86, 0.06)): octa(cx, (x1 + dx, -0.36, z - s), (x1 + dx + 0.05, -0.36, z + s * 1.8), s * 1.1, s * 1.1, wm, waist=0.3, name='wisp')
    elif e == 'nature' and cx.sp['plan'] != 'plant':
        for dx, h, lean in ((0.0, 0.42, 0.14), (0.14, 0.3, 0.26), (-0.12, 0.26, -0.1)): leaf(cx, (x1 + dx, -0.42, -0.02), (x1 + dx + lean, -0.44, h), h * 0.5, col=mix(cx.c2 if cx.c2[1] > cx.c2[0] else cx.c3 if cx.c3[1] > cx.c3[0] else (0.44, 0.69, 0.29), INK, 0.1))

PLANS = {'beast': beast, 'bird': bird, 'biped': biped, 'golem': golem, 'ghost': ghost, 'bug': bug, 'serpent': serpent, 'plant': plant, 'fairy': fairy, 'blob': blob}


# ---------------------------------------------------------------- lights, camera, picture
def stage():
    sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE'; sc.render.film_transparent = True
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '8'
    try: sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    except Exception: pass
    ee = sc.eevee
    for k, v in (('taa_render_samples', 48), ('use_shadows', True), ('use_raytracing', False), ('use_fast_gi', True), ('shadow_ray_count', 2), ('shadow_step_count', 6)):
        try: setattr(ee, k, v)
        except Exception: pass
    for name in ('Cube', 'Light', 'Camera'):      # the things a new file starts with
        ob = bpy.data.objects.get(name)
        if ob and not ob.name.startswith('wc'): bpy.data.objects.remove(ob, do_unlink=True)
    def lamp(name, kind, energy, col, direction, angle=2.0):
        ob = bpy.data.objects.get(name)
        if not ob: ob = bpy.data.objects.new(name, bpy.data.lights.new(name, kind)); sc.collection.objects.link(ob)
        ob.data.energy, ob.data.color = energy, col
        if kind == 'SUN': ob.data.angle = math.radians(angle)
        ob.rotation_euler = V(direction).to_track_quat('-Z', 'Y').to_euler(); return ob
    lamp('wc_key', 'SUN', 4.2, (1.0, 0.95, 0.86), (0.62, 0.55, -0.72), 3.0)      # up and to the left, a little in front
    lamp('wc_fill', 'SUN', 0.9, (0.62, 0.72, 1.0), (-0.75, 0.5, -0.15), 20.0)    # cool, from the right
    lamp('wc_rim', 'SUN', 2.2, (0.8, 0.86, 1.0), (-0.35, -0.9, -0.45), 6.0)      # from behind, to pick out the edge
    w = sc.world or bpy.data.worlds.new('wc_world'); sc.world = w
    try: w.use_nodes = True
    except Exception: pass
    nt = w.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground'); geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); ramp = nt.nodes.new('ShaderNodeValToRGB'); mr = nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(geo.outputs['Normal'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], mr.inputs['Value']); mr.inputs['From Min'].default_value = -1; mr.inputs['From Max'].default_value = 1
    nt.links.new(mr.outputs['Result'], ramp.inputs['Fac']); ramp.color_ramp.elements[0].color = (0.05, 0.035, 0.09, 1); ramp.color_ramp.elements[1].color = (0.55, 0.62, 0.85, 1)
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 1.05; nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    cam = bpy.data.objects.get('wc_cam')
    if not cam: cam = bpy.data.objects.new('wc_cam', bpy.data.cameras.new('wc_cam')); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; sc.camera = cam; return cam

def aim(cx, cam, tall, pad):
    """Turn the creature, then put the camera so the creature exactly fills a frame `tall` pixels high. -> (w, h)."""
    sc = bpy.context.scene; R = rot(z=YAW)
    for ob in cx.parts: ob.matrix_world = R
    bpy.context.view_layer.update()
    el = math.radians(9); fwd = V((0, math.cos(el), -math.sin(el))); right = V((1, 0, 0)); up = right.cross(fwd).normalized() * -1
    if up.z < 0: up = -up
    us, vs = [], []
    for ob in cx.parts:
        co = np.empty(len(ob.data.vertices) * 3, dtype=np.float32); ob.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ np.array(R.to_3x3()).T
        us.append(co @ np.array(right)); vs.append(co @ np.array(up))
    u = np.concatenate(us); v = np.concatenate(vs); u0, u1, v0, v1 = u.min(), u.max(), v.min(), v.max(); du, dv = u1 - u0, v1 - v0
    inner = tall - 2 * pad; ppu = inner / dv; w = int(math.ceil(du * ppu)) + 2 * pad; h = tall
    centre = right * (u0 + u1) / 2 + up * (v0 + v1) / 2
    cam.location = centre - fwd * 20; cam.rotation_euler = (-fwd).to_track_quat('Z', 'Y').to_euler() if False else fwd.to_track_quat('-Z', 'Y').to_euler()
    cam.data.ortho_scale = max(w, h) / ppu; cam.data.clip_start, cam.data.clip_end = 0.1, 100
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    return w, h

def outline(px, width, col):
    """Lay one dark line round the creature. px: float RGBA array (h, w, 4), straight alpha."""
    a = px[..., 3]; h, w = a.shape; r = int(math.ceil(width)); pad = np.pad(a, r); grown = np.zeros_like(a)
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            if dx * dx + dy * dy > (width + 0.35) ** 2: continue
            grown = np.maximum(grown, pad[r + dy:r + dy + h, r + dx:r + dx + w])
    out = np.empty_like(px); ia = 1 - a
    for k in range(3): out[..., k] = px[..., k] * a + col[k] * grown * ia
    out[..., 3] = a + grown * ia; nz = out[..., 3] > 1e-4
    for k in range(3): out[..., k][nz] /= out[..., 3][nz]
    return out

def write_png(path, px, colours=256):
    """Write px (float RGBA, rows bottom-up as Blender keeps them) as a palette PNG. Sixty pictures are built into the
    game's one file, so they are kept small: each is cut to `colours` colours (with their alpha), about a fifth the size."""
    import struct, zlib
    a = np.clip(px[::-1] * 255 + 0.5, 0, 255).astype(np.uint8); a[a[..., 3] == 0] = 0; h, w = a.shape[:2]
    flat = a.reshape(-1, 4); packed = flat.view(np.uint32).ravel(); uniq, inv, cnt = np.unique(packed, return_inverse=True, return_counts=True)
    cols = uniq.view(np.uint8).reshape(-1, 4).astype(np.float32)
    if len(uniq) > colours:   # k-means over the distinct colours, weighted by how often each is used; colour counts for less where it is faint
        order = np.argsort(-cnt); seeds = np.unique(np.concatenate([order[:colours // 2], np.linspace(0, len(uniq) - 1, colours).astype(int)]))[:colours]
        cen = cols[seeds].copy(); wt = cnt.astype(np.float32)
        def nearest(cen):
            out = np.empty(len(cols), dtype=np.int64)
            for i in range(0, len(cols), 4096):
                c = cols[i:i + 4096]; al = (c[:, 3:4] / 255) * 0.75 + 0.25; d = ((c[:, None, :3] - cen[None, :, :3]) ** 2).sum(-1) * al ** 2 + (c[:, None, 3] - cen[None, :, 3]) ** 2 * 2
                out[i:i + 4096] = d.argmin(1)
            return out
        for _ in range(12):
            lab = nearest(cen); sw = np.bincount(lab, wt, len(cen)); ok = sw > 0
            for k in range(4): cen[ok, k] = np.bincount(lab, wt * cols[:, k], len(cen))[ok] / sw[ok]
        lab = nearest(cen); pal = np.clip(cen + 0.5, 0, 255).astype(np.uint8)
    else: lab = np.arange(len(uniq)); pal = cols.astype(np.uint8)
    idx = lab[inv].astype(np.uint8).reshape(h, w); raw = np.concatenate([np.zeros((h, 1), np.uint8), idx], axis=1).tobytes()
    def chunk(tag, data): return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 3, 0, 0, 0)) + chunk(b'PLTE', pal[:, :3].tobytes()) + chunk(b'tRNS', pal[:, 3].tobytes()) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))

def shoot(cx, cam, path):
    sc = bpy.context.scene; pad = 4; w, h = aim(cx, cam, TALL * SS, pad * SS); tmp = os.path.join(bpy.app.tempdir, 'wc_tmp.png')
    sc.render.filepath = tmp; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp, check_existing=False); px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
    px = px.reshape(h, w, 4); a = px[..., 3:4].copy()
    px = outline(px, 2.6 * SS, mix(mul(cx.c1, 0.4), INK, 0.5))
    w2, h2 = w // SS, h // SS; px = px[:h2 * SS, :w2 * SS]; prem = px.copy(); prem[..., :3] *= prem[..., 3:4]
    small = prem.reshape(h2, SS, w2, SS, 4).mean(axis=(1, 3)); nz = small[..., 3] > 1e-4
    for k in range(3): small[..., k][nz] /= small[..., 3][nz]
    cols = np.where(small[..., 3].max(axis=0) > 0.02)[0]; small = small[:, cols[0]:cols[-1] + 1]; h2, w2 = small.shape[:2]     # crop the sides; top and bottom are the frame
    write_png(path, small); return w2, h2

def repack(src=OUT):
    """Write the pictures in src again as palette PNGs (for pictures made before write_png was)."""
    for f in sorted(os.listdir(src)):
        if not f.endswith('.png'): continue
        im = bpy.data.images.load(os.path.join(src, f), check_existing=False); w, h = im.size; px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im); write_png(os.path.join(src, f), px.reshape(h, w, 4))


def species():
    with open(os.path.join(HERE, 'species.json')) as f: return {s['id']: s for s in json.load(f)}

def build(sp):
    clear(); cx = Ctx(sp); PLANS[sp['plan']](cx); cx.g = 'fx'; flourish(cx); cx.g = None; return cx

def render(ids=None, out=OUT):
    """Build and render the species named (all with a plan that is written, if none are). -> {id: (w, h)}"""
    all_sp = species(); ids = ids or [i for i, s in all_sp.items() if s['plan'] in PLANS]; cam = stage(); os.makedirs(out, exist_ok=True); done = {}
    for i in ids:
        sp = all_sp[i]
        if sp['plan'] not in PLANS: continue
        cx = build(sp); done[i] = shoot(cx, cam, os.path.join(out, i + '.png'))
    return done

def sheet(path, ids=None, src=OUT, cols=10, bg=(0.15, 0.21, 0.17), scale=1.0):
    """A contact sheet of the pictures in src on the game's ground colour, for looking them over."""
    ids = ids or sorted(f[:-4] for f in os.listdir(src) if f.endswith('.png')); cell = int(TALL * 1.25); rows = (len(ids) + cols - 1) // cols
    cv = np.empty((rows * cell, cols * cell, 4), dtype=np.float32); cv[..., :3] = bg; cv[..., 3] = 1
    for k, i in enumerate(ids):
        im = bpy.data.images.load(os.path.join(src, i + '.png'), check_existing=False); w, h = im.size; px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im); px = px.reshape(h, w, 4)
        if w > cell: px = px[:, (w - cell) // 2:(w - cell) // 2 + cell]; w = cell
        x0 = (k % cols) * cell + (cell - w) // 2; y0 = (rows - 1 - k // cols) * cell + 8; a = px[..., 3:4]
        cv[y0:y0 + h, x0:x0 + w, :3] = cv[y0:y0 + h, x0:x0 + w, :3] * (1 - a) + px[..., :3] * a
    if scale != 1.0:
        st = int(round(1 / scale)); cv = cv[:cv.shape[0] // st * st, :cv.shape[1] // st * st].reshape(cv.shape[0] // st, st, cv.shape[1] // st, st, 4).mean(axis=(1, 3))
    out = bpy.data.images.new('wc_sheet', cv.shape[1], cv.shape[0], alpha=True); out.pixels.foreach_set(cv.ravel()); out.filepath_raw = path; out.file_format = 'PNG'; out.save(); bpy.data.images.remove(out)
    return cv.shape[1], cv.shape[0]

# ---------------------------------------------------------------- poses, and the strip of frames the game animates
# A creature is not rigged. It is a handful of solids, each of which knows its group (head, tail, legL, wingR...), and
# a pose turns each group about a joint, or bends the whole creature where it has no joints (a snake, a ghost, a blob).
# The game plays these as frames: FRONT from the front, BACK the same creature seen from behind, for the fight.
FRONT, BACK = ('idle', 'w1', 'w2', 'atk', 'eat'), ('b', 'bw1', 'bw2', 'batk')
ANIM = os.path.join(ROOT, 'art', 'anim')
ANIM_S = 10           # pixels to the art unit in a strip (the single pictures are 16); the game is told the same (src/gfx/anim.js)
SIDED = ('leg', 'hleg', 'arm', 'wing')

def about(p, M): return Matrix.Translation(V(p)) @ M @ Matrix.Translation(-V(p))
def lift(z=0.0, y=0.0, x=0.0): return Matrix.Translation((x, y, z))
def groups(cx):
    G = {}
    for ob in cx.parts:
        g = ob.get('g', 'body')
        if g in SIDED: g += 'R' if sum(v.co.x for v in ob.data.vertices) > 0 else 'L'
        G.setdefault(g, []).append(ob)
    return G
def move(obs, M):
    for ob in obs: ob.data.transform(M)
def deform(obs, fn):
    for ob in obs:
        n = len(ob.data.vertices); co = np.empty(n * 3, dtype=np.float32); ob.data.vertices.foreach_get('co', co)
        ob.data.vertices.foreach_set('co', fn(co.reshape(-1, 3).astype(np.float64)).astype(np.float32).ravel()); ob.data.update()
def bend(obs, z0, z1, deg, axis='x', y0=0.0):
    """Lean everything above z0 over, a little at z0 and by deg from z1 up: forwards (axis x) or to the side (axis y)."""
    def fn(co):
        t = np.clip((co[:, 2] - z0) / (z1 - z0), 0, 1); t = t * t * (3 - 2 * t); a = np.radians(deg) * t; c, s = np.cos(a), np.sin(a); z = co[:, 2] - z0
        if axis == 'x': y = co[:, 1] - y0; co[:, 1], co[:, 2] = y0 + y * c - z * s, z0 + y * s + z * c
        else: x = co[:, 0].copy(); co[:, 0], co[:, 2] = x * c + z * s, z0 - x * s + z * c
        return co
    deform(obs, fn)
def squash(obs, k):
    """Shorter and wider (k < 1) or taller and thinner, feet where they were."""
    w = 1 / math.sqrt(k); move(obs, Matrix.Diagonal((w, w, k, 1)))

def pose(cx, name):
    """Put a built creature into one of the poses of FRONT (a pose of BACK is the same pose, seen from behind).
    Forwards is -y. rot(x=a) about a joint tips what is above it forwards, and swings what hangs below it back."""
    base = {'b': 'idle', 'bw1': 'w1', 'bw2': 'w2', 'batk': 'atk'}.get(name, name)
    if base == 'idle': return
    G = groups(cx); g = lambda *ks: [ob for k in ks for ob in G.get(k, [])]; plan = cx.sp['plan']; fly = cx.fly or plan in ('ghost', 'fairy')
    live = [ob for ob in cx.parts if ob.get('g') != 'fx']; limbs = set(g('legL', 'legR', 'hlegL', 'hlegR')); upper = [ob for ob in live if ob not in limbs]
    walk = base in ('w1', 'w2'); s = -1 if base == 'w2' else 1; atk, eat = base == 'atk', base == 'eat'
    R = lambda p, x=0, y=0, z=0: about(p, rot(x, y, z)); side = lambda k: ((k + 'R', 1), (k + 'L', -1))
    def flap(root, a):      # wings up (a > 0) or down
        for k, sg in side('wing'): move(g(k), R(root, y=-sg * a))
    def step(hip, a, up=0.06):   # one leg forward and lifted, the other back
        for k, sg in side('leg'): h = (sg * hip[0], hip[1], hip[2]); move(g(k), lift(up if sg * s > 0 else 0) @ R(h, x=-a * sg * s))

    if plan == 'beast':
        neck, hip, tl, wr = (0, 0.1, 1.0), (0.27, -0.3, 0.74), (-0.3, 0.5, 0.3), (0, 0.5, 0.95)
        if walk:
            step(hip, 24, 0.08); move(g('hlegR'), lift(y=0.05 * s)); move(g('hlegL'), lift(y=-0.05 * s))
            move(g('head'), R(neck, y=-5 * s)); move(g('tail'), R(tl, z=16 * s)); flap(wr, 8 * s); move(upper, lift(0.03) @ R((0, 0, 0.3), y=4 * s))
        elif atk:
            move(g('head'), lift(y=-0.1) @ R(neck, x=-10, y=-6)); move(g('tail'), R(tl, x=-30)); flap(wr, 26)
            move(g('legR'), lift(0.24, -0.12, 0.12) @ R(hip, x=-112)); move(g('legL'), lift(0, -0.08)); move(upper, lift(0.05, -0.2) @ R((0, 0.3, 0.2), x=16))
        elif eat:
            move(g('head'), lift(-0.2, -0.1) @ R(neck, x=34)); move(g('tail'), R(tl, x=-14)); move(upper, R((0, 0.3, 0.2), x=10))
    elif plan == 'bird':
        neck, hip, tl = (0, 0, 1.05), (0.24, -0.08, 0.34), (-0.1, 0.5, 0.56); sh = lambda sg: (sg * 0.5, 0.12, 1.0)
        def spread(a):
            for k, sg in side('wing'): move(g(k), R(sh(sg), y=-sg * a))
        if walk: step(hip, 22, 0.08); move(g('head'), lift(y=-0.04 * s) @ R(neck, y=-4 * s)); move(g('tail'), R(tl, z=10 * s)); spread(6 if s > 0 else 0); move(upper, lift(0.03) @ R((0, 0, 0.3), y=5 * s))
        elif atk: spread(78); move(g('head'), lift(y=-0.08) @ R(neck, x=16)); move(g('tail'), R(tl, x=-20)); move(live, lift(0.1, -0.1) @ R((0, 0, 0.35), x=10))
        elif eat: move(g('head'), R(neck, x=34)); move(g('tail'), R(tl, x=-24)); move(upper, lift(-0.04, -0.06) @ R((0, 0, 0.4), x=40))
    elif plan == 'biped':
        neck, hip, tl, wr = (0, 0, 1.05), (0.22, 0.05, 0.52), (-0.2, 0.36, 0.5), (0, 0.36, 1.0); sh = lambda sg: (sg * 0.4, 0, 0.92)
        if walk:
            step(hip, 26, 0.05)
            for k, sg in side('arm'): move(g(k), R(sh(sg), x=24 * sg * s))
            move(g('head'), R(neck, y=-3 * s)); move(g('tail'), R(tl, z=14 * s)); flap(wr, 8 * s); move(upper, lift(0.03) @ R((0, 0, 0.3), y=3 * s))
        elif atk:
            move(g('armR'), R(sh(1), x=-104)); move(g('armL'), R(sh(-1), x=28)); move(g('legR'), R((hip[0], hip[1], hip[2]), x=14)); move(g('legL'), R((-hip[0], hip[1], hip[2]), x=-14))
            move(g('tail'), R(tl, x=-24)); flap(wr, 24); move(upper, lift(0.0, -0.1) @ R((0, 0.05, 0.5), x=11))
        elif eat:
            for k, sg in side('arm'): move(g(k), R(sh(sg), x=-34))
            move(g('head'), R(neck, x=26)); move(upper, R((0, 0.05, 0.5), x=30))
    elif plan == 'golem':
        neck, hip = (0, 0, 1.4), (0.3, 0.05, 0.48); sh = lambda sg: (sg * 0.74, 0.05, 1.3)
        if walk:
            step(hip, 12, 0.1)
            for k, sg in side('arm'): move(g(k), R(sh(sg), x=16 * sg * s))
            move(upper, lift(0.02) @ R((0, 0, 0.5), y=5 * s))
        elif atk: move(g('armR'), R(sh(1), x=-142)); move(g('armL'), R(sh(-1), x=22)); move(g('head'), R(neck, x=-6)); move(upper, lift(0, -0.08) @ R((0, 0.05, 0.5), x=10))
        elif eat:
            for k, sg in side('arm'): move(g(k), R(sh(sg), x=-14))
            move(g('head'), R(neck, x=24)); move(upper, R((0, 0.05, 0.5), x=16))
    elif plan == 'ghost':
        sh = lambda sg: (sg * 0.56, -0.1, 1.02)
        if walk:
            for k, sg in side('arm'): move(g(k), R(sh(sg), x=-18 * sg * s))
            bend(live, 0.2, 1.7, 9 * s, 'y'); move(live, lift(0.05 * s))
        elif atk:
            for k, sg in side('arm'): move(g(k), R(sh(sg), x=-74, y=-sg * 10))
            bend(live, 0.3, 1.6, 16); squash(live, 1.06); move(live, lift(0.05, -0.1))
        elif eat: bend(live, 0.3, 1.5, 36); move(live, lift(-0.1, -0.05))
    elif plan == 'bug':
        neck, wr = (0, 0, 1.0), (0, 0.22, 1.02)
        legs = {sg: sorted(g(k), key=lambda ob: sum(v.co.y for v in ob.data.vertices) / len(ob.data.vertices)) for k, sg in side('leg')}
        if walk:
            if fly: flap(wr, 18 if s > 0 else -14); move(live, lift(0.05 * s))
            else:
                for sg, obs in legs.items():
                    for i, ob in enumerate(obs): up = (i + (sg > 0)) % 2 == (s > 0); move([ob], lift(0.1 if up else 0) @ R((sg * 0.3, 0, 0.9), z=sg * (13 if up else -9)))
                flap(wr, 6 * s); move(upper, lift(0.02) @ R((0, 0, 0.3), y=3 * s))
        elif atk:
            flap(wr, 30); move(g('head'), lift(y=-0.05) @ R(neck, x=-10))
            if not fly:
                for sg, obs in legs.items(): move(obs[:1], lift(0.22, -0.06) @ R((sg * 0.3, -0.1, 0.9), x=-34))
            move(upper, lift(0.03, -0.12) @ R((0, 0.3, 0.3), x=14))
        elif eat: move(g('head'), lift(-0.1, -0.04) @ R(neck, x=28)); move(upper, lift(-0.12 if fly else 0) @ R((0, 0.3, 0.3), x=13))
    elif plan == 'serpent':
        if walk: bend(live, 0.3, 1.7, 10 * s, 'y'); deform(live, lambda co: co + np.stack([0.07 * s * np.sin(co[:, 1] * 3.2) * (co[:, 2] < 0.75), 0 * co[:, 1], 0 * co[:, 2]], axis=1))
        elif atk: bend(live, 0.85, 1.4, 34, y0=0.15); move(live, lift(0, -0.08))
        elif eat: bend(live, 0.7, 1.35, 56, y0=0.1)
    elif plan == 'plant':
        if walk: step((0.3, -0.16, 0.2), 20, 0.07); bend(upper, 0.15, 1.5, 7 * s, 'y'); move(upper, lift(0.03))
        elif atk: bend(upper, 0.25, 1.3, 22); squash(upper, 1.08); move(live, lift(0.03, -0.08))
        elif eat: bend(upper, 0.2, 1.1, 20); squash(upper, 0.94)
    elif plan == 'fairy':
        neck, wr = (0, 0, 1.05), (0, 0.2, 1.0); sh = lambda sg: (sg * 0.24, 0, 0.9)
        if walk:
            flap(wr, 18 if s > 0 else -14); move(live, lift(0.05 * s))
            for k, sg in side('leg'): move(g(k), R((sg * 0.12, 0, 0.44), x=8 * sg * s))
        elif atk:
            for k, sg in side('arm'): move(g(k), R(sh(sg), x=-88))
            flap(wr, 28); move(live, lift(0.04, -0.1) @ R((0, 0, 0.6), x=12))
        elif eat: move(g('head'), R(neck, x=20)); flap(wr, 14); move(live, lift(-0.16) @ R((0, 0, 0.5), x=24))
    else:   # blob
        if walk:
            squash(live, 0.86 if s > 0 else 1.13)
            if s < 0: move(live, lift(0.1))
        elif atk: bend(live, 0.1, 1.2, 22); squash(live, 1.14); move(live, lift(0.05, -0.12))
        elif eat: squash(live, 0.84); bend(live, 0.1, 1.0, 22)
    for ob in live: ob.data.update()

def extent(cx, yaw, el):
    """Turn the creature and say where it lies as the camera sees it. -> (fwd, right, up, (u0, u1, v0, v1))"""
    Rm = rot(z=yaw)
    for ob in cx.parts: ob.matrix_world = Rm
    bpy.context.view_layer.update()
    e = math.radians(el); fwd = V((0, math.cos(e), -math.sin(e))); right = V((1, 0, 0)); up = fwd.cross(right).normalized()
    if up.z < 0: up = -up
    us, vs = [], []
    for ob in cx.parts:
        co = np.empty(len(ob.data.vertices) * 3, dtype=np.float32); ob.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ np.array(Rm.to_3x3()).T
        us.append(co @ np.array(right)); vs.append(co @ np.array(up))
    u = np.concatenate(us); v = np.concatenate(vs); return fwd, right, up, (float(u.min()), float(u.max()), float(v.min()), float(v.max()))

def strip(path, frames, inner, pad, el=9, ss=3, line=1.6, ink=None, colours=192, room=(2.0, 1.5)):
    """Render frames side by side into one picture, every frame to the same scale and standing on the same line.
    frames: [(make, yaw, anchor)]. make() -> a built, posed Ctx. The first frame sets the scale: it stands `inner` pixels
    tall, `pad` above the bottom edge. A frame with anchor set gives the centre line and the ground for those after it
    (the first frame of each view). Cells are then cut down together to what the widest and tallest frame needs,
    still centred on that line, so a frame is cell k of n across the picture. -> (cell width, height, frames)"""
    cam = stage(); sc = bpy.context.scene; cells = []; ppu = None
    try: sc.eevee.taa_render_samples = 16
    except Exception: pass
    for make, yaw, anchor in frames:
        cx = make(); fwd, right, up, (u0, u1, v0, v1) = extent(cx, yaw, el)
        if ppu is None: ppu = inner / (v1 - v0); W = int(math.ceil(max((u1 - u0) * room[0], (v1 - v0) * 1.3) * ppu / 2)) * 2 + 8; H = int(math.ceil((v1 - v0) * room[1] * ppu + 2 * pad))
        if anchor: cu, g0 = (u0 + u1) / 2, v0
        centre = right * cu + up * (g0 + (H / 2 - pad) / ppu); cam.location = centre - fwd * 20; cam.rotation_euler = fwd.to_track_quat('-Z', 'Y').to_euler()
        cam.data.ortho_scale = max(W, H) / ppu; cam.data.clip_start, cam.data.clip_end = 0.1, 100
        w, h = W * ss, H * ss; sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
        tmp = os.path.join(bpy.app.tempdir, 'wc_strip.png'); sc.render.filepath = tmp; bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(tmp, check_existing=False); px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
        px = outline(px.reshape(h, w, 4), line * ss, ink(cx) if ink else mix(mul(cx.c1, 0.4), INK, 0.5)); px[..., :3] *= px[..., 3:4]
        small = px.reshape(H, ss, W, ss, 4).mean(axis=(1, 3)); nz = small[..., 3] > 1e-4
        for k in range(3): small[..., k][nz] /= small[..., 3][nz]
        cells.append(small)
    A = np.max([c[..., 3] for c in cells], axis=0) > 0.02; rows = np.where(A.any(axis=1))[0]; cols = np.where(A.any(axis=0))[0]
    if cols[0] == 0 or cols[-1] == W - 1 or rows[-1] == H - 1: print('strip: a frame runs off its cell:', path)
    half = int(max(W / 2 - cols[0], cols[-1] + 1 - W / 2)) + 1; x0, x1 = max(0, W // 2 - half), min(W, W // 2 + half); top = min(H, rows[-1] + 2)
    write_png(path, np.concatenate([c[:top, x0:x1] for c in cells], axis=1), colours); return x1 - x0, top, len(cells)

def anim(ids=None, out=ANIM):
    """Render the strip of frames (FRONT then BACK) of the species named, all of them if none are. -> {id: (cell w, h, n)}"""
    all_sp = species(); ids = ids or [i for i, sp in all_sp.items() if sp['plan'] in PLANS]; os.makedirs(out, exist_ok=True); done = {}; k = ANIM_S / 16
    for i in ids:
        sp = all_sp[i]
        def make(name, sp=sp): cx = build(sp); pose(cx, name); return cx
        frames = [(lambda n=n: make(n), YAW, j == 0) for j, n in enumerate(FRONT)] + [(lambda n=n: make(n), 180 - YAW, j == 0) for j, n in enumerate(BACK)]
        done[i] = strip(os.path.join(out, i + '.png'), frames, (TALL - 8) * k, 4 * k); print(i, done[i], flush=True)
    return done

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if args[:1] == ['anim']: print(anim(None if args[1:] in ([], ['all']) else args[1:]))
    else: print(render(None if not args or args == ['all'] else args))
