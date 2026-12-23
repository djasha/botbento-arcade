"""Operators and first-person hands. The CC0 "Low Poly Modern Soldier" is taken in
its rest pose, warped joint by joint onto the CC0 Mesh2Motion skeleton, given a
visor and a mask, baked to one texture set, and exported as a single skinned mesh.
Clips keep 22 bones, no fingers, and are stored as 16-bit quaternions."""
import bpy, bmesh, base64, json, math, os
import numpy as np
from mathutils import Matrix, Vector
import glb
import weapons as G

BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"] + [f"{b}_{s}" for s in "lr" for b in ("clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball")]
TIP = dict(upperarm="lowerarm", lowerarm="hand", thigh="calf", calf="foot", foot="ball"); SCALE = .0838
MAP = dict(Pelvis="pelvis", CaderA="pelvis", Abdomen="spine_02", Costillas="spine_03", Pecho="spine_03", Cuello="neck_01", Cabeza="head", Quijada="head", Hombro="clavicle", Brazo="upperarm", Antebrazo="lowerarm", Muslo="thigh", Espinilla="calf", Tarso="foot", DedosPies="ball")
PIECES = {"Soldado": "body", "Mano.001": "glove", "Plane.002": "armour", "Sphere": "webbing", "Cinturon": "webbing", "Circle": "webbing", "Plane.015": "armour", "Soldado.001": "armour", "Soldado.002": "armour", "Soldado.006": "armour", "Soldado.004": "armour", "Cube.001": "webbing", "Cube.002": "webbing", "Plane.005": "webbing"}
CLIPS = {"idle": ("rifle-idle", 1), "run": ("rifle-run", 1), "walk": ("rifle-walk", 1), "back": ("walk-backwards", 1), "left": ("strafe-left", 1), "right": ("strafe-right", 1), "sprint": ("sprint", 1), "crouch": ("crouch-idle", 1), "sneak": ("crouch-walk", 1), "air": ("jump-air", 1), "land": ("jump-land", 0), "slide": ("slide", 1), "deathA": ("death-a", 0), "deathB": ("death-b", 0), "deathC": ("death-c", 0), "win": ("victory", 1)}


def target_name(group, x):
    side = "_l" if x > 0 else "_r"; base = group.rsplit(".", 1)[0]
    if base.startswith("dedo") or base.startswith("Muneca") or base.startswith("HuesoMuneca"): return "hand" + side
    t = MAP.get(base); return None if not t else t + side if t in ("clavicle", "upperarm", "lowerarm", "thigh", "calf", "foot", "ball") else t


def read(o, arm, deps, sub=0, keep=1.0):
    """World positions, faces and per-vertex group weights in the rest pose."""
    if sub: m = o.modifiers.new("sub", "SUBSURF"); m.levels = m.render_levels = sub; bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get()
    if keep < 1: m = o.modifiers.new("sub", "DECIMATE"); m.ratio = keep; bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    V = np.array([tuple(o.matrix_world @ v.co) for v in me.vertices]); F = [tuple(p.vertices) for p in me.polygons]; names = [g.name for g in o.vertex_groups]; W = []
    for v in me.vertices: W.append({names[g.group]: g.weight for g in v.groups if g.weight > .01 and g.group < len(names)} if o.parent_type != "BONE" else {o.parent_bone: 1.0})
    if sub or keep < 1: o.modifiers.remove(o.modifiers["sub"])
    return V, F, W


def fit(src, dst):
    """Affine maps from each source bone to the matching target bone."""
    s = SCALE; out = {}; hip, sho = src["Muslo.R"][0], src["Brazo.R"][0]; th, ua = dst["thigh_l"], dst["upperarm_l"]; kz = (1.512 - th[2]) / (6.34 - hip[2]); kx = ua[0] / sho[0]
    torso = np.array([[kx, 0, 0, 0], [0, s * 1.06, 0, .022 + .03], [0, 0, kz, th[2] - hip[2] * kz], [0, 0, 0, 1]])
    for b in ("pelvis", "spine_01", "spine_02", "spine_03", "clavicle_l", "clavicle_r"): out[b] = torso
    neck = src["Cuello"][0]; nt = torso @ np.array([*neck, 1]); out["neck_01"] = np.array([[s, 0, 0, 0], [0, s, 0, nt[1] - neck[1] * s], [0, 0, s * .92, nt[2] - neck[2] * s * .92], [0, 0, 0, 1]]); out["head"] = out["neck_01"]
    for side, sg, suf in ((1, "R", "l"), (-1, "L", "r")):
        for bone, sb in (("upperarm", "Brazo"), ("lowerarm", "Antebrazo"), ("thigh", "Muslo"), ("calf", "Espinilla"), ("foot", "Tarso")):
            a, b = map(np.array, src[f"{sb}.{sg}"]); c, d = np.array(dst[f"{bone}_{suf}"]), np.array(dst[f"{TIP[bone]}_{suf}"]); u, w = b - a, d - c; lu, lw = np.linalg.norm(u), np.linalg.norm(w); R = np.array(Vector(u).rotation_difference(Vector(w)).to_matrix()); un = u / lu; stretch = s * 1.05 * np.eye(3) + (lw / lu - s * 1.05) * np.outer(un, un)
            if bone == "foot": stretch = s * 1.02 * np.eye(3); R = np.eye(3)
            A = np.eye(4); A[:3, :3] = R @ stretch; A[:3, 3] = c - A[:3, :3] @ a; out[f"{bone}_{suf}"] = A
        A = np.eye(4); A[:3, :3] = np.eye(3) * s * 1.02; a = np.array(src[f"HuesoMuneca.{sg}"][0]); A[:3, 3] = np.array(dst[f"hand_{suf}"]) - A[:3, :3] @ a; out[f"hand_{suf}"] = A
        f = out[f"foot_{suf}"].copy(); out[f"ball_{suf}"] = f
        sole = -11.61 * f[2, 2] + f[2, 3]; f[2, 3] -= sole; out[f"foot_{suf}"] = f; out[f"ball_{suf}"] = f
    return out


def curl(V, W, src, angles, thumb, spread=0.0):
    """Closes the fingers in the source rest pose. Works for both hands."""
    V = V.copy(); out = V.copy(); rot = lambda axis, a, p: Matrix.Translation(p) @ Matrix.Rotation(a, 4, axis) @ Matrix.Translation(-p)
    for sg, sx in (("R", 1), ("L", -1)):
        T = {}
        for f in range(1, 6):
            M = Matrix.Identity(4)
            for j in range(1, 4):
                n = f"dedo{f},{j}.{sg}"; p = Vector(src[n][0]); a = math.radians((thumb if f == 5 else angles[f - 1])[j - 1])
                axis = Vector((.55 * sx, .30, -.9)).normalized() * sx if f == 5 else Vector((0, 1, 0)) * sx
                M = M @ rot(axis, a * (1 if f != 5 else -1), p); T[n] = np.array(M)
        for i, w in enumerate(W):
            if (V[i, 0] > 0) != (sx > 0): continue
            tot, acc = 0, np.zeros(3); h = np.array([*V[i], 1])
            for g, k in w.items(): tot += k; acc += k * ((T[g] @ h)[:3] if g in T else V[i])
            if tot: out[i] = acc / tot
    return out


def shell(S, centre, radii, az, el, rows, cols, name, thick=.0):
    """Curved plate on an ellipsoid in front of the face."""
    V, F = [], []
    for layer in (0, 1) if thick else (0,):
        for j in range(rows + 1):
            for i in range(cols + 1):
                a = math.radians(az[0] + (az[1] - az[0]) * i / cols); e = math.radians(el[0] + (el[1] - el[0]) * j / rows); k = 1 - thick * layer; V.append((centre[0] + math.sin(a) * math.cos(e) * radii[0] * k, centre[1] - math.cos(a) * math.cos(e) * radii[1] * k, centre[2] + math.sin(e) * radii[2] * k))
    n = (rows + 1) * (cols + 1)
    for j in range(rows):
        for i in range(cols): a = j * (cols + 1) + i; b, c, d = a + 1, a + cols + 2, a + cols + 1; F += [(a, b, c), (a, c, d)]; F += [(n + a, n + c, n + b), (n + a, n + d, n + c)] if thick else []
    if thick:
        edge = [i for i in range(cols + 1)] + [(j + 1) * (cols + 1) - 1 for j in range(1, rows + 1)] + [rows * (cols + 1) + i for i in range(cols - 1, -1, -1)] + [j * (cols + 1) for j in range(rows - 1, 0, -1)]
        for p, q in zip(edge, edge[1:] + edge[:1]): F += [(p, n + q, q), (p, n + p, n + q)]
    S.append((np.array(V), F, [{"head": 1.0}] * len(V), name))


def body_finish(c, head_z):
    if c[2] < .135: return "boot"
    if c[2] > head_z - .13 and abs(c[0]) < .16: return "glove"
    if c[2] > 1.05 and abs(c[0]) < .165: return "armour" if c[1] < .02 and 1.2 < c[2] < 1.42 else "webbing"
    return "trouser" if c[2] < .98 and abs(c[0]) < .4 else "cloth"


def prune(V, F, W, keep):
    used = sorted({i for f in keep for i in f}); at = {k: i for i, k in enumerate(used)}; return V[used], [tuple(at[i] for i in f) for f in keep], [W[i] for i in used]


def build(source, out, work, pack):
    src_file = [f for f in os.listdir(source + "/guns/x_soldier") if f.endswith(".blend")][0]
    # Target skeleton and clips first; both files reset the scene.
    G.clear(); bpy.ops.import_scene.gltf(filepath=source + "/m2m/model.glb"); rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]; joint = {b.name: tuple(rig.matrix_world @ b.head_local) for b in rig.data.bones}; parent = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}; frame = {b.name: rig.matrix_world @ b.matrix_local for b in rig.data.bones}
    moves(source, out, parent, frame, joint)
    bpy.ops.wm.open_mainfile(filepath=f"{source}/guns/x_soldier/{src_file}", load_ui=False, use_scripts=False); arm = bpy.data.objects["Esqueleto Univers.000"]; arm.data.pose_position = "REST"; bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get()
    src = {b.name: (tuple(arm.matrix_world @ b.head_local), tuple(arm.matrix_world @ b.tail_local)) for b in arm.data.bones}; maps = fit(src, joint); parts = []; high = {}
    for n, fin in PIECES.items():
        o = bpy.data.objects[n]; V, F, W = read(o, arm, deps, 0, .42 if n == "Mano.001" else 1); parts.append((n, V, F, W, fin))
        if n in ("Mano.001", "Soldado"): high[n] = read(o, arm, deps, 1)
    ops = []
    for n, V, F, W, fin in parts:
        if n == "Mano.001": V = curl(V, W, src, [(62, 70, 40), (62, 72, 40), (60, 70, 40), (44, 50, 30)], (18, 26, 22))
        T = [{} for _ in W]
        for i, w in enumerate(W):
            for g, k in w.items():
                t = target_name(g, V[i, 0])
                if t: T[i][t] = T[i].get(t, 0) + k
            if not T[i]: T[i] = {"spine_03" if V[i, 2] > 3 else "pelvis": 1.0}
            top = sorted(T[i].items(), key=lambda q: -q[1])[:4]; s = sum(k for _, k in top); T[i] = {b: k / s for b, k in top}
        P = np.array([sum(k * (maps[b] @ np.array([*V[i], 1]))[:3] for b, k in T[i].items()) for i in range(len(V))])
        # The lower abdomen bends with spine_01 so the waist does not crease.
        for i, t in enumerate(T):
            if "spine_02" in t: z = P[i, 2]; k = t.pop("spine_02"); q = min(1, max(0, (1.13 - z) / .14)); t["spine_01"] = t.get("spine_01", 0) + k * q; t["spine_02"] = k * (1 - q)
        ops.append((P, F, T, fin))
    top = max(p[0][:, 2].max() for p in ops); head_z = joint["head"][2]; helm = ops[list(PIECES).index("Plane.002")][0]; hc = (helm.max(0) + helm.min(0)) / 2; print("HEIGHT", round(top, 3), "head", np.round(hc, 3), "feet", round(min(p[0][:, 2].min() for p in ops), 3))
    face = (0, hc[1] - .008, hc[2] - .052); extra = []; shell(extra, face, (.105, .128, .125), (-78, 78), (-6, 30), 4, 14, "visor", .07); shell(extra, (0, face[1], face[2]), (.099, .122, .125), (-82, 82), (-64, -5), 5, 12, "graphite", .05); shell(extra, (0, face[1] - .012, face[2] - .055), (.045, .118, .045), (-60, 60), (-50, 50), 4, 8, "webbing", .1); ops += extra
    S = G.Soup(); weights = []
    for P, F, T, fin in ops:
        b = len(S.v); S.add(P, F, "operator", (lambda f: body_finish(np.mean([S.v[i] for i in f], 0), hc[2])) if fin == "body" else fin); weights += T
    [bpy.data.objects.remove(o) for o in list(bpy.data.objects)]; o, order = G.assemble(S, smooth=50); o.data.attributes.new("vid", "INT", "POINT").data.foreach_set("value", list(range(len(S.v)))); print("OPERATOR", len(S.f), "tris"); paths, tex = G.bake(o, 2048, work, "operator", (76, 66, 58), (1024, 1024, 512))
    v, n, uv, faces, _ = G.corners(o); vi = np.empty(len(o.data.loops), np.int64); o.data.loops.foreach_get("vertex_index", vi); uv[:, 1] = 1 - uv[:, 1]; J = np.zeros((len(vi), 4), np.int64); Wt = np.zeros((len(vi), 4))
    for k, i in enumerate(vi):
        for q, (b, w) in enumerate(sorted(weights[i].items(), key=lambda t: -t[1])[:4]): J[k, q] = BONES.index(b); Wt[k, q] = w
    Wt /= Wt.sum(1, keepdims=True); three = lambda p: (p[0], p[2], -p[1]); inv = []
    for b in BONES: m = np.eye(4); m[:3, 3] = three(joint[b]); inv.append(np.linalg.inv(m))
    par = [];
    for b in BONES: p = parent[b]; par.append(BONES.index(p) if p in BONES else -1)
    W = glb.Writer(); mat = W.material("operator", *paths); W.skinned("operator", v, n, uv, J, Wt, faces, mat, BONES, par, inv); W.save(work + "/operator_raw.glb"); pack(work + "/operator_raw.glb", out + "/operator.glb"); bpy.ops.wm.save_as_mainfile(filepath=work + "/operator.blend")
    hands(high, src, out, work, pack); dummy(source, out, work, pack)


def hands(high, src, out, work, pack):
    """First-person gloves and sleeves in grip space: x fingers, y thumb side, z palm side."""
    G.clear(); S = G.Soup(); s = .0885; V0, F0, W0 = high["Mano.001"]; Vb, Fb, Wb = high["Soldado"]; poses = dict(l=([(52, 58, 34), (50, 60, 34), (48, 58, 34), (42, 52, 30)], (6, 14, 16)), r=([(66, 74, 44), (66, 76, 44), (62, 74, 42), (16, 26, 20)], (22, 30, 24)))
    wrist = np.array(src["HuesoMuneca.R"][0]); grip = wrist + np.array((1.28, -.12, -.62)); offset = {}
    for side, (ang, th) in poses.items():
        V = curl(V0, W0, src, ang, th); keep = [f for f in F0 if all(V0[i, 0] > 0 for i in f)]; P, F, W = prune(V, F0, W0, keep); L = (P - grip) * s; loc = np.stack([L[:, 0], -L[:, 1], -L[:, 2]], 1); arm = [f for f in Fb if all(Vb[i, 0] > 4.4 and abs(Vb[i, 2] - 5.1) < 1.6 for i in f)]; A, AF, _ = prune(Vb, Fb, Wb, arm); A = (A - wrist) * s; A = np.stack([A[:, 0], -A[:, 1], -A[:, 2]], 1); m = np.array((1, 1, -1 if side == "r" else 1)); dx = 0 if side == "l" else 1.2
        # Canonical build space is y forward, z up; G.three() swaps it back on export.
        back = lambda q: np.stack([q[:, 0], -q[:, 2], q[:, 1]], 1); hand, fore = back(loc * m) + (dx, 0, 0), back(A * m) + (dx, .6, 0); offset["hand_" + side], offset["fore_" + side] = (dx, 0, 0), (dx, .6, 0); flip = side == "r"; order = lambda fs: [f[::-1] for f in fs] if flip else fs
        S.add(hand, order(F), "hand_" + side, "glove"); cuff = -.0885 * .35
        S.add(fore, order(AF), "fore_" + side, (lambda f, dx=dx: "armour" if -.115 < np.mean([S.v[i][0] for i in f]) - dx < -.05 else "cloth"))
        z = -1 if side == "r" else 1; top = lambda x, t, p: (x + dx, -p * z, t)
        G.prim(S, "hand_" + side, "armour", "box", top(-.012, .004, -.0705), (.056, .012, .058), (0, 0, 0), bevel=.004)
        for i, t in enumerate((.034, .013, -.009, -.030)): G.prim(S, "hand_" + side, "graphite", "box", top(.030, t, -.0665 + i * .001), (.022, .012, .016), (0, 0, 0), bevel=.004)
        G.prim(S, "fore_" + side, "graphite", "cyl", (dx - .012, .6, 0), (.036, .03), (0, 0, 90), 20, 1.0, .003); G.prim(S, "fore_" + side, "amber", "cyl", (dx - .024, .6, 0), (.0368, .004), (0, 0, 90), 20)
    o, order = G.assemble(S, smooth=70); print("HANDS", len(S.f), "tris"); paths, _ = G.bake(o, 2048, work, "hands", (74, 70, 58), (1024, 1024, 512)); W = glb.Writer(); G.export(W, o, order, paths, "hands", offset, None); W.save(work + "/hands_raw.glb"); pack(work + "/hands_raw.glb", out + "/hands.glb"); bpy.ops.wm.save_as_mainfile(filepath=work + "/hands.blend")


def moves(source, out, parent, frame, joint):
    """Local rotations relative to the bind pose, in three.js axes, with unrotated bind frames."""
    C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1))); clips = {}; total = 0
    for name, (file, loop) in CLIPS.items():
        for q in list(bpy.data.actions): bpy.data.actions.remove(q)
        for q in list(bpy.data.objects): bpy.data.objects.remove(q)
        bpy.ops.import_scene.gltf(filepath=f"{source}/m2m/{file}.glb"); rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]; a, b = bpy.data.actions[0].frame_range; length = b - a; step = 1 if length < 32 else 2 if length < 80 else 3; frames = max(2, int(round(length / step)) + 1); Q = np.zeros((frames, len(BONES), 4)); P = np.zeros((frames, 3)); sc = bpy.context.scene
        for i in range(frames):
            t = a + length * i / (frames - 1); sc.frame_set(int(t), subframe=t - int(t)); world = {}
            for bone in BONES:
                m = rig.matrix_world @ rig.pose.bones[bone].matrix; world[bone] = (C @ (m @ frame[bone].inverted()) @ C.inverted()).to_quaternion()
                if bone == "pelvis": P[i] = C.to_3x3() @ (m.translation)
            for k, bone in enumerate(BONES):
                p = parent[bone]; q = world[p].inverted() @ world[bone] if p in world else world[bone]; Q[i, k] = (q.x, q.y, q.z, q.w)
                if i and np.dot(Q[i, k], Q[i - 1, k]) < 0: Q[i, k] *= -1
        data = np.round(np.concatenate([Q.reshape(frames, -1) * 32767, P * 8192], 1)).astype("<i2").tobytes(); total += len(data); clips[name] = dict(frames=frames, seconds=round(length / 24, 4), loop=bool(loop), data=base64.b64encode(data).decode())
    at = [[round(float(c), 5) for c in (joint[b][0], joint[b][2], -joint[b][1])] for b in BONES]; json.dump(dict(bones=BONES, parents=[BONES.index(parent[b]) if parent[b] in BONES else -1 for b in BONES], bind=at, clips=clips), open(out + "/moves.json", "w"), separators=(",", ":")); print("MOVES", len(clips), "clips", total, "bytes")


def dummy(source, out, work, pack):
    """Department-store test mannequins with folded arms. Head and body are separate so heads can pop off."""
    G.clear(); bpy.ops.import_scene.gltf(filepath=source + "/m2m/model.glb"); rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]; o = [q for q in bpy.data.objects if q.type == "MESH" and q.parent == rig][0]; before = set(bpy.data.actions); keep = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=source + "/m2m/idle-foldarms.glb"); act = (set(bpy.data.actions) - before).pop(); src = [q for q in bpy.data.objects if q.type == "ARMATURE" and q not in keep][0]; bpy.context.scene.frame_set(4)
    for b in rig.pose.bones: b.rotation_mode = "QUATERNION"; b.matrix_basis = src.pose.bones[b.name].matrix_basis.copy()
    bpy.context.view_layer.update(); d = o.modifiers.new("d", "DECIMATE"); d.ratio = .17; bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps); me.transform(o.matrix_world); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); names = [g.name for g in o.vertex_groups]
    group = [names[max(v.groups, key=lambda g: g.weight).group] if len(v.groups) else "pelvis" for v in me.vertices]; me.shade_smooth(); W = glb.Writer(); W.material("paint", rough=1); top = max(v.co.z for v in me.vertices)
    def colour(i):
        g, z = group[i], me.vertices[i].co.z
        if g.startswith(("head", "neck")): return (.78, .66, .55, .30 * .499)
        if g.startswith(("hand", "index", "middle", "ring", "pinky", "thumb")): return (.76, .64, .53, .30 * .499)
        if g.startswith(("thigh", "calf")): return (.10, .12, .15, .8 * .499)
        if g.startswith(("foot", "ball")): return (.05, .035, .03, .35 * .499)
        return (.72, .70, .66, .85 * .499) 
    no = [tuple(c.vector) for c in me.corner_normals]; three = lambda p: (p[0], p[2], -p[1])
    for part in ("head", "body"):
        F = [p for p in me.polygons if (sum(group[i].startswith(("head", "neck")) for i in p.vertices) >= 2) == (part == "head")]; v, n, c = [], [], []; pivot = np.array((0, 1.55 if part == "head" else 0, 0))
        for p in F:
            for li, i in zip(p.loop_indices, p.vertices): v.append(np.array(three(me.vertices[i].co)) - pivot); n.append(three(no[li])); c.append(colour(i))
        W.mesh("dummy_" + part, v, n, [(k, k + 1, k + 2) for k in range(0, len(v), 3)], [0] * len(F), color=c)
    print("DUMMY", top, W.stats); W.save(work + "/dummy_raw.glb"); pack(work + "/dummy_raw.glb", out + "/dummy.glb")
