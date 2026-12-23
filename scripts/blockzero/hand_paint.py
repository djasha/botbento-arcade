"""Paints the hand atlas: photographed skin, ripstop, suede, moulded guards, stitching,
a sleeve, a field watch and an embroidered band. Every mark is placed from fields
measured on the hand, so seams follow the anatomy. Heights are millimetres."""
import os, subprocess
import numpy as np
from scipy import ndimage as nd
from PIL import Image
from hand_mesh import SLEEVE, smooth, unit

rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255
# cloth, suede, guard, trim, sleeve, sleeve accent, strap, skin tone, covered fingertips
LOOKS = [("59614a", "8a7050", "22272a", "b9a888", "5d6650", "7a2430", "2d3130", (1.02, .97, .94), 0),
         ("8d7857", "56402f", "2a2725", "d8c8a4", "8a7a5e", "23323a", "3b3128", (.93, .85, .79), 1),
         ("3f474e", "2c2e31", "17191b", "8d969b", "4b5560", "1d2226", "1f2326", (.90, .80, .72), 0),
         ("33363a", "3d332b", "151617", "c9c3b4", "3a3f3a", "e6e1d3", "26282a", (.84, .72, .62), 0)]


def raster(m, size, fields):
    """Interpolates per-vertex fields over the charts. Returns arrays plus a filled mask."""
    n = sum(f.reshape(len(m["v"]), -1).shape[1] for f in fields); data = np.concatenate([f.reshape(len(m["v"]), -1) for f in fields], 1); out = np.zeros((size, size, n + 2), np.float32); hit = np.zeros((size, size), bool)
    for t, uv, skin in zip(m["tri"], m["uv"] * size - .5, m["skin"]):
        lo = np.maximum(np.floor(uv.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(uv.max(0)).astype(int) + 2, size); X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); a, b, c = uv; d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-9: continue
        u = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / d; w = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / d; e = -.12; ok = (u >= e) & (w >= e) & (u + w <= 1 - e)
        if not ok.any(): continue
        q = np.stack([1 - u - w, u, w], -1)[ok]; out[Y[ok], X[ok]] = np.concatenate([q @ data[t], q @ skin], 1); hit[Y[ok], X[ok]] = True
    _, (i, j) = nd.distance_transform_edt(~hit, return_indices=True); return out[i, j], hit


def noise(shape, scale, seed, octaves=4):
    rng = np.random.default_rng(seed); out = np.zeros(shape); amp = 1
    for _ in range(octaves):
        g = rng.normal(size=(max(4, int(shape[0] / scale) + 4), max(4, int(shape[1] / scale) + 4))); z = nd.zoom(g, (shape[0] / (g.shape[0] - 3), shape[1] / (g.shape[1] - 3)), order=3)[:shape[0], :shape[1]]; out += z * amp; amp *= .55; scale = max(1.5, scale / 2)
    return out / out.std()


def tatreez(x, y, step):
    """Cross-stitch diamonds. Returns ink index 0..3 on a counted grid."""
    i, j = np.floor(x / step).astype(int), np.floor(y / step).astype(int); a, b = np.abs(i % 16 - 8), np.abs(j % 16 - 8); r = a + b; return np.where((r == 7) | (r == 8), 1, np.where((r == 3) | (a == b) & (r < 8), 2, np.where(r <= 1, 3, 0)))


def weave(x, y, pitch):
    a, b = np.sin(x * 2 * np.pi / pitch), np.sin(y * 2 * np.pi / pitch); return np.where(np.sin(x * np.pi / pitch) * np.sin(y * np.pi / pitch) > 0, np.abs(a), np.abs(b))


def shade(m, rays=96):
    """Ambient occlusion of the dressed hand at every vertex."""
    import trimesh
    v, n = m["v"], m["n"]; mesh = trimesh.Trimesh(v, m["tri"], process=False); k = np.arange(rays) + .5; z = np.sqrt(1 - k / rays); t = k * 2.399963; h = np.stack([np.cos(t) * np.sqrt(1 - z * z), np.sin(t) * np.sqrt(1 - z * z), z], 1); a = unit(np.cross(n, np.where(np.abs(n[:, :1]) > .8, [[0, 1., 0]], [[1., 0, 0]]))); b = np.cross(n, a); D = (h[None, :, :1] * a[:, None] + h[None, :, 1:2] * b[:, None] + h[None, :, 2:] * n[:, None]).reshape(-1, 3); O = np.repeat(v + n * 6e-4, rays, 0)
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    loc, ray, _ = RayMeshIntersector(mesh).intersects_location(O, D, multiple_hits=False); far = np.full(len(O), 1.); far[ray] = np.clip(np.linalg.norm(loc - O[ray], axis=1) / .035, 0, 1); return far.reshape(-1, rays).mean(1)


def paint(m, source, size=2048, photo=None):
    mm = 1000 * size; S = size; v = m["v"]
    A, hit = raster(m, S, [v, m["n"], m["back"], m["along"], m["side"], m["glove"], m["guard"], m["pads"], m["strap"], m["tab"], m["knuckle"], shade(m), np.eye(6)[m["finger"] + 1]])
    P, N = A[..., :3] * 1000, A[..., 3:6]; back, along, side, glove, guard, pads, strap, tab = (A[..., i] for i in range(6, 14)); glove, guard, pads, strap, tab, side = (q * 1000 for q in (glove, guard, pads, strap, tab, side)); knuckle = A[..., 14:16] * 1000; ao = A[..., 16]; who = A[..., 17:23]; skinuv = A[..., 23:25]; digit = who[:, :, 1:].max(2) > .5
    yy, xx = np.mgrid[0:S, 0:S]; scale = np.median(np.linalg.norm(np.diff(P, axis=1), axis=2)[hit[:, 1:]]); X, Y = xx * scale, yy * scale  # millimetres across the chart
    grad = lambda f: np.hypot(*np.gradient(nd.gaussian_filter(f, 1.5))) / scale + 1e-3
    inked = lambda f, at, w: 1 - smooth(w * .5, w, np.abs((f - at) / grad(f)))
    fine, mid, big = noise((S, S), 5, 1, 3), noise((S, S), 26, 2, 4), noise((S, S), 150, 3, 4)
    # Boundary between cloth back and suede palm, pushed up around the index finger and thumb where a rifle rubs.
    cut = back + .10 * np.sin(P[..., 0] / 11) - .12 + (who[:, :, 1] + who[:, :, 2]) * .22; suede = smooth(-.03, .03, -cut); seam = cut / grad(cut); arc = np.arctan2(side, back * 8) * 8.5; run = np.where(np.abs(glove) < 9, arc, P[..., 0] * 1.0)
    dash = lambda period=2.6: smooth(-.35, .1, np.sin(run * 2 * np.pi / period) + .25)
    rib = np.maximum(smooth(.94, .99, np.cos(X * 2 * np.pi / 4.2)), smooth(.94, .99, np.cos(Y * 2 * np.pi / 4.2)))
    cloth = .045 * weave(X + Y, X - Y, .9) + .05 * rib + .03 * mid; hide = .035 * fine + .05 * np.abs(mid) + .03 * big; folds = nd.gaussian_filter(np.maximum(0, noise((S, S), 60, 9, 2)), 5) * .07
    H = cloth * (1 - suede) + hide * suede + folds; H -= .34 * np.exp(-(seam / .34) ** 2); stitchA, stitchB = (np.exp(-((np.abs(seam) - 1.5) / .30) ** 2) * dash(), np.exp(-((glove - 2.7) / .30) ** 2) * dash(2.4)); st = np.clip(np.maximum(stitchA * (glove > 4) * (strap < -1) * (guard < 0), stitchB), 0, 1); H += .22 * st - .10 * np.exp(-((np.abs(seam) - 1.5) / .55) ** 2) * (glove > 4)
    patch = np.minimum(np.minimum(P[..., 0] - 22, 74 - P[..., 0]), np.minimum(P[..., 1] + 33, 25 - P[..., 1])) * (back < -.2) - 2 * (back >= -.2); pad = smooth(0, .8, patch); H += pad * (.35 + .10 * weave(X, Y, 2.2)); st2 = np.exp(-((patch - 1.6) / .3) ** 2) * smooth(-.35, .1, np.sin((X + Y) * 2 * np.pi / 2.6) + .25); H += .2 * st2
    # Moulded guards: chamfered channels between the knuckles, grip texture, polished high points.
    gy = knuckle[..., 1]; ridge = np.exp(-(((gy % 19.0) - 9.5) / 1.1) ** 2) * (guard > 2); plate = smooth(0, .3, np.maximum(guard, pads)); dots = smooth(.55, .8, np.sin(X * 3.0) * np.sin(Y * 3.0)); moulded = -.5 * ridge + .06 * dots * (guard > 3.2) + .02 * fine; H = H * (1 - plate) + moulded * plate; H -= .5 * np.exp(-((guard - 2.6) / .35) ** 2) * (guard > 0)
    belt = smooth(0, .25, strap); H = H * (1 - belt) + belt * (.10 * weave(X * .7 + Y, Y - X * .7, 1.5) - .25 * np.exp(-((strap - 1.4) / .3) ** 2)); tag = smooth(0, .25, tab); H = H * (1 - tag) + tag * (.02 * fine)
    slash = tag * smooth(.0, .4, 1.5 - np.abs((P[..., 1] - 6) - (P[..., 0] + 6) * .5)) * (tab > 1.6); H += .35 * slash
    # Skin: creases over the joints, pores, tendons and nails.
    bare = 1 - smooth(-.15, .15, glove)
    crease = sum(np.exp(-(((along - j) * 24 + .5 * mid * .4 + o) / .42) ** 2) for j in (1, 2) for o in (-2.3, -.8, .7, 2.2)) * np.where(back > .2, 1, 0) + sum(np.exp(-(((along - j) * 24 + o) / .38) ** 2) for j in (1, 2) for o in (-.6, .7)) * (back < -.1)
    pores = nd.gaussian_filter(np.random.default_rng(4).normal(size=(S, S)), .8) * .035; net = np.abs(noise((S, S), 9, 7, 2)); lines = -.05 * smooth(.35, 0, net)
    skinH = -.20 * crease * digit + pores + lines
    nail = np.where(back > .15, 1 - ((along - 2.66) / .34) ** 4 - (side / 5.6) ** 4, -1) * digit; nailed = smooth(0, .12, nail); rim = np.exp(-(nail / .10) ** 2) * digit * (back > .15)
    skinH = skinH * (1 - nailed) + nailed * .02 * np.sin(side * 7) - .30 * rim
    H = H * (1 - bare) + skinH * bare
    maps = []
    if photo:
        im = np.asarray(Image.open(photo).convert("RGB"), np.float32) / 255; h, w = im.shape[:2]; tone = np.stack([nd.map_coordinates(im[..., c], [(1 - skinuv[..., 1]) * h - .5, skinuv[..., 0] * w - .5], order=1, mode="nearest") for c in range(3)], -1); tone = tone / np.median(tone[hit & (bare > .9)], 0) * np.array([.80, .585, .465]); tone = np.clip(tone, .2, 1.1)
    else: tone = np.ones((S, S, 3)) * [.80, .585, .465]
    for look, (c0, c1, c2, c3, _, _, c6, tint, covered) in enumerate(LOOKS):
        cloth_, suede_, guard_, trim_, belt_ = (rgb(c) for c in (c0, c1, c2, c3, c6))
        flush = np.exp(-(((along - 1) * 24) / 5) ** 2) * (back > 0) + np.exp(-(((along - 2) * 24) / 4) ** 2) * (back > 0) * .6 + smooth(2.3, 3, along) * (back < .2); flush = np.clip(flush * digit, 0, 1)[..., None]
        flesh = tone * np.array(tint) * (1 + .035 * mid[..., None] + .02 * fine[..., None]); flesh = flesh * (1 - flush * np.array([.02, .13, .14])) * (1 - .16 * np.clip(crease, 0, 1) * digit)[..., None]; flesh = flesh * (1 - .55 * np.clip(rim, 0, 1)[..., None] * .6); pink = np.array([.86, .64, .55]) * np.array(tint) * (1 + .03 * np.sin(side * 7)[..., None]) + smooth(2.88, 2.94, along)[..., None] * .10; flesh = flesh * (1 - nailed[..., None]) + pink * nailed[..., None]
        dirt = np.clip(.5 + .5 * big, 0, 1); flesh *= 1 - .10 * dirt[..., None] * np.array([.6, .9, 1])
        base = cloth_ * (1 - suede[..., None]) + suede_ * suede[..., None]; base = base * (1 + .025 * mid + .04 * big + .10 * (cloth - cloth.mean()) / .05 * (1 - suede) + .05 * fine)[..., None]
        worn = np.clip(smooth(.4, 1.6, mid + .6 * big) * suede * .5 + plate * 0, 0, 1)[..., None]; base = base * (1 - worn * .35) + base.mean() * worn * .35 * np.array([1.2, 1.1, .95]); base *= (1 - .45 * np.exp(-(seam / .5) ** 2) * (glove > 0))[..., None]; base = base * (1 - .22 * pad[..., None])
        base = base * (1 - st[..., None] * .85) + trim_ * st[..., None] * .85; base = base * (1 - st2[..., None] * .7) + trim_ * .8 * st2[..., None] * .7
        hem = smooth(4.6, 4.2, glove) * (glove > 0); base = base * (1 - .28 * hem[..., None]); g = guard_ * (1 + .05 * fine + .03 * mid)[..., None] + .10 * smooth(1.2, .3, np.maximum(guard, pads))[..., None] * plate[..., None] - .02 * ridge[..., None]; base = base * (1 - plate[..., None]) + g * plate[..., None]
        base = base * (1 - belt[..., None]) + belt_ * (1 + .12 * weave(X * .7 + Y, Y - X * .7, 1.5) - .06)[..., None] * belt[..., None]; base = base * (1 - tag[..., None]) + guard_ * .9 * tag[..., None]; base = base * (1 - slash[..., None]) + np.array([.92, .9, .84]) * slash[..., None]
        skin = bare.copy()
        if covered: glovetip = bare * smooth(1.0, 1.0001, along + 9 * (~digit)) * digit; wrap = suede_ * .9 * (1 + .06 * mid + .05 * fine)[..., None]; flesh = np.where((digit & (bare > 0))[..., None], wrap * (1 - .4 * np.clip(crease, 0, 1))[..., None], flesh); skin = np.where(digit, 0, bare)
        colour = np.clip(base * (1 - bare[..., None]) + flesh * bare[..., None], .01, 1); mask = .5 - .3 * skin; mask = np.where(tag * (1 - slash) * (tab > .9) > .5, 1., mask);
        maps.append(np.dstack([colour, mask]))
    rough = .86 - .12 * suede + .02 * mid; rough = rough * (1 - plate) + (.46 + .05 * fine + .05 * mid) * plate; rough = rough * (1 - belt) + .78 * belt; rough = rough * (1 - tag) + .42 * tag; flesh_rough = .50 + .05 * fine + .05 * mid + .08 * np.clip(crease, 0, 1); flesh_rough = flesh_rough * (1 - nailed) + .26 * nailed; rough = rough * (1 - bare) + flesh_rough * bare
    under = 1 - .55 * np.exp(-np.maximum(0, -glove) / .9) * bare - .35 * np.exp(-np.maximum(0, -guard) / 1.0) * (guard > -6) * (guard < 0) * (1 - bare) - .3 * np.exp(-np.maximum(0, -strap) / 1.1) * (strap < 0) * (strap > -6) * (1 - bare)
    arm = np.dstack([np.clip(ao ** .8, .3, 1) * under, np.clip(rough, .1, 1), np.zeros((S, S))]); return maps, H, arm, scale, hit


def strips(maps, H, arm, scale):
    """Sleeve, watch strap, embroidered band and dial, under the hand charts."""
    S = len(H); top = int(SLEEVE * S); yy, xx = np.mgrid[top:S, 0:S] / S; s = np.clip((xx - .006) / .60, 0, 1); u = np.clip((yy - SLEEVE - .004) / (.992 - SLEEVE), 0, 1); sleeve = xx < .618; X, Y = u * 135, s * 340; n = xx.shape; fine, mid, big = noise(n, 5, 21, 3), noise(n, 24, 22, 4), noise(n, 120, 23, 3)
    rib = np.maximum(smooth(.95, .99, np.cos(X * 2 * np.pi / 5.2)), smooth(.95, .99, np.cos(Y * 2 * np.pi / 5.2))); h = .06 * weave(X + Y, X - Y, 1.3) + .06 * rib + .05 * mid; wrinkle = nd.gaussian_filter(np.maximum(0, noise(n, 70, 24, 2) + .5 * np.sin(Y / 7 + 1.5 * np.sin(X / 24))), (6, 2)); h += .55 * wrinkle; hem = Y < 13; st = np.exp(-((Y - 13) / .55) ** 2) * smooth(-.3, .1, np.sin(X * 2.2)); h = np.where(hem, .06 * weave(X + Y, X - Y, 1.3), h) - .5 * np.exp(-((Y - 14.4) / .7) ** 2) + .3 * st
    knit = (Y > 16) & (Y < 35); ink = tatreez(X, Y - 16.6, 1.12); strapped = ~sleeve & (yy < SLEEVE + .055); band = ~sleeve & (yy >= SLEEVE + .055) & (yy < SLEEVE + .116); U = (xx - .63) / .36; L = U * 190; T = (yy - SLEEVE - .004) / .048 * 18; B = (yy - SLEEVE - .058) / .054 * 16; dx, dy = (xx - .70) / .058, (yy - SLEEVE - .180) / .058; r, a = np.hypot(dx, dy), np.arctan2(dy, dx)
    dial = ~sleeve & (yy >= SLEEVE + .116); hs = .07 * weave(L, T, 1.6) - .3 * np.exp(-((np.abs(T - 9) - 7.4) / .5) ** 2); hb = .18 * np.abs(np.sin(L * np.pi / 1.0)) * np.abs(np.sin(B * np.pi / 1.0)); hd = np.where((r > .80) & (r < 1), .12 * np.sign(np.sin(a * 40)) * (r > .9), 0.); h = np.where(sleeve, h, np.where(strapped, hs, np.where(band, hb, hd))); H[top:] = h
    inkb = tatreez(L, B, .98); palette = np.array([[.055, .05, .055], [.60, .07, .09], [.80, .76, .66], [.04, .32, .20]])
    for look, (c0, _, _, trim, cs, ca, belt, _, _) in enumerate(LOOKS):
        c = rgb(cs) * (1 + .06 * mid + .07 * big + .05 * fine - .12 * np.clip(wrinkle, 0, 1))[..., None]; c = np.where(hem[..., None], c * .84, c); c = c * (1 - .8 * st[..., None]) + rgb(trim) * st[..., None] * .8; c *= (1 - .4 * np.exp(-((Y - 14.4) / .9) ** 2))[..., None]
        accents = np.array([rgb(ca) * .9, [.78, .72, .60], [.62, .10, .12], [.05, .34, .22]]) if look != 3 else np.array([rgb(ca), [.05, .05, .06], [.05, .05, .06], [.62, .10, .12]]); c = np.where((knit & sleeve)[..., None], accents[ink] * (1 + .10 * weave(X, Y, 1.12) - .05)[..., None], c)
        w = rgb(belt) * .8 * (1 + .15 * weave(L, T, 1.6) - .07)[..., None]; e = palette[inkb] * (1 + .25 * np.abs(np.sin(L * np.pi)) - .1)[..., None]; e = np.where((np.abs(B - 8) > 7.1)[..., None], [.62, .52, .30], e)
        d = np.ones(n + (3,)) * [.012, .016, .018]; tick = (r > .62) & (r < .74) & (np.abs(((a / (2 * np.pi) * 12) % 1) - .5) > .40); minute = (r > .69) & (r < .74) & (np.abs(((a / (2 * np.pi) * 60) % 1) - .5) > .36); d = np.where((minute | tick)[..., None], [.80, .86, .78], d); hand = lambda ang, ln, wd: (np.abs(dx * np.sin(ang) - dy * np.cos(ang)) < wd) & (dx * np.cos(ang) + dy * np.sin(ang) > -.08) & (dx * np.cos(ang) + dy * np.sin(ang) < ln); d = np.where(hand(-2.3, .40, .035)[..., None] | hand(-.55, .60, .026)[..., None], [.86, .92, .84], d); d = np.where(hand(1.1, .64, .010)[..., None], [.95, .30, .12], d); d = np.where((r > .80)[..., None], [.06, .065, .07], d); d = np.where(((r > .84) & (r < .93) & (np.abs(((a / (2 * np.pi) * 12) % 1) - .5) > .44))[..., None], [.75, .73, .66], d)
        colour = np.where(sleeve[..., None], c, np.where(strapped[..., None], w, np.where(band[..., None], e, d))); mask = np.full(n, .5); maps[look][top:] = np.dstack([np.clip(colour, .01, 1), mask])
    rough = np.where(sleeve, .90, np.where(strapped | band, .85, np.where(r < .78, .12, .34))); metal = np.where(dial & (r > .78), .75, 0); occ = np.where(sleeve, 1 - .28 * np.clip(1 - wrinkle, 0, 1) * ~hem, 1); arm[top:] = np.dstack([occ, rough, metal]); return maps, H, arm


def webp(a, path, quality, size, *extra):
    im = Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8), "RGBA" if a.shape[2] == 4 else "RGB"); bands = [b.resize((size, size), Image.BOX if len(a) % size == 0 else Image.LANCZOS) for b in im.split()]; Image.merge(im.mode, bands).save(path + ".png"); subprocess.run(["cwebp", "-quiet", "-q", str(quality), "-m", "6", "-exact", *extra, path + ".png", "-o", path], check=True); os.remove(path + ".png")


def atlas(m, source, out, work, photo=None, size=2048, colour=1536, detail=1024):
    maps, H, arm, scale, hit = paint(m, source, size, photo); maps, H, arm = strips(maps, H, arm, scale); H = nd.gaussian_filter(H, .7); gy, gx = np.gradient(H); px = np.full((size, size), scale); px[int(SLEEVE * size):] = 340 / (.60 * size); k = 1.0; nx, ny = -gx / px * k, gy / px * k; nz = 1 / np.sqrt(nx * nx + ny * ny + 1); normal = np.dstack([nx * nz * .5 + .5, ny * nz * .5 + .5, nz * .5 + .5])
    for i, a in enumerate(maps): webp(a, f"{out}/hands_{i}.webp", 84, colour, "-alpha_q", "70")
    webp(normal, work + "/hands_nor.webp", 82, detail); webp(arm, work + "/hands_arm.webp", 72, detail); return [out + "/hands_0.webp", work + "/hands_nor.webp", work + "/hands_arm.webp"]
