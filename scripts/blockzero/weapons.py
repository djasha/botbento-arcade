"""Builds Block Zero weapons and attachments from CC0 sources: splits moving parts,
paints procedural PBR finishes, bakes bevelled normals, edge wear and occlusion to
one texture set per gun, and derives a light third-person version of every gun.

Canonical space while building: +y is the muzzle, +z is up, metres, origin at the
firing hand. The GLB writer turns that into three.js space (muzzle toward -z)."""
import bpy, bmesh, json, math, os
import numpy as np
from mathutils import Matrix, Vector, Euler
import glb
from world import webp, read_image

# name: colour, roughness, metalness, edge wear, grain, takes camo
FINISH = dict(
    olive=((.128, .161, .082), .52, .14, .48, .46, 1), graphite=((.055, .058, .066), .52, .0, .35, .5, 1), receiver=((.075, .078, .086), .40, .85, .75, .35, 1), steel=((.34, .35, .37), .30, 1, .5, .2, 0), dark=((.025, .026, .03), .62, .0, .25, .5, 0),
    sand=((.36, .265, .165), .58, .0, .4, .55, 1), cream=((.64, .57, .47), .44, .0, .5, .35, 1), coral=((.72, .13, .06), .42, .0, .5, .35, 1), teal=((.03, .25, .27), .45, .0, .5, .4, 1), slate=((.095, .125, .13), .50, .0, .45, .5, 1),
    amber=((.88, .38, .035), .40, .0, .4, .3, 0), walnut=((.20, .075, .028), .42, .0, .45, 1, 1), rubber=((.03, .03, .032), .85, .0, .1, .8, 0), brass=((.80, .52, .20), .26, 1, .3, .2, 0), lens=((.01, .014, .02), .06, .2, 0, 0, 0),
    cloth=((.085, .098, .092), .93, .0, .05, 1, 0), trouser=((.15, .135, .105), .93, .0, .05, 1, 0), glove=((.032, .034, .038), .74, .0, .12, 1, 0), armour=((.30, .31, .32), .46, .0, .45, .5, 1), webbing=((.055, .056, .054), .88, .0, .1, 1, 0), boot=((.045, .038, .032), .66, .0, .25, .8, 0), visor=((.9, .9, .9), .12, .0, 0, 0, 2))
AMBER_GLOW = 0


def clear(): bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.data.objects)
    if path.endswith("fbx"): bpy.ops.import_scene.fbx(filepath=path)
    elif path.endswith("gltf") or path.endswith("glb"): bpy.ops.import_scene.gltf(filepath=path)
    else:
        with bpy.data.libraries.load(path) as (f, t): t.objects = f.objects
        for o in t.objects:
            if o: bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update(); return [o for o in bpy.data.objects if o not in before and o.type == "MESH"]


class Soup:
    """Triangle soup with part, finish and optional source UV per face."""
    def __init__(s): s.v, s.f, s.part, s.fin, s.uv = [], [], [], [], []
    def add(s, verts, faces, part, fin, uv=None):
        b = len(s.v); s.v += [tuple(v) for v in verts]
        for i, f in enumerate(faces): s.f.append(tuple(b + k for k in f)); s.part.append(part(f) if callable(part) else part); s.fin.append(fin(f) if callable(fin) else fin); s.uv.append(uv[i] if uv else None)


def take(S, o, M, part, fin, subsurf=1, limit=None, textured=False):
    """Copies an evaluated object. part and fin may be functions of the canonical face centre."""
    for m in o.modifiers:
        if m.type == "SUBSURF": m.levels = m.render_levels = subsurf
        if m.type in ("BEVEL", "NODES", "WEIGHTED_NORMAL", "EDGE_SPLIT"): m.show_viewport = m.show_render = False
    bpy.context.view_layer.update(); ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = bpy.data.meshes.new_from_object(ev); bm = bmesh.new(); bm.from_mesh(me); T = M @ o.matrix_world
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5 / max(1e-9, T.median_scale)); bmesh.ops.triangulate(bm, faces=bm.faces)
    if limit and len(bm.faces) > limit:
        t = bpy.data.meshes.new("d"); bm.to_mesh(t); q = bpy.data.objects.new("d", t); bpy.context.scene.collection.objects.link(q); d = q.modifiers.new("d", "DECIMATE"); d.ratio = limit / len(bm.faces); bpy.context.view_layer.update()
        t = bpy.data.meshes.new_from_object(q.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(q); bm.free(); bm = bmesh.new(); bm.from_mesh(t); bmesh.ops.triangulate(bm, faces=bm.faces)
    V = [T @ v.co for v in bm.verts]; flip = T.to_3x3().determinant() < 0; layer = bm.loops.layers.uv.active; F, U = [], []
    for f in bm.faces:
        ids = [l.vert.index for l in f.loops]; uv = [tuple(l[layer].uv) for l in f.loops] if textured and layer else None
        F.append(tuple(ids[::-1]) if flip else tuple(ids)); U.append(uv[::-1] if flip and uv else uv)
    mid = lambda f: sum((V[i] for i in f), Vector()) / 3
    names = [m.name if m else "" for m in me.materials] or [""]; slot = {f: names[min(bf.material_index, len(names) - 1)] for f, bf in zip(F, bm.faces)}
    pick = lambda q: q if not callable(q) else (lambda f: q(mid(f), slot[f])) if q.__code__.co_argcount == 2 else (lambda f: q(mid(f)))
    S.add(V, F, pick(part), pick(fin), U if textured else None); bm.free()


def prim(S, part, fin, kind, at, size, turn=(0, 0, 0), seg=16, taper=1.0, bevel=0.0):
    """Box or cylinder (along y) used for sights, rails and small hardware."""
    bm = bmesh.new()
    if kind == "box": bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    else: bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=size[0], radius2=size[0] * taper, depth=size[1]); bmesh.ops.rotate(bm, matrix=Matrix.Rotation(-math.pi / 2, 3, "X"), verts=bm.verts)
    if bevel: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if kind == "box" or e.calc_face_angle(0) > .7], offset=bevel, segments=1, affect="EDGES")
    bmesh.ops.triangulate(bm, faces=bm.faces); T = Matrix.Translation(at) @ Euler([math.radians(a) for a in turn]).to_matrix().to_4x4()
    S.add([T @ v.co for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces], part, fin); bm.free()


def ringtube(S, part, fin, y0, y1, r0, r1, at=(0, 0), seg=24, inner=None):
    """Hollow tube along y; used for optics and muzzle devices."""
    rows = [(y0, r0), (y1, r1), (y1, r1 * inner), (y0, r0 * inner)]; V, F = [], []
    for y, r in rows: V += [Vector((at[0] + math.cos(i / seg * 2 * math.pi) * r, y, at[1] + math.sin(i / seg * 2 * math.pi) * r)) for i in range(seg)]
    for j in range(4):
        for i in range(seg): a, b, c, d = j * seg + i, j * seg + (i + 1) % seg, (j + 1) % 4 * seg + (i + 1) % seg, (j + 1) % 4 * seg + i; F += [(a, c, b), (a, d, c)]
    S.add(V, F, part, fin)


# Materials ------------------------------------------------------------------
def finish_material(name, tex=None):
    """Node material exposing three emission-bakeable outputs: colour, ORM and camo mask."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; N = nt.nodes; Lk = nt.links.new
    b = N["Principled BSDF"]; geo = N.new("ShaderNodeNewGeometry"); bev = N.new("ShaderNodeBevel"); bev.samples = 12; bev.inputs[0].default_value = .0011
    ao = N.new("ShaderNodeAmbientOcclusion"); ao.samples = 24; ao.inputs["Distance"].default_value = .035
    dot = N.new("ShaderNodeVectorMath"); dot.operation = "DOT_PRODUCT"; Lk(geo.outputs["Normal"], dot.inputs[0]); Lk(bev.outputs[0], dot.inputs[1])
    edge = N.new("ShaderNodeMapRange"); edge.inputs[1].default_value = .995; edge.inputs[2].default_value = .86; edge.inputs[3].default_value = 0; edge.inputs[4].default_value = 1; Lk(dot.outputs["Value"], edge.inputs[0])
    tc = N.new("ShaderNodeTexCoord")
    def noise(scale, detail=6, stretch=None):
        n = N.new("ShaderNodeTexNoise"); n.inputs["Scale"].default_value = scale; n.inputs["Detail"].default_value = detail; src = tc.outputs["Object"]
        if stretch: mp = N.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = stretch; Lk(src, mp.inputs[0]); src = mp.outputs[0]
        Lk(src, n.inputs["Vector"]); return n.outputs[0]
    def math_(op, a, b_, clampit=False):
        n = N.new("ShaderNodeMath"); n.operation = op; n.use_clamp = clampit
        for i, q in enumerate((a, b_)):
            if isinstance(q, (int, float)): n.inputs[i].default_value = q
            else: Lk(q, n.inputs[i])
        return n.outputs[0]
    def mix(a, b_, k, mode="MIX"):
        n = N.new("ShaderNodeMix"); n.data_type = "RGBA"; n.blend_type = mode
        for i, q in ((0, k), (6, a), (7, b_)):
            if isinstance(q, (int, float)): n.inputs[i].default_value = q
            elif isinstance(q, tuple): n.inputs[i].default_value = (*q, 1)
            else: Lk(q, n.inputs[i])
        return n.outputs[2]
    if tex:
        base, orm, nor, *metallic = tex; uvn = N.new("ShaderNodeUVMap"); uvn.uv_map = "Source"
        def img(p, srgb):
            t = N.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(p, check_existing=True) if isinstance(p, str) else p; t.image.colorspace_settings.name = "sRGB" if srgb else "Non-Color"; Lk(uvn.outputs[0], t.inputs[0]); return t.outputs[0]
        colour = mix(img(base, True), (.9, .88, .86), .0); sp = N.new("ShaderNodeSeparateColor"); Lk(img(orm, False), sp.inputs[0]); rough, metal, camo = sp.outputs[1], sp.outputs[2], math_("SUBTRACT", 1., math_("MULTIPLY", edge.outputs[0], .85))
        if metallic:
            metal = img(metallic[0], False)
            camo = math_("MULTIPLY", camo, math_("SUBTRACT", 1., math_("MULTIPLY", metal, .24)))
        nm = N.new("ShaderNodeNormalMap"); nm.uv_map = "Source"; Lk(img(nor, False), nm.inputs["Color"]); normal = nm.outputs[0]
    else:
        col, rgh, met, wear, grain, camo = FINISH[name]; big, fine = noise(38, 8), noise(900, 3)
        scratch = noise(60, 5, (9, .7, 9)); mask = math_("MULTIPLY", edge.outputs[0], math_("MULTIPLY", math_("SUBTRACT", scratch, .33, True), 3.2, True)); mask = math_("MULTIPLY", mask, wear * 1.15, True)
        shade = N.new("ShaderNodeMapRange"); Lk(big, shade.inputs[0]); shade.inputs[1].default_value = .3; shade.inputs[2].default_value = .7; shade.inputs[3].default_value = .80; shade.inputs[4].default_value = 1.14
        c = tuple(col); vary = N.new("ShaderNodeCombineColor"); [Lk(shade.outputs[0], vary.inputs[i]) for i in range(3)]; base = mix(c, vary.outputs[0], 1.0, "MULTIPLY")
        if name == "walnut":
            w = N.new("ShaderNodeTexWave"); w.inputs["Scale"].default_value = 26; w.inputs["Distortion"].default_value = 9; w.inputs["Detail"].default_value = 4; mp = N.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (1, .12, 1); Lk(tc.outputs["Object"], mp.inputs[0]); Lk(mp.outputs[0], w.inputs[0]); base = mix(base, (.075, .024, .009), math_("MULTIPLY", w.outputs[1], .72))
        if name in ("cloth", "trouser"):
            blot = N.new("ShaderNodeMapRange"); Lk(noise(11, 3), blot.inputs[0]); blot.inputs[1].default_value = .50; blot.inputs[2].default_value = .53; blot.inputs[3].default_value = 0; blot.inputs[4].default_value = 1; base = mix(base, tuple(q * .52 for q in col), blot.outputs[0])
            spot = N.new("ShaderNodeMapRange"); Lk(noise(19, 2, (1, 1.6, 1)), spot.inputs[0]); spot.inputs[1].default_value = .60; spot.inputs[2].default_value = .62; spot.inputs[3].default_value = 0; spot.inputs[4].default_value = 1; base = mix(base, tuple(min(1, q * 1.65) for q in col), spot.outputs[0])
        bright = (.50, .50, .50) if met > .3 or name in ("graphite", "dark") else tuple(min(1, q * 1.5 + .14) for q in col); colour = mix(base, bright, mask)
        dirt = N.new("ShaderNodeMapRange"); Lk(ao.outputs[1], dirt.inputs[0]); dirt.inputs[1].default_value = .25; dirt.inputs[2].default_value = .85; dirt.inputs[3].default_value = .62; dirt.inputs[4].default_value = 1; dc = N.new("ShaderNodeCombineColor"); [Lk(dirt.outputs[0], dc.inputs[i]) for i in range(3)]; colour = mix(colour, dc.outputs[0], 1.0, "MULTIPLY")
        rough = math_("ADD", math_("SUBTRACT", rgh, math_("MULTIPLY", mask, .12)), math_("MULTIPLY", math_("SUBTRACT", big, .5), .32), True); metal = math_("MAXIMUM", met, math_("MULTIPLY", mask, .9 if met > .3 or name in ("graphite", "dark") else 0)); camo = math_("MULTIPLY", float(camo), math_("SUBTRACT", 1.0, math_("MULTIPLY", mask, .8)))
        bump = N.new("ShaderNodeBump"); bump.inputs["Strength"].default_value = .16 * grain; bump.inputs["Distance"].default_value = .0006; Lk(fine, bump.inputs["Height"]); Lk(bev.outputs[0], bump.inputs["Normal"]); normal = bump.outputs[0]
    Lk(normal, b.inputs["Normal"]); orm = N.new("ShaderNodeCombineColor"); Lk(ao.outputs[1], orm.inputs[0])
    for i, q in ((1, rough), (2, metal)):
        if isinstance(q, (int, float)): orm.inputs[i].default_value = q
        else: Lk(q, orm.inputs[i])
    mk = N.new("ShaderNodeCombineColor")
    for i in range(3):
        if isinstance(camo, (int, float)): mk.inputs[i].default_value = camo
        else: Lk(camo, mk.inputs[i])
    e = N.new("ShaderNodeEmission"); e.name = "E"; m["bz"] = 1
    r1, r2, r3 = N.new("NodeReroute"), N.new("NodeReroute"), N.new("NodeReroute"); r1.name, r2.name, r3.name = "colour", "orm", "camo"; Lk(colour, r1.inputs[0]); Lk(orm.outputs[0], r2.inputs[0]); Lk(mk.outputs[0], r3.inputs[0]); return m


def gpu(samples):
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA"):
        try: prefs.compute_device_type = kind; prefs.get_devices(); break
        except Exception: pass
    for d in prefs.devices: d.use = d.type != "CPU"
    sc.cycles.device = "GPU"; sc.cycles.samples = samples


def assemble(S, textured=None, smooth=38):
    me = bpy.data.meshes.new("gun"); me.from_pydata(S.v, [], S.f); o = bpy.data.objects.new("gun", me); bpy.context.scene.collection.objects.link(o)
    names = sorted(set(S.fin)); [me.materials.append(finish_material(n, textured.get(n) if textured else None)) for n in names]; me.polygons.foreach_set("material_index", [names.index(q) for q in S.fin]); me.polygons.foreach_set("use_smooth", [True] * len(S.f))
    a = me.attributes.new("part", "INT", "FACE"); order = sorted(set(S.part)); a.data.foreach_set("value", [order.index(p) for p in S.part])
    if any(S.uv): u = me.uv_layers.new(name="Source"); u.data.foreach_set("uv", np.array([q for f in S.uv for q in (f or [(0, 0)] * 3)], np.float32).ravel())
    uv = me.uv_layers.new(name="Bake"); me.uv_layers.active = uv; uv.active_render = True; bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=.0025, correct_aspect=True, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, margin=.0035); bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth)); bpy.context.view_layer.update(); return o, order


def bake(o, size, work, name, quality=(78, 72, 62), sizes=None):
    gpu(24); sc = bpy.context.scene; img = bpy.data.images.new("bake", size, size, float_buffer=True, alpha=False); img.colorspace_settings.name = "Non-Color"; out = {}
    for m in o.data.materials: t = m.node_tree.nodes.new("ShaderNodeTexImage"); t.image = img; m.node_tree.nodes.active = t
    def grab(): return np.array(img.pixels[:], np.float32).reshape(size, size, 4)[::-1, :, :3].copy()
    for key in ("colour", "orm", "camo"):
        for m in o.data.materials: nt = m.node_tree; nt.links.new(nt.nodes[key].outputs[0], nt.nodes["E"].inputs[0]); nt.links.new(nt.nodes["E"].outputs[0], nt.nodes["Material Output"].inputs[0])
        bpy.ops.object.bake(type="EMIT", margin=6, use_clear=True); out[key] = grab()
    for m in o.data.materials: nt = m.node_tree; nt.links.new(nt.nodes["Principled BSDF"].outputs[0], nt.nodes["Material Output"].inputs[0])
    bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", margin=6, use_clear=True); out["normal"] = grab()
    c = np.clip(out["colour"], 0, 1); c = np.where(c <= .0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 1e-6), 1 / 2.4) - .055); rgba = np.concatenate([c, np.where(out["camo"][..., :1] > 1.4, 0, np.round(np.clip(out["camo"][..., :1], 0, 1)*4) * .125 + .5)], 2)
    sz = sizes or (size, size, size); paths = [f"{work}/{name}_{k}.webp" for k in ("diff", "nor", "orm")]
    webp(rgba, paths[0], quality[0], (sz[0], sz[0]), "-alpha_q", "70", "-exact"); webp(out["normal"], paths[1], quality[1], (sz[1], sz[1]), "-sharp_yuv"); webp(out["orm"], paths[2], quality[2], (sz[2], sz[2]), "-sharp_yuv"); return paths, dict(colour=c, orm=out["orm"])


three = lambda q: (q[0], q[2], -q[1])


def corners(o):
    me = o.data; n = len(me.loops); vi = np.empty(n, np.int64); me.loops.foreach_get("vertex_index", vi); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)[vi]; no = np.array([tuple(c.vector) for c in me.corner_normals]); uv = np.empty(n * 2); me.uv_layers["Bake"].data.foreach_get("uv", uv); uv = uv.reshape(-1, 2)
    part = np.empty(len(me.polygons), np.int64); me.attributes["part"].data.foreach_get("value", part); faces = np.arange(n).reshape(-1, 3); swap = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1); return swap(co), swap(no), uv, faces, part


def export(W, o, order, paths, name, pivots, sockets, parent=None):
    v, n, uv, faces, part = corners(o); uv = np.stack([uv[:, 0], 1 - uv[:, 1]], 1); mat = W.material(name, *paths) if isinstance(paths, list) else paths
    root = W.empty(name, extra=sockets and {k: [round(float(c), 4) for c in (three(q) if len(q) == 3 else q)] for k, q in sockets.items()}, parent=parent)
    for i, p in enumerate(order):
        ids = faces[part == i].ravel(); pv = np.array(three(pivots.get(p, (0, 0, 0)))); node = W.empty(p, pv, root)
        W.mesh(p + "_mesh", v[ids] - pv, n[ids], [(k, k + 1, k + 2) for k in range(0, len(ids), 3)], [mat] * (len(ids) // 3), uv[ids], parent=node)
    return root


def lite(W, o, order, tex, name, target, skip=(), shift=(0, 0, 0)):
    """Third-person version: decimated, vertex coloured with the baked albedo."""
    q = o.copy(); q.data = o.data.copy(); bpy.context.scene.collection.objects.link(q); bm = bmesh.new(); bm.from_mesh(q.data); a = bm.faces.layers.int["part"]; bmesh.ops.delete(bm, geom=[f for f in bm.faces if order[f[a]] in skip], context="FACES"); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0012)
    # Spend the collapse budget on silhouette, not disconnected screws or
    # pins. In particular, preserve the Scout's thin forward barrel.
    if target > 1000:
        seen, small = set(), []
        for v in bm.verts:
            if v in seen: continue
            island, stack = [], [v]
            while stack:
                u = stack.pop()
                if u in seen: continue
                seen.add(u); island.append(u)
                stack.extend(e.other_vert(u) for e in u.link_edges)
            if max(np.ptp([tuple(u.co) for u in island], axis=0)) < .014: small.extend(island)
        bmesh.ops.delete(bm, geom=small, context="VERTS")
    bm.to_mesh(q.data); bm.free()
    d = q.modifiers.new("d", "DECIMATE")
    if name == "scout":
        barrel = q.vertex_groups.new(name="barrel")
        barrel.add([v.index for v in q.data.vertices if v.co.y > .76], 1, "REPLACE")
        d.vertex_group = barrel.name; d.invert_vertex_group = True; d.vertex_group_factor = 1
    d.ratio = min(1, target / max(1, len(q.data.polygons))); d.use_collapse_triangulate = True; bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(q.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(q); q = bpy.data.objects.new("lite", me)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); me.set_sharp_from_angle(angle=math.radians(48))
    v, n, uv, faces, part = corners(q)
    mid = uv.reshape(-1, 3, 2).mean(1).repeat(3, 0)*.55 + uv*.45
    def sample(image):
        h, w, _ = image.shape
        x = np.clip((mid[:, 0]*w).astype(int), 0, w-1)
        y = np.clip(((1-mid[:, 1])*h).astype(int), 0, h-1)
        return image[y, x]
    k = sample(tex["orm"])
    metal = np.where(k[:, 2] > .5, .502, 0)
    rgb = sample(tex["colour"]) ** 2.2 * (.45 + .55*k[:, :1])
    color = np.column_stack([rgb, metal + np.clip(k[:, 1], 0, 1)*.494])
    W.mesh(name, v-np.array(three(shift)), n, faces.tolist(), [0]*len(faces), color=color)
    bpy.data.meshes.remove(me)


# Gun definitions --------------------------------------------------------------
def T(scale, spin, origin):
    """Source space to canonical: spin about z, scale, then move the firing hand to the origin."""
    return Matrix.Translation([-c for c in origin]) @ Matrix.Rotation(math.radians(spin), 4, "Z") @ Matrix.Scale(scale, 4)


def rail(S, part, y0, y1, z, w=.0105, fin="receiver", n=None):
    prim(S, part, fin, "box", (0, (y0 + y1) / 2, z), (w * 1.7, y1 - y0, .004)); n = n or round((y1 - y0) / .0105)
    for i in range(n): prim(S, part, fin, "box", (0, y0 + (i + .5) * (y1 - y0) / n, z + .0036), (w * 2, (y1 - y0) / n * .55, .0036), bevel=.0006)


def panel(S, x, y, z, length, height, paint, slots):
    """Recessed louvres and hex fasteners on a stamped cover."""
    sign = 1 if x > 0 else -1
    prim(S, "body", paint, "box", (x, y, z), (.006, length, height), bevel=.002)
    for i in range(slots):
        prim(S, "body", "dark", "box", (x + sign*.0027, y + length*.67*((i+.5)/slots-.5), z), (.0015, length*.35/slots, height*.62), (-22, 0, 0), bevel=.00065)
    for end in (-1, 1):
        for radius, off, mat in ((.0037, .003, "steel"), (.002, .004, "dark")):
            prim(S, "body", mat, "cyl", (x + sign*off, y + length*.414*end, z), (radius, .0014), (0, 0, 90), 6)


def bx14(src, S):
    M = T(1.0, 0, (-.0005, -.072, -.055)); y = lambda v: v + .072; z = lambda v: v + .055
    for o in load(src + "/guns/x_m4a1_0/M4A1/M4A1.fbx"):
        n = o.name
        if n == "Barrel": tower = lambda c: y(.408) < c.y < y(.475) and c.z > z(.053); take(S, o, M, lambda c: "irons" if tower(c) else "body", lambda c: "receiver" if tower(c) else "sand" if y(.118) < c.y < y(.302) else "steel" if c.y > y(.49) else "receiver")
        elif n == "Base": take(S, o, M, "body", lambda c: "sand" if c.z < z(-.036) and c.y < y(-.042) else "receiver")
        elif n == "Stock": take(S, o, M, "body", lambda c: "receiver" if c.y > y(-.155) else "sand")
        elif n == "Magazine": take(S, o, M, "mag", "graphite")
        elif n == "Charging_Handle": take(S, o, M, "bolt", "steel")
        elif n.startswith("Sight") or n.startswith("Switch"): take(S, o, M, "irons", "receiver")
        elif n == "Firemode_Selector": take(S, o, M, "body", "steel")
        else: take(S, o, M, "body", "steel" if "Ejector" in n else "receiver")
    return dict(pivots=dict(mag=(0, y(.06), z(-.0)), bolt=(0, y(-.08), z(.042))), sockets=dict(muzzle=(0, y(.538), z(.0195)), optic=(0, y(-.005), z(.0515)), iron=(-.0005, y(-.069), z(.0745)), under=(0, y(.215), z(-.0125)), eject=(.026, y(.045), z(.02)), laser=(.031, y(.27), z(.019)), left=(0, y(.215), z(-.012)), mag=(0, y(.075), z(-.11)), tint=(1, .6, .1)))


def koi9(src, S):
    M = T(.098, 180, (-.217 * .098, .098 * 1.02, -.098 * 2.48)); fin = {"Material.001": "cream", "Material.002": "coral", "Material.003": "graphite", "Material.004": "receiver", "Material.005": "amber", "Material.006": "steel", "": "graphite"}; at = lambda x, q, w: ((x - .217) * -.098, -q * .098 - .098 * 1.02, (w + 2.48) * .098)
    for o in load(src + "/guns/smg.blend"):
        n = o.name; mat = next((m.name for m in o.data.materials if m), "")
        if n in ("Plane.068", "Plane.069", "Plane.056"): continue
        part = "mag" if n in ("Plane.063", "Plane.064", "Plane.065", "Plane.066", "Plane.067") else "bolt" if n in ("Cube.003",) else "irons" if n in ("Plane.011", "Plane.012", "Plane.043", "Cylinder.006", "Cylinder.010") else "body"; f = "receiver" if part == "irons" else "steel" if part == "bolt" else fin.get(mat, "graphite")
        if n == "Plane.063": f = "dark"
        if n == "Plane.017": f = "rubber"
        take(S, o, M, part, f, subsurf=0 if n[:9] == "Cylinder." and n[9:] in {f"{i:03d}" for i in range(6, 22)} else 1, limit=420 if n in ("Plane.025", "Plane.063", "Cylinder.004") else 160 if n.startswith("Cylinder.0") and int(n[9:]) > 5 else 365)
    rail(S, "body", -.052, .074, .1856)
    for side in (-1, 1):
        panel(S, .027 * side, -.094, .081, .116, .029, "coral", 6)
    h = Hardware(S)
    for side in (-1, 1):
        h.box("receiver", -158, 121, 5, 61, 16, side*26, b=2)
        for i in range(5): h.box("coral", -177+i*10, 121, 3, 4, 11, side*29, 25)
    return dict(pivots=dict(mag=at(.217, 1.2, -2.4), bolt=at(.217, -.9, -1.22)), sockets=dict(muzzle=at(.217, -3.25, -1.363), optic=at(.217, -1.55, -.53), iron=at(.217, .28, -.245), under=at(.217, -2.3, -2.0), eject=at(.0, .9, -1.45), laser=at(-.04, -1.95, -1.32), left=at(.217, -2.0, -2.2), mag=at(.217, 1.0, -3.5), tint=(1, .35, .2)))


def longbow(src, S):
    k = .1165; M = T(k, 90, (0, -1.95 * k, -.42 * k)); at = lambda x, y, z: (-y * k, (x + 1.95) * k, (z + .42) * k)
    body = lambda c: "steel" if c.y > at(4.2, 0, 0)[1] else "receiver" if c.y > at(1.86, 0, 0)[1] else "rubber" if c.y < at(-4.55, 0, 0)[1] else "slate" if c.z > at(0, 0, -.2)[2] or c.y < at(-3.1, 0, 0)[1] else "dark"
    for o in load(src + "/guns/ksr-29.blend"):
        if o.name == "Cube": take(S, o, M, "body", body, subsurf=1, limit=9000)
        elif o.name == "Cube.003": take(S, o, M, "native", lambda c: "receiver", subsurf=1, limit=2600)
        elif o.name == "Cube.004": take(S, o, M, "mag", "dark")
    prim(S, "bolt", "steel", "cyl", at(-1.25, -.27, .30), (.0052, .034), (0, 0, 90), 12); prim(S, "bolt", "steel", "cyl", at(-1.25, -.47, .19), (.0045, .03), (0, 50, 90), 12); prim(S, "bolt", "dark", "cyl", at(-1.25, -.60, .06), (.0095, .02), (0, 50, 90), 14, .8, .002)
    prim(S, "body", "coral", "box", at(1.6, 0, .515), (.034, .012, .004), bevel=.001); rail(S, "body", at(-1.9, 0, 0)[1], at(.1, 0, 0)[1], at(0, 0, .60)[2])
    prim(S, "irons", "receiver", "box", at(-1.75, 0, .80), (.02, .008, .022), bevel=.001); prim(S, "irons", "receiver", "box", at(1.72, 0, .76), (.004, .006, .034))
    return dict(pivots=dict(mag=at(-.7, 0, .1), bolt=at(-1.25, 0, .3)), sockets=dict(muzzle=at(4.9, 0, .41), optic=at(-1.0, 0, .645), iron=at(-1.75, 0, .915), native=at(-2.76, 0, 1.17), under=at(1.05, 0, -.18), eject=at(-.9, -.22, .3), laser=at(1.3, -.2, .1), left=at(.55, 0, -.16), mag=at(-.7, 0, -.5), tint=(.3, .9, 1)))


def breach12(src, S):
    k = .86; M = T(k, 0, (0, -.262 * k, -.012 * k)); at = lambda x, y, z: (x, (y + .262) * k, (z + .012) * k)
    o = load(src + "/guns/x_Shotgun_2/Shotgun.blend")[0]
    take(S, o, M, lambda c, m: "bolt" if m == "Wood" and c.y > at(0, -.05, 0)[1] else "body", lambda c, m: ("rubber" if c.y < at(0, -.588, 0)[1] else "walnut") if m == "Wood" else "receiver" if c.y < at(0, -.05, 0)[1] else "steel")
    for i in range(5): prim(S, "body", "brass" if i % 2 else "coral", "cyl", (-.0265, at(0, -.215 + i * .026, 0)[1], at(0, 0, .058)[2]), (.0088, .05), (90, 0, 0), 14); prim(S, "body", "brass", "cyl", (-.0265, at(0, -.215 + i * .026, 0)[1], at(0, 0, .058)[2] - .026), (.0092, .008), (90, 0, 0), 14)
    prim(S, "body", "dark", "box", (-.0215, at(0, -.163, 0)[1], at(0, 0, .058)[2]), (.004, .13, .03), bevel=.001); rail(S, "body", at(0, -.24, 0)[1], at(0, -.09, 0)[1], at(0, 0, .1085)[2])
    prim(S, "irons", "receiver", "box", at(0, -.23, .1235), (.017, .008, .011), bevel=.001); prim(S, "irons", "amber", "cyl", at(0, .597, .1135), (.0024, .02), seg=10); prim(S, "irons", "receiver", "box", at(0, .597, .1075), (.004, .016, .012))
    return dict(pivots=dict(bolt=at(0, .11, .04)), sockets=dict(muzzle=at(0, .615, .087), optic=at(0, -.165, .1155), iron=at(0, -.23, .1335), under=at(0, .11, .022), eject=at(.024, -.1, .075), laser=at(.021, .3, .055), left=at(0, .115, .026), mag=at(0, -.12, .03), tint=(1, .55, .15)))


def m9(src, S):
    base = src + "/poly/service_pistol/"; k = 1.06; M = Matrix.Translation((0, .012, -.04 * k)) @ Matrix.Rotation(math.radians(90), 4, "Z") @ Matrix.Scale(k, 4); at = lambda x, z: (0, x * k + .012, (z - .19) * k)
    for o in load(base + "service_pistol.gltf"):
        n = o.name.replace("service_pistol_", "")
        if n in ("pistol_a", "slide_a", "hammer_a", "trigger_a"): take(S, o, M, "slide" if n == "slide_a" else "body", "service", textured=True, limit=6000)
        elif n == "magazine_loaded": take(S, o, Matrix.Translation((0, .012 + .0805 * k, -.0405 * k)) @ Matrix.Rotation(math.radians(90), 4, "Z") @ Matrix.Scale(k, 4), "mag", "service", textured=True, limit=1800)
    prim(S, "body", "amber", "cyl", (0, at(.168, 0)[1], at(0, .2235)[2]), (.0014, .006), seg=8)
    return dict(textured=dict(service=[f"{base}textures/service_pistol_{q}_1k.jpg" for q in ("diff", "arm", "nor_gl")]), pivots=dict(mag=at(-.0, .16), slide=(0, 0, 0)), sockets=dict(muzzle=at(.176, .2115), optic=at(.03, .2275), iron=at(-.012, .2285), under=at(.075, .17), eject=(.012, at(.05, 0)[1], at(0, .225)[2]), laser=at(.09, .19), left=(-.004, at(-.03, 0)[1], at(0, .135)[2]), mag=at(-.02, .09), tint=(1, .7, .25)))


def vectors(src, S):
    k = .0585; M = T(k, -90, (0, -.05 * k, .72 * k)); at = lambda x, y, z: (y * k, -x * k + .05 * k, (z - .72) * k)
    fin = lambda c: "teal" if c.z < at(0, 0, .95)[2] and c.y < at(-.95, 0, 0)[1] else "receiver" if c.y > at(-2.05, 0, 0)[1] else "graphite" if c.z < at(0, 0, 1.12)[2] else "receiver"
    for o in load(src + "/guns/uzi.blend"):
        if o.name == "Body": take(S, o, M, "body", fin)
        elif o.name == "Mag": take(S, o, M, "mag", "dark")
    prim(S, "bolt", "steel", "box", at(-.95, 0, 2.33), (.012, .018, .014), bevel=.002); rail(S, "body", at(1.2, 0, 0)[1], at(-.55, 0, 0)[1], at(0, 0, 2.24)[2]); prim(S, "body", "coral", "box", at(-1.75, 0, 2.2), (.02, .012, .003), bevel=.001)
    prim(S, "irons", "amber", "box", at(-1.98, 0, 2.38), (.0028, .005, .02)); prim(S, "irons", "receiver", "box", at(1.55, -.13, 2.4), (.004, .005, .016)); prim(S, "irons", "receiver", "box", at(1.55, .13, 2.4), (.004, .005, .016)); prim(S, "body", "graphite", "box", at(1.98, 0, 1.55), (.028, .008, .045), bevel=.002)
    for side in (-1, 1):
        panel(S, .0165 * side, -.037, .058, .091, .024, "teal", 5)
    h = Hardware(S)
    h.pins(15, [(9, 63), (69, 62), (6, -6), (-3, -62)])
    for side in (-1, 1):
        h.box("graphite", 2, -31, 4, 36, 63, side*14, b=1.6)
        for i in range(9): h.box("teal", 2, -55+i*6, 2, 33, 3, side*16, -8)
    return dict(pivots=dict(mag=at(-.05, 0, .7), bolt=at(-.95, 0, 2.3)), sockets=dict(muzzle=at(-3.09, 0, 1.62), optic=at(.45, 0, 2.33), iron=at(1.55, 0, 2.53), under=at(-1.6, 0, 1.0), eject=at(-.2, .31, 1.95), laser=at(-1.5, .33, 1.3), left=at(-1.7, 0, .95), mag=at(-.05, 0, -1.6), tint=(.2, 1, .9)))


def attachments(src, S):
    """Every attachment sits on its own socket origin. Lenses are added at runtime."""
    p = "holo"; prim(S, p, "receiver", "box", (0, 0, .007), (.034, .078, .014), bevel=.002); prim(S, p, "graphite", "box", (0, -.012, .019), (.036, .05, .012), bevel=.002)
    for x in (-.0195, .0195): prim(S, p, "graphite", "box", (x, .016, .036), (.0045, .036, .044), bevel=.0012)
    prim(S, p, "graphite", "box", (0, .016, .0585), (.043, .036, .0045), bevel=.0012); prim(S, p, "amber", "box", (0, .0345, .0585), (.02, .002, .003)); prim(S, p, "dark", "cyl", (.024, -.012, .012), (.006, .008), (0, 0, 90), 12); prim(S, p, "steel", "cyl", (-.024, .012, .007), (.0055, .012), (0, 0, 90), 6)
    for x in (-.008, .008): prim(S, p, "rubber", "box", (x, -.0385, .019), (.01, .003, .006), bevel=.0008)
    p = "reflex"; prim(S, p, "receiver", "box", (0, .002, .006), (.032, .05, .012), bevel=.002); prim(S, p, "receiver", "box", (0, .002, .016), (.016, .036, .014), bevel=.002)
    ringtube(S, p, "graphite", -.046, -.034, .0235, .0245, (0, .040), 28, .86); ringtube(S, p, "graphite", -.034, .034, .0205, .0205, (0, .040), 28, .88); ringtube(S, p, "graphite", .034, .056, .0235, .0255, (0, .040), 28, .88); prim(S, p, "dark", "cyl", (0, .002, .064), (.008, .009), (90, 0, 0), 14); prim(S, p, "dark", "cyl", (.0245, .002, .040), (.008, .009), (0, 0, 90), 14); ringtube(S, p, "amber", .0335, .0358, .0242, .0242, (0, .040), 28, .9); prim(S, p, "steel", "cyl", (-.021, .002, .008), (.006, .012), (0, 0, 90), 6)
    o = [q for q in load(src + "/guns/scope.blend") if q.name == "Scope"][0]; take(S, o, Matrix.Translation((0, .01, .0305)) @ Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Scale(1.15, 4), "scope", "graphite")
    p = "suppressor"; ringtube(S, p, "dark", -.012, .0, .0125, .0165, (0, 0), 24, .5); ringtube(S, p, "graphite", .0, .128, .0185, .0185, (0, 0), 24, .32)
    for i in range(3): ringtube(S, p, "dark", .018 + i * .038, .024 + i * .038, .0192, .0192, (0, 0), 24, .9)
    ringtube(S, p, "steel", .128, .134, .0175, .015, (0, 0), 24, .36)
    p = "compensator"; ringtube(S, p, "steel", -.014, .004, .0118, .0142, (0, 0), 20, .55); ringtube(S, p, "receiver", .004, .056, .0148, .0148, (0, 0), 20, .5)
    for i in range(3):
        for a in (-38, 0, 38): prim(S, p, "dark", "box", (math.sin(math.radians(a)) * .0142, .014 + i * .0145, math.cos(math.radians(a)) * .0142), (.0062, .0085, .0025), (0, a, 0), bevel=.0006)
    ringtube(S, p, "amber", .056, .0585, .0145, .0135, (0, 0), 20, .58)
    p = "foregrip"; prim(S, p, "receiver", "box", (0, 0, -.005), (.026, .046, .01), bevel=.0015)
    for i in range(8): r = .0135 + .0022 * math.sin(i / 7 * math.pi); prim(S, p, "graphite" if i % 2 else "rubber", "cyl", (0, .001 * i, -.014 - i * .0108), (r, .0112), (90, 0, 0), 14)
    prim(S, p, "amber", "cyl", (0, .009, -.1), (.0128, .003), (90, 0, 0), 14); prim(S, p, "dark", "cyl", (0, .009, -.104), (.0135, .006), (90, 0, 0), 14)
    p = "angled"; prim(S, p, "receiver", "box", (0, 0, -.004), (.026, .098, .008), bevel=.0015)
    for i in range(6): prim(S, p, "graphite" if i % 2 else "rubber", "box", (0, .038 - i * .0145, -.012 - i * .0052), (.024 - i * .0005, .0165, .012 + i * .0062), (-20, 0, 0), bevel=.003)
    prim(S, p, "amber", "box", (0, .0485, -.0095), (.016, .003, .006), bevel=.0008)
    p = "laser"; prim(S, p, "graphite", "box", (.010, 0, 0), (.02, .066, .024), bevel=.002); prim(S, p, "dark", "cyl", (.010, .034, .005), (.0058, .008), seg=14); prim(S, p, "dark", "cyl", (.010, .034, -.006), (.0045, .006), seg=14); prim(S, p, "amber", "box", (.0205, -.012, 0), (.001, .022, .006)); prim(S, p, "steel", "cyl", (.010, .0385, .005), (.0036, .0012), seg=12)
    p = "fastmag"; prim(S, p, "amber", "box", (0, 0, -.006), (.026, .066, .010), bevel=.002); prim(S, p, "amber", "box", (0, -.026, -.022), (.018, .006, .03), bevel=.002); prim(S, p, "amber", "box", (0, .026, -.022), (.018, .006, .03), bevel=.002); prim(S, p, "amber", "box", (0, 0, -.038), (.018, .056, .006), bevel=.002)
    p = "frag"; bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=.031); bmesh.ops.triangulate(bm, faces=bm.faces); V = [Vector((v.co.x, v.co.y, v.co.z * 1.18)) for v in bm.verts]
    V = [v * (1 - .055 * (abs(math.sin(v.z * 170)) < .3 or abs(math.sin(math.atan2(v.y, v.x) * 4)) < .24)) for v in V]; S.add(V, [tuple(v.index for v in f.verts) for f in bm.faces], p, "slate"); bm.free()
    prim(S, p, "steel", "cyl", (0, 0, .041), (.0115, .016), (90, 0, 0), 14); prim(S, p, "steel", "box", (.0135, 0, .034), (.0035, .011, .036), (0, -16, 0), bevel=.001); prim(S, p, "amber", "cyl", (0, 0, .031), (.0165, .004), (90, 0, 0), 16); ringtube(S, p, "steel", -.0012, .0012, .011, .011, (-.021, .046), 16, .8)
    p = "knife"; prim(S, p, "rubber", "box", (0, -.045, 0), (.017, .10, .026), bevel=.005); prim(S, p, "steel", "box", (0, .012, 0), (.009, .01, .05), bevel=.002); V = [Vector(q) for q in ((-.0022, .017, -.015), (.0022, .017, -.015), (.0022, .017, .016), (-.0022, .017, .016), (-.0018, .125, -.012), (.0018, .125, -.012), (.0022, .118, .016), (-.0022, .118, .016), (0, .168, .010))]; S.add(V, [(0, 1, 5), (0, 5, 4), (1, 2, 6), (1, 6, 5), (2, 3, 7), (2, 7, 6), (3, 0, 4), (3, 4, 7), (4, 5, 8), (5, 6, 8), (6, 7, 8), (7, 4, 8), (0, 3, 2), (0, 2, 1)], p, "steel"); prim(S, p, "amber", "box", (0, -.097, 0), (.018, .006, .027), bevel=.002)
    return dict(pivots={}, sockets=dict(holo=(0, .016, .036), reflex=(0, -.046, .040), scope=(0, -.08, .0365), suppressor=(0, .134, 0), compensator=(0, .0585, 0), laser=(.010, .040, .005)))


def mm(*q): return tuple(v * .001 for v in q)


class Hardware:
    """Detail dimensions in mm. Coordinates run across, forward and up."""
    def __init__(self, soup): self.s = soup

    def box(self, mat, y, z, w, d, h, x=0, a=0, b=1, p="body"):
        prim(self.s, p, mat, "box", mm(x, y, z), mm(w, d, h), (a, 0, 0), bevel=min(b, .43*min(w, d, h))*.001)

    def cyl(self, mat, y, z, r, d, x=0, turn=0, p="body", n=16, taper=1, b=0):
        prim(self.s, p, mat, "cyl", mm(x, y, z), mm(r, d), (0, 0, turn), n, taper, b*.001)

    def pins(self, x, positions, p="body"):
        for side in (-1, 1):
            for y, z in positions:
                for off, r, mat, seg in ((0, 4.6, "dark", 12), (1, 3.6, "steel", 12), (1.6, 1.8, "dark", 6)):
                    self.cyl(mat, y, z, r, 2, side*(x+off), 90, p, seg)

    def sights(self, rear, front, base, tip, foot, pistol=False):
        box = lambda *args, **kw: self.box(*args, **kw, p="irons")
        box("receiver", rear, (base+tip-6)/2, 23, 14, tip-base-4, b=1.4)
        for s in (-1, 1):
            box("dark", rear, tip-2, 6, 12, 8, s*8, b=1.3)
            self.cyl("cream", rear-6, tip-1, 1.1, 1.4, s*7, p="irons", n=10)
        box("receiver", front, (foot+tip-9)/2, 13, 18, tip-foot-7, b=1.6)
        box("dark", front, tip-5, 3.6, 7, 11)
        self.cyl("amber", front-2, tip-1, 1.45, 5, p="irons", n=12)
        if not pistol:
            for s in (-1, 1): box("receiver", front, tip-3, 2.5, 11, 17, s*7)
            self.pins(10, [(rear, base+4)], "irons")

    def mounts(self, optic, deck, grip, floor, width, laser_z):
        self.box("receiver", optic, deck-7, 19, 106, 7)
        rail(self.s, "body", (optic-52)*.001, (optic+52)*.001, (deck-5.4)*.001)
        self.box("receiver", grip, floor+5, 23, 104, 10, b=2)
        self.box("receiver", grip, laser_z, 7, 68, 18, width-3, b=2)


    def shell(self, mat, sections, p="body"):
        """Loft chamfered sections (station, width, bottom, top, corner)."""
        verts, faces = [], []
        for y, w, lo, hi, c in sections:
            x = w/2
            verts.extend(mm(u, y, z) for u, z in ((x-c, lo), (x, lo+c), (x, hi-c), (x-c, hi), (c-x, hi), (-x, hi-c), (-x, lo+c), (c-x, lo)))
        end = len(verts)-8
        for i in range(8):
            j = (i+1)%8
            for k in range(0, end, 8):
                faces.extend(((k+i, k+i+8, k+j), (k+j, k+i+8, k+j+8)))
        for i in range(1, 7): faces.extend(((0, i, i+1), (end, end+i+1, end+i)))
        self.s.add(verts, faces, p, mat)

    def guard(self, z, mat):
        self.box(mat, -6, z-39, 31, 48, 115, a=-14, b=9)
        self.box("rubber", -19, z-93, 33, 50, 13, a=-12, b=4)
        for side in (-1, 1):
            self.box("dark", -7, z-44, 4, 33, 85, side*14, -14, 1.7)
            for i in range(11):
                self.box(mat, -15+i*1.78, z-79+7*i, 2, 28, 3.6, side*16, -14, .8)
        self.pins(16, [(-15, z-78), (1, z-10)])
        self.box("receiver", 36, z-26, 13, 57, 6, b=2)
        self.box("receiver", 63, z-8, 14, 7, 40, a=10, b=2)
        self.box("steel", 37, z-1, 7, 8, 27, a=-17, b=2)
        self.box("steel", 36, z-16, 7, 6, 12, a=25, b=2)

    def clip(self, y, top, width, depth, length, rake, mat):
        p = "mag"; z = top-length/2
        self.box(mat, y+rake/2, z, width, depth, length, a=math.degrees(math.atan2(rake,length)), b=4, p=p)
        self.box("rubber", y+rake, top-length, width+3, depth+4, 9, b=2, p=p)
        for i in range(3):
            for s in (-1, 1):
                self.box("dark", y+rake*.62+(i-1)*depth*.235, z-length*.12, 2, depth*.105, length*.6, s*width/2, math.degrees(math.atan2(rake,length)), .8, p)
        for i in range(4):
            a = .55+i*.09
            self.cyl("brass", y+rake*a+depth*.39, top-length*a, 1.4, width+1, 0, 90, p, 8)

    def pad(self, y, z, h):
        self.box("rubber", y, z, 42, 19, h, b=6)
        for i in range(9): self.box("dark", y-9, z+h*(i-4)*.092, 34, 5, 4)
        self.pins(20, [(y, z-h*.31), (y, z+h*.31)])

    def collar(self, y, z, r, length, mat="receiver"):
        ringtube(self.s, "body", mat, (y-length)*.001, y*.001, r*.001, r*.001, (0, z*.001), 24, .55)

    def mark(self, y, z, x, mat):
        # Stepped wing badge and serial bars.
        for i in range(4):
            self.box(mat, y-i*5, z+i, 1, 3, 15-i*3, -x, -36, .3)
        for i in range(9):
            self.box("steel", y-29-i*2, z, 1, 1 if i%3 else 1.6, 4+i%2, -x, b=0)


def service(S, name, muzzle, guard, grip, floor, optic, deck, rear, stock, mag, coat, accent):
    """Common controls and interface dimensions for the six original long guns."""
    h = Hardware(S); bore = 82; tip = deck+22
    bull, sg, quiet = name == "tern", name == "gale12", name == "nightjar"
    end = 105 if bull else 198 if sg else mag+51
    start = -272 if bull else -63 if name != "wasp" else -85
    h.shell("receiver", [(start, 34, 44, 91, 6), (start+14, 44, 35, 106, 9), (end-8, 44, 35, 106, 9), (end, 38, 41, 101, 6)])
    h.shell(coat, [(start+3, 31, 33, 74, 5), (-20, 46, 25, 76, 6), (62, 46, 25, 76, 6), (end, 43, 34, 76, 5)])
    h.guard(21, coat if not sg else "graphite")
    h.mounts(optic, deck, grip, floor, 27, 74)
    h.box("graphite", optic, (deck+95)/2, 27, 119, deck-105, b=3)
    h.sights(rear, guard-17, deck-2, tip, 98)
    if bull or quiet:
        ringtube(S, "irons", "receiver", (guard-20)*.001, (guard-14)*.001, .010, .010, (0, tip*.001), 24, .82)
    if sg or name == "osprey":
        ringtube(S, "irons", "receiver", (rear-4)*.001, (rear+4)*.001, .007, .007, (0, tip*.001), 24, .78)
    h.box("receiver", rear, (deck+100)/2, 20, 21, deck-101, b=2)
    if mag:
        depth, length, rake = {"wasp": (41, 187, -17), "nightjar": (57, 141, 21), "tern": (66, 165, 16), "heron": (78, 111, 12), "osprey": (81, 143, 4)}[name]
        h.box(coat, mag, 38, 40, depth+12, 48, b=5)
        h.box("receiver", mag, 16, 42, depth+14, 9, b=2)
        h.clip(mag, 42, 30, depth, length, rake, "receiver" if bull else "graphite")
    # Port, reciprocating handle, safety and sling swivel.
    port = mag or 128
    h.box("dark", port-18, 85, 3, 120, 23, 22, b=1)
    h.box("steel", port, 85, 4, 78, 17, 23, b=1.5, p="bolt")
    h.cyl("steel", port-27, 85, 5, 22, 33, 90, "bolt")
    h.cyl("graphite", port-27, 85, 8, 16, 45, 90, "bolt", b=1.5)
    h.box("dark", 15, 56, 3, 65, 19, -23, b=1)
    h.cyl("steel", 27, 56, 7, 5, -26, 90)
    h.box("receiver", 11, 52, 7, 35, 8, -27, 16, 2)
    for i in range(3): h.box(accent, 7+i*6, 62, 1, 3, 4, -25, b=0)
    h.pins(22, [(start+26, 83), (start+42, 56), (end-19, 55), (57, 43)])
    h.mark(end-24, 86, 22, accent)
    # Rear spine and serrated locking plate are closest to the hip camera.
    h.shell("graphite", [(start+6, 34, 88, 101, 4), (start+22, 37, 91, 108, 6), (optic-32, 31, 94, 108, 5)])
    for i in range(5):
        h.box("dark", start+25+i*7, 108, 23, 3, 2, b=.6)
    h.box(accent, start+17, 105, 16, 4, 3)
    for s in (-1, 1):
        for i in range(4):
            h.box("dark", guard-32-i*13, 94, 3, 8, 6, s*20, a=24, b=1)
    if name == "heron":
        for i in range(8):
            h.box("receiver", 216+i*37, 98, 36, 5, 14, b=2)
    if name == "wasp":
        for i in range(3):
            h.box(accent, 172+i*9, 46, 48, 4, 19, a=-12)
    if bull:
        for i in range(8): h.box("dark", -196+i*11, 40, 47, 4, 24, a=-12)
    for s in (-1, 1):
        h.box("receiver", (start+end)/2, 73, 4, end-start-23, 4, s*22)
        if sg or name == "osprey":
            for i in range(9):
                h.box("rubber" if sg else "dark", grip-75+i*19, 73, 5, 10, 32 if sg else 13, s*22, 19 if sg else 0, 2)
        elif name == "heron":
            for i in range(5):
                h.box("dark", grip-96+i*47, 78, 4, 34, 12, s*22, b=2)
                h.box("receiver", grip-96+i*47, 79, 4, 26, 6, s*22.6, b=2)
        else:
            panel(S, s*.022, (grip+8)*.001, .074, min(.17, (guard-end-12)*.001), .034, coat, 7 if guard-end > 150 else 4)
    h.box("steel", stock+41, 10, 6, 27, 5, -17, b=2)
    h.box("steel", stock+41, 22, 6, 27, 5, -17, b=2)
    for i in (30, 52): h.box("steel", stock+i, 16, 6, 5, 14, -17)
    h.pad(stock, 32, 117)
    h.box("receiver", stock+38, 29, 35, 70, 58, b=8)
    if bull:
        h.shell(coat, [(-315, 40, 1, 89, 7), (-270, 48, 13, 110, 8), (-175, 48, 32, 110, 7), (-144, 43, 32, 96, 6)])
        h.box("rubber", -222, 109, 44, 132, 13, b=5)
        h.box(coat, 86, 18, 24, 18, 85, a=-9, b=5)
        h.box(coat, 42, -37, 23, 93, 18, a=22, b=5)
        h.box("receiver", 27, 117, 21, 215, 8, b=3)
        for y in (-70, 121): h.box("receiver", y, 108, 25, 16, 30, a=24, b=4)
    elif name == "osprey":
        h.shell(coat, [(-324, 38, -22, 91, 8), (-275, 43, -9, 94, 8), (-103, 38, 41, 89, 7), (-54, 41, 42, 92, 7)])
        h.box("rubber", -201, 94, 36, 173, 9, b=4)
        h.cyl("receiver", 322, 103, 9, 324)
        h.cyl("dark", 392, 103, 12, 63, b=2)
        h.cyl("steel", 371, 103, 6, 26, -16, 90)
    elif name == "heron":
        h.shell(coat, [(-337, 40, 46, 86, 7), (-182, 36, 54, 91, 6), (-47, 36, 46, 88, 5)])
        h.box(coat, -169, -28, 30, 308, 22, a=-19, b=7)
        h.box(coat, -26, -24, 31, 35, 134, a=-19, b=8)
        h.box("rubber", -220, 96, 44, 155, 22, b=8)
        h.pins(21, [(-265, 94), (-176, 94)])
    elif name == "wasp":
        for z, a in ((74, 0), (18, 15)): h.box(coat, -166, z+7, 32, 202, 19, a=a, b=5)
        h.box("graphite", -80, 62, 49, 31, 82, b=6)
        h.box("rubber", -184, 92, 36, 121, 13, b=5)
        h.box(accent, -81, 65, 51, 10, 44, b=3)
    else:
        for x in (-12, 12): h.cyl("steel", -163, 64, 6, 220, x)
        h.box(coat, -198, 75, 40, 140, 36, b=8)
        h.box("receiver", -77, 68, 42, 46, 46, b=8)
        if sg:
            h.box("rubber", -215, 94, 42, 122, 15, b=4)
            for i in range(5):
                y = -256+i*24
                prim(S, "body", "coral", "cyl", mm(-25, y, 69), mm(9, 51), (90, 0, 0))
                prim(S, "body", "brass", "cyl", mm(-25, y, 43), mm(9.6, 9), (90, 0, 0))
            h.box("dark", -210, 72, 14, 127, 23, -29, b=4)
    # Shrouds, cooling flutes and muzzle profiles.
    h.shell(coat, [(end-8, 42, floor+2, 101, 8), (end+12, 47, floor+3, 106, 9), (guard-28, 45, floor+4, 104, 10), (guard, 37, floor+13, 99, 6)])
    for y in (end+5, guard-12):
        h.box("receiver", y, (floor+111)/2, 48, 10, 103-floor, b=4)
        h.pins(24, [(y, 63)])
    if name in ("wasp", "tern", "nightjar"):
        rail(S, "body", (end+14)*.001, (guard-28)*.001, .106)
    else:
        for i in range(11):
            y = end+25+i*(guard-end-62)/10
            h.box("dark" if sg else "receiver", y, floor+17, 46, 6, 32, b=2)
    if sg:
        h.cyl("receiver", 410, 52, 12, 455)
        h.cyl("steel", 634, 52, 13, 20, b=2)
        h.box("graphite", 582, 67, 29, 22, 60, b=6)
    r = 24 if quiet else 13 if sg else 9
    h.cyl("graphite" if quiet else "receiver", (guard+muzzle-13)/2, bore, r, muzzle-guard+3, n=28)
    h.collar(muzzle, bore, r+2, 22)
    h.collar(guard+22, bore, r+4, 27, "steel")
    if quiet:
        for i in range(8): h.collar(guard+38+i*18, bore, 25, 4, "dark")
    elif not sg:
        h.collar(muzzle-19, bore, 13, 42)
        for i in range(4): h.collar(muzzle-24-i*9, bore, 14, 4, "dark")
        h.collar(muzzle-58, bore, 13, 3, accent)
    else:
        h.collar(muzzle-18, bore, 14, 5, accent)
    return dict(pivots=dict(bolt=mm(0, port-27, 85), **({"mag": mm(0, mag, 42)} if mag else {})),
                sockets=dict(muzzle=mm(0, muzzle, bore), optic=mm(0, optic, deck), iron=mm(0, rear, tip), under=mm(0, grip, floor), eject=mm(26, port, 85), laser=mm(27, grip, 74), left=mm(0, grip, floor), mag=mm(0, mag+rake if mag else 120, 42-length if mag else 36)))


def magnum(src, S):
    h = Hardware(S)
    h.guard(-6, "walnut")
    h.clip(-5, -12, 22, 37, 110, -22, "graphite")
    h.shell("receiver", [(-42, 26, 5, 27, 4), (-24, 37, -13, 30, 5), (68, 36, -15, 28, 5), (82, 34, -4, 28, 4), (178, 32, -2, 27, 5)])
    h.shell("steel", [(-38, 32, 20, 50, 5), (-30, 39, 18, 56, 6), (85, 39, 18, 56, 7), (101, 37, 21, 52, 6), (198, 36, 19, 51, 8), (221, 31, 21, 48, 6)], "slide")
    h.cyl("dark", 219, 34, 11, 10, n=28)
    h.collar(230, 34, 10, 9, "steel")
    rail(S, "slide", -.016, .08, .057)
    h.sights(-25, 204, 54, 69, 48, True)
    h.box("receiver", 143, 52, 16, 119, 6, p="slide")
    h.box("dark", 56, 54, 24, 39, 5, p="slide")
    for s in (-1, 1):
        for i in range(8): h.box("dark", -25+i*5, 37, 2, 2.5, 19, s*19.2, -17, .65, "slide")
        for i in range(5): h.box("receiver", 112+i*18, 35, 4, 11, 14, s*17, -27, 1.6, "slide")
        h.box("graphite", 39, 7, 5, 89, 13, s*17.5, b=2)
    h.pins(19, [(5, 7), (71, 7)])
    h.box("brass", 41, 8, 4, 27, 5, -20)
    h.box("graphite", 135, -3, 25, 80, 9, b=2)
    for i in range(7): h.box("receiver", 102+i*10, -9, 24, 6, 5)
    for i in range(10):
        h.box("graphite", 106+i*10, 55, 15, 4, 3, p="slide")
    for side in (-1, 1):
        for i in range(8):
            h.box("graphite", 11+i*8, 37, 2, 4, 2, side*19, p="slide")
        h.cyl("dark", 85, 7, 6, 4, side*16, 90, b=.7)
        h.cyl("steel", 85, 7, 4, 3, side*17, 90, n=6)
    h.cyl("dark", -37, 35, 9, 6, p="slide", b=1)
    h.cyl("receiver", -41, 35, 6, 3, p="slide", b=1)
    h.cyl("brass", -43, 35, 2, 2, p="slide")
    return dict(pivots=dict(mag=mm(0, -5, -12), slide=(0, 0, 0)), sockets=dict(muzzle=mm(0, 230, 34), optic=mm(0, 34, 62), iron=mm(0, -25, 69), under=mm(0, 135, -11), eject=mm(19, 56, 46), laser=mm(16, 133, 9), left=mm(-4, -13, -60), mag=mm(0, -27, -122)))


# Muzzle, shroud end, support hand, floor, optic, deck, rear sight, heel, magazine.
LONG = dict(
    tern=(458, 309, 212, 28, 27, 136, -16, -318, -117, "olive", "amber"),
    osprey=(734, 484, 342, 36, 73, 119, 29, -329, 134, "olive", "cream"),
    wasp=(333, 263, 204, 22, 2, 117, -43, -253, 98, "graphite", "amber"),
    nightjar=(481, 274, 222, 31, 26, 119, -17, -293, 108, "slate", "teal"),
    gale12=(682, 424, 316, 28, 64, 118, 20, -296, 0, "slate", "coral"),
    heron=(831, 522, 356, 42, 77, 120, 33, -341, 137, "walnut", "brass"))


def split_islands(S, classify):
    """Assign connected components intact so moving parts leave no torn faces."""
    parent = list(range(len(S.v)))
    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for a, b, c in S.f:
        parent[root(b)] = root(a); parent[root(c)] = root(a)
    groups = {}
    for i, v in enumerate(S.v): groups.setdefault(root(i), []).append(v)
    parts = {k: classify(np.min(v, 0)*1000, np.max(v, 0)*1000) for k, v in groups.items()}
    S.part = [parts[root(f[0])] for f in S.f]


def sunbird(src, S):
    o = load(src + "/guns/akm54.blend")[0]
    take(S, o, Matrix.Translation((0, .18, .077)), "body", "blued", textured=True)
    def component(lo, hi):
        if lo[2] < -140: return "mag"
        if hi[0] > 35: return "bolt"
        if lo[1] > 600 and hi[2] > 110 or lo[2] > 116: return "irons"
        return "body"
    split_islands(S, component)
    h = Hardware(S)
    h.mounts(90, 128, 340, 34, 20, 71)
    h.box("walnut", 340, 46, 29, 97, 18, b=5)
    h.sights(50, 615, 126, 146, 82)
    h.box("receiver", 606, 102, 9, 44, 8, a=55, p="irons")
    h.pins(16, [(-12, 59), (25, 60), (96, 55), (177, 61), (212, 67)])
    for y in (286, 305, 324, 343, 362, 381, 400):
        for x in (-16, 16): h.box("dark", y, 92, 2, 12, 5, x)
    for y in (274, 409):
        h.box("receiver", y, 71, 35, 6, 66, b=2)
    for i in range(4):
        h.collar(631+i*6, 77, 10.2, 3)
    # Bright selector ticks and the pressed side plate stay unpainted.
    for y in (53, 61, 69): h.box("steel", y, 72, 2, 3, 6, -16, 18, .5)
    h.cyl("steel", 154, 94, 5, 20, 29, 90, "bolt", b=1)
    tex = [bpy.data.images["Material_" + k + ".png"] for k in ("BaseColor", "Roughness", "Normal", "Metallic")]
    return dict(textured=dict(blued=tex), pivots=dict(mag=mm(0, 148, 48), bolt=mm(0, 154, 94)),
                sockets=dict(muzzle=mm(0, 669.5, 77), optic=mm(0, 90, 128), iron=mm(0, 50, 146), under=mm(0, 340, 34), eject=mm(19, 156, 95), laser=mm(20, 340, 71), left=mm(0, 340, 34), mag=mm(0, 200, -65)))


def scout(src, S):
    name = "bolt_action_rifle_7_62"; path = src + "/poly/" + name + "/"
    objs = {o.name[len(name):]: o for o in load(path + name + ".gltf")}
    M = T(.93, 90, (0, -.31, -.032))
    take(S, objs[""], M, "body", "birch", textured=True)
    def component(lo, hi):
        if lo[1] > 80 and hi[1] < 165 and lo[2] < 0: return "mag"
        if lo[2] > 88 and (lo[1] > 790 or 260 < lo[1] < 310): return "irons"
        return "body"
    split_islands(S, component)
    for key, part in (("_bolt_a", "bolt"), ("_bolt_b", "bolt"), ("_trigger", "body"), ("_wrap", "body")):
        take(S, objs[key], M, part, "wrap" if key == "_wrap" else "birch", textured=True)
    h = Hardware(S)
    h.mounts(132, 102, 326, 39, 21, 63)
    h.sights(87, 824, 100, 123, 84)
    h.box("receiver", 124, -6, 21, 77, 16, b=2, p="mag")
    h.box("steel", 124, -13, 22, 78, 4, p="mag")
    for y in (78, 171):
        h.box("receiver", y, 115, 17, 13, 29, p="native")
        h.cyl("receiver", y, 137, 16, 14, p="native", b=1)
    for y, r, d, t, mat in ((31, 20, 46, .94, "graphite"), (60, 19, 17, .66, "receiver"), (125, 12.5, 118, 1, "graphite"), (201, 12.5, 36, 1.6, "receiver"), (237, 20, 37, 1, "graphite"), (249, 20.6, 3, 1, "brass"), (8, 17, 2, 1, "lens"), (256, 17, 2, 1, "lens")):
        h.cyl(mat, y, 137, r, d, p="native", n=28, taper=t, b=.6)
    h.cyl("dark", 127, 137, 11, 18, 15, 90, "native", b=1)
    for i in range(10): h.cyl("dark", 15+i*3, 137, 20, 1.5, p="native", n=24)
    tex = {k: [path + "textures/" + name + suffix + "_" + q + "_1k.jpg" for q in ("diff", "arm", "nor_gl")] for k, suffix in (("birch", ""), ("wrap", "_accesories"))}
    return dict(textured=tex, pivots=dict(mag=mm(0, 124, 42), bolt=mm(0, 69, 79)),
                sockets=dict(muzzle=mm(0, 864.2, 79.5), optic=mm(0, 132, 102), native=mm(0, 7, 137), iron=mm(0, 87, 123), under=mm(0, 326, 39), eject=mm(18, 130, 78), laser=mm(21, 326, 63), left=mm(0, 326, 39), mag=mm(0, 124, -6)))


BUILD = dict(magnum=magnum, sunbird=sunbird, scout=scout, bx14=bx14, koi9=koi9, breach12=breach12, longbow=longbow, m9=m9, vectors=vectors, attachments=attachments)


BUILD.update({k: lambda src, S, name=k: service(S, name, *LONG[name]) for k in LONG})


# Grip centres measured on horizontal sections of each finished mesh (y, z in mm).
GRIPS = dict(bx14=(-16, -26), koi9=(-84, -14), breach12=(-46, 30), longbow=(-5, -21),
             m9=(6, -54), vectors=(4, -36), sunbird=(-14, -19), scout=(-45, 30), magnum=(-8, -52))
SIGHTS = dict(bx14=(4, 504, 105, 136, 80), breach12=(28, 727, 109, 133, 94), longbow=(23, 428, 129, 169, 99))


def calibrate(name, S, info):
    sockets = info["sockets"]
    sockets.pop("tint", None)
    sockets["grip"] = mm(0, *GRIPS.get(name, (-7, -25)))
    if name == "tern":
        # The bullpup animation normally reaches down to the Koi's vertical
        # handle. The Tern instead rests on the palm like a rifle.
        sockets["support"] = mm(0, 212, 0)
        sockets["left"] = mm(0, 180, 75)
    if name in ("bx14", "longbow"):
        # Retire the cast-in front post (it intersects the red dot) and the
        # original solid rear stock. Keep all moving parts and grip sockets.
        def keep_face(i,f):
            if S.part[i] != "body": return True
            vs=[S.v[k] for k in f]
            if name=="bx14":
                return not (.371 < sum(v[1] for v in vs)/3 < .445 and max(v[2] for v in vs) > .093)
            return min(v[1] for v in vs)>-.135
        keep=[i for i,f in enumerate(S.f) if keep_face(i,f)]
        for key in ("f","part","fin","uv"):
            values=getattr(S,key)
            setattr(S,key,[values[i] for i in keep])
        h=Hardware(S)
        if name=="bx14":
            h.cyl("steel",407,74,15.6,32,n=16,b=.9)
            h.box("receiver",404,87,28,42,12,b=2)
            for j in range(4): h.box("dark",390+j*9.6,95,26,5,5,b=.8)
            h.pins(14,[(405,84)])
        else:
            # Compact skeleton chassis with a curved pad, riser posts, comb,
            # telescoping spine and a triangulated lower support.
            h.box("receiver",-125,83,38,51,69,b=7)
            h.box("steel",-220,78,28,182,31,b=5)
            h.box("slate",-193,78,39,122,43,b=6)
            for y in (-253,-180):
                h.box("steel",y,104,16,13,33,b=2)
            h.box("dark",-222,119,43,122,19,b=8)
            h.box("receiver",-237,34,23,145,17,a=21,b=4)
            h.box("dark",-297,52,34,30,128,b=6)
            h.box("rubber",-316,52,41,18,137,a=-3,b=7)
            for j in range(12):
                h.box("graphite",-326+j*.54,-6+j*10,38,6,4,b=1.5)
            for side in (-1,1):
                for i in range(5):
                    h.box("dark",-231+19*i,78,2.4,11,19,x=side*19,a=-18,b=.8)
            h.pins(19,[(-118,79),(-289,87)])
    if name == "longbow":
        Hardware(S).box("receiver", 111, 140, 23, 108, 21, b=3)
        sockets["optic"] = mm(0, 111, 150)
    if name == "m9":
        sockets["laser"] = mm(11, 95, 0)
        Hardware(S).cyl("amber", 181, 39.5, 1.2, 5, p="slide", n=10)
    if name in SIGHTS:
        # The original rear blocks obscure the front post at ADS.
        keep = [i for i, p in enumerate(S.part) if p != "irons"]
        for key in ("f", "part", "fin", "uv"):
            values = getattr(S, key); setattr(S, key, [values[i] for i in keep])
        rear, front, base, tip, foot = SIGHTS[name]
        Hardware(S).sights(rear, front, base, tip, foot)
        sockets["iron"] = mm(0, rear, tip)


def build(source, out, work, pack, only=None):
    os.makedirs(out, exist_ok=True)
    for name in only.split(",") if only else BUILD:
        if name == "lite": continue
        clear(); S = Soup(); info = BUILD[name](source, S); [bpy.data.objects.remove(o) for o in list(bpy.data.objects)]
        if name == "attachments":
            info["pivots"] = {k: (i * .6, 0, 0) for i, k in enumerate(sorted(set(S.part)))}; own = {}
            for f, k in zip(S.f, S.part): own.update({v: k for v in f})
            S.v = [(v[0] + info["pivots"][own[i]][0], v[1], v[2]) if i in own else v for i, v in enumerate(S.v)]
        else: calibrate(name, S, info)
        o, order = assemble(S, info.get("textured")); print("GUN", name, len(S.f), "tris", order); size = 1536 if name != "attachments" else 1024
        sizes = {"koi9": (576, 480, 320), "attachments": (640, 544, 352)}.get(name, (768, 640, 384))
        paths, _ = bake(o, size, work, name, quality=(72, 65, 54), sizes=sizes)
        W = glb.Writer(); export(W, o, order, paths, name, info["pivots"], info["sockets"])
        W.save(f"{work}/{name}_raw.glb"); pack(f"{work}/{name}_raw.glb", f"{out}/{name}.glb")
        bpy.ops.wm.save_as_mainfile(filepath=f"{work}/{name}.blend")
    if not only or "lite" in only.split(","): build_lite(out, work, pack)


def build_lite(out, work, pack):
    """Repack cached bakes after --only gun, without rerunning Cycles."""
    L = glb.Writer(); L.material("paint", rough=1)
    targets = dict(bx14=2130, koi9=2750, m9=2250, scout=2600, vectors=1300, magnum=1350)
    for name in BUILD:
        bpy.ops.wm.open_mainfile(filepath=f"{work}/{name}.blend", use_scripts=False)
        o = bpy.data.objects["gun"]
        with open(f"{work}/{name}_raw.glb", "rb") as raw:
            raw.seek(12); size = int.from_bytes(raw.read(4), "little"); raw.seek(20)
            nodes = json.loads(raw.read(size))["nodes"]
        order = [nodes[i]["name"] for i in nodes[0]["children"]]
        tex = dict(colour=read_image(f"{work}/{name}_diff.webp"), orm=read_image(f"{work}/{name}_orm.webp"))
        if name == "attachments":
            for q in ("frag", "knife", "holo", "scope", "suppressor", "foregrip", "angled"):
                lite(L, o, order, tex, q, 420, [k for k in order if k != q], (order.index(q)*.6, 0, 0))
        else:
            lite(L, o, order, tex, name, targets.get(name, 1430), skip=("irons",) if name == "bx14" else ())
    L.save(work + "/lite_raw.glb"); pack(work + "/lite_raw.glb", out + "/lite.glb"); print(L.stats)
