# Wild Chorus: everything that is not a creature. Builds each component, forged item, charm, relic, boon, world prop,
# person and emblem as a faceted low-poly model and renders it, with the same solids, lights and outline as the
# creatures (creatures.py is the kit this stands on).
#
#   blender -b -P tools/blender/things.py -- all              every thing
#   blender -b -P tools/blender/things.py -- item relic       whole groups
#   blender -b -P tools/blender/things.py -- i_fang r_tent    some of them
#   blender -b -P tools/blender/things.py -- anim npc         the people's frames of movement (art/anim/)
#
# or, inside a running Blender:  import things; things.render(['i_fang'])
#
# Pictures in full colour go to art/things/<frame>.png; emblems, which the game tints (a trait chip is grey until its
# trait wakes), are modelled in white clay and go to art/glyphs/<frame>.png. <frame> is the name the game already
# draws by (i_fang, r_tent, tree, npc0_3...); a forged item is it_<a>_<b> in the order the forge lists its components.
import bpy, bmesh, math, os, sys, zlib
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path: sys.path.insert(0, HERE)
import creatures as K
from creatures import V, hexrgb, mix, mul, WHITE, BLACK, INK, rot, ico, octa, cone, tube, box, fan, lathe, paint, surf, dirv, cog, leaf, motes

ART = os.path.join(K.ROOT, 'art')
SS = 4                 # rendered this many times finer, then averaged down: these pictures are small
PEOPLE_S = 8           # pixels to the art unit in a person's strip of frames (their single pictures are 7); src/gfx/anim.js is told the same
# how each group is framed. box: fitted inside a square of `size` pixels (the game draws these 7 art units wide).
# tall: `u` art units tall (given per thing) at `ppu` pixels to the unit, standing on the bottom edge, sides cropped.
# Sizes are kept modest on purpose: all of this shares the game's one 2048-pixel atlas with every creature on screen.
GROUPS = {
    'item': dict(dir='things', fit='box', size=80), 'relic': dict(dir='things', fit='box', size=72), 'boon': dict(dir='things', fit='box', size=72),
    'charm': dict(dir='things', fit='tall', ppu=7), 'prop': dict(dir='things', fit='tall', ppu=7), 'npc': dict(dir='things', fit='tall', ppu=7),
    'glyph': dict(dir='glyphs', fit='box', size=56, yaw=10, el=6, line=1.4), 'clayprop': dict(dir='glyphs', fit='tall', ppu=7),
}
THINGS = {}

BONE, BONE_D, GOLD, GOLD_D, STEEL, IRON = '#f1e8d0', '#c9b990', '#ffc94a', '#c98a1e', '#b4c2d2', '#5d6878'
LEATH, LEATH_D, FUR, FUR_L, WOOD, WOOD_D, STONE, STONE_D = '#8a5a34', '#5e3b20', '#a8703a', '#e6c690', '#8a5c34', '#5c3a1e', '#8a8f9a', '#5f6470'
RED, BLOOD, PINK, GREEN, LEAF, BLUE, CYAN, VIOLET, NIGHT, CLAY = '#e0453a', '#b81f3a', '#ff8ad8', '#4c9a4a', '#7ddc5a', '#4d8dff', '#73d7f6', '#9a6bff', '#2a2440', '#ffffff'
TALON = '#3b4058'
EL = dict(fire='#ff7a3d', nature='#7ddc5a', volt='#ffe14d', steel='#b9c8d8', frost='#73d7f6', arcane='#ff8ad8', void='#9a6bff')


# ---------------------------------------------------------------- the kit, by colour
def cl(c): return hexrgb(c) if isinstance(c, str) else c

class Th(K.Ctx):
    """What one thing is being built from. clay: every material comes out white, for the game to tint."""
    def __init__(self, name, clay=False):
        super().__init__({'seed': zlib.crc32(name.encode()) & 0xffff, 'col': ['#888888'] * 3, 'elem': 'none', 'look': {}})
        self.name, self.clay = name, clay
    def m(self, col, kind='body', emit=0.0):
        if self.clay: return self.mat((0.2, 0.2, 0.2), 'flat') if kind == 'flat' else self.mat((1, 1, 1), 'soft')   # white clay, lit and shaded: the game's tint is its colour
        return self.mat(cl(col), kind, emit)

def tf(ob, M): ob.data.transform(M); return ob
def T(x=0, y=0, z=0): return Matrix.Translation((x, y, z))
def S(k, ky=None, kz=None): return Matrix.Diagonal((k, k if ky is None else ky, k if kz is None else kz, 1))
class grp:
    """with grp(cx, M): everything built inside is moved by M afterwards."""
    def __init__(self, cx, M): self.cx, self.M = cx, M
    def __enter__(self): self.n = len(self.cx.parts); return self
    def __exit__(self, *a):
        for ob in self.cx.parts[self.n:]: ob.data.transform(self.M)

def B(cx, c, s, col, kind='body', emit=0.0, sub=2, jit=0.04, r=None): return ico(cx, c, s, cx.m(col, kind, emit), sub=sub, jit=jit, r=r)
def O(cx, a, b, w, t, col, kind='body', emit=0.0, waist=0.35, flat=None, roll=0): return octa(cx, a, b, w, t, cx.m(col, kind, emit), waist=waist, roll=roll, flat=flat)
def R(cx, a, b, r1, r2, col, kind='body', emit=0.0, segs=6, roll=0): return cone(cx, a, b, r1, r2, cx.m(col, kind, emit), segs=segs, roll=roll)
def P(cx, pts, radii, col, kind='body', emit=0.0, segs=6, flat=1.0): return tube(cx, pts, radii, cx.m(col, kind, emit), segs=segs, flat=flat)
def X(cx, c, size, col, kind='body', emit=0.0, bevel=0.06, r=None, jit=0.0): return tf(box(cx, (0, 0, 0), size, cx.m(col, kind, emit), bevel, None, jit), T(*c) @ (r or Matrix.Identity(4)))
def L(cx, profile, col, kind='body', emit=0.0, segs=10, at=(0, 0, 0), r=None, jit=0.02, hem=0.0): return tf(lathe(cx, profile, cx.m(col, kind, emit), segs=segs, hem=hem, jit=jit), T(*at) @ (r or Matrix.Identity(4)))

def ring(cx, c, rad, r, col, kind='metal', emit=0.0, n=12, segs=5, axis='y', arc=(0, 360), flat=1.0):
    """A hoop of radius rad round c, r thick, lying across `axis`; arc cuts it short."""
    c = V(c); steps = max(2, int(round(n * (arc[1] - arc[0]) / 360))); pts = []
    for i in range(steps + 1):
        a = math.radians(arc[0] + (arc[1] - arc[0]) * i / steps); u, w = math.cos(a) * rad, math.sin(a) * rad
        pts.append(c + (V((u, 0, w)) if axis == 'y' else V((u, w, 0)) if axis == 'z' else V((0, u, w))))
    return tube(cx, pts, [r] * len(pts), cx.m(col, kind, emit), segs=segs, flat=flat, name='ring')

def disc(cx, c, r, t, col, kind='metal', emit=0.0, segs=10, axis=(0, 1, 0), r2=None):
    c = V(c); ax = V(axis).normalized() * t / 2; return cone(cx, c - ax, c + ax, r, r if r2 is None else r2, cx.m(col, kind, emit), segs=segs, name='disc')

def plate(cx, pts, t, col, kind='body', emit=0.0, y=0.0, bevel=0.0, dome=0.0, r=None):
    """A flat shape cut from a sheet t thick: pts are (x, z) as the camera sees them. bevel cuts the front edge,
    dome raises the middle of the face so that it is facets and not one flat pane."""
    bm = bmesh.new(); front = [bm.verts.new((x, -t / 2, z)) for x, z in pts]; back = [bm.verts.new((x, t / 2, z)) for x, z in pts]; n = len(pts)
    bm.faces.new(front); bm.faces.new(back[::-1])
    for i in range(n): j = (i + 1) % n; bm.faces.new((front[j], front[i], back[i], back[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); fs = set(front)
    if bevel: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.verts[0] in fs and e.verts[1] in fs], offset=bevel, segments=1, affect='EDGES', profile=0.5)
    if dome:
        bm.normal_update(); f = max((f for f in bm.faces if f.normal.y < -0.9), key=lambda f: len(f.verts))
        for v in bmesh.ops.poke(bm, faces=[f])['verts']: v.co.y -= dome
    bm.normal_update(); bm.transform(T(0, y, 0) @ (r or Matrix.Identity(4))); return cx.add('plate', bm, cx.m(col, kind, emit))

# outlines for plate, all about c and r across
def at(pts, r=1.0, c=(0, 0), sx=1.0): return [(c[0] + x * r * sx, c[1] + z * r) for x, z in pts]
def ngon(n, r=1.0, c=(0, 0), a0=90, sx=1.0): return [(c[0] + math.cos(math.radians(a0 + i * 360 / n)) * r * sx, c[1] + math.sin(math.radians(a0 + i * 360 / n)) * r) for i in range(n)]
def starpts(n, r1, r2, c=(0, 0), a0=90): return [(c[0] + math.cos(math.radians(a0 + i * 180 / n)) * (r2 if i % 2 else r1), c[1] + math.sin(math.radians(a0 + i * 180 / n)) * (r2 if i % 2 else r1)) for i in range(2 * n)]
HEART = [(0, -1), (0.55, -0.45), (0.95, 0.1), (1.0, 0.5), (0.8, 0.85), (0.5, 0.98), (0.2, 0.88), (0, 0.62), (-0.2, 0.88), (-0.5, 0.98), (-0.8, 0.85), (-1.0, 0.5), (-0.95, 0.1), (-0.55, -0.45)]
SHIELD = [(-1, 0.72), (0, 0.9), (1, 0.72), (1, -0.05), (0.62, -0.62), (0, -1), (-0.62, -0.62), (-1, -0.05)]
DROP = [(0, 1), (0.45, 0.2), (0.6, -0.3), (0.42, -0.75), (0, -0.95), (-0.42, -0.75), (-0.6, -0.3), (-0.45, 0.2)]
LEAFS = [(0, -1), (0.5, -0.45), (0.62, 0.1), (0.4, 0.6), (0, 1), (-0.4, 0.6), (-0.62, 0.1), (-0.5, -0.45)]
BOLT = [(0.15, 1.0), (-0.6, -0.08), (-0.1, -0.08), (-0.35, -1.0), (0.6, 0.2), (0.12, 0.2), (0.55, 1.0)]
FLAME = [(0, -1.0), (0.6, -0.72), (0.82, -0.1), (0.62, 0.42), (0.42, 0.08), (0.3, 0.6), (0.02, 1.05), (-0.18, 0.5), (-0.46, 0.22), (-0.52, 0.6), (-0.82, -0.1), (-0.6, -0.72)]
MOON = [(math.cos(math.radians(a)), math.sin(math.radians(a))) for a in range(60, 301, 30)] + [(0.45 + 0.867 * math.cos(math.radians(a)), 0.867 * math.sin(math.radians(a))) for a in (245, 215, 180, 145, 115)]
ARROW = [(0, 1), (0.8, 0.1), (0.32, 0.1), (0.32, -1), (-0.32, -1), (-0.32, 0.1), (-0.8, 0.1)]

def thing(name, group, **o):
    def deco(fn): THINGS[name] = dict(fn=fn, group=group, **o); return fn
    return deco


# ---------------------------------------------------------------- emblems: one shape for each trait, used on crests, banners and as glyphs
def em_fire(cx, c, r, y, col, kind, emit):
    plate(cx, at(FLAME, r, c), 0.2 * r, col, kind, emit, y=y, bevel=0.05 * r, dome=0.12 * r)
    plate(cx, at(DROP, r * 0.42, (c[0] + 0.02 * r, c[1] - 0.42 * r)), 0.1 * r, mix(cl(col), WHITE, 0.55), kind, emit * 1.6, y=y - 0.2 * r, dome=0.06 * r)
def em_nature(cx, c, r, y, col, kind, emit):
    with grp(cx, T(c[0], 0, c[1]) @ rot(y=-38) @ T(-c[0], 0, -c[1])):
        plate(cx, at(LEAFS, r, c, 0.95), 0.18 * r, col, kind, emit, y=y, bevel=0.05 * r, dome=0.14 * r)
        X(cx, (c[0], y - 0.18 * r, c[1] - 0.1 * r), (0.09 * r, 0.08 * r, 2.2 * r), mix(cl(col), INK, 0.45), kind, emit * 0.5, bevel=0.01)
def em_volt(cx, c, r, y, col, kind, emit): plate(cx, at(BOLT, r, c), 0.2 * r, col, kind, emit, y=y, bevel=0.05 * r)
def em_steel(cx, c, r, y, col, kind, emit):
    n = len(cx.parts); cog(cx, (c[0], y, c[1]), r * 0.66, cx.m(col, 'metal' if kind != 'glow' else kind, emit), teeth=8, thick=0.2 * r)
    cx.parts[-1].data.materials[0] = cx.m(mix(cl(col), INK, 0.6), kind)
def em_frost(cx, c, r, y, col, kind, emit):
    p = V((c[0], y, c[1]))
    for i in range(3):
        a = math.radians(90 + i * 60); d = V((math.cos(a), 0, math.sin(a)))
        O(cx, p - d * r, p + d * r, 0.26 * r, 0.16 * r, col, kind, emit, waist=0.5, flat=(0, 1, 0))
        for s in (-1, 1):
            for b in (-1, 1):
                e = math.radians(90 + i * 60 + b * 52); q = p + d * s * r * 0.55; O(cx, q, q + V((math.cos(e), 0, math.sin(e))) * s * r * 0.36, 0.14 * r, 0.1 * r, col, kind, emit, waist=0.4, flat=(0, 1, 0))
def em_arcane(cx, c, r, y, col, kind, emit): plate(cx, starpts(5, r, r * 0.44, c), 0.2 * r, col, kind, emit, y=y, bevel=0.04 * r, dome=0.2 * r)
def em_void(cx, c, r, y, col, kind, emit):
    p = (c[0], y, c[1]); ring(cx, p, r * 0.8, r * 0.15, col, kind, emit, n=8, arc=(30, 330)); ring(cx, p, r * 0.36, r * 0.13, col, kind, emit, n=6, arc=(-150, 150))
    B(cx, p, r * 0.13, mix(cl(col), WHITE, 0.5), kind, emit * 1.5, sub=1)
EMBLEM = dict(fire=em_fire, nature=em_nature, volt=em_volt, steel=em_steel, frost=em_frost, arcane=em_arcane, void=em_void)


# ---------------------------------------------------------------- the seven components, as parts other things are made of
def p_fang(cx, col=BONE, wrap=LEATH):
    P(cx, [(-0.5, 0, 0.2), (-0.44, 0, 0.7), (-0.22, 0, 1.2), (0.14, 0, 1.62), (0.62, 0, 1.92)], [0.4, 0.38, 0.3, 0.17, 0.02], col, 'horn')
    if wrap: P(cx, [(-0.52, 0, 0.03), (-0.5, 0, 0.42)], [0.46, 0.47], wrap, 'soft'); ring(cx, (-0.5, 0, 0.44), 0.44, 0.05, GOLD, axis='z', n=8)
def p_claws(cx, col=TALON, n=3, base=FUR):
    for i in range(n):
        k = i - (n - 1) / 2; P(cx, [(k * 0.5, 0.05, 0.45), (k * 0.6 - 0.12, 0, 1.05), (k * 0.6 + 0.08, -0.08, 1.55), (k * 0.55 + 0.5, -0.12, 1.92)], [0.21, 0.19, 0.12, 0.012], col, 'horn')
    if base: B(cx, (0, 0.08, 0.38), (0.92, 0.44, 0.36), base, 'soft')
def p_orb(cx, c, r, col, emit=0.5, stand=True):
    c = V(c); B(cx, c, r, col, 'horn', emit, sub=2, jit=0.02); d = V((-0.5, -0.75, 0.45)).normalized()
    B(cx, c + d * r * 0.95, (r * 0.2, r * 0.12, r * 0.14), WHITE, 'glow', 3.0, sub=1, jit=0)
    if stand: L(cx, [(0, 0.62 * r), (0.12 * r, 0.7 * r), (0.26 * r, 0.42 * r), (0.4 * r, 0.56 * r)], GOLD, 'metal', segs=8, at=(c.x, c.y, c.z - r * 1.32))
def p_bell(cx, col=GOLD, k=1.0, c=(0, 0, 0), clap=GOLD_D):
    with grp(cx, T(*c) @ S(k)):
        L(cx, [(0.3, 0.88), (0.4, 0.8), (0.62, 0.62), (0.98, 0.5), (1.3, 0.42), (1.52, 0.27)], col, 'metal', segs=10); ring(cx, (0, 0, 0.32), 0.88, 0.07, mix(cl(col), WHITE, 0.3), axis='z')
        B(cx, (0, 0, 0.18), 0.21, clap, 'metal', sub=1); ring(cx, (0, 0, 1.84), 0.17, 0.055, col, n=8)
def p_shell(cx, col='#3fa79c', rim='#eadfb4', thorn=None):
    c, s = (0, 0, 0.6), (1.0, 0.8, 0.72); B(cx, c, s, col, 'horn', sub=2, jit=0.03); B(cx, (0, 0, 0.34), (1.14, 0.92, 0.2), rim, 'horn', sub=1, jit=0.03)
    for az, el in ((0, 84), (-58, 42), (0, 38), (58, 42), (-122, 46), (122, 46), (180, 46)):
        p, n = surf(c, s, dirv(az, el)); R(cx, p - n * 0.06, p + n * 0.09, 0.27, 0.17, mix(cl(col), WHITE, 0.28), 'horn')
        if thorn: O(cx, p, p + n * 0.62, 0.24, 0.24, thorn, 'horn', waist=0.25)
HIDE = [(-0.35, 1.9), (0.35, 1.9), (0.42, 1.6), (0.95, 1.75), (1.0, 1.4), (0.6, 1.2), (0.6, 0.75), (1.0, 0.5), (0.9, 0.15), (0.4, 0.4), (0.15, 0.25), (0, 0.05), (-0.15, 0.25), (-0.4, 0.4), (-0.9, 0.15), (-1.0, 0.5), (-0.6, 0.75), (-0.6, 1.2), (-1.0, 1.4), (-0.95, 1.75), (-0.42, 1.6)]
def p_hide(cx, col=FUR, inner=FUR_L):
    plate(cx, HIDE, 0.16, col, 'soft', bevel=0.04); plate(cx, [(x * 0.7, 1.0 + (z - 1.0) * 0.7) for x, z in HIDE], 0.08, inner, 'soft', y=-0.1)
    for x, z in ((-0.28, 1.25), (0.3, 1.05), (-0.1, 0.72), (0.12, 1.5)): B(cx, (x, -0.15, z), (0.12, 0.04, 0.09), mix(cl(col), INK, 0.35), 'soft', sub=1)

@thing('i_fang', 'item')
def _(cx): p_fang(cx)
@thing('i_claw', 'item')
def _(cx): p_claws(cx)
@thing('i_orb', 'item')
def _(cx): p_orb(cx, (0, 0, 1.12), 0.74, '#6f9bff', 0.6)
@thing('i_bell', 'item')
def _(cx): p_bell(cx)
@thing('i_shell', 'item')
def _(cx): p_shell(cx)
@thing('i_hide', 'item')
def _(cx): p_hide(cx)
@thing('i_sigil', 'item')
def _(cx):
    plate(cx, ngon(4, 1.0, (0, 1.0), sx=0.8), 0.3, '#4a3f6b', 'horn', bevel=0.1, dome=0.08)
    ring(cx, (0, -0.2, 1.0), 0.52, 0.05, '#ffd86b', 'glow', 2.2, n=4, arc=(90, 450)); plate(cx, ngon(4, 0.26, (0, 1.0), sx=0.8), 0.1, '#ffe9a0', 'glow', 3.0, y=-0.22, dome=0.08)
    for x, z in ((0, 1.72), (0, 0.28), (-0.56, 1.0), (0.56, 1.0)): B(cx, (x, -0.2, z), 0.06, '#ffe9a0', 'glow', 3.0, sub=1)


# ---------------------------------------------------------------- the twenty-one forged items: each is its two components made one thing
@thing('it_fang_fang', 'item')            # Titanbane: a fang for a blade, a fang for a guard
def _(cx):
    R(cx, (0, 0, 0.05), (0, 0, 0.6), 0.1, 0.1, LEATH, 'soft'); B(cx, (0, 0, 0.04), 0.16, GOLD_D, 'metal', sub=1)
    O(cx, (-0.86, 0, 0.7), (0.86, 0, 0.7), 0.36, 0.3, BONE_D, 'horn', waist=0.5); plate(cx, [(-0.34, 0.62), (0.34, 0.62), (0.46, 1.3), (0.34, 1.78), (0.04, 2.14), (-0.2, 1.62), (-0.38, 1.1)], 0.2, BONE, 'horn', bevel=0.07, dome=0.1)
    B(cx, (0, -0.16, 0.68), 0.13, RED, 'glow', 1.2, sub=1)
@thing('it_fang_claw', 'item')            # Tidal Fang: a trident, the fang between two claws the colour of the sea
def _(cx):
    R(cx, (0, 0, 0), (0, 0, 1.05), 0.09, 0.09, WOOD); O(cx, (0, 0, 0.92), (0, 0, 2.05), 0.38, 0.24, BONE, 'horn', waist=0.3)
    for s in (-1, 1): P(cx, [(0, 0, 0.95), (s * 0.5, 0, 1.0), (s * 0.7, 0, 1.36), (s * 0.54, 0, 1.86)], [0.12, 0.13, 0.1, 0.01], '#3f9fe8', 'horn')
    B(cx, (0, 0, 0.98), (0.24, 0.22, 0.15), '#2f7fd0', 'metal', sub=1)
    for x, z in ((-0.95, 0.55), (0.9, 0.75), (0.62, 0.3)): plate(cx, at(DROP, 0.16, (x, z)), 0.12, '#7fd0ff', 'glow', 1.0, dome=0.05)
@thing('it_fang_orb', 'item')             # Predator's Eye
def _(cx):
    B(cx, (0, 0, 1.0), 0.66, '#ffb52e', 'horn', 0.5, jit=0.02); O(cx, (0, -0.64, 0.5), (0, -0.64, 1.5), 0.24, 0.1, INK, 'flat', waist=0.5, flat=(0, 1, 0))
    B(cx, (-0.26, -0.6, 1.3), (0.12, 0.06, 0.09), WHITE, 'glow', 3.0, sub=1, jit=0)
    for s in (-1, 1):
        O(cx, (s * 0.62, -0.1, 1.95), (s * 0.5, -0.3, 1.22), 0.3, 0.26, BONE, 'horn'); O(cx, (s * 0.62, -0.1, 0.05), (s * 0.5, -0.3, 0.78), 0.3, 0.26, BONE, 'horn')
    ring(cx, (0, 0.05, 1.0), 0.78, 0.09, LEATH_D, 'soft', n=10)
@thing('it_fang_bell', 'item')            # Reaper's Toll: a scythe that rings
def _(cx):
    R(cx, (-0.6, 0, 0.02), (0.4, 0, 1.92), 0.07, 0.07, WOOD_D)
    plate(cx, [(0.5, 1.98), (0.22, 1.62), (-0.3, 1.45), (-0.76, 1.1), (-1.02, 0.66), (-0.9, 1.32), (-0.44, 1.82), (0.1, 2.04)], 0.1, BONE, 'horn', bevel=0.03)
    R(cx, (0.36, 0, 1.84), (0.66, 0, 1.62), 0.025, 0.025, LEATH_D); p_bell(cx, GOLD, 0.34, (0.68, 0, 1.0))
@thing('it_fang_shell', 'item')           # Leech Tooth
def _(cx):
    with grp(cx, S(0.62)): p_shell(cx)
    with grp(cx, T(0.08, 0, 0.5) @ S(0.8)): p_fang(cx, '#dc3550', None)
    for x, z, k in ((0.86, 0.95, 0.17), (-0.72, 1.3, 0.13), (0.7, 0.42, 0.1)): plate(cx, at(DROP, k, (x, z)), 0.12, '#ff5a6e', 'glow', 1.2, y=-0.2, dome=0.05)
@thing('it_fang_hide', 'item')            # Last Stand: a hide shield, a fang for its boss
def _(cx):
    disc(cx, (0, 0, 1.0), 0.92, 0.2, FUR, 'soft', segs=10); ring(cx, (0, -0.04, 1.0), 0.92, 0.09, IRON, n=10)
    for a in (38, -38): X(cx, (0, -0.13, 1.0), (1.56, 0.05, 0.13), RED, 'soft', r=rot(y=a), bevel=0.01)
    O(cx, (0, -0.05, 1.0), (0.05, -0.95, 1.12), 0.4, 0.4, BONE, 'horn', waist=0.22); disc(cx, (0, -0.14, 1.0), 0.3, 0.08, IRON, segs=8)
@thing('it_claw_claw', 'item')            # Rising Tempo: two claws crossed, quickening
def _(cx):
    for s in (-1, 1):
        P(cx, [(s * 0.72, 0.06 * s, 0.3), (s * 0.34, 0.06 * s, 0.82), (-s * 0.12, 0.06 * s, 1.36), (-s * 0.66, 0.06 * s, 1.95)], [0.18, 0.27, 0.2, 0.012], TALON, 'horn', flat=0.5)
        R(cx, (s * 0.92, 0.06 * s, 0.02), (s * 0.68, 0.06 * s, 0.36), 0.1, 0.1, LEATH, 'soft'); B(cx, (s * 0.94, 0.06 * s, 0.0), 0.13, GOLD_D, 'metal', sub=1)
    for i in range(3): O(cx, (0, -0.3, 0.12 + i * 0.26), (0, -0.3, 0.34 + i * 0.26), 0.5 - i * 0.1, 0.08, '#ff9a3d', 'glow', 1.6 + i * 0.5, waist=0.8, flat=(0, 1, 0))
@thing('it_claw_orb', 'item')             # Stormcaller: a storm held in a claw
def _(cx):
    for i in range(3):
        k = i - 1; P(cx, [(k * 0.3, 0.1, 0.3), (k * 0.78, 0.06, 0.72), (k * 0.8, -0.04, 1.3), (k * 0.46, -0.1, 1.78)], [0.18, 0.18, 0.12, 0.012], TALON, 'horn')
    B(cx, (0, 0.08, 0.3), (0.5, 0.36, 0.3), '#5c5878', 'soft'); p_orb(cx, (0, 0, 1.12), 0.52, '#4d8dff', 0.9, stand=False)
    plate(cx, at(BOLT, 0.5, (0.02, 1.12)), 0.1, '#ffe14d', 'glow', 2.4, y=-0.6)
@thing('it_claw_bell', 'item')            # Far Reach: a long hook
def _(cx):
    R(cx, (-0.7, 0, 0.3), (0.5, 0, 1.72), 0.09, 0.09, WOOD); P(cx, [(0.44, 0, 1.62), (0.86, 0, 1.92), (0.62, 0, 2.2), (0.06, 0, 2.04), (-0.3, 0, 1.62)], [0.16, 0.2, 0.17, 0.12, 0.012], TALON, 'horn')
    B(cx, (0.46, 0, 1.66), 0.14, GOLD_D, 'metal', sub=1); p_bell(cx, GOLD, 0.3, (0.08, 0, 0.72)); R(cx, (0.1, 0, 1.2), (0.08, 0, 1.3), 0.02, 0.02, LEATH_D)
    B(cx, (-0.72, 0, 0.28), 0.14, GOLD_D, 'metal', sub=1)
@thing('it_claw_shell', 'item')           # Midas Paw
def _(cx):
    B(cx, (0, 0, 0.72), (0.66, 0.34, 0.6), GOLD, 'metal'); B(cx, (0, -0.3, 0.66), (0.36, 0.1, 0.3), GOLD_D, 'metal', sub=1)
    for i in range(4):
        x = -0.54 + i * 0.36; z = 1.42 + (0.12 if i in (1, 2) else 0); B(cx, (x, 0, z), (0.2, 0.2, 0.24), GOLD, 'metal', sub=1); O(cx, (x, -0.05, z + 0.15), (x + 0.04, -0.14, z + 0.56), 0.15, 0.15, '#fff3c4', 'horn', waist=0.3)
    disc(cx, (0.82, -0.25, 0.3), 0.3, 0.1, '#ffe07a', segs=10); plate(cx, starpts(5, 0.16, 0.07, (0.82, 0.3)), 0.05, GOLD_D, 'metal', y=-0.32)
@thing('it_claw_hide', 'item')            # Quickened Pulse: a fur cuff with a heart that beats
def _(cx):
    R(cx, (0, 0, 0.28), (0, 0, 1.5), 0.64, 0.56, FUR, 'soft', segs=8); ring(cx, (0, 0, 0.3), 0.66, 0.1, FUR_L, 'soft', axis='z', n=8); ring(cx, (0, 0, 1.5), 0.58, 0.1, FUR_L, 'soft', axis='z', n=8)
    plate(cx, at(HEART, 0.3, (0, 0.92)), 0.14, CYAN, 'glow', 1.8, y=-0.6, dome=0.08)
    for s in (-1, 1): O(cx, (s * 0.34, -0.3, 1.52), (s * 0.5, -0.5, 2.05), 0.2, 0.18, TALON, 'horn', waist=0.3)
@thing('it_orb_orb', 'item')              # Star Core
def _(cx):
    c = V((0, 0, 1.0)); ring(cx, c + V((0, 0.12, 0)), 0.74, 0.05, VIOLET, 'glow', 1.6, n=12)
    for i in range(8):
        a = math.radians(90 + i * 45); d = V((math.cos(a), 0, math.sin(a))); O(cx, c + d * 0.25, c + d * (1.02 if i % 2 == 0 else 0.66), 0.32, 0.3, '#ffd24d', 'glow', 1.1, waist=0.3)
    B(cx, c, 0.46, '#ffe07a', 'glow', 1.0, sub=1)
@thing('it_orb_bell', 'item')             # Mimic's Tongue
def _(cx):
    p_bell(cx, GOLD, 0.86, (-0.2, 0.1, 0.42), clap=PINK)
    P(cx, [(-0.2, 0.0, 0.6), (-0.05, -0.35, 0.3), (0.38, -0.5, 0.22), (0.78, -0.45, 0.42), (0.9, -0.4, 0.8), (0.68, -0.38, 1.02), (0.48, -0.38, 0.84)], [0.2, 0.22, 0.2, 0.17, 0.13, 0.1, 0.05], '#ff6fa8', 'soft', flat=0.6)
    p_orb(cx, (-0.2, 0.1, 2.12), 0.24, VIOLET, 0.8, stand=False)
@thing('it_orb_shell', 'item')            # Winter's Grip
def _(cx):
    with grp(cx, S(0.62)): p_shell(cx, '#6fbfe8', '#e8f6ff')
    for i in range(6):
        a = math.radians(i * 60 + 20); d = V((math.cos(a), math.sin(a) * 0.8, 0)); O(cx, d * 0.4 + V((0, 0, 0.42)), d * 0.86 + V((0, 0, 1.5 + 0.2 * (i % 2))), 0.3, 0.24, '#9fe4ff', 'horn', 0.35, waist=0.3)
    p_orb(cx, (0, 0, 1.1), 0.46, '#a8dcff', 0.3, stand=False)
@thing('it_orb_hide', 'item')             # Mirror Shard
def _(cx):
    R(cx, (-0.08, 0, 0.04), (-0.08, 0, 0.82), 0.14, 0.12, FUR, 'soft'); ring(cx, (-0.08, 0, 0.78), 0.15, 0.05, FUR_L, 'soft', axis='z', n=6)
    sh = [(-0.12, 2.0), (0.62, 1.62), (0.5, 0.86), (-0.18, 0.66), (-0.7, 1.26)]
    plate(cx, [(x * 1.14 + 0.01, 1.3 + (z - 1.3) * 1.14) for x, z in sh], 0.14, GOLD, 'metal', y=0.06, bevel=0.03); plate(cx, sh, 0.1, '#bfe6ff', 'eye', y=-0.06, dome=0.04)
    X(cx, (-0.02, -0.14, 1.36), (0.08, 0.02, 0.9), WHITE, 'glow', 2.0, r=rot(y=-32), bevel=0.0); X(cx, (0.2, -0.14, 1.2), (0.05, 0.02, 0.5), WHITE, 'glow', 2.0, r=rot(y=-32), bevel=0.0)
@thing('it_bell_bell', 'item')            # Overture
def _(cx):
    X(cx, (0, 0, 1.72), (1.7, 0.16, 0.16), WOOD, bevel=0.04); R(cx, (0, 0, 1.76), (0, 0, 2.1), 0.07, 0.07, WOOD_D); B(cx, (0, 0, 2.12), 0.12, GOLD_D, 'metal', sub=1)
    for s in (-1, 1): p_bell(cx, GOLD, 0.56, (s * 0.56, 0, 0.56)); R(cx, (s * 0.56, 0, 1.6), (s * 0.56, 0, 1.72), 0.03, 0.03, LEATH_D)
    for x, z in ((-1.05, 1.2), (1.08, 1.0), (0, 0.22)): B(cx, (x, -0.2, z), 0.07, CYAN, 'glow', 3.0, sub=1)
@thing('it_bell_shell', 'item')           # Shield Oath
def _(cx):
    plate(cx, at(SHIELD, 1.0, (0, 1.05), 0.92), 0.16, IRON, 'metal', y=0.08, bevel=0.04); plate(cx, at(SHIELD, 0.86, (0, 1.07), 0.92), 0.16, '#5f8fd0', 'metal', y=-0.04, bevel=0.05, dome=0.14)
    p_bell(cx, GOLD, 0.44, (0, -0.42, 0.66))
@thing('it_bell_hide', 'item')            # Phoenix Plume
def _(cx):
    with grp(cx, rot(y=10)):
        R(cx, (0, 0, 0.1), (0, 0, 2.0), 0.05, 0.02, GOLD, 'metal'); plate(cx, at(LEAFS, 0.82, (0, 1.2), 0.8), 0.1, '#ff5a2e', 'glow', 0.7, bevel=0.03, dome=0.1)
        plate(cx, at(LEAFS, 0.5, (0, 1.12), 0.74), 0.08, '#ffb03d', 'glow', 1.5, y=-0.14, dome=0.06); plate(cx, at(DROP, 0.2, (0, 1.02)), 0.06, '#fff0a8', 'glow', 2.6, y=-0.22)
    p_bell(cx, GOLD, 0.26, (0.22, 0, 0.0))
@thing('it_shell_shell', 'item')          # Thornback
def _(cx): p_shell(cx, '#3f8f7a', '#eadfb4', thorn=BONE)
@thing('it_shell_hide', 'item')           # Bedrock Plate
def _(cx):
    body = [(-0.86, 1.78), (-0.3, 1.94), (0.3, 1.94), (0.86, 1.78), (0.98, 1.0), (0.62, 0.16), (-0.62, 0.16), (-0.98, 1.0)]
    plate(cx, body, 0.34, STONE, 'body', bevel=0.1, dome=0.16); X(cx, (0, -0.2, 0.78), (1.5, 0.08, 0.14), STONE_D, bevel=0.02); X(cx, (0, -0.22, 1.36), (1.76, 0.08, 0.12), STONE_D, bevel=0.02)
    for s in (-1, 1): X(cx, (s * 0.6, -0.04, 1.96), (0.26, 0.36, 0.34), LEATH, 'soft', bevel=0.05); B(cx, (s * 0.7, -0.26, 1.06), 0.07, GOLD_D, 'metal', sub=1)
@thing('it_hide_hide', 'item')            # Evergreen Pelt
def _(cx):
    p_hide(cx, '#3f8f4a', '#9ad86a')
    for x, z, a in ((-0.62, 1.86, 30), (0.0, 2.0, 0), (0.62, 1.86, -30)): leaf(cx, (x, -0.05, z - 0.1), (x - math.sin(math.radians(a)) * 0.5, -0.1, z + 0.42), 0.3, cl(LEAF))

# the seven crests: the Sigil's stone, framed in gold, showing the trait it gives
def crest(cx, e):
    plate(cx, at(SHIELD, 1.0, (0, 1.05), 0.9), 0.2, GOLD, 'metal', bevel=0.06); plate(cx, at(SHIELD, 0.8, (0, 1.07), 0.9), 0.12, mix(cl(EL[e]), cl(NIGHT), 0.72), 'horn', y=-0.12, bevel=0.03)
    EMBLEM[e](cx, (0, 1.1), 0.5, -0.28, EL[e], 'glow', 1.3)
    plate(cx, ngon(4, 0.17, (0, 0.2), sx=0.8), 0.1, '#ffe9a0', 'glow', 2.6, y=-0.16)
for _a, _e in (('fang', 'fire'), ('claw', 'volt'), ('orb', 'arcane'), ('bell', 'nature'), ('shell', 'steel'), ('hide', 'frost'), ('sigil', 'void')):
    THINGS['it_%s_sigil' % _a] = dict(fn=(lambda cx, e=_e: crest(cx, e)), group='item')

# charms: what you throw at a beaten wild creature. cols = [ball, band, bead]
def charm(cx, ball, band, bead):
    B(cx, (0, 0, 0.9), 0.6, ball, 'horn', jit=0.03); ring(cx, (0, 0, 0.9), 0.61, 0.07, band, axis='z', n=10); ring(cx, (0, 0, 0.9), 0.61, 0.07, band, axis='x', n=10)
    B(cx, (0, -0.6, 0.9), 0.13, bead, 'glow', 1.4, sub=1); ring(cx, (0, 0, 1.62), 0.14, 0.045, band, n=8)
    R(cx, (0, 0, 0.3), (0, 0, 0.1), 0.06, 0.16, band, 'soft', segs=6); B(cx, (0, 0, 0.3), 0.08, bead, 'glow', 1.0, sub=1)
for _i, _c in enumerate((('#d9b38c', '#8a5a34', '#7ddc5a'), ('#e8eef4', '#8a9ab0', '#73d7f6'), ('#ffd24d', '#b07a20', '#ff8ad8'))):
    THINGS['charm%d' % _i] = dict(fn=(lambda cx, c=_c: charm(cx, *c)), group='charm', u=12)


# ---------------------------------------------------------------- relics
def around(cx, c, deg): return grp(cx, T(c[0], 0, c[1]) @ rot(y=deg) @ T(-c[0], 0, -c[1]))       # turn what is built inside, in the picture's plane, about c = (x, z)

@thing('r_tent', 'relic')                 # Big Top
def _(cx):
    R(cx, (0, 0, 0), (0, 0, 0.72), 0.95, 0.95, '#f4e8d0', 'soft', segs=10)
    roof = L(cx, [(0.7, 1.08), (1.0, 0.78), (1.4, 0.36), (1.7, 0.1)], '#d94d5c', 'soft', segs=10, jit=0); paint(roof, cx.m('#f4e8d0', 'soft'), lambda c, n: int((math.atan2(c.y, c.x) + 3.1416) / 0.6283) % 2 == 0)
    plate(cx, [(-0.24, 0.02), (0.24, 0.02), (0.14, 0.58), (-0.14, 0.58)], 0.1, NIGHT, 'flat', y=-0.93); R(cx, (0, 0, 1.7), (0, 0, 2.15), 0.03, 0.03, GOLD_D); plate(cx, [(0, 2.15), (0.42, 2.02), (0, 1.9)], 0.04, GOLD, 'soft')
@thing('r_heart', 'relic')                # Heartstone
def _(cx):
    plate(cx, at(HEART, 0.92, (0, 1.05)), 0.5, '#ff4d6d', 'horn', 0.4, bevel=0.14, dome=0.26); B(cx, (-0.42, -0.42, 1.5), (0.16, 0.06, 0.12), WHITE, 'glow', 3.0, sub=1, jit=0)
    for x, z in ((-1.0, 0.3), (1.02, 1.7)): B(cx, (x, -0.1, z), 0.07, '#ffc0cc', 'glow', 3.0, sub=1)
@thing('r_gourd', 'relic')                # Hollow Gourd
def _(cx):
    B(cx, (0, 0, 0.66), (0.72, 0.66, 0.66), '#d9a441', 'horn'); B(cx, (0, 0, 1.42), 0.4, '#e2b452', 'horn'); P(cx, [(0, 0, 1.78), (0.06, 0, 1.98), (0.24, 0, 2.08)], [0.08, 0.07, 0.05], WOOD_D)
    X(cx, (0, -0.64, 0.8), (0.4, 0.08, 0.08), INK, 'flat', bevel=0.0); disc(cx, (0.05, -0.74, 1.12), 0.2, 0.06, GOLD, segs=8)
@thing('r_whistle', 'relic')              # Bone Whistle
def _(cx):
    with around(cx, (0, 1.0), 18):
        R(cx, (-0.7, 0, 1.0), (0.72, 0, 1.0), 0.22, 0.17, BONE, 'horn', segs=8); R(cx, (0.72, 0, 1.0), (1.0, 0, 1.0), 0.17, 0.1, BONE_D, 'horn', segs=8)
        for s in (-1, 1): B(cx, (-0.82, 0, 1.0 + s * 0.17), 0.22, BONE, 'horn', sub=1)
        X(cx, (0.2, -0.2, 1.06), (0.26, 0.08, 0.14), INK, 'flat', bevel=0.0); ring(cx, (-0.3, 0, 1.0), 0.24, 0.04, LEATH, 'soft', axis='x', n=8)
    ring(cx, (-0.42, 0, 0.5), 0.36, 0.035, LEATH, 'soft', n=8, arc=(120, 420))
@thing('r_clover', 'relic')               # Four-leaf Clover
def _(cx):
    P(cx, [(0, 0.05, 1.1), (0.1, 0.05, 0.6), (0.32, 0.05, 0.1)], [0.06, 0.06, 0.05], GREEN, 'soft')
    for i in range(4):
        with around(cx, (0, 1.15), i * 90 + 45): plate(cx, at(HEART, 0.44, (0, 1.15 + 0.5)), 0.12, LEAF if i % 2 else '#5cc04e', 'soft', bevel=0.03, dome=0.1)
@thing('r_van', 'relic')                  # Vanguard Stone
def _(cx):
    B(cx, (0, 0, 0.98), (0.66, 0.46, 0.98), STONE, jit=0.07); B(cx, (-0.7, 0, 0.22), (0.3, 0.26, 0.22), STONE_D, sub=1, jit=0.08); B(cx, (0.72, 0.05, 0.18), (0.24, 0.22, 0.18), STONE_D, sub=1, jit=0.08)
    plate(cx, at(SHIELD, 0.34, (0, 1.12)), 0.1, CYAN, 'glow', 1.8, y=-0.46, dome=0.06)
@thing('r_perch', 'relic')                # High Perch
def _(cx):
    R(cx, (0, 0, 0), (0, 0, 1.5), 0.09, 0.08, WOOD); X(cx, (0, 0, 1.5), (1.6, 0.16, 0.14), WOOD_D, bevel=0.04); B(cx, (0, 0, 0.06), (0.34, 0.28, 0.1), STONE_D, sub=1)
    B(cx, (0.3, 0, 1.86), (0.34, 0.26, 0.28), '#6fb6ff', 'soft'); B(cx, (0.52, -0.02, 2.16), 0.2, '#8fc8ff', 'soft', sub=1); O(cx, (0.68, -0.04, 2.14), (0.94, -0.04, 2.08), 0.12, 0.12, GOLD, 'horn', waist=0.3)
    O(cx, (0.05, 0, 1.86), (-0.5, 0, 2.02), 0.26, 0.1, '#3f7fd0', 'soft', waist=0.4, flat=(0, 1, 0)); B(cx, (0.6, -0.17, 2.2), 0.04, INK, 'flat', sub=1, jit=0)
@thing('r_horn', 'relic')                 # War Horn
def _(cx):
    P(cx, [(-0.85, 0, 0.75), (-0.5, 0, 0.42), (0.05, 0, 0.42), (0.52, 0, 0.82), (0.78, 0, 1.45)], [0.07, 0.13, 0.22, 0.34, 0.52], BONE, 'horn', segs=8)
    disc(cx, (0.8, 0, 1.47), 0.43, 0.04, NIGHT, 'flat', segs=8, axis=(0.38, 0, 0.92)); ring(cx, (0.64, 0, 1.12), 0.44, 0.06, GOLD, axis='z', n=8); ring(cx, (-0.3, 0, 0.4), 0.2, 0.05, GOLD, axis='x', n=8)
    P(cx, [(-0.6, 0, 0.5), (-0.3, 0.1, 1.5), (0.4, 0.1, 1.75), (0.72, 0, 1.2)], [0.03] * 4, RED, 'soft', segs=4)
@thing('r_scale', 'relic')                # Aegis Scale
def _(cx):
    sc = [(x, -z) for x, z in DROP]
    plate(cx, at(sc, 1.0, (0, 1.0), 1.25), 0.22, '#2f9f9a', 'metal', bevel=0.06); plate(cx, at(sc, 0.8, (0, 1.06), 1.25), 0.16, '#5fe0cf', 'metal', y=-0.12, bevel=0.05, dome=0.2)
    X(cx, (0, -0.34, 1.05), (0.07, 0.05, 1.3), '#c8fff4', 'glow', 1.2, bevel=0.0)
@thing('r_moon', 'relic')                 # Blood Moon
def _(cx):
    plate(cx, at(MOON, 0.98, (0.1, 1.1)), 0.34, '#d8324a', 'horn', 0.5, bevel=0.1)
    for x, z, k in ((0.5, 0.5, 0.15), (0.78, 0.92, 0.11), (0.3, 0.14, 0.09)): plate(cx, at(DROP, k, (x, z)), 0.12, '#ff5a6e', 'glow', 1.4, dome=0.05)
@thing('r_spurs', 'relic')                # Outrider's Spurs
def _(cx):
    ring(cx, (-0.3, 0, 1.2), 0.62, 0.11, STEEL, n=12, arc=(-125, 125)); P(cx, [(0.3, 0, 1.2), (0.62, 0, 1.0), (0.86, 0, 0.72)], [0.11, 0.09, 0.07], STEEL, 'metal')
    plate(cx, starpts(8, 0.42, 0.2, (0.95, 0.55)), 0.1, GOLD, 'metal', bevel=0.02); B(cx, (0.95, -0.08, 0.55), 0.09, IRON, 'metal', sub=1)
    for a in (-125, 125): p = (-0.3 + math.cos(math.radians(a)) * 0.62, 0, 1.2 + math.sin(math.radians(a)) * 0.62); B(cx, p, 0.14, GOLD_D, 'metal', sub=1)
@thing('r_fitted', 'relic')               # Fitted Tack
def _(cx):
    ring(cx, (0, 0, 1.12), 0.66, 0.18, LEATH, 'soft', n=10); ring(cx, (0, -0.12, 1.12), 0.66, 0.05, FUR_L, 'soft', n=10)
    X(cx, (0, -0.2, 0.46), (0.42, 0.12, 0.34), GOLD, 'metal', bevel=0.05); X(cx, (0, -0.26, 0.46), (0.2, 0.06, 0.14), LEATH_D, 'flat', bevel=0.0)
    for s in (-1, 1): X(cx, (s * 0.52, 0, 0.2), (0.16, 0.1, 0.5), LEATH_D, 'soft', r=rot(y=s * 28), bevel=0.02)
@thing('r_feather', 'relic')              # Swift Feather
def _(cx):
    with around(cx, (0, 1.0), -32):
        R(cx, (0, 0, 0.0), (0, 0, 2.0), 0.04, 0.02, BONE_D); plate(cx, at(LEAFS, 0.84, (0, 1.14), 0.62), 0.1, '#d8efff', 'soft', bevel=0.03, dome=0.1); plate(cx, at(LEAFS, 0.3, (0, 1.72), 0.6), 0.06, '#73c8ff', 'soft', y=-0.12)
    for i in range(3): X(cx, (-0.75 + i * 0.12, 0, 0.9 - i * 0.3), (0.5 - i * 0.1, 0.05, 0.06), CYAN, 'glow', 1.6, bevel=0.0)
@thing('r_ration', 'relic')               # Iron Rations
def _(cx):
    R(cx, (0, 0, 0.1), (0, 0, 1.55), 0.66, 0.66, STEEL, 'metal', segs=10); R(cx, (0, 0, 0.42), (0, 0, 1.22), 0.68, 0.68, RED, 'soft', segs=10)
    ring(cx, (0, 0, 1.56), 0.66, 0.05, WHITE, axis='z', n=10); ring(cx, (0, 0, 0.12), 0.66, 0.05, IRON, axis='z', n=10)
    plate(cx, at(HEART, 0.24, (0, 0.82)), 0.06, '#fff0d0', 'soft', y=-0.68)
@thing('r_under', 'relic')                # Understudy
def _(cx):
    plate(cx, [(-0.78, 1.78), (0, 1.94), (0.78, 1.78), (0.88, 1.1), (0.52, 0.4), (0, 0.14), (-0.52, 0.4), (-0.88, 1.1)], 0.3, '#f4f0e6', 'horn', bevel=0.08, dome=0.26)
    for s in (-1, 1): plate(cx, ngon(6, 0.15, (s * 0.36, 1.3), sx=1.6), 0.08, INK, 'flat', y=-0.3)
    plate(cx, [(-0.38, 0.82), (0, 0.7), (0.38, 0.82), (0.2, 0.56), (0, 0.5), (-0.2, 0.56)], 0.08, INK, 'flat', y=-0.3)
    for s in (-1, 1): P(cx, [(s * 0.85, 0.1, 1.3), (s * 1.05, 0.1, 0.9), (s * 0.95, 0.1, 0.5)], [0.07, 0.06, 0.03], VIOLET, 'soft', segs=4, flat=0.3)
@thing('r_board', 'relic')                # Bounty Board
def _(cx):
    for s in (-1, 1): R(cx, (s * 0.72, 0.05, 0), (s * 0.72, 0.05, 1.9), 0.08, 0.08, WOOD_D)
    X(cx, (0, 0, 1.2), (1.8, 0.12, 1.1), WOOD, bevel=0.03); X(cx, (0, 0, 1.95), (2.0, 0.3, 0.12), WOOD_D, bevel=0.03)
    X(cx, (-0.36, -0.1, 1.28), (0.6, 0.04, 0.7), '#f4ecd8', 'soft', r=rot(y=-6), bevel=0.0); X(cx, (0.44, -0.1, 1.14), (0.5, 0.04, 0.5), '#e8dcb8', 'soft', r=rot(y=8), bevel=0.0)
    B(cx, (-0.36, -0.16, 1.58), 0.07, RED, 'glow', 1.0, sub=1); disc(cx, (0.44, -0.16, 1.14), 0.15, 0.05, GOLD, segs=8)
@thing('r_quill', 'relic')                # Scholar's Quill
def _(cx):
    L(cx, [(0, 0.5), (0.1, 0.62), (0.5, 0.62), (0.7, 0.4), (0.82, 0.3), (0.9, 0.34)], '#3a3f8a', 'horn', segs=8); ring(cx, (0, 0, 0.92), 0.34, 0.05, GOLD, axis='z', n=8)
    with around(cx, (0.1, 0.9), -24):
        R(cx, (0.1, 0, 0.6), (0.1, 0, 2.1), 0.035, 0.02, BONE_D); plate(cx, at(LEAFS, 0.62, (0.1, 1.56), 0.6), 0.08, '#f4f0e6', 'soft', bevel=0.02, dome=0.08)
@thing('r_duet', 'relic')                 # Duet
def _(cx):
    for x, z, c in ((-0.5, 0.42, PINK), (0.52, 0.62, CYAN)):
        B(cx, (x, 0, z), (0.34, 0.2, 0.26), c, 'horn', 0.3, sub=1, r=rot(y=-20)); R(cx, (x + 0.28, 0, z), (x + 0.28, 0, z + 1.3), 0.06, 0.06, c, 'horn')
    P(cx, [(-0.22, 0, 1.72), (0.8, 0, 1.92)], [0.11, 0.11], '#fff0b0', 'horn', segs=4); P(cx, [(-0.22, 0, 1.44), (0.8, 0, 1.64)], [0.07, 0.07], '#fff0b0', 'horn', segs=4)
@thing('r_note', 'relic')                 # Prelude
def _(cx):
    B(cx, (-0.2, 0, 0.4), (0.44, 0.24, 0.32), GOLD, 'metal', sub=1, r=rot(y=-20)); R(cx, (0.16, 0, 0.42), (0.16, 0, 2.0), 0.07, 0.07, GOLD, 'metal')
    P(cx, [(0.16, 0, 2.0), (0.5, 0, 1.75), (0.72, 0, 1.4), (0.6, 0, 1.05)], [0.1, 0.12, 0.09, 0.02], GOLD, 'metal', flat=0.5)
    for x, z in ((-0.8, 1.4), (-0.5, 1.9), (0.95, 0.55)): B(cx, (x, 0, z), 0.07, CYAN, 'glow', 3.0, sub=1)
def coin(cx, c, r, mark=True):
    disc(cx, c, r, r * 0.2, GOLD, segs=12); ring(cx, (c[0], c[1] - r * 0.06, c[2]), r * 0.86, r * 0.07, '#ffe9a0', n=12)
    if mark: plate(cx, starpts(5, r * 0.46, r * 0.2, (c[0], c[2])), r * 0.1, GOLD_D, 'metal', y=c[1] - r * 0.14, dome=r * 0.06)
@thing('r_coin', 'relic')                 # Haggler's Coin
def _(cx):
    coin(cx, (0, 0, 1.0), 0.95)
    for x, z in ((-1.05, 1.7), (1.05, 0.4)): plate(cx, starpts(4, 0.16, 0.06, (x, z)), 0.06, '#fff0b0', 'glow', 2.6)
@thing('r_prism', 'relic')                # Type Prism
def _(cx):
    plate(cx, ngon(3, 0.95, (-0.1, 0.9)), 0.6, '#dff4ff', 'eye', bevel=0.06); X(cx, (-1.0, 0, 0.95), (0.7, 0.05, 0.07), WHITE, 'glow', 3.0, r=rot(y=-12), bevel=0.0)
    for i, c in enumerate((RED, GOLD, LEAF, CYAN, VIOLET)): X(cx, (0.95, 0, 1.3 - i * 0.17), (0.8, 0.05, 0.09), c, 'glow', 1.8, r=rot(y=14 - i * 9), bevel=0.0)
@thing('r_wild', 'relic')                 # Wild Heart
def _(cx):
    plate(cx, at(HEART, 0.9, (0, 1.0)), 0.44, '#4fb85a', 'soft', bevel=0.12, dome=0.2)
    B(cx, (0, -0.42, 0.82), (0.26, 0.08, 0.2), '#f4ecd8', 'soft', sub=1)
    for x, z in ((-0.34, 1.2), (0, 1.34), (0.34, 1.2)): B(cx, (x, -0.4, z), (0.12, 0.06, 0.13), '#f4ecd8', 'soft', sub=1)
    leaf(cx, (0.05, 0, 1.6), (0.5, -0.05, 2.1), 0.3, cl(LEAF))
@thing('r_rainbow', 'relic')              # Rainbow Thread
def _(cx):
    disc(cx, (0, 0, 0.14), 0.7, 0.2, WOOD, 'body', segs=10, axis=(0, 0, 1)); disc(cx, (0, 0, 1.76), 0.7, 0.2, WOOD, 'body', segs=10, axis=(0, 0, 1))
    for i, c in enumerate((VIOLET, BLUE, CYAN, LEAF, GOLD, '#ff9a3d', RED)): disc(cx, (0, 0, 0.36 + i * 0.2), 0.5, 0.2, c, 'soft', segs=10, axis=(0, 0, 1))
    P(cx, [(0.48, -0.1, 1.5), (0.9, -0.2, 1.3), (1.0, -0.2, 0.8), (0.82, -0.2, 0.3)], [0.045] * 4, RED, 'soft', segs=4)
@thing('r_seal', 'relic')                 # Purist's Seal
def _(cx):
    for s in (-1, 1): plate(cx, [(s * 0.1, 0.9), (s * 0.55, 0.9), (s * 0.7, 0.05), (s * 0.45, 0.25), (s * 0.2, 0.05)], 0.06, BLUE, 'soft', y=0.1)
    plate(cx, [(math.cos(i * 0.6283) * (0.86 if i % 2 else 0.78), 1.2 + math.sin(i * 0.6283) * (0.86 if i % 2 else 0.78)) for i in range(10)], 0.26, '#c8283c', 'horn', bevel=0.1)
    ring(cx, (0, -0.16, 1.2), 0.52, 0.05, '#ff8a96', 'horn', n=10); EMBLEM['arcane'](cx, (0, 1.2), 0.34, -0.2, '#ff8a96', 'horn', 0)
@thing('r_den', 'relic')                  # Den Stone
def _(cx):
    B(cx, (0, 0, 0.8), (1.0, 0.72, 0.82), STONE, jit=0.07); B(cx, (0.05, 0, 1.5), (0.6, 0.5, 0.16), GREEN, 'soft', sub=1, jit=0.08)
    plate(cx, [(-0.36, 0.04), (0.36, 0.04), (0.36, 0.6), (0.2, 0.86), (0, 0.94), (-0.2, 0.86), (-0.36, 0.6)], 0.2, NIGHT, 'flat', y=-0.6)
    for s in (-1, 1): B(cx, (s * 0.12, -0.72, 0.42), (0.05, 0.03, 0.04), GOLD, 'glow', 2.5, sub=1, jit=0)
@thing('r_pup', 'relic')                  # Underdog
def _(cx):
    ring(cx, (0, 0, 1.25), 0.7, 0.15, RED, 'soft', n=10); X(cx, (0.0, -0.1, 1.94), (0.3, 0.14, 0.24), GOLD, 'metal', bevel=0.04)
    ring(cx, (0, -0.1, 0.5), 0.1, 0.03, STEEL, n=6); disc(cx, (0, -0.12, 0.26), 0.3, 0.08, GOLD, segs=10); plate(cx, starpts(5, 0.19, 0.08, (0, 0.26)), 0.05, WHITE, 'glow', 1.5, y=-0.18)
    for a in (40, 90, 140): p = (math.cos(math.radians(a)) * 0.7, -0.16, 1.25 + math.sin(math.radians(a)) * 0.7); B(cx, p, 0.06, STEEL, 'metal', sub=1)
@thing('r_egg', 'relic')                  # Nursery
def _(cx):
    ring(cx, (0, 0, 0.3), 0.72, 0.24, WOOD, 'soft', axis='z', n=9); ring(cx, (0, 0, 0.42), 0.6, 0.16, '#b58a54', 'soft', axis='z', n=7)
    for a in (20, 150, 260): d = V((math.cos(math.radians(a)), math.sin(math.radians(a)), 0)); R(cx, d * 0.5 + V((0, 0, 0.3)), d * 1.08 + V((0, 0, 0.52)), 0.04, 0.03, WOOD_D)
    egg = B(cx, (0, 0, 1.05), (0.56, 0.56, 0.78), '#f4ecd8', 'horn', jit=0.02); paint(egg, cx.m(CYAN, 'horn'), lambda c, n: (math.sin(c.x * 9 + c.z * 7) + math.sin(c.y * 11 - c.z * 5)) > 1.1)
@thing('r_compass', 'relic')              # Wild Compass
def _(cx):
    disc(cx, (0, 0, 0.95), 0.9, 0.24, GOLD, segs=12); disc(cx, (0, -0.1, 0.95), 0.74, 0.12, '#f4ecd8', 'soft', segs=12); ring(cx, (0, 0, 2.0), 0.16, 0.05, GOLD, n=8)
    with around(cx, (0, 0.95), -35):
        O(cx, (0, -0.2, 0.95), (0, -0.2, 1.6), 0.22, 0.08, RED, 'horn', waist=0.12, flat=(0, 1, 0)); O(cx, (0, -0.2, 0.95), (0, -0.2, 0.3), 0.22, 0.08, STEEL, 'metal', waist=0.12, flat=(0, 1, 0))
    B(cx, (0, -0.24, 0.95), 0.08, GOLD_D, 'metal', sub=1)
    for a in (0, 90, 180, 270): B(cx, (math.cos(math.radians(a)) * 0.62, -0.17, 0.95 + math.sin(math.radians(a)) * 0.62), 0.045, IRON, 'flat', sub=1, jit=0)


# ---------------------------------------------------------------- shrine boons
@thing('b_splice', 'boon')
def _(cx):
    for k, c in ((0, PINK), (1, CYAN)):
        P(cx, [(math.cos(t * 1.9 + k * 3.1416) * 0.5, math.sin(t * 1.9 + k * 3.1416) * 0.5, 0.1 + t * 0.27) for t in range(8)], [0.11] * 8, c, 'horn', 0.4)
    for t in range(1, 7): a = t * 1.9; R(cx, (math.cos(a) * 0.45, math.sin(a) * 0.45, 0.1 + t * 0.27), (-math.cos(a) * 0.45, -math.sin(a) * 0.45, 0.1 + t * 0.27), 0.04, 0.04, '#f4f0e6', 'horn', segs=4)
@thing('b_evolve', 'boon')
def _(cx):
    plate(cx, at(ARROW, 0.95, (0, 1.05)), 0.3, LEAF, 'glow', 0.7, bevel=0.08, dome=0.14)
    for x, z, k in ((-0.9, 1.6, 0.2), (0.92, 0.7, 0.16), (-0.8, 0.4, 0.12)): plate(cx, starpts(4, k, k * 0.35, (x, z)), 0.06, '#fff0b0', 'glow', 2.6)
def skull(cx, bone=BONE, dark=INK):
    B(cx, (0, 0, 1.25), (0.78, 0.7, 0.68), bone, 'horn', jit=0.03); X(cx, (0, -0.1, 0.56), (0.72, 0.6, 0.44), bone, 'horn', bevel=0.1)
    for s in (-1, 1): B(cx, (s * 0.3, -0.6, 1.2), (0.19, 0.1, 0.21), dark, 'flat', sub=1, jit=0)
    plate(cx, [(0, 0.98), (0.1, 0.78), (-0.1, 0.78)], 0.1, dark, 'flat', y=-0.62)
    for i in range(3): X(cx, (-0.22 + i * 0.22, -0.41, 0.48), (0.04, 0.04, 0.3), dark, 'flat', bevel=0.0)
@thing('b_pact', 'boon')
def _(cx): skull(cx); plate(cx, at(DROP, 0.26, (0.82, 0.5)), 0.14, '#ff3b52', 'glow', 1.6, y=-0.3, dome=0.06)
def book(cx, cover=RED, mark=GOLD):
    with grp(cx, T(0, 0, 1.0) @ rot(y=-10)):
        X(cx, (0, 0, 0), (1.4, 0.46, 1.8), cover, 'soft', bevel=0.05); X(cx, (0.06, 0, 0), (1.34, 0.36, 1.66), '#f4ecd8', 'soft', bevel=0.02)
        X(cx, (-0.6, 0, 0), (0.24, 0.5, 1.84), mix(cl(cover), INK, 0.3), 'soft', bevel=0.04); plate(cx, starpts(5, 0.34, 0.15, (0.1, 0.1)), 0.06, mark, 'metal', y=-0.26, dome=0.05)
        X(cx, (0.36, -0.2, -0.86), (0.14, 0.04, 0.34), mark, 'soft', bevel=0.0)
@thing('b_train', 'boon')
def _(cx): book(cx)
@thing('b_mutate', 'boon')
def _(cx):
    with grp(cx, T(0, 0, 1.0) @ rot(x=-24, z=28)):
        X(cx, (0, 0, 0), (1.3, 1.3, 1.3), '#f4f0e6', 'horn', bevel=0.14)
        five = ((-0.36, -0.36), (0.36, 0.36), (0, 0), (-0.36, 0.36), (0.36, -0.36))
        for u, w in five: B(cx, (u, -0.66, w), (0.11, 0.03, 0.11), VIOLET, 'glow', 0.6, sub=1, jit=0); B(cx, (u, w, 0.66), (0.11, 0.11, 0.03), VIOLET, 'glow', 0.6, sub=1, jit=0)
        for u, w in five[:3]: B(cx, (0.66, u, w), (0.03, 0.11, 0.11), VIOLET, 'glow', 0.6, sub=1, jit=0); B(cx, (-0.66, u, w), (0.03, 0.11, 0.11), VIOLET, 'glow', 0.6, sub=1, jit=0)


# ---------------------------------------------------------------- the world: trees, rocks, flowers, and what stands in a land
def trunk(cx, h, r, col='#7a5230'): R(cx, (0, 0, 0), (0, 0, h), r, r * 0.7, col, segs=6); R(cx, (0, 0, 0), (0, 0, h * 0.22), r * 1.5, r, col, segs=6)
@thing('tree', 'prop', u=30)
def _(cx):
    trunk(cx, 1.2, 0.2)
    for c, s, col in (((0, 0, 1.62), (1.02, 0.9, 0.78), '#3f8f3f'), ((-0.52, 0.05, 2.2), (0.66, 0.6, 0.56), '#469a45'), ((0.5, 0, 2.28), (0.64, 0.6, 0.56), '#4aa049'), ((0, -0.05, 2.74), (0.54, 0.5, 0.46), '#5cab4e')): B(cx, c, s, col, 'soft', jit=0.08)
@thing('tree2', 'prop', u=28)
def _(cx):
    trunk(cx, 1.0, 0.2, '#6a4a2a'); B(cx, (0, 0, 1.5), (1.0, 0.92, 0.95), '#2f7f4a', 'soft', jit=0.08); B(cx, (0.05, -0.05, 2.28), (0.7, 0.66, 0.6), '#479a5c', 'soft', jit=0.08)
@thing('pine', 'prop', u=32)
def _(cx):
    trunk(cx, 0.7, 0.16, '#5a4030')
    for i in range(4):
        r = 1.0 - i * 0.2; z = 0.5 + i * 0.62; R(cx, (0, 0, z), (0, 0, z + 0.98), r, 0.04, '#2a6a6a', 'soft', segs=7, roll=i * 25); R(cx, (0, 0, z + 0.52), (0, 0, z + 1.0), r * 0.52, 0.03, '#f4fbff', 'soft', segs=7, roll=i * 25)
@thing('deadtree', 'prop', u=30)
def _(cx):
    c = '#3a2a2a'; P(cx, [(0, 0, 0), (0.05, 0, 0.9), (-0.05, 0, 1.7), (0.1, 0, 2.3)], [0.26, 0.2, 0.15, 0.08], c)
    for pts, rr in (([(0, 0, 1.0), (-0.5, 0, 1.5), (-0.9, 0, 2.2)], [0.13, 0.09, 0.02]), ([(0, 0, 1.4), (0.5, 0, 1.9), (0.95, 0, 2.7)], [0.12, 0.09, 0.02]), ([(0.05, 0, 2.2), (-0.3, 0, 2.7), (-0.4, 0, 3.1)], [0.08, 0.06, 0.02]), ([(0.08, 0, 2.2), (0.35, 0, 2.8), (0.3, 0, 3.2)], [0.08, 0.05, 0.02]), ([(-0.6, 0, 1.7), (-1.0, 0, 1.75), (-1.3, 0, 1.6)], [0.06, 0.04, 0.02])):
        P(cx, pts, rr, c, segs=5)
    for p in ((-0.9, 0, 2.3), (0.95, 0, 2.8), (0.3, 0, 3.3)): B(cx, p, 0.07, '#ff7a3d', 'glow', 3.0, sub=1)
@thing('spire', 'prop', u=32)
def _(cx):
    R(cx, (0, 0, 0), (0.05, 0, 3.1), 0.58, 0.1, '#a88a5a', segs=5); R(cx, (-0.55, 0, 0), (-0.48, 0, 1.75), 0.38, 0.08, '#987a4c', segs=5, roll=30); R(cx, (0.55, 0.1, 0), (0.6, 0, 1.3), 0.34, 0.07, '#7a6040', segs=5, roll=10)
    for z, r in ((0.7, 0.5), (1.4, 0.4), (2.1, 0.28)): ring(cx, (0.02, 0, z), r, 0.035, '#7a6040', 'body', axis='z', n=5)
    for p in ((0.2, -0.4, 1.0), (-0.5, -0.3, 0.8), (0.1, -0.22, 2.2)): B(cx, p, 0.05, '#ffe14d', 'glow', 3.0, sub=1)
@thing('crystaltree', 'prop', u=30)
def _(cx):
    for a, b, w, col in (((0, 0, 0), (0.05, 0, 3.0), 0.95, '#7a4dd0'), ((-0.3, 0, 0), (-0.95, 0, 1.9), 0.6, '#6a3ad0'), ((0.3, 0.1, 0), (1.0, 0, 2.1), 0.62, '#8a5de0'), ((0, -0.3, 0), (-0.3, -0.4, 1.3), 0.5, '#9a6bff'), ((0.2, -0.2, 0), (0.5, -0.4, 1.0), 0.42, '#b88aff')):
        O(cx, a, b, w, w * 0.85, col, 'horn', 0.3, waist=0.4)
    for p in ((0.05, 0, 3.05), (-0.98, 0, 1.95), (1.03, 0, 2.15)): B(cx, p, 0.08, '#ffd0ff', 'glow', 3.0, sub=1)
def rock(cx, c1, c2, kind='body', glow=None, shards=None):
    a = B(cx, (0, 0, 0.42), (0.82, 0.62, 0.46), c1, kind, jit=0.1); B(cx, (0.42, 0.05, 0.6), (0.5, 0.44, 0.46), c2, kind, jit=0.1); B(cx, (-0.62, -0.1, 0.22), (0.3, 0.28, 0.24), c2, kind, sub=1, jit=0.1)
    if glow: K.cracks(cx, a, cx.m(glow, 'glow', 3.0), n=4, steps=4, width=0.04)
    if shards:
        for p, q in (((0.4, 0, 0.8), (0.6, 0, 1.5)), ((-0.1, 0, 0.7), (-0.3, 0, 1.3)), ((0.1, -0.2, 0.6), (0.2, -0.4, 1.1))): O(cx, p, q, 0.3, 0.28, shards, 'horn', 0.5, waist=0.4)
THINGS['rock'] = dict(fn=lambda cx: rock(cx, '#8a8f9a', '#a0a6b0'), group='prop', u=12)
THINGS['basalt'] = dict(fn=lambda cx: rock(cx, '#4a3a3a', '#5a4848', glow='#ff7a3d'), group='prop', u=12)
THINGS['icerock'] = dict(fn=lambda cx: rock(cx, '#b8e0f8', '#d8f0ff', 'horn'), group='prop', u=12)
THINGS['crystal'] = dict(fn=lambda cx: rock(cx, '#6a5a9a', '#7a6ab0', shards='#b88aff'), group='prop', u=12)
def tuft(cx, n, h):
    for i in range(n):
        k = i - (n - 1) / 2; O(cx, (k * 0.16, 0.04 * (i % 2), 0), (k * 0.3 + (0.08 if i % 2 else -0.06), 0, h * (1.0 - 0.16 * abs(k)) * (0.85 if i % 2 else 1)), 0.26, 0.1, CLAY, 'soft', waist=0.3, flat=(0, 1, 0))
THINGS['tuft'] = dict(fn=lambda cx: tuft(cx, 5, 0.9), group='clayprop', u=11)
THINGS['tuft2'] = dict(fn=lambda cx: tuft(cx, 6, 1.1), group='clayprop', u=13)
def flower(cx, col):
    P(cx, [(0, 0, 0), (0.04, 0, 0.5), (0, 0, 0.92)], [0.05, 0.045, 0.04], '#4c8a42', 'soft', segs=5); leaf(cx, (0.02, 0, 0.3), (0.4, -0.05, 0.55), 0.2, cl('#5cab4e'))
    for i in range(5): a = math.radians(90 + i * 72); B(cx, (math.cos(a) * 0.26, -0.08, 0.98 + math.sin(a) * 0.26), (0.2, 0.09, 0.2), col, 'soft', sub=1)
    B(cx, (0, -0.16, 0.98), 0.12, '#fff1a8', 'glow', 1.5, sub=1)
for _i, _c in enumerate(('#ff8ab0', '#f2e3a0', '#9ad4f6')): THINGS['flower%d' % _i] = dict(fn=(lambda cx, c=_c: flower(cx, c)), group='prop', u=11)
def chest_body(cx):
    X(cx, (0, 0, 0.45), (1.6, 1.0, 0.9), '#8a5a34', bevel=0.06)
    for s in (-1, 1): X(cx, (s * 0.56, 0, 0.45), (0.16, 1.04, 0.94), GOLD, 'metal', bevel=0.02)
def chest_lid(cx):
    X(cx, (0, -0.5, 0.2), (1.66, 1.06, 0.4), '#9a6a40', bevel=0.14)
    for s in (-1, 1): X(cx, (s * 0.56, -0.5, 0.2), (0.16, 1.1, 0.44), GOLD, 'metal', bevel=0.02)
@thing('chest', 'prop', u=13)
def _(cx):
    chest_body(cx)
    with grp(cx, T(0, 0.5, 0.9)): chest_lid(cx)
    X(cx, (0, -0.54, 0.86), (0.3, 0.1, 0.36), GOLD, 'metal', bevel=0.04); B(cx, (0, -0.6, 0.84), 0.06, '#fff7c8', 'glow', 3.0, sub=1, jit=0)
@thing('chest_open', 'prop', u=14)
def _(cx):
    chest_body(cx); X(cx, (0, 0, 0.86), (1.44, 0.86, 0.1), '#ffe07a', 'glow', 1.6, bevel=0.0)
    for x, y in ((-0.4, -0.1), (0.3, 0.1), (0, -0.25)): disc(cx, (x, y, 0.96), 0.2, 0.08, GOLD, segs=8, axis=(0.2, 0.2, 1))
    with grp(cx, T(0, 0.5, 0.9) @ rot(x=-75)): chest_lid(cx)
@thing('tent', 'prop', u=22)
def _(cx):
    t = plate(cx, [(-1.55, 0), (1.55, 0), (0, 1.75)], 2.0, '#f4e8d0', 'soft'); paint(t, cx.m('#d94d5c', 'soft'), lambda c, n: abs(n.y) < 0.5 and int((c.y + 3) / 0.34) % 2 == 0)
    plate(cx, [(-0.46, 0), (0.46, 0), (0, 1.0)], 0.1, NIGHT, 'flat', y=-1.0); plate(cx, [(-1.62, 0), (-1.42, 0), (0, 1.6), (1.42, 0), (1.62, 0), (0, 1.84)], 0.12, '#d94d5c', 'soft', y=-1.02)
    R(cx, (0, -1.0, 1.75), (0, -1.0, 2.2), 0.03, 0.03, WOOD_D); plate(cx, [(0, 2.2), (0.4, 2.08), (0, 1.96)], 0.04, GOLD, 'soft', y=-1.0)
@thing('fire', 'prop', u=12)
def _(cx):
    for a in (25, -25, 90): tf(R(cx, (-0.6, 0, 0.1), (0.6, 0, 0.1), 0.1, 0.09, '#6a4020', segs=5), rot(z=a))
    K.flame(cx, (0, 0, 0.16), 1.25, cl('#ff7a3d'))
@thing('shrine', 'prop', u=24)
def _(cx):
    X(cx, (0, 0, 0.2), (1.3, 1.0, 0.4), '#6a6f8a', bevel=0.06); R(cx, (0, 0, 0.4), (0, 0, 1.9), 0.46, 0.36, '#9a9fb0', segs=4, roll=45); X(cx, (0, 0, 1.98), (0.94, 0.8, 0.22), '#9a9fb0', bevel=0.05)
    O(cx, (0, 0, 1.9), (0, 0, 2.7), 0.7, 0.6, '#b4b9c8', 'body', waist=0.25)
    for z, k in ((0.78, 0.07), (1.0, 0.1), (1.28, 0.13), (1.56, 0.1)): plate(cx, ngon(4, k, (0, z)), 0.06, '#9af4ff', 'glow', 3.0, y=-0.36 + (z - 0.7) * 0.03)
@thing('gate', 'prop', u=32)
def _(cx):
    plate(cx, [(-0.7, 0), (0.7, 0), (0.7, 2.6), (-0.7, 2.6)], 0.2, NIGHT, 'flat', y=0.12)
    for s in (-1, 1): X(cx, (s * 0.95, 0, 1.3), (0.6, 0.64, 2.6), '#8a8fa0', bevel=0.07); X(cx, (s * 0.95, 0, 0.14), (0.76, 0.8, 0.28), '#5a5f7a', bevel=0.05)
    X(cx, (0, 0, 2.82), (2.8, 0.76, 0.5), '#8a8fa0', bevel=0.07); plate(cx, [(-1.1, 3.06), (1.1, 3.06), (0, 3.66)], 0.66, '#9a9fb0', bevel=0.05)
    B(cx, (0, -0.4, 2.84), 0.16, '#ffe14d', 'glow', 3.0, sub=1)
THINGS['coinbig'] = dict(fn=lambda cx: coin(cx, (0, 0, 1.0), 0.95), group='prop', u=9)

# people: a figure about five heads tall, jointed at the hip, knee, shoulder and elbow so that it can be posed.
# Four kinds (a capped tamer with a pack, a ponytail and a satchel, a wide hat and a capelet, long hair and a long coat)
# in seven outfits. pal = (hat, or hair where there is no hat; trim; coat). Skin and hair go by the outfit.
PEOPLE = (('#3b5dc9', '#ffcd75', '#e8eef4'), ('#b13e53', '#ffcd75', '#38b764'), ('#5d275d', '#73eff6', '#ef7d57'), ('#333c57', '#ff5ccd', '#566c86'), ('#ffcd75', '#b13e53', '#3b5dc9'), ('#8a5a34', '#a7f070', '#b13e53'), ('#f4f4f4', '#9a6bff', '#29366f'))
SKINS = ('#f0c8a0', '#d9a273', '#8f5d3e', '#f3d3b4', '#c08a5e', '#e6b78c', '#a5724c')
HAIRS = ('#4a3020', '#2a2230', '#1e1a22', '#c98a3a', '#3a2a1c', '#7a2f22', '#8d8d9c')
TROUSER, BOOT = '#3d4663', '#4a3426'
# a pose, in degrees: lt, rt thigh forward; lk, rk knee bent; la, ra arm forward; le, re elbow bent; ro right arm out to the side; lean the trunk forward
STANCE = {'idle': dict(la=-4, ra=-4, le=10, re=10), 'w1': dict(lt=30, lk=14, rt=-24, rk=38, la=-26, le=14, ra=30, re=28, lean=3), 'w2': dict(rt=30, rk=14, lt=-24, lk=38, ra=-26, re=14, la=30, le=28, lean=3),
          'cmd': dict(lt=16, lk=8, rt=-14, rk=12, la=-14, le=42, ra=132, re=10, ro=34, lean=6)}
PEOPLE_FRONT, PEOPLE_BACK = ('idle', 'w1', 'w2', 'cmd'), ('b', 'bw1', 'bw2')
def person(cx, kind, pal, pose='idle'):
    hat, trim, coat = pal; j = PEOPLE.index(pal); skin = SKINS[j]; hair = hat if kind in (1, 3) else HAIRS[j]; dark = lambda c, k=0.25: mix(cl(c), INK, k)
    q = STANCE[{'b': 'idle', 'bw1': 'w1', 'bw2': 'w2'}.get(pose, pose)]; g = lambda k: q.get(k, 0); HIP = 1.02
    def reach(p, fwd, ln, out=0): a, o = math.radians(fwd), math.radians(out); return V(p) + V((math.sin(o), -math.sin(a) * math.cos(o), -math.cos(a) * math.cos(o))) * ln
    for sd, t, k in ((-1, g('lt'), g('lk')), (1, g('rt'), g('rk'))):
        hip = V((sd * 0.115, 0, HIP)); knee = reach(hip, t, 0.47); ank = reach(knee, t - k, 0.43); f = math.radians(t - k); d = V((0, -math.sin(f), -math.cos(f))); toe = V((0, -math.cos(f), math.sin(f)))
        P(cx, [hip, knee, ank], [0.105, 0.085, 0.068], TROUSER, 'soft'); R(cx, ank - d * 0.14, ank + d * 0.07, 0.082, 0.085, BOOT, 'soft')
        B(cx, ank + d * 0.07 + toe * 0.07, (0.085, 0.15, 0.062), BOOT, 'soft', sub=1, r=rot(x=-(t - k)))
    with grp(cx, T(0, 0, HIP) @ rot(x=g('lean')) @ T(0, 0, -HIP)):
        hem = 0.62 if kind == 3 else 0.9 if kind == 1 else 0.84
        B(cx, (0, 0, 1.04), (0.2, 0.14, 0.13), TROUSER, 'soft', sub=1); R(cx, (0, 0, 1.14), (0, 0, hem), 0.2, 0.25 if kind != 3 else 0.28, coat, 'soft', segs=8)
        B(cx, (0, 0, 1.27), (0.2, 0.14, 0.2), coat, 'soft', jit=0.02); B(cx, (0, -0.005, 1.48), (0.25, 0.155, 0.19), coat, 'soft', jit=0.02)
        R(cx, (0, 0, 1.08), (0, 0, 1.15), 0.215, 0.215, trim, 'soft', segs=8); B(cx, (0, -0.2, 1.115), (0.045, 0.03, 0.045), GOLD, 'metal', sub=1, jit=0)     # belt and buckle
        if kind == 3: X(cx, (0, -0.16, 1.36), (0.05, 0.04, 0.5), trim, 'soft', bevel=0.01)                                                       # the coat's facing
        for sd, a, e, o in ((-1, g('la'), g('le'), 6), (1, g('ra'), g('re'), 6 + g('ro'))):
            sh = V((sd * 0.27, 0, 1.56)); el = reach(sh, a, 0.33, sd * o); wr = reach(el, a + e, 0.3, sd * o * 0.6)
            B(cx, sh, 0.105, coat, 'soft', sub=1); P(cx, [sh, el, wr], [0.085, 0.07, 0.055], coat, 'soft'); R(cx, wr + (el - wr) * 0.22, wr, 0.066, 0.062, trim, 'soft'); B(cx, wr + (wr - el) * 0.2, 0.062, skin, 'soft', sub=1)
        R(cx, (0, 0, 1.6), (0, 0, 1.76), 0.065, 0.06, skin, 'soft'); B(cx, (0, 0, 1.655), (0.13, 0.115, 0.05), trim, 'soft', sub=1)               # neck and collar
        B(cx, (0, -0.01, 1.93), (0.175, 0.19, 0.215), skin, 'soft', jit=0.015); B(cx, (0, -0.06, 1.8), (0.13, 0.13, 0.1), skin, 'soft', sub=1, jit=0.01)   # head and jaw
        for sd in (-1, 1): B(cx, (sd * 0.172, 0.01, 1.92), (0.03, 0.045, 0.06), skin, 'soft', sub=1); B(cx, (sd * 0.072, -0.172, 1.945), (0.026, 0.02, 0.036), INK, 'flat', sub=1, jit=0); X(cx, (sd * 0.072, -0.178, 2.0), (0.07, 0.02, 0.016), hair, 'soft', bevel=0.0)
        B(cx, (0, -0.2, 1.895), (0.026, 0.035, 0.04), dark(skin, 0.12), 'soft', sub=1, jit=0); X(cx, (0, -0.172, 1.82), (0.07, 0.02, 0.014), dark(skin, 0.45), 'flat', bevel=0.0)
        if kind == 0:     # a tamer: short hair under a peaked cap, a scarf, a pack on the back
            B(cx, (0, 0.035, 1.98), (0.19, 0.2, 0.18), hair, 'soft', jit=0.03); B(cx, (0, 0.0, 2.085), (0.2, 0.21, 0.1), hat, 'soft', sub=1, jit=0.02); X(cx, (0, -0.22, 2.05), (0.3, 0.2, 0.035), trim, 'soft', bevel=0.012, r=rot(x=-8))
            O(cx, (0.08, -0.1, 1.64), (0.2, -0.16, 1.36), 0.12, 0.04, trim, 'soft', waist=0.5)
            X(cx, (0, 0.21, 1.4), (0.32, 0.17, 0.4), LEATH, 'soft', bevel=0.05); X(cx, (0, 0.24, 1.6), (0.34, 0.16, 0.09), LEATH_D, 'soft', bevel=0.03)
            for sd in (-1, 1): X(cx, (sd * 0.17, -0.08, 1.45), (0.05, 0.2, 0.3), LEATH_D, 'soft', bevel=0.01)
        elif kind == 1:   # a fringe, a ponytail tied with a ribbon, a satchel on a strap
            B(cx, (0, 0.035, 1.99), (0.195, 0.205, 0.2), hair, 'soft', jit=0.03); B(cx, (0, -0.13, 2.08), (0.17, 0.08, 0.07), hair, 'soft', sub=1)
            P(cx, [(0, 0.2, 2.02), (0, 0.33, 1.9), (0.02, 0.32, 1.58)], [0.07, 0.09, 0.03], hair, 'soft'); B(cx, (0, 0.23, 2.03), 0.062, trim, 'soft', sub=1)
            P(cx, [(-0.24, -0.1, 1.6), (0.0, -0.17, 1.32), (0.22, -0.08, 1.06)], [0.028, 0.028, 0.028], LEATH_D, 'soft', segs=4); X(cx, (0.27, -0.04, 0.98), (0.12, 0.24, 0.2), LEATH, 'soft', bevel=0.03)
        elif kind == 2:   # hair to the collar under a wide hat, and a capelet
            B(cx, (0, 0.05, 1.95), (0.19, 0.19, 0.2), hair, 'soft', jit=0.03); disc(cx, (0, 0, 2.08), 0.36, 0.04, hat, 'soft', segs=10, axis=(0, 0, 1)); R(cx, (0, 0, 2.09), (0, 0, 2.3), 0.19, 0.15, hat, 'soft', segs=8)
            ring(cx, (0, 0, 2.12), 0.195, 0.03, trim, 'soft', axis='z', n=8); R(cx, (0, 0.01, 1.68), (0, 0.02, 1.4), 0.12, 0.33, dark(coat, 0.3), 'soft', segs=8)
        else:             # long hair down the back, pinned at the side
            B(cx, (0, 0.04, 2.0), (0.2, 0.21, 0.2), hair, 'soft', jit=0.03); B(cx, (0, 0.16, 1.68), (0.19, 0.09, 0.38), hair, 'soft', jit=0.03)
            for sd in (-1, 1): B(cx, (sd * 0.17, -0.04, 1.82), (0.045, 0.07, 0.2), hair, 'soft', sub=1)
            B(cx, (-0.15, -0.14, 2.08), 0.045, trim, 'soft', sub=1)
    z0 = min(v.co.z for ob in cx.parts for v in ob.data.vertices)          # the lower foot is on the ground, whatever the pose
    for ob in cx.parts: ob.data.transform(T(0, 0, -z0))
for _k in range(4):
    for _j, _p in enumerate(PEOPLE): THINGS['npc%d_%d' % (_k, _j)] = dict(fn=(lambda cx, k=_k, p=_p: person(cx, k, p)), group='npc', u=19)


# ---------------------------------------------------------------- emblems, in clay
def gl(name, fn, **o): THINGS[name] = dict(fn=fn, group='glyph', **o)
for _e in EL: gl('e_' + _e, (lambda cx, e=_e: EMBLEM[e](cx, (0, 1.0), 0.95, 0, CLAY, 'soft', 0)))
def g_paw(cx):
    B(cx, (0, 0, 0.6), (0.6, 0.24, 0.48), CLAY, 'soft', sub=1, jit=0.02)
    for x, z, k in ((-0.68, 1.12, 0.22), (-0.25, 1.52, 0.25), (0.25, 1.52, 0.25), (0.68, 1.12, 0.22)): B(cx, (x, 0, z), (k, 0.2, k * 1.15), CLAY, 'soft', sub=1, jit=0.02)
def g_feather(cx):
    with around(cx, (0, 1.0), -35): R(cx, (0, 0, 0.0), (0, 0, 2.0), 0.06, 0.03, CLAY); plate(cx, at(LEAFS, 0.84, (0, 1.16), 0.66), 0.14, CLAY, 'soft', bevel=0.04, dome=0.12)
def g_horn(cx): P(cx, [(-0.75, 0, 0.3), (-0.2, 0, 0.3), (0.35, 0, 0.62), (0.68, 0, 1.2), (0.72, 0, 1.9)], [0.44, 0.42, 0.34, 0.2, 0.02], CLAY, 'soft', segs=6)
def g_moon(cx): plate(cx, at(MOON, 0.98, (0.12, 1.0)), 0.34, CLAY, 'soft', bevel=0.1)
def g_shield(cx): plate(cx, at(SHIELD, 1.0, (0, 1.0), 0.92), 0.3, CLAY, 'soft', bevel=0.08, dome=0.22)
def g_sword(cx):
    with around(cx, (0, 1.0), -40):
        plate(cx, [(-0.2, 0.62), (0.2, 0.62), (0.2, 1.9), (0, 2.25), (-0.2, 1.9)], 0.14, CLAY, 'soft', bevel=0.05, dome=0.08); X(cx, (0, 0, 0.56), (0.9, 0.2, 0.18), CLAY, 'soft', bevel=0.05)
        R(cx, (0, 0, 0.5), (0, 0, -0.05), 0.1, 0.1, CLAY, 'soft'); B(cx, (0, 0, -0.12), 0.16, CLAY, 'soft', sub=1)
def g_fangs(cx):
    for s in (-1, 1): P(cx, [(s * 0.78, 0, 1.95), (s * 0.7, 0, 1.3), (s * 0.5, 0, 0.7), (s * 0.12, 0, 0.08)], [0.34, 0.33, 0.24, 0.02], CLAY, 'soft', segs=6)
def g_eye(cx):
    plate(cx, [(-1.0, 1.0), (-0.5, 1.45), (0, 1.58), (0.5, 1.45), (1.0, 1.0), (0.5, 0.55), (0, 0.42), (-0.5, 0.55)], 0.24, CLAY, 'soft', bevel=0.07)
    disc(cx, (0, -0.14, 1.0), 0.36, 0.1, INK, 'flat', segs=8); B(cx, (-0.1, -0.22, 1.1), 0.1, CLAY, 'soft', sub=1, jit=0)
def g_bow(cx):
    ring(cx, (0.5, 0, 1.0), 1.05, 0.11, CLAY, 'soft', n=10, arc=(110, 250)); R(cx, (0.14, 0, 1.98), (0.14, 0, 0.02), 0.03, 0.03, CLAY, 'soft', segs=4)
    R(cx, (-0.8, 0, 1.0), (0.75, 0, 1.0), 0.06, 0.06, CLAY, 'soft'); O(cx, (-0.62, 0, 1.0), (-1.05, 0, 1.0), 0.4, 0.2, CLAY, 'soft', waist=0.1, flat=(0, 1, 0))
def g_plus(cx): X(cx, (0, 0, 1.0), (0.62, 0.3, 1.9), CLAY, 'soft', bevel=0.09); X(cx, (0, 0, 1.0), (1.9, 0.3, 0.62), CLAY, 'soft', bevel=0.09)
def g_banner(cx):
    R(cx, (-0.7, 0, 0), (-0.7, 0, 2.1), 0.06, 0.06, CLAY, 'soft'); B(cx, (-0.7, 0, 2.14), 0.11, CLAY, 'soft', sub=1)
    plate(cx, [(-0.62, 1.95), (0.85, 1.95), (0.85, 0.5), (0.48, 0.82), (0.12, 0.5), (-0.25, 0.82), (-0.62, 0.5)], 0.1, CLAY, 'soft', bevel=0.03, dome=0.08)
def g_heart(cx): plate(cx, at(HEART, 0.95, (0, 1.02)), 0.4, CLAY, 'soft', bevel=0.12, dome=0.2)
def g_coin(cx): disc(cx, (0, 0, 1.0), 0.95, 0.22, CLAY, 'soft', segs=10); ring(cx, (0, -0.1, 1.0), 0.72, 0.07, CLAY, 'soft', n=10); X(cx, (0, -0.14, 1.0), (0.2, 0.08, 0.8), CLAY, 'soft', bevel=0.03)
for _n, _f in (('t_pack', g_paw), ('t_sky', g_feather), ('t_titan', g_horn), ('t_spirit', g_moon), ('c_bulwark', g_shield), ('c_striker', g_sword), ('c_stalker', g_fangs), ('c_seer', g_eye), ('c_ranger', g_bow), ('c_mender', g_plus),
               ('r_banner', g_banner), ('heart', g_heart), ('coin', g_coin), ('paw', g_paw), ('sword', g_sword), ('skull', skull)): gl(_n, _f)


# ---------------------------------------------------------------- camera and picture
def aim(cx, cam, o, yaw, el):
    """Turn the thing, and put the camera so that it fills its frame. -> (w, h) in rendered pixels"""
    sc = bpy.context.scene; Rm = rot(z=yaw)
    for ob in cx.parts: ob.matrix_world = Rm
    bpy.context.view_layer.update()
    e = math.radians(el); fwd = V((0, math.cos(e), -math.sin(e))); right = V((1, 0, 0)); up = fwd.cross(right).normalized()
    if up.z < 0: up = -up
    us, vs = [], []
    for ob in cx.parts:
        co = np.empty(len(ob.data.vertices) * 3, dtype=np.float32); ob.data.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ np.array(Rm.to_3x3()).T
        us.append(co @ np.array(right)); vs.append(co @ np.array(up))
    u = np.concatenate(us); v = np.concatenate(vs); u0, u1, v0, v1 = u.min(), u.max(), v.min(), v.max(); du, dv = u1 - u0, v1 - v0
    if o['fit'] == 'box': w = h = o['size'] * SS; pad = 3 * SS; ppu = (w - 2 * pad) / max(du, dv)
    else: h = int(round(o['u'] * o['ppu'])) * SS; pad = 2 * SS; ppu = (h - 2 * pad) / dv; w = int(math.ceil(du * ppu)) + 2 * pad
    centre = right * (u0 + u1) / 2 + up * (v0 + v1) / 2
    cam.location = centre - fwd * 20; cam.rotation_euler = fwd.to_track_quat('-Z', 'Y').to_euler()
    cam.data.ortho_scale = max(w, h) / ppu; cam.data.clip_start, cam.data.clip_end = 0.1, 100
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    return w, h

def shoot(cx, cam, path, o, yaw=20, el=12, line=1.3, ink=None, colours=128):
    sc = bpy.context.scene; w, h = aim(cx, cam, o, yaw, el); tmp = os.path.join(bpy.app.tempdir, 'wc_thing.png')
    sc.render.filepath = tmp; bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp, check_existing=False); px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im)
    px = K.outline(px.reshape(h, w, 4), line * SS, ink or (0.07, 0.055, 0.11))
    w2, h2 = w // SS, h // SS; prem = px[:h2 * SS, :w2 * SS].copy(); prem[..., :3] *= prem[..., 3:4]
    small = prem.reshape(h2, SS, w2, SS, 4).mean(axis=(1, 3)); nz = small[..., 3] > 1e-4
    for k in range(3): small[..., k][nz] /= small[..., 3][nz]
    if o['fit'] != 'box': cols = np.where(small[..., 3].max(axis=0) > 0.02)[0]; small = small[:, cols[0]:cols[-1] + 1]
    K.write_png(path, small, colours); return small.shape[1], small.shape[0]

def names(sel=None):
    """What sel picks: thing names and group names, or everything."""
    if not sel or sel == ['all']: return list(THINGS)
    return [n for n in THINGS if n in sel or THINGS[n]['group'] in sel]

def build(name):
    K.clear(); t = THINGS[name]; cx = Th(name, clay=GROUPS[t['group']]['dir'] == 'glyphs')
    t['fn'](cx); return cx

def render(sel=None):
    """Build and render the things named. -> {name: (w, h)}"""
    cam = K.stage(); done = {}
    for n in names(sel):
        t = THINGS[n]; g = GROUPS[t['group']]; out = os.path.join(ART, g['dir']); os.makedirs(out, exist_ok=True)
        cx = build(n); o = dict(g, **{k: v for k, v in t.items() if k not in ('fn', 'group')})
        done[n] = shoot(cx, cam, os.path.join(out, n + '.png'), o, yaw=o.get('yaw', 20), el=o.get('el', 12), line=o.get('line', 1.3), colours=o.get('colours', 128))
    return done

def sheet(path, sel=None, cols=8, cell=96, zoom=2, bg=(0.11, 0.1, 0.2), tint=None):
    """A contact sheet of the pictures named, each `zoom` times its size on the game's panel colour, for looking them over."""
    ns = names(sel); rows = (len(ns) + cols - 1) // cols; cv = np.empty((rows * cell, cols * cell, 4), dtype=np.float32); cv[..., :3] = bg; cv[..., 3] = 1
    for k, n in enumerate(ns):
        f = os.path.join(ART, GROUPS[THINGS[n]['group']]['dir'], n + '.png')
        if not os.path.exists(f): continue
        im = bpy.data.images.load(f, check_existing=False); w, h = im.size; px = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(px); bpy.data.images.remove(im); px = px.reshape(h, w, 4)
        if h > cell or w > cell: st = int(math.ceil(max(w, h) / cell)); px = px[:h // st * st:st, :w // st * st:st]; h, w = px.shape[:2]
        if tint: px = px.copy(); px[..., :3] *= np.array(tint[k % len(tint)])
        x0 = (k % cols) * cell + (cell - w) // 2; y0 = (rows - 1 - k // cols) * cell + (cell - h) // 2; a = px[..., 3:4]
        cv[y0:y0 + h, x0:x0 + w, :3] = cv[y0:y0 + h, x0:x0 + w, :3] * (1 - a) + px[..., :3] * a
    cv = np.repeat(np.repeat(cv, zoom, axis=0), zoom, axis=1)
    out = bpy.data.images.new('wc_sheet', cv.shape[1], cv.shape[0], alpha=True); out.pixels.foreach_set(cv.ravel()); out.filepath_raw = path; out.file_format = 'PNG'; out.save(); bpy.data.images.remove(out)
    return cv.shape[1], cv.shape[0]

def anim(sel=None):
    """The strip of frames of each person named (all of them if none are): PEOPLE_FRONT from the front, PEOPLE_BACK
    from behind, to art/anim/<frame>.png, as creatures.anim makes them for the creatures. -> {name: (cell w, h, n)}"""
    out = os.path.join(ART, 'anim'); os.makedirs(out, exist_ok=True); done = {}; k = PEOPLE_S / 7
    for n in [n for n in names(sel) if THINGS[n]['group'] == 'npc']:
        kind, j = int(n[3]), int(n[5:])
        def make(pose, kind=kind, j=j, n=n): K.clear(); cx = Th(n); person(cx, kind, PEOPLE[j], pose); return cx
        frames = [(lambda p=p: make(p), 20, i == 0) for i, p in enumerate(PEOPLE_FRONT)] + [(lambda p=p: make(p), 160, i == 0) for i, p in enumerate(PEOPLE_BACK)]
        done[n] = K.strip(os.path.join(out, n + '.png'), frames, (19 * 7 - 4) * k, 2 * k, el=12, line=1.3 * k, ink=lambda cx: (0.07, 0.055, 0.11), colours=128, room=(2.4, 1.3)); print(n, done[n], flush=True)
    return done

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    print(anim(args[1:]) if args[:1] == ['anim'] else render(args))
