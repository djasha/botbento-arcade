"""Four couture silhouettes, eight accessories and two studio outfits, cut on the figure."""
import numpy as np
from figure import B, BONES, smooth, rot
from cloth import Cloth, grid, join, sphere, tube, weights

pi = np.pi
near = lambda c, y, h: np.abs(c.v[:, 1] - y) < h


def side(c): return np.where(c.v[:, 0] > 0, 1, -1)


def ruffle(T, y, drop, r_out, n=120, waves=16, sway=.8, seed=0, legs=.55, base=.012):
    R = 5; ys = np.linspace(y, y - drop, R); a = np.random.default_rng(seed); ph = a.uniform(0, 6, 3)
    return T.skirt(ys, lambda t, th: r_out * t ** .8 + base, lambda t, th: t * (.017 * np.sin(waves * th + ph[0]) + .009 * np.sin(waves * 1.62 // 1 * th + ph[1])), n, legs=legs, sway=sway, waves=.006).hem(.004, 1, .012)


def bow(p, size, w, sg=1, tails=.5, trim=1):
    out = []
    for k in (-1, 1):
        u = np.linspace(0, 1, 9); v = np.linspace(-1, 1, 7); P = np.zeros((9, 7, 3))
        for i, a in enumerate(u):
            width = .16 + .84 * np.sin(a * pi * .5) ** .8
            for j, b in enumerate(v): P[i, j] = [k * a * size, b * size * .42 * width + a * .1 * size, sg * (np.sin(a * pi) * .28 * size * (1 - b * b * .5) + .01)]
        for flip in (1, -1):
            c = grid(P * [1, 1, 1 if flip > 0 else .35], np.tile(w, (63, 1)), closed=False); c.paint[:, 1] = trim; c.paint[:, 0] = np.clip(.65 + np.abs(P.reshape(-1, 3)[:, 0]) / size * .4, 0, 1.05); out.append(c)
            back = c.copy(); back.f = [f[::-1] for f in c.f]; out.append(back)
        t = np.linspace(0, 1, 8); q = np.linspace(-1, 1, 4); Q = np.stack([[[k * size * (.1 + .32 * a) + b * size * .13 * (1 + a), -a * size * tails * 2.4, sg * (.02 + .05 * np.sin(a * 5 + k) * size)] for b in q] for a in t]); c = grid(Q, np.tile(w, (32, 1)), closed=False); c.paint[:, 1] = trim; c.paint[:, 2] = np.repeat(t, 4) * .8; back = c.copy(); back.f = [f[::-1] for f in c.f]; out += [c, back]
    out.append(sphere(np.array([0, 0, sg * .02 * 1]), size * .17, w, 10, 7, (1, 1.2, .8), trim)); c = join(*out); c.v += p; return c


def band(T, y0, y1, ease, n=72, trim=1, bulge=.004):
    ys = np.linspace(y0, y1, 5); c = T.skirt(ys, lambda t, th: bulge * np.sin(t * pi), None, n, legs=0, sway=0, ease=ease); c.paint[:, 0] = 1; c.paint[:, 1] = trim; return c.hem(.01)


def hand_gap(T, c): P = T.fig.P; return np.linalg.norm(c.v - P[[B["handL"] if q > 0 else B["handR"] for q in c.v[:, 0]]], axis=1)


def surface(c, spread=.016):
    """Depth of a cloth's front at (x, y), blended from its nearest vertices so trims lie flat on it."""
    v = c.v[c.v[:, 2] > 0]
    def z(x, y): d = ((v[:, 0] - x) ** 2 + (v[:, 1] - y) ** 2) / spread ** 2; k = np.exp(-np.minimum(d, 60)) * (1 + 6 * v[:, 2]) + 1e-12; near_ = d < d.min() + 3; return (v[near_, 2] * k[near_]).sum() / k[near_].sum()
    return z


def lapels(coat, y0, y1, gap, wide, notch=None, sparkle=.0, lift=.010):
    """A rolled satin lapel on each side with a fine metal edge. gap(y) is the neckline, wide(t) the width."""
    z = surface(coat); out = []; rows = np.linspace(y0, y1, 16); C = 6; w = weights(1, chest=.85, spine=.15)[0]
    for sg in (1, -1):
        Q = np.zeros((16, C, 3))
        for i, y in enumerate(rows):
            t = i / 15; span = wide(t) * (notch(t) if notch else 1)
            for j in range(C): u = j / (C - 1); x = gap(y) - .006 + span * u; yy = y + span * .30 * u; Q[i, j] = [sg * x, yy, z(sg * max(x, gap(yy) + .006), yy) + lift * (.35 + np.sin(min(1, u * 1.15) * pi) * .9)]
        for _ in range(3): Q[1:-1, :, 2] = (Q[:-2, :, 2] + Q[1:-1, :, 2] * 2 + Q[2:, :, 2]) / 4
        c = grid(Q[::-1], np.tile(w, (16 * C, 1)), closed=False); c.f = [f if sg > 0 else f[::-1] for f in c.f]; c.paint[:, 0] = np.tile(np.linspace(.80, 1.12, C), 16); c.paint[:, 3] = sparkle; back = c.copy(); back.f = [f[::-1] for f in c.f]; back.v[:, 2] -= .005; back.paint[:, 0] *= .5
        out += [c, back, tube(Q[:, -1] + [0, 0, .001], .0030, w, 5, 1)]
    return out


def jewel(p, r, w, squash=(.85, 1.25, .6)):
    """A crystal in a small metal cup."""
    s = sphere(np.array(p), r, w, 6, 4, squash); s.paint[:, 3] = 1; s.paint[:, 0] = 1.1; q = sphere(np.array(p) - [0, 0, r * .35], r * 1.28, w, 8, 4, (squash[0], squash[1], .35), 1); return join(s, q)


def gown(T):
    """Satin mermaid: a boned corset, a wrapped hip sash and three organza ruffles below the knee."""
    def cut(c): x, y, z = c.v.T; front = smooth(z / .06 + .5); top = 1.735 + .028 * np.cos(np.clip(np.abs(x) / .075 - 1, -1, 1) * pi) * front - .16 * (1 - front) * np.clip(1 - np.abs(x) / .15, 0, 1); return np.minimum.reduce([top - y, y - 1.40, .5 - T.arm(c)])
    bodice = T.shell(cut, .009, 6); ang = np.arctan2(bodice.v[:, 0], bodice.v[:, 2]); bones = [bodice.piping(ang - a, .0026, 1, np.abs(ang - a) < .5) for a in (-1.15, -.42, .42, 1.15)]
    bodice = bodice.hem(.006, 1, .008); bodice.paint[:, 3] = .75
    hug = lambda t: .012 + .010 * t + .135 * smooth((t - .50) / .50) ** 1.3
    train = lambda t, th: .16 * smooth((t - .60) / .40) * smooth(-np.cos(th) * 1.2)
    flare = lambda t, th: hug(t) + train(t, th); a = np.random.default_rng(4).uniform(0, 6, 5)
    fold = lambda t, th: smooth((t - .30) / .7) * (.016 * np.sin(8 * th + a[0] + t * .8) + .008 * np.sin(13 * th + a[1] - t * 1.3))
    skirt = T.skirt(np.linspace(1.43, .10, 26), flare, fold, 96, legs=.72, sway=.9); t = np.clip((1.43 - skirt.v[:, 1]) / 1.33, 0, 1); skirt.paint[:, 3] = np.clip(.75 - t * 1.2, 0, 1)
    tiers = []
    for i, (y, drop, out, waves) in enumerate(((.66, .26, .13, 13), (.47, .27, .17, 15), (.30, .285, .24, 17))):
        s = (1.43 - y) / 1.33; ph = np.random.default_rng(20 + i).uniform(0, 6, 3); reach = (1 + i * .35)
        flick = lambda t, th, s=s, out=out, drop=drop, reach=reach: hug(np.minimum(1, s + t * drop / 1.33)) + .010 + train(s + t * drop / 1.33, th) + out * t ** 1.25 + .05 * reach * t * smooth(-np.cos(th))
        r = T.skirt(np.linspace(y, y - drop, 7), flick, lambda t, th, w=waves, ph=ph: t ** .8 * (.026 * np.sin(w * th + ph[0]) + .012 * np.sin((w * 2 + 1) * th + ph[1])), 144, legs=.55, sway=1, waves=.010); r.v[:, 1] += .035 * np.sin(np.arctan2(r.v[:, 0], r.v[:, 2]) + .9) * (1 - .55 * i); r.v[:, 1] = np.maximum(r.v[:, 1], .012); r.paint[:, 3] = .18 + .25 * (r.v[:, 1] < y - drop * .7); top = r.v[:, 1] - .035 * np.sin(np.arctan2(r.v[:, 0], r.v[:, 2]) + .9) * (1 - .55 * i) > y - .02; r = r.hem(.003, 1, .007); lip = r.v[:, 1] > y - .045 - .035 * (1 - .55 * i); r.paint[lip, 1] = 0; tiers.append(r)
    wrap = T.skirt(np.linspace(1.465, 1.285, 21), lambda t, th: .011 + .007 * np.sin(t * pi), lambda t, th: .0042 * np.sin(t * 9 * pi + th * 1.3 + .5 * np.sin(th * 2)), 72, legs=.12, sway=.05); th = np.arctan2(wrap.v[:, 0], wrap.v[:, 2]); k = np.clip((1.465 - wrap.v[:, 1]) / .18, 0, 1); wrap.v[:, 1] -= .095 * k * np.sin(th + .35); wrap.paint[:, 0] = np.clip(wrap.paint[:, 0] + .1, .5, 1.15); wrap = wrap.hem(.004)
    gloves = T.shell(lambda c: np.minimum(T.arm(c) - .5, .34 - np.abs(hand_gap(T, c))), .003, 0, T.skin).hem(.004, 1, .007); gloves.paint[:, 3] = .22
    hip = weights(1, hips=.8, spine=.2)[0]; knot = bow(np.array([-.150, 1.405, .062]), .115, hip, 1, 1.5, 0); at = np.array([-.150, 1.405, .100])
    return join(bodice, *bones, skirt, *tiers, wrap, gloves, knot, jewel(at, .021, hip, (1, 1, .6)), *[jewel([0, y, surface(bodice)(0, y) + .004], .010 - i * .0016, weights(1, chest=1)[0]) for i, y in enumerate((1.70, 1.665, 1.635))])


def suit(T):
    P = T.fig.P; arm = T.arm
    def cut(c): x, y, z = c.v.T; vee = np.abs(x) - np.clip((y - 1.50) * .42, -1, .085); front = z > .0; return np.minimum.reduce([y - 1.235, np.where(front & (y > 1.44), vee, 9), 1.865 - y + np.clip(np.abs(x) - .07, 0, .05), np.where(arm(c) > .5, np.linalg.norm(c.v - P[[B["handL"] if q > 0 else B["handR"] for q in x]], axis=1) - .012, 9)])
    def off(c): x, y, z = c.v.T; sh = np.exp(-(np.linalg.norm(c.v - P[[B["armL"] if q > 0 else B["armR"] for q in x]], axis=1) / .085) ** 2); return .016 + .024 * sh + .016 * smooth((1.42 - y) / .2) * (arm(c) < .5) + .006 * arm(c)
    coat = T.shell(cut, off, 5); x, y, z = coat.v.T; pads = np.exp(-((np.abs(x) - .19) / .06) ** 2 - ((y - 1.85) / .05) ** 2); coat.v[:, 1] += pads * .022; edge = coat.piping(x + .012, .003, .3, (z > .03) & (y < 1.50)); coat = coat.hem(.009)
    skin_z = surface(coat)
    laps = lapels(coat, 1.515, 1.845, lambda y: max(.004, min(.085, (y - 1.50) * .42)), lambda t: .012 + .072 * np.sin(min(1, t * 1.25) * pi * .55), lambda t: 1 if t < .66 else .62, .10, .017)
    cami = T.shell(lambda c: np.minimum.reduce([1.665 + .020 * np.cos(np.clip(np.abs(c.v[:, 0]) / .06 - 1, -1, 1) * pi) - c.v[:, 1], c.v[:, 1] - 1.44, .5 - arm(c), c.v[:, 2] * 4]), .005, 4); cami.paint[:, 3] = .9; cami = cami.hem(.004, 1, .006)
    buttons = [sphere(np.array([dx, yy, skin_z(dx, yy) + .006]), .011, weights(1, spine=.6, hips=.4)[0], 10, 5, (1, 1, .5), 1) for yy in (1.485, 1.40, 1.315) for dx in (-.045, .045)]
    legs = T.shell(lambda c: np.minimum.reduce([1.42 - c.v[:, 1], c.v[:, 1] - .10, .5 - arm(c)]), .010, 4); x, y, z = legs.v.T; hip, foot = P[B["thighL"]], P[B["footL"]]; k = smooth((1.12 - y) / .95); t = np.clip((hip[1] - y) / (hip[1] - foot[1]), 0, 1); cx = side(legs) * (hip[0] * (1 - t) + foot[0] * t); cz = hip[2] * (1 - t) + foot[2] * t; dx, dz = x - cx, z - cz; r = np.hypot(dx, dz) + 1e-6; want = np.maximum(r + .01, .070 + .052 * k); crease = 1 + .10 * k * np.exp(-(np.arctan2(dx, np.abs(dz)) / .16) ** 2); r2 = r * (1 - k) + want * k * crease; legs.v[:, 0] = cx + dx / r * r2; legs.v[:, 2] = cz + dz / r * r2
    legs.v[:, 0] = np.where(side(legs) > 0, np.maximum(legs.v[:, 0], np.where(y < 1.14, .006, -9)), np.minimum(legs.v[:, 0], np.where(y < 1.14, -.006, 9))); legs.paint[:, 0] = np.clip(1.02 - .28 * k * np.abs(np.sin(np.arctan2(dx, dz) * 3)), .5, 1.1); legs.paint[:, 2] = k * .35; legs = legs.hem(.008)
    pocket = [sphere(np.array([.105, 1.665, skin_z(.105, 1.665) + .004]), .018, weights(1, chest=1)[0], 7, 4, (.9, 1.1, .4), 1)]
    return join(coat, edge, *laps, cami, *buttons, legs, *pocket)


def cyber(T):
    """Sculpted cropped blazer with pagoda shoulders over a knife-pleated liquid-metal mini."""
    P = T.fig.P; arm = T.arm; gap = lambda y: np.clip((y - 1.525) * .40, .002, .098)
    def cut(c):
        x, y, z = c.v.T; hem = 1.478 + .030 * smooth(1 - np.abs(x) / .10) * (z < 0) - .022 * np.exp(-((np.abs(x) - .045) / .04) ** 2) * (z > 0)
        return np.minimum.reduce([y - hem, np.where((z > 0) & (y > 1.50), np.abs(x) - gap(y), 9), 1.872 - y + np.clip(np.abs(x) - .07, 0, .05), np.where(arm(c) > .5, hand_gap(T, c) - .010, 9)])
    def off(c):
        x, y, z = c.v.T; sh = np.exp(-(np.linalg.norm(c.v - P[[B["armL"] if q > 0 else B["armR"] for q in x]], axis=1) / .075) ** 2); a = arm(c); bell = smooth((.13 - hand_gap(T, c)) / .13) * (a > .5)
        return .0125 + .022 * sh + .026 * bell + .010 * smooth((1.53 - y) / .06) * (a < .5)
    coat = T.shell(cut, off, 5); x, y, z = coat.v.T; peak = np.exp(-((np.abs(x) - .212) / .040) ** 2 - ((y - 1.862) / .055) ** 2); coat.v[:, 1] += peak * .052; coat.v[:, 0] += side(coat) * peak * .020
    x, y, z = coat.v.T; a = arm(coat); seams = [coat.piping(np.abs(x) - .070 - .10 * np.clip(y - 1.50, 0, 1), .0026, 1, (a < .4) & (y < 1.72)), coat.piping(hand_gap(T, coat) - .118, .0034, 1, a > .5)]; coat.paint[:, 0] = np.clip(1.04 - .22 * np.exp(-((y - 1.50) / .03) ** 2), .6, 1.1); coat.paint[:, 3] = .10 + .5 * peak
    laps = lapels(coat, 1.545, 1.858, gap, lambda t: .014 + .104 * np.sin(min(1, t * 1.12) * pi * .62) ** 1.2, lambda t: 1 if t < .74 else 1 - .55 * (t - .74) / .26, .55, .013); clasp = [jewel([0, 1.528, surface(coat)(0, 1.528) + .010], .019, weights(1, spine=.7, chest=.3)[0], (1, 1.2, .6))]; coat = coat.hem(.008, 1, .0048)
    top = T.shell(lambda c: np.minimum.reduce([1.672 + .022 * np.cos(np.clip(np.abs(c.v[:, 0]) / .06 - 1, -1, 1) * pi) - c.v[:, 1], c.v[:, 1] - 1.45, .5 - arm(c), c.v[:, 2] * 4]), .0045, 4); top.paint[:, 3] = 1; top.paint[:, 0] = .85; top = top.hem(.004, 1, .006)
    saw = lambda t, th: (.0015 + .0165 * t) * (2 * ((th * 15 / pi) % 1) - 1); skirt = T.skirt(np.linspace(1.445, 1.015, 9), lambda t, th: .016 + .155 * t ** .9 + .03 * t * smooth(-np.cos(th)), saw, 180, legs=.45, sway=.7); skirt.v[:, 1] += .035 * np.clip((1.445 - skirt.v[:, 1]) / .43, 0, 1) * np.cos(np.arctan2(skirt.v[:, 0], skirt.v[:, 2]) - .7); skirt.paint[:, 3] = .22; skirt = skirt.hem(.003, 1, .008)
    lining = T.skirt(np.linspace(1.44, 1.07, 6), lambda t, th: .004 + .085 * t, None, 60, legs=.5, sway=.5); lining.paint[:, 0] = .45; belt = band(T, 1.478, 1.405, .017, 72, 1, .007); w = weights(1, hips=.6, spine=.4)[0]; z = surface(belt)
    buckle = [jewel([x, 1.442, z(x, 1.442) + .006], r, w, (1, 1.15, .5)) for x, r in ((0, .024), (-.045, .013), (.045, .013), (-.078, .010), (.078, .010))]
    return join(coat, *seams, *laps, *clasp, top, skirt, lining, belt, *buckle)


def mini(T):
    P = T.fig.P
    def cut(c): x, y, z = c.v.T; front = smooth(z / .06 + .5); return np.minimum.reduce([1.74 - y + .02 * np.cos(np.clip(np.abs(x) / .08 - 1, -1, 1) * pi) * front - .10 * (1 - front) * np.clip(1 - np.abs(x) / .15, 0, 1), y - 1.42, .5 - T.arm(c)])
    bodice = T.shell(cut, .009, 6); x = bodice.v[:, 0]; bodice.paint[:, 3] = .35; bodice.paint[:, 0] *= 1 - .12 * (np.cos(x * 180) > .6); bodice = bodice.hem(.006, 1, .010)
    tiers = [ruffle(T, y, d, r, 144, w, .8, i, .5, b) for i, (y, d, r, w, b) in enumerate(((1.46, .17, .11, 18, .01), (1.36, .18, .125, 22, .055), (1.25, .18, .135, 26, .100), (1.14, .20, .145, 30, .140)))]
    lining = T.skirt(np.linspace(1.44, .97, 8), lambda t, th: .008 + .15 * t, None, 72, legs=.5, sway=.6); lining.paint[:, 0] = .55
    puffs = []
    for S, sg in (("L", 1), ("R", -1)):
        a, b = P[B["arm" + S]], P[B["fore" + S]]; d = (b - a) / np.linalg.norm(b - a); u = np.cross(d, [0, 0, 1]); u /= np.linalg.norm(u); v = np.cross(u, d); th = np.linspace(0, 2 * pi, 60, endpoint=False) * -1; Q = np.zeros((11, 60, 3)); sh = np.zeros((11, 60))
        for i, t in enumerate(np.linspace(0, 1, 11)): f = .009 * np.sin(th * 15) * np.sin(t * pi) ** .5; r = .050 + .060 * np.sin(t * pi) ** .6 + f; Q[i] = a + d * (.015 + .165 * t) + r[:, None] * (np.cos(th)[:, None] * u + np.sin(th)[:, None] * v); sh[i] = f / .009
        w = np.zeros((11, 60, len(BONES))); k = np.linspace(.45, 0, 11)[:, None]; w[..., B["clav" + S]] = k; w[..., B["arm" + S]] = 1 - k; c = grid(Q, w.reshape(-1, len(BONES)));
        if ((c.v - (a + d * .1)) * c.normal()).sum() < 0: c.f = [f[::-1] for f in c.f]
        c.paint[:, 0] = np.clip(1 + .25 * np.concatenate([sh, sh[:, :1]], 1).ravel(), .6, 1.1); puffs.append(c.hem(.004, 1, .012))
    back = bow(np.array([0, 1.47, -.135]), .19, weights(1, spine=.7, hips=.3)[0], -1, .8); return join(bodice, *tiers, lining, band(T, 1.478, 1.435, .018), *puffs, back)


def cape(T):
    n = T.fig.P[B["neck"]]; th = np.linspace(.62, 2 * pi - .62, 100); R = 34; Q = np.zeros((R, 100, 3)); sh = np.zeros((R, 100)); a = np.random.default_rng(9).uniform(0, 6, 4); sway = np.zeros((R, 100))
    for i, t in enumerate(np.linspace(0, 1, R)):
        shoulder = smooth(t / .16); y = 1.885 - .075 * shoulder - 1.80 * max(0, t - .09) / .91 if t > .09 else 1.885 - .075 * shoulder
        wide = np.abs(np.sin(th)); r = .075 + shoulder * (.055 + .125 * wide ** 1.5) + .26 * smooth((t - .15) / .85) * (1 - .25 * wide); f = smooth((t - .08) / .4) * (.026 * np.sin(11 * th + a[0] + t) + .014 * np.sin(19 * th + a[1])); sh[i] = f; r = r + f; z = np.cos(th) * r; Q[i] = np.stack([np.sin(th) * r, np.full(100, y), n[2] - .005 + z - .12 * smooth((t - .3) / .7)], -1); sway[i] = smooth((t - .1) / .9) * 1.3
    w = np.tile(weights(1, chest=1)[0], (R * 100, 1)); uv = np.stack(np.meshgrid(th * .25, np.linspace(0, 1.9, R)), -1); c = grid(Q, w, uv, closed=False)
    if (c.normal() * (c.v - [0, 0, n[2]]) * [1, 0, 1]).sum() < 0: c.f = [f[::-1] for f in c.f]
    c.paint[:, 0] = np.clip(.95 + sh.ravel() / .04 * .32, .5, 1.12); c.paint[:, 2] = sway.ravel(); c.paint[:, 3] = np.repeat(smooth((np.linspace(0, 1, R) - .55) / .45), 100) * .5; c.paint[:, 3] = np.maximum(c.paint[:, 3], .30); c = c.hem(.002, 1, .009)
    clasp = [sphere(np.array([sg * .058, 1.872, n[2] + .078]), .017, weights(1, chest=1)[0], 8, 5, (1, 1, .6), 1) for sg in (1, -1)]; t = np.linspace(-1, 1, 12); chain = tube(np.stack([t * .058, 1.872 - .03 * (1 - t * t), n[2] + .078 + .012 * (1 - t * t)], 1), .0045, weights(1, chest=1)[0], 6, 1); return join(c, *clasp, chain)


def closed(points, n):
    """A smooth closed outline through a few control points."""
    p = np.asarray(points, float); k = len(p); t = np.linspace(0, k, n, endpoint=False); i = t.astype(int); f = (t - i)[:, None]; a, b, c, d = (p[(i + o) % k] for o in (-1, 0, 1, 2)); return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)


def wings(T):
    """Crystal butterfly wings: a clear membrane, a jewelled rim and curled filigree between the veins."""
    out = []; w = weights(1, chest=1)[0]
    fore = [(.02, .02), (.16, .34), (.42, .68), (.76, .90), (1.0, .88), (.985, .66), (.90, .44), (.80, .25), (.56, .09), (.24, .0)]; hind = [(.02, -.02), (.28, .02), (.60, -.03), (.80, -.17), (.80, -.38), (.66, -.54), (.53, -.88), (.38, -.66), (.24, -.47), (.10, -.22)]
    for sg in (1, -1):
        for part, (shape, lift, back, tips, size) in enumerate(((fore, .0, -.10, (6, 11, 16, 21, 26, 31, 37), .92), (hind, -.03, -.085, (9, 15, 21, 27, 33, 39), .92))):
            rim = closed(shape, 56) * size * .80
            def at(q): q = np.atleast_2d(q); r = np.hypot(q[:, 0], q[:, 1]); return np.stack([sg * (.035 + q[:, 0] * .95), 1.70 + lift + q[:, 1], back - .30 * q[:, 0] + .10 * np.sin(np.clip(r, 0, 1.3) * 2.2) + .012 * np.sin(q[:, 1] * 14)], 1)
            S = np.linspace(.03, 1, 9); Q = np.stack([at(rim * s) for s in S]); paint = np.zeros((9, 56, 4)); paint[..., 0] = (.72 + .4 * S ** 2)[:, None]; paint[..., 2] = (.55 * S)[:, None] * np.clip(rim[:, 0], 0, 1); paint[..., 3] = (.25 + .75 * smooth((S - .55) / .4))[:, None]; m = grid(Q, np.tile(w, (9 * 56, 1)), paint=paint.reshape(-1, 4)); out.append(m)
            def cord(q, r, n=5): c = tube(at(q), r, w, n, 1); c.paint[:, 2] = .55 * np.clip((np.abs(c.v[:, 0]) - .035) / .95, 0, 1) * np.clip(np.hypot(np.abs(c.v[:, 0]), c.v[:, 1] - 1.70), 0, 1); return c
            loop = np.concatenate([rim, rim[:2]]); out.append(cord(loop[::1], np.where(loop[:, 0] > .1, .0072, .005)))
            for i, tip in enumerate(tips):  # Veins split in two on the way to the rim, with a curl in each fork.
                e = rim[tip]; t = np.linspace(.04, 1, 8)[:, None]; side_ = np.array([-e[1], e[0]]); vein = e * t + side_ * .05 * np.sin(t * pi) * (1 if i % 2 else -1); out.append(cord(vein, np.linspace(.0062, .0026, 8)))
                f = rim[min(tip + 3, 55)]; s = np.linspace(0, 1, 5)[:, None]; out.append(cord(vein[4] * (1 - s) + f * s, np.linspace(.0034, .0018, 5), 4))
                a = np.linspace(0, 1, 13); r = .050 * (1 - a * .82) * np.hypot(*e); ph = np.arctan2(e[1], e[0]) + a * 8.2 * (1 if i % 2 else -1); mid = (rim[tip] + rim[min(tip + 3, 55)]) / 2 * .80; out.append(cord(np.stack([mid[0] + np.cos(ph) * r, mid[1] + np.sin(ph) * r], 1), np.linspace(.0024, .0034, 13), 4)); out.append(jewel(at(mid)[0] + [0, 0, .004], .0085, w, (1, 1, .7)))
            for k in range(4, 52, 3): out.append(jewel(at(rim[k])[0] + [0, 0, .004], .0125 if k % 2 else .0085, w, (1, 1, .7)))
    out.append(jewel([0, 1.70, -.108], .040, w, (.9, 1.3, .6))); wing = join(*out); return wing


def crown(F, y): v = F.v[(F.W[:, B["head"]] > .5) & (np.abs(F.v[:, 1] - y) < .012)]; return (v[:, 0].max() - v[:, 0].min()) / 2, (v[:, 2].max() - v[:, 2].min()) / 2, (v[:, 2].max() + v[:, 2].min()) / 2


def hat(T):
    F = T.fig; y = F.height - .075; rx, rz, cz = crown(F, y); rx, rz = rx + .034, rz + .036; th = np.linspace(-pi, pi, 72, endpoint=False); prof = [(.02, .112), (.35, .110), (.68, .098), (.90, .070), (1.0, .035), (1.02, .0), (1.04, -.012), (1.35, -.014), (1.75, -.012), (2.15, -.018), (2.5, -.034), (2.52, -.040), (2.15, -.026), (1.75, -.020), (1.3, -.021), (1.0, -.018)]
    Q = np.array([np.stack([np.sin(th) * rx * k, y + h + (.022 * np.sin(th * 3 + .6) + .012 * np.sin(th * 5)) * smooth((k - 1.1) / 1.4) , cz + np.cos(th) * rz * k], -1) for k, h in prof]); c = grid(Q, np.tile(weights(1, head=1)[0], (len(prof) * 72, 1)), np.stack(np.meshgrid(th * .2, np.linspace(0, .5, len(prof))), -1)); c.paint[:, 0] = np.repeat([1, 1, 1, .98, .9, .8, .85, .95, 1, 1, 1, .8, .7, .65, .6, .5], 73)
    Q = np.array([np.stack([np.sin(th) * rx * k, np.full(72, y + h), cz + np.cos(th) * rz * k], -1) for k, h in ((1.0, .038), (1.045, .034), (1.06, .010), (1.05, -.006))]); r = grid(Q, np.tile(weights(1, head=1)[0], (288, 1))); r.paint[:, 1] = 1; b = bow(np.array([rx * .9, y + .012, cz - rz * .45]), .10, weights(1, head=1)[0], 1, .5); ang = rot([0, 1, 0], 105); mid = np.array([rx * .9, 0, cz - rz * .45]); b.v = (b.v - mid) @ ang.T + mid; out = join(c, r, b)
    tilt = rot([1, 0, 0], -9) @ rot([0, 0, 1], -5); p = np.array([0, y, cz]); out.v = (out.v - p) @ tilt.T + p; return out


def tiara(T):
    F = T.fig; y = F.height - .055; rx, rz, cz = crown(F, y); rx, rz = rx + .026, rz + .024; w = weights(1, head=1)[0]; out = []; a = np.linspace(-1.75, 1.75, 40); base = lambda q, h, k=1.: np.stack([np.sin(q) * rx * k, y + h - .010 * (1 - np.cos(q)), cz + np.cos(q) * rz * k], -1); out.append(tube(base(a, 0 * a), .0065, w, 6, 1)); out.append(tube(base(a, .016 + 0 * a), .0035, w, 5, 1))
    for k in range(-5, 6):
        q = k * .26; h = .105 - .012 * abs(k) - (.022 if k % 2 else 0); t = np.linspace(-1, 1, 9); out.append(tube(base(q + t * .13, .016 + h * (1 - t * t) ** .75, 1.03), .0036, w, 5, 1)); s = sphere(base(np.array(q), h + .022, 1.035), .0125 if k % 2 else .016, w, 6, 4, (.8, 1.35, .8)); s.paint[:, 3] = 1; out.append(s); s = sphere(base(np.array(q), .040, 1.03), .008, w, 6, 4); s.paint[:, 3] = 1; out.append(s)
    return join(*out)


def pearls(T):
    """A three-row choker and one long strand that dips to a pendant, strung bead to bead."""
    F = T.fig; n = F.P[B["neck"]]; out = []; sk = F.v[:13380]; sk = sk[np.abs(sk[:, 0]) < .13]; cz = n[2] - .01
    def rim(a, y):
        q = sk[np.abs(sk[:, 1] - y) < .010]; ang = np.arctan2(q[:, 0], q[:, 2] - cz); q = q[np.abs(np.angle(np.exp(1j * (ang - a)))) < .20]; return np.hypot(q[:, 0], q[:, 2] - cz).max() if len(q) else .07
    for k, (y, drop, r) in enumerate(((1.958, .012, .0088), (1.939, .015, .0094), (1.919, .019, .0100), (1.900, .098, .0092))):
        a = np.linspace(-pi, pi, 145); yy = y - drop * smooth(np.cos(a) * .62 + .38) ** (1 if k < 3 else 1.3); rad = np.array([rim(p, q) for p, q in zip(a, yy)]); rad[-1] = rad[0]
        for _ in range(6): rad = np.maximum(rad, np.convolve(np.pad(rad[:-1], 2, "wrap"), np.ones(5) / 5, "valid")[np.r_[0:144, 0]]) if k == 3 else np.convolve(np.pad(rad[:-1], 2, "wrap"), np.ones(5) / 5, "valid")[np.r_[0:144, 0]]
        rad = rad + r * .8; line = np.stack([np.sin(a) * rad, yy, cz + np.cos(a) * rad], 1); far = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]; count = int(far[-1] / (r * 1.98)); at = np.linspace(0, far[-1], count, endpoint=False)
        for t in at: p = np.array([np.interp(t, far, line[:, i]) for i in range(3)]); low = np.clip((1.93 - p[1]) / .05, 0, 1); out.append(sphere(p, r, weights(1, neck=.62 - .52 * low, chest=.38 + .52 * low)[0], 7, 5))
    front = line[np.argmin(np.abs(a))]; g = sphere(front + [0, -.032, .004], .018, weights(1, chest=1)[0], 6, 4, (.85, 1.4, .7)); g.paint[:, 1] = 1; out.append(g); c = join(*out); c.paint[:, 3] = .2; return c


def shades(T):
    F = T.fig; w = weights(1, head=1)[0]; eye = F.v[F.joints["eye.L____head"]].mean(0) if "eye.L____head" in F.joints else F.P[B["head"]] + [.03, .06, .08]; out = []; ex, ey = eye[0], eye[1]; front = F.v[:13380][np.abs(F.v[:13380, 1] - ey) < .012][:, 2].max(); z0 = front - .002
    for sg in (1, -1):
        a = np.linspace(0, 2 * pi, 28, endpoint=False); ox = .033 * np.cos(a) + .009 * np.maximum(0, np.cos(a)) * np.maximum(0, np.sin(a)); oy = .026 * np.sin(a) + .014 * np.maximum(0, np.cos(a) * np.sin(a)) * 2; bend = lambda x: -.9 * np.maximum(0, x - .02) ** 1.6 * 2; px = ex + .002 + ox; ring = np.stack([px, ey + oy, z0 + bend(px)], 1); ring[:, 0] *= sg
        out.append(tube(np.concatenate([ring, ring[:2]]), .0042, w, 6, 1, False)); Q = np.stack([ring * k + ring.mean(0) * (1 - k) + [0, 0, .004 * (1 - k)] for k in (0.001, .5, 1.)]); c = grid(Q, np.tile(w, (84, 1)))
        if c.normal()[:, 2].sum() < 0: c.f = [f[::-1] for f in c.f]
        c.paint[:, 0] = .12; c.paint[:, 3] = .3; out.append(c); hinge = ring[np.argmax(np.abs(ring[:, 0]))]; ear = np.array([sg * (crown(F, ey)[0] + .006), ey + .004, F.P[B["head"]][2] - .02]); t = np.linspace(0, 1, 7)[:, None]; mid = np.array([sg * (abs(ear[0]) + .004), ey + .012, hinge[2] - .02]); out.append(tube((1 - t) ** 2 * hinge + 2 * t * (1 - t) * mid + t * t * ear, .0040, w, 6, 1))
    t = np.linspace(-1, 1, 7); out.append(tube(np.stack([t * (ex - .030), ey + .008 + .005 * (1 - t * t), z0 + .003 * (1 - t * t)], 1), .0036, w, 6, 1)); return join(*out)


def sole(T, S, ground, heel_h, heel_r, block):
    """Sole and heel hang from the arched foot in its rest pose, so they stay rigid with it."""
    F = T.fig; P = F.P; toe, ankle = P[B["toe" + S]], P[B["foot" + S]]; skin = F.v[:13380]; foot = skin[(F.W[:13380][:, [B["toe" + S], B["foot" + S]]].sum(1) > .6)]; hz = foot[:, 2].min(); tz = foot[:, 2].max(); rows = np.linspace(tz + .010, hz - .004, 16); Q = np.zeros((16, 9, 3)); W = np.zeros((16, 9, len(BONES)))
    for i, z in enumerate(rows):
        m = foot[np.abs(foot[:, 2] - np.clip(z, hz + .008, tz - .008)) < .013]; x0, x1 = m[:, 0].min() - .005, m[:, 0].max() + .005; low = m[:, 1].min() - .004; c = (x0 + x1) / 2; h = (x1 - x0) / 2 * (.55 if i in (0, 15) else .82 if i in (1, 14) else 1); k = smooth((toe[2] - z) / .04)
        for j, a in enumerate(np.linspace(0, 2 * pi, 9)): Q[i, j] = [c + np.cos(a) * h, (low if np.sin(a) >= -.01 else low - ground), z]
        W[i, :, B["foot" + S]] = k; W[i, :, B["toe" + S]] = 1 - k
    s = grid(Q, W.reshape(-1, len(BONES)), closed=False)
    if (s.normal() * (s.v - s.v.mean(0))).sum() < 0: s.f = [f[::-1] for f in s.f]
    s.paint[:, 1] = 1; back = foot[foot[:, 2] < hz + .035]; top = np.array([back[:, 0].mean(), back[:, 1].min() + .004, hz + .024]); t = np.linspace(0, 1, 7); base = -ground - .004; path = np.stack([np.full(7, top[0]), top[1] + (base - top[1]) * t, top[2] + .012 * np.sin(t * pi) - .004 * t], 1); r = heel_r[0] + (heel_r[1] - heel_r[0]) * smooth(t * 1.6); h = tube(path, r, weights(1, **{"foot" + S: 1})[0], 10 if not block else 8, 1); return join(s, h)


def heels(T):
    F = T.fig; out = []
    for S in "LR":
        P = F.P; toe = P[B["toe" + S]]; foot = [B["foot" + S], B["toe" + S]]
        def cut(c): z = c.v[:, 2] - toe[2]; top = np.where(z > .02, .062, np.where(z > -.045, .062 - (0.02 - z) * .1, .062 + (-.045 - z) * 1.9)); return np.minimum(c.w[:, foot].sum(1) - .5, top - (c.v[:, 1] - .0) + (z < -.045) * .02)
        c = T.shell(cut, .0055, 3, T.tights); c.paint[:, 3] = .3; out += [c.hem(.004, 1, .005), sole(T, S, .010, .1, (.019, .0065), False)]
        out.append(sphere(np.array([toe[0], .064, toe[2] + .018]), .014, weights(1, **{"toe" + S: .6, "foot" + S: .4})[0], 6, 4, (1.3, .8, 1), 1, 1))
    return join(*out)


def boots(T, top=.70, stud=True):
    F = T.fig; out = []; P = F.P
    for S, sg in (("L", 1), ("R", -1)):
        ids = [B[b + S] for b in ("shin", "foot", "toe", "thigh")]; c = T.shell(lambda c: np.minimum.reduce([c.w[:, ids].sum(1) - .5, top + .035 * np.cos(np.arctan2(c.v[:, 0] - P[B["shin" + S]][0], c.v[:, 2])) - c.v[:, 1]]), .009, 4); y = c.v[:, 1]; axis = P[B["shin" + S]] * 0 + [P[B["shin" + S]][0], 0, P[B["shin" + S]][2] - .03]; k = smooth((y - .30) / .35) * .16; c.v[:, [0, 2]] += (c.v[:, [0, 2]] - axis[[0, 2]]) * k[:, None]; c.paint[:, 0] = 1 - .25 * np.exp(-((y - .20) / .02) ** 2) - .18 * np.exp(-((y - .25) / .015) ** 2); out += [c.piping(y - .225, .006, 1), c.hem(.010, 1, .014), sole(T, S, .022, .1, (.021, .0085), False)]
    return join(*out)


def studio_a(T):
    """Fitted roll-neck, cigarette trousers and a cutter's apron with a tape measure."""
    P = T.fig.P; arm = T.arm; hand = lambda c: np.linalg.norm(c.v - P[[B["handL"] if q > 0 else B["handR"] for q in c.v[:, 0]]], axis=1); top = T.shell(lambda c: np.minimum.reduce([c.v[:, 1] - 1.42, 1.965 - c.v[:, 1], np.where(arm(c) > .5, hand(c) - .012, 9)]), .007, 3); top.paint[:, 0] = np.where(top.v[:, 1] > 1.89, .85 + .15 * np.sin(top.v[:, 1] * 500), 1); top = top.hem(.006); legs = T.shell(lambda c: np.minimum.reduce([1.46 - c.v[:, 1], c.v[:, 1] - .23, .5 - arm(c)]), .012, 4); legs.paint[:, 0] = .34; legs = legs.hem(.006)
    apron = T.skirt(np.linspace(1.50, .90, 12), lambda t, th: .020 + .095 * t, lambda t, th: .008 * t * np.sin(th * 9), 96, legs=.95, sway=.35, ease=.030).clip(lambda c: 1.15 - np.abs(np.arctan2(c.v[:, 0], c.v[:, 2]))); bib = T.shell(lambda c: np.minimum.reduce([c.v[:, 1] - 1.49, 1.75 - c.v[:, 1], .105 - np.abs(c.v[:, 0]) - (c.v[:, 1] - 1.5) * .1, c.v[:, 2] * 9 - .1, .5 - arm(c)]), .017, 3); a = join(apron, bib); a.paint[:, 1] = .5; a = a.hem(.006, 1, .010); strap = band(T, 1.505, 1.475, .024); pocket = [sphere(np.array([x, 1.27, 0.]), .001, weights(1, hips=1)[0]) for x in ()]
    n = P[B["neck"]]; t = np.linspace(0, 1, 30); chest = T.skin.v
    def tape(sg):
        y = np.where(t < .25, 1.885, 1.885 - (t - .25) * .56); x = np.where(t < .25, np.sin(t / .25 * pi / 2 + 0) * .088, .088 - .02 * t) * sg; z = np.where(t < .25, n[2] - np.cos(t / .25 * pi / 2) * .088, 0); front = np.array([chest[(np.abs(chest[:, 0] - xx) < .025) & (np.abs(chest[:, 1] - yy) < .025)][:, 2].max(initial=n[2]) for xx, yy in zip(x, y)]) + .030; k = smooth((t - .2) / .15); return np.stack([x, y, z * (1 - k) + front * k], 1)
    tapes = [tube(tape(sg), .011, weights(1, chest=1)[0], 6, 1, flat=.25) for sg in (1, -1)]
    return join(top, legs, a, strap, *tapes)


def studio_b(T):
    """Loose shirt with pushed sleeves, waistcoat and pleated wide trousers."""
    P = T.fig.P; arm = T.arm; elbow = lambda c: np.linalg.norm(c.v - P[[B["handL"] if q > 0 else B["handR"] for q in c.v[:, 0]]], axis=1); shirt = T.shell(lambda c: np.minimum.reduce([c.v[:, 1] - 1.42, 1.90 - c.v[:, 1], np.where((c.v[:, 2] > .02) & (c.v[:, 1] > 1.70), np.abs(c.v[:, 0]) - (c.v[:, 1] - 1.70) * .25, 9), np.where(arm(c) > .5, elbow(c) - .13, 9)]), lambda c: .012 + .014 * (arm(c) > .4), 4); shirt.paint[:, 1] = .5; shirt = shirt.hem(.010, .5, .02)
    vest = T.shell(lambda c: np.minimum.reduce([c.v[:, 1] - 1.40 + .05 * np.exp(-(c.v[:, 0] / .05) ** 2) * (c.v[:, 2] > 0), 1.83 - c.v[:, 1], np.where((c.v[:, 2] > .0) & (c.v[:, 1] > 1.55), np.abs(c.v[:, 0]) - (c.v[:, 1] - 1.55) * .36, 9), .30 - arm(c)]), .026, 4); vest.paint[:, 0] = .95; vest.paint[:, 3] = .15; vest = vest.hem(.008, 1, .008); full = suit(T); x, y = full.v[:, 0], full.v[:, 1]; legs = full.clip(lambda c: 1.44 - c.v[:, 1]); keep = legs.w[:, [B[b + S] for b in ("thigh", "shin", "foot") for S in "LR"]].sum(1) > -1
    coatless = T.shell(lambda c: np.minimum.reduce([1.47 - c.v[:, 1], c.v[:, 1] - .22, .5 - arm(c)]), .012, 4); v = coatless.v; hip, foot = P[B["thighL"]], P[B["footL"]]; k = smooth((1.12 - v[:, 1]) / .5); t = np.clip((hip[1] - v[:, 1]) / (hip[1] - foot[1]), 0, 1); cx = side(coatless) * (hip[0] * (1 - t) + foot[0] * t); cz = hip[2] * (1 - t) + foot[2] * t; d = v[:, [0, 2]] - np.stack([cx, cz], 1); r = np.linalg.norm(d, axis=1, keepdims=True) + 1e-6; coatless.v[:, [0, 2]] = np.stack([cx, cz], 1) + d / r * (r * (1 - k[:, None]) + np.maximum(r + .012, .082) * k[:, None]); coatless.paint[:, 0] = .5 - .1 * k * np.abs(np.sin(np.arctan2(d[:, 0], d[:, 1]) * 3)); coatless.paint[:, 2] = k * .2
    z = lambda x_, y_: vest.v[(np.abs(vest.v[:, 0] - x_) < .02) & (np.abs(vest.v[:, 1] - y_) < .02)][:, 2].max(initial=.1); b = [sphere(np.array([.0, yy, z(0, yy) + .004]), .009, weights(1, spine=1)[0], 8, 4, (1, 1, .5), 1) for yy in (1.42, 1.46, 1.50, 1.54)]; return join(shirt, vest, coatless.hem(.008), band(T, 1.475, 1.44, .020), *b)


PIECES = dict(gown=gown, suit=suit, cyber=cyber, mini=mini, cape=cape, wings=wings, hat=hat, tiara=tiara, pearls=pearls, shades=shades, heels=heels, boots=boots, booties=lambda T: boots(T, .30), studio_a=studio_a, studio_b=studio_b)
