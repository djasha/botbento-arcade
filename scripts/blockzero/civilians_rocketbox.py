"""After cyber_rocketbox_paint.py, run
blender -b -t 8 -P scripts/blockzero/civilians_rocketbox.py -- SOURCE WORK
"""
from pathlib import Path
import sys
import subprocess
import math

import bpy
import numpy as np

bpy.context.scene.cycles.device = "CPU"
sys.path.insert(0, str(Path(__file__).resolve().parent))
import glb
from rocketbox_mesh import three, reduce_mesh
from cyber.wardrobe import ROOT, PEOPLE


def pedestrian(src, name, slot):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.cycles.device = "CPU"
    path = src / "av" / name / (name + ".fbx")
    bpy.ops.import_scene.fbx(filepath=str(path), use_image_search=False, use_anim=False)
    obj = next(o for o in bpy.data.objects if o.type == "MESH" and "hipoly" in o.name)
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    joints = {b.name[6:]: three(rig.matrix_world @ b.head_local) for b in rig.data.bones}
    mesh = obj.data
    mesh.calc_loop_triangles()
    pos = np.array([three(obj.matrix_world @ v.co) for v in mesh.vertices])
    uv = np.array([p.uv[:] for p in mesh.uv_layers.active.data])
    uv[:, 1] = 1 - uv[:, 1]

    # Relax both arms at the shoulder, preserving elbow bend and fingers.
    # Only the four limb influences need to survive the baking process.
    weights = np.zeros((len(pos), 5))
    for vertex in mesh.vertices:
        for group in vertex.groups:
            bone = obj.vertex_groups[group.group].name[6:]
            column = 4
            if bone[:2] in ("L ", "R "):
                if bone[2:].startswith(("UpperArm", "Forearm", "Hand", "Finger")):
                    column = 0 if bone[0] == "L" else 1
                elif bone[2:] in ("Thigh", "Calf", "Foot", "Toe0"):
                    column = 2 if bone[0] == "L" else 3
            weights[vertex.index, column] += group.weight
    weights /= np.maximum(weights.sum(1, keepdims=True), .001)
    for i, side in enumerate(("L", "R")):
        pivot = joints[side + " UpperArm"]
        angle = (.74 if slot == 1 else .76) * (1 if i else -1)
        c, s = math.cos(angle), math.sin(angle)
        delta = pos - pivot
        turned = delta @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])
        pos += (turned - delta) * weights[:, i, None]
    pos[:, 1] -= pos[:, 1].min()

    faces, points, coords, links = [], [], [], []
    for part, budget in [("head", 692), ("body", 1280)]:
        tris = [t for t in mesh.loop_triangles if mesh.materials[t.material_index].name.endswith("_"+part)]
        f = np.array([t.vertices[:] for t in tris])
        chart = uv[np.array([t.loops[:] for t in tris])]
        ids, ix = np.unique(f.ravel(), return_inverse=True)
        v, f, tex, w = reduce_mesh(pos[ids]*1000, ix.reshape(-1, 3), chart, weights[ids], budget)
        faces.append(f + sum(map(len, points)))
        points.append(v*.001)
        coords.append((np.clip(tex, .005, .995) + [slot, int(part == "body")]) / [3, 2])
        links.append(w[:, :4])
    v, f = np.vstack(points), np.vstack(faces)
    tri = v[f]
    cross = np.cross(tri[:, 1]-tri[:, 0], tri[:, 2]-tri[:, 0])
    _, idx = np.unique(np.round(v, 5), axis=0, return_inverse=True)
    normals = np.zeros_like(v)
    for j in range(3):
        np.add.at(normals, idx.ravel()[f[:, j]], cross)
    normals = normals[idx.ravel()]
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-8)
    return v, normals, f, np.vstack(coords), np.vstack(links)


src, work = map(Path, sys.argv[sys.argv.index("--")+1:])
writer = glb.Writer()
mat = writer.material("streetwear", *[str(work / (stem+".webp"))
                      for stem in ("pedestrians", "pedestrians_nor", "pedestrians_arm")])
for i, name in enumerate(PEOPLE):
    v, normal, f, uv, limb = pedestrian(src, name, i)
    writer.mesh(f"walker{i}", v, normal, f, [mat]*len(f), uv=uv, color=limb)
    attr = writer.j["meshes"][-1]["primitives"][0]["attributes"]
    attr["_LIMB"] = attr.pop("COLOR_0")
raw = work / "civilians_raw.glb"
writer.save(raw)
subprocess.run(["gltf-transform", "meshopt", raw, ROOT/"tex/civilians.glb", "--level", "high",
                "--quantize-position", "16", "--quantize-texcoord", "16", "--quantize-normal", "8"], check=True)
