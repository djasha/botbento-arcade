"""Heads for the four operators: faces, eyes, lashes, brows, hair and beards.

Faces come from MakeHuman's CC0 base mesh, shaped with its CC0 feature targets.
Hair is original: ribbons are grown over the scalp and wear painted strands.

Head space, millimetres, is the bind pose of the operators: Y up, +Z forward,
the eyes at (0, 1688, 96)."""
import glob, json
from pathlib import Path
import numpy as np

unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
gauss = lambda x, at, w: np.exp(-((x - at) / w) ** 2)

# Amounts of the feature targets. A leading "*" applies one target to both sides.
# Atlas of one person, in pixels of the 2048 x 1536 master: x, y, width, height.
SHEET = (2048, 1536)
TILES = dict(face=(0, 0, 1280, 1280), neck=(0, 1280, 1280, 256), hair=(1280, 0, 768, 1024), lash=(1280, 1024, 768, 256), eye=(1280, 1280, 256, 256), stub=(1536, 1280, 256, 256), plain=(1792, 1280, 256, 256))
SKIN, EYE, LOCK, SHELL = 0., .33, .66, 1.  # Vertex alpha names the material.
CARDS = 6  # Strand cards side by side on the hair tile: 0-1 dense, 2-3 medium, 4-5 loose.
PEOPLE = [
    dict(name="Lina", sex="female", race=dict(caucasian=.78, african=.12, asian=.10), muscle=.2, skin="toigo_light_skin_female_freckles", shape={
        "head/head-oval": .60, "head/head-age-decr": .35, "head/head-fat-decr": .35, "head/head-scale-horiz-decr": .66, "head/head-invertedtriangular": .40, "forehead/forehead-scale-vert-decr": .20,
        "*eyes/eye-scale-incr": .48, "*eyes/eye-height2-incr": .10, "*eyes/eye-corner2-up": .30, "*eyes/eye-bag-decr": .5, "*eyes/eye-eyefold-angle-up": .15, "eyebrows/eyebrows-angle-up": .22, "eyebrows/eyebrows-trans-up": .30,
        "nose/nose-scale-horiz-decr": .34, "nose/nose-point-width-decr": .35, "nose/nose-volume-decr": .40, "nose/nose-nostrils-width-decr": .32, "nose/nose-hump-decr": .30, "nose/nose-point-up": .22, "nose/nose-scale-depth-decr": .16, "nose/nose-width2-decr": .2,
        "mouth/mouth-cupidsbow-incr": .30, "mouth/mouth-angles-up": .30, "mouth/mouth-upperlip-volume-incr": .16, "expression/units/caucasian/mouth-corner-puller": .26, "expression/units/caucasian/eye-left-slit": .26, "expression/units/caucasian/eye-right-slit": .26,
        "*cheek/cheek-bones-incr": .50, "*cheek/cheek-inner-decr": .10, "*cheek/cheek-volume-decr": .30, "*cheek/cheek-trans-up": .20, "chin/chin-width-decr": .34, "chin/chin-triangle": .22, "chin/chin-prominent-incr": .14, "chin/chin-bones-decr": .30, "neck/neck-scale-horiz-decr": .45}),
    dict(name="Dima", sex="female", race=dict(caucasian=.66, african=.26, asian=.08), muscle=.2, skin="toigo_light_skin_female_bronze", shape={
        "head/head-oval": .50, "head/head-age-decr": .30, "head/head-fat-decr": .28, "head/head-diamond": .20, "head/head-scale-horiz-decr": .52, "forehead/forehead-scale-vert-decr": .15,
        "*eyes/eye-scale-incr": .55, "*eyes/eye-height2-incr": .12, "*eyes/eye-corner2-up": .24, "*eyes/eye-bag-decr": .5, "eyebrows/eyebrows-angle-up": .28, "eyebrows/eyebrows-trans-up": .22,
        "nose/nose-scale-horiz-decr": .26, "nose/nose-point-width-decr": .28, "nose/nose-volume-decr": .32, "nose/nose-nostrils-width-decr": .28, "nose/nose-greek-incr": .12, "nose/nose-point-up": .08, "nose/nose-width2-decr": .2,
        "mouth/mouth-upperlip-volume-incr": .24, "mouth/mouth-lowerlip-volume-incr": .16, "mouth/mouth-cupidsbow-incr": .24, "mouth/mouth-angles-up": .30, "expression/units/caucasian/mouth-corner-puller": .20, "expression/units/caucasian/eye-left-slit": .24, "expression/units/caucasian/eye-right-slit": .24,
        "*cheek/cheek-bones-incr": .60, "*cheek/cheek-inner-decr": .22, "*cheek/cheek-volume-decr": .15, "chin/chin-width-decr": .24, "chin/chin-triangle": .12, "chin/chin-prominent-incr": .12, "chin/chin-bones-decr": .25, "neck/neck-scale-horiz-decr": .45}),
    dict(name="Nabil", sex="male", race=dict(caucasian=.82, african=.12, asian=.06), muscle=.8, skin="jartur69_middleage_slavic_male_with_genitals_and_beard", shape={
        "head/head-square": .22, "head/head-age-incr": .05, "*eyes/eye-bag-decr": .15, "*eyes/eye-height2-incr": .1, "nose/nose-hump-incr": .12, "nose/nose-scale-depth-incr": .1, "nose/nose-width2-decr": .1,
        "*cheek/cheek-bones-incr": .35, "chin/chin-width-incr": .22, "chin/chin-prominent-incr": .25, "chin/chin-jaw-drop-incr": .10, "eyebrows/eyebrows-trans-down": .15, "neck/neck-scale-horiz-incr": .20, "mouth/mouth-lowerlip-volume-incr": .1}),
    dict(name="Sami", sex="male", race=dict(caucasian=.70, african=.20, asian=.10), muscle=.4, skin="toigo_light_skin_male_bronze", shape={
        "head/head-oval": .25, "head/head-age-decr": .10, "head/head-fat-decr": .20, "*eyes/eye-height2-incr": .15, "*eyes/eye-bag-decr": .3, "nose/nose-scale-horiz-decr": .15, "nose/nose-point-width-decr": .15, "nose/nose-hump-incr": .05,
        "*cheek/cheek-bones-incr": .45, "*cheek/cheek-inner-decr": .2, "chin/chin-width-incr": .05, "chin/chin-prominent-incr": .18, "mouth/mouth-lowerlip-volume-incr": .2, "mouth/mouth-upperlip-volume-incr": .1}),
]


def read(source):
    """Base mesh as quads with texture corners, plus the rig joints."""
    V, VT, F, FT, group, balls = [], [], [], [], None, dict(l=set(), r=set())
    for row in open(source + "/base.obj"):
        s = row.split()
        if not s: continue
        if s[0] == "v": V.append([float(c) for c in s[1:4]])
        elif s[0] == "vt": VT.append([float(c) for c in s[1:3]])
        elif s[0] == "g": group = s[1]
        elif s[0] == "f" and group in ("helper-l-eye", "helper-r-eye"): balls[group[7]] |= {int(c.split("/")[0]) - 1 for c in s[1:]}
        elif s[0] == "f" and group == "body" and len(s) == 5: q = [c.split("/") for c in s[1:]]; F.append([int(c[0]) - 1 for c in q]); FT.append([int(c[1]) - 1 for c in q])
    rig = json.load(open(source + "/default.mhskel"))
    return dict(v=np.array(V), f=np.array(F), uv=np.array(VT)[np.array(FT)], rig=rig, eyes={k: np.array(sorted(b)) for k, b in balls.items()})


def target(path):
    text = path.read_text()
    if "CC0" not in text[:900]: raise ValueError(f"Expected CC0: {path}")
    rows = np.array([line.split() for line in text.splitlines() if line.strip() and line[0] != "#"], float).reshape(-1, 4); return rows[:, 0].astype(int), rows[:, 1:4]


def shape(base, targets, who):
    """Applies ancestry, build and features. Returns every vertex in head space and the map used."""
    root = Path(targets); v = base["v"].copy(); sex = who["sex"]
    todo = [(f"macrodetails/{race}-{sex}-young", k) for race, k in who["race"].items()] + [(f"macrodetails/universal-{sex}-young-averagemuscle-averageweight", 1 - who["muscle"]), (f"macrodetails/universal-{sex}-young-maxmuscle-averageweight", who["muscle"])]
    for name, k in who["shape"].items():
        if name[0] == "*": folder, part = name[1:].split("/"); todo += [(f"{folder}/{side}-{part}", k) for side in "lr"]
        else: todo.append((name, k))
    for name, k in todo: i, d = target(root / (name + ".target")); v[i] += k * d
    joint = lambda bone, end="head": v[base["rig"]["joints"][base["rig"]["bones"][bone][end]]].mean(0)
    eye = joint("eye.L") * [0, 1, 1]; place = lambda p: (p - eye) * [105, 102, 103] + [0, 1688, 96]
    return v, place, joint


def fit(folder, base_v):
    """Vertices, triangles and texture corners of a MakeHuman proxy on a shaped body."""
    path = next(folder.glob("*.mhclo")); text = path.read_text(); mesh = next(folder.glob("*.obj")).read_text()
    if "cc0" not in text[:900].lower().replace("-", "") or "agpl" in text[:900].lower(): raise ValueError(f"Expected CC0: {path}")
    VT, F, FT, count = [], [], [], 0
    for line in mesh.splitlines():
        s = line.split()
        if not s: continue
        if s[0] == "v": count += 1
        elif s[0] == "vt": VT.append([float(c) for c in s[1:3]])
        elif s[0] == "f": q = [c.split("/") for c in s[1:]]; [(F.append([int(q[k][0]) - 1 for k in t]), FT.append([int(q[k][1]) - 1 for k in t])) for t in [(0, i, i + 1) for i in range(1, len(q) - 1)]]
    rows = [r.split() for r in text.split("verts 0")[1].strip().splitlines()[:count]]; bind = np.array([[float(c) for c in r] if len(r) > 1 else [int(r[0]), 0, 0, 1, 0, 0, 0, 0, 0] for r in rows])
    scale = [[float(c) for c in text.split(axis + "_scale ")[1].splitlines()[0].split()] for axis in "xyz"]; size = [abs(base_v[int(a), j] - base_v[int(b), j]) / l for j, (a, b, l) in enumerate(scale)]
    return (base_v[bind[:, :3].astype(int)] * bind[:, 3:6, None]).sum(1) + bind[:, 6:9] * size, np.array(F), np.array(VT)[np.array(FT)]


def normals(v, tri):
    n = np.zeros_like(v); face = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]); [np.add.at(n, tri[:, k], face) for k in range(3)]; return unit(n)


def rays(n, count):
    """Cosine-weighted directions around each normal."""
    k = np.arange(count) + .5; z = np.sqrt(1 - k / count); t = k * 2.399963; h = np.stack([np.cos(t) * np.sqrt(1 - z * z), np.sin(t) * np.sqrt(1 - z * z), z], 1)
    a = unit(np.cross(n, np.where(np.abs(n[:, :1]) > .8, [[0, 1., 0]], [[1., 0, 0]]))); b = np.cross(n, a); return (h[None, :, :1] * a[:, None] + h[None, :, 1:2] * b[:, None] + h[None, :, 2:] * n[:, None]).reshape(-1, 3)


def lash_box(uv):
    """The used part of a lash texture, with a margin."""
    lo, hi = uv.reshape(-1, 2).min(0), uv.reshape(-1, 2).max(0); return np.maximum(lo - .01, 0), np.minimum(hi + .01, 1)


def occlusion(p, n, v, tri, reach=60, count=64):
    """Share of the sky each point sees within reach."""
    import trimesh
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    D = rays(n, count); O = np.repeat(p + n * .25, count, 0); loc, ray, _ = RayMeshIntersector(trimesh.Trimesh(v, tri, process=False)).intersects_location(O, D, multiple_hits=False)
    far = np.ones(len(O)); far[ray] = np.clip(np.linalg.norm(loc - O[ray], axis=1) / reach, 0, 1); return far.reshape(-1, count).mean(1)


def warp(uv):
    """Moves texture corners so the features get most of the texels and the scalp few."""
    d = (uv * 2048 - [1770, 2048 - 1057]); r = np.linalg.norm(d, axis=-1, keepdims=True); g = np.arcsinh(r / 230) / np.maximum(r, 1e-6); q = d * g; return np.stack([-q[..., 1], -q[..., 0]], -1)


def face(base, v, place, who):
    """The visible skin: head, ears and neck. Texture corners point into the atlas."""
    p = place(v); f, uv = base["f"], base["uv"]; keep = (p[f, 1].min(1) > 1462) & (np.hypot(p[f, 0], p[f, 2] + 22).max(1) < 175); f, uv = f[keep], uv[keep]
    mid = uv.mean(1); island = np.where((mid[:, 0] > .63) & (mid[:, 1] > .14), 0, np.where((mid[:, 1] > .79) & (mid[:, 0] > .2), 1, 2)); keep = island < 2
    # The neck ends inside the collar instead of spreading over the shoulders.
    c = p[f].mean(1); r = np.hypot(c[:, 0], (c[:, 2] + 28) * .92); keep &= (island == 0) | (r < np.interp(c[:, 1], [1462, 1495, 1530, 1560, 1580], [66, 62, 76, 110, 160]))
    f, uv, island = f[keep], uv[keep], island[keep]; tri = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]); corner = np.concatenate([uv[:, [0, 1, 2]], uv[:, [0, 2, 3]]]); island = np.concatenate([island, island])
    n = normals(p, tri); out = np.zeros_like(corner); w = warp(corner[island == 0]); lo, hi = w.reshape(-1, 2).min(0), w.reshape(-1, 2).max(0); x, y, W, H = TILES["face"]; out[island == 0] = (w - lo) / (hi - lo) * [W - 24, H - 24] + [x + 12, y + 12]
    w = corner[island == 1]; lo, hi = w.reshape(-1, 2).min(0), w.reshape(-1, 2).max(0); x, y, W, H = TILES["neck"]; w = (w - lo) / (hi - lo); out[island == 1] = np.stack([w[..., 0], 1 - w[..., 1]], -1) * [W - 24, H - 24] + [x + 12, y + 12]
    # Inner mouth, nostril ends and anything else no light reaches is dropped.
    centre = p[tri].mean(1); fn = unit(np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])); seen = occlusion(centre, fn, p, tri, 400, 48) > .015; tri, corner, out, island = tri[seen], corner[seen], out[seen], island[seen]
    used, back = np.unique(tri, return_inverse=True); return dict(v=p[used], n=n[used], tri=back.reshape(-1, 3), uv=out, skin=corner, island=island)


# Hair ----------------------------------------------------------------------
HAIRLINE = ([0, 12, 24, 36, 47, 57, 66, 74, 80, 88, 95, 102, 110, 120, 135, 155, 180], [1752, 1751, 1747, 1738, 1723, 1704, 1686, 1664, 1676, 1700, 1690, 1640, 1604, 1590, 1582, 1578, 1577])


def line(p):
    """Height above the hairline in millimetres. Positive on the scalp."""
    angle = np.degrees(np.arctan2(np.abs(p[..., 0]), p[..., 2] - 14)); return p[..., 1] - np.interp(angle, *HAIRLINE)


def flap(m):
    """Millimetres each point of the ears stands off the side of the skull. Negative elsewhere."""
    v = np.concatenate([m["v"], m["v"][m["tri"]].mean(1)]); back = v[(v[:, 2] > -52) & (v[:, 2] < -24)]; at = np.arange(1600, 1780, 8.); wide = np.array([np.abs(back[np.abs(back[:, 1] - y) < 9, 0]).max() for y in at]); over = np.abs(v[(np.abs(v[:, 1] - 1724) < 7) & (np.abs(v[:, 2] - 8) < 30), 0]).max(); return lambda p: np.where((p[..., 2] > -30) & (p[..., 2] < 40) & (p[..., 1] < 1716) & (p[..., 1] > 1634), np.abs(p[..., 0]) - np.maximum(np.interp(p[..., 1], at, wide) + 2, over - 4), -9.)


class Surface:
    """Nearest point on the head, its normal and the height above it."""
    def __init__(s, m, count=90000):
        from scipy.spatial import cKDTree
        a, b, c = (m["v"][m["tri"][:, k]] for k in range(3)); area = np.linalg.norm(np.cross(b - a, c - a), axis=1); rng = np.random.default_rng(3); t = rng.choice(len(a), count, p=area / area.sum()); u, w = rng.random((2, count, 1)); flip = u + w > 1; u, w = np.where(flip, 1 - u, u), np.where(flip, 1 - w, w); q = 1 - u - w
        s.p = a[t] * q + b[t] * u + c[t] * w; s.n = unit(sum(m["n"][m["tri"][t, k]] * x for k, x in enumerate((q, u, w)))); s.tree = cKDTree(s.p)
    def at(s, q): _, i = s.tree.query(q); return s.p[i], s.n[i], ((q - s.p[i]) * s.n[i]).sum(-1)
    def lift(s, q, h):
        """Pushes points out to at least h above the skin."""
        p, n, d = s.at(q); return q + n * np.maximum(0, h - d)[..., None], n


class Hair:
    """Collects ribbons. Each follows a path and wears one strand card."""
    def __init__(s, seed): s.v, s.n, s.uv, s.c, s.tri, s.count = [], [], [], [], [], 0; s.rng = np.random.default_rng(seed)
    def ribbon(s, path, out, width, card, tint=1., root=.0, tip=1., arch=.22, flip=None, wide=True):
        """path, out: K points and the direction each faces. width: K values. root, tip: part of the card used."""
        k = len(path); along = unit(np.gradient(path, axis=0)); side = unit(np.cross(along, out)); up = np.cross(side, along); width = np.broadcast_to(width, k)[:, None]; flip = s.rng.random() < .5 if flip is None else flip
        rows = [path - side * width / 2, path + up * width * arch, path + side * width / 2] if wide else [path - side * width / 2, path + side * width / 2]; m = len(rows); x, y, W, H = TILES["hair"]; w = W / CARDS; t = np.linspace(root, tip, k); tint = np.broadcast_to(np.asarray(tint, float).reshape(-1, 1), (k, 1))
        for j, row in enumerate(rows):
            e = j / (m - 1); s.v.append(row); s.n.append(unit(up + side * (e - .5) * 1.1)); e = 1 - e if flip else e; s.uv.append(np.stack([np.full(k, x + (card + .04 + .92 * e) * w), y + 6 + t * (H - 12)], 1)); s.c.append(np.repeat(tint, 3, 1))
        for j in range(m - 1):
            a = s.count + j * k + np.arange(k - 1); b = a + k; s.tri += [np.stack([a, b, a + 1], 1), np.stack([b, b + 1, a + 1], 1)]
        s.count += m * k
    def part(s, soft=None):
        v, n = np.concatenate(s.v), np.concatenate(s.n)
        if soft is not None: n = unit(n * .55 + soft(v) * .8)
        return dict(v=v, n=n, uv=np.concatenate(s.uv), c=np.concatenate(s.c), tri=np.concatenate(s.tri))


def spread(points, gap, rng):
    """Thins points to a minimum distance."""
    from scipy.spatial import cKDTree
    order = rng.permutation(len(points)); tree = cKDTree(points); free = np.ones(len(points), bool); keep = []
    for i in order:
        if free[i]: keep.append(i); free[tree.query_ball_point(points[i], gap)] = False
    return np.array(keep)


def roots(skin, rng, gap, lo=1.5, hi=400, near=None):
    """Points on the scalp between two heights above the hairline."""
    h = line(skin.p); ok = (h > lo) & (h < hi) & (skin.n[:, 1] > -.75) & ((np.abs(skin.p[:, 0]) < 71) | (skin.p[:, 1] > 1716)) & ~((np.abs(skin.p[:, 0]) > 55) & (skin.p[:, 1] < 1712) & (np.abs(skin.p[:, 2] - 18) < 33))
    if near is not None: ok &= near(skin.p)
    i = np.flatnonzero(ok); i = i[spread(skin.p[i], gap, rng)]; return skin.p[i], skin.n[i]


def resample(path, k, power=1.):
    d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]); t = np.linspace(0, 1, k) ** power * d[-1]; return np.stack([np.interp(t, d, path[:, j]) for j in range(3)], 1)


def fall(p, d, length, rng, skin, clear=5., step=7., pull=.16, wave=0., pitch=62., drag=None, floor=1470):
    """A lock under gravity that slides over the head. Returns the path and the way each point faces."""
    path, ways = [p.copy()], []; phase = rng.random() * 6.28; swing = unit(np.cross(d, [0, 1, 0])) if abs(d[1]) < .9 else np.array([1., 0, 0])
    for i in range(int(length / step)):
        s = i * step; d = unit(d + np.array([0, -1, 0]) * pull + (drag(p) if drag else 0)); q = p + d * step; q, n = skin.lift(q[None], clear + 2.5 * np.sin(s / 40 + phase)); q = q[0]
        ways.append(n[0]); d = unit(q - p); p = q; path.append(p.copy())
        if p[1] < floor: break
    path = np.array(path); ways.append(ways[-1]); ways = np.array(ways); s = np.arange(len(path)) * step; grow = smooth(20, 110, s)
    if wave: side = unit(np.cross(unit(np.gradient(path, axis=0)), ways)); path = path + side * (np.sin(s / pitch * 6.283 + phase) * wave * grow)[:, None] + ways * (np.cos(s / pitch * 6.283 + phase) * wave * .55 * grow)[:, None]
    return path, ways


def gather(p, knot, skin, rng, step=6., rise=(2.2, 8.)):
    """A lock combed back over the head into a tie."""
    start = np.linalg.norm(knot - p); path, ways = [p.copy()], []
    for _ in range(90):
        far = np.linalg.norm(knot - p)
        if far < 13: break
        a, n, h = skin.at(p[None]); n = n[0]; to = unit(knot - p); d = unit(to - n * min(0, to @ n) * 1.02 - n * max(0, to @ n) * .25); q = p + d * step; t = 1 - far / start; high = rise[0] + (rise[1] - rise[0]) * np.clip(t * 1.4, 0, 1)
        q, n = skin.lift(q[None], high); q = q[0]; ways.append(n[0]); p = q; path.append(p.copy())
    ways.append(ways[-1]); return np.array(path), np.array(ways)


def ponytail(m, who, far=False):
    """Hair combed back into a high ponytail, with loose strands round the face."""
    h = Hair(11); rng = h.rng; skin = Surface(m); knot = np.array([0, 1752., -88.]); back = np.array([0, 1705., -10.])
    # Two passes over the scalp. The first closes it, the second gives it relief.
    for layer, gap, width, lo in ([(0, 27, 34, 2)] if far else [(0, 17, 21, 1.5), (1, 19, 15, 3)]):
        p, n = roots(skin, rng, gap, lo)
        for a, b in zip(p, n):
            path, ways = gather(a + b * 1.2, knot + rng.normal(size=3) * 3, skin, rng, rise=(1.6 + layer * 1.3, 6. + layer * 2.5))
            if len(path) < 4: continue
            k = 5 if far else 7; t = np.linspace(0, 1, k); w = width * (1 - .62 * t) * rng.uniform(.85, 1.15); front = line(a) < 12
            h.ribbon(resample(path, k), resample(ways, k), w, [0, 1, 2][rng.integers(2 + layer)], .72 + .20 * layer + .10 * np.minimum(1, t * 3), root=.0 if front else .06, tip=.72, arch=.14, wide=not far and layer == 0)
    # The first rows at the hairline are finer, so the edge breaks into single hairs.
    if not far:
        p, n = roots(skin, rng, 6.5, -2.5, 6, lambda q: q[:, 2] > -8)
        for a, b in zip(p, n):
            path, ways = gather(a + b * .6, knot, skin, rng, rise=(1.4, 7)); path, ways = path[:9], ways[:9]; h.ribbon(resample(path, 4), resample(ways, 4), np.linspace(9, 13, 4), rng.integers(3, 6), .9, root=0, tip=.5, arch=.1, wide=False)
    # The tail: a bundle that leaves the tie upwards and falls behind the neck.
    count = 9 if far else 30
    for i in range(count):
        r = np.sqrt((i + .5) / count); a = i * 2.39996; ring = np.array([np.cos(a), np.sin(a), 0]) * r; d = unit(np.array([0, .42, -1.]) + ring * [.55, .5, 0] * 1.1); start = knot + ring * [9, 9, 0] + [0, 0, -5]; length = rng.uniform(205, 250) * (1 - .12 * r)
        path, ways = fall(start, d, length, rng, skin, clear=9, pull=.17 + .03 * rng.random(), wave=3.5 + 2 * rng.random(), pitch=95, floor=1525); ways = unit(path - [0, 0, 0] - np.stack([path[:, 0] * 0, path[:, 1], np.interp(np.arange(len(path)), [0, len(path)], [-60, -60])], 1) + ring * 60)
        k = 6 if far else 9; t = np.linspace(0, 1, k); h.ribbon(resample(path, k), resample(ways, k), (30 if far else 21) * np.interp(t, [0, .18, .6, 1], [.45, .95, 1, .55]), [0, 1, 2, 3][rng.integers(4)] if r > .6 else rng.integers(2), .62 + .42 * r, root=.03, tip=1, arch=.16, wide=not far)
    # Face-framing strands and a few hairs that escaped the brush.
    if not far:
        for s in (-1, 1):
            for x, length, w, card in [(33, 150, 8, 3), (38, 128, 6, 4), (44, 142, 7, 3), (52, 112, 6, 4)]:
                near = np.array([s * x, np.interp(np.degrees(np.arctan2(x, 80)), *HAIRLINE) + 3, 88 - x * .55]); a, n, _ = skin.at(near[None]); path, ways = fall(a[0] + n[0] * 2, unit(np.array([s * .62, -.35, .45])), length, rng, skin, clear=3.5, pull=.42, wave=2.6, pitch=85, drag=lambda q: np.array([-s * .22 * smooth(66, 80, abs(q[0])), 0, 0]))
                k = 11; t = np.linspace(0, 1, k); h.ribbon(resample(path, k), resample(ways, k), w * np.interp(t, [0, .3, 1], [.9, 1.15, .35]), card, .95, root=.05, tip=1, arch=.12, wide=False)
        p, n = roots(skin, rng, 34, 6)
        for a, b in zip(p, n): path, ways = gather(a + b * 2, knot + rng.normal(size=3) * 9, skin, rng, rise=(4, 12)); path = path[:14]; h.ribbon(resample(path, 6), resample(ways[:14], 6), 12, 5, 1.05, root=.1, tip=.9, arch=.05, wide=False)
    return h.part(lambda v: unit((v - back) * [1, .9, .8])), knot


def drape(p, skin, rng, clear, floor, wave, step=6.):
    """A lock that lies on the skull to the level of the ears, then hangs with a wave."""
    side = np.sign(p[0]) or 1; path, ways = [p.copy()], []; phase = rng.random() * 6.28; d = np.array([side, .1, -.2])
    for i in range(70):
        top = smooth(1700, 1782, p[1]); near = smooth(1612, 1652, p[1]); front = smooth(20, 85, p[2]) * smooth(1690, 1745, p[1])
        want = np.array([side * (.95 * top + .10), -.18 - 1.1 * (1 - top), -.30 * top - .95 * front]); _, n, h = skin.at(p[None]); n = n[0]; want = want - n * (want @ n) * near; d = unit(d * .45 + unit(want) * .55); q = p + d * step
        a, n, h = skin.at(q[None]); a, n, h = a[0], n[0], h[0]; high = clear * (1 + .25 * np.sin(i * .5 + phase)); q = q + n * ((high - h) * near * .8 if h > high else high - h); ways.append(n * near + unit(np.array([q[0], 0, q[2] + 12])) * (1 - near)); d = unit(q - p); p = q; path.append(p.copy())
        if p[1] < floor: break
    ways.append(ways[-1]); path, ways = np.array(path), unit(np.array(ways)); s = np.arange(len(path)) * step; grow = smooth(1700, 1590, path[:, 1]); sidew = unit(np.cross(unit(np.gradient(path, axis=0)), ways)); turn = s / 84 * 6.283 + phase
    return path + (sidew * np.sin(turn)[:, None] * wave + ways * np.cos(turn)[:, None] * wave * .6) * grow[:, None], ways


def loose(m, who, far=False):
    """Centre-parted waves to the collarbone."""
    h = Hair(23); rng = h.rng; skin = Surface(m); centre = np.array([0, 1690., -4.])
    def lock(a, clear, width, card, k, depth, floor=1538, wave=4., wide=True):
        path, ways = drape(a, skin, rng, clear, floor + rng.uniform(-12, 14), wave)
        if len(path) < 6: return
        t = np.linspace(0, 1, k); h.ribbon(resample(path, k), resample(ways, k), width * np.interp(t, [0, .2, .7, 1], [.7, 1.05, 1.1, .55]) * rng.uniform(.88, 1.12), card, depth * (.70 + .30 * np.minimum(1, t * 3)), root=0, tip=1, arch=.15, wide=wide)
    for gap, width, clear, depth, cards, wide in ([(30, 42, 8, .9, (0, 2), True)] if far else [(20, 29, 2.5, .62, (0, 2), False), (22, 25, 5.5, .88, (0, 3), True), (32, 16, 7.5, 1., (2, 5), False)]):
        p, n = roots(skin, rng, gap, 2.5)
        for a, b in zip(p, n):
            if line(a) < 22 and a[2] > 12: continue  # Locks from the parting cover the front.
            if abs(a[0]) < 4: a = a + [np.copysign(4., rng.normal()), 0, 0]
            lock(a + b * 1.2, clear, width, rng.integers(*cards), 6 if far else 9, depth, wide=wide)
    if not far:
        # The parting: closely set roots on both sides.
        front = skin.p[(np.abs(skin.p[:, 0]) < 3) & (np.abs(line(skin.p)) < 2) & (skin.p[:, 2] > 40)].mean(0); arc = [front + [0, 1, 0]]
        while arc[-1][2] > -58: a, n, _ = skin.at((arc[-1] + unit(np.cross([1, 0, 0], skin.at(arc[-1][None])[1][0])) * -6.5)[None]); arc.append(a[0] * [0, 1, 1])
        for j, q in enumerate(arc):
            for s in (-1, 1): a, n, _ = skin.at((q + [s * 1.6, 0, 0])[None]); lock(a[0] + n[0] * .6, 3.2 + 1.8 * (j % 3), 21 if j % 3 else 15, (j + (s > 0)) % 4, 12, .84 + .07 * (j % 3))
        # Locks that frame the face, longer towards the front.
        for s in (-1, 1):
            for j, (x, w, card) in enumerate([(2, 15, 1), (3, 13, 2), (5, 9, 4), (4, 8, 5)]):
                y = np.interp(np.degrees(np.arctan2(x, 82)), *HAIRLINE) + 2.5; a, n, _ = skin.at(np.array([[s * x, y - j, 100 - x * .4]])); lock(a[0] + n[0] * .8, 5.5 + 1.5 * j, w, card, 12, .96, floor=1530, wave=5, wide=j < 3)
    return h.part(lambda v: unit((v - centre) * [1, .35, 1])), None


def shells(m, inside, heights, pitch):
    """Short hair and beards: copies of the skin that carry cut stubble. inside > 0 is covered."""
    keep = inside[m["tri"]].min(1) > 0; tri = m["tri"][keep]; used, back = np.unique(tri, return_inverse=True); back = back.reshape(-1, 3); v, n = m["v"][used], m["n"][used]; edge = smooth(0, 9, inside[used]); x, y, W, H = TILES["stub"]; out = []
    # Stubble is laid on by the dominant axis, in tiles that stay inside the atlas.
    corner = m["uv"][keep]; q = v[back]; flat = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]); ax = np.abs(flat).argmax(1); two = np.stack([np.take_along_axis(q, np.array([[2, 0, 0]])[:, ax].T[:, None], 2)[..., 0], np.take_along_axis(q, np.array([[1, 2, 1]])[:, ax].T[:, None], 2)[..., 0]], -1) / pitch
    two = two - np.floor(two.min(1, keepdims=True)); two = np.clip(two, 0, 1.6) / 1.6; uv = two * [W - 8, H - 8] + [x + 4, y + 4]
    for j, h in enumerate(heights): out.append(dict(v=v + n * (h * (.35 + .65 * edge))[:, None], n=n, tri=back, corner=uv, c=np.full((len(v), 3), .55 + .45 * (j + 1) / len(heights)) * (.85 + .3 * np.random.default_rng(j).random((len(v), 1))), cut=j / max(1, len(heights) - 1) if len(heights) > 1 else .3))
    return out


def eyes(base_v, place, m, sheet, far=False):
    """Two eyeballs: a front cap with a raised cornea, shaded by the lids."""
    out = []
    for s, group in ((1, sheet["l"]), (-1, sheet["r"])):
        p = place(base_v[group]); c = (p.max(0) + p.min(0)) / 2; r = (p.max(0) - p.min(0))[:2].mean() / 2; steps = [0, 17, 29, 60, 98] if far else [0, 9, 17, 23, 29, 38, 50, 65, 82, 98]; rings, seg = len(steps) - 1, 8 if far else 22; ang = np.radians(np.array(steps)); a = np.arange(seg) / seg * 2 * np.pi
        aim = unit(np.array([-s * .045, -.012, 1.])); turn = np.stack([unit(np.cross([0, 1, 0], aim)), unit(np.cross(aim, np.cross([0, 1, 0], aim))), aim]); q = np.array([[np.sin(t) * np.cos(b), np.sin(t) * np.sin(b), np.cos(t)] for t in ang for b in a]) @ turn; bulge = 1 + .055 * np.repeat(smooth(26, 8, np.degrees(ang)), seg); v = c + q * r * bulge[:, None]; tri = [[i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + j] for i in range(rings) for j in range(seg)] + [[i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j] for i in range(rings) for j in range(seg)]
        tri = np.array(tri); tri = tri[:, [0, 2, 1]] if np.cross(v[tri[60, 1]] - v[tri[60, 0]], v[tri[60, 2]] - v[tri[60, 0]]) @ q[tri[60, 0]] < 0 else tri; x, y, W, H = TILES["eye"]; polar = np.repeat(np.degrees(ang), seg) / 98; uv = np.stack([np.cos(np.tile(a, rings + 1)) * polar, -np.sin(np.tile(a, rings + 1)) * polar], 1) * .5 + .5
        n = unit(q); shade = occlusion(v, n, m["v"], m["tri"], 16, 64); shade = np.clip(shade * 1.35, .12, 1) * np.clip(1 - .5 * smooth(.05, .55, q[:, 1]), 0, 1); out.append(dict(v=v, n=n, tri=tri, uv=uv * [W - 8, H - 8] + [x + 4, y + 4], c=np.repeat(shade[:, None], 3, 1) * [1, .97, .95]))
    return out


# Assembly --------------------------------------------------------------------
BONES = dict(spine_03=[0, 1.282, -.013], neck_01=[0, 1.452, -.051], head=[0, 1.568, .011])
STYLES = [ponytail, loose, None, None]


def corners(part, kind):
    """One row per triangle corner: position, normal, atlas pixel, tint, material."""
    t = part["tri"]; uv = part["corner"] if "corner" in part else part["uv"] if part["uv"].ndim == 3 else part["uv"][t]; c = part["c"][t] if "c" in part else np.ones((*t.shape, 3)); return np.concatenate([part["v"][t], part["n"][t], uv, c, np.full((*t.shape, 1), kind)], -1).reshape(-1, 12)


def tie(knot):
    """The band round a ponytail."""
    a, b = np.meshgrid(np.linspace(0, 2 * np.pi, 15), np.linspace(0, 2 * np.pi, 7), indexing="ij"); n = np.stack([np.cos(b) * np.cos(a), np.cos(b) * np.sin(a), np.sin(b)], -1).reshape(-1, 3); q = np.stack([10.5 * np.cos(a), 10.5 * np.sin(a), a * 0], -1).reshape(-1, 3) + n * [3.4, 3.4, 5]
    t = np.radians(-22); R = np.array([[1, 0, 0], [0, np.cos(t), -np.sin(t)], [0, np.sin(t), np.cos(t)]]); k = (np.arange(14)[:, None] * 7 + np.arange(6)).ravel(); x, y, W, H = TILES["plain"]
    return dict(v=q @ R.T + knot + [0, 0, -3], n=n @ R.T, tri=np.concatenate([np.stack([k, k + 7, k + 1], 1), np.stack([k + 1, k + 7, k + 8], 1)]), uv=np.full((len(q), 2), [x + W / 2, y + H / 2]), c=np.full((len(q), 3), [.30, .05, .07]))


def assemble(i, base, targets, packs):
    """Everything on one neck. Returns the skin (for painting) and its near corners."""
    from head_paint import TONES, beard
    who = PEOPLE[i]; v, place, _ = shape(base, targets, who); skin = face(base, v, place, who); skin["body"] = v, place; sys_ = Path(packs) / "makehuman_system_assets"; parts = [corners(skin, SKIN)] + [corners(e, EYE) for e in eyes(v, place, skin, base["eyes"])]
    q, tri, uv = fit(sys_ / f"eyelashes/eyelashes{TONES[i]['lash']:02d}", v); q = place(q); above = q[tri].mean(1)[:, 1] > np.median(q[:, 1]); tri, uv = tri[above], uv[above]; x, y, W, H = TILES["lash"]; lo, hi = lash_box(uv); skin["lash"] = lo, hi
    parts.append(corners(dict(v=q, n=np.tile(unit(np.array([0, 1., 1.])), (len(q), 1)), tri=tri, uv=((uv - lo) / (hi - lo) * [1, -1] + [0, 1]) * [W, H] + [x, y]), LOCK)); q, tri, uv = fit(sys_ / f"eyebrows/eyebrow{TONES[i]['brow']:03d}", v); skin["brow"] = place(q), tri, uv
    if STYLES[i]:
        h, knot = STYLES[i](skin, who); parts.append(corners(h, LOCK))
        if knot is not None: parts.append(corners(tie(knot), SKIN))
    else:
        ear = flap(skin)(skin["v"])
        for s in shells(skin, np.where(ear > 0, -9, line(skin["v"])), [.9, 2.0], 17.): parts.append(corners(s, SHELL))
        if i == 2:
            for s in shells(skin, np.where(ear > -3, -9, beard(skin["v"])), [1.0, 2.4, 3.8], 19.): parts.append(corners(s, SHELL))
    print(who["name"], "triangles:", [len(q) // 3 for q in parts]); return skin, np.concatenate(parts)


def distant(i, base, skin, work, count=760):
    """The same head for the far body: simplified skin, plain eyes and a few broad locks."""
    import os, subprocess
    flat = np.concatenate([skin["v"][skin["tri"]], skin["n"][skin["tri"]], skin["uv"]], -1).reshape(-1, 8); _, first, back = np.unique(np.round(flat * [50, 50, 50, 0, 0, 0, 8, 8]).astype(np.int64), axis=0, return_index=True, return_inverse=True); rows = flat[first]; box = np.abs(rows[:, 0]) < 52
    job, done = work + "/simplify.json", work + "/simplified.json"; json.dump(dict(position=np.round(rows[:, :3], 3).ravel().tolist(), attribute=np.round(np.concatenate([rows[:, 3:6], rows[:, 6:8] / 1280], 1), 4).ravel().tolist(), weights=[6, 6, 6, 40, 40], index=np.asarray(back).reshape(-1).tolist(), triangles=count), open(job, "w")); subprocess.run(["node", os.path.dirname(os.path.abspath(__file__)) + "/simplify.mjs", job, done], check=True)
    keep = np.array(json.load(open(done))["index"]); one = np.ones((len(keep), 3)); parts = [np.concatenate([rows[keep], one, np.full((len(keep), 1), SKIN)], 1)] + [corners(e, EYE) for e in eyes(*skin["body"], skin, base["eyes"], True)]
    if STYLES[i]: parts.append(corners(STYLES[i](skin, PEOPLE[i], far=True)[0], LOCK))
    print(PEOPLE[i]["name"], "far:", [len(q) // 3 for q in parts]); return np.concatenate(parts)


def weights(p, kind):
    """Head, neck and, for long hair, the upper back."""
    w = np.zeros((len(p), 3)); w[:, 2] = np.clip((p[:, 1] - 1485) / 95, 0, 1); w[:, 1] = 1 - w[:, 2]; long = np.abs(kind - LOCK) < .1; back = smooth(1600, 1490, p[:, 1]) * .55 * long; w[long, 2] = 1 - back[long]; w[long, 1] = 0; w[:, 0] = back; return w


def write(path, heads, colour, detail):
    """heads: name -> corner rows. The four sheets sit two by two in one atlas, and one skin serves every head."""
    import glb
    W = glb.Writer(); names = list(BONES); at = np.array(list(BONES.values())); nodes = [W.empty(b, at[k]) for k, b in enumerate(names)]; inverse = np.tile(np.eye(4), (3, 1, 1)); inverse[:, :3, 3] = -at; W.j["skins"] = [dict(joints=nodes, inverseBindMatrices=W.accessor(inverse.transpose(0, 2, 1).reshape(-1, 16).astype(np.float32), "MAT4", 5126, target=None))]; mat = W.material("heads", colour, detail, rough=1)
    for name, rows in heads.items():
        i = int(name[4]); p, n, uv, c, kind = rows[:, :3], rows[:, 3:6], (rows[:, 6:8] / SHEET + [i % 2, i // 2]) / 2, rows[:, 8:11], rows[:, 11]; q = np.round(weights(p, kind) * 255).astype(int); q[:, 2] += 255 - q.sum(1); joints = np.argsort(-q, axis=1, kind="stable"); q = np.take_along_axis(q, joints, 1); q[:, 2] = 0; q[:, 0] += 255 - q.sum(1)
        flat = np.concatenate([np.round(p * 20), np.round(n * 127), np.round(uv * 65535), np.round(np.clip(c, 0, 1) * 255), np.round(kind[:, None] * 255), q, joints], 1).astype(np.int64); _, first, back = np.unique(flat, axis=0, return_index=True, return_inverse=True); index = np.asarray(back).reshape(-1, 3); index = index[(index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 0] != index[:, 2])]
        joints = np.where(q > 0, joints, 0)[first]; pad = lambda a: np.concatenate([a, np.zeros((len(a), 1), int)], 1).astype(np.uint8)
        a = dict(POSITION=W.accessor((p[first] * .001).astype(np.float32), "VEC3", 5126, bounds=True), NORMAL=W.accessor(np.round(n[first] * 127).astype(np.int8), "VEC3", 5120, True), TEXCOORD_0=W.accessor(np.round(np.clip(uv[first], 0, 1) * 65535).astype(np.uint16), "VEC2", 5123, True), COLOR_0=W.accessor(flat[first, 8:12].astype(np.uint8), "VEC4", 5121, True), JOINTS_0=W.accessor(pad(joints), "VEC4", 5121), WEIGHTS_0=W.accessor(pad(q[first]), "VEC4", 5121, True))
        W.j["meshes"].append(dict(name=name, primitives=[dict(attributes=a, indices=W.accessor(index.astype(np.uint16).ravel(), "SCALAR", 5123, target=34963), material=mat)])); W.j["nodes"].append(dict(name=name, mesh=len(W.j["meshes"]) - 1, skin=0)); W.j["scenes"][0]["nodes"].append(len(W.j["nodes"]) - 1); print("HEAD", name, len(index), "triangles", len(first), "vertices")
    W.save(path)
