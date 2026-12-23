# Block Zero key art kit for Blender: operators, weapons and lighting from the game's own files.
import bpy, bmesh, math, os
from mathutils import Vector, Matrix
S = os.environ["KEY"]; T = S + "/tex/"
def image(name, data=False):
    i = bpy.data.images.load(T + name, check_existing=True)
    if data: i.colorspace_settings.name = "Non-Color"
    return i
class Net:
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.t.nodes.clear(); s.out = s.n("OutputMaterial"); s.b = s.n("BsdfPrincipled"); s.link(s.b.outputs[0], s.out.inputs[0])
    def n(s, kind, **kw):
        x = s.t.nodes.new("ShaderNode" + kind)
        for k, v in kw.items(): setattr(x, k, v)
        return x
    def link(s, a, b): s.t.links.new(a, b)
    def tex(s, name, data=False, uv=None):
        x = s.n("TexImage", image=image(name, data), interpolation="Cubic" if not data else "Linear")
        if uv: s.link(uv, x.inputs[0])
        return x
    def math(s, op, a, b=None, c=None, clamp=False):
        x = s.n("Math", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if hasattr(v, "links") or hasattr(v, "is_linked"): s.link(v, x.inputs[i])
            else: x.inputs[i].default_value = v
        return x.outputs[0]
    def mix(s, f, a, b, mode="MIX"):
        x = s.n("Mix", data_type="RGBA", blend_type=mode)
        for sock, v in ((x.inputs[0], f), (x.inputs[6], a), (x.inputs[7], b)):
            if hasattr(v, "is_linked"): s.link(v, sock)
            else: sock.default_value = v if not isinstance(v, tuple) else (*v[:3], 1)
        return x.outputs[2]
def operator_material(look, tint=None, glow=0.):
    key = f"op{look}{tint}"
    if key in bpy.data.materials: return bpy.data.materials[key]
    k = Net(key); uv = k.n("UVMap", uv_map="UVMap").outputs[0]; col = k.tex(f"look{look}_col.png", uv=uv).outputs[0]; mask = k.n("SeparateColor"); k.link(k.tex(f"look{look}_mask.png", True, uv).outputs[0], mask.inputs[0]); pbr = k.n("SeparateColor"); k.link(k.tex(f"look{look}_pbr.png", True, uv).outputs[0], pbr.inputs[0])
    cover, skin, hair = mask.outputs; rough, metal, team = pbr.outputs; det = k.n("SeparateColor"); a = k.n("Attribute", attribute_name="_DETAIL"); k.link(a.outputs["Color"], det.inputs[0]); eye = det.outputs[2]
    skin = k.math("MULTIPLY", skin, k.math("SUBTRACT", 1, eye), clamp=True)
    if tint: lum = k.n("RGBToBW"); k.link(col, lum.inputs[0]); t = k.n("Mix", data_type="RGBA", blend_type="MULTIPLY"); t.inputs[0].default_value = 1; k.link(k.math("MULTIPLY", lum.outputs[0], 2.6), t.inputs[6]); t.inputs[7].default_value = (*tint, 1); col = k.mix(k.math("MULTIPLY", team, .85), col, t.outputs[2])
    k.link(col, k.b.inputs["Base Color"]); nm = k.n("NormalMap", uv_map="UVMap"); k.link(k.tex(f"look{look}_nor.png", True, uv).outputs[0], nm.inputs["Color"]); nm.inputs["Strength"].default_value = 1.15
    # Woven thread close up, pores on skin.
    noise = k.n("TexNoise"); noise.inputs["Scale"].default_value = 1400; noise.inputs["Detail"].default_value = 2; wave = k.n("TexVoronoi"); wave.inputs["Scale"].default_value = 900; geo = k.n("NewGeometry"); k.link(geo.outputs["Position"], noise.inputs["Vector"]); k.link(geo.outputs["Position"], wave.inputs["Vector"])
    bump = k.n("Bump"); bump.inputs["Strength"].default_value = .12; bump.inputs["Distance"].default_value = .0006; k.link(noise.outputs[0], bump.inputs["Height"]); k.link(nm.outputs[0], bump.inputs["Normal"]); k.link(bump.outputs[0], k.b.inputs["Normal"])
    k.link(k.math("ADD", k.math("MULTIPLY", rough, k.math("SUBTRACT", 1, eye)), k.math("MULTIPLY", eye, .08)), k.b.inputs["Roughness"]); k.link(metal, k.b.inputs["Metallic"]); k.link(cover, k.b.inputs["Alpha"])
    k.link(k.math("MULTIPLY", skin, .22), k.b.inputs["Subsurface Weight"]); k.b.inputs["Subsurface Radius"].default_value = (1, .32, .16); k.b.inputs["Subsurface Scale"].default_value = .012
    k.link(eye, k.b.inputs["Coat Weight"]); k.b.inputs["Coat Roughness"].default_value = .02; k.link(k.math("SUBTRACT", .5, k.math("MULTIPLY", hair, .42)), k.b.inputs["Specular IOR Level"]); k.b.inputs["Sheen Weight"].default_value = .06; k.b.inputs["Sheen Roughness"].default_value = .4
    return k.m
def orm_material(name, col, orm, nor, tint=None):
    if name in bpy.data.materials: return bpy.data.materials[name]
    k = Net(name); c = k.tex(col).outputs[0]
    if tint: c = k.mix(1., c, tint, "MULTIPLY")
    k.link(c, k.b.inputs["Base Color"]); s = k.n("SeparateColor"); k.link(k.tex(orm, True).outputs[0], s.inputs[0]); k.link(s.outputs[1], k.b.inputs["Roughness"]); k.link(s.outputs[2], k.b.inputs["Metallic"]); nm = k.n("NormalMap"); k.link(k.tex(nor, True).outputs[0], nm.inputs["Color"]); k.link(nm.outputs[0], k.b.inputs["Normal"])
    return k.m
def glove_material(look):
    name = f"glove{look}"
    if name in bpy.data.materials: return bpy.data.materials[name]
    k = Net(name); uv = k.n("UVMap", uv_map="UVMap").outputs[0]; m = k.n("VectorMath", operation="MULTIPLY_ADD"); k.link(uv, m.inputs[0]); m.inputs[1].default_value = (.5, .5, 1); m.inputs[2].default_value = (.5 * (look % 2), .5 * (1 - look // 2), 0)
    k.link(k.tex("operator_2.webp", uv=m.outputs[0]).outputs[0], k.b.inputs["Base Color"]); s = k.n("SeparateColor"); k.link(k.tex("operator_3.webp", True, uv).outputs[0], s.inputs[0]); k.link(s.outputs[1], k.b.inputs["Roughness"]); k.link(s.outputs[2], k.b.inputs["Metallic"]); nm = k.n("NormalMap"); k.link(k.tex("operator_4.webp", True, uv).outputs[0], nm.inputs["Color"]); k.link(nm.outputs[0], k.b.inputs["Normal"])
    return k.m
def operator(name, look, gun, at=(0, 0, 0), turn=0., tint=None, smooth=1):
    """Loads one frozen operator. Returns an empty that carries body, gloves and weapon (Blender axes, facing -Y at turn 0)."""
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f"{S}/glb/{name}.glb"); new = [o for o in bpy.data.objects if o not in before]; hold = bpy.data.objects.new("op_" + name, None); bpy.context.collection.objects.link(hold)
    for o in new:
        if o.type != "MESH": continue
        w = o.matrix_world.copy(); o.parent = None; o.data.transform(w); o.matrix_world = Matrix(); me = o.data; me.materials.clear(); body = o.name.startswith("body"); glove = o.name.startswith("glove")
        if body or glove:
            if body:
                uv = me.uv_layers[0].data; qx, qy = look % 2, look // 2
                for d in uv: u, v = d.uv; d.uv = (u * 2 - qx, 1 - ((1 - v) * 2 - qy))
            if me.has_custom_normals: bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.mesh.customdata_custom_splitnormals_clear(); o.select_set(False)
            b = bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b, verts=b.verts, dist=2e-5); [setattr(f, "smooth", True) for f in b.faces]; b.to_mesh(me); b.free()
            if smooth: m = o.modifiers.new("s", "SUBSURF"); m.levels = m.render_levels = smooth
            me.materials.append(operator_material(look, tint) if body else glove_material(look))
        else:
            [setattr(f, "use_smooth", True) for f in me.polygons]; part = o.name.split("_")[1]; kit = part in ("holo", "foregrip", "reflex", "scope", "suppressor", "angled"); base = "attachments" if kit else gun
            me.materials.append(orm_material(base, base + "_0.webp", base + "_1.webp", base + "_2.webp"))
        o.parent = hold
    for o in new:
        if o.type != "MESH": bpy.data.objects.remove(o)
    hold.location = at; hold.rotation_euler = (0, 0, turn); return hold
def reset(w, h, samples, cpu=False):
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = "CYCLES"; p = bpy.context.preferences.addons["cycles"].preferences
    try: p.compute_device_type = "OPTIX"
    except TypeError: p.compute_device_type = "CUDA"
    p.get_devices(); [setattr(d, "use", d.type != "CPU") for d in p.devices]; s.cycles.device = "CPU" if cpu else "GPU"; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = .015
    try: s.cycles.denoiser = "OPENIMAGEDENOISE"
    except TypeError: pass
    s.render.resolution_x, s.render.resolution_y = w, h; s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"; s.cycles.transparent_max_bounces = 24; return s
def sky(path, turn=0., power=1.):
    w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True; t = w.node_tree; e = t.nodes.new("ShaderNodeTexEnvironment"); e.image = bpy.data.images.load(path); m = t.nodes.new("ShaderNodeMapping"); c = t.nodes.new("ShaderNodeTexCoord"); m.inputs["Rotation"].default_value = (0, 0, turn); t.links.new(c.outputs["Generated"], m.inputs[0]); t.links.new(m.outputs[0], e.inputs[0]); b = t.nodes["Background"]; t.links.new(e.outputs[0], b.inputs[0]); b.inputs[1].default_value = power; return w
def light(kind, at, to, power, color, size=1., angle=None):
    d = bpy.data.lights.new("l", kind); d.energy = power; d.color = color
    if kind == "AREA": d.size = size
    if kind == "SUN": d.angle = size
    if kind == "SPOT": d.spot_size = angle or 1; d.shadow_soft_size = size
    o = bpy.data.objects.new("l", d); bpy.context.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler(); return o
def camera(at, to, lens, focus=None, stop=2.8, roll=0.):
    d = bpy.data.cameras.new("c"); o = bpy.data.objects.new("c", d); bpy.context.collection.objects.link(o); bpy.context.scene.camera = o; o.location = at; q = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y"); o.rotation_euler = (q @ __import__("mathutils").Quaternion((0, 0, 1), roll)).to_euler(); d.lens = lens
    if focus is not None: d.dof.use_dof = True; d.dof.focus_distance = focus; d.dof.aperture_fstop = stop
    return o
def render(path): s = bpy.context.scene; s.render.filepath = path; bpy.ops.render.render(write_still=True)
