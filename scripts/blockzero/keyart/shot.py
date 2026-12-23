# The cover: three operators in the Test Site street at sundown.
# KEY=<work> CORE=<repo> blender -b -P shot.py -- <out.png> <scale> <samples>
import sys, os; sys.path.insert(0, os.path.dirname(__file__)); import bzkey as k, bpy, math
from mathutils import Vector
a = sys.argv[sys.argv.index("--")+1:]; out, scale, samples = a[0], float(a[1]), int(a[2]); C = os.environ["CORE"]
s = k.reset(int(2176*scale), int(1360*scale), samples)
bpy.ops.import_scene.gltf(filepath=C + "/public/blockzero/maps/testsite/world.glb")
AZ = math.radians(21); CAM = Vector((-7.7, -10.4, 1.14)); D = Vector((math.sin(AZ), math.cos(AZ), .075)).normalized(); AIM = CAM + D*10; R = D.cross(Vector((0,0,1))).normalized()
def spot(ahead, right, z=0): p = CAM + Vector((D.x, D.y, 0)).normalized()*ahead + R*right; p.z = z; return p
face = math.atan2(-D.y, -D.x) + math.pi/2   # turn that faces the camera
# The sunset sits behind the squad: aim the fire of the sky (azimuth -65 deg) down the street.
want = math.atan2(D.y, D.x); k.sky(k.S + "/hdr/the_sky_is_on_fire.hdr", math.radians(-65) - want + .12, float(os.environ.get("SKY", .34)))
team = (.05,.52,.56)
# What the camera sees of the sky is deeper than what lights the scene.
t = s.world.node_tree; e = next(n for n in t.nodes if n.type == "TEX_ENVIRONMENT"); lit = t.nodes["Background"]; ga = t.nodes.new("ShaderNodeGamma"); ga.inputs[1].default_value = float(os.environ.get("SKYG", 2.1)); hs = t.nodes.new("ShaderNodeHueSaturation"); hs.inputs["Saturation"].default_value = 1.25; hs.inputs["Hue"].default_value = .512
seen = t.nodes.new("ShaderNodeBackground"); seen.inputs[1].default_value = float(os.environ.get("SKYC", .30)); lp = t.nodes.new("ShaderNodeLightPath"); mx = t.nodes.new("ShaderNodeMixShader"); wo = next(n for n in t.nodes if n.type == "OUTPUT_WORLD")
t.links.new(e.outputs[0], ga.inputs[0]); t.links.new(ga.outputs[0], hs.inputs["Color"]); t.links.new(hs.outputs[0], seen.inputs[0]); t.links.new(lp.outputs["Is Camera Ray"], mx.inputs[0]); t.links.new(lit.outputs[0], mx.inputs[1]); t.links.new(seen.outputs[0], mx.inputs[2]); t.links.new(mx.outputs[0], wo.inputs[0])
k.operator("leader", 2, "bx14", spot(2.75, .36), face + .30, team); k.operator("second", 1, "osprey", spot(3.5, 1.22), face - .10, team); k.operator("cover", 3, "bx14", spot(5.3, -.05), face - .95, team)
sun = Vector(CAM) + Vector((math.sin(math.radians(2)), math.cos(math.radians(2)), .17))*60; low = k.light("SUN", sun, spot(3, .6, 1.2), 17, (1, .46, .16), .02); low.visible_glossy = False
k.light("AREA", spot(.4, -2.4, 2.3), spot(2.9, .6, 1.4), 150, (.86, .92, 1), .9)           # cool sky fill from the front left
k.light("AREA", spot(4.4, 3.4, 2.4), spot(2.9, .8, 1.4), 300, (1, .50, .20), .7)            # warm kicker on the right
k.light("AREA", spot(3.7, -1.5, 2.2), spot(2.75, .45, 1.45), 75, (.2, .82, 1), .5)           # teal edge on the left
# Dust in the air over the whole street.
bpy.ops.mesh.primitive_cube_add(size=1, location=(6, 0, 6.5)); box = bpy.context.object; box.scale = (90, 60, 13); m = bpy.data.materials.new("air"); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); o = t.nodes.new("ShaderNodeOutputMaterial"); v = t.nodes.new("ShaderNodeVolumePrincipled"); v.inputs["Density"].default_value = float(os.environ.get("AIR", .003)); v.inputs["Color"].default_value = (1, .86, .72, 1); v.inputs["Anisotropy"].default_value = .55; t.links.new(v.outputs[0], o.inputs[1]); box.data.materials.append(m)
s.cycles.volume_bounces = 1
# Wet asphalt: broad puddles that carry the sky.
g = bpy.data.materials["asphalt"]; t = g.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); no = t.nodes.new("ShaderNodeTexNoise"); no.inputs["Scale"].default_value = .55; no.inputs["Detail"].default_value = 6; geo = t.nodes.new("ShaderNodeNewGeometry"); t.links.new(geo.outputs["Position"], no.inputs["Vector"]); r = t.nodes.new("ShaderNodeMapRange"); r.inputs["From Min"].default_value = .45; r.inputs["From Max"].default_value = .58; r.inputs["To Min"].default_value = .10; r.inputs["To Max"].default_value = .7; t.links.new(no.outputs[0], r.inputs["Value"]); t.links.new(r.outputs[0], b.inputs["Roughness"]); b.inputs["Specular IOR Level"].default_value = .7
fine = t.nodes.new("ShaderNodeTexNoise"); fine.inputs["Scale"].default_value = 160; fine.inputs["Detail"].default_value = 3; t.links.new(geo.outputs["Position"], fine.inputs["Vector"]); bu = t.nodes.new("ShaderNodeBump"); bu.inputs["Distance"].default_value = .006; t.links.new(r.outputs[0], bu.inputs["Strength"]); t.links.new(fine.outputs[0], bu.inputs["Height"]); t.links.new(bu.outputs[0], b.inputs["Normal"])
gl = bpy.data.materials.get("glow")
if gl:
    t = gl.node_tree; b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED"); src = b.inputs["Base Color"].links
    if src: t.links.new(src[0].from_socket, b.inputs["Emission Color"])
    b.inputs["Emission Strength"].default_value = float(os.environ.get("NEON", 3.2))
k.camera(CAM, AIM, float(os.environ.get("LENS", 37)), 2.75, 2.2, .015); b_ = os.environ.get('BORDER')
if b_: s.render.use_border = s.render.use_crop_to_border = True; s.render.border_min_x, s.render.border_max_x, s.render.border_min_y, s.render.border_max_y = map(float, b_.split(','))
s.view_settings.exposure = float(os.environ.get("EV", -.12)); k.render(out)
