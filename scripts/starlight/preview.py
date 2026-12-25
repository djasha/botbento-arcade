"""Shared Blender preview renders for the asset scripts (Cycles on the CPU)."""
import bpy, math
import numpy as np


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def add(name, v, faces, color=(.8, .8, .8), rough=.5, smooth=True, colors=None, image=None, uv=None, alpha=False, metal=0, emit=0):
    """v is Y-up; Blender is Z-up."""
    m = bpy.data.meshes.new(name); v = np.asarray(v); m.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], [list(map(int, f)) for f in faces]); m.update()
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
    if smooth: m.shade_smooth()
    mat = bpy.data.materials.new(name); mat.use_nodes = True; b = mat.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    if emit: b.inputs["Emission Color"].default_value = (*color, 1); b.inputs["Emission Strength"].default_value = emit
    if colors is not None:
        a = m.color_attributes.new("c", "FLOAT_COLOR", "POINT"); a.data.foreach_set("color", np.concatenate([colors, np.ones((len(colors), 1))], 1).astype(np.float32).ravel())
        n = mat.node_tree.nodes.new("ShaderNodeVertexColor"); n.layer_name = "c"; mat.node_tree.links.new(n.outputs[0], b.inputs["Base Color"])
    if image:
        layer = m.uv_layers.new(); layer.data.foreach_set("uv", np.asarray(uv, np.float32).ravel()); n = mat.node_tree.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(str(image)); mat.node_tree.links.new(n.outputs[0], b.inputs["Base Color"])
        if alpha: mat.node_tree.links.new(n.outputs[1], b.inputs["Alpha"])
    m.materials.append(mat); return o


def render(path, eye=(0, 1.0, 4), look=(0, 1.0, 0), lens=60, size=(700, 1000), samples=24):
    sc = bpy.context.scene; conv = lambda p: (p[0], -p[2], p[1])
    if not sc.camera:
        c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(c); sc.camera = c
        t = bpy.data.objects.new("t", None); sc.collection.objects.link(t); k = c.constraints.new("TRACK_TO"); k.target = t; k.track_axis = "TRACK_NEGATIVE_Z"; k.up_axis = "UP_Y"; sc["t"] = 1
        for p, e, s in (((-2.5, 3, 3), 220, 1.5), ((3, 2, 1.5), 90, 1), ((0, 3, -3), 200, 1)):
            l = bpy.data.objects.new("l", bpy.data.lights.new("l", "AREA")); l.data.energy = e; l.data.size = s; l.location = conv(p); sc.collection.objects.link(l); k = l.constraints.new("TRACK_TO"); k.target = t; k.track_axis = "TRACK_NEGATIVE_Z"; k.up_axis = "UP_Y"
        w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.55, .5, .55, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .6
    sc.camera.location = conv(eye); sc.camera.data.lens = lens; bpy.data.objects["t"].location = conv(look)
    sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.view_settings.view_transform = "AgX" if hasattr(sc.view_settings, "view_transform") else "Standard"
    sc.render.resolution_x, sc.render.resolution_y = size; sc.render.filepath = str(path); sc.render.threads_mode = "FIXED"; sc.render.threads = 14; bpy.ops.render.render(write_still=True)
