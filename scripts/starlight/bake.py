#!/usr/bin/env python3
"""blender -b --factory-startup -P scripts/starlight/bake.py -- <work folder> [people|set]

Writes public/starlight/{couture,cast}.glb and the painted atlases."""
import json, subprocess, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path[:0] = [str(HERE)]
import numpy as np
from figure import BONES, PARENT, Figure, normals, tri
from cloth import Cloth, Tailor
from people import CAST, People
import wardrobe

WORK = Path(sys.argv[sys.argv.index("--") + 1]).expanduser() / "build"; OUT = HERE.parent.parent / "public/starlight"; WORK.mkdir(parents=True, exist_ok=True); (OUT / "tex").mkdir(parents=True, exist_ok=True)


class Skinned:
    """One GLB: a shared skeleton with identity rest rotations and many skinned meshes."""
    def __init__(s, P): s.bin = bytearray(); s.P = P; s.j = dict(asset=dict(version="2.0", generator="starlight"), scene=0, scenes=[dict(nodes=[0])], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[dict(name="m")]); s.bones()
    def acc(s, a, kind, comp, norm=False, target=34962, bounds=False):
        while len(s.bin) % 4: s.bin.append(0)
        s.j["bufferViews"].append({**dict(buffer=0, byteOffset=len(s.bin), byteLength=a.nbytes), **({"target": target} if target else {})}); s.bin += a.tobytes(); d = dict(bufferView=len(s.j["bufferViews"]) - 1, componentType=comp, count=len(a) if target != 34963 else a.size, type=kind)
        if norm: d["normalized"] = True
        if bounds: d["min"], d["max"] = a.min(0).tolist(), a.max(0).tolist()
        s.j["accessors"].append(d); return len(s.j["accessors"]) - 1
    def bones(s):
        for i, (b, p) in enumerate(zip(BONES, PARENT)): s.j["nodes"].append(dict(name=b, translation=(s.P[i] - (s.P[p] if p >= 0 else 0)).tolist()))
        for i, p in enumerate(PARENT):
            if p >= 0: s.j["nodes"][p].setdefault("children", []).append(i)
        m = np.tile(np.eye(4, dtype=np.float32), (len(BONES), 1, 1)); m[:, 3, :3] = -s.P; s.j["skins"] = [dict(joints=list(range(len(BONES))), skeleton=0, inverseBindMatrices=s.acc(m.reshape(-1, 16), "MAT4", 5126, target=None))]
    def add(s, name, c):
        t = tri(c.f); area = np.linalg.norm(np.cross(c.v[t[:, 1]] - c.v[t[:, 0]], c.v[t[:, 2]] - c.v[t[:, 0]]), axis=1); t = t[area > 1e-10]
        # Smooth across duplicated seams.
        n = np.zeros_like(c.v); f = np.cross(c.v[t[:, 1]] - c.v[t[:, 0]], c.v[t[:, 2]] - c.v[t[:, 0]]); [np.add.at(n, t[:, i], f) for i in range(3)]; key = np.round(np.concatenate([c.v * 2e4, np.sign(np.round(n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12) * 1.2))], 1)).astype(np.int64); _, back = np.unique(key, axis=0, return_inverse=True); back = np.asarray(back).reshape(-1); g = np.zeros((back.max() + 1, 3)); np.add.at(g, back, n); n = g[back]; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        if getattr(c, "like", None):  # Split skin keeps the shading of the whole body across its seams.
            ref, rn = c.like
            for i in range(0, len(c.v), 512):
                d = np.linalg.norm(c.v[i:i + 512, None] - ref[None], axis=2); near = np.argsort(d, 1)[:, :3]; dd = np.take_along_axis(d, near, 1); k = 1 / (dd + 1e-5); m = (rn[near] * k[..., None]).sum(1); m /= np.linalg.norm(m, axis=1, keepdims=True) + 1e-9; ok = dd[:, 0] < .012; n[i:i + 512][ok] = m[ok]
        order = np.argsort(-c.w, 1)[:, :4]; w = np.take_along_axis(c.w, order, 1); w /= w.sum(1, keepdims=True); q = np.round(w * 255).astype(int); q[:, 0] += 255 - q.sum(1); order = np.where(q > 0, order, 0)
        a = dict(POSITION=s.acc(c.v.astype("<f4"), "VEC3", 5126, bounds=True), NORMAL=s.acc(n.astype("<f4"), "VEC3", 5126), TEXCOORD_0=s.acc(c.uv.astype("<f4"), "VEC2", 5126), COLOR_0=s.acc(np.round(np.clip(c.paint * [.85, 1, .75, 1], 0, 1) * 255).astype(np.uint8), "VEC4", 5121, True), JOINTS_0=s.acc(order.astype(np.uint8), "VEC4", 5121), WEIGHTS_0=s.acc(q.astype(np.uint8), "VEC4", 5121, True))
        s.j["meshes"].append(dict(name=name, primitives=[dict(attributes=a, indices=s.acc(t.astype("<u4").reshape(-1, 3), "SCALAR", 5125, target=34963), material=0)])); s.j["nodes"].append(dict(name=name, mesh=len(s.j["meshes"]) - 1, skin=0)); s.j["scenes"][0]["nodes"].append(len(s.j["nodes"]) - 1); print(f"  {name:12s} {len(c.v):6d} v {len(t):6d} t")
    def write(s, path, simplify=None):
        raw = WORK / (path.stem + "_raw.glb"); s.j["buffers"] = [dict(byteLength=len(s.bin))]; js = json.dumps(s.j, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4); s.bin += b"\0" * (-len(s.bin) % 4); raw.write_bytes(b"glTF" + np.array([2, 28 + len(js) + len(s.bin), len(js)], "<u4").tobytes() + b"JSON" + js + np.array([len(s.bin)], "<u4").tobytes() + b"BIN\0" + bytes(s.bin)); cur = raw
        steps = [["weld"]] + ([["simplify", "--ratio", str(simplify[0]), "--error", str(simplify[1]), "--lock-border", "true"]] if simplify else []) + [["meshopt", "--level", "high", "--quantize-position", "14", "--quantize-normal", "8", "--quantize-texcoord", "12", "--quantization-volume", "scene"]]
        for i, cmd in enumerate(steps): nxt = path if i == len(steps) - 1 else WORK / f"{path.stem}_{i}.glb"; subprocess.run(["gltf-transform", cmd[0], str(cur), str(nxt), *cmd[1:]], check=True, stdout=subprocess.DEVNULL); cur = nxt
        print(path.name, path.stat().st_size)


def guest(keep, *layers, cell=.0135):
    """A front-row guest: a dressed figure filled into voxels, skinned as one closed surface and
    reduced for instancing. The first texture coordinate is skin .1, hair .3 or clothes .6."""
    import bpy
    from mathutils.kdtree import KDTree
    pts, kinds, ws = [], [], []; rng = np.random.default_rng(4)
    for kind, c in layers:
        t = tri(c.f); a, b_, d = c.v[t[:, 0]], c.v[t[:, 1]], c.v[t[:, 2]]; n = np.minimum(np.ceil(np.linalg.norm(np.cross(b_ - a, d - a), axis=1) / (cell * .5) ** 2).astype(int), 400) + 1; i = np.repeat(np.arange(len(t)), n); r = np.sqrt(rng.random(len(i)))[:, None]; q = rng.random(len(i))[:, None]; k = np.concatenate([1 - r, r * (1 - q), r * q], 1)
        pts.append((c.v[t[i]] * k[..., None]).sum(1)); ws.append((c.w[t[i]] * k[..., None]).sum(1)); kinds.append(np.full(len(i), kind))
    pts, ws, kinds = map(np.concatenate, (pts, ws, kinds)); lo = pts.min(0) - cell * 3; g = ((pts - lo) / cell).astype(int); solid = np.zeros(g.max(0) + 4, bool); solid[tuple(g.T)] = True
    def grow(m): o = m.copy(); o[1:] |= m[:-1]; o[:-1] |= m[1:]; o[:, 1:] |= m[:, :-1]; o[:, :-1] |= m[:, 1:]; o[:, :, 1:] |= m[:, :, :-1]; o[:, :, :-1] |= m[:, :, 1:]; return o
    solid = grow(solid); air = np.zeros_like(solid); air[:, -1] = True; air[0, 4:] = air[-1, 4:] = True
    while True:
        more = grow(air) & ~solid; more[:, :3] &= air[:, :3]
        if (more == air).all(): break
        air = more
    full = ~air; full[:, :3] = False; quads = []
    for ax in range(3):  # One quad wherever filled meets air.
        for sign in (1, -1):
            side = np.roll(full, -sign, ax); c = np.argwhere(full & ~side); c[:, ax] += sign > 0; u, w = np.eye(3, dtype=int)[(ax + 1) % 3], np.eye(3, dtype=int)[(ax + 2) % 3]; q = np.stack([c, c + u, c + u + w, c + w], 1); quads.append(q if sign > 0 else q[:, ::-1])
    q = np.concatenate(quads); v, f = np.unique(q.reshape(-1, 3), axis=0, return_inverse=True); f = np.asarray(f).reshape(-1, 4); v = v * cell + lo; e = np.unique(np.sort(np.concatenate([f[:, [i, (i + 1) % 4]] for i in range(4)]), 1), axis=0); deg = np.bincount(e.ravel(), minlength=len(v))[:, None]
    for step in range(12):  # Taubin smoothing keeps the volume.
        m = np.zeros_like(v); np.add.at(m, e[:, 0], v[e[:, 1]]); np.add.at(m, e[:, 1], v[e[:, 0]]); v = v + (m / deg - v) * (.55 if step % 2 == 0 else -.52)
    me = bpy.data.meshes.new("guest"); me.from_pydata(v.tolist(), [], f.tolist()); ob = bpy.data.objects.new("guest", me); bpy.context.collection.objects.link(ob); mod = ob.modifiers.new("less", "DECIMATE"); mod.ratio = keep / (2 * len(f))
    small = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); small.calc_loop_triangles(); v = np.array([p.co[:] for p in small.vertices]); t = [list(p.vertices) for p in small.loop_triangles]; tree = KDTree(len(pts)); [tree.insert(p, i) for i, p in enumerate(pts)]; tree.balance()
    normal = normals(v, np.array(t)); near = np.array([tree.find(p + n * cell)[1] for p, n in zip(v, normal)]); uv = np.stack([kinds[near], np.zeros(len(v))], 1); return Cloth(v, ws[near], uv, t)


def main():
    F = Figure(); T = Tailor(F)
    g = Skinned(F.P)
    for n, make in wardrobe.PIECES.items(): g.add(n, make(T))
    g.write(OUT / "couture.glb", (.72, .0006))
    p = People(F, WORK); g = Skinned(F.P); body = p.body(T); heads = {}
    for n, c in body.items(): g.add("body_" + n, c)
    for who in CAST:
        skin, hair = heads[who] = p.head(who); g.add(who + "_head", skin); g.add(who + "_hair", hair)
        for k in ("face", "hair"): f = WORK / f"{who}_{k}.webp"; (OUT / "tex" / f.name).write_bytes(f.read_bytes()); print(f.name, f.stat().st_size)
    for n, who, outfit, bare in (("guest_a", "celine", "cyber", ("hands",)), ("guest_b", "ren", "suit", ("hands",)), ("guest_c", "amara", "gown", ("shoulders", "upperarms"))):
        g.add(n, guest(1900, (.1, heads[who][0]), (.3, heads[who][1]), (.6, wardrobe.PIECES[outfit](T)), *((.1, body[b]) for b in bare)))
    g.write(OUT / "cast.glb", (.6, .0004))


main()
