#!/usr/bin/env python3
"""blender -b --factory-startup -P scripts/starlight/bake.py -- <work folder> [couture|cast]

Writes public/starlight/{couture,cast}.glb and the painted atlases."""
import json, subprocess, sys
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path[:0] = [str(HERE)]
import numpy as np
from figure import BONES, PARENT, Figure, tri
from cloth import Cloth, Tailor
from people import CAST, People
import guests, wardrobe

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


def plain(c):
    """The skin of a painted head without its eyeballs, welded for reduction."""
    keep = Cloth(c.v, c.w, c.uv * 0, [f for f in c.f if c.uv[f][:, 1].mean() < .84]); key = np.round(keep.v * 1e5).astype(int); _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True); back = np.asarray(back).reshape(-1); f = [[back[i] for i in q] for q in keep.f]; f = [[i for k, i in enumerate(q) if i != q[k - 1]] for q in f]; return Cloth(keep.v[first], keep.w[first], keep.uv[first], [q for q in f if len(q) > 2]).compact()


def main():
    F = Figure(); T = Tailor(F); only = sys.argv[-1] if sys.argv[-1] in ("couture", "cast") else None
    if only != "cast":
        g = Skinned(F.P)
        for n, make in wardrobe.PIECES.items(): g.add(n, make(T))
        g.write(OUT / "couture.glb", (.72, .0006))
    if only == "couture": return
    p = People(F, WORK); g = Skinned(F.P); body = p.body(T); heads = {}
    for n, c in body.items(): g.add("body_" + n, c)
    for who in CAST:
        skin, hair = heads[who] = p.head(who); g.add(who + "_head", skin); g.add(who + "_hair", hair)
        for k in ("face", "hair"): f = WORK / f"{who}_{k}.webp"; (OUT / "tex" / f.name).write_bytes(f.read_bytes()); print(f.name, f.stat().st_size)
    legs, arms, shins, feet = (T.skin.clip(f) for f in (lambda c: 1.20 - c.v[:, 1], lambda c: T.arm(c) - .5, lambda c: .84 - c.v[:, 1], lambda c: .20 - c.v[:, 1])); trunk = lambda c: .5 - T.arm(c)
    dress = T.shell(lambda c: np.minimum.reduce([1.80 - c.v[:, 1], c.v[:, 1] - .80, trunk(c)]), .012); shirt = T.shell(lambda c: np.minimum.reduce([1.92 - c.v[:, 1], c.v[:, 1] - 1.45, trunk(c)]), .004); collar = T.skin.clip(lambda c: np.minimum(c.v[:, 1] - 1.74, 1.96 - c.v[:, 1])); bare = arms.clip(lambda c: 9 - 0 * c.v[:, 1])
    g.add("guest_a", guests.guest(F, "a", plain(heads["celine"][0]), [(guests.CLOTH, dress), (guests.SKIN, collar), (guests.SKIN, bare), (guests.SKIN, shins), (guests.SHOE, feet)]))
    g.add("guest_b", guests.guest(F, "b", plain(heads["ren"][0]), [(guests.CLOTH, wardrobe.PIECES["suit"](T)), (guests.SHIRT, shirt), (guests.SKIN, collar), (guests.SKIN, body["hands"]), (guests.SHOE, feet)]))
    g.write(OUT / "cast.glb", (.6, .0004))


main()
