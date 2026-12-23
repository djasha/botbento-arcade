"""Anatomical hand and forearm for the first-person view.

The surface, joints and skin weights come from MakeHuman's CC0 base mesh. The
glove, its armour, the sleeve and the wristwear are shells cut from and offset
over that surface, so everything bends with the same bones. One left arm is
built; the right arm is its mirror image.

Hand space, metres: the wrist joint is the origin, X runs along the metacarpals,
Y points to the thumb side and Z out of the palm."""
import json
import numpy as np

BONES = ["fore", "wrist", "ring0", "pinky0", "thumb1", "thumb2", "thumb3", "index1", "index2", "index3", "middle1", "middle2", "middle3", "ring1", "ring2", "ring3", "pinky1", "pinky2", "pinky3"]
PARENT = [-1, -1, 1, 1, 1, 4, 5, 1, 7, 8, 1, 10, 11, 2, 13, 14, 3, 16, 17]
SOURCE = ["lowerarm02", "wrist", "metacarpal3", "metacarpal4"] + [f"finger{f}-{k}" for f in range(1, 6) for k in (1, 2, 3)]
FINGERS = dict(thumb=(4, 5, 6), index=(7, 8, 9), middle=(10, 11, 12), ring=(13, 14, 15), pinky=(16, 17, 18))
SLEEVE = .755  # Top of the sleeve strip in the atlas.
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def read(source):
    """Left hand and forearm of the base mesh, moved into hand space."""
    V, VT, F, FT, group = [], [], [], [], None
    for line in open(source + "/base.obj"):
        s = line.split()
        if not s: continue
        if s[0] == "v": V.append([float(c) for c in s[1:4]])
        elif s[0] == "vt": VT.append([float(c) for c in s[1:3]])
        elif s[0] == "g": group = s[1]
        elif s[0] == "f" and group == "body" and len(s) == 5: q = [c.split("/") for c in s[1:]]; F.append([int(c[0]) - 1 for c in q]); FT.append([int(c[1]) - 1 for c in q])
    V, VT, F, FT = np.array(V), np.array(VT), np.array(F), np.array(FT)
    rig = json.load(open(source + "/default.mhskel")); weights = json.load(open(source + "/default_weights.mhw"))["weights"]
    raw = V; joint = lambda name: raw[rig["joints"][name]].mean(0)
    head = lambda b: joint(rig["bones"][b + ".L"]["head"]); tail = lambda b: joint(rig["bones"][b + ".L"]["tail"])
    W = np.zeros((len(V), len(BONES))); total = np.zeros(len(V))
    where = {b: i for i, b in enumerate(SOURCE)} | dict(lowerarm01=0, metacarpal1=1, metacarpal2=1)
    for bone, pairs in weights.items():
        i, x = np.array([p[0] for p in pairs], int), np.array([p[1] for p in pairs]); total[i] += x
        if bone.endswith(".L") and bone[:-2] in where: W[i, where[bone[:-2]]] += x
    ours = W.sum(1) > .5 * np.maximum(total, 1e-9)
    wrist = head("wrist"); x = unit(head("finger3-1") - wrist); y = head("finger2-1") - head("finger5-1"); y = unit(y - x * (y @ x)); M = np.stack([x, y, np.cross(x, y)])
    V = (V - wrist) @ M.T * .1; at = lambda p: (p - wrist) @ M.T * .1
    heads = np.array([at(head(b)) for b in SOURCE]); heads[0] = 0; tails = np.array([at(tail(b)) for b in SOURCE]); elbow = at(head("lowerarm01"))
    keep = ours[F].all(1) & (V[F].mean(1)[:, 0] > -.165); F, FT = F[keep], FT[keep]
    ids, F = np.unique(F, return_inverse=True); W = W[ids] / np.maximum(W[ids].sum(1, keepdims=True), 1e-9)
    return dict(v=V[ids], f=F.reshape(-1, 4), w=W, uv=VT[FT], heads=heads, tails=tails, elbow=elbow)


def subdivide(m):
    """One Catmull-Clark step. Weights and texture coordinates interpolate linearly."""
    v, f, w, uv = m["v"], m["f"], m["w"], m["uv"]; n = len(v)
    pairs = np.sort(np.stack([f, np.roll(f, -1, 1)], 2).reshape(-1, 2), 1); edge, inv, count = np.unique(pairs, axis=0, return_inverse=True, return_counts=True); inv = inv.reshape(-1, 4)
    centre = v[f].mean(1); mid = v[edge].mean(1); acc = np.zeros((len(edge), 3)); np.add.at(acc, inv.ravel(), np.repeat(centre, 4, 0))
    inside = count == 2; ev = np.where(inside[:, None], (mid * 2 + acc) / 4, mid)
    valence = np.bincount(f.ravel(), minlength=n)[:, None]; F = np.zeros_like(v); np.add.at(F, f.ravel(), np.repeat(centre, 4, 0)); R = np.zeros_like(v); np.add.at(R, edge.ravel(), np.repeat(mid, 2, 0)); degree = np.bincount(edge.ravel(), minlength=n)[:, None]
    pv = (F / valence + 2 * R / degree + (valence - 3) * v) / valence; rim = np.zeros(n, bool); rim[edge[~inside].ravel()] = True; pv[rim] = v[rim]
    c, e = n + np.arange(len(f)), n + len(f) + inv; quads = np.stack([np.stack([f[:, k], e[:, k], c, e[:, k - 1]], 1) for k in range(4)], 1).reshape(-1, 4)
    um = (uv + np.roll(uv, -1, 1)) / 2; uc = uv.mean(1); fine = np.stack([np.stack([uv[:, k], um[:, k], uc, um[:, k - 1]], 1) for k in range(4)], 1).reshape(-1, 4, 2)
    return {**m, "v": np.concatenate([pv, centre, ev]), "f": quads, "w": np.concatenate([w, w[f].mean(1), w[edge].mean(1)]), "uv": fine}


def palmar(m):
    """Unit vector out of the palm side at every vertex. The thumb faces its own way."""
    w, heads, tails = m["w"], m["heads"], m["tails"]; P = np.tile([0., 0, 1], (len(BONES), 1))
    for name, bones in FINGERS.items():
        a, b, c = heads[bones[0]], heads[bones[1]], heads[bones[2]]; axis = unit(np.cross(b - a, c - b)) if name == "thumb" else None
        for k in bones: d = unit(tails[k] - heads[k]); P[k] = unit(np.cross(axis if axis is not None else unit(np.cross(d, [0, 0, 1.])), d))
    return unit(w @ P)


def unwrap(m, reach=-.088, size=1024, gap=8):
    """Two conformal charts, back and palm, joined by a seam along the sides of the fingers.
    The base mesh's own coordinates stay as skin, to sample the skin photograph."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.linalg import lsqr, splu
    from scipy.sparse.csgraph import connected_components
    f, uv, v = m["f"], m["uv"], m["v"]; quads = v[f][:, :, 0].min(1) > reach; f, uv = f[quads], uv[quads]; full = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]); facing = (normals(v, full) * palmar(m)).sum(1)
    side = facing[f].mean(1) > .04; pairs = np.sort(np.stack([f, np.roll(f, -1, 1)], 2).reshape(-1, 2), 1); _, inv = np.unique(pairs, axis=0, return_inverse=True); inv = np.asarray(inv).reshape(-1, 4); order = np.argsort(inv.ravel(), kind="stable"); s = inv.ravel()[order]; same = s[1:] == s[:-1]; A, B = order[:-1][same] // 4, order[1:][same] // 4
    for _ in range(6): vote = np.bincount(A, side[B] * 2. - 1, len(f)) + np.bincount(B, side[A] * 2. - 1, len(f)); side = np.where(np.abs(vote) >= 3, vote > 0, side)
    for _ in range(3):
        # Loose patches join the chart around them.
        link = side[A] == side[B]; n, label = connected_components(coo_matrix((np.ones(link.sum()), (A[link], B[link])), (len(f),) * 2), directed=False); count = np.bincount(label, minlength=n); big = [np.flatnonzero(side == k)[np.argmax(count[label[side == k]])] for k in (0, 1)]; loose = ~np.isin(label, label[big]); side = np.where(loose, ~side, side)
    tri, skin, out, x0, top = [], [], [], gap, 0; charts = []
    for k in (0, 1):
        q = f[side == k]; ids, idx = np.unique(q, return_inverse=True); idx = np.asarray(idx).reshape(-1, 4); t = np.concatenate([idx[:, [0, 1, 2]], idx[:, [0, 2, 3]]]); P = v[ids][t]
        # Least-squares conformal map in each triangle's own plane.
        e1, e2 = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]; l = np.linalg.norm(e1, axis=1); ux = e1 / l[:, None]; nx = np.cross(e1, e2); area = np.linalg.norm(nx, axis=1); uy = np.cross(nx / area[:, None], ux); x2, y2 = (e2 * ux).sum(1), (e2 * uy).sum(1); r = 1 / np.sqrt(area)
        wr = np.stack([x2 - l, -x2, l], 1) * r[:, None]; wi = np.stack([y2, -y2, 0 * y2], 1) * r[:, None]; n, T = len(ids), len(t); row = np.repeat(np.arange(T), 3); col = t.ravel()
        M = coo_matrix((np.concatenate([wr.ravel(), -wi.ravel(), wi.ravel(), wr.ravel()]), (np.concatenate([row, row, row + T, row + T]), np.concatenate([col, col + n, col, col + n]))), (2 * T, 2 * n)).tocsc()
        pin = [int(np.argmin(v[ids][:, 0])), int(np.argmax(v[ids][:, 0]))]; fixed = np.array([pin[0], pin[1], pin[0] + n, pin[1] + n]); val = np.array([0, np.linalg.norm(v[ids][pin[1]] - v[ids][pin[0]]), 0, 0]); free = np.setdiff1d(np.arange(2 * n), fixed); z = np.zeros(2 * n); z[fixed] = val; z[free] = lsqr(M[:, free], -M[:, fixed] @ val, atol=1e-12, btol=1e-12, iter_lim=20000)[0]; c = np.stack([z[:n], z[n:]], 1)
        # As-rigid-as-possible relaxation evens out the scale between palm and fingertips.
        flat = np.stack([np.zeros((T, 2)), np.stack([l, 0 * l], 1), np.stack([x2, y2], 1)], 1); E = flat[:, [1, 2, 0]] - flat[:, [2, 0, 1]]; cot = -(E[:, [1, 2, 0]] * E[:, [2, 0, 1]]).sum(2) / area[:, None]; cot = np.maximum(cot, .02); i, j = t[:, [1, 2, 0]], t[:, [2, 0, 1]]
        L = coo_matrix((np.concatenate([cot.ravel(), cot.ravel(), -cot.ravel(), -cot.ravel()]), (np.concatenate([i.ravel(), j.ravel(), i.ravel(), j.ravel()]), np.concatenate([i.ravel(), j.ravel(), j.ravel(), i.ravel()]))), (n, n)).tolil(); L[0, 0] += 1; solve = splu(L.tocsc())
        for _ in range(60):
            J = np.einsum("tk,tka,tkb->tab", cot, c[i] - c[j], E); U, _, Vt = np.linalg.svd(J); turn = U @ np.stack([np.stack([np.ones(T), np.zeros(T)], 1), np.stack([np.zeros(T), np.sign(np.linalg.det(U @ Vt))], 1)], 1) @ Vt; g = cot[:, :, None] * np.einsum("tab,tkb->tka", turn, E); b = np.zeros((n, 2)); np.add.at(b, i.ravel(), g.reshape(-1, 2)); np.add.at(b, j.ravel(), -g.reshape(-1, 2)); c = solve.solve(b)
        c = c[:, ::-1] * (1 if k else -1); charts.append((q, c - c.min(0), idx, uv[side == k])); print("CHART", "palm" if k else "back", len(q), np.round(c.max(0) - c.min(0), 3))
    wide = sum(c.max(0)[0] for _, c, _, _ in charts); k = min((size - 3 * gap) / wide, (size * SLEEVE - 2 * gap) / max(c.max(0)[1] for _, c, _, _ in charts))
    for q, c, idx, s in charts:
        c = c * k + [x0, gap]; x0 = c[:, 0].max() + gap; C = c[idx] / size; tri += [q[:, [0, 1, 2]], q[:, [0, 2, 3]]]; out += [C[:, [0, 1, 2]], C[:, [0, 2, 3]]]; skin += [s[:, [0, 1, 2]], s[:, [0, 2, 3]]]
    print("TEXELS", round(k / 1000, 2), "per mm"); return {**m, "tri": np.concatenate(tri), "skin": np.concatenate(skin), "uv": np.concatenate(out)}


def normals(v, tri):
    n = np.zeros_like(v); face = np.cross(v[tri[:, 1]] - v[tri[:, 0]], v[tri[:, 2]] - v[tri[:, 0]]); [np.add.at(n, tri[:, k], face) for k in range(3)]; return unit(n)


def measure(m):
    """Fields that say where on the hand a point lies. The glove is cut along them and the texture is painted with them."""
    v, w, heads, tails, tri = m["v"], m["w"], m["heads"], m["tails"], m["tri"]; n = normals(v, tri)
    share = np.stack([w[:, list(b)].sum(1) for b in FINGERS.values()], 1); finger = np.where(share.max(1) > .3, share.argmax(1), -1); along = np.full(len(v), -1.); side = np.zeros(len(v))
    for k, bones in enumerate(FINGERS.values()):
        # Phalanx number plus the fraction along it.
        chain = [heads[bones[0]], heads[bones[1]], heads[bones[2]], tails[bones[2]]]; best = np.full(len(v), 1e9); t = np.zeros(len(v)); s = np.zeros(len(v))
        for j in range(3):
            d = chain[j + 1] - chain[j]; u = (v - chain[j]) @ d / (d @ d); q = np.clip(u, -1 if j == 0 else 0, 1.3 if j == 2 else 1); gap = np.linalg.norm(v - chain[j] - q[:, None] * d, axis=1); hit = gap < best; t = np.where(hit, j + q, t); s = np.where(hit, (v - chain[j] - q[:, None] * d) @ unit(np.cross([0, 0, 1.], d)), s); best = np.minimum(best, gap)
        on = finger == k; along[on] = t[on]; side[on] = s[on]
    return {**m, "n": n, "finger": finger, "along": along, "side": side, "share": share, "back": -(n * palmar(m)).sum(1)}


def carve(m, field, keep=0.):
    """Triangles where the field is above keep, cut exactly along its contour. Returns per-corner barycentric picks."""
    d = field - keep; out, rim = [], []
    for t, u in zip(m["tri"], m["uv"]):
        s = d[t]
        if (s <= 0).all(): continue
        ring = []
        for k in range(3):
            j = (k + 1) % 3
            if s[k] > 0: ring.append((t[k], t[k], 0., u[k], False))
            if (s[k] > 0) != (s[j] > 0): a = s[k] / (s[k] - s[j]); ring.append((t[k], t[j], a, u[k] * (1 - a) + u[j] * a, True))
        for k in range(1, len(ring) - 1): out.append((ring[0], ring[k], ring[k + 1]))
        cut = [k for k in range(len(ring)) if ring[k][4]]
        if len(cut) == 2: a, b = cut; a, b = (a, b) if (a + 1) % len(ring) == b else (b, a); rim.append((ring[a], ring[b]))
    return out, rim


class Shells:
    """Collects skinned triangles from offset copies of the hand surface."""
    def __init__(s, m): s.m = m; s.v, s.n, s.uv, s.w = [], [], [], []
    def corner(s, pick, lift, normal=None, uv=None):
        a, b, t, u, _ = pick; m = s.m; n = unit(m["n"][a] * (1 - t) + m["n"][b] * t); p = m["v"][a] * (1 - t) + m["v"][b] * t
        s.v.append(p + n * lift); s.n.append(n if normal is None else normal); s.w.append(m["w"][a] * (1 - t) + m["w"][b] * t); s.uv.append(u if uv is None else uv(p, u))
    def add(s, field, lift, wall=0., keep=0., bevel=.0006, uv=None):
        """lift is a height or a per-vertex array; wall closes the rim down to that height."""
        m = s.m; h = np.broadcast_to(np.asarray(lift, float), len(m["v"])); at = lambda k: h[k[0]] * (1 - k[2]) + h[k[1]] * k[2]; tris, rim = carve(m, field, keep)
        for t in tris:
            for k in t: s.corner(k, at(k) - (bevel if k[4] and wall is not None else 0), uv=uv)
        if wall is None: return s
        for a, b in rim:
            pa, pb = (m["v"][k[0]] * (1 - k[2]) + m["v"][k[1]] * k[2] for k in (a, b)); na = unit(m["n"][a[0]] + m["n"][b[0]]); out = unit(np.cross(pb - pa, na))
            for k, z in ((a, 1), (a, 0), (b, 0), (a, 1), (b, 0), (b, 1)): s.corner(k, at(k) - bevel if z else wall, unit(out + na * (.35 if z else -.1)), uv)
        return s
    def loft(s, rings, uv):
        """Free surface given as rings of (position, normal, weights); uv is a function of ring and side fractions."""
        R, K = len(rings), len(rings[0][0]); P = np.array([r[0] for r in rings]); N = np.array([r[1] for r in rings]); Q = np.roll(P, -1, 1); face = np.cross(P[1:] - P[:-1], Q[1:] - P[:-1]) + np.cross(Q[1:] - P[:-1], Q[:-1] - P[:-1]); flip = (face * (N[1:] + N[:-1])).sum() < 0
        for i in range(R - 1):
            for k in range(K):
                j = (k + 1) % K; order = ((i, k, 0), (i + 1, k, 0), (i + 1, j, 1), (i, k, 0), (i + 1, j, 1), (i, j, 1))
                for r, c, e in order[::-1] if flip else order: p, n, w = rings[r]; s.v.append(p[c]); s.n.append(n[c]); s.w.append(w); s.uv.append(uv(r / (R - 1), (k + e) / K))
        return s
    def arrays(s): return np.array(s.v), np.array(s.n), np.array(s.uv), np.array(s.w)


def ellipse(m, s, grow=0., sides=28):
    """Cross-section of the forearm s metres behind the wrist: centre, axes and half widths."""
    axis = unit(m["elbow"]); v = m["v"]; d = v @ axis; near = np.abs(d - s) < .006; p = v[near] - np.outer(d[near], axis); c = (p.max(0) + p.min(0)) / 2 if near.any() else np.zeros(3)
    y = unit(np.array([0, 1., 0]) - axis * axis[1]); z = np.cross(axis, y); q = (v[near] - axis * s) @ np.stack([y, z]).T; lo, hi = q.min(0), q.max(0); mid = (lo + hi) / 2
    return axis * s + y * mid[0] + z * mid[1], y, z, (hi - lo) / 2 + grow


def dress(m):
    """Skin, glove, armour, sleeve and wristwear. Fields are metres inside each outline."""
    v, n, along, finger = m["v"], m["n"], m["along"], m["finger"]; x, y, back = v[:, 0], v[:, 1], m["back"]; heads = m["heads"]
    length = np.array([np.linalg.norm(m["heads"][b[1]] - m["heads"][b[0]]) for b in FINGERS.values()]); open_ = np.array([1.78, .84, .82, .82, .86]); thumb = np.linalg.norm(heads[6] - heads[5])
    tip = np.full(len(v), .05); on = finger >= 0; tip[on] = (open_[finger[on]] - along[on]) * np.where(finger[on] == 0, thumb, length[finger[on]])
    cuff = x + .024 + .05 * y; glove = np.minimum(tip, cuff); m["glove"] = glove
    # Knuckle line across the back of the hand.
    k = heads[[7, 10, 13, 16]]; line = np.polyval(np.polyfit(k[:, 1], k[:, 0], 2), y); du = x - line + .011; dv = y + .0045; m["knuckle"] = np.stack([du, dv], 1)
    # Outlines fade out through smooth limits: a hard switch would leave cracks along the mesh.
    thumbs, others = m["share"][:, 0], m["share"][:, 1:].max(1); both = lambda *f: np.minimum.reduce(np.broadcast_arrays(*f))
    guard = both(.0135 * (1 - ((du / .0135) ** 4 + (dv / .0405) ** 4) ** .25), (back - .1) * .03, (.35 - thumbs) * .03); dome = np.exp(-(np.abs(y[:, None] - k[:, 1]).min(1) / .0062) ** 2)
    pads = both((.20 - np.abs(along - .44)) * .028, (back - .45) * .012, (others - .4) * .02)
    thumbpad = both((.42 - np.abs(along - 1.02)) * .03, (np.einsum("ij,j->i", n, unit(np.array([-.35, .45, -.82]))) - .55) * .014, (thumbs - .45) * .02)
    strap = .0095 - np.abs(x + .006 + .05 * y); tab = both(strap, .016 - np.abs(y - .006), (back - .2) * .03)
    m.update(guard=guard, pads=np.maximum(pads, thumbpad), strap=strap, tab=tab)
    hem = smooth(0, .0012, glove) * (1 - smooth(.0036, .0052, glove)); common = Shells(m)
    common.add(.003 - glove, np.where(glove > 0, -.0005, 0), None)
    common.add(glove, .0012 + .0006 * hem, 0)
    common.add(guard, .0030 + .0022 * dome * smooth(0, .006, guard), .0008, bevel=.0012)
    common.add(np.maximum(pads, thumbpad), .0024, .0008, bevel=.0008)
    common.add(strap, .0026, .0008); common.add(tab, .0040, .002)
    # Sleeve: gathered cloth from above the wrist to beyond the elbow.
    rings = []; K = 40; steps = [(.062, .0010), (.0605, .0042), (.064, .0062), (.076, .0062), (.0775, .0050)] + [(s, .0058 + .001 * smooth(.08, .2, s)) for s in np.linspace(.084, .215, 20)] + [(s, None) for s in np.linspace(.23, .40, 8)]
    last = None
    for i, (s, grow) in enumerate(steps):
        if grow is not None: c, ay, az, half = ellipse(m, min(s, .16)); axis = unit(m["elbow"]); c = c + axis * max(0, s - .16); half = half * (1 + .3 * max(0, s - .16)) + grow; last = (c, ay, az, half, s)
        else: c, ay, az, half, s0 = last; c = c + unit(m["elbow"]) * (s - s0); half = half + (s - s0) * .02
        a = np.arange(K) / K * 2 * np.pi; f = 0 if s < .079 else smooth(.079, .10, s); wave = f * (.0022 * np.sin(2 * a + s * 95) * np.sin(s * 210 + 1.3 * np.sin(a)) + .0016 * np.sin(5 * a - s * 160) + .0026 * np.sin(s * 140 + 2.2 * np.sin(a + .8)))
        r = half[None] + wave[:, None]; p = c + np.cos(a)[:, None] * r[:, :1] * ay + np.sin(a)[:, None] * r[:, 1:] * az; w = np.zeros(len(BONES)); t = smooth(.02, .06, s); w[0] = t; w[1] = 1 - t; rings.append([p, None, w])
    P = np.array([r[0] for r in rings]); du_ = np.roll(P, -1, 1) - np.roll(P, 1, 1); dr = np.gradient(P, axis=0); N = unit(np.cross(dr, du_)); N *= np.sign(((P - P.mean(1, keepdims=True)) * N).sum(2, keepdims=True).mean())
    for i, r in enumerate(rings): r[1] = N[i]
    at = np.array([s for s, _ in steps]); at = (at - at[0]) / (at[-1] - at[0]); common.loft(rings, lambda r, u: (.006 + .60 * at[int(round(r * (len(rings) - 1)))], SLEEVE + .004 + (.992 - SLEEVE) * abs(u * 2 - 1)))
    # Wristwear sits on the bare skin between glove and sleeve: a watch on the left arm, an embroidered band on the right.
    axis = unit(m["elbow"]); s = v @ axis; c, ay, az, half = ellipse(m, .043); turn = np.arctan2((v - c) @ az / half[1], (v - c) @ ay / half[0]) / (2 * np.pi) + .5
    def wrap(top, tall, wide): return lambda p, _: (.63 + .36 * ((np.arctan2((p - c) @ az / half[1], (p - c) @ ay / half[0]) / (2 * np.pi) + .5) * wide % 1.0001), top + tall * np.clip((p @ axis - .034) / .018, 0, 1))
    watch, band = Shells(m), Shells(m); far = np.where(np.abs(turn - .5) < .47, 1., -1)
    watch.add(np.minimum(.0088 - np.abs(s - .043), 1), .0023, 0, uv=wrap(SLEEVE + .004, .048, 1)); band.add(np.minimum(.0078 - np.abs(s - .043), 1), .0021, 0, uv=wrap(SLEEVE + .058, .054, 1))
    out = unit(-az if az[2] > 0 else az); top = c + out * (half[1] + .0008); e1 = axis; e2 = np.cross(out, e1); w = np.zeros(len(BONES)); w[0], w[1] = smooth(.02, .06, .043), 1 - smooth(.02, .06, .043); a = np.arange(36) / 36 * 2 * np.pi; spoke = np.cos(a)[:, None] * e1 + np.sin(a)[:, None] * e2
    outline = [(.0172, -.002), (.0198, .0004), (.0204, .003), (.0202, .0062), (.0188, .0080), (.0166, .0086), (.0160, .0078), (.0158, .0076), (0, .0078)]
    for (r0, h0), (r1, h1) in zip(outline, outline[1:]):
        N = unit(spoke * (h1 - h0) + out * (r0 - r1)); watch.loft([(top + spoke * r + out * h, N, w) for r, h in ((r0, h0), (r1, h1))], (lambda R: lambda r, u: (.70 + .058 * R[int(round(r))] / .0204 * np.cos(u * 2 * np.pi), SLEEVE + .180 + .058 * R[int(round(r))] / .0204 * np.sin(u * 2 * np.pi)))((r0, r1)))
    for q in (-.36, .36): d = np.cos(q) * e2 + np.sin(q) * e1; watch.loft([(top + out * .0034 + d * r + np.outer(np.cos(a[::3]), e1 * R) + np.outer(np.sin(a[::3]), out * R), np.outer(np.cos(a[::3]), e1) + np.outer(np.sin(a[::3]), out) + (d if r > .0225 else 0), w) for r, R in ((.0195, .0016), (.0222, .0016), (.0226, .0010), (.0226, .0001))], lambda r, u: (.70, SLEEVE + .180 + .056))
    return dict(arm=common, watch=watch, band=band)


def skeleton(m):
    """Joint positions, curl and spread axes. Positive curl closes the hand, positive spread moves toward the thumb."""
    heads, tails = m["heads"].copy(), m["tails"]; curl, spread = np.zeros((len(BONES), 3)), np.zeros((len(BONES), 3)); curl[:4] = [0, -1, 0]; spread[:4] = [0, 0, 1]
    for name, bones in FINGERS.items():
        plane = unit(np.cross(heads[bones[1]] - heads[bones[0]], heads[bones[2]] - heads[bones[1]]))
        for k in bones: d = unit(tails[k] - heads[k]); axis = unit(plane - d * (plane @ d)) if name == "thumb" else unit(np.cross(d, [0, 0, 1.])); curl[k] = axis; spread[k] = unit(np.cross(d, axis)) * (-1 if name == "thumb" else 1)
    return heads, curl, spread


def save(m, parts, path, textures=(), extra=None):
    """One skeleton, one skinned mesh per part."""
    import glb
    W = glb.Writer(); mat = W.material("hands", *textures) if textures else W.material("hands", rough=.7); heads, curl, spread = skeleton(m); start = len(W.j["nodes"])
    root = W.empty("hands", extra=dict(curl=curl.round(4).tolist(), spread=spread.round(4).tolist(), elbow=m["elbow"].round(4).tolist(), **(extra or {})))
    nodes = [W.empty(b, heads[i] - (heads[PARENT[i]] if PARENT[i] >= 0 else 0), root if PARENT[i] < 0 else root + 1 + PARENT[i]) for i, b in enumerate(BONES)]
    inverse = np.tile(np.eye(4), (len(BONES), 1, 1)); inverse[:, :3, 3] = -heads; W.j["skins"] = [dict(joints=nodes, inverseBindMatrices=W.accessor(inverse.transpose(0, 2, 1).reshape(-1, 16).astype(np.float32), "MAT4", 5126, target=None))]
    for name, part in parts.items():
        v, n, uv, w = part.arrays(); top = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, top, 1); q = np.round(q / q.sum(1, keepdims=True) * 255).astype(int); q[:, 0] += 255 - q.sum(1); top = np.where(q > 0, top, 0)
        flat = np.concatenate([np.round(v * 2e4), np.round(n * 127), np.round(uv * 65535), top, q], 1).astype(np.int64); _, first, back = np.unique(flat, axis=0, return_index=True, return_inverse=True); index = np.asarray(back).reshape(-1, 3); index = index[(index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 0] != index[:, 2])]
        a = dict(POSITION=W.accessor(v[first].astype(np.float32), "VEC3", 5126, bounds=True), NORMAL=W.accessor(np.round(n[first] * 127).astype(np.int8), "VEC3", 5120, True), TEXCOORD_0=W.accessor(np.round(np.clip(uv[first], 0, 1) * 65535).astype(np.uint16), "VEC2", 5123, True), JOINTS_0=W.accessor(top[first].astype(np.uint8), "VEC4", 5121), WEIGHTS_0=W.accessor(q[first].astype(np.uint8), "VEC4", 5121, True))
        W.j["meshes"].append(dict(name=name, primitives=[dict(attributes=a, indices=W.accessor(index.astype(np.uint16).ravel(), "SCALAR", 5123, target=34963), material=mat)])); W.j["nodes"].append(dict(name=name, mesh=len(W.j["meshes"]) - 1, skin=0)); W.j["scenes"][0]["nodes"].append(len(W.j["nodes"]) - 1); print("PART", name, len(index), "triangles", len(first), "vertices")
    W.save(path)
