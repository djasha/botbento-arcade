"""Seated fashion-week guests for the front rows.

Each figure is dressed, sat down, filled into voxels and reduced to one light surface, then
moved back to the rest pose so the runtime can seat it and lift its hands. Hairstyles, a hat,
sunglasses and a phone travel in the same mesh and are switched per guest in the vertex shader.
The first texture coordinate is what a triangle is made of, the second which option it belongs to."""
import bpy
import numpy as np
from mathutils.kdtree import KDTree
from figure import BONES, PARENT, B, normals, smooth, tri
from cloth import Cloth, grid, join, sphere, tube, weights

SKIN, HAIR, CLOTH, SHIRT, ACCENT, SHOE, LENS, LIPS, SCREEN, PHONE = range(1, 11)
ALWAYS, BOB, WAVES, CHIGNON, HAT, CURLS, SHADES, HANDSET = range(8)
LIMB = {"arm": "fore", "fore": "hand", "thigh": "shin", "shin": "foot", "foot": "toe"}
# Keep in step with SEAT in src/games/starlight/models.js.
SEAT = {
    "a": dict(hips=(-.04, 0, 0), chest=(.03, 0, 0), thighL=(.12, -.02, 1), shinL=(-.06, -1, -.10), thighR=(.40, .22, 1), shinR=(.16, -1, .40)),
    "b": dict(hips=(-.05, 0, 0), chest=(.04, 0, 0), thighL=(.24, -.03, 1), shinL=(.03, -1, -.16), thighR=(-.20, -.03, 1), shinR=(-.02, -1, .12)),
}
OPEN = dict(armL=(.46, -.90, .30), foreL=(.12, .22, 1), armR=(-.46, -.90, .30), foreR=(-.12, .22, 1))
FILM = dict(armR=(-.36, -.52, .80), foreR=(.16, .86, .60), armL=(.36, -.62, .74), foreL=(-.34, .70, .66), head=(.02, 0, 0))


def turn(e):
    (a, b, c), z = e, np.zeros; ca, sa, cb, sb, cc, sc = np.cos(a), np.sin(a), np.cos(b), np.sin(b), np.cos(c), np.sin(c)
    return np.array([[1, 0, 0], [0, ca, -sa], [0, sa, ca]]) @ np.array([[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]]) @ np.array([[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]])


def align(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)


def solve(P, pose):
    """The runtime's `Rig.solve`: one 4x4 per bone from rest to posed space."""
    R, at = [], []
    for i, b in enumerate(BONES):
        p = PARENT[i]; up = R[p] if p >= 0 else np.eye(3); k = b[:-1] if b[-1] in "LR" else b
        if k in LIMB: d = P[B[LIMB[k] + b[-1]]] - P[i]; R.append(up @ align(d, up.T @ np.array(pose.get(b, d), float)))
        else: R.append(up @ turn(pose.get(b, (0, 0, 0))))
        at.append(at[p] + up @ (P[i] - P[p]) if p >= 0 else np.zeros(3))
    lift = P[B["toeL"]][1] - min(at[B["toeL"]][1], at[B["toeR"]][1]); base = np.array([P[0][0], lift, P[0][2]]); M = np.tile(np.eye(4), (len(BONES), 1, 1))
    for i in range(len(BONES)): M[i, :3, :3] = R[i]; M[i, :3, 3] = at[i] + base - R[i] @ P[i]
    return M


def four(w):
    """The four byte weights that the file will keep, so un-posing is exact."""
    order = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, order, 1); q = np.round(q / q.sum(1, keepdims=True) * 255); q[:, 0] += 255 - q.sum(1); out = np.zeros_like(w); np.put_along_axis(out, order, q / 255, 1); return out


def move(c, M, back=False):
    c = c.copy(); c.w = four(c.w); m = np.einsum("ij,jkl->ikl", c.w, M); m = np.linalg.inv(m) if back else m; c.v = np.einsum("ikl,il->ik", m[:, :3, :3], c.v) + m[:, :3, 3]; return c


def reduce(v, f, keep):
    me = bpy.data.meshes.new("part"); me.from_pydata(np.asarray(v).tolist(), [], [list(map(int, q)) for q in f]); ob = bpy.data.objects.new("part", me); bpy.context.collection.objects.link(ob); mod = ob.modifiers.new("less", "DECIMATE"); mod.ratio = min(1, keep / len(tri(f)))
    small = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); small.calc_loop_triangles(); return np.array([p.co[:] for p in small.vertices]), np.array([p.vertices[:] for p in small.loop_triangles])


def part(c, kind, option=ALWAYS):
    """Tag a cloth, giving neighbouring materials their own vertices so colours never smear."""
    t = tri(c.f); k = np.broadcast_to(kind, len(t)); key = np.stack([t.ravel(), np.repeat(k, 3)], 1); u, back = np.unique(key, axis=0, return_inverse=True); back = np.asarray(back).reshape(-1, 3); uv = np.stack([u[:, 1] / 16, np.full(len(u), option / 16)], 1); return Cloth(c.v[u[:, 0]], c.w[u[:, 0]], uv, back)


def lighter(c, keep):
    v, t = reduce(c.v, c.f, keep); tree = KDTree(len(c.v)); [tree.insert(p, i) for i, p in enumerate(c.v)]; tree.balance(); return Cloth(v, c.w[[tree.find(p)[1] for p in v]], np.zeros((len(v), 2)), t)


def fill(layers, keep, cell=.0135):
    """Voxel union of dressed layers, smoothed and reduced. Each triangle takes its nearest layer's kind."""
    pts, kinds, ws = [], [], []; rng = np.random.default_rng(4)
    for kind, c in layers:
        t = tri(c.f); a, b_, d = c.v[t[:, 0]], c.v[t[:, 1]], c.v[t[:, 2]]; n = np.minimum(np.ceil(np.linalg.norm(np.cross(b_ - a, d - a), axis=1) / (cell * .5) ** 2).astype(int), 400) + 1; i = np.repeat(np.arange(len(t)), n); r = np.sqrt(rng.random(len(i)))[:, None]; q = rng.random(len(i))[:, None]; k = np.concatenate([1 - r, r * (1 - q), r * q], 1)
        pts.append((c.v[t[i]] * k[..., None]).sum(1)); ws.append((c.w[t[i]] * k[..., None]).sum(1)); kinds.append(np.full(len(i), kind))
    pts, ws, kinds = map(np.concatenate, (pts, ws, kinds)); lo = pts.min(0) - cell * 3; g = ((pts - lo) / cell).astype(int); solid = np.zeros(g.max(0) + 4, bool); solid[tuple(g.T)] = True
    def grow(m): o = m.copy(); o[1:] |= m[:-1]; o[:-1] |= m[1:]; o[:, 1:] |= m[:, :-1]; o[:, :-1] |= m[:, 1:]; o[:, :, 1:] |= m[:, :, :-1]; o[:, :, :-1] |= m[:, :, 1:]; return o
    solid = grow(solid); air = np.zeros_like(solid); air[:, -1] = air[0] = air[-1] = air[:, :, 0] = air[:, :, -1] = True; air &= ~solid
    while True:
        more = grow(air) & ~solid
        if (more == air).all(): break
        air = more
    full = ~air; quads = []
    for ax in range(3):  # One quad wherever filled meets air.
        for sign in (1, -1):
            side = np.roll(full, -sign, ax); c = np.argwhere(full & ~side); c[:, ax] += sign > 0; u, w = np.eye(3, dtype=int)[(ax + 1) % 3], np.eye(3, dtype=int)[(ax + 2) % 3]; q = np.stack([c, c + u, c + u + w, c + w], 1); quads.append(q if sign > 0 else q[:, ::-1])
    q = np.concatenate(quads); v, f = np.unique(q.reshape(-1, 3), axis=0, return_inverse=True); f = np.asarray(f).reshape(-1, 4); v = v * cell + lo; e = np.unique(np.sort(np.concatenate([f[:, [i, (i + 1) % 4]] for i in range(4)]), 1), axis=0); deg = np.bincount(e.ravel(), minlength=len(v))[:, None]
    for step in range(10):  # Taubin smoothing keeps the volume.
        m = np.zeros_like(v); np.add.at(m, e[:, 0], v[e[:, 1]]); np.add.at(m, e[:, 1], v[e[:, 0]]); v = v + (m / deg - v) * (.55 if step % 2 == 0 else -.52)
    v, t = reduce(v, f, keep); tree = KDTree(len(pts)); [tree.insert(p, i) for i, p in enumerate(pts)]; tree.balance(); n = normals(v, t); near = [tree.find(p + q * cell)[1] for p, q in zip(v, n)]
    mid = v[t].mean(1); fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-9; kind = kinds[[tree.find(p + q * cell)[1] for p, q in zip(mid, fn)]]; return Cloth(v, ws[near], np.zeros((len(v), 2)), t), kind


def styles(head):
    """Hair and hats around the skull, in the rest pose."""
    w = weights(1, head=1)[0]; out = []; cz = .046
    cap = head.clip(lambda c: np.minimum(c.v[:, 1] - 1.985, (c.v[:, 1] - 2.062) - (c.v[:, 2] - .05) * 1.02)).inflate(.013); out.append(part(lighter(cap, 130), HAIR))
    def curtain(rows, opening, wave, option):
        th = np.linspace(opening, 2 * np.pi - opening, 15); Q = np.array([np.stack([np.sin(th) * rx * (1 + wave * np.sin(th * 5 + y * 40)), np.full(15, y), cz + dz + np.cos(th) * rz * (1 + wave * np.sin(th * 4 + y * 34))], -1) for y, rx, rz, dz in rows]); k = np.repeat(smooth((2.02 - np.array([r[0] for r in rows])) / .16), 15); W = np.zeros((len(k), len(BONES))); W[:, B["head"]] = 1 - .8 * k; W[:, B["chest"]] = .8 * k; out.append(part(grid(Q, W, closed=False), HAIR, option))
    curtain([(2.232, .03, .04, -.01), (2.215, .078, .085, 0), (2.165, .108, .122, 0), (2.10, .118, .126, -.004), (2.035, .126, .124, -.008), (1.985, .112, .106, -.010)], .74, .012, BOB)
    curtain([(2.234, .03, .04, -.01), (2.215, .080, .088, 0), (2.16, .110, .122, -.004), (2.08, .121, .120, -.012), (1.98, .124, .100, -.022), (1.88, .138, .092, -.040), (1.77, .130, .080, -.062), (1.70, .090, .05, -.074)], .86, .045, WAVES)
    out.append(part(join(sphere(np.array([0, 2.225, -.040]), .058, w, 9, 6, (1, .86, 1)), sphere(np.array([0, 2.190, -.030]), .046, w, 8, 4, (1.1, .6, 1.1))), HAIR, CHIGNON))
    c = sphere(np.array([0, 2.142, .000]), .158, w, 12, 8, (1.0, .96, .96)); c.v += c.normal() * (.010 * np.sin(c.v[:, 0] * 70) * np.sin(c.v[:, 1] * 64 + 1) * np.sin(c.v[:, 2] * 66))[:, None]; out.append(part(c, HAIR, CURLS))
    th = np.linspace(-np.pi, np.pi, 18, endpoint=False); Q = np.array([np.stack([np.sin(th) * r, 2.188 + h + (.026 * np.sin(th * 2 + .8)) * smooth((r - .12) / .16), cz + np.cos(th) * r * 1.06], -1) for r, h in ((.012, .098), (.080, .094), (.104, .070), (.112, .006), (.20, -.004), (.300, -.022))]); hat = grid(Q, np.tile(w, (6 * 18, 1))); tilt = turn((-.16, 0, .12)); p = np.array([0, 2.19, cz]); hat.v = (hat.v - p) @ tilt.T + p; out.append(part(hat, ACCENT, HAT))
    r = np.array([np.stack([np.sin(th) * .1135, np.full(18, 2.188 + h), cz + np.cos(th) * .120], -1) for h in (.034, .006)]); band = grid(r, np.tile(w, (36, 1))); band.v = (band.v - p) @ tilt.T + p; band.inflate(.002); out.append(part(band, SHOE, HAT)); return out


def guest(F, kind, head, layers, keep=640):
    """One seated guest in the rest pose, ready for the shared skeleton."""
    pose = {**SEAT[kind], **OPEN}; M = solve(F.P, pose); body, kinds = fill([(k, move(c, M)) for k, c in layers], keep); out = [part(move(body, M, True), kinds)]
    face = head.clip(lambda c: c.v[:, 1] - 1.93); small = lighter(face, 270); out.append(part(small, SKIN)); w = weights(1, head=1)[0]
    front = lambda x, y: max(q[2] for q in head.v if abs(q[0] - x) < .012 and abs(q[1] - y) < .010); ey = F.v[F.joints[[k for k in F.joints if k.startswith("eye.L") and "head" in k][0]]].mean(0) if any(k.startswith("eye.L") for k in F.joints) else F.P[B["head"]] + [.034, .058, .08]; mouth = F.v[F.group_ids("lips")].mean(0) if hasattr(F, "group_ids") else np.array([0, ey[1] - .075, 0])
    lip = sphere(np.array([0, mouth[1], front(0, mouth[1]) - .001]), .0165, w, 8, 4, (1.35, .55, .5)); out.append(part(lip, LIPS))
    for sg in (1, -1):
        a = np.linspace(0, 2 * np.pi, 9, endpoint=False); z = front(ey[0], ey[1]) + .007; lens = np.stack([sg * (ey[0] + .004 + .035 * np.cos(a) + .006 * np.sin(a)), ey[1] + .002 + .025 * np.sin(a) + .005 * np.cos(a), z - .35 * np.maximum(0, .030 * np.cos(a)) - .10 * np.abs(np.sin(a)) * .02], 1); Q = np.stack([lens * .02 + (lens.mean(0) + [0, 0, .006]) * .98, lens, lens - [0, 0, .008]]); c = grid(Q, np.tile(w, (27, 1))); c.f = c.f if c.normal()[:, 2].sum() > 0 else [f[::-1] for f in c.f]; out.append(part(c, LENS, SHADES))
        side = np.array([sg * .088, ey[1] + .006, .055]); out.append(part(tube(np.stack([lens[0] * [1, 1, 1] + [0, .008, 0], side + [sg * .002, 0, .03], side]), .0045, w, 4, 0, False), LENS, SHADES))
        eye = np.stack([sg * (ey[0] + .019 * np.cos(a)), ey[1] + .0085 * np.sin(a), front(ey[0], ey[1]) + .0025 - .25 * np.maximum(0, .019 * np.cos(a))], 1); Q = np.stack([eye * .02 + (eye.mean(0) + [0, 0, .003]) * .98, eye]); c = grid(Q, np.tile(w, (18, 1))); c.f = c.f if c.normal()[:, 2].sum() > 0 else [f[::-1] for f in c.f]; out.append(part(c, SHOE))
    out += styles(head)
    # The handset is placed where the filming pose holds it, then follows the right hand.
    film = solve(F.P, {**SEAT[kind], **FILM}); hand = film[B["handR"]] @ [*F.P[B["handR"]], 1]; grip = weights(1, handR=1)[0]; mid = hand[:3] + [.052, .150, .030]; x, y = .040, .082
    def slab(z, sx, sy, flip): q = np.array([[-sx, sy, z], [-sx, -sy, z], [sx, -sy, z], [sx, sy, z]]) + mid; return Cloth(q, np.tile(grip, (4, 1)), np.zeros((4, 2)), [[0, 1, 2, 3][::-1] if flip else [0, 1, 2, 3]])
    out += [part(move(slab(.006, x, y, False), film, True), PHONE, HANDSET), part(move(slab(-.006, x, y, True), film, True), PHONE, HANDSET), part(move(slab(-.0075, x * .90, y * .93, True), film, True), SCREEN, HANDSET)]
    return join(*out)
