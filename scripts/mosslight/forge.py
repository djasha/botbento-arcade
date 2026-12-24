"""Small modelling toolkit shared by sprites.py and kit.py. Runs inside Blender.

A Part is a plain triangle soup with per-vertex colour (sRGB) that remembers its
node name, parent, pivot and material. Blender supplies bevels, subdivision,
remeshing, decimation and the BVH that bakes contact shading into the colours.
"""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

TAU = math.tau


def srgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def mix(a, b, t):
    t = np.clip(np.asarray(t, float), 0, 1)
    if t.ndim:
        t = t[:, None]
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


def smooth(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Mesh:
    """verts (n,3), faces list of index tuples, cols (n,3). y is up."""

    def __init__(self, v, f, c=None):
        self.v = np.asarray(v, float).reshape(-1, 3)
        self.f = [tuple(int(i) for i in q) for q in f]
        self.c = np.ones((len(self.v), 3)) if c is None else np.broadcast_to(np.asarray(c, float), (len(self.v), 3)).copy()

    def copy(self):
        return Mesh(self.v.copy(), list(self.f), self.c.copy())

    def move(self, x=0, y=0, z=0):
        self.v = self.v + [x, y, z]
        return self

    def scale(self, x, y=None, z=None):
        self.v = self.v * [x, x if y is None else y, x if z is None else z]
        if np.prod([x, x if y is None else y, x if z is None else z]) < 0:
            self.f = [q[::-1] for q in self.f]
        return self

    def turn(self, axis, angle):
        c, s = math.cos(angle), math.sin(angle)
        x, y, z = self.v.T
        if axis == 'x':
            self.v = np.stack([x, y * c - z * s, y * s + z * c], 1)
        elif axis == 'y':
            self.v = np.stack([x * c + z * s, y, -x * s + z * c], 1)
        else:
            self.v = np.stack([x * c - y * s, x * s + y * c, z], 1)
        return self

    def paint(self, c):
        self.c = np.broadcast_to(np.asarray(c(self.v) if callable(c) else c, float), (len(self.v), 3)).copy()
        return self

    def warp(self, fn):
        self.v = np.asarray(fn(self.v.copy()), float)
        return self

    def __add__(self, o):
        n = len(self.v)
        return Mesh(np.vstack([self.v, o.v]), self.f + [tuple(i + n for i in q) for q in o.f], np.vstack([self.c, o.c]))

    # -- Blender round trip ------------------------------------------------
    def object(self, name='tmp'):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(p) for p in self.v], [], self.f)
        attr = me.attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        attr.data.foreach_set('color', np.hstack([self.c, np.ones((len(self.v), 1))]).astype('f').ravel())
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob

    @staticmethod
    def of(ob, free=True):
        dg = bpy.context.evaluated_depsgraph_get()
        me = ob.evaluated_get(dg).to_mesh()
        v = np.empty(len(me.vertices) * 3, 'f')
        me.vertices.foreach_get('co', v)
        c = None
        if 'Col' in me.attributes:
            c = np.empty(len(me.vertices) * 4, 'f')
            me.attributes['Col'].data.foreach_get('color', c)
            c = c.reshape(-1, 4)[:, :3]
        out = Mesh(v.reshape(-1, 3), [tuple(p.vertices) for p in me.polygons], c)
        if free:
            data = ob.data
            bpy.data.objects.remove(ob)
            bpy.data.meshes.remove(data)
        return out

    def modify(self, *mods):
        ob = self.object()
        for kind, opts in mods:
            m = ob.modifiers.new(kind, kind)
            for k, val in opts.items():
                setattr(m, k, val)
        return Mesh.of(ob)

    def bevel(self, width, segments=2):
        return self.modify(('BEVEL', dict(width=width, segments=segments, limit_method='ANGLE', angle_limit=.6)))

    def subdivide(self, levels=1, simple=False):
        return self.modify(('SUBSURF', dict(levels=levels, subdivision_type='SIMPLE' if simple else 'CATMULL_CLARK')))

    def reduce(self, ratio):
        return self.modify(('DECIMATE', dict(ratio=ratio)))

    def triangles(self):
        return sum(len(q) - 2 for q in self.f)


# -- primitives --------------------------------------------------------------
def lathe(profile, seg=28, c=(1, 1, 1), close=True):
    """profile: list of (radius, y) from bottom to top."""
    v, f = [], []
    n = len(profile)
    for r, y in profile:
        for k in range(seg):
            a = TAU * k / seg
            v.append((r * math.sin(a), y, r * math.cos(a)))
    for i in range(n - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            f.append((i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k))
    if close:
        v += [(0, profile[0][1], 0), (0, profile[-1][1], 0)]
        a, b = len(v) - 2, len(v) - 1
        for k in range(seg):
            k2 = (k + 1) % seg
            f.append((a, k2, k))
            f.append((b, (n - 1) * seg + k, (n - 1) * seg + k2))
    return Mesh(v, f, c)


def curve(points, steps=6):
    """Catmull-Rom through control points."""
    p = [np.asarray(q, float) for q in points]
    p = [2 * p[0] - p[1]] + p + [2 * p[-1] - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for s in range(steps):
            t = s / steps
            a, b, c, d = p[i - 1:i + 3]
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[-2])
    return out


def profile(points, steps=5):
    return [(max(0, q[0]), q[1]) for q in curve(points, steps)]


def ball(r=1, seg=20, rings=12, c=(1, 1, 1)):
    pr = [(r * math.sin(math.pi * i / rings), -r * math.cos(math.pi * i / rings)) for i in range(1, rings)]
    m = lathe(pr, seg, c)
    m.v[-2] = (0, -r, 0)
    m.v[-1] = (0, r, 0)
    return m


def tube(path, radius, seg=10, c=(1, 1, 1), flat=1.0, caps=True, ring=False):
    """Sweep a circle (or a flattened one) along a path. radius: number or f(t)."""
    p = [np.asarray(q, float) for q in path]
    n = len(p)
    v, f = [], []
    up = np.array([0, 1, 0.])
    prev = None
    for i in range(n):
        a, b = (p[(i - 1) % n], p[(i + 1) % n]) if ring else (p[max(0, i - 1)], p[min(n - 1, i + 1)])
        d = b - a
        d /= np.linalg.norm(d) or 1
        side = np.cross(up, d) if prev is None else prev - d * prev.dot(d)
        if np.linalg.norm(side) < 1e-3:
            side = np.cross([1, 0, 0], d)
        side /= np.linalg.norm(side)
        prev = side
        top = np.cross(d, side)
        r = radius(i / max(1, n - 1)) if callable(radius) else radius
        for k in range(seg):
            t = TAU * k / seg
            v.append(p[i] + side * math.cos(t) * r + top * math.sin(t) * r * flat)
    for i in range(n if ring else n - 1):
        j = (i + 1) % n
        for k in range(seg):
            k2 = (k + 1) % seg
            f.append((i * seg + k, i * seg + k2, j * seg + k2, j * seg + k))
    if caps and not ring:
        v += [p[0], p[-1]]
        a, b = len(v) - 2, len(v) - 1
        for k in range(seg):
            k2 = (k + 1) % seg
            f.append((a, k2, k))
            f.append((b, (n - 1) * seg + k, (n - 1) * seg + k2))
    return Mesh(v, f, c)


def box(w, h, d, c=(1, 1, 1), bevel=0, segments=2):
    x, y, z = w / 2, h / 2, d / 2
    v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    f = [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)]
    m = Mesh(v, f, c)
    return m.bevel(bevel, segments) if bevel else m


def petal(length, width, cup=.2, lift=.3, thick=.02, c0=(1, 1, 1), c1=(1, 1, 1), nu=5, nv=7, point=1.6):
    """A leaf-shaped blade growing along +z from the origin, with real thickness."""
    v, f, col = [], [], []
    for side in (1, -1):
        for j in range(nv + 1):
            t = j / nv
            w = width * (math.sin(math.pi * min(1, t ** .75 * .97 + .03)) ** .8) * (1 - t ** 6) if j < nv else width * .02
            w = max(w, width * .16 * (1 - t) + .002)
            for i in range(nu + 1):
                u = i / nu * 2 - 1
                x = u * w / 2
                y = lift * length * t ** point + cup * width * u * u * (1 - .3 * t) + side * thick * .5 * (1 - u * u * .85) * (1 - t * .7)
                v.append((x, y, length * t))
                col.append(mix(c0, c1, t))
    n = nu + 1
    m = n * (nv + 1)
    for j in range(nv):
        for i in range(nu):
            a = j * n + i
            f.append((a, a + n, a + n + 1, a + 1))
            f.append((m + a, m + a + 1, m + a + n + 1, m + a + n))
    ring = [i for i in range(n)] + [j * n + nu for j in range(1, nv + 1)] + [nv * n + i for i in range(nu - 1, -1, -1)] + [j * n for j in range(nv - 1, 0, -1)]
    for k in range(len(ring)):
        a, b = ring[k], ring[(k + 1) % len(ring)]
        f.append((a, b, m + b, m + a))
    return Mesh(v, f, np.array(col))


def fbm(p, octaves=4, scale=1.0, seed=0):
    return np.array([noise.fractal(Vector((q[0] * scale + seed, q[1] * scale + seed * 1.7, q[2] * scale - seed)), 1.0, 2.0, octaves) for q in p])


def normals(m):
    n = np.zeros_like(m.v)
    for q in m.f:
        a, b, c = m.v[q[0]], m.v[q[1]], m.v[q[2]]
        k = np.cross(b - a, c - a)
        if len(q) == 4:
            k = k + np.cross(c - a, m.v[q[3]] - a)
        for i in q:
            n[i] += k
    return n / np.maximum(1e-9, np.linalg.norm(n, axis=1))[:, None]


def rock(w, h, d, rough=.16, detail=3, seed=0, c=(1, 1, 1), flat=0):
    """A hewn boulder: a subdivided block pushed about by noise."""
    m = box(w, h, d, c).subdivide(detail)
    m.v *= [1.32, 1.32, 1.32]
    n = normals(m)
    size = min(w, h, d)
    k = fbm(m.v, 4, 1.1 / size, seed) * rough * size
    m.v += n * k[:, None]
    if flat:
        m.v[:, 1] = np.minimum(m.v[:, 1], h / 2 * flat + k * .1)
    return m


# -- parts -------------------------------------------------------------------
class Part:
    def __init__(self, name, mesh=None, mat='cloth', parent=None, pivot=(0, 0, 0), smooth_angle=None):
        self.name, self.mesh, self.mat, self.parent = name, mesh, mat, parent
        self.pivot = np.asarray(pivot, float)
        self.angle = smooth_angle


def shade(parts, reach=.34, floor=.42, rays=64, skip=(), ground=None):
    """Bake hemisphere occlusion of the whole assembly into each part's colours."""
    soup_v, soup_f = [], []
    for p in parts:
        if p.mesh is None or p.name in skip:
            continue
        n = len(soup_v)
        soup_v += [Vector(q) for q in p.mesh.v]
        soup_f += [tuple(i + n for i in q) for q in p.mesh.f]
    if ground is not None:
        n = len(soup_v)
        s = 60
        soup_v += [Vector((-s, ground, -s)), Vector((s, ground, -s)), Vector((s, ground, s)), Vector((-s, ground, s))]
        soup_f.append((n + 3, n + 2, n + 1, n))
    tree = BVHTree.FromPolygons(soup_v, soup_f)
    rng = np.random.default_rng(7)
    dirs = rng.normal(size=(rays, 3))
    dirs /= np.linalg.norm(dirs, axis=1)[:, None]
    for p in parts:
        if p.mesh is None or p.name in skip or p.mat in ('glow', 'glass', 'flame'):
            continue
        n = normals(p.mesh)
        ao = np.empty(len(p.mesh.v))
        for i, (q, k) in enumerate(zip(p.mesh.v, n)):
            hit = total = 0
            o = Vector(q + k * reach * .02)
            for d in dirs:
                w = d.dot(k)
                if w < 0:
                    d, w = -d, -w
                total += w
                got = tree.ray_cast(o, Vector(d), reach)
                if got[0] is not None:
                    hit += w * (1 - got[3] / reach) ** .5
            ao[i] = 1 - hit / max(total, 1e-6)
        ao = np.nan_to_num(ao, nan=1)
        p.mesh.c = p.mesh.c * (floor + (1 - floor) * np.clip(ao * 1.08, 0, 1) ** 1.2)[:, None]


def triangulated(part):
    """Split normals by angle, then return flat arrays: pos, nor, col, idx."""
    ob = part.mesh.object(part.name)
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.shade_smooth()
    if part.angle:
        me.set_sharp_from_angle(angle=part.angle)
    nor = np.empty(len(me.loops) * 3, 'f')
    me.corner_normals.foreach_get('vector', nor)
    nor = nor.reshape(-1, 3)
    vi = np.empty(len(me.loops), 'i')
    me.loops.foreach_get('vertex_index', vi)
    seen, idx, pos, nn, cc = {}, [], [], [], []
    for l, i in enumerate(vi):
        key = (int(i), tuple(np.round(nor[l], 2)))
        if key not in seen:
            seen[key] = len(pos)
            pos.append(part.mesh.v[i])
            nn.append(nor[l])
            cc.append(part.mesh.c[i])
        idx.append(seen[key])
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return np.array(pos), np.array(nn), np.clip(np.array(cc), 0, 1), np.array(idx)


def clean():
    bpy.ops.wm.read_factory_settings(use_empty=True)
