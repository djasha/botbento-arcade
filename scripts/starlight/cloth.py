"""Small garment toolkit: meshes that carry skin weights through every cut.

A Cloth is per-vertex data plus polygons. `paint` is (shade, trim, sway, sparkle),
exported as COLOR_0 and read by the fabric shader in src/games/starlight/models.js."""
import numpy as np
from figure import BONES, B, normals, tri, smooth


class Cloth:
    def __init__(s, v, w, uv, faces, paint=None):
        s.v = np.asarray(v, float); s.w = np.asarray(w, float); s.uv = np.asarray(uv, float); s.f = [list(map(int, f)) for f in faces]
        s.paint = np.tile([1., 0, 0, 0], (len(s.v), 1)) if paint is None else np.asarray(paint, float)
    def copy(s): return Cloth(s.v.copy(), s.w.copy(), s.uv.copy(), s.f, s.paint.copy())
    def pack(s): return np.concatenate([s.v, s.w, s.uv, s.paint], 1)
    @staticmethod
    def unpack(a, f): k = len(BONES); return Cloth(a[:, :3], a[:, 3:3 + k], a[:, 3 + k:5 + k], f, a[:, 5 + k:9 + k])
    def compact(s):
        used = np.unique([i for f in s.f for i in f]); m = np.full(len(s.v), -1); m[used] = np.arange(len(used)); return Cloth.unpack(s.pack()[used], [[m[i] for i in f] for f in s.f])
    def clip(s, field):
        """Keep field >= 0, cutting polygons cleanly along the zero line."""
        d = np.asarray(field(s) if callable(field) else field, float); rows = [s.pack()]; n = len(s.v); cuts, faces = {}, []
        def cut(a, b):
            nonlocal n
            k = (min(a, b), max(a, b))
            if k not in cuts: t = d[a] / (d[a] - d[b]); rows.append((rows[0][a] * (1 - t) + rows[0][b] * t)[None]); cuts[k] = n; n += 1
            return cuts[k]
        for f in s.f:
            out = []
            for i, a in enumerate(f):
                b = f[(i + 1) % len(f)]
                if d[a] >= 0: out.append(a)
                if (d[a] >= 0) != (d[b] >= 0): out.append(cut(a, b))
            out = [q for i, q in enumerate(out) if q != out[i - 1]]
            if len(out) > 2: faces.append(out)
        return Cloth.unpack(np.concatenate(rows), faces).compact()
    def normal(s): return normals(s.v, tri(s.f)) if s.f else np.zeros_like(s.v)
    def edges(s):
        e = {}
        for f in s.f:
            for i, a in enumerate(f): b = f[(i + 1) % len(f)]; k = (min(a, b), max(a, b)); e.setdefault(k, []).append((a, b))
        return e
    def relax(s, n=5, k=.5, mask=1):
        e = np.array(list(s.edges())); c = np.bincount(e.ravel(), minlength=len(s.v)); rim = np.zeros(len(s.v), bool); rim[[i for q in s.edges().values() if len(q) == 1 for i in q[0]]] = True; m = np.where(rim, 0, mask)[:, None] * k if np.ndim(mask) else np.where(rim, 0, k * mask)[:, None]
        for _ in range(n):
            q = np.zeros_like(s.v); np.add.at(q, e[:, 0], s.v[e[:, 1]]); np.add.at(q, e[:, 1], s.v[e[:, 0]]); s.v += (q / np.maximum(c, 1)[:, None] - s.v) * m
        return s
    def inflate(s, d): s.v = s.v + s.normal() * (np.asarray(d)[:, None] if np.ndim(d) else d); return s
    def rims(s):
        """Open edges, without the duplicated seams of closed lofts."""
        rim = [q[0] for q in s.edges().values() if len(q) == 1]
        key = lambda i: tuple(np.round(s.v[i], 5)); count = {}
        for a, b in rim: k = frozenset((key(a), key(b))); count[k] = count.get(k, 0) + 1
        return [(a, b) for a, b in rim if count[frozenset((key(a), key(b)))] == 1]
    def hem(s, depth=.006, trim=0, band=0):
        """Turn raw edges inward so cloth reads as thick. With a band, lay a raised trim over the edge."""
        rim = s.rims()
        if not rim: return s
        ids = np.unique(rim); n = s.normal(); at = np.full(len(s.v), -1); at[ids] = np.arange(len(ids)); k = len(BONES)
        out = np.zeros((len(ids), 3))
        for a, b in rim: d = np.cross(s.v[b] - s.v[a], n[a] + n[b]); d /= np.linalg.norm(d) + 1e-12; out[at[a]] += d; out[at[b]] += d
        out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-12; base = s.pack()[ids]; rows = [s.pack()]; faces = list(s.f); N = len(s.v)
        def ring(offset, shade=1., t=trim): r = base.copy(); r[:, :3] += offset; r[:, 5 + k] *= shade; r[:, 6 + k] = t; rows.append(r); return N + (len(rows) - 2) * len(ids)
        if band and trim:
            lift = .0022; rs = [ring(-out * band + n[ids] * lift * .2, .7), ring(-out * band * .8 + n[ids] * lift * 1.6), ring(-out * band * .15 + n[ids] * lift * 1.9), ring(out * lift * 1.2), ring(-n[ids] * depth, .6)]
        else: rs = [ring(0 * out, 1, 0), ring(-n[ids] * depth, .55, 0)]
        for p, q in zip(rs, rs[1:]): faces += [[p + at[a], p + at[b], q + at[b], q + at[a]][::-1] for a, b in rim]
        return Cloth.unpack(np.concatenate(rows), faces)
    def piping(s, field, r=.004, trim=1, keep=None):
        """A raised cord along the zero line of a field."""
        d = np.asarray(field, float); n = s.normal(); a = s.pack(); k = len(BONES); rows, faces, m = [], [], 0
        for f in s.f:
            if keep is not None and not keep[f].all(): continue
            hit = []
            for i, p in enumerate(f):
                q = f[(i + 1) % len(f)]
                if (d[p] >= 0) != (d[q] >= 0): t = d[p] / (d[p] - d[q]); hit.append((a[p] * (1 - t) + a[q] * t, n[p] * (1 - t) + n[q] * t))
            if len(hit) != 2: continue
            (x, nx), (y, ny) = hit; e = y[:3] - x[:3]
            if np.linalg.norm(e) < 1e-6: continue
            out = []
            for h, g in hit:
                g = g / (np.linalg.norm(g) + 1e-9); c = np.cross(g, e); c /= np.linalg.norm(c) + 1e-9
                for w, up in ((-1, -.2), (-.5, .8), (.5, .8), (1, -.2)): z = h.copy(); z[:3] += c * w * r + g * up * r; z[5 + k] = 1; z[6 + k] = trim; out.append(z)
            rows.append(np.array(out)); faces += [[m + j, m + 4 + j, m + 5 + j, m + 1 + j] for j in range(3)]; m += 8
        if not rows: return None
        c = Cloth.unpack(np.concatenate(rows), faces); v = c.v; mid = v.reshape(-1, 8, 3).mean(1).repeat(8, 0)
        if (c.normal() * (v - mid)).sum() < 0: c.f = [f[::-1] for f in c.f]
        return c
    def set(s, i, value): s.paint[:, i] = value(s) if callable(value) else value; return s
    def bind(s, bone): s.w[:] = 0; s.w[:, B[bone]] = 1; return s
    def move(s, d): s.v = s.v + np.asarray(d); return s


def join(*parts):
    rows, faces, n = [], [], 0
    for p in parts:
        if p is None or not len(p.v): continue
        rows.append(p.pack()); faces += [[i + n for i in f] for f in p.f]; n += len(p.v)
    return Cloth.unpack(np.concatenate(rows), faces)


def weights(n, **k):
    w = np.zeros((n, len(BONES)))
    for b, x in k.items(): w[:, B[b]] = x
    return w


def grid(P, w, uv=None, closed=True, paint=None):
    """P is rows x columns x 3; faces point outward for counter-clockwise columns seen from above, rows going down."""
    R, C = P.shape[:2]; f = []
    for r in range(R - 1):
        for c in range(C if closed else C - 1): d = (c + 1) % C; f.append([r * C + c, (r + 1) * C + c, (r + 1) * C + d, r * C + d])
    if uv is None: uv = np.stack(np.meshgrid(np.linspace(0, 1, C), np.linspace(0, 1, R)), -1)
    if closed:  # Duplicate the seam so texture coordinates stay continuous.
        P = np.concatenate([P, P[:, :1]], 1); k = uv[:, :1].copy(); k[..., 0] = uv[:, -1:, 0] + (uv[:, -1:, 0] - uv[:, -2:-1, 0]); uv = np.concatenate([uv, k], 1)
        w = w.reshape(R, C, -1); w = np.concatenate([w, w[:, :1]], 1).reshape(R * (C + 1), -1)
        if paint is not None: paint = paint.reshape(R, C, 4); paint = np.concatenate([paint, paint[:, :1]], 1).reshape(-1, 4)
        C += 1; f = [[r * C + c, (r + 1) * C + c, (r + 1) * C + c + 1, r * C + c + 1] for r in range(R - 1) for c in range(C - 1)]
    return Cloth(P.reshape(-1, 3), w, uv.reshape(-1, 2), f, paint)


def sphere(p, r, w, n=8, m=5, squash=(1, 1, 1), trim=0, sparkle=0):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False); t = np.linspace(.001, np.pi - .001, m); P = np.stack([np.sin(t)[:, None] * np.sin(a), np.repeat(np.cos(t)[:, None], n, 1), np.sin(t)[:, None] * np.cos(a)], -1) * r * np.array(squash) + p
    return grid(P, np.tile(w, (n * m, 1)), paint=np.tile([1, trim, 0, sparkle], (n * m, 1)))


def tube(points, r, w, n=8, trim=0, cap=True, paint=None, flat=1):
    """Sweep a circle along a path. r and w may vary per point."""
    p = np.asarray(points, float); N = len(p); t = np.gradient(p, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-12; r = np.broadcast_to(r, (N,)).astype(float)
    u = np.cross(t[0], [0, 1, 0]); u = np.cross(t[0], [1, 0, 0]) if np.linalg.norm(u) < .1 else u; U = []
    for k in range(N): u = u - t[k] * (u @ t[k]); u /= np.linalg.norm(u); U.append(u)
    U = np.array(U); V = np.cross(t, U); a = np.linspace(0, -2 * np.pi, n, endpoint=False)
    if cap: p = np.concatenate([p[:1], p, p[-1:]]); U = np.concatenate([U[:1], U, U[-1:]]); V = np.concatenate([V[:1], V, V[-1:]]); r = np.concatenate([[1e-5], r, [1e-5]]); w = np.concatenate([w[:1], w, w[-1:]]) if np.ndim(w) == 2 and len(w) == N else w
    P = p[:, None] + r[:, None, None] * (np.cos(a)[None, :, None] * U[:, None] + np.sin(a)[None, :, None] * V[:, None] * flat); w = np.repeat(np.broadcast_to(w, (len(p), len(BONES))), n, 0)
    c = grid(P, w); c.paint[:, 1] = trim
    # Winding depends on the frame, so orient by the first ring.
    q = c.normal(); mid = np.repeat(p, n + 1, 0)
    if ((c.v - mid) * q).sum() < 0: c.f = [f[::-1] for f in c.f]
    return c


class Tailor:
    """Knows the body: shells of it, its outline at any height, and points on its surface."""
    def __init__(s, fig):
        s.fig = fig; F = fig; faces = [F.faces[k] for k in F.group["helper-tights"]]; c = Cloth(F.v, F.W, np.zeros((len(F.v), 2)), [f[0] for f in faces]).compact()
        torso = smooth((c.v[:, 1] - 1.15) / .1) * (1 - c.w[:, [B["armL"], B["armR"], B["foreL"], B["foreR"]]].sum(1)); c.relax(14, .5, torso); c.inflate(.0035 + .004 * torso); s.tights = s.map(c)
        body = [F.faces[k] for k in F.group["body"]]; s.skin = s.map(Cloth(F.v, F.W, np.zeros((len(F.v), 2)), [f[0] for f in body]).compact())
        s.cache = {}
    def map(s, c):
        """Cloth coordinates in metres: around the limb or torso, and down it."""
        F = s.fig; P = F.P; part = c.w.argmax(1); u, v = np.zeros(len(c.v)), np.zeros(len(c.v))
        for S, sg in (("L", 1), ("R", -1)):
            for chain in (("arm", "fore", "hand"), ("thigh", "shin", "foot")):
                a, b = P[B[chain[0] + S]], P[B[chain[2] + S]]; d = (b - a) / np.linalg.norm(b - a); side = np.cross(d, [0, 0, 1]); side /= np.linalg.norm(side); fr = np.cross(side, d); m = np.isin(part, [B[q + S] for q in chain] + ([B["toe" + S]] if chain[0] == "thigh" else [])); q = c.v[m] - a; r = .055 if chain[0] == "arm" else .08; u[m] = np.arctan2(q @ side, q @ fr) * r; v[m] = -(q @ d)
        m = ~np.isin(part, [B[q + S] for q in ("arm", "fore", "hand", "thigh", "shin", "foot", "toe") for S in "LR"]); u[m] = np.arctan2(c.v[m, 0], c.v[m, 2]) * .15; v[m] = c.v[m, 1]; c.uv = np.stack([u, v], 1); return c
    arm = staticmethod(lambda c: c.w[:, [B[b + S] for b in ("arm", "fore", "hand") for S in "LR"]].sum(1))
    def outline(s, y, n=96, center=(0, .0)):
        """Radius of the body silhouette (no arms) around a vertical axis at height y."""
        k = (round(y, 3), n)
        if k in s.cache: return s.cache[k]
        T = s.tights; a = s.arm(T); th = np.linspace(-np.pi, np.pi, n, endpoint=False); r = np.zeros(n)
        for f in T.f:
            ys = T.v[f, 1]
            if ys.min() > y or ys.max() < y or a[f].max() > .5: continue
            for i in range(len(f)):
                p, q = f[i], f[(i + 1) % len(f)]; d0, d1 = T.v[p, 1] - y, T.v[q, 1] - y
                if (d0 >= 0) != (d1 >= 0):
                    x = T.v[p] + (T.v[q] - T.v[p]) * d0 / (d0 - d1); i_ = int((np.arctan2(x[0], x[2] - center[1]) + np.pi) / (2 * np.pi) * n) % n; r[i_] = max(r[i_], np.hypot(x[0], x[2] - center[1]))
        ok = r > 0
        if ok.sum() > 6: r = np.interp(th, np.concatenate([th[ok] - 2 * np.pi, th[ok], th[ok] + 2 * np.pi]), np.tile(r[ok], 3))
        # Convex-ish: cloth bridges hollows.
        for _ in range(3): r = np.maximum(r, (np.roll(r, 2) + np.roll(r, -2)) / 2 * .998)
        for _ in range(3): r = (np.roll(r, 1) + r * 2 + np.roll(r, -1)) / 4
        s.cache[k] = r; return r
    def skirt(s, ys, flare, folds=None, n=96, legs=.7, sway=1, ease=.012, zshift=None, waves=0):
        """Loft from the waist down. flare(t, th) is the extra radius, folds(t, th) the pleats."""
        th = np.linspace(-np.pi, np.pi, n, endpoint=False); R = len(ys); T = np.linspace(0, 1, R); P = np.zeros((R, n, 3)); fold = np.zeros((R, n)); prev = None
        for k, (y, t) in enumerate(zip(ys, T)):
            base = s.outline(max(y, .93), n) + ease; r = base + flare(t, th); r = np.maximum(r, prev * .985) if prev is not None and t > .3 else r; prev = r
            f = folds(t, th) if folds else 0; fold[k] = f; r = r + f; z = zshift(t, th) if zshift else 0; P[k] = np.stack([np.sin(th) * r, np.full(n, y) + (waves * np.sin(th * 5) * t if waves else 0), np.cos(th) * r + z], -1)
        y = np.array(ys)[:, None]; x = P[..., 0]; low = smooth((1.28 - y) / .35) * legs; left = smooth(x / .22 + .5); knee = smooth((.80 - y) / .3) * .55; w = np.zeros((R, n, len(BONES)))
        for S, m in (("L", left), ("R", 1 - left)): w[..., B["thigh" + S]] = low * m * (1 - knee); w[..., B["shin" + S]] = low * m * knee
        up = smooth((y - 1.33) / .14); w[..., B["spine"]] = (1 - low) * up; w[..., B["hips"]] = (1 - low) * (1 - up)
        amp = np.abs(fold).max() or 1; paint = np.zeros((R, n, 4)); paint[..., 0] = np.clip(1 + fold / amp * .30 - .1, .45, 1.1); paint[..., 2] = np.repeat(smooth(T[:, None] * 1.1), n, 1) * sway
        uv = np.stack([np.repeat((th * .19)[None], R, 0), np.repeat(np.array(ys)[:, None], n, 1)], -1); return grid(P, w.reshape(-1, len(BONES)), uv, paint=paint.reshape(-1, 4))
    def shell(s, field, offset=.006, relax=2, source=None):
        c = (source or s.tights).copy(); c = c.clip(field(c)); c.relax(relax, .5); c.inflate(offset(c) if callable(offset) else offset); return c
