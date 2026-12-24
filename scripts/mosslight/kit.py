"""Models every ruin, machine, plant and the Stone Guardian, then writes kit.glb.

    blender -b --factory-startup -P scripts/mosslight/kit.py -- <scans folder> <out.glb>

The scans come from models.mjs. Each node keeps its own origin, a vertex colour
with baked contact shading, and a material name that world.js turns into a
surface (stone, rock, marble, bark, gold, bronze, wood, leaf, petal, glow, glass).
"""
import json
import math
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from forge import (TAU, Mesh, Part, ball, box, clean, curve, fbm, lathe, mix, normals, petal, profile, rock, shade,
                   smooth, srgb, triangulated, tube)

scans, target = sys.argv[sys.argv.index('--') + 1:][:2]
STONE, PALE, DARK = srgb('#c3b89f'), srgb('#d9d0ba'), srgb('#8d8672')
MARBLE, GOLD, BRONZE = srgb('#efe7da'), srgb('#f0b850'), srgb('#b9783f')
WOOD, WOOD2, VERDI = srgb('#8a5a34'), srgb('#6b4327'), srgb('#4f9a86')
LEAF, LEAF2, PINK, CREAM = srgb('#5d9a36'), srgb('#a9d052'), srgb('#ff9dbd'), srgb('#fff4dc')
SUN, MOON = srgb('#ffc061'), srgb('#7ff0e0')
rng = np.random.default_rng(11)
kit = []


def add(parts, reach=.5, floor=.4, ground=None, skip=(), rays=40):
    shade(parts, reach=reach, floor=floor, ground=ground, skip=skip, rays=rays)
    kit.extend(parts)


def tint(c, amount=.06):
    return np.clip(c * (1 + rng.uniform(-amount, amount)) + rng.uniform(-.012, .012, 3), 0, 1)


def hewn(w, h, d, c=STONE, bevel=.05, wobble=.012):
    """One dressed block with soft worn corners."""
    m = box(w, h, d, tint(c)).bevel(min(bevel, min(w, h, d) * .3), 2)
    k = fbm(m.v, 2, 2.2, rng.uniform(0, 50))
    m.v += normals(m) * (k * wobble * 3)[:, None]
    return m


def pier(w, d, h, course=.5, c=STONE, taper=0):
    m, y, i = None, 0, 0
    while y < h - .02:
        t = min(course * rng.uniform(.85, 1.15), h - y)
        if h - y - t < course * .4:
            t = h - y
        k = 1 - taper * y / h
        if i % 2 and w > .8:
            s = rng.uniform(.42, .58)
            b = hewn(w * k * s - .02, t - .02, d * k, c).move(-w * k * (1 - s) / 2) + hewn(w * k * (1 - s) - .02, t - .02, d * k, c).move(w * k * s / 2)
        else:
            b = hewn(w * k, t - .02, d * k, c)
        b.move(rng.uniform(-.015, .015), y + t / 2, rng.uniform(-.015, .015))
        m = b if m is None else m + b
        y += t
        i += 1
    return m


def vault(ri, ro, depth, n=11, c=STONE, sweep=math.pi):
    """A ring of voussoirs springing from y = 0."""
    m = None
    for i in range(n):
        a0, a1 = (math.pi - sweep) / 2 + sweep * i / n, (math.pi - sweep) / 2 + sweep * (i + 1) / n
        key = i == n // 2
        out = ro * (1.09 if key else rng.uniform(.985, 1.02))
        b = box(1, 1, 1, tint(PALE if key else c)).bevel(.06, 2)

        def bend(v, a0=a0, a1=a1, out=out, key=key):
            t = v[:, 0] + .5
            g = .012 / ri
            a = a0 + g + (a1 - a0 - 2 * g) * t
            r = ri + (out - ri) * (v[:, 1] + .5)
            return np.stack([r * np.cos(a), r * np.sin(a), v[:, 2] * depth * (1.08 if key else 1)], 1)
        b.warp(bend)
        b.f = [q[::-1] for q in b.f]
        m = b if m is None else m + b
    return m


def ring(r, tubeR, seg=36, side=8, c=GOLD, arc=TAU, start=0):
    closed = arc >= TAU - .001
    n = seg if closed else seg + 1
    pts = [(r * math.cos(start + arc * i / seg), r * math.sin(start + arc * i / seg), 0) for i in range(n)]
    return tube(pts, tubeR, side, c, ring=closed)


def scan(name, node=0):
    """Geometry of a downloaded glTF scan, welded so it can be simplified."""
    base = os.path.join(scans, name)
    with open(os.path.join(base, name + '.gltf')) as f:
        g = json.load(f)
    blob = {}

    def read(i):
        a = g['accessors'][i]
        view = g['bufferViews'][a['bufferView']]
        uri = os.path.basename(g['buffers'][view['buffer']]['uri'])
        if uri not in blob:
            with open(os.path.join(base, uri), 'rb') as f:
                blob[uri] = f.read()
        kind = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]
        width = {'SCALAR': 1, 'VEC3': 3}[a['type']]
        return np.frombuffer(blob[uri], kind, a['count'] * width, view.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, width)
    p = g['meshes'][node]['primitives'][0]
    v, f = read(p['attributes']['POSITION']).astype(float), read(p['indices']).reshape(-1, 3)
    key, inverse = np.unique(np.round(v, 5), axis=0, return_inverse=True)
    f = inverse.reshape(-1)[f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    return Mesh(key, f)


def grounded(m, height=None):
    lo, hi = m.v.min(0), m.v.max(0)
    m.move(-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2)
    return m.scale(height / (hi[1] - lo[1])) if height else m


# -- gates -------------------------------------------------------------------
def gates():
    piers = None
    for s in (-1, 1):
        p = pier(1.35, 1.35, .5, .5, DARK) + pier(1.08, 1.08, 3.0, .56).move(0, .5) + hewn(1.42, .3, 1.42, PALE).move(0, 3.62)
        p.move(s * 2.95)
        piers = p if piers is None else piers + p
    ringed = vault(2.35, 3.42, 1.16, 13).move(0, 3.76)
    crown = hewn(1.5, .34, 1.3, PALE).move(.2, 7.36) + hewn(.7, .5, .9).move(-1.6, 6.98).turn('z', 0) + hewn(.9, .36, 1).move(1.75, 6.92)
    emblem = ring(.44, .055, 28, 8).move(0, 6.68, .68) + ball(.2, 14, 9, GOLD).scale(1, 1, .5).move(0, 6.68, .66)
    add([Part('archway', piers + ringed + crown, 'stone', smooth_angle=.7), Part('archway_gold', emblem, 'gold')], .7, ground=0)

    add([Part('vault', vault(1, 1.36, 1, 11), 'stone', smooth_angle=.7)], .4)

    bars = None
    for i in range(5):
        b = box(.72, 4.96, .26, tint(WOOD, .12)).bevel(.05, 1).move((i - 2) * .785, 2.48)
        bars = b if bars is None else bars + b
    band = None
    for y in (.7, 2.45, 4.2):
        b = box(3.94, .3, .42, BRONZE).bevel(.05, 1).move(0, y)
        for i in range(5):
            b = b + ball(.09, 8, 6, GOLD).move((i - 2) * .785, y, .22)
        band = b if band is None else band + b
    sun = ring(.62, .07, 28, 8).move(0, 2.45, .28) + ball(.3, 14, 8, GOLD).scale(1, 1, .4).move(0, 2.45, .26)
    add([Part('keepgate', bars, 'wood', smooth_angle=.6), Part('keepgate_metal', band + sun, 'gold', smooth_angle=.7)], .4)

    # The moon gate: two sliding halves of one carved disc.
    slab = pier(2.76, .62, 5, .84, PALE).move(-1.4)
    slab = slab + hewn(2.7, .3, .8, STONE).move(-1.4, .15)
    arcs = None
    for r in (.95, 1.55, 2.2):
        a = ring(r, .07, 20, 8, GOLD, math.pi - .1, math.pi / 2 + .05).move(0, 2.6, .37)
        arcs = a if arcs is None else arcs + a
    rays = None
    for i in range(6):
        a = math.pi / 2 + .28 + i * (math.pi - .56) / 5
        b = box(.42, .09, .1, GOLD).bevel(.03, 1).move(1.87).turn('z', a).move(0, 2.6, .36)
        rays = b if rays is None else rays + b
    rune = ring(.5, .1, 14, 8, CREAM, math.pi - .1, math.pi / 2 + .05).move(0, 2.6, .37)
    add([Part('moonleaf', slab, 'stone', smooth_angle=.7), Part('moonleaf_gold', arcs + rays, 'gold'), Part('moonleaf_glow', rune, 'glow')], .5)

    # The Ancient Sluice Gate.
    planks = None
    for i in range(8):
        b = box(1.0, 5.3, .4, tint(srgb('#7a5a3c'), .12)).bevel(.05, 1).move((i - 3.5) * 1.02, 2.65)
        planks = b if planks is None else planks + b
    frame = None
    for y in (.3, 2.0, 5.1):
        b = box(8.16, .34, .62, VERDI).bevel(.06, 1).move(0, y)
        frame = b if frame is None else frame + b
    for x in (-3.9, 0, 3.9):
        frame = frame + box(.36, 5.36, .64, VERDI).bevel(.06, 1).move(x, 2.68)
    for s in (-1, 1):
        frame = frame + ring(.86, .14, 32, 8, BRONZE).move(s * 2.2, 1.55 + 1.7, .34)
        frame = frame + tube([(s * 2.2, .3, .34), (s * 2.2, 2.4, .34)], .1, 8, BRONZE)
    for i in range(9):
        frame = frame + ball(.09, 8, 6, GOLD).move((i - 4) * .97, 5.1, .33) + ball(.09, 8, 6, GOLD).move((i - 4) * .97, .3, .33)
    add([Part('sluice', planks, 'wood', smooth_angle=.6), Part('sluice_metal', frame, 'bronze', smooth_angle=.7)], .5)


# -- devices -----------------------------------------------------------------
def crystal(h, r, c0, c1, sides=6):
    m = lathe([(r * .72, 0), (r, h * .18), (r * .86, h * .72)], sides, c0, close=False)
    top = lathe([(r * .86, h * .72), (.004, h)], sides, c1, close=False)
    m = m + top
    m.c = mix(c0, c1, np.clip(m.v[:, 1] / h, 0, 1) ** 1.4)
    return m


def devices():
    foot = lathe(profile([(.95, 0), (.98, .12), (.8, .2), (.56, .3), (.5, .62), (.66, .8), (.7, .9)], 3), 20, STONE)
    seat = ring(.6, .06, 28, 8, GOLD).turn('x', math.pi / 2).move(0, .9)
    shards = crystal(1.25, .3, srgb('#ff8a2b'), CREAM).move(0, .86)
    for i in range(6):
        a = i * TAU / 6 + .3
        shards = shards + crystal(rng.uniform(.45, .8), rng.uniform(.13, .19), srgb('#ff7a22'), srgb('#ffd27a')).turn('x', rng.uniform(.28, .5)).turn('y', a).move(math.sin(a) * .22, .84, math.cos(a) * .22)
    add([Part('sunseed', foot, 'stone', smooth_angle=.8), Part('sunseed_gold', seat, 'gold'), Part('sunseed_glow', shards, 'crystal', smooth_angle=.2)], .5, ground=0, skip=('sunseed_glow',))

    stem = lathe(profile([(.62, 0), (.6, .14), (.42, .24), (.3, .55), (.62, .92), (.86, 1.12), (.8, 1.2), (.5, 1.06)], 3), 22, STONE)
    rim = ring(.84, .05, 32, 8, GOLD).turn('x', math.pi / 2).move(0, 1.16)
    coal = None
    for i in range(9):
        a, r = i * 2.4, .1 + .055 * i
        b = rock(.26, .2, .26, .25, 1, i, srgb('#ff7a2a')).move(math.sin(a) * r, 1.12, math.cos(a) * r)
        coal = b if coal is None else coal + b
    add([Part('brazier', stem, 'stone', smooth_angle=.8), Part('brazier_gold', rim, 'gold'), Part('brazier_glow', coal, 'crystal')], .5, ground=0, skip=('brazier_glow',))

    # Lotus bud: a stone cup, a glowing heart and one petal that the game fans out.
    cup = lathe(profile([(.9, 0), (.92, .12), (.7, .22), (.55, .36), (.7, .5), (.62, .56), (.3, .5)], 3), 20, STONE)
    sepals = None
    for i in range(7):
        p = petal(1.0, .5, .25, .12, .03, LEAF * .8, LEAF2, 3, 5).turn('y', i * TAU / 7).move(0, .5)
        sepals = p if sepals is None else sepals + p
    heart = ball(.24, 14, 10, MOON).scale(1, 1.2, 1).move(0, .84)
    add([Part('bud', cup, 'stone', smooth_angle=.8), Part('bud_leaf', sepals, 'leaf'), Part('bud_glow', heart, 'glow')], .4, ground=0, skip=('bud_glow',))
    add([Part('bud_petal', petal(.92, .52, .32, .1, .03, srgb('#f7fbff'), srgb('#5fe0d6'), 4, 7, 2), 'petal')], .2, .75)

    # Prism mirror and the two beam lamps.
    post = lathe(profile([(.5, 0), (.5, .1), (.26, .22), (.2, .5), (.26, .62)], 3), 16, STONE)
    yoke = ring(.78, .07, 28, 8, BRONZE, math.pi, math.pi) + ball(.12, 10, 8, GOLD).move(.78) + ball(.12, 10, 8, GOLD).move(-.78)
    add([Part('mirror', post, 'stone', smooth_angle=.8), Part('mirror_yoke', yoke, 'bronze')], .3)
    glass = lathe([(.56, -.05), (.64, 0), (.56, .05)], 28, CREAM).turn('x', math.pi / 2)
    rimm = ring(.64, .065, 32, 8, GOLD)
    for i in range(8):
        a = i * TAU / 8
        rimm = rimm + ball(.06, 8, 6, GOLD).move(math.cos(a) * .72, math.sin(a) * .72)
    add([Part('mirror_glass', glass, 'glass'), Part('mirror_rim', rimm, 'gold')], .2, .7)

    base = lathe(profile([(.85, 0), (.86, .14), (.6, .26), (.44, .5), (.42, .9), (.56, 1.02)], 3), 18, STONE)
    barrel = lathe(profile([(.34, -.5), (.44, -.36), (.4, 0), (.5, .34), (.56, .46), (.46, .47)], 3), 20, BRONZE).turn('x', -math.pi / 2).move(0, 1.55)
    hoop = ring(.55, .05, 28, 8, GOLD).move(0, 1.55, -.44) + ring(.43, .045, 24, 8, GOLD).move(0, 1.55, .3)
    lens = ball(.4, 18, 10, CREAM).scale(1, 1, .34).move(0, 1.55, -.42)
    add([Part('emitter', base, 'stone', smooth_angle=.8), Part('emitter_metal', barrel, 'bronze', smooth_angle=.7), Part('emitter_gold', hoop, 'gold'), Part('emitter_glow', lens, 'glow')], .4, ground=0, skip=('emitter_glow',))

    iris = ring(.5, .1, 32, 8, GOLD)
    for i in range(12):
        a = i * TAU / 12
        iris = iris + petal(.36, .16, .1, .1, .03, GOLD, GOLD, 2, 3).turn('x', -.2).move(0, 0, .5).turn('y', a).turn('x', math.pi / 2)
    add([Part('eye', iris, 'gold'), Part('eye_glow', ball(.4, 18, 10, CREAM).scale(1, 1, .3), 'glow')], .3, .6, skip=('eye_glow',))

    disc = lathe(profile([(1.18, -.1), (1.2, .06), (1.12, .13), (.98, .14), (.94, .1)], 2), 30, PALE)
    add([Part('plate', disc, 'stone', smooth_angle=.6), Part('plate_glow', ring(.72, .045, 36, 6, CREAM).turn('x', math.pi / 2).move(0, .12), 'glow')], .2, .6, skip=('plate_glow',))

    gem = crystal(.62, .34, CREAM, srgb('#ffe3f4'), 6) + crystal(.62, .34, CREAM, srgb('#d6fbff'), 6).scale(1, -1, 1)
    halo = ring(.74, .035, 40, 6, GOLD).turn('x', 1.2) + ring(.92, .028, 44, 6, GOLD).turn('x', 1.75).turn('z', .5)
    add([Part('relay_glow', gem, 'crystal', smooth_angle=.2), Part('relay', halo, 'gold')], .3, .8, skip=('relay_glow',))


def machines():
    # Waterwheel, axis along x, radius 4.
    timber, metal = None, ring(3.7, .1, 48, 6, BRONZE).turn('y', math.pi / 2).move(.72) + ring(3.7, .1, 48, 6, BRONZE).turn('y', math.pi / 2).move(-.72)
    for i in range(16):
        a = i * TAU / 16
        b = box(1.62, .82, .1, tint(WOOD, .1)).bevel(.03, 1).move(0, 3.74).turn('x', a)
        if i % 2 == 0:
            for s in (-1, 1):
                b = b + box(.16, 3.5, .22, tint(WOOD2, .1)).bevel(.03, 1).move(s * .62, 1.95).turn('x', a)
        timber = b if timber is None else timber + b
    hub = lathe(profile([(.3, -1.3), (.62, -1), (.5, 0), (.62, 1), (.3, 1.3)], 3), 16, BRONZE).turn('z', math.pi / 2)
    for i in range(24):
        a = i * TAU / 24
        metal = metal + ball(.09, 6, 4, GOLD).move(.84, 3.7).turn('x', a) + ball(.09, 6, 4, GOLD).move(-.84, 3.7).turn('x', a)
    add([Part('wheel', timber, 'wood', smooth_angle=.6), Part('wheel_metal', metal + hub, 'bronze', smooth_angle=.8)], .7, .45)

    def cog(r, teeth, depth):
        pts = []
        for i in range(teeth * 4):
            a, k = i * TAU / (teeth * 4), i % 4
            pts.append((a, r if k in (1, 2) else r * .84))
        v, f, n = [], [], len(pts)
        for z in (-depth / 2, depth / 2):
            for a, q in pts:
                v.append((math.cos(a) * q, math.sin(a) * q, z))
        for z in (-depth / 2, depth / 2):
            for a, q in pts:
                v.append((math.cos(a) * r * .56, math.sin(a) * r * .56, z))
        for i in range(n):
            j = (i + 1) % n
            f += [(i, j, n + j, n + i), (n + i, n + j, 3 * n + j, 3 * n + i), (j, i, 2 * n + i, 2 * n + j), (2 * n + j, 2 * n + i, 3 * n + i, 3 * n + j)]
        m = Mesh(v, f, BRONZE)
        for i in range(5):
            m = m + box(r * .12, r * 1.2, depth * .6, BRONZE).turn('z', i * TAU / 5).move(0, 0, 0)
        return m + ring(r * .56, depth * .24, 28, 6, GOLD) + ball(r * .16, 12, 8, GOLD)
    add([Part('gear', cog(1, 14, .2), 'bronze', smooth_angle=.5)], .3, .5)

    deck = box(3.36, .34, 3.56, tint(STONE)).bevel(.07, 2).move(0, -.17)
    trim = box(3.44, .16, 3.64, BRONZE).bevel(.04, 1).move(0, -.36) + ring(1.1, .05, 36, 6, GOLD).turn('x', math.pi / 2).move(0, .015)
    for x in (-1.5, 1.5):
        for z in (-1.6, 1.6):
            trim = trim + ball(.12, 10, 8, GOLD).move(x, .02, z)
    add([Part('lift', deck, 'stone', smooth_angle=.6), Part('lift_metal', trim, 'bronze', smooth_angle=.7)], .3, .6)

    sundeck = lathe(profile([(.4, -.62), (1.1, -.5), (1.5, -.26), (1.6, -.1), (1.56, 0), (1.3, .0)], 3), 32, PALE)
    spokes = ring(1.56, .06, 48, 8, GOLD).turn('x', math.pi / 2).move(0, -.03) + ring(.6, .045, 32, 6, GOLD).turn('x', math.pi / 2).move(0, .012)
    for i in range(12):
        spokes = spokes + petal(.52, .16, 0, 0, .04, GOLD, GOLD, 2, 3).move(0, 0.0, .78).turn('y', i * TAU / 12)
    add([Part('sunlift', sundeck, 'stone', smooth_angle=.7), Part('sunlift_gold', spokes, 'gold'),
         Part('sunlift_glow', ball(.3, 16, 8, SUN).scale(1, .5, 1).move(0, -.66), 'glow')], .3, .6, skip=('sunlift_glow',))

    pan = lathe(profile([(.7, -.24), (1.16, -.14), (1.24, -.02), (1.16, 0), (1.0, -.012)], 3), 28, tint(PALE))
    add([Part('pan', pan, 'stone', smooth_angle=.7), Part('pan_gold', ring(1.18, .055, 40, 8, GOLD).turn('x', math.pi / 2).move(0, -.02), 'gold')], .2, .7)
    prop = pier(1.1, 1.0, .5, .5) + lathe(profile([(.5, 0), (.42, .3), (.16, .62)], 3), 14, STONE).move(0, .45)
    beam = box(5.9, .2, .5, tint(WOOD)).bevel(.05, 2) + box(1, .3, .62, BRONZE).bevel(.06, 1)
    add([Part('fulcrum', prop, 'stone', smooth_angle=.7), Part('seesaw', beam, 'wood', smooth_angle=.7)], .4, .5)

    # Leaf barge: one enormous curled leaf with a lantern at the prow.
    v, f, cols = [], [], []
    nu, nv = 14, 18
    for j in range(nv + 1):
        t = j / nv * 2 - 1
        half = 2.72 * (1 - abs(t) ** 3.2 * .82)
        for i in range(nu + 1):
            u = i / nu * 2 - 1
            lip = max(0, abs(u) - .8) / .2
            y = .5 * lip ** 2 + .85 * max(0, abs(t) - .84) / .16 * (1.0 if t < 0 else .5) - .02 * math.cos(u * 14 + abs(t) * 8)
            v.append((u * half, y, t * 3.0))
            cols.append(mix(LEAF, LEAF2, .25 + .5 * (abs(u * 7 - round(u * 7)) < .2) + .2 * lip))
    n = nu + 1
    for j in range(nv):
        for i in range(nu):
            a = j * n + i
            f.append((a, a + n, a + n + 1, a + 1))
    top = Mesh(v, f, np.array(cols).reshape(-1, 3))
    under = top.copy()
    under.v = under.v * [.94, 1, .95] - [0, .22, 0]
    under.f = [q[::-1] for q in under.f]
    under.c = under.c * .85
    leaf = top + under
    edge = [j * n for j in range(nv + 1)] + [nv * n + i for i in range(1, nu + 1)] + [j * n + nu for j in range(nv - 1, -1, -1)] + [i for i in range(nu - 1, 0, -1)]
    off = len(top.v)
    for k in range(len(edge)):
        a, b = edge[k], edge[(k + 1) % len(edge)]
        leaf.f.append((a, off + a, off + b, b))
    mast = tube(curve([(0, .3, -2.75), (0, 1.3, -2.95), (0, 2.2, -2.7), (0, 2.45, -2.2), (0, 2.25, -1.95)], 4), lambda t: .1 * (1 - .55 * t), 8, WOOD)
    rib = tube([(0, .03, -2.8), (0, .02, 0), (0, .03, 2.8)], .09, 8, LEAF2, .5)
    add([Part('barge', leaf + rib, 'leaf'), Part('barge_mast', mast, 'wood')], .4, .72)

    # Lily pad with a notch, radius 1.
    v, f, cols = [(0, 0, 0)], [], [LEAF2]
    seg, rings = 34, 4
    for k in range(1, rings + 1):
        for i in range(seg + 1):
            a = .16 + (TAU - .32) * i / seg
            r = k / rings
            lift = .1 * max(0, r - .75) / .25 + .012 * math.sin(a * 9) * r
            v.append((math.sin(a) * r, lift - .02 * (1 - r), math.cos(a) * r))
            cols.append(mix(LEAF2, LEAF * .9, r * .8 + .2 * (i % 4 == 0)))
    for i in range(seg):
        f.append((0, 1 + i, 2 + i))
    for k in range(rings - 1):
        for i in range(seg):
            a = 1 + k * (seg + 1) + i
            f.append((a, a + seg + 1, a + seg + 2, a + 1))
    pad = Mesh(v, f, np.array(cols).reshape(-1, 3))
    add([Part('lilypad', pad, 'leaf')], .2, .8)
    bloom = None
    for layer, (count, length, up) in enumerate(((9, .62, .3), (7, .5, .75), (5, .36, 1.4))):
        for i in range(count):
            p = petal(length, .26, .3, .15, .02, CREAM, PINK if layer < 2 else CREAM, 3, 5).turn('x', -up * .62).turn('y', (i + layer * .5) * TAU / count)
            bloom = p if bloom is None else bloom + p
    add([Part('lotus', bloom.reduce(.45), 'petal'), Part('lotus_glow', ball(.12, 10, 8, SUN).move(0, .16), 'glow')], .2, .7, skip=('lotus_glow',))


# -- ruins -------------------------------------------------------------------
def ruins():
    def shaft(h, c, broken=False):
        flutes = 12
        m = lathe([(.46 * (1 - .12 * t) , h * t) for t in np.linspace(0, 1, 9)], flutes * 2, c)
        a = np.arctan2(m.v[:, 0], m.v[:, 2])
        k = 1 - .07 * (np.round(a / TAU * flutes * 2) % 2)
        m.v[:, 0] *= k
        m.v[:, 2] *= k
        if broken:
            top = m.v[:, 1] > h * .9
            m.v[top, 1] += (m.v[top, 0] * .9 + fbm(m.v[top], 2, 3, 5) * .5)
        return m
    foot = lathe(profile([(.78, 0), (.78, .2), (.62, .26), (.66, .4), (.52, .5)], 2), 24, MARBLE)
    cap = lathe(profile([(.44, 0), (.58, .12), (.5, .2), (.76, .46), (.8, .5)], 2), 24, MARBLE).move(0, 4.4) + hewn(1.7, .28, 1.7, MARBLE).move(0, 5.04)
    add([Part('column', foot + shaft(3.95, MARBLE).move(0, .46) + cap, 'marble', smooth_angle=.7)], .5, .5, ground=0)
    add([Part('column_broken', foot.copy() + shaft(2.2, MARBLE, True).move(0, .46), 'marble', smooth_angle=.7)], .5, .5, ground=0)
    drum = shaft(1.6, MARBLE).turn('z', math.pi / 2).move(.8, .42)
    add([Part('column_fallen', drum, 'marble', smooth_angle=.7)], .4, .5, ground=0)

    post = pier(.62, .62, .4, .4, DARK) + tube(curve([(0, .35, 0), (.03, 1.3, 0), (0, 2.2, 0), (.2, 2.72, 0), (.52, 2.72, 0)], 4), lambda t: .13 - .06 * t, 8, WOOD2)
    cage = lathe(profile([(.04, .0), (.2, -.06), (.24, -.12)], 2), 10, BRONZE).move(.52, 2.56) + lathe([(.2, 0), (.22, .05), (.2, .08)], 10, BRONZE).move(.52, 2.06)
    for i in range(5):
        a = i * TAU / 5
        cage = cage + tube([(.52 + .19 * math.sin(a), 2.08, .19 * math.cos(a)), (.52 + .21 * math.sin(a), 2.46, .21 * math.cos(a))], .02, 5, BRONZE)
    add([Part('post', post, 'wood', smooth_angle=.8), Part('post_metal', cage, 'bronze', smooth_angle=.8), Part('post_glow', ball(.13, 10, 8, SUN).scale(1, 1.3, 1).move(.52, 2.28), 'glow')], .4, .5, ground=0, skip=('post_glow',))

    tablet = rock(.95, 1.5, .34, .1, 3, 4, STONE).move(0, .72)
    glyph = ring(.22, .032, 24, 6, CREAM).move(0, .95, .2) + tube([(-.2, .55, .2), (.2, .55, .2)], .028, 6, CREAM) + tube([(-.13, .42, .2), (.13, .42, .2)], .028, 6, CREAM)
    add([Part('memory', tablet, 'stone'), Part('memory_glow', glyph, 'glow')], .4, .5, ground=0, skip=('memory_glow',))

    dais = lathe([(1.7, 0), (1.7, .16), (1.62, .2)], 28, STONE) + lathe([(1.2, .2), (1.2, .38), (1.12, .42)], 24, PALE)
    add([Part('dais', dais, 'stone', smooth_angle=.6), Part('dais_glow', ring(1.4, .035, 40, 6, CREAM).turn('x', math.pi / 2).move(0, .2), 'glow')], .3, .6, ground=0, skip=('dais_glow',))

    bust = grounded(scan('marble_bust_01'), 4).reduce(.2)
    add([Part('bust', bust.paint(MARBLE), 'marble')], .7, .4)
    bull = grounded(scan('bull_head'), 1.5).reduce(.17)
    add([Part('bull', bull.paint(srgb('#8fae9c')), 'bronze')], .3, .4)
    stump = grounded(scan('tree_stump_01'), 1).reduce(.07)
    add([Part('stump', stump.paint(srgb('#8a6d50')), 'bark')], .3, .4, ground=0)
    for i, (name, node) in enumerate((('rock_moss_set_01', 0), ('rock_moss_set_01', 1), ('rock_moss_set_01', 3), ('rock_moss_set_02', 1), ('rock_moss_set_02', 3))):
        b = grounded(scan(name, node), 1).reduce(.05)
        add([Part('rock%d' % i, b.paint(srgb('#a39d90')), 'rock')], .35, .4, ground=0)


# -- plants ------------------------------------------------------------------
def trunk(seed, h, r, bend):
    r0 = np.random.default_rng(seed)
    path = curve([(0, -.6, 0), (bend * .2, h * .3, .1), (bend * .9, h * .62, -.2), (bend * .7, h, .1)], 5)
    m = tube(path, lambda t: r * (1 - .62 * t) * (1 + .9 * max(0, .16 - t) / .16), 12, (1, 1, 1))
    tips = []
    for i in range(6):
        a, t = i * 2.4 + seed, .5 + i * .085
        o = np.array(path[int(t * (len(path) - 1))])
        d = np.array([math.sin(a), .62 + r0.uniform(0, .4), math.cos(a)]) * h * r0.uniform(.24, .34)
        m = m + tube(curve([o - d * .06, o + d * .45 + [0, -.08 * h, 0], o + d], 4), lambda t, k=r * (.42 - i * .04): k * (1 - .7 * t), 7)
        tips.append(o + d)
    for i in range(6):
        a = i * TAU / 6 + .4
        m = m + tube(curve([(math.sin(a) * r * .5, r * 1.3, math.cos(a) * r * .5), (math.sin(a) * r * 1.6, r * .35, math.cos(a) * r * 1.6), (math.sin(a + .2) * r * 2.9, -.35, math.cos(a + .2) * r * 2.9)], 4), lambda t: r * .42 * (1 - .75 * t), 7)
    k = fbm(m.v * [1, .35, 1], 3, 1.6 / r, seed)
    m.v += normals(m) * (k * r * .3)[:, None]
    return m.paint(srgb('#8d7257')), [list(map(float, p)) for p in tips + [path[-1]]]


def blades(count, spread, h, w, c0, c1, seed, lean=.35):
    r0 = np.random.default_rng(seed)
    v, f, c = [], [], []
    for _ in range(count):
        a, q = r0.uniform(0, TAU), spread * math.sqrt(r0.uniform())
        x, z, hh, yaw = math.sin(a) * q, math.cos(a) * q, h * r0.uniform(.6, 1.15), r0.uniform(0, TAU)
        dx, dz = math.sin(a) * lean * hh * r0.uniform(.3, 1), math.cos(a) * lean * hh * r0.uniform(.3, 1)
        sx, sz = math.cos(yaw) * w, math.sin(yaw) * w
        i = len(v)
        for t, k in ((0, 1), (.5, .78)):
            v += [(x + dx * t * t - sx * k, hh * t, z + dz * t * t - sz * k), (x + dx * t * t + sx * k, hh * t, z + dz * t * t + sz * k)]
            c += [mix(c0, c1, t)] * 2
        v.append((x + dx, hh * .97, z + dz))
        c.append(c1)
        f += [(i, i + 1, i + 3, i + 2), (i + 2, i + 3, i + 4)]
    return Mesh(v, f, np.array(c).reshape(-1, 3))


def plants():
    tips = {}
    for i, (h, r, bend) in enumerate(((6.4, .42, .9), (8.2, .52, -1.3))):
        m, tips['trunk%d' % i] = trunk(i + 3, h, r, bend)
        add([Part('trunk%d' % i, m, 'bark')], .8, .42, ground=0)
    # A ball of leaves that takes its light like one soft volume, and a sparser
    # one with bigger leaves for trees further off.
    for name, count, lo, hi, seed in (('leafball', 124, .13, .215, 5), ('leaffar', 46, .24, .36, 6)):
        r0 = np.random.default_rng(seed)
        v, f, c = [], [], []
        for i in range(count):
            d = r0.normal(size=3)
            d /= np.linalg.norm(d)
            q = d * (r0.uniform(.6, 1.02)) * [1, .82, 1]
            side = np.cross(d, r0.normal(size=3))
            side /= np.linalg.norm(side)
            up = np.cross(side, d) + d * .35
            s = r0.uniform(lo, hi)
            i0 = len(v)
            # Widest near the stalk, pointed at the tip, folded along the middle.
            v += [q - up * s, q + side * s * .56 - up * s * .22, q + up * s - d * s * .3, q - side * s * .56 - up * s * .22]
            k = np.clip(.5 + d[1] * .45 + r0.uniform(-.14, .14), 0, 1) * np.clip(np.linalg.norm(q), 0, 1)
            c += [mix(srgb('#5d8f2c'), srgb('#cbe878'), k)] * 4
            f += [(i0, i0 + 1, i0 + 2), (i0, i0 + 2, i0 + 3)]
        puff = Part(name, Mesh(v, f, np.array(c).reshape(-1, 3)), 'foliage')
        puff.round = True
        kit.append(puff)
    tuft = Part('tuft', blades(15, .26, .42, .02, srgb('#4c7a26'), srgb('#b7dd62'), 3), 'foliage')
    tuft.up = True
    kit.append(tuft)
    reeds = Part('reed', blades(9, .24, 1.35, .028, srgb('#4f7f3a'), srgb('#c4dc7c'), 9, .22), 'foliage')
    reeds.up = True
    kit.append(reeds)

    fern = None
    for i in range(7):
        length, arch = rng.uniform(.75, 1.05), rng.uniform(.5, .8)
        frond = None
        for k in range(7):
            t = (k + 1) / 8
            y, z = arch * length * math.sin(t * 2.35) * .75, length * t
            size = .24 * math.sin(math.pi * (t * .86 + .1)) + .03
            for s in (-1, 1):
                leaflet = Mesh([(0, 0, 0), (s * size * .5, .025, .05 + size * .1), (s * size, -.03, size * .5), (s * size * .42, 0, -.035)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], mix(srgb('#4c8330'), srgb('#a5d65a'), t)).move(0, y, z)
                frond = leaflet if frond is None else frond + leaflet
        frond.turn('y', i * TAU / 7 + rng.uniform(-.2, .2))
        fern = frond if fern is None else fern + frond
    part = Part('fern', fern, 'foliage')
    part.up = True
    kit.append(part)

    bell = None
    glow = None
    for i in range(4):
        a, h = i * 1.9, .55 + .16 * i
        x, z = math.sin(a) * .14, math.cos(a) * .14
        s = tube(curve([(x * .3, 0, z * .3), (x, h * .7, z), (x * 2.2, h, z * 2.2), (x * 2.9, h * .9, z * 2.9)], 3), .014, 5, LEAF)
        cupc = lathe(profile([(.035, .1), (.075, .06), (.085, 0), (.12, -.05)], 2), 8, srgb('#9fc7ff'), close=False)
        cupc = cupc + Mesh(cupc.v * .96, [q[::-1] for q in cupc.f], CREAM)
        s = s + cupc.move(x * 2.9, h * .86, z * 2.9)
        bell = s if bell is None else bell + s
        g = ball(.035, 6, 5, CREAM).move(x * 2.9, h * .86 - .02, z * 2.9)
        glow = g if glow is None else glow + g
    add([Part('bell', bell.reduce(.34), 'petal'), Part('bell_glow', glow.reduce(.5), 'glow')], .1, .8, skip=('bell_glow',))

    cap = None
    for x, z, s in ((0, 0, 1), (.26, .12, .62), (-.2, .2, .48)):
        m = lathe(profile([(.05, 0), (.04, .16), (.05, .24)], 2), 8, CREAM) + lathe(profile([(.05, .22), (.2, .22), (.19, .3), (.1, .38), (.01, .4)], 3), 14, srgb('#ff8f6b'))
        m.scale(s).move(x, 0, z)
        cap = m if cap is None else cap + m
    add([Part('mushroom', cap.reduce(.3), 'petal')], .15, .6, ground=0)

    # A hanging strand of ivy, one unit long, for walls and island rims.
    strand = tube([(0, 0, 0), (.03, -.5, .02), (-.02, -1, 0)], .012, 4, LEAF * .7)
    for i in range(16):
        y, s = -i / 16, 1 if i % 2 else -1
        size = .13 * (1.1 - i / 24)
        strand = strand + Mesh([(0, 0, 0), (s * size * .8, .02, .05), (s * size * 1.1, -size * .7, .07), (s * size * .2, -size * .9, .05)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], mix(srgb('#4d7f2e'), srgb('#9ccc55'), rng.uniform())).move(0, y, .02)
    part = Part('ivy', strand, 'foliage')
    part.front = True
    kit.append(part)
    return tips


# -- the Stone Guardian ------------------------------------------------------
def guardian():
    G = srgb('#d8cfbd')
    P = []

    def boulder(w, h, d, seed, detail=3, rough=.07):
        m = rock(w, h, d, rough, detail, seed, G)
        return m
    torso = boulder(12, 13.5, 8.4, 1, 4, .06)
    torso.warp(lambda v: v * np.stack([1 - .16 * smooth(0, 7, v[:, 1]), np.ones(len(v)), 1 - .12 * smooth(0, 7, v[:, 1])], 1))
    torso.move(0, 6.2, 0)
    # A round niche in the chest, where the heart lantern sits.
    d = np.hypot(torso.v[:, 0], torso.v[:, 1] - 7.4)
    front = torso.v[:, 2] > 0
    torso.v[:, 2] -= np.where(front, 1.35 * (1 - smooth(1.4, 2.3, d)), 0)
    belt = None
    for i in range(15):
        a = -1.25 + 2.5 * i / 14
        b = hewn(.92, .9, .5, MARBLE, .1).move(0, 3.5, 5.0).turn('y', a).scale(1.16, 1, .92)
        belt = b if belt is None else belt + b
    P.append(Part('guardian', torso + belt, 'marble', pivot=(0, 0, 0)))
    P.append(Part('guardian_gold', ring(1.95, .17, 40, 8, GOLD).move(0, 7.4, 3.95) + ring(1.45, .08, 36, 6, GOLD).move(0, 7.4, 3.75), 'gold', 'guardian'))
    heart = ball(1.05, 24, 16, CREAM).scale(1, 1.08, .7).move(0, 7.4, 3.2)
    P.append(Part('guardian_heart', heart, 'glow', 'guardian', (0, 7.4, 3.2)))
    for s, n in ((-1, 'L'), (1, 'R')):
        knee = boulder(5.2, 4.4, 7.4, 20 + s, 3, .08).move(s * 5.1, 1.0, 3.6)
        P.append(Part('guardian_leg' + n, knee, 'marble', 'guardian'))
        sh = boulder(4.4, 4.2, 4.6, 30 + s, 3, .08).move(s * 6.6, 11.0, .2)
        upper = tube(curve([(s * 7.2, 10.6, .4), (s * 9.4, 8.2, 2.2), (s * 9.6, 5.8, 4.6)], 5), lambda t: 1.75 - .35 * t + .18 * math.sin(t * 9), 14, G)
        fore = tube(curve([(s * 9.7, 5.9, 4.4), (s * 8.8, 4.9, 7.0), (s * 7.2, 4.55, 8.6)], 5), lambda t: 1.62 + .12 * math.sin(t * 7) - .3 * t, 14, G)
        for m, seed in ((upper, 5), (fore, 9)):
            m.v += normals(m) * (fbm(m.v, 3, .5, seed) * .28)[:, None]
        cuff = ring(1.62, .28, 26, 8, G).turn('y', -s * .75).move(s * 7.6, 4.66, 8.2)
        P.append(Part('guardian_arm' + n, sh + upper + fore, 'marble', 'guardian'))
        P.append(Part('guardian_cuff' + n, cuff.paint(GOLD), 'gold', 'guardian'))
        palm = boulder(3.6, 1.15, 3.3, 40 + s, 3, .07)
        r = np.hypot(palm.v[:, 0], palm.v[:, 2])
        palm.v[:, 1] -= np.where(palm.v[:, 1] > 0, .34 * (1 - smooth(.5, 1.5, r)), 0)
        hand = palm
        for i in range(4):
            x = -1.32 + i * .88
            reach = 1.5 + .25 * math.sin(i * 1.4 + .6)
            finger = tube(curve([(x, .0, 1.3), (x * 1.08, .12, 1.3 + reach * .55), (x * 1.12, .62, 1.3 + reach)], 4), lambda t: .43 - .1 * t, 9, G)
            hand = hand + finger
        thumb = tube(curve([(-s * 1.5, .1, -.3), (-s * 2.2, .35, .3), (-s * 2.35, .85, .8)], 4), lambda t: .44 - .1 * t, 9, G)
        hand = hand + thumb
        P.append(Part('guardian_hand' + n, hand.move(s * 6.2, 4.0, 10.6), 'marble', 'guardian', (s * 6.2, 4.0, 10.6)))

    # Head, modelled looking straight ahead; the game bows it while it sleeps.
    y0 = 13.2
    head = boulder(6.6, 6.2, 5.8, 60, 4, .045)
    head.warp(lambda v: v * np.stack([1 + .1 * smooth(1, -2.6, v[:, 1]), np.ones(len(v)), np.ones(len(v))], 1))
    f = head.v[:, 2] > 0
    # Flattened face with a soft brow and a carved smile.
    head.v[:, 2] = np.where(f, np.minimum(head.v[:, 2], 2.72 - .045 * head.v[:, 0] ** 2 - .03 * (head.v[:, 1] + .4) ** 2), head.v[:, 2])
    for s in (-1, 1):
        e = np.hypot(head.v[:, 0] - s * 1.5, (head.v[:, 1] + .1) * 1.05)
        head.v[:, 2] -= np.where(f, .5 * (1 - smooth(.55, 1.05, e)), 0)
    head.move(0, y0 + 2.6, .7)
    cap = lathe(profile([(3.6, 0), (3.78, .5), (3.5, 1.5), (2.5, 2.7), (1.1, 3.35), (.02, 3.5)], 4), 34, tint(MARBLE))
    cap.v[:, 0] *= 1.0
    cap.v[:, 2] *= .92
    cap.move(0, y0 + 3.7, .5)
    brow = hewn(5.4, .5, .7, MARBLE, .18).warp(lambda v: v - np.stack([0 * v[:, 0], .05 * v[:, 0] ** 2, .05 * v[:, 0] ** 2], 1)).move(0, y0 + 4.05, 3.42)
    nose = rock(.8, 1.5, .8, .06, 2, 3, G).move(0, y0 + 2.05, 3.42)
    for s in (-1, 1):
        cap = cap + boulder(1.1, 2.4, 1.9, 70 + s, 2, .06).move(s * 3.5, y0 + 2.4, .5)
    P.append(Part('guardian_head', head + cap + brow + nose, 'marble', 'guardian', (0, y0, 0)))
    band = tube([(3.72 * math.sin(a), y0 + 4.1, .5 + 3.48 * math.cos(a)) for a in np.linspace(0, TAU, 44, endpoint=False)], .16, 8, GOLD, ring=True)
    crest = ring(.62, .13, 28, 8, GOLD).move(0, y0 + 5.35, 3.42) + ball(.3, 12, 8, GOLD).move(0, y0 + 5.35, 3.4)
    P.append(Part('guardian_crown', band + crest, 'gold', 'guardian_head', (0, y0, 0)))
    smile = tube(curve([(-.85, y0 + .98, 3.24), (-.4, y0 + .74, 3.34), (0, y0 + .67, 3.36), (.4, y0 + .74, 3.34), (.85, y0 + .98, 3.24)], 4), .09, 6, G * .32)
    cheeks = None
    for s in (-1, 1):
        c = ball(.46, 14, 8, srgb('#f2a48c')).scale(1, .66, .3).turn('y', s * .3).move(s * 2.35, y0 + 1.62, 3.02)
        cheeks = c if cheeks is None else cheeks + c
        P.append(Part('guardian_eye' + ('L' if s < 0 else 'R'), ball(.62, 18, 12, CREAM).scale(1, 1.05, .6).move(s * 1.5, y0 + 2.5, 2.95), 'glow', 'guardian_head', (s * 1.5, y0 + 2.5, 2.95)))
        lid = lathe(profile([(.8, -.02), (.78, .3), (.55, .62), (.01, .8)], 3), 22, G)
        shell = lid + Mesh(lid.v * .97, [q[::-1] for q in lid.f], G * .5)
        lash = tube([(.8 * math.sin(a), 0, .8 * math.cos(a)) for a in np.linspace(-1.35, 1.35, 14)], .07, 6, G * .34)
        P.append(Part('guardian_lid' + ('L' if s < 0 else 'R'), (shell + lash).move(s * 1.5, y0 + 2.5, 2.72), 'marble', 'guardian_head', (s * 1.5, y0 + 2.5, 2.72)))
    P.append(Part('guardian_smile', smile + cheeks, 'petal', 'guardian_head', (0, y0, 0)))
    disc = ring(5.9, .34, 64, 8, GOLD) + ring(5.1, .14, 56, 6, GOLD)
    for i in range(16):
        a = i * TAU / 16
        disc = disc + box(.5, .3, .3, GOLD).bevel(.08, 1).move(5.5).turn('z', a)
    P.append(Part('guardian_halo', disc.move(0, y0 + 3.2, -3.3), 'gold', 'guardian', (0, y0 + 3.2, -3.3)))
    skip = {p.name for p in P if p.mat == 'glow'} | {'guardian_halo'}
    for p in P:
        if p.mesh.triangles() > 1500 and p.mat == 'marble':
            p.mesh = p.mesh.reduce(.55 if 'head' not in p.name else .7)
    add(P, 2.2, .38, skip=skip, rays=48)


# -- output ------------------------------------------------------------------
def write(path, extras):
    names = {p.name: i for i, p in enumerate(kit)}
    mats = sorted({p.mat for p in kit})
    blob, views, accs, meshes, nodes = bytearray(), [], [], [], []
    total = 0

    def view(data, goal, comp, kind, count, extra=None):
        while len(blob) % 4:
            blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=len(data), target=goal))
        blob.extend(data)
        accs.append(dict(bufferView=len(views) - 1, componentType=comp, type=kind, count=count, **(extra or {})))
        return len(accs) - 1
    for p in kit:
        v, n, c, idx = triangulated(p)
        v = v - p.pivot
        if getattr(p, 'round', False):
            n = v / np.linalg.norm(v, axis=1)[:, None]
        if getattr(p, 'up', False):
            n = v * [.9, .25, .9] + [0, 1, 0]
            n /= np.linalg.norm(n, axis=1)[:, None]
        if getattr(p, 'front', False):
            n = np.tile([0, .3, .954], (len(v), 1))
        total += len(idx) // 3
        rgba = np.hstack([np.round(c * 255), np.full((len(c), 1), 255)]).astype('u1')
        a = dict(
            POSITION=view(v.astype('<f4').tobytes(), 34962, 5126, 'VEC3', len(v), dict(min=[float(q) for q in v.min(0).astype('f4')], max=[float(q) for q in v.max(0).astype('f4')])),
            NORMAL=view(n.astype('<f4').tobytes(), 34962, 5126, 'VEC3', len(v)),
            COLOR_0=view(rgba.tobytes(), 34962, 5121, 'VEC4', len(v), dict(normalized=True)))
        small = len(v) < 65536
        meshes.append(dict(name=p.name, primitives=[dict(attributes=a, material=mats.index(p.mat), indices=view(idx.astype('<u2' if small else '<u4').tobytes(), 34963, 5123 if small else 5125, 'SCALAR', len(idx)))]))
        parent = kit[names[p.parent]].pivot if p.parent else np.zeros(3)
        at = p.pivot - parent if p.parent else p.pivot
        nodes.append(dict(name=p.name, mesh=len(meshes) - 1, translation=[float(q) for q in at]))
    for i, p in enumerate(kit):
        if p.parent:
            nodes[names[p.parent]].setdefault('children', []).append(i)
    while len(blob) % 4:
        blob.append(0)
    doc = dict(asset=dict(version='2.0', generator='Mosslight kit'), scene=0, scenes=[dict(nodes=[i for i, p in enumerate(kit) if not p.parent], extras=extras)],
               nodes=nodes, meshes=meshes, materials=[dict(name=m) for m in mats], accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    j = json.dumps(doc, separators=(',', ':')).encode()
    j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)))
        f.write(struct.pack('<II', len(j), 0x4E4F534A) + j)
        f.write(struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
    print('KIT', len(kit), 'nodes', total, 'triangles', len(blob) // 1024, 'KB')
    for p in sorted(kit, key=lambda p: -p.mesh.triangles())[:12]:
        print('KIT ', p.name, p.mesh.triangles())


clean()
gates()
devices()
machines()
ruins()
extras = dict(tips=plants())
guardian()
# Compression folds a scale into each node, so the loader needs the true pivots.
extras['pivots'] = {p.name: [p.parent, *map(float, p.pivot)] for p in kit}
write(target, extras)
