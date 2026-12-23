"""Retarget Rocketbox in bind space. The source directory contains av/ and
hands/ (the build-blockzero-hands intermediates and solved grips). Set
BZ_PYTHON to an isolated Python with NumPy, OpenCV and Pillow installed.
"""

import json
import math
import os
import subprocess
from pathlib import Path

import bpy
import glb
import numpy as np
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree
from rocketbox_layout import CAST, TILES


def reduce_mesh(v, f, uv, w, budget):
    """Collapse in posed space, interpolating UVs and skin weights together."""
    if len(f) > budget:
        mesh = bpy.data.meshes.new("cloth")
        mesh.from_pydata((v * 0.001).tolist(), [], f.tolist())
        mesh.uv_layers.new().data.foreach_set("uv", np.ascontiguousarray(uv, np.float32).ravel())
        obj = bpy.data.objects.new("cloth", mesh)
        bpy.context.collection.objects.link(obj)
        # Preserve topology through the collapse. A nearest-surface transfer
        # can pick up the other leg's weights at tight inner-thigh folds.
        groups = [obj.vertex_groups.new(name=str(b)) for b in range(w.shape[1])]
        for j, b in zip(*np.nonzero(w > 0.0001)):
            groups[b].add([int(j)], float(min(1, w[j, b])), "REPLACE")
        dec = obj.modifiers.new("reduce", "DECIMATE")
        dec.ratio = budget / len(f)
        dec.use_collapse_triangulate = True
        evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        result = evaluated.data
        v = np.array([p.co[:] for p in result.vertices]) * 1000
        f = np.array([t.vertices[:] for t in result.polygons])
        uv = np.array([p.uv[:] for p in result.uv_layers[0].data]).reshape(-1, 3, 2)
        w = np.zeros((len(v), len(groups)))
        for j, p in enumerate(result.vertices):
            for group in p.groups:
                w[j, group.group] = group.weight
        w /= np.maximum(0.0001, w.sum(1, keepdims=True))
        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(mesh)
    corners, index = np.unique(np.column_stack([f.ravel(), uv.reshape(-1, 2)]), axis=0, return_inverse=True)
    ids = corners[:, 0].astype(int)
    return v[ids], index.reshape(-1, 3), corners[:, 1:], w[ids]


def read_arm(path):
    """Read the numeric buffers written by hand_mesh.save before meshopt."""
    from hand_mesh import BONES as fingers
    from hand_mesh import PARENT

    buf = path.read_bytes()
    end = 20 + int.from_bytes(buf[12:16], "little")
    doc = json.loads(buf[20:end])

    def read(idx):
        a = doc["accessors"][idx]
        view = doc["bufferViews"][a["bufferView"]]
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        typ = np.dtype({5126: "<f4", 5123: "<u2", 5121: "u1"}[a["componentType"]])
        offset = end + 8 + view["byteOffset"] + a.get("byteOffset", 0)
        return np.ndarray(
            (a["count"], width),
            typ,
            buf,
            offset,
            (view.get("byteStride", width * typ.itemsize), typ.itemsize),
        )

    nodes = {n["name"]: n for n in doc["nodes"]}
    heads = np.array([nodes[b]["translation"] for b in fingers])
    for b, j in enumerate(PARENT):
        if j >= 0:
            heads[b] += heads[j]
    axes = nodes["hands"]["extras"]
    mesh = doc["meshes"][0]["primitives"][0]
    attr = mesh["attributes"]
    v = read(attr["POSITION"]) * 1000
    f = read(mesh["indices"]).reshape(-1, 3)
    uv = read(attr["TEXCOORD_0"]) / 65535
    j = read(attr["JOINTS_0"])
    w = read(attr["WEIGHTS_0"]) / 255
    weights = np.zeros((len(j), len(fingers)))
    np.add.at(weights, (np.arange(len(j))[:, None], j), w)
    # Weld the UV and hard-normal seams for decimation, retain corner UVs.
    take = f[(v[f, 0].max(1) > -25) & (uv[f, 1].max(1) < 0.755)]
    _, ids, idx = np.unique(np.round(v * 10), axis=0, return_index=True, return_inverse=True)
    tri = idx.ravel()[take]
    good = np.diff(np.sort(tri), axis=1).min(1) > 0
    return (v[ids], tri[good], uv[take[good]], weights[ids]), heads, axes


def grip_library(src):
    solved = json.loads((src / "hands/grips.json").read_text())
    poses = {}
    sockets = {}
    for gun, variants in solved.items():
        sockets[gun] = {}
        for key in ("right", "left", "foregrip", "angled"):
            if key not in variants:
                continue
            g = variants[key]
            right = key == "right"
            name = f"{gun}_{key}"
            poses[name] = (g["a"], right)
            # Reflect the right hand in local space, and the wrist in gun space.
            p = np.array(g["p"]) * ([-1, 1, 1] if right else 1)
            q = np.array(g["q"]) * ([1, -1, -1, 1] if right else 1)
            sockets[gun][key] = dict(p=p.tolist(), q=q.tolist(), name=name)
    poses["open"] = (np.zeros((19, 2)), False)
    poses["openR"] = (np.zeros((19, 2)), True)
    poses["fist"] = poses["bx14_foregrip"]
    return poses, sockets


def bake_grips(W, src, work):
    from hand_mesh import PARENT, unit

    mesh, heads, axes = read_arm(src / "hands/hands_raw.glb")
    poses, _ = grip_library(src)
    paint = W.material("field", *[str(work / (key + ".webp")) for key in ("field", "field_nor", "field_arm")])
    for suffix, budget in [("", 916), ("_far", 216)]:
        v, f, uv, w = reduce_mesh(*mesh, budget)
        print("GLOVE", suffix, len(v), "verts", len(f), "tris")
        v *= 0.001
        for name, (angles, right) in poses.items():
            matrices = []
            for b, parent in enumerate(PARENT):
                m = Matrix.Identity(4)
                if parent >= 0:
                    curl, spread = np.radians(angles[b])
                    # Seat the little finger against the rifle grip below the ring finger.
                    if name == "bx14_right" and b in (17, 18):
                        curl += math.radians(15)
                    m = (
                        matrices[parent]
                        @ Matrix.Translation(heads[b])
                        @ Matrix.Rotation(spread, 4, Vector(axes["spread"][b]))
                        @ Matrix.Rotation(curl, 4, Vector(axes["curl"][b]))
                        @ Matrix.Translation(-heads[b])
                    )
                matrices.append(m)
            M = (w @ np.array(matrices).reshape(len(matrices), 16)).reshape(-1, 4, 4)
            p = np.einsum("ijk,ik->ij", M[:, :3, :3], v) + M[:, :3, 3]
            tri = p[f]
            normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            _, idx = np.unique(v, axis=0, return_inverse=True)
            n = np.zeros_like(p)
            for j in range(3):
                np.add.at(n, idx.ravel()[f[:, j]], normal)
            n = unit(n[idx.ravel()])
            if right:
                p[:, 0] *= -1
                n[:, 0] *= -1
            colours = np.full((len(v), 4), 1.0)
            colours[:, 3] = 0.36
            W.mesh(
                "glove_" + name + suffix,
                p,
                n,
                f[:, ::-1] if right else f,
                [paint] * len(f),
                uv=uv,
                color=colours,
            )


def atlas_uv(i, key, uv):
    x, y, w, h = TILES[key]
    return (np.array(uv) * [w, h] + [x + i % 2 * 2048, y + i // 2 * 2048]) / 4096


def cuff(i, bind, wrist, far):
    """A rib-knit seal bridges the cut sleeve and the separate posed glove."""
    side = 1 if wrist == 9 else -1
    steps = 8 if far else 18
    rows = (
        [(-0.041, 0.041), (-0.012, 0.038), (0.005, 0.028)]
        if far
        else [
            (-0.046, 0.032),
            (-0.042, 0.041),
            (-0.039, 0.043),
            (-0.036, 0.041),
            (-0.015, 0.039),
            (-0.011, 0.041),
            (-0.007, 0.039),
            (0.006, 0.031),
            (0.009, 0.019),
        ]
    )
    v, uv, f = [], [], []
    for k, (x, r) in enumerate(rows):
        for j in range(steps + 1):
            a = j * math.tau / steps
            v.append(bind[wrist] + [side * x, r * math.cos(a), side * r * math.sin(a)])
            uv.append([0.04 + 0.92 * j / steps, 0.01 + 0.215 * k / (len(rows) - 1)])
            if j and k:
                b = len(v) - 1
                c = b - steps - 1
                f.extend([(c - 1, c, b), (c - 1, b, b - 1)])
    w = np.zeros((len(v), 22))
    w[:, wrist - 1] = 1
    return np.array(v), np.array(f), atlas_uv(i, "scarf" if i == 0 else "trim", uv), w


def kit(i, body, far):
    """Fit sewn pieces to the posed garment, then bind them to the underlying segment."""
    from mathutils.bvhtree import BVHTree

    p, f, _, _ = body
    surface = BVHTree.FromPolygons(p * 0.001, f, all_triangles=True)
    v, uv, faces, weights = [], [], [], []

    def grid(rows, cols, chart, point, bone, reverse=False):
        for r in range(rows + 1):
            for c in range(cols + 1):
                u, t = c / cols, r / rows
                v.append(point(u, t))
                uv.append([0.004 + 0.992 * u, (chart[0] + 2 + (chart[1] - 4) * t) / 512])
                weights.append(bone)
                if r and c:
                    b = len(v) - 1
                    a = b - cols - 1
                    pair = [(a - 1, a, b), (a - 1, b, b - 1)]
                    faces.extend([tri[::-1] for tri in pair] if reverse else pair)

    for side, arm in [(1, 7), (-1, 15)]:

        def band(u, t):
            x = 0.298 + 0.071 * t
            a = math.tau * u
            ray = Vector((0, math.cos(a), side * math.sin(a)))
            center = Vector((side * x, 1.445, -0.065))
            hit = surface.ray_cast(center + ray * 0.114, -ray, 0.09)[0]
            radius = min(0.103, max(0.063, (hit - center).length if hit else 0.072))
            return center + ray * (radius + (0.009 if far else 0.005))

        first = len(v)
        grid(1 if far else 5, 10 if far else 28, (128, 112), band, arm)
        if not far:
            rings = np.array(v[first:]).reshape(6, 29, 3)[:, :28]
            smooth = 0.5 * rings + 0.25 * (np.roll(rings, 1, 1) + np.roll(rings, -1, 1))
            smooth[:, :, 1:] = 0.5 * smooth[:, :, 1:] + 0.5 * np.mean(smooth[:, :, 1:], axis=0)
            smooth[:, :, 1:] = [1.445, -0.065] + (smooth[:, :, 1:] - [1.445, -0.065]) * 1.035
            v[first:] = list(np.concatenate([smooth, smooth[:, :1]], 1).reshape(-1, 3))

        def shaft(u, t):
            a = math.tau * (u - 0.5)
            # Roll the padded top inward to meet the trouser leg and taper
            # into the original suede vamp at the ankle.
            if far:
                h, r = [(217, 64), (148, 64), (75, 53)][round(2*t)]
            else:
                h, r = [(209, 40), (218, 66), (210, 70), (191, 65),
                        (160, 63), (138, 61), (119, 64), (97, 60), (70, 51)][round(8*t)]
            r += 2 * math.sin(3*a + 8*t) + 1.5 * math.cos(7*a - 5*t)
            return (side * .089 + .001*r*math.sin(a), h*.001,
                    -.037 + .012*t + .00111*r*math.cos(a))

        grid(2 if far else 8, 8 if far else 18, (320, 192), shaft, arm + 4, True)
    # Place the front patch below the longer point of Dima’s scarf.
    chest = 1.282 if i == 1 else 1.365
    for side, width, height, y0 in [(1, 0.109, 0.054, chest), (-1, 0.20, 0.08, 1.345)]:

        def patch(u, t):
            x = (u - 0.5) * width
            y = y0 + (0.5 - t) * height
            return (x, y, side * (depth - 0.014 * (2 * u - 1) ** 2))

        # Sample the carrier once per panel to avoid conforming to tiny buckles.
        depths = []
        for x in np.linspace(-width * 0.46, width * 0.46, 9):
            for y in np.linspace(y0 - height * 0.45, y0 + height * 0.45, 5):
                hit = surface.ray_cast((x, y, 0.32 * side), (0, 0, -side), 0.32)[0]
                if hit:
                    depths.append(abs(hit.z) + 0.014 * (2 * x / width) ** 2)
        depth = np.percentile(depths, 97) + 0.006
        # Turn the binding down to meet the vest along the perimeter.
        if not far:
            for start, end in [((0, 0), (1, 0)), ((1, 0), (1, 1)), ((1, 1), (0, 1)), ((0, 1), (0, 0))]:

                def welt(u, t):
                    a, b = np.array(start) * (1 - u) + np.array(end) * u
                    x, y, z = patch(a, b)
                    return (x * (1 - 0.16 * t), y + (y0 - y) * t * 0.15, z - side * 0.06 * t)

                grid(1, 8 if start[1] == end[1] else 1, (240, 5), welt, 3, side == -1)
        grid(1, 3 if far else 8, (240, 80), patch, 3, side == 1)
    return np.array(v), np.array(faces), atlas_uv(i, "scarf" if i == 0 else "trim", uv), np.eye(22)[weights]


def scarf(i, far):
    v, uv, f = [], [], []
    wide = i == 1
    n = 12 if far else 28 if i == 2 else 40
    # height, half-width, depth, distance down the cloth
    rows = [
        (1467, 119, 146, 1),
        (1487, 134, 160, 0.84),
        (1500, 126, 148, 0.70),
        (1506, 113, 132, 0.63),
        (1518, 124, 150, 0.55),
        (1532, 119, 142, 0.45),
        (1537, 101, 121, 0.38),
        (1540, 113, 131, 0.31),
        (1556, 109, 126, 0.21),
        (1569, 99, 110, 0.14),
        (1570, 85, 98, 0.09),
        (1557, 65, 79, 0.04),
        (1500, 46, 56, 0),
    ]
    if far:
        rows = rows[::2]

    def point(a, row):
        h, w, d, t = row
        co = math.cos(a)
        si = math.sin(a)
        front = max(0, co)
        hem = t**2
        # Pull one corner right down over the engineer's chest.
        tip = max(0, 1 - abs(a - 0.07) / 1.54) ** 1.18
        fold = math.sin(4 * a + 7 * t) + 0.42 * math.sin(7 * a - 2 * t)
        w += fold * 4
        d += fold * 4
        if wide:
            w += 50 * hem
            d += (23 + 22 * front) * hem
            h -= 110 * tip * hem + 26 * (1 - t) + 4 - 27 * front**2 * (1 - hem)
            d += 21 * front * hem
        if i == 0:
            w *= 0.91
            d *= 0.96
        if i == 3:
            h += 8
            d *= 0.93
        h -= front**2 * (30 + 20 * t) + 9 * math.sin(a * 2 + t * 4) - 6 * fold
        return w * si, h, d * co - 14

    for q in range(4):
        for j, row in enumerate(rows):
            for r in range(n // 4 + 1):
                u = r / (n // 4)
                a = math.pi * ((q + u) * 0.5 - 1)
                v.append(point(a, row))
                uv.append(((16 + 480 * u) / 512, (16 + 480 * row[3]) / 512))
                if j and r:
                    b = len(v) - 1
                    c = b - n // 4 - 1
                    f.extend([(c - 1, c, b), (c - 1, b, b - 1)])
    v = np.array(v) * 0.001
    w = np.zeros((len(v), 22))
    w[:, 4] = np.clip((v[:, 1] - 1.42) / 0.11, 0, 1)
    w[:, 3] = 1 - w[:, 4]
    return v, np.array(f), atlas_uv(i, "trim" if i == 0 else "scarf", uv), w


def three(v):
    return np.array([v.x, v.z, -v.y])


def avatar(src, i, portrait, bind, expression):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path = src / "av" / CAST[i][portrait]
    bpy.ops.import_scene.fbx(filepath=str(next(path.glob("*.fbx"))), use_image_search=False, use_anim=False)
    obj = next(o for o in bpy.data.objects if o.type == "MESH" and "hipoly" in o.name)
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    mesh = obj.data
    names = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head"] + [
        s + " " + b
        for s in "LR"
        for b in ("Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0")
    ]
    joints = {b.name[6:]: three(rig.matrix_world @ b.head_local) for b in rig.data.bones}
    p = np.array([three(obj.matrix_world @ v.co) for v in mesh.vertices])
    eye = (joints["LEye"] + joints["REye"]) / 2
    head = p - eye + bind[5] + [0, 0.12, 0.086]
    w = np.zeros((len(p), 22))
    if portrait:
        # The facial rig and both eyeballs travel rigidly with the skull.
        # Blend only the bottom of the neck and the trailing hair into the jacket.
        w[:, 5] = np.clip((head[:, 1] - 1.48) / 0.105, 0, 1)
        w[:, 3] = 1 - w[:, 5]
        v = head
        for vertex in mesh.vertices:
            blink = gaze = 0.
            for group in vertex.groups:
                bone = obj.vertex_groups[group.group].name[6:]
                if bone.endswith("BlinkTop"):
                    blink += group.weight
                elif bone.endswith("BlinkBottom"):
                    blink -= .6 * group.weight
                elif bone in ("LEye", "REye"):
                    gaze += group.weight
            if blink or gaze:
                v[vertex.index, 1] -= .0024 * blink
                expression[tuple(np.round(v[vertex.index], 5))] = (blink, gaze)
    else:
        for vtx in mesh.vertices:
            for g in vtx.groups:
                name = obj.vertex_groups[g.group].name[6:]
                if "Finger" in name:
                    name = name[0] + " Hand"
                w[vtx.index, names.index(name) if name in names else 5] += g.weight
        w /= np.maximum(w.sum(1, keepdims=True), 1e-8)
        # Apply each segment's swing and axial stretch before blending. Retain
        # the original cross section and keep the vest and collar together.
        trunk = p.copy()
        trunk[:, 1] = np.interp(p[:, 1], [0, joints["Pelvis"][1], joints["Neck"][1], 2], [0, 0.917, 1.50, 2])
        trunk[:, 2] += 0.022 if i < 2 else -0.038
        v = trunk * w[:, :5].sum(1, keepdims=True) + head * w[:, 5, None]
        for j in range(6, 22):
            k = (j - 6) % 8
            a = joints[names[j]]
            if k == 0:
                q = trunk
            elif k in (1, 2, 4, 5):
                d = joints[names[j + 1]] - a
                t = bind[j + 1] - bind[j]
                rot = np.array(Vector(d).rotation_difference(Vector(t)).to_matrix())
                q = (p - a) @ rot.T + bind[j] + np.outer((p - a) @ d / (d @ d), t - rot @ d)
            elif k == 3:
                q = (p - a) @ rot.T + bind[j]
            else:
                q = p - joints[names[j - k + 6]] + bind[j - k + 6]
            v += q * w[:, j, None]
        # Cuffs follow forearms, leaving the separately posed gloves free.
        for j in (9, 17):
            w[:, j - 1] += w[:, j]
            w[:, j] = 0
    mesh.calc_loop_triangles()
    tex = np.array([t.uv[:] for t in mesh.uv_layers.active.data])
    tex[:, 1] = 1 - tex[:, 1]
    indices = []
    coords = []
    for m, material in enumerate(mesh.materials):
        key = material.name.split("_", 1)[1].split(".")[0]
        if portrait and key not in ("head", "opacity"):
            continue
        if not portrait and (key == "head" or key == "helmet" and i != 2):
            continue
        tris = [t for t in mesh.loop_triangles if t.material_index == m]
        f = np.array([t.vertices[:] for t in tris])
        uv = tex[np.array([t.loops[:] for t in tris])]
        if key == "opacity" and i == 1:
            # Tuck the square roots of the side locks into the hair mass.
            ids = np.unique(f)
            root = np.clip((v[ids, 1] - 1.68) / 0.064, 0, 1)
            v[ids, 0] *= 1 - 0.095 * root
        if key == "helmet":
            # Widen the webbing under Nabil's beard without stretching the shell.
            ids = np.unique(f)
            jaw = np.clip((1.675 - v[ids, 1]) / 0.07, 0, 1)
            v[ids, 2] += 0.007 * jaw * np.clip(v[ids, 2] / 0.075, 0, 1)
            v[ids, 0] *= 1 + 0.06 * jaw
        if key == "body":
            # Blouse the trouser hem over the suede shaft.
            for side in (-1, 1):
                ids = np.unique(f)
                leg = ids[(side * v[ids, 0] > 0) & (v[ids, 1] < 0.28) & (v[ids, 1] > 0.065)]
                h = v[leg, 1]
                center = np.array([side * 0.089, -0.037])
                delta = v[leg, ::2] - center
                ratio = np.minimum(1, 0.054 / np.maximum(0.001, np.linalg.norm(delta, axis=1)))
                taper = np.clip((0.23 - h) / 0.024, 0, 1) * np.clip((h - 0.065) / 0.055, 0, 1)
                v[leg, ::2] += (
                    delta * (taper * (ratio - 1) + 0.13 * np.exp(-(((h - 0.237) / 0.016) ** 2)))[:, None]
                )
            # Fold the high collar underneath the draped cotton.
            ids = np.unique(f)
            collar = ids[(v[ids, 1] > 1.49) & (abs(v[ids, 0]) < 0.115)]
            v[collar, 1] = 1.49 + 0.28 * (v[collar, 1] - 1.49)
            # Taper the cut edge into the cuff, including the watch on rolled sleeves.
            for wrist in (9, 17):
                edge = ids[(1 if wrist == 9 else -1) * v[ids, 0] > 0.68]
                radius = v[edge, 1:] - bind[wrist, 1:]
                t = np.clip((abs(v[edge, 0]) - 0.68) / 0.046, 0, 1)
                v[edge, 1:] -= radius * t[:, None] * 0.51
            keep = np.abs(v[f, 0]).mean(1) < 0.739
            f, uv = f[keep], uv[keep]
        indices.append(f)
        coords.append(atlas_uv(i, key, uv))
    ids, remap = np.unique(np.vstack(indices).ravel(), return_inverse=True)
    return v[ids] * 1000, remap.reshape(-1, 3), np.vstack(coords), w[ids]


def surface_data(writer, vertices, normals, faces, expression):
    """Bake short-range occlusion on the joined kit. Keep the eyelid and
    eyeball weights as two extra bytes rather than adding facial joints."""
    from mathutils.bvhtree import BVHTree
    tree = BVHTree.FromPolygons(vertices.tolist(), faces.tolist(), all_triangles=True)
    rays = []
    for j in range(36):
        y = (j + .5) / 18 - 1
        r = math.sqrt(1 - y*y)
        rays.append(Vector((r * math.sin(j*2.4), y, r * math.cos(j*2.4))))
    fields = {}
    for point, normal in zip(vertices, normals):
        key = tuple(np.round(point, 5))
        n = Vector(normal)
        origin = Vector(point) + n * .002
        shade = 0.
        for ray in rays:
            cosine = ray.dot(n)
            if cosine > 0:
                dist = tree.ray_cast(origin, ray, .115)[3]
                if dist is not None:
                    shade += cosine * (1 - dist / .115)
        blink, gaze = expression.get(key, (0, 0))
        fields[key] = (max(.42, 1 - shade * .081), .5 + .5 * blink, gaze)
    # Match the writer's welded position order before meshopt reorders it.
    attrs = writer.j["meshes"][-1]["primitives"][0]["attributes"]
    accessor = writer.j["accessors"][attrs["POSITION"]]
    offset = writer.j["bufferViews"][accessor["bufferView"]]["byteOffset"]
    pos = np.frombuffer(writer.bin, "<f4", accessor["count"]*3, offset).reshape(-1, 3).astype(float)
    data = np.array([fields.get(tuple(v), (1, .5, 0)) for v in np.round(pos, 5)])
    attrs["_DETAIL"] = writer.accessor(np.uint8(np.rint(data * 255)), "VEC3", 5121, True)


def emit(writer, mat, moves, name, parts, expression):
    vertices = []
    normals = []
    coords = []
    weights = []
    indices = []
    offset = 0
    for v, f, uv, w in parts:
        tri = v[f]
        face = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        _, idx = np.unique(np.round(v, 5), axis=0, return_inverse=True)
        n = np.zeros_like(v)
        for j in range(3):
            np.add.at(n, idx.ravel()[f[:, j]], face)
        n = n[idx.ravel()]
        # The hair cards have coincident front and back faces. Their summed
        # normals cancel out. Shade them along the curve of the scalp instead.
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-10)
        if name[4] in "01":
            local = uv * 4096 % 2048
            card = (local[:, 0] > 1024) & (local[:, 1] > 1024)
            if card.any():
                tree = KDTree(len(v))
                for j in np.flatnonzero(~card):
                    tree.insert(v[j], int(j))
                tree.balance()
                for j in np.flatnonzero(card):
                    outward = v[j] - [0, 1.68, 0.012]
                    outward[1] = max(0, outward[1])
                    near = [n[k] for _, k, _ in tree.find_n(v[j], 6) if n[k] @ outward > 0]
                    n[j] = np.mean(near, axis=0) if near else outward
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-10)
        vertices.append(v)
        normals.append(n)
        coords.append(uv)
        weights.append(w)
        indices.append(f + offset)
        offset += len(v)
    skin = np.vstack(weights)
    j = np.zeros((len(skin), 4), int)
    j[:, :2] = np.argsort(-skin, axis=1)[:, :2]
    w = np.zeros_like(j, float)
    w[:, :2] = np.take_along_axis(skin, j[:, :2], axis=1)
    assert w.sum(1).min() > 0
    w /= w.sum(1, keepdims=True)
    faces = np.vstack(indices)
    # Reserve another 216 triangles per glove in the distant batch.
    assert len(faces) <= (2768 if name.endswith("_far") else 18000)
    inv = np.tile(np.eye(4), (22, 1, 1))
    inv[:, :3, 3] = -np.array(moves["bind"])
    prev = len(writer.j["nodes"])
    shared = writer.j.get("skins")
    writer.skinned(
        name,
        np.vstack(vertices),
        np.vstack(normals),
        np.vstack(coords),
        j,
        w,
        faces,
        mat,
        moves["bones"],
        moves["parents"],
        inv,
    )
    surface_data(writer, np.vstack(vertices), np.vstack(normals), faces, expression)
    if shared:
        writer.j["skins"] = shared
        writer.j["nodes"][prev:] = writer.j["nodes"][-1:]
        writer.j["scenes"][0]["nodes"][-2:] = [prev]


def build(source, out, work, pack, reuse):
    src, work = Path(source), Path(work)
    if not reuse:
        subprocess.run(
            [
                os.getenv("BZ_PYTHON", "python3"),
                "-I",
                str(Path(__file__).with_name("rocketbox_paint.py")),
                src / "av",
                work,
                src / "hands",
                out,
            ],
            check=True,
        )
    moves = json.loads((Path(out) / "moves.json").read_text())
    writer = glb.Writer()
    mat = writer.material("operator", str(work / "diff.webp"), str(work / "nor.webp"))
    for i in range(4):
        expression = {}
        meshes = [avatar(src, i, h, np.array(moves["bind"]), expression) for h in (False, True)]
        for far in (False, True):
            parts = []
            for data, budget in zip(meshes, (1690, 716) if far else (11500, 5400)):
                v, f, uv, w = reduce_mesh(*data, budget)
                parts.append((v * 0.001, f, uv, w))
            parts.append(scarf(i, far))
            parts.append(kit(i, meshes[0], far))
            parts.extend(cuff(i, np.array(moves["bind"]), wrist, far) for wrist in (9, 17))
            emit(writer, mat, moves, "look" + str(i) + ("_far" if far else ""), parts, expression)
    bake_grips(writer, src, work)
    raw = str(work / "operator_raw.glb")
    writer.save(raw)
    pack(raw, out + "/operator.glb")
