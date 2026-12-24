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


def gown(T):
    def cut(c): x, y, z = c.v.T; front = smooth(z / .06 + .5); top = 1.735 + .028 * np.cos(np.clip(np.abs(x) / .075 - 1, -1, 1) * pi) * front - .16 * (1 - front) * np.clip(1 - np.abs(x) / .15, 0, 1); return np.minimum.reduce([top - y, y - 1.40, .5 - T.arm(c)])
    bodice = T.shell(cut, .009, 6).hem(.006, 1, .010); x, y, z = bodice.v.T; bodice.paint[:, 3] = .9; bodice.paint[:, 0] *= 1 - .16 * (np.cos(np.abs(x) * 95) > .8)
    flare = lambda t, th: .012 + .02 * t + .30 * smooth((t - .42) / .58) ** 1.25 + .20 * smooth((t - .55) / .45) * smooth(-np.cos(th) * 1.2)
    a = np.random.default_rng(4).uniform(0, 6, 5)
    fold = lambda t, th: smooth((t - .12) / .8) * (.030 * np.sin(9 * th + a[0] + t * .8) + .017 * np.sin(14 * th + a[1] - t * 1.3) + .012 * np.sin(23 * th + a[2]))
    skirt = T.skirt(np.linspace(1.43, .012, 34), flare, fold, 128, legs=.72, sway=1); t = np.clip((1.43 - skirt.v[:, 1]) / 1.42, 0, 1); skirt.paint[:, 3] = np.clip(1 - t * 1.5, 0, 1) * .9 + (t > .9) * .45; skirt = skirt.hem(.006, 1, .022)
    over = ruffle(T, 1.42, .20, .10, 96, 11, .5, 3, .3); sash = band(T, 1.455, 1.395, .020)
    gloves = T.shell(lambda c: np.minimum(T.arm(c) - .5, .30 - np.abs(np.linalg.norm(c.v - T.fig.P[[B["handL"] if q > 0 else B["handR"] for q in c.v[:, 0]]], axis=1)) ), .003, 0, T.skin).hem(.004, 1, .010); gloves.paint[:, 3] = .25
    drape = bow(np.array([.135, 1.43, .075]), .13, weights(1, hips=.7, spine=.3)[0], 1, .9)
    return join(bodice, skirt, over, sash, gloves, drape)


def suit(T):
    P = T.fig.P; arm = T.arm
    def cut(c): x, y, z = c.v.T; vee = np.abs(x) - np.clip((y - 1.50) * .42, -1, .085); front = z > .0; return np.minimum.reduce([y - 1.235, np.where(front & (y > 1.44), vee, 9), 1.865 - y + np.clip(np.abs(x) - .07, 0, .05), np.where(arm(c) > .5, np.linalg.norm(c.v - P[[B["handL"] if q > 0 else B["handR"] for q in x]], axis=1) - .012, 9)])
    def off(c): x, y, z = c.v.T; sh = np.exp(-(np.linalg.norm(c.v - P[[B["armL"] if q > 0 else B["armR"] for q in x]], axis=1) / .085) ** 2); return .016 + .024 * sh + .016 * smooth((1.42 - y) / .2) * (arm(c) < .5) + .006 * arm(c)
    coat = T.shell(cut, off, 5); x, y, z = coat.v.T; pads = np.exp(-((np.abs(x) - .19) / .06) ** 2 - ((y - 1.85) / .05) ** 2); coat.v[:, 1] += pads * .022; edge = coat.piping(x + .012, .003, .3, (z > .03) & (y < 1.50)); coat = coat.hem(.009)
    skin_z = lambda px, py: max((q[2] for q in coat.v[(np.abs(coat.v[:, 0] - px) < .02) & (np.abs(coat.v[:, 1] - py) < .025)]), default=.08)
    laps = []
    for sg in (1, -1):
        rows = np.linspace(1.50, 1.84, 12); Q = np.zeros((12, 4, 3))
        for i, yy in enumerate(rows):
            inner = max(.004, min(.085, (yy - 1.50) * .42)); wide = .070 * np.sin(np.clip((yy - 1.49) / .30, 0, 1) * pi * .62) * (1 if yy < 1.755 else .66) + .006
            for j in range(4): px = inner - .004 + wide * j / 3; Q[i, j] = [sg * px, yy + (.018 * j / 3 if yy < 1.76 else 0), skin_z(sg * px, yy) + .010 + .006 * np.sin(j / 3 * pi)]
        for j in range(4): Q[1:-1, j, 2] = (Q[:-2, j, 2] + Q[1:-1, j, 2] * 2 + Q[2:, j, 2]) / 4
        c = grid(Q[::-1] if sg > 0 else Q[::-1], np.tile(weights(1, chest=1)[0], (48, 1)), closed=False); c.f = [f if sg > 0 else f[::-1] for f in c.f]; c.paint[:, 1] = .55; back = c.copy(); back.f = [f[::-1] for f in c.f]; back.v[:, 2] -= .006; laps += [c, back]
    buttons = [sphere(np.array([dx, yy, skin_z(dx, yy) + .006]), .011, weights(1, spine=.6, hips=.4)[0], 10, 5, (1, 1, .5), 1) for yy in (1.485, 1.40, 1.315) for dx in (-.045, .045)]
    legs = T.shell(lambda c: np.minimum.reduce([1.42 - c.v[:, 1], c.v[:, 1] - .10, .5 - arm(c)]), .010, 4); x, y, z = legs.v.T; hip, foot = P[B["thighL"]], P[B["footL"]]; k = smooth((1.12 - y) / .95); t = np.clip((hip[1] - y) / (hip[1] - foot[1]), 0, 1); cx = side(legs) * (hip[0] * (1 - t) + foot[0] * t); cz = hip[2] * (1 - t) + foot[2] * t; dx, dz = x - cx, z - cz; r = np.hypot(dx, dz) + 1e-6; want = np.maximum(r + .01, .070 + .052 * k); crease = 1 + .10 * k * np.exp(-(np.arctan2(dx, np.abs(dz)) / .16) ** 2); r2 = r * (1 - k) + want * k * crease; legs.v[:, 0] = cx + dx / r * r2; legs.v[:, 2] = cz + dz / r * r2
    legs.v[:, 0] = np.where(side(legs) > 0, np.maximum(legs.v[:, 0], np.where(y < 1.14, .006, -9)), np.minimum(legs.v[:, 0], np.where(y < 1.14, -.006, 9))); legs.paint[:, 0] = np.clip(1.02 - .28 * k * np.abs(np.sin(np.arctan2(dx, dz) * 3)), .5, 1.1); legs.paint[:, 2] = k * .35; legs = legs.hem(.008)
    pocket = [sphere(np.array([.105, 1.665, skin_z(.105, 1.665) + .004]), .018, weights(1, chest=1)[0], 7, 4, (.9, 1.1, .4), 1)]
    return join(coat, edge, *laps, *buttons, legs, *pocket)


def cyber(T):
    P = T.fig.P; arm = T.arm; hand = lambda c: np.linalg.norm(c.v - P[[B["handL"] if q > 0 else B["handR"] for q in c.v[:, 0]]], axis=1)
    def off(c):
        y = c.v[:, 1]; a = arm(c) > .5; along = np.linalg.norm(c.v - P[[B["armL"] if q > 0 else B["armR"] for q in c.v[:, 0]]], axis=1); quilt = np.abs(np.sin(np.where(a, along * 34, (y - 1.46) * 36))) ** .6
        return np.where(a, .015 + .024 * quilt * smooth(along / .1) * smooth((hand(c) - .02) / .05), .013 + .020 * quilt)
    coat = T.shell(lambda c: np.minimum.reduce([c.v[:, 1] - 1.475, 1.86 - c.v[:, 1] + np.clip(np.abs(c.v[:, 0]) - .07, 0, .05), np.where(arm(c) > .5, hand(c) - .006, 9)]), off, 2); x, y, z = coat.v.T; a = arm(coat); along = np.linalg.norm(coat.v - P[[B["armL"] if q > 0 else B["armR"] for q in x]], axis=1)
    groove = 1 - np.abs(np.sin(np.where(a > .5, along * 34, (y - 1.46) * 36))) ** .5; coat.paint[:, 0] = 1.05 - .5 * groove; cords = [coat.piping(x - .004, .008, 1, z > 0), coat.piping(along - .245, .007, 1, a > .5), coat.piping(y - 1.70 - .25 * np.abs(x), .005, 1, (a < .5) & (z > 0))]; coat = coat.hem(.012, 1, .014)
    th = np.linspace(-pi, pi, 48, endpoint=False); Q = np.zeros((9, 48, 3)); n = P[B["neck"]]
    for i, t in enumerate(np.linspace(1, 0, 9)):  # Funnel collar, open at the throat.
        r = .076 + .050 * t + .012 * np.sin(t * 9); lift = 1 - .55 * smooth((np.cos(th) - .55) / .4); Q[i] = np.stack([np.sin(th) * r * 1.08, 1.845 + t * .135 * lift, n[2] - .005 + np.cos(th) * r + .01], -1)
    collar = grid(Q, np.tile(weights(1, chest=.8, neck=.2)[0], (9 * 48, 1))); collar.paint[:, 0] = .85; collar = collar.hem(.014, 1, .012); inner = collar.copy(); inner.f = [f[::-1] for f in inner.f]; inner.v[:, [0, 2]] *= .97; inner.paint[:, 0] *= .5; inner.paint[:, 1] = 0
    legs = T.shell(lambda c: np.minimum.reduce([1.50 - c.v[:, 1], c.v[:, 1] - .19, .5 - arm(c)]), .006, 3); x, y, z = legs.v.T; hip, foot = P[B["thighL"]], P[B["footL"]]; t = np.clip((hip[1] - y) / (hip[1] - foot[1]), 0, 1); ang = np.arctan2(side(legs) * (x - side(legs) * (hip[0] * (1 - t) + foot[0] * t)), z - hip[2] * (1 - t) - foot[2] * t)
    cords += [legs.piping(ang - 1.25, .006, 1, (y < 1.33) & (np.abs(ang) < 2.6)), legs.piping(y - .80, .005, 1), legs.piping(y - .68, .005, 1)]; legs.paint[:, 0] = np.where(np.abs(y - .74) < .06, .7, .92); legs.paint[:, 3] = .15; legs = legs.hem(.004)
    a = np.random.default_rng(2); flaps = T.skirt(np.linspace(1.44, .80, 14), lambda t, th: .02 + .10 * t, lambda t, th: t * .028 * (2 * np.abs(((th * 12 / pi) % 2) - 1) - 1), 120, legs=.5, sway=.7); flaps = flaps.clip(lambda c: np.minimum(np.abs(np.arctan2(c.v[:, 0], c.v[:, 2])) - .55 + .3 * (c.v[:, 1] - 1.2), c.v[:, 1] - .83 - .16 * np.sin(np.arctan2(c.v[:, 0], c.v[:, 2]) * .5 + .4))).hem(.004, 1, .010); under = flaps.copy(); under.f = [f[::-1] for f in under.f]; under.v[:, [0, 2]] *= .985; under.paint[:, 0] *= .45; under.paint[:, 1] = 0
    belt = band(T, 1.475, 1.43, .022); buckle = sphere(np.array([0, 1.452, .125]), .024, weights(1, hips=.6, spine=.4)[0], 4, 3, (1.3, 1, .5), 1)
    return join(coat, *cords, collar, inner, legs, flaps, under, belt, buckle)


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
    c.paint[:, 0] = np.clip(.95 + sh.ravel() / .04 * .32, .5, 1.12); c.paint[:, 2] = sway.ravel(); c.paint[:, 3] = np.repeat(smooth((np.linspace(0, 1, R) - .55) / .45), 100) * .5; c = c.hem(.004, 1, .026); inner = c.copy(); inner.f = [f[::-1] for f in c.f]; inner.v[:, [0, 2]] *= .988; inner.paint[:, 0] *= .7
    clasp = [sphere(np.array([sg * .058, 1.872, n[2] + .078]), .017, weights(1, chest=1)[0], 8, 5, (1, 1, .6), 1) for sg in (1, -1)]; t = np.linspace(-1, 1, 12); chain = tube(np.stack([t * .058, 1.872 - .03 * (1 - t * t), n[2] + .078 + .012 * (1 - t * t)], 1), .0045, weights(1, chest=1)[0], 6, 1); return join(c, inner, *clasp, chain)


def wings(T):
    out = []; w = weights(1, chest=1)[0]; root = np.array([.035, 1.70, -.10])
    for sg in (1, -1):
        for (ang, length, width, sweep), lift in zip(((58, .98, .30, .32), (18, .86, .27, .24), (-28, .66, .22, .2)), (0, -.03, -.07)):
            N, M = 13, 7; a = np.radians(ang); d = np.array([np.cos(a), np.sin(a), -.32]); d /= np.linalg.norm(d); up = np.cross(d, [0, 0, -1.]); up /= np.linalg.norm(up); nrm = np.cross(d, up); Q = np.zeros((N, M, 3)); paint = np.zeros((N, M, 4)); jag = np.random.default_rng(int(ang + 90)).uniform(-1, 1, (N, M))
            for i, t in enumerate(np.linspace(0, 1, N)):
                wd = width * (np.sin(np.clip(t * 1.08 + .04, 0, 1) * pi) ** .75) * (.55 + .75 * t) * .62
                for j, b in enumerate(np.linspace(-1, 1, M)):
                    edge = 1 + .10 * np.sin(t * 24) * (b < 0); p = root + [0, lift, 0] + d * (t * length) + up * (b * wd * edge + sweep * t * t * .35) + nrm * (.05 * np.sin(t * pi) + .010 * jag[i, j] * (0 < j < M - 1)); Q[i, j] = p; paint[i, j] = [1, 1. if j in (0, M - 1) or i == N - 1 else 0, .5 * t, .7]
            Q[..., 0] *= sg; c = grid(Q, np.tile(w, (N * M, 1)), closed=False, paint=paint.reshape(-1, 4)); out.append(c)
            for b in (-.45, .1, .5): t = np.linspace(.02, .80, 9); wd = width * (np.sin(np.clip(t * 1.08 + .04, 0, 1) * pi) ** .75) * (.55 + .75 * t) * .62; p = root + [0, lift, 0] + d * (t * length)[:, None] + up * (b * wd + sweep * t * t * .35)[:, None] + nrm * (.05 * np.sin(t * pi))[:, None]; p[:, 0] *= sg; v = tube(p, np.linspace(.007, .0015, 9), w, 5, 1); v.paint[:, 2] = np.repeat(np.concatenate([[0], t, [1]]) * .5, 6); out.append(v)
    out.append(sphere(np.array([0, 1.70, -.105]), .036, w, 8, 6, (1.2, 1.3, .6), 1)); return join(*out)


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
    F = T.fig; n = F.P[B["neck"]]; out = []; sk = F.v[:13380]
    for k, (y, drop, r, count) in enumerate(((1.905, .010, .0088, 34), (1.885, .024, .0095, 38), (1.862, .050, .0105, 42), (1.845, .085, .0115, 46))):
        for a in np.linspace(-pi, pi, count, endpoint=False):
            f = smooth(np.cos(a) * .6 + .4); yy = y - drop * f; m = np.abs(sk[:, 1] - yy) < .014; q = sk[m]; ang = np.arctan2(q[:, 0], q[:, 2] - n[2] + .01); sel = np.abs(np.angle(np.exp(1j * (ang - a)))) < .22; near_ = q[sel & (np.abs(q[:, 0]) < .14)]; rad = np.hypot(near_[:, 0], near_[:, 2] - n[2] + .01).max() if len(near_) else .07; rad = min(rad, .125) + r * .75; s = sphere(np.array([np.sin(a) * rad, yy, n[2] - .01 + np.cos(a) * rad]), r, weights(1, neck=.55 - k * .14, chest=.45 + k * .14)[0], 7, 5); out.append(s)
    g = sphere(np.array([0, 1.735, .115]), .020, weights(1, chest=1)[0], 6, 4, (.85, 1.35, .7)); z = F.v[(np.abs(F.v[:, 0]) < .015) & (np.abs(F.v[:, 1] - 1.745) < .02)][:, 2].max(); g.v[:, 2] += z + .014 - .115; g.paint[:, 1] = 1; out.append(g); c = join(*out); c.paint[:, 3] = .2; return c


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


def boots(T, top=.66, stud=True):
    F = T.fig; out = []; P = F.P
    for S, sg in (("L", 1), ("R", -1)):
        ids = [B[b + S] for b in ("shin", "foot", "toe", "thigh")]; c = T.shell(lambda c: np.minimum.reduce([c.w[:, ids].sum(1) - .5, top + .035 * np.cos(np.arctan2(c.v[:, 0] - P[B["shin" + S]][0], c.v[:, 2])) - c.v[:, 1]]), .009, 4); y = c.v[:, 1]; axis = P[B["shin" + S]] * 0 + [P[B["shin" + S]][0], 0, P[B["shin" + S]][2] - .03]; k = smooth((y - .30) / .35) * .16; c.v[:, [0, 2]] += (c.v[:, [0, 2]] - axis[[0, 2]]) * k[:, None]; c.paint[:, 0] = 1 - .25 * np.exp(-((y - .20) / .02) ** 2) - .18 * np.exp(-((y - .25) / .015) ** 2); out += [c.piping(y - .225, .006, 1), c.hem(.010, 1, .014), sole(T, S, .030, .1, (.028, .024), True)]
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
