"""Paints the atlas of one head: skin, brows, lashes, eyes and strand cards.

Skin starts from a CC0 photograph set, moved to each person's tone, and gains
pores, make-up, hair roots and stubble. Strand cards are drawn hair by hair.
Colour alpha is occlusion on skin and coverage on hair. The detail map keeps the
normal in red and green and roughness in blue."""
import glob
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from head_mesh import SHEET, TILES, CARDS, line, flap, occlusion, smooth, gauss
from hand_paint import noise

rgb = lambda c: np.array([int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)])
# skin tone, hair root, hair tip, brow set, lash set, iris (inner, outer)
TONES = [dict(skin="d0a288", hair=("3a2a20", "7c5a43"), brow=1, lash=2, iris=("7a4e26", "33200f"), lips="b8706a", brows=.74),
         dict(skin="bd8b70", hair=("2b1d17", "5f4232"), brow=1, lash=2, iris=("543118", "221208"), lips="a25a50", brows=.80),
         dict(skin="c29475", hair=("17120f", "33261d"), brow=12, lash=1, iris=("6b4a2a", "2e1c10"), lips="a8705f", brows=.85),
         dict(skin="a87a58", hair=("14100e", "2b211a"), brow=12, lash=1, iris=("5a3a1f", "26150b"), lips="96604f", brows=.72)]


def raster(m, fields):
    """Per-vertex fields over the face and neck charts, bled into the gutters."""
    W, H = SHEET; H = 1536; w = 1280; data = np.concatenate([f.reshape(len(m["v"]), -1) for f in fields], 1); out = np.zeros((H, w, data.shape[1] + 2), np.float32); hit = np.zeros((H, w), bool)
    for t, uv, skin in zip(m["tri"], m["uv"] - .5, m["skin"]):
        lo = np.maximum(np.floor(uv.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(uv.max(0)).astype(int) + 2, [w, H]); X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); a, b, c = uv; d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-9: continue
        u = ((X - a[0]) * (c[1] - a[1]) - (Y - a[1]) * (c[0] - a[0])) / d; v = ((b[0] - a[0]) * (Y - a[1]) - (b[1] - a[1]) * (X - a[0])) / d; e = -.10; ok = (u >= e) & (v >= e) & (u + v <= 1 - e)
        if ok.any(): q = np.stack([1 - u - v, u, v], -1)[ok]; out[Y[ok], X[ok]] = np.concatenate([q @ data[t], q @ skin], 1); hit[Y[ok], X[ok]] = True
    far, (i, j) = nd.distance_transform_edt(~hit, return_indices=True); return out[i, j], hit


def strands(shape, count, thick, seed, fill, loose=.35, tip=.16, lead=.03):
    """One card of hair, root at the top. Returns coverage, brightness and height."""
    H, W = shape; k = 2; rng = np.random.default_rng(seed); cover, light, high = (np.zeros((H * k, W * k), np.float32) for _ in range(3)); y = np.arange(H * k) / (H * k); lock = rng.random(9); lockx = rng.normal(0, .035, (9, 2)); order = np.linspace(0, 1, count)
    for i in range(count):
        base = rng.random(); c = int(base * 9) % 9; base = .5 + (base - .5) * fill; a, b, f, p = rng.normal(0, .02), rng.normal(0, .05 * loose + .01), rng.uniform(.7, 2.4), rng.random() * 6.28; x = base + lockx[c, 0] * y + lockx[c, 1] * y * y + a * y + b * np.sin(y * f * 6.28 + p) * y + (lock[c] - .5) * .05 * y; x = .5 + (x - .5) * (1 - .10 * y)
        end = 1 - tip * rng.random() ** 1.6 - .02 * (rng.random() < .8); begin = lead * rng.random() ** 2; w = thick * k * rng.uniform(.7, 1.35) * np.clip((end - y) / .10, 0, 1) ** .6 * np.clip((y - begin) / .01, 0, 1); depth = order[i]; shine = rng.uniform(.55, 1.) * (.45 + .55 * depth); px = x * W * k; lo = np.floor(px - w - 1).astype(int); span = int(np.ceil(thick * k * 3)) + 3
        for o in range(span):
            xi = lo + o; ok = (xi >= 0) & (xi < W * k) & (w > .02); r = np.abs(xi + .5 - px) / np.maximum(w, .3); a_ = np.clip(1.15 - r, 0, 1); a_[~ok] = 0; g = a_ > .02; yy = np.flatnonzero(g); xx = xi[g]; al = a_[g]; cover[yy, xx] = np.maximum(cover[yy, xx], al); mixed = al * .92; light[yy, xx] = light[yy, xx] * (1 - mixed) + shine * mixed; high[yy, xx] = high[yy, xx] * (1 - mixed) + (depth + .5 * np.sqrt(np.clip(1 - r[g] ** 2, 0, 1))) * mixed
    small = lambda a: a.reshape(H, k, W, k).mean((1, 3)); c = small(cover); return c, small(light) / np.maximum(c, .05), small(high)


def paint(i, who, m, packs):
    """Returns colour with alpha and detail for the whole sheet."""
    T = TONES[i]; W, H = SHEET; colour = np.ones((H, W, 4), np.float32) * [*rgb(T["hair"][0]), 1]; detail = np.ones((H, W, 3), np.float32) * [.5, .5, .6]; female = who["sex"] == "female"; rng = np.random.default_rng(i + 7)
    ao = occlusion(m["v"], m["n"], m["v"], m["tri"], 45, 128); A, hit = raster(m, [m["v"], m["n"], ao]); P, N, shade = A[..., :3], A[..., 3:6], np.clip(A[..., 6] * 1.12, 0, 1); x, y, z = P[..., 0], P[..., 1], P[..., 2]; r = np.abs(x); S = P.shape[:2]
    photo = [q for q in glob.glob(f"{packs}/skins0*/skins/{who['skin']}/*.png") if "NRM" not in q and "SPEC" not in q][0]; im = np.asarray(Image.open(photo).convert("RGB"), np.float32) / 255; at = [(1 - A[..., 8]) * 2048 - .5, A[..., 7] * 2048 - .5]; skin = np.stack([nd.map_coordinates(im[..., c], at, order=3, mode="nearest") for c in range(3)], -1); skin = np.clip(skin, .02, 1)
    fronts = hit & (z > 60) & (y > 1600) & (y < 1745) & (r < 60); mean = np.median(skin[fronts], 0); tone = rgb(T["skin"]); skin = skin / mean
    # Evens the complexion: the photograph's slow stains go, its texture stays.
    feature = np.clip(smooth(33, 28, r) * gauss(y, 1612, 9) * 1.6 + gauss(r, 31, 26) * gauss(y, 1692, 20) * 1.6, 0, 1) * (z > 60); keep = hit * (1 - feature) + 1e-4; slow = lambda a, k: np.stack([nd.gaussian_filter(a[..., c] * keep, k) / nd.gaussian_filter(keep, k) for c in range(3)], -1); skin = skin / slow(skin, 60) ** (.95 if female else .7); near_ = slow(skin, 7); fine_ = skin / near_; near_ = np.where(feature[..., None] > .3, near_, 1 + (near_ - 1) * (.45 if female else .8)); skin = near_ * np.where(feature[..., None] > .3, fine_, np.clip(fine_, .95, 1.04) if female else fine_); skin = tone * skin
    step = np.linalg.norm(np.gradient(P, axis=1), axis=2); step = np.clip(nd.gaussian_filter(step, 6), .12, 1.6)  # millimetres per pixel
    fine, mid, big = noise(S, 3.2, i + 1, 3), noise(S, 14, i + 2, 4), noise(S, 90, i + 3, 3)
    pores = nd.gaussian_filter(rng.normal(size=S), .9); pores = np.minimum(pores / pores.std(), .6); zone = gauss(r, 0, 26) * smooth(1600, 1650, y) + .7 * gauss(r, 34, 16) * gauss(y, 1650, 24) + .35
    skin *= (1 + .014 * mid + .018 * big + .020 * pores * zone)[..., None]
    # Lips, blush and the red of nose, ears and lids.
    lips = np.clip((skin[..., 0] - skin[..., 1]) / (tone[0] - tone[1]) - 1.02, 0, 1) * smooth(1592, 1597, y) * smooth(1631, 1625, y) * smooth(31, 25, r) * smooth(78, 86, z); lips = nd.gaussian_filter(np.clip(lips * (5 if female else 3.2), 0, 1), 1.6)
    lip = rgb(T["lips"]) * (skin.mean(2) / tone.mean())[..., None]; skin = skin * (1 - lips[..., None] * .55) + lip * lips[..., None] * .55; skin *= (1 - .06 * lips * np.abs(np.sin(x * 2.3 + .5 * mid)))[..., None]
    warm = (.6 if female else .3) * gauss(r, 41, 17) * gauss(y, 1657, 15) + .5 * gauss(r, 0, 9) * gauss(y, 1645, 9) * smooth(105, 118, z) + .5 * smooth(68, 78, r) * gauss(y, 1672, 30); skin *= 1 - warm[..., None] * np.array([.0, .085, .075])
    if female: skin *= 1 + (.035 * gauss(r, 40, 10) * gauss(y, 1671, 8) + .04 * gauss(r, 0, 4) * gauss(y, 1662, 22))[..., None]
    height = -.05 * pores * zone + .025 * fine - .07 * lips * np.abs(np.sin(x * 2.3 + .5 * mid)) + .02 * mid; rough = .50 + .05 * mid * .4 - .09 * zone * .6 + .03 * fine; rough = rough * (1 - lips) + (.36 if female else .46) * lips
    # Brows: projected from their cards, so every hair keeps a soft edge.
    v, tri, uv = m["brow"]; i0 = np.repeat(np.arange(len(tri)), 400); u = rng.random((len(i0), 2)); u = np.where(u.sum(1, keepdims=True) > 1, 1 - u, u); b3 = np.concatenate([1 - u.sum(1, keepdims=True), u], 1)[..., None]; from scipy.spatial import cKDTree
    near_ = np.flatnonzero((y > 1690) & (y < 1735) & (z > 40)); d_, k_ = cKDTree((v[tri[i0]] * b3).sum(1)).query(P.reshape(-1, 3)[near_], k=4); quv = ((uv[i0] * b3).sum(1)[k_] * (1 / (d_ + .05))[..., None]).sum(1) / (1 / (d_ + .05)).sum(1)[:, None]; pic = np.asarray(Image.open(f"{packs}/makehuman_system_assets/eyebrows/eyebrow{T['brow']:03d}/eyebrow{T['brow']:03d}.png").convert("RGBA"), np.float32)[..., 3] / 255
    brow = np.zeros(S[0] * S[1]); brow[near_] = nd.map_coordinates(pic, [(1 - quv[:, 1]) * 511, quv[:, 0] * 511], order=1) * smooth(6, 3.5, d_[:, 0]); brow = np.clip(brow.reshape(S) * 1.15, 0, 1) * T["brows"] * smooth(57, 46, r); ink = rgb(T["hair"][0]) * .55; skin = skin * (1 - brow[..., None]) + ink * brow[..., None]; height += .06 * brow; rough = rough * (1 - brow) + .6 * brow
    # Eye lines follow the rim of the lids.
    edge = np.sort(np.concatenate([m["tri"][:, [0, 1]], m["tri"][:, [1, 2]], m["tri"][:, [2, 0]]]), 1); e, count = np.unique(edge, axis=0, return_counts=True); rim = np.unique(e[count == 1]); q = m["v"][rim]; q = q[(q[:, 1] > 1665) & (q[:, 1] < 1712) & (q[:, 2] > 70) & (np.abs(q[:, 0]) < 58)]
    dist, near = cKDTree(q).query(P.reshape(-1, 3)); dist = dist.reshape(S); lid = q[near.reshape(-1), 1].reshape(S); mids = np.median(q[:, 1]); upper = smooth(mids - 2, mids + 2.5, lid); outer = smooth(28, 42, r)
    wet = gauss(dist, 0, .7); skin = skin * (1 - wet[..., None] * .5) + np.array([.62, .36, .32]) * tone.mean() * 1.6 * wet[..., None] * .5
    if female: liner = np.clip(gauss(dist, .9, 1.0) * (.35 + .65 * upper) * (.55 + .45 * outer) * 1.15, 0, 1); shadow = gauss(dist, 3.5, 4.2) * upper * .34 * (.6 + .4 * outer); skin = skin * (1 - shadow[..., None] * np.array([.55, .72, .75])) ; skin = skin * (1 - liner[..., None] * .9) + np.array([.035, .025, .022]) * liner[..., None] * .9; rough = rough * (1 - .4 * liner)
    else: skin *= (1 - .38 * gauss(dist, .6, 1.1) * (.4 + .6 * upper))[..., None]
    # Roots: dark strokes that thin out across the hairline.
    root, dye = rgb(T["hair"][0]), rgb(T["hair"][1]); h = line(P) + 1.6 * mid + .8 * fine; grain = nd.gaussian_filter1d(rng.normal(size=S), 3.2, axis=0); grain = grain / grain.std()
    cover = smooth(-5, 13, h + 1.6 * grain) * (1 if female else .86); off = flap(m)(P); cover *= smooth(1.5, -1, off); skin = skin * (1 - cover[..., None] * .93) + root * (1 + .25 * grain[..., None]) * cover[..., None] * .93; rough = rough * (1 - cover) + .92 * cover; height += .05 * grain * cover
    if not female:
        b = np.where(off > -2, -9, beard(P)); dots = noise(S, 1.8, i + 9, 1); stub = np.clip(smooth(-2, 9, b + 2.4 * mid) * (.80 + .3 * smooth(-.2, 1.2, dots)), 0, 1) * (.95 if i == 2 else .30); skin = skin * (1 - stub[..., None]) + (root * .75 + dye * .3) * stub[..., None]; rough = rough * (1 - stub) + .9 * stub; height += .05 * dots * stub
    skin *= (1 - .32 * (1 - shade))[..., None] * np.array([1, .985, .975]) ** ((1 - shade)[..., None] * 3)
    colour[:, :1280, :3] = skin; colour[:, :1280, 3] = .25 + .75 * shade
    gy, gx = np.gradient(height); nx, ny = -gx / step * .9, gy / step * .9; nz = 1 / np.sqrt(nx * nx + ny * ny + 1); detail[:, :1280] = np.stack([nx * nz * .5 + .5, ny * nz * .5 + .5, np.clip(rough, .2, 1)], -1)
    # Strand cards.
    X, Y, w, h_ = TILES["hair"]; cw = w // CARDS
    for c, (count, thick, fill) in enumerate([(150, 1.05, .95), (135, 1.15, .93), (78, 1.0, .92), (62, 1.05, .90), (30, .95, .86), (17, .9, .8)]):
        cov, light, high = strands((h_, cw), count, thick, 40 + c + 10 * i, fill, loose=.3 + .12 * c, tip=.10 + .05 * c, lead=.05 + .045 * c); t = np.linspace(0, 1, h_)[:, None, None]; col = (root * (1 - t ** .8) + dye * t ** .8) * (.55 + .85 * light[..., None]); streak = noise((h_, cw), 60, 60 + c + i, 2); streak = nd.gaussian_filter1d(streak, 40, axis=0); col *= (1 + .10 * streak / streak.std())[..., None]; s = slice(X + c * cw, X + (c + 1) * cw); colour[Y:Y + h_, s] = np.dstack([col, np.clip(cov * 1.25, 0, 1)]); gx = np.gradient(high, axis=1) * 1.5; nz = 1 / np.sqrt(gx * gx + 1); detail[Y:Y + h_, s] = np.stack([-gx * nz * .5 + .5, np.full_like(gx, .5), .40 + .12 * (1 - light)], -1)
    # Lashes keep only their coverage.
    def tile(name, a, c, rough_=.6): X, Y, w, h_ = TILES[name]; a = np.asarray(Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((w, h_), Image.LANCZOS), np.float32) / 255; colour[Y:Y + h_, X:X + w] = np.dstack([np.ones((h_, w, 3)) * c, a]); detail[Y:Y + h_, X:X + w] = [.5, .5, rough_]
    sys_ = packs + "/makehuman_system_assets"; load = lambda path: np.asarray(Image.open(path).convert("RGBA"), np.float32)[..., 3] / 255
    lash = load(f"{sys_}/eyelashes/eyelashes{T['lash']:02d}/eyelashes{T['lash']:02d}.png"); lo, hi = m["lash"]; n = len(lash); lash = lash[round((1 - hi[1]) * n):round((1 - lo[1]) * n), round(lo[0] * n):round(hi[0] * n)]; tile("lash", np.clip(lash * (1.05 if female else .7), 0, 1), [.02, .016, .014])
    # Eye: sclera with veins, a layered iris and the dark ring round it. Radius 1 is 98 degrees from the axis.
    X, Y, w, h_ = TILES["eye"]; yy, xx = np.mgrid[0:h_ * 2, 0:w * 2]; u, v = (xx / w - 1) * 1.0 * w / (w - 8), (yy / h_ - 1) * h_ / (h_ - 8); d = np.hypot(u, v) * 98; a = np.arctan2(v, u); cell = noise((720, 64), 5, 3, 3); fib = nd.map_coordinates(np.tile(cell, (1, 1)), [((a + np.pi) / (2 * np.pi) * 719), np.clip(d / 30 * 63, 0, 63)], order=1, mode="wrap"); inner, outer_ = rgb(T["iris"][0]), rgb(T["iris"][1]); I = 27.5; t = np.clip((d - 9.5) / (I - 9.5), 0, 1)[..., None]
    iris = (inner * (1 - t) + outer_ * t) * (1 + .26 * fib[..., None]) * (1.15 - .5 * gauss(d, 11, 2.0)[..., None]); iris *= (1 - .72 * smooth(I - 5, I, d))[..., None]; iris = iris * smooth(8.6, 10.2, d)[..., None] + .004; vein = np.clip(1 - np.abs(nd.gaussian_filter(noise((h_ * 2, w * 2), 40, 8, 3), 1)) / .10, 0, 1) * smooth(38, 70, d) * .30; white = np.array([.68, .635, .60]) * (1 - vein[..., None] * [.05, .32, .32]) * (1 - .22 * smooth(55, 95, d))[..., None]; k = smooth(I - 1.2, I + 1.4, d)[..., None]; eye = iris * (1 - k) + white * k
    colour[Y:Y + h_, X:X + w] = np.dstack([eye.reshape(h_, 2, w, 2, 3).mean((1, 3)), np.ones((h_, w))]); detail[Y:Y + h_, X:X + w] = [.5, .5, .05]
    # Cut stubble seen from above, for beards and cropped hair.
    X, Y, w, h_ = TILES["stub"]; a = np.zeros((h_ * 2, w * 2)); 
    for _ in range(2600): cx, cy, g = rng.random() * w * 2, rng.random() * h_ * 2, rng.normal(.0, .35); [a.__setitem__((int(cy + q * np.cos(g)) % (h_ * 2), int(cx + q * np.sin(g)) % (w * 2)), 1.) for q in range(rng.integers(9, 19))]
    a = nd.gaussian_filter(a, .8, mode="wrap").reshape(h_, 2, w, 2).mean((1, 3)); a = np.clip(a / np.percentile(a, 92), 0, 1); colour[Y:Y + h_, X:X + w] = np.dstack([(root * .5 + dye * .9) * (.92 + .25 * a[..., None]), a]); gx = np.gradient(a, axis=1) * 1.6; nz = 1 / np.sqrt(gx * gx + 1); detail[Y:Y + h_, X:X + w] = np.stack([-gx * nz * .5 + .5, np.full_like(gx, .5), np.full_like(gx, .55)], -1)
    X, Y, w, h_ = TILES["plain"]; colour[Y:Y + h_, X:X + w] = [1, 1, 1, 1]; detail[Y:Y + h_, X:X + w] = [.5, .5, .7]; return np.clip(colour, 0, 1), np.clip(detail, 0, 1)


def beard(p):
    """Millimetres inside the beard: jaw, chin, moustache and sideburns."""
    x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]; top = np.interp(z, [10, 22, 40, 62, 84, 100, 112], [1690, 1668, 1640, 1622, 1612, 1606, 1604]); jaw = np.minimum(top - y, y - np.interp(z, [-10, 20, 70, 95], [1585, 1572, 1548, 1552])); jaw = np.minimum(jaw, z - 4); lip = 9.5 - np.hypot((x - 12) / 1.85, (y - 1632 + np.maximum(0, x - 14) * .55)); lip = np.where(z > 78, lip, -9); mouth = 7.5 - np.hypot(x / 3.5, (y - 1612) * .92); mouth = np.where(z > 74, mouth, -9); soul = np.where((y > 1590) & (y < 1606), 9 - x * .8, -9); return np.maximum(np.maximum(np.minimum(jaw, -mouth), np.minimum(lip, -mouth + 1)), np.where(z > 80, soul, -9))


def save(sheets, path, quality, scale=.75, *extra):
    """Two by two sheets in one lossy WebP."""
    import os, subprocess
    W, H = (round(n * scale) for n in SHEET); mode = "RGBA" if sheets[0].shape[2] == 4 else "RGB"; whole = Image.new(mode, (W * 2, H * 2))
    for i, sheet in enumerate(sheets): im = Image.fromarray(np.round(sheet * 255).astype(np.uint8), mode); whole.paste(Image.merge(mode, [b.resize((W, H), Image.LANCZOS) for b in im.split()]), (i % 2 * W, i // 2 * H))
    whole.save(path + ".png"); subprocess.run(["cwebp", "-quiet", "-q", str(quality), "-m", "6", "-exact", *extra, path + ".png", "-o", path], check=True); os.remove(path + ".png")
