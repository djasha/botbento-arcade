"""Optional rebuild of the Mesh2Motion clips and training dummy."""

import base64
import json
from pathlib import Path

import bmesh
import bpy
import glb
import numpy as np
import weapons as G
from mathutils import Matrix
from rocketbox_mesh import grip_library

BONES = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"] + [
    f"{b}_{s}"
    for s in "lr"
    for b in ("clavicle", "upperarm", "lowerarm", "hand", "thigh", "calf", "foot", "ball")
]
CLIPS = {
    "idle": ("rifle-idle", 1),
    "run": ("rifle-run", 1),
    "walk": ("rifle-walk", 1),
    "back": ("walk-backwards", 1),
    "left": ("strafe-left", 1),
    "right": ("strafe-right", 1),
    "sprint": ("sprint", 1),
    "crouch": ("crouch-idle", 1),
    "sneak": ("crouch-walk", 1),
    "air": ("jump-air", 1),
    "land": ("jump-land", 0),
    "slide": ("slide", 1),
    "deathA": ("death-a", 0),
    "deathB": ("death-b", 0),
    "deathC": ("death-c", 0),
    "win": ("victory", 1),
    "throw": ("grenade-throw", 0),
    "melee": ("melee-hook", 0),
    "reload": ("rifle-reload", 0),
    "hit": ("hit-chest", 0),
}


def build(source, out, work, pack):
    # Target skeleton and clips first; both files reset the scene.
    G.clear()
    bpy.ops.import_scene.gltf(filepath=source + "/m2m/model.glb")
    rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    joint = {b.name: tuple(rig.matrix_world @ b.head_local) for b in rig.data.bones}
    parent = {b.name: b.parent.name if b.parent else None for b in rig.data.bones}
    frame = {b.name: rig.matrix_world @ b.matrix_local for b in rig.data.bones}
    moves(source, out, parent, frame, joint)
    dummy(source, out, work, pack)


def moves(source, out, parent, frame, joint):
    """Local rotations relative to the bind pose, in three.js axes, with unrotated bind frames."""
    C = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))
    clips = {}
    total = 0
    for name, (file, loop) in CLIPS.items():
        for q in list(bpy.data.actions):
            bpy.data.actions.remove(q)
        for q in list(bpy.data.objects):
            bpy.data.objects.remove(q)
        bpy.ops.import_scene.gltf(filepath=f"{source}/m2m/{file}.glb")
        rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
        a, b = bpy.data.actions[0].frame_range
        length = b - a
        step = 1 if length < 32 else 2 if length < 80 else 3
        frames = max(2, int(round(length / step)) + 1)
        Q = np.zeros((frames, len(BONES), 4))
        P = np.zeros((frames, 3))
        sc = bpy.context.scene
        for i in range(frames):
            t = a + length * i / (frames - 1)
            sc.frame_set(int(t), subframe=t - int(t))
            world = {}
            for bone in BONES:
                m = rig.matrix_world @ rig.pose.bones[bone].matrix
                world[bone] = (C @ (m @ frame[bone].inverted()) @ C.inverted()).to_quaternion()
                if bone == "pelvis":
                    P[i] = C.to_3x3() @ (m.translation)
            for k, bone in enumerate(BONES):
                p = parent[bone]
                q = world[p].inverted() @ world[bone] if p in world else world[bone]
                Q[i, k] = (q.x, q.y, q.z, q.w)
                if i and np.dot(Q[i, k], Q[i - 1, k]) < 0:
                    Q[i, k] *= -1
        data = np.round(np.concatenate([Q.reshape(frames, -1) * 32767, P * 8192], 1)).astype("<i2").tobytes()
        total += len(data)
        clips[name] = dict(
            frames=frames,
            seconds=round(length / 24, 4),
            loop=bool(loop),
            data=base64.b64encode(data).decode(),
        )
    at = [[round(float(c), 5) for c in (joint[b][0], joint[b][2], -joint[b][1])] for b in BONES]
    json.dump(
        dict(
            bones=BONES,
            parents=[BONES.index(parent[b]) if parent[b] in BONES else -1 for b in BONES],
            bind=at,
            clips=clips,
            grips=grip_library(Path(source))[1],
        ),
        open(out + "/moves.json", "w"),
        separators=(",", ":"),
    )
    print("MOVES", len(clips), "clips", total, "bytes")


def dummy(source, out, work, pack):
    """Department-store test mannequins with folded arms. Head and body are separate so heads can pop off."""
    G.clear()
    bpy.ops.import_scene.gltf(filepath=source + "/m2m/model.glb")
    rig = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    o = [q for q in bpy.data.objects if q.type == "MESH" and q.parent == rig][0]
    keep = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=source + "/m2m/idle-foldarms.glb")
    src = [q for q in bpy.data.objects if q.type == "ARMATURE" and q not in keep][0]
    bpy.context.scene.frame_set(4)
    for b in rig.pose.bones:
        b.rotation_mode = "QUATERNION"
        b.matrix_basis = src.pose.bones[b.name].matrix_basis.copy()
    bpy.context.view_layer.update()
    d = o.modifiers.new("d", "DECIMATE")
    d.ratio = 0.17
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
    me.transform(o.matrix_world)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    names = [g.name for g in o.vertex_groups]
    group = [
        names[max(v.groups, key=lambda g: g.weight).group] if len(v.groups) else "pelvis" for v in me.vertices
    ]
    me.shade_smooth()
    W = glb.Writer()
    W.material("paint", rough=1)
    top = max(v.co.z for v in me.vertices)

    def colour(i):
        g = group[i]
        x, y, z = me.vertices[i].co
        if (
            (0.27 < abs(x) < 0.32 and 1.14 < z < 1.36)
            or abs(x) < 0.086
            and 1.24 < z < 1.37
            or abs(x) < 0.065
            and 1.592 < z < 1.658
        ):
            return (0.98, 0.215, 0.03, 0.39)
        if g.startswith(("thigh", "calf", "foot", "ball")):
            return (0.215, 0.235, 0.244, 0.45)
        return (0.44, 0.46, 0.47, 0.44)

    no = [tuple(c.vector) for c in me.corner_normals]
    three = lambda p: (p[0], p[2], -p[1])
    for part in ("head", "body"):
        F = [
            p
            for p in me.polygons
            if (sum(group[i].startswith(("head", "neck")) for i in p.vertices) >= 2) == (part == "head")
        ]
        v, n, c = [], [], []
        pivot = np.array((0, 1.55 if part == "head" else 0, 0))
        for p in F:
            for li, i in zip(p.loop_indices, p.vertices):
                v.append(np.array(three(me.vertices[i].co)) - pivot)
                n.append(three(no[li]))
                c.append(colour(i))
        W.mesh("dummy_" + part, v, n, [(k, k + 1, k + 2) for k in range(0, len(v), 3)], [0] * len(F), color=c)
    print("DUMMY", top, W.stats)
    W.save(work + "/dummy_raw.glb")
    pack(work + "/dummy_raw.glb", out + "/dummy.glb")
