"""Models Pip, Lumi, the way lantern and its mossy plinth, then packs them into
src/games/mosslight/rig-data.js. One source serves the game, the offline build,
Node tests and the exported GLB.

    blender -b --factory-startup -P scripts/mosslight/sprites.py
"""
import base64
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from forge import (TAU, Mesh, Part, ball, box, clean, curve, fbm, lathe, mix, normals, petal, profile, rock, shade, smooth, srgb, triangulated, tube)

GOLD, GOLD_HI = srgb('#c98a35'), srgb('#f0c469')
CREAM = srgb('#ffe9cf')


def opening(m, w, h, cy, depth):
    """Hollow the front of a hood so a face can sit inside it."""
    v = m.v.copy()
    rad = np.linalg.norm(v, axis=1)
    ax = np.arctan2(v[:, 0], v[:, 2])
    ay = np.arcsin(np.clip(v[:, 1] / np.maximum(rad, 1e-6), -1, 1)) - cy
    e = np.sqrt((ax / w) ** 2 + (ay / h) ** 2)
    k = 1 - smooth(.82, 1.02, e)
    m.v = v * (1 - depth * k)[:, None]
    return k


def rim(r, w, h, cy, thick, seg=34, squash=(1, 1, 1)):
    pts = []
    for k in range(seg):
        a = TAU * k / seg
        ax, ay = math.sin(a) * w * .98, math.cos(a) * h * .98 + cy
        pts.append(np.array([math.sin(ax) * math.cos(ay) * r, math.sin(ay) * r, math.cos(ax) * math.cos(ay) * r]) * squash)
    return tube(pts, thick, 9, ring=True)


def eyes(prefix, x, y, z, w, h, dark, warm, head, tilt=.34):
    out = []
    for s, side in ((1, 'L'), (-1, 'R')):
        e = ball(1, 18, 12).scale(w, h, w * .55)
        e.paint(lambda v: mix(dark, warm, smooth(-.1, -.95, v[:, 1] / h) * .8))
        hi = ball(1, 10, 6, (1, 1, 1)).scale(w * .36, h * .27, w * .2).move(w * .3, h * .42, w * .46)
        lo = ball(1, 8, 6, (1, .97, .92)).scale(w * .17, h * .12, w * .12).move(-w * .34, -h * .36, w * .46)
        e = (e + hi + lo).turn('y', s * tilt)
        out.append(Part(prefix + 'Eye' + side, e.move(s * x, y, z), 'eye', head, (s * x, y, z)))
        out.append(Part(prefix + 'Cheek' + side, ball(1, 14, 8).paint(lambda v: np.tile(srgb('#ff8a6e') if prefix == 'pip' else srgb('#ff9fb4'), (len(v), 1)))
                        .scale(w * .95, w * .6, w * .3).turn('y', s * (tilt + .3)).move(s * (x + w * 1.55), y - h * 1.12, z - w * .95), 'skin', head, (s * x, y, z)))
    return out


def limb(a, b, r0, r1, c0, c1, bend=(0, 0, 0)):
    a, b = np.asarray(a, float), np.asarray(b, float)
    pts = curve([a, (a + b) / 2 + bend, b], 5)
    m = tube(pts, lambda t: r0 + (r1 - r0) * t, 12)
    d = b - a
    return m.paint(lambda v: mix(c0, c1, (v - a) @ d / (d @ d)))


def pip():
    coral, amber, deep = srgb('#ef5f3c'), srgb('#ffa53d'), srgb('#b8322c')
    H = np.array([0, .98, 0])  # head centre
    parts = [Part('pip'), Part('pipBody', None, parent='pip', pivot=(0, .30, 0)), Part('pipHead', None, parent='pipBody', pivot=(0, .70, 0))]
    # Hood: a squat lantern dome with eight soft panels.
    hood = lathe(profile([(.16, -.37), (.36, -.30), (.475, -.10), (.485, .08), (.41, .27), (.25, .40), (.10, .465), (.035, .50)], 5), 40)
    a = np.arctan2(hood.v[:, 0], hood.v[:, 2])
    seam = np.abs(np.sin(a * 4)) ** .5
    hood.v[:, [0, 2]] *= (.965 + .035 * seam)[:, None]
    k = opening(hood, .80, .60, -.12, .26)
    y = hood.v[:, 1]
    hood.c = mix(mix(coral, amber, smooth(-.1, .46, y)), deep, (1 - seam) * .55)
    hood.c = mix(hood.c, srgb('#7a2a20'), k * .8)
    roll = rim(.475, .80, .60, -.12, .042, squash=(1, 1, 1.0)).paint(srgb('#ffd08a'))
    hood = hood + roll
    parts.append(Part('pipHood', hood.move(*H), 'cloth', 'pipHead', H))
    face = ball(1, 26, 16).scale(.375, .315, .33).move(0, -.055, .115)
    face.paint(lambda v: mix(CREAM, srgb('#ffc890'), smooth(.05, -.34, v[:, 1])))
    parts.append(Part('pipFace', face.move(*H), 'skin', 'pipHead', H))
    # Brass finial and lantern ring on top.
    fin = lathe(profile([(.10, .43), (.125, .455), (.07, .49), (.045, .53), (.065, .56), (.03, .60)], 3), 16, GOLD) \
        + tube([(math.sin(TAU * i / 18) * .062, .655 + math.cos(TAU * i / 18) * .062, 0) for i in range(18)], .014, 8, GOLD_HI, ring=True)
    parts.append(Part('pipFinial', fin.move(*H), 'gold', 'pipHead', H))
    parts += eyes('pip', .145, .955, .425, .06, .096, srgb('#2a1210'), srgb('#b4531c'), 'pipHead')
    smile = tube([(math.sin(t) * .052, -math.cos(t) * .034, .004 * math.cos(t * 2)) for t in np.linspace(-1.25, 1.25, 11)], lambda t: .0095 * (1 - (2 * t - 1) ** 4 * .6), 6, srgb('#8a3422'))
    parts.append(Part('pipMouth', smile.move(0, .858, .445), 'skin', 'pipHead', (0, .84, .445)))
    # Ears: long leaf-shaped lobes with an ember at each tip.
    for s, side in ((1, 'L'), (-1, 'R')):
        base = H + [s * .27, .30, -.02]
        low = petal(.34, .20, .28, .10, .05, coral, amber, 6, 8).turn('x', -math.pi / 2).turn('z', -s * .62).turn('y', s * .12)
        inner = petal(.27, .11, .2, .10, .02, srgb('#ffd9a0'), srgb('#fff0c8'), 4, 6).turn('x', -math.pi / 2).move(0, .02, .03).turn('z', -s * .62).turn('y', s * .12)
        parts.append(Part('pipEar' + side, (low + inner).move(*base), 'cloth', 'pipHead', base))
        tip = base + [s * .20, .28, -.035]
        parts.append(Part('pipTip' + side, ball(.05, 12, 8, srgb('#ffcf6e')).move(*tip), 'glow', 'pipEar' + side, tip))
    # Tunic with a scalloped hem, belt and a lit core.
    tun = lathe(profile([(.10, .19), (.27, .175), (.335, .21), (.30, .36), (.235, .52), (.17, .66), (.13, .72)], 5), 40)
    a = np.arctan2(tun.v[:, 0], tun.v[:, 2])
    hem = 1 - smooth(.19, .34, tun.v[:, 1])
    tun.v[:, [0, 2]] *= (1 + .055 * np.cos(a * 8) * hem)[:, None]
    tun.v[:, 1] -= .022 * np.cos(a * 8) * hem
    tun.c = mix(mix(coral, srgb('#ff7f45'), smooth(.3, .7, tun.v[:, 1])), srgb('#ffd08a'), (1 - smooth(.20, .245, tun.v[:, 1])) * .9)
    parts.append(Part('pipTunic', tun, 'cloth', 'pipBody', (0, .3, 0)))
    belt = lathe([(.283, .385), (.300, .392), (.300, .428), (.276, .436)], 30, GOLD, False)
    ring = tube([(math.sin(TAU * i / 22) * .078, .505 + math.cos(TAU * i / 22) * .078, .238 - .045 * math.cos(TAU * i / 22)) for i in range(22)], .017, 8, GOLD_HI, ring=True)
    parts.append(Part('pipBelt', belt + ring, 'gold', 'pipBody', (0, .3, 0)))
    parts.append(Part('pipCore', ball(.064, 16, 10, srgb('#ffc24d')).scale(1, 1, .7).move(0, .505, .235), 'glow', 'pipBody', (0, .505, .235)))
    for s, side in ((1, 'L'), (-1, 'R')):
        sh = (s * .19, .60, .01)
        arm = limb(sh, (s * .355, .40, .05), .062, .072, coral, srgb('#ff7f45'), (s * .03, .02, 0)) + ball(.074, 14, 9, CREAM).scale(1, .92, 1).move(s * .378, .365, .06) \
            + tube([(s * .352 + math.sin(TAU * i / 14) * .072 * .86, .405 + math.sin(TAU * i / 14) * .05 * s, .05 + math.cos(TAU * i / 14) * .072) for i in range(14)], .018, 6, srgb('#ffd08a'), ring=True)
        parts.append(Part('pipArm' + side, arm, 'cloth', 'pipBody', sh))
        hip = (s * .115, .25, 0)
        boot = ball(1, 16, 10).scale(.098, .072, .135).move(s * .118, .062, .03)
        boot.v[:, 1] = np.maximum(boot.v[:, 1], .004)
        boot.paint(lambda v: mix(srgb('#6b2f24'), srgb('#9a4a2f'), smooth(.02, .12, v[:, 1])))
        leg = limb(hip, (s * .118, .07, 0), .066, .060, srgb('#8a3a2a'), srgb('#7a3326'))
        cuff = tube([(s * .118 + math.sin(TAU * i / 14) * .066, .128, math.cos(TAU * i / 14) * .066) for i in range(14)], .021, 6, srgb('#ffd08a'), ring=True)
        parts.append(Part('pipLeg' + side, leg + boot + cuff, 'cloth', 'pip', hip))
    # Scarf collar. The flowing tail is a live ribbon in the game.
    knot = tube([(math.sin(TAU * i / 26) * .205, .675 + .02 * math.sin(TAU * i / 26 * 3), math.cos(TAU * i / 26) * .195) for i in range(26)], .058, 10, ring=True, flat=.82)
    knot.paint(lambda v: mix(srgb('#ffb648'), srgb('#ffd98a'), smooth(.62, .74, v[:, 1])))
    parts.append(Part('pipScarf', knot + ball(.062, 12, 8, srgb('#ffb648')).scale(1, .9, .8).move(.06, .665, -.225), 'cloth', 'pipBody', (0, .675, 0)))
    return parts


def lumi():
    teal, aqua, deep, pearl = srgb('#1fa9a0'), srgb('#8df0e2'), srgb('#125d74'), srgb('#e9fbff')
    H = np.array([0, .98, 0])
    parts = [Part('lumi'), Part('lumiBody', None, parent='lumi', pivot=(0, .30, 0)), Part('lumiHead', None, parent='lumiBody', pivot=(0, .70, 0))]
    # A dewdrop hood: round below, drawn up to a curl that tips backwards.
    hood = lathe(profile([(.15, -.37), (.35, -.31), (.465, -.11), (.475, .06), (.41, .24), (.28, .40), (.165, .54), (.085, .68), (.03, .79)], 5), 40)
    k = opening(hood, .78, .60, -.12, .26)
    y = hood.v[:, 1].copy()
    a = np.arctan2(hood.v[:, 0], hood.v[:, 2])
    t = np.clip((y - .22) / .6, 0, 1)
    hood.v[:, 2] -= .34 * t ** 1.7
    hood.v[:, 1] -= .17 * t ** 2.4
    vein = np.abs(np.cos(a * 3 + y * 2.2)) ** 14 * smooth(-.3, .1, y)
    hood.c = mix(mix(teal, deep, smooth(.0, -.38, y) * .7), aqua, smooth(.15, .78, y))
    hood.c = mix(hood.c, aqua, vein * .5)
    hood.c = mix(hood.c, srgb('#0f4456'), k * .8)
    hood = hood + rim(.465, .78, .60, -.12, .040).paint(srgb('#c6fff2'))
    parts.append(Part('lumiHood', hood.move(*H), 'cloth', 'lumiHead', H))
    parts.append(Part('lumiBead', ball(.05, 14, 9, srgb('#a8fff0')).move(*(H + [0, .60, -.40])), 'glow', 'lumiHead', H + [0, .60, -.40]))
    face = ball(1, 26, 16).scale(.37, .31, .33).move(0, -.055, .11)
    face.paint(lambda v: mix(srgb('#eefcff'), srgb('#a9dcf0'), smooth(.05, -.34, v[:, 1])))
    parts.append(Part('lumiFace', face.move(*H), 'skin', 'lumiHead', H))
    parts += eyes('lumi', .142, .955, .42, .061, .10, srgb('#0b2438'), srgb('#1fa3ad'), 'lumiHead')
    smile = tube([(math.sin(t) * .044, -math.cos(t) * .028, .004 * math.cos(t * 2)) for t in np.linspace(-1.2, 1.2, 11)], lambda t: .009 * (1 - (2 * t - 1) ** 4 * .6), 6, srgb('#2f6f86'))
    parts.append(Part('lumiMouth', smile.move(0, .860, .442), 'skin', 'lumiHead', (0, .845, .442)))
    drop = lathe(profile([(.012, -.045), (.034, -.022), (.030, .006), (.010, .046), (.003, .058)], 4), 12, srgb('#a8fff0')).scale(1, 1, .6).turn('x', -.25)
    parts.append(Part('lumiGem', drop.move(*(H + [0, .205, .425])), 'glow', 'lumiHead', H + [0, .205, .425]))
    # The lotus halo floats behind the crown and turns by itself.
    halo = None
    for ring_, (n, length, lift, tone) in enumerate([(10, .25, .55, 0), (8, .18, 1.05, 1)]):
        for i in range(n):
            q = petal(length, .125, .22, lift, .016, srgb('#fff3fb') if tone else srgb('#ffd7ec'), srgb('#ff9fcd') if not tone else srgb('#ffd0ea'), 4, 6)
            q = q.move(0, 0, .055 + .02 * tone).turn('y', TAU * (i + .5 * tone) / n)
            halo = q if halo is None else halo + q
    halo = halo.turn('x', -.42)
    hp = H + [0, .47, -.30]
    parts.append(Part('lumiHalo', halo.move(*hp), 'petal', 'lumiHead', hp))
    # Cloak of overlapping petals over a pale slip.
    slip = lathe(profile([(.09, .16), (.25, .15), (.30, .19), (.265, .34), (.21, .52), (.155, .66), (.12, .72)], 5), 32)
    slip.paint(lambda v: mix(srgb('#bff5ee'), teal, smooth(.2, .6, v[:, 1])))
    parts.append(Part('lumiSlip', slip, 'cloth', 'lumiBody', (0, .3, 0)))
    cloak = None
    for layer, (n, r, y0, length, w, c0, c1) in enumerate([(7, .175, .665, .52, .30, deep, aqua), (7, .150, .700, .37, .25, teal, srgb('#c6fff2'))]):
        for i in range(n):
            q = petal(length, w, -.16, .10, .022, c0, c1, 6, 8, 2.2)
            q = q.turn('x', math.pi / 2 - .36 - .10 * layer).move(0, 0, r)
            ang = TAU * (i + .5 * layer) / n
            q = q.turn('y', ang).move(0, y0, 0)
            cloak = q if cloak is None else cloak + q
    parts.append(Part('lumiCloak', cloak, 'petal', 'lumiBody', (0, .68, 0)))
    collar = tube([(math.sin(TAU * i / 26) * .185, .70, math.cos(TAU * i / 26) * .180) for i in range(26)], .042, 10, srgb('#d8fff6'), ring=True)
    parts.append(Part('lumiCollar', collar, 'cloth', 'lumiBody', (0, .7, 0)))
    clasp = tube([(math.sin(TAU * i / 20) * .062, .625 + math.cos(TAU * i / 20) * .062, .262) for i in range(20)], .014, 8, srgb('#bfe9ee'), ring=True)
    parts.append(Part('lumiClasp', clasp, 'gold', 'lumiBody', (0, .625, .26)))
    parts.append(Part('lumiCore', ball(.054, 16, 10, srgb('#8ffbe9')).scale(1, 1, .7).move(0, .625, .262), 'glow', 'lumiBody', (0, .625, .262)))
    for s, side in ((1, 'L'), (-1, 'R')):
        sh = (s * .18, .615, .02)
        arm = limb(sh, (s * .345, .43, .075), .056, .088, teal, aqua, (s * .03, .02, 0)) + ball(.062, 14, 9, pearl).scale(1, .95, 1).move(s * .372, .395, .088)
        parts.append(Part('lumiArm' + side, arm, 'cloth', 'lumiBody', sh))
        hip = (s * .10, .25, 0)
        foot = ball(1, 14, 9).scale(.078, .062, .112).move(s * .102, .058, .022)
        foot.v[:, 1] = np.maximum(foot.v[:, 1], .004)
        foot.paint(lambda v: mix(srgb('#1b7f8a'), srgb('#7be3d8'), smooth(.0, .11, v[:, 1])))
        leg = limb(hip, (s * .102, .07, 0), .052, .046, pearl, srgb('#a9dcf0'))
        parts.append(Part('lumiLeg' + side, leg + foot, 'cloth', 'lumi', hip))
    return parts


def way_lantern():
    """The glass lantern that ends each chapter and stands between the two in the model."""
    parts = [Part('lantern')]
    n = 6
    cage = None
    def add(q):
        nonlocal cage
        cage = q if cage is None else cage + q
    add(lathe([(.02, 0), (.27, 0), (.29, .03), (.27, .075), (.20, .10), (.21, .135), (.235, .15), (.235, .175), (.02, .176)], n * 4, GOLD))
    add(lathe([(.02, .74), (.25, .74), (.275, .765), (.25, .80), (.17, .90), (.085, .975), (.06, 1.0), (.075, 1.03), (.03, 1.06), (.01, 1.062)], n * 4, GOLD))
    for i in range(n):
        a = TAU * i / n
        p = lambda r, y: (math.sin(a) * r, y, math.cos(a) * r)
        add(tube(curve([p(.21, .16), p(.252, .30), p(.262, .46), p(.245, .64), p(.215, .75)], 3), .016, 7, GOLD_HI))
        add(tube(curve([p(.27, .765), p(.335, .75), p(.345, .80), p(.315, .815)], 3), .014, 6, GOLD_HI))
    add(tube([(math.sin(TAU * i / 22) * .095, 1.145 + math.cos(TAU * i / 22) * .095, 0) for i in range(22)], .016, 8, GOLD_HI, ring=True))
    parts.append(Part('lanternCage', cage, 'gold', 'lantern'))
    glass = lathe(profile([(.19, .175), (.235, .30), (.245, .46), (.228, .64), (.20, .742)], 3), 24, srgb('#fff2d2'), False)
    parts.append(Part('lanternGlass', glass, 'glass', 'lantern'))
    flame = lathe(profile([(.02, .20), (.085, .26), (.105, .34), (.075, .46), (.03, .57), (.004, .64)], 5), 16)
    flame.paint(lambda v: mix(srgb('#ff9a3c'), srgb('#fff3c0'), smooth(.60, .28, v[:, 1])))
    parts.append(Part('lanternFlame', flame, 'flame', 'lantern', (0, .2, 0)))
    return parts


def plinth():
    """Three mossy steps, toadstools, grass and a fern for the showcase model."""
    stone, dark, moss, moss_hi = srgb('#9a9485'), srgb('#6b665c'), srgb('#4f7a35'), srgb('#93b84a')
    m = None
    def put(q):
        nonlocal m
        m = q if m is None else m + q
    rng = np.random.default_rng(4)
    for tier, (r, y, h, n) in enumerate([(1.32, 0, .20, 13), (1.02, .20, .17, 10)]):
        for i in range(n):
            a0, a1 = TAU * i / n + .012, TAU * (i + 1) / n - .012
            v, f = [], []
            jig = rng.uniform(-.018, .018)
            for y2 in (y, y + h + jig):
                for rad in (r * .50, r + rng.uniform(-.03, .03)):
                    for k in range(4):
                        a = a0 + (a1 - a0) * k / 3
                        v.append((math.sin(a) * rad, y2, math.cos(a) * rad))
            for k in range(3):
                f += [(k, k + 1, k + 5, k + 4)[::-1], (8 + k, 9 + k, 13 + k, 12 + k), (4 + k, 5 + k, 13 + k, 12 + k)[::-1], (k, k + 1, 9 + k, 8 + k)]
            f += [(0, 4, 12, 8)[::-1], (3, 7, 15, 11)]
            block = Mesh(v, [q[::-1] for q in f]).bevel(.022, 2)
            block.paint(mix(stone, dark, rng.uniform(0, .55)))
            put(block)
    put(lathe([(.02, .36), (.62, .36), (.62, .385), (.02, .386)], 30, mix(stone, dark, .2)))
    m = m.subdivide(1, True)
    n = normals(m)
    f = fbm(m.v, 4, 2.6, 3)
    grow = np.clip(smooth(.35, .9, n[:, 1]) * .55 + f * 1.15 + .05, 0, 1)
    m.v += n * (grow * .028 + fbm(m.v, 3, 9, 9) * .010)[:, None]
    m.c = mix(m.c * (1 + fbm(m.v, 3, 7, 5) * .3)[:, None], mix(moss, moss_hi, smooth(-.3, .5, fbm(m.v, 3, 6, 11))), smooth(.25, .6, grow))
    parts = [Part('plinth'), Part('plinthStone', m, 'stone', 'plinth')]
    green = None
    for i in range(120):
        a, r = rng.uniform(0, TAU), 1.32 - abs(rng.normal(0, .16))
        y = .20 if r > 1.02 else .37
        if r < .74:
            continue
        blade = petal(rng.uniform(.10, .23), .022, .3, .5, .004, srgb('#3f6b2b'), srgb('#b6d65c'), 2, 4).turn('x', -1.25 + rng.uniform(-.25, .25)).turn('y', rng.uniform(0, TAU)).move(math.sin(a) * r, y - .01, math.cos(a) * r)
        green = blade if green is None else green + blade
    for cx, cz, y, s in ((-1.10, .52, .20, 1), (.98, .72, .20, .85), (.2, -1.2, .2, 1.1)):
        for i in range(7):
            q = petal(.34 * s, .085, .1, .25, .006, srgb('#2f5d2c'), srgb('#7fb24a'), 3, 7, 1.2).turn('x', -.95).turn('y', TAU * i / 7 + cx).move(cx, y - .02, cz)
            green = green + q
    parts.append(Part('plinthGreen', green, 'leaf', 'plinth'))
    caps = None
    for cx, cz, y, s in ((-.98, .84, .2, 1), (-1.14, .74, .2, .62), (1.16, .30, .2, .8), (1.05, .16, .2, .5), (-.5, -1.1, .2, .9)):
        cap = lathe(profile([(.02, .10), (.095, .095), (.125, .12), (.10, .17), (.05, .20), (.008, .21)], 3), 16)
        cap.paint(lambda v: mix(srgb('#fff0d8'), srgb('#f2774b'), smooth(.098, .13, v[:, 1])))
        q = (cap + tube([(0, -.02, 0), (.01, .05, 0), (0, .12, 0)], .026, 8, srgb('#fff3e0'))).scale(s).move(cx, y, cz)
        caps = q if caps is None else caps + q
    parts.append(Part('plinthCaps', caps, 'cloth', 'plinth'))
    return parts


def pack(groups, path):
    blob, table = bytearray(), []
    tris = 0
    for parts in groups:
        for p in parts:
            row = dict(name=p.name, parent=p.parent, pivot=[round(float(x), 4) for x in p.pivot])
            if p.mesh is not None:
                pos, nor, col, idx = triangulated(p)
                local = pos - p.pivot
                span = float(np.abs(local).max()) or 1
                assert len(pos) < 65536, p.name
                row.update(mat=p.mat, span=round(span, 5), n=len(pos), t=len(idx), at=len(blob))
                blob += np.round(local / span * 32767).astype('<i2').tobytes()
                blob += np.round(nor * 127).astype('i1').tobytes()
                blob += np.round(col * 255).astype('u1').tobytes()
                # Delta-coded triangle indices compress far better in transit.
                blob += np.diff(idx, prepend=0).astype('<i2').tobytes()
                if len(blob) % 2:
                    blob += b'\0'
                tris += len(idx) // 3
            table.append(row)
    text = '// Baked by scripts/mosslight/sprites.py. Do not edit.\n'
    text += 'export const parts = ' + json.dumps(table, separators=(',', ':')) + ';\n'
    text += 'export const data = "' + base64.b64encode(bytes(blob)).decode() + '";\n'
    with open(path, 'w') as f:
        f.write(text)
    print('RIG', len(table), 'parts', tris, 'triangles', len(text) // 1024, 'KB')


if __name__ == '__main__':
    clean()
    a, b, c, d = pip(), lumi(), way_lantern(), plinth()
    # Collapse flat spans first: the shading bake then lands on the final points.
    for group, budget in ((a, 7000), (b, 7600), (c, 3000), (d, 7600)):
        total = sum(p.mesh.triangles() for p in group if p.mesh)
        for p in group:
            if p.mesh and p.mat != 'leaf' and p.mesh.triangles() > 160:
                p.mesh = p.mesh.reduce(max(.14, min(1, budget / total * (1.25 if 'Eye' in p.name or 'Face' in p.name else .95))))
    shade(a, .30, .40, skip=('pipEyeL', 'pipEyeR'))
    shade(b, .30, .42, skip=('lumiEyeL', 'lumiEyeR', 'lumiHalo'))
    shade(c, .2, .5, 40, skip=('lanternGlass', 'lanternFlame'))
    shade(d, .30, .35, 40)
    for p in d + c:
        p.angle = .7 if p.mat in ('stone', 'gold') else None
    pack([a, b, c, d], os.path.normpath(os.path.join(HERE, '../../src/games/mosslight/rig-data.js')))
