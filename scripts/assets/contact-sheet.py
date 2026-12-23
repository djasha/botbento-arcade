"""Render a labelled Cycles grid of GLBs and PBR materials.

blender -b --python-exit-code 1 -P scripts/assets/contact-sheet.py -- sheet.json out.png

sheet.json: {"title", "columns", "width", "hdri", "root", "cells": [
  {"file": "a.glb", "label", "note", "yaw": 35, "clip": "rifle-idle", "frame": 10,
   "only": "text in part names", "hold": {"file", "barrel": "-Y", "length": 0.8, "grip": 0.3}},
  {"material": "folder of maps", "label", "note"}]}
"""
import json, math, os, sys
import bpy
from mathutils import Matrix, Vector

sheet_path, out = sys.argv[sys.argv.index("--") + 1:][:2]
sheet = json.load(open(sheet_path))
root = sheet.get("root", os.path.dirname(os.path.abspath(sheet_path)))
full = lambda name: os.path.join(root, name)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30
AXES = {"X": Vector((1, 0, 0)), "Y": Vector((0, 1, 0)), "Z": Vector((0, 0, 1))}
axis = lambda name: -AXES[name[1]] if name[0] == "-" else AXES[name]


def freeze(cell):
    """Import one file, pose it, and return static mesh copies in world space."""
    known = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=full(cell["file"]))
    added = [o for o in scene.objects if o not in known]
    rig = next((o for o in added if o.type == "ARMATURE"), None)
    if cell.get("clip"):
        action = next(a for a in bpy.data.actions if a.name.startswith(cell["clip"]))
        data = rig.animation_data
        for track in list(data.nla_tracks):
            data.nla_tracks.remove(track)
        data.action = action
        data.action_slot = action.slots[0]
    scene.frame_set(cell.get("frame", 0))
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    hands = [rig.matrix_world @ rig.pose.bones["Bip01 " + n].matrix.translation for n in ("R Finger2", "L Finger2")] if cell.get("hold") else None
    copies = []
    for o in added:
        if o.type != "MESH" or o.name.startswith("Icosphere") or cell.get("only", "").lower() not in o.name.lower():
            continue
        evaluated = o.evaluated_get(graph)
        mesh = bpy.data.meshes.new_from_object(evaluated, depsgraph=graph)
        mesh.transform(evaluated.matrix_world)
        copy = bpy.data.objects.new("copy", mesh)
        scene.collection.objects.link(copy)
        copies.append(copy)
    for o in added:
        bpy.data.objects.remove(o)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    if hands:
        hold = cell["hold"]
        weapon = freeze({"file": hold["file"]})
        barrel, up = axis(hold["barrel"]), axis(hold.get("up", "Z"))
        side = barrel.cross(up)
        points = [v.co for o in weapon for v in o.data.vertices]
        span = [(min(p.dot(a) for p in points), max(p.dot(a) for p in points)) for a in (barrel, up, side)]
        size = hold["length"] / (span[0][1] - span[0][0])
        grip = barrel * (span[0][0] + (span[0][1] - span[0][0]) * hold["grip"]) + up * (span[1][0] + (span[1][1] - span[1][0]) * hold.get("height", .45)) + side * sum(span[2]) / 2
        aim = (hands[1] - hands[0]).normalized()
        across = aim.cross(Vector((0, 0, 1))).normalized()
        turn = Matrix((aim, across.cross(aim), across)).transposed() @ Matrix((barrel, up, side))
        for o in weapon:
            o.data.transform(Matrix.Translation(hands[0]) @ turn.to_4x4() @ Matrix.Scale(size, 4) @ Matrix.Translation(-grip))
        copies += weapon
    return copies


def ball(cell):
    folder = full(cell["material"])
    maps = {}
    for where, _, names in os.walk(folder):
        for name in names:
            low = name.lower()
            if not low.endswith((".jpg", ".png")):
                continue
            for key, marks in {"color": ("_color.", "_diff_", "_col_"), "normal": ("_normalgl.", "_nor_gl_"), "rough": ("_roughness.", "_rough_"),
                               "metal": ("_metalness.", "_metal_1k"), "arm": ("_arm_",), "alpha": ("_opacity.",)}.items():
                if any(m in low for m in marks):
                    maps[key] = os.path.join(where, name)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32)
    o = bpy.context.object
    bpy.ops.object.shade_smooth()
    material = bpy.data.materials.new("ball")
    material.use_nodes = True
    tree = material.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    where, scale = tree.nodes.new("ShaderNodeTexCoord"), tree.nodes.new("ShaderNodeMapping")
    scale.inputs["Scale"].default_value = (2, 1, 1)
    tree.links.new(where.outputs["UV"], scale.inputs["Vector"])

    def image(key):
        node = tree.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(maps[key])
        if key != "color":
            node.image.colorspace_settings.name = "Non-Color"
        tree.links.new(scale.outputs["Vector"], node.inputs["Vector"])
        return node.outputs["Color"]
    tree.links.new(image("color"), shader.inputs["Base Color"])
    if "arm" in maps:
        split = tree.nodes.new("ShaderNodeSeparateColor")
        tree.links.new(image("arm"), split.inputs["Color"])
        tree.links.new(split.outputs["Green"], shader.inputs["Roughness"])
        tree.links.new(split.outputs["Blue"], shader.inputs["Metallic"])
    if "rough" in maps:
        tree.links.new(image("rough"), shader.inputs["Roughness"])
    if "metal" in maps:
        tree.links.new(image("metal"), shader.inputs["Metallic"])
    if "alpha" in maps:
        tree.links.new(image("alpha"), shader.inputs["Alpha"])
    if "normal" in maps:
        bump = tree.nodes.new("ShaderNodeNormalMap")
        tree.links.new(image("normal"), bump.inputs["Color"])
        tree.links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    o.data.materials.append(material)
    return [o]


def flat(name, color, glow=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    shader = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = 0.9
    if glow:
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = glow
    return m


ink, dim, shelf, wall = flat("ink", (.95, .95, .95), .8), flat("dim", (.45, .5, .55), .5), flat("shelf", (.1, .11, .125)), flat("wall", (.1, .11, .125))


def write(text, x, z, size, material, align="LEFT"):
    curve = bpy.data.curves.new("text", "FONT")
    curve.body, curve.size, curve.align_x = text, size, align
    o = bpy.data.objects.new("text", curve)
    o.location, o.rotation_euler = (x, -.62, z), (math.pi / 2, 0, 0)
    curve.materials.append(material)
    scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    if o.dimensions.x > 1.16 and align == "LEFT" and size < .15:
        curve.size *= 1.16 / o.dimensions.x


def box(x, y, z, sx, sy, sz, material):
    bpy.ops.mesh.primitive_cube_add(location=(x, y, z), scale=(sx / 2, sy / 2, sz / 2))
    bpy.context.object.data.materials.append(material)
    bpy.context.object.visible_shadow = False  # shelves must not darken the row below


columns, pitch_x, pitch_z = sheet["columns"], 1.28, 1.34
rows = math.ceil(len(sheet["cells"]) / columns)
for i, cell in enumerate(sheet["cells"]):
    x, z = (i % columns) * pitch_x, -(i // columns) * pitch_z
    items = ball(cell) if "material" in cell else freeze(cell)
    if not items:
        raise SystemExit("Nothing to show in " + cell["label"])
    spin = Matrix.Rotation(math.radians(cell.get("yaw", 35)), 4, "Z")
    for name in cell.get("turn", []):
        spin = spin @ Matrix.Rotation(math.radians(name[1]), 4, name[0])
    for o in items:
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
        o.data.transform(spin)
    points = [v.co for o in items for v in o.data.vertices]
    low, high = [Vector(f(p[k] for p in points) for k in range(3)) for f in (min, max)]
    size = min(1.12 / (high.x - low.x), .98 / (high.z - low.z), 1.1 / (high.y - low.y) if high.y - low.y > 1e-6 else 99)
    middle = Vector(((low.x + high.x) / 2, (low.y + high.y) / 2, low.z))
    for o in items:
        o.data.transform(Matrix.Translation((x, 0, z)) @ Matrix.Scale(size, 4) @ Matrix.Translation(-middle))
    box(x, 0, z - .02, 1.2, 1.2, .04, shelf)
    write(cell["label"], x - .58, z - .125, .075, ink)
    write(cell["note"], x - .58, z - .2, .056, dim)
    print("CELL", cell["label"])

width, height = columns * pitch_x + .12, rows * pitch_z + .42
centre = Vector(((columns - 1) * pitch_x / 2, 0, 1.36 - height / 2))
box(centre.x, 1.4, centre.z, width * 2, .05, height * 2, wall)
write(sheet["title"], -.58, 1.12, .17, ink)

camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
scene.collection.objects.link(camera)
scene.camera = camera
camera.data.type = "ORTHO"
tilt = math.radians(9)
camera.location = centre + Vector((0, -20, 20 * math.tan(tilt)))
camera.rotation_euler = (math.pi / 2 - tilt, 0, 0)
camera.data.ortho_scale = max(width, height)
world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
back = world.node_tree.nodes["Background"]
sky = world.node_tree.nodes.new("ShaderNodeTexEnvironment")
sky.image = bpy.data.images.load(full(sheet["hdri"]))
world.node_tree.links.new(sky.outputs["Color"], back.inputs["Color"])
back.inputs["Strength"].default_value = sheet.get("sky", .7)
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy, sun.data.angle, sun.rotation_euler = 3.2, .08, (math.radians(62), 0, math.radians(-28))
scene.collection.objects.link(sun)

preferences = bpy.context.preferences.addons["cycles"].preferences
preferences.compute_device_type = "OPTIX"
preferences.get_devices()
for device in preferences.devices:
    device.use = device.type == "OPTIX"
print("DEVICES", [d.name for d in preferences.devices if d.use])
scene.render.engine = "CYCLES"
scene.cycles.device = "GPU"
scene.cycles.samples = sheet.get("samples", 96)
scene.cycles.use_denoising = True
# Small tiles and CPU denoising fit beside other work on an 8 GB card.
scene.cycles.use_auto_tile = True
scene.cycles.tile_size = 256
scene.cycles.denoising_use_gpu = False
scene.render.use_simplify = True
scene.cycles.texture_limit_render = "512"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.resolution_x = sheet.get("width", 2000)
scene.render.resolution_y = round(scene.render.resolution_x * height / width)
scene.render.filepath = os.path.abspath(out)
bpy.ops.render.render(write_still=True)
