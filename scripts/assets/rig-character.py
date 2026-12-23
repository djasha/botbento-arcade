"""Turn a Microsoft Rocketbox FBX person into a game GLB with named clips.

blender -b --python-exit-code 1 -P scripts/assets/rig-character.py -- \
    --fbx Military_Male_01.fbx --out operator.glb --clips rifle-idle.glb rifle-run.glb

Clips come from the CC0 Mesh2Motion skeleton. Each bone keeps the source's
world-space motion, corrected for the T-pose to A-pose difference.
"""
import argparse, os, sys
import bpy
from mathutils import Matrix

args = argparse.ArgumentParser()
args.add_argument("--fbx", required=True)
args.add_argument("--out", required=True)
args.add_argument("--clips", nargs="*", default=[])
args.add_argument("--roughness", type=float, default=0.78)
args = args.parse_args(sys.argv[sys.argv.index("--") + 1:])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
bpy.ops.import_scene.fbx(filepath=os.path.abspath(args.fbx), use_anim=False)
rig = next(o for o in scene.objects if o.type == "ARMATURE")
bodies = [o for o in scene.objects if o.type == "MESH"]
for o in list(scene.objects):
    if o.type == "EMPTY":
        bpy.data.objects.remove(o)
bpy.ops.object.select_all(action="DESELECT")
for o in [rig, *bodies]:
    o.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
rig.name = "Operator"

# Rocketbox ships specular maps. The web materials are metal/rough, so keep
# color and normal, and use one cloth-like roughness.
for material in {s.material for o in bodies for s in o.material_slots if s.material}:
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    for link in list(tree.links):
        if link.to_node == shader and link.to_socket.name not in {"Base Color", "Normal"}:
            tree.links.remove(link)
    shader.inputs["Roughness"].default_value = args.roughness
    shader.inputs["Metallic"].default_value = 0
    shader.inputs["Specular IOR Level"].default_value = 0.5
    shader.inputs["Alpha"].default_value = 1

pairs = [("pelvis", "Pelvis", None, None), ("spine_01", "Spine", None, None), ("spine_02", "Spine1", None, None),
         ("spine_03", "Spine2", None, None), ("neck_01", "Neck", None, None), ("head", "Head", None, None)]
for s, side in (("l", "L"), ("r", "R")):
    pairs += [(f"clavicle_{s}", f"{side} Clavicle", None, None),
              (f"upperarm_{s}", f"{side} UpperArm", f"lowerarm_{s}", f"{side} Forearm"),
              (f"lowerarm_{s}", f"{side} Forearm", f"hand_{s}", f"{side} Hand"),
              (f"hand_{s}", f"{side} Hand", f"middle_01_{s}", f"{side} Finger2"),
              (f"thigh_{s}", f"{side} Thigh", f"calf_{s}", f"{side} Calf"),
              (f"calf_{s}", f"{side} Calf", f"foot_{s}", f"{side} Foot"),
              (f"foot_{s}", f"{side} Foot", None, None), (f"ball_{s}", f"{side} Toe0", None, None)]
    for i, finger in enumerate(("thumb", "index", "middle", "ring", "pinky")):
        names = [f"{side} Finger{i}", f"{side} Finger{i}1", f"{side} Finger{i}2"]
        for j in range(3):
            pairs.append((f"{finger}_0{j + 1}_{s}", names[j], f"{finger}_0{j + 2}_{s}" if j < 2 else None, names[j + 1] if j < 2 else None))
bone = lambda name: "Bip01 " + name
order = [b.name for b in rig.data.bones]  # parents come before children
rest = {b.name: b.matrix_local.copy() for b in rig.data.bones}

rig.animation_data_clear()
rig.animation_data_create()
for path in args.clips:
    known, actions = set(scene.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    added = [o for o in scene.objects if o not in known]
    source = next(o for o in added if o.type == "ARMATURE")
    clip = source.animation_data.action or next(a for a in bpy.data.actions if a not in actions)
    first, last = (round(x) for x in clip.frame_range)
    src_rest = {b.name: b.matrix_local.copy() for b in source.data.bones}
    turn = {}
    for s, t, s_child, t_child in pairs:
        fix = Matrix.Identity(3)
        if s_child:
            want = src_rest[s_child].translation - src_rest[s].translation
            have = rest[bone(t_child)].translation - rest[bone(t)].translation
            fix = have.rotation_difference(want).to_matrix()
        elif "Finger" in t:
            fix = turn_fix
        turn_fix = fix
        turn[bone(t)] = (s, src_rest[s].to_3x3().inverted(), fix @ rest[bone(t)].to_3x3())
    ratio = rest[bone("Pelvis")].translation.z / src_rest["pelvis"].translation.z

    name = os.path.splitext(os.path.basename(path))[0]
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    rig.animation_data.action = action
    before = {}
    for frame in range(first, last + 1):
        scene.frame_set(frame)
        pose = {}
        for n in order:
            b = rig.data.bones[n]
            base = pose[b.parent.name] @ rest[b.parent.name].inverted() @ rest[n] if b.parent else rest[n].copy()
            if n not in turn:
                pose[n] = base
                continue
            s, undo, aligned = turn[n]
            now = source.pose.bones[s].matrix
            at = base.translation.copy()
            if n == bone("Pelvis"):
                at = rest[n].translation + (now.translation - src_rest[s].translation) * ratio
            pose[n] = Matrix.Translation(at) @ (now.to_3x3() @ undo @ aligned).normalized().to_4x4()
            basis = base.inverted() @ pose[n]
            part = rig.pose.bones[n]
            part.rotation_mode = "QUATERNION"
            q = basis.to_quaternion()
            if n in before and before[n].dot(q) < 0:
                q.negate()
            before[n] = part.rotation_quaternion = q
            part.keyframe_insert("rotation_quaternion", frame=frame - first)
            if n == bone("Pelvis"):
                part.location = basis.translation
                part.keyframe_insert("location", frame=frame - first)
    for o in added:
        bpy.data.objects.remove(o)
    for a in list(bpy.data.actions):
        if a not in actions and a != action:
            bpy.data.actions.remove(a)
    print("CLIP", name, last - first, "frames")

for part in rig.pose.bones:
    part.matrix_basis = Matrix.Identity(4)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(args.out), export_format="GLB", export_animation_mode="ACTIONS",
    export_optimize_animation_size=True, export_skins=True, export_def_bones=False, export_all_influences=False, export_yup=True)
print("WROTE", args.out)
