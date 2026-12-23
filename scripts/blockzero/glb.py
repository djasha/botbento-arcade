"""Minimal GLB writer: welds identical quantised vertices, which Blender's
exporter cannot do once lightmap coordinates split every face."""
import json, struct
import numpy as np


def triangles(faces):
    out, src = [], []
    for k, f in enumerate(faces):
        for i in range(1, len(f) - 1): out.append((f[0], f[i], f[i + 1])); src.append(k)
    return np.array(out, np.int64), np.array(src, np.int64)


class Writer:
    def __init__(s): s.bin = bytearray(); s.j = dict(asset=dict(version="2.0", generator="blockzero"), scene=0, scenes=[dict(nodes=[])], nodes=[], meshes=[], materials=[], accessors=[], bufferViews=[], images=[], textures=[], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], extensionsUsed=["KHR_mesh_quantization"], extensionsRequired=["KHR_mesh_quantization"])
    def view(s, data, target=None, stride=None):
        while len(s.bin) % 4: s.bin.append(0)
        v = dict(buffer=0, byteOffset=len(s.bin), byteLength=len(data)); s.bin += data
        if target: v["target"] = target
        if stride: v["byteStride"] = stride
        s.j["bufferViews"].append(v); return len(s.j["bufferViews"]) - 1
    def accessor(s, a, kind, comp, normalized=False, target=34962, bounds=False):
        stride = (a.shape[1] * a.itemsize + 3) // 4 * 4 if a.ndim > 1 else None
        if stride and stride != a.shape[1] * a.itemsize: pad = np.zeros((len(a), stride // a.itemsize), a.dtype); pad[:, :a.shape[1]] = a; raw = pad.tobytes()
        else: raw = a.tobytes()
        v = dict(bufferView=s.view(raw, target, stride if target == 34962 else None), componentType=comp, count=len(a), type=kind)
        if normalized: v["normalized"] = True
        if bounds: v["min"], v["max"] = a.min(0).tolist(), a.max(0).tolist()
        s.j["accessors"].append(v); return len(s.j["accessors"]) - 1
    def texture(s, path):
        for i, im in enumerate(s.j["images"]):
            if im["name"] == path.split("/")[-1][:-5]: return i
        if "EXT_texture_webp" not in s.j["extensionsUsed"]: s.j["extensionsUsed"].append("EXT_texture_webp"); s.j["extensionsRequired"].append("EXT_texture_webp")
        s.j["images"].append(dict(name=path.split("/")[-1][:-5], mimeType="image/webp", bufferView=s.view(open(path, "rb").read()))); s.j["textures"].append(dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=len(s.j["images"]) - 1)))); return len(s.j["textures"]) - 1
    def material(s, name, diff=None, normal=None, arm=None, rough=.8, metal=0, **extra):
        p = dict(roughnessFactor=1 if arm else rough, metallicFactor=1 if arm else metal); m = dict(name=name, pbrMetallicRoughness=p, **extra)
        if diff: p["baseColorTexture"] = dict(index=s.texture(diff))
        if arm: p["metallicRoughnessTexture"] = dict(index=s.texture(arm)); m["occlusionTexture"] = dict(index=s.texture(arm))
        if normal: m["normalTexture"] = dict(index=s.texture(normal))
        s.j["materials"].append(m); return len(s.j["materials"]) - 1
    def mesh(s, name, v, n, faces, mat, uv=None, uv2=None, color=None, matrix=None, parent=None, extra=None, panels=None):
        """All arrays are per corner. mat is per face."""
        v = np.asarray(v, np.float64); lo, hi = v.min(0), v.max(0); half = float((hi - lo).max() / 2) or 1; mid = (lo + hi) / 2
        cols = [np.round((v - mid) / half * 32767).astype(np.int16), np.round(np.clip(np.asarray(n), -1, 1) * 127).astype(np.int16)]
        if uv is not None: cols.append(np.round(np.clip(np.asarray(uv), 0, 1) * 65535).astype(np.uint16).view(np.int16))
        if uv2 is not None: cols.append(np.round(np.clip(np.asarray(uv2), 0, 1) * 65535).astype(np.uint16).view(np.int16))
        if color is not None: cols.append(np.round(np.clip(np.asarray(color), 0, 1) * 255).astype(np.int16))
        tri, src = triangles(faces); mat = np.asarray(mat)[src]; prims = []
        for m in sorted(set(mat.tolist())):
            t = tri[mat == m]; ids, inv = np.unique(t.ravel(), return_inverse=True); flat = np.concatenate([c[ids] for c in cols], 1)
            panel = panels is not None and m in panels[0]
            if panel: flat = np.concatenate([flat, np.round(panels[1][ids]*65535).astype(np.uint16).view(np.int16)], 1)
            uniq, back = np.unique(flat, axis=0, return_inverse=True); back = np.asarray(back).reshape(-1); index = back[np.asarray(inv).reshape(-1)].reshape(-1, 3)
            index = index[(index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 0] != index[:, 2])]; at = 6
            a = dict(POSITION=s.accessor(uniq[:, :3].copy(), "VEC3", 5122, True, bounds=True), NORMAL=s.accessor(uniq[:, 3:6].astype(np.int8), "VEC3", 5120, True))
            if uv is not None: a["TEXCOORD_0"] = s.accessor(uniq[:, at:at + 2].copy().view(np.uint16), "VEC2", 5123, True); at += 2
            if uv2 is not None: a["TEXCOORD_1"] = s.accessor(uniq[:, at:at + 2].copy().view(np.uint16), "VEC2", 5123, True); at += 2
            if color is not None: a["COLOR_0"] = s.accessor(uniq[:, at:at+4].astype(np.uint8), "VEC4", 5121, True)
            if panel: a["TEXCOORD_2"] = s.accessor(uniq[:, -2:].copy().view(np.uint16), "VEC2", 5123, True)
            big = len(uniq) > 65535; idx = index.astype(np.uint32 if big else np.uint16).ravel(); prims.append(dict(attributes=a, indices=s.accessor(idx, "SCALAR", 5125 if big else 5123, target=34963), material=int(m)))
            s.stats = getattr(s, "stats", []) + [(name, s.j["materials"][m]["name"], len(index), len(uniq))]
        s.j["meshes"].append(dict(name=name, primitives=prims)); node = dict(name=name, mesh=len(s.j["meshes"]) - 1, translation=mid.tolist(), scale=[half] * 3)
        if extra: node["extras"] = extra
        s.j["nodes"].append(node); i = len(s.j["nodes"]) - 1
        if parent is None: s.j["scenes"][0]["nodes"].append(i)
        else: s.j["nodes"][parent].setdefault("children", []).append(i)
        return i
    def skinned(s, name, v, n, uv, joints, weights, index, mat, bones, parents, inverse):
        """Skinned mesh with float positions; gltf-transform quantises it with the bind matrices."""
        flat = np.concatenate([np.round(v * 1e5), np.round(n * 127), np.round(uv * 65535), joints, np.round(weights * 255)], 1).astype(np.int64); uniq, first, back = np.unique(flat, axis=0, return_index=True, return_inverse=True); index = np.asarray(back).reshape(-1)[np.asarray(index).ravel()]
        w = np.round(weights[first] * 255).astype(np.int64); w[:, 0] += 255 - w.sum(1); a = dict(POSITION=s.accessor(v[first].astype(np.float32), "VEC3", 5126, bounds=True), NORMAL=s.accessor(np.round(n[first] * 127).astype(np.int8), "VEC3", 5120, True), TEXCOORD_0=s.accessor(np.round(np.clip(uv[first], 0, 1) * 65535).astype(np.uint16), "VEC2", 5123, True), JOINTS_0=s.accessor(joints[first].astype(np.uint8), "VEC4", 5121), WEIGHTS_0=s.accessor(w.astype(np.uint8), "VEC4", 5121, True))
        s.j["meshes"].append(dict(name=name, primitives=[dict(attributes=a, indices=s.accessor(index.astype(np.uint16), "SCALAR", 5123, target=34963), material=mat)])); start = len(s.j["nodes"]); locals_ = {}
        for i, (b, p) in enumerate(zip(bones, parents)):
            world = np.linalg.inv(inverse[i]); at = world[:3, 3] - (np.linalg.inv(inverse[p])[:3, 3] if p >= 0 else 0); s.j["nodes"].append(dict(name=b, translation=at.tolist()))
        for i, p in enumerate(parents):
            if p >= 0: s.j["nodes"][start + p].setdefault("children", []).append(start + i)
            else: s.j["scenes"][0]["nodes"].append(start + i)
        s.j["skins"] = [dict(joints=[start + i for i in range(len(bones))], inverseBindMatrices=s.accessor(np.array(inverse).transpose(0, 2, 1).reshape(-1, 16).astype(np.float32), "MAT4", 5126, target=None))]; s.j["nodes"].append(dict(name=name, mesh=len(s.j["meshes"]) - 1, skin=0)); s.j["scenes"][0]["nodes"].append(len(s.j["nodes"]) - 1); print("SKINNED", name, len(index) // 3, "tris", len(uniq), "verts")
    def empty(s, name, p=(0, 0, 0), parent=None, extra=None):
        node = dict(name=name, translation=[float(q) for q in p])
        if extra: node["extras"] = extra
        s.j["nodes"].append(node); i = len(s.j["nodes"]) - 1
        if parent is None: s.j["scenes"][0]["nodes"].append(i)
        else: s.j["nodes"][parent].setdefault("children", []).append(i)
        return i
    def save(s, path):
        for k in ("images", "textures"):
            if not s.j[k]: del s.j[k]
        s.j["buffers"] = [dict(byteLength=len(s.bin))]; js = json.dumps(s.j, separators=(",", ":")).encode(); js += b" " * (-len(js) % 4); b = bytes(s.bin) + b"\0" * (-len(s.bin) % 4)
        with open(path, "wb") as f: f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(js) + len(b)) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(b), 0x004E4942) + b)
