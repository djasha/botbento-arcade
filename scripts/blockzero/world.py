"""Builds a Block Zero map in Blender: meshes, atlas, baked light, GLB. Called by
scripts/build-blockzero-assets.py. Reads CC0 sources from --source.
The print sheet uses system Python with Pillow and Bebas (OFL)."""
import bpy, json, math, os, subprocess, sys
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import layout as L
import glb

LM = 2048
# surface: (diffuse, normal, metres per tile, pixels, roughness, tintable, rotate)
SURFACES = {
    "fleet": ("rusty_painted_metal", 2.75, 1024, .45, True, False),
    "siding": ("white_planks_clean", 1.9, 768, .62, True, True), "stucco": ("white_stucco", 2.2, 512, .9, True, False), "roof": ("grey_roof_tiles", 2.6, 512, .85, True, True),
    "asphalt": ("asphalt_02", 4.2, 768, .88, False, False), "sand": ("gravelly_sand", 3.4, 768, .95, False, False), "grass": ("sparse_grass", 2.8, 768, .95, False, False),
    "paving": ("concrete_pavement", 2.6, 768, .85, False, False), "laminate": ("laminate_floor_02", 2.4, 768, .45, False, False), "herring": ("herringbone_parquet", 2.0, 768, .42, False, False),
    "tile": ("long_white_tiles", 1.5, 512, .3, False, False), "planks": ("weathered_planks", 1.9, 768, .85, True, False), "oak": ("oak_wood_planks", 1.6, 768, .6, False, False),
    "concrete": ("concrete_floor_worn_001", 2.4, 512, .88, True, False), "patio": ("patio_tiles", 2.4, 512, .7, False, False), "corrugated": ("corrugated_iron_02", 1.6, 512, .5, True, True), "fabric": ("fabric_pattern_07", .8, 512, .95, True, False)}
ALIAS = {"crate": "oak", "deck": "planks"}
# Untextured finishes share one material; vertex alpha stores roughness and metal.
FINISH = {"paint": (.38, 0), "metal": (.34, 1), "rubber": (.72, 0), "glassdark": (.08, 0)}
GLOW = {"emissive": 5.0, "neon": 7.0, "screen": 2.0}
TARGET = dict(rock_face_02=1400, namaqualand_boulder_03=650, flood_lights=1100, covered_car=2800, sofa_02=1300, sofa_03=1300, quiver_tree_01=3400, quiver_tree_02=1700, wild_rooibos_bush=800, potted_plant_01=900, potted_plant_02=900, outdoor_table_chair_set_01=1300, mid_century_lounge_chair=1100, portable_generator=1200, rock_07=260, rock_09=260, wooden_military_crate=420, metal_office_desk=700, drawer_cabinet=600, metal_tool_chest=700, modern_wooden_cabinet=600, barrel_03=500, concrete_road_barrier_02=500, plastic_crate_01=500, cardboard_box_01=240, metal_trash_can=700, ammo_box=400, dining_table=500)
CELLS = dict(rock_face_02=4, covered_car=4, sofa_02=4, sofa_03=4, wild_rooibos_bush=4, quiver_tree_01=3, quiver_tree_02=3, concrete_road_barrier_02=3, wooden_military_crate=3)


class Mesh:
    """Loop-level mesh buffers with lightmap charts."""
    def __init__(s): s.v, s.f, s.uv, s.lm, s.n, s.c, s.m, s.charts, s.panel = [], [], [], [], [], [], [], [], []
    def chart(s, w, h, density):
        s.charts.append((max(2, round(w * density)), max(2, round(h * density)))); return len(s.charts) - 1
    def face(s, pts, uv, chart, cuv, normals, color, mat, panel=None):
        # Signed distances from a box face centre. The vertex shader can
        # recover both half extents before interpolation, even on rotated boxes.
        s.panel += panel or [(.5,.5)] * len(pts)
        if mats[mat] not in ("props", "foliage", "far", "print"): fu, fv = math.floor(min(u for u, _ in uv)), math.floor(min(v for _, v in uv)); uv = [((u - fu) / 32, (v - fv) / 32) for u, v in uv]
        b = len(s.v); s.v += [tuple(p) for p in pts]; s.f.append(tuple(range(b, b + len(pts))))
        s.uv += uv; s.lm += [(chart, u, v) for u, v in cuv]; s.n += [tuple(n) for n in normals]; s.c += [color] * len(pts); s.m.append(mat)


mats, mat_index = [], {}
def material(name):
    if name not in mat_index: mat_index[name] = len(mats); mats.append(name)
    return mat_index[name]


def style(surface, tint):
    surface = ALIAS.get(surface, surface)
    if surface in FINISH: r, metal = FINISH[surface]; return "paint", (*tint, (.5 if metal else 0) + r * .499)
    if surface in GLOW: k = GLOW[surface]; return "glow", (*[min(1, c) for c in tint], k / 10)
    if surface == "glass": return "glass", (*tint, .25)
    return surface, (*tint, 1)


def uvscale(name): return SURFACES[name][1] if name in SURFACES else 1.0
def rotated(name): return name in SURFACES and SURFACES[name][5]


def box(M, p):
    x0, x1, y0, y1, z0, z1 = p["b"]; fx, fy, fz, a = p["frame"]; c, s = math.cos(a), math.sin(a)
    world = lambda q: (fx + q[0] * c + q[2] * s, fy + q[1], fz - q[0] * s + q[2] * c)
    turn = lambda n: (n[0] * c + n[2] * s, n[1], -n[0] * s + n[2] * c)
    b = min(p["bevel"], (x1 - x0) * .4, (y1 - y0) * .4, (z1 - z0) * .4); lo, hi = (x0, y0, z0), (x1, y1, z1)
    dims = [x1 - x0, y1 - y0, z1 - z0]; charts = {}
    for axis in range(3):
        for sign in (-1, 1):
            key = "-+"[sign > 0] + "xyz"[axis]
            if key in p["skip"] or key == "-y" and fy + y0 <= .035: continue
            if key == "+y" and fy + y1 <= -.01 and p["surface"] != "sand": continue
            if p["surface"] == "sand" and y1 < 0 and key != "+y": continue
            surf, tint = p["faces"].get(key, (p["surface"], p["tint"])); name, col = style(surf, tint)
            u, v = [(2, 1), (0, 2), (0, 1)][axis]
            w, h = dims[u], dims[v]; big = w * h
            dens = 26 if big > .6 and min(w, h) > .2 else 10
            if key == "+y" and big > 60: dens = 15
            ch = M.chart(w, h, 0 if name == "far" else dens); charts[key] = (ch, u, v, name, col)
            q = []
            for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1)):
                pt = [0, 0, 0]; pt[axis] = hi[axis] if sign > 0 else lo[axis]
                pt[u] = (hi[u] - b) if du else (lo[u] + b); pt[v] = (hi[v] - b) if dv else (lo[v] + b); q.append(pt)
            cuv = [(b / w, b / h), (1 - b / w, b / h), (1 - b / w, 1 - b / h), (b / w, 1 - b / h)]
            n = [0, 0, 0]; n[axis] = sign
            flip = (axis == 0) == (sign > 0) if axis != 1 else sign > 0
            if axis == 2: flip = sign < 0
            order = (3, 2, 1, 0) if flip else (0, 1, 2, 3)
            k = uvscale(name)
            def tex(pt):
                a0, b0 = pt[u] + p["uv"], pt[v] + p["uv"] * 3.1
                if name == "planks" and w > h and axis != 1: a0, b0 = b0, a0
                return ((b0 / k, a0 / k) if rotated(name) and axis != 1 else (a0 / k, b0 / k))
            panel = [(.5 + (q[i][u] - (lo[u]+hi[u])*.5)/72, .5 + (q[i][v] - (lo[v]+hi[v])*.5)/72) for i in order]
            M.face([world(q[i]) for i in order], [tex(q[i]) for i in order], ch, [cuv[i] for i in order], [turn(n)] * 4, col, material(name), panel)
    if b <= 0: return
    # Chamfers borrow the light, colour and normals of the two faces they join.
    for i in range(3):
        j, k = [(1, 2), (0, 2), (0, 1)][i]
        for sj in (-1, 1):
            for sk in (-1, 1):
                kj, kk = "-+"[sj > 0] + "xyz"[j], "-+"[sk > 0] + "xyz"[k]
                if kj not in charts or kk not in charts: continue
                pts, nor, chosen = [], [], charts[kj]
                for end, on in ((0, "j"), (1, "j"), (1, "k"), (0, "k")):
                    pt = [0, 0, 0]; pt[i] = (hi[i] - b) if end else (lo[i] + b)
                    pt[j] = (hi[j] if sj > 0 else lo[j]) - (0 if on == "j" else sj * b); pt[k] = (hi[k] if sk > 0 else lo[k]) - (0 if on == "k" else sk * b)
                    n = [0, 0, 0]; n[j if on == "j" else k] = sj if on == "j" else sk; pts.append(pt); nor.append(n)
                e1, e2 = np.subtract(pts[1], pts[0]), np.subtract(pts[2], pts[1]); out = [0, 0, 0]; out[j] = sj; out[k] = sk
                order = (0, 1, 2, 3) if np.dot(np.cross(e1, e2), out) > 0 else (3, 2, 1, 0)
                ch, u, v, name, col = chosen
                cu = [(min(1, max(0, (pt[u] - lo[u]) / dims[u])), min(1, max(0, (pt[v] - lo[v]) / dims[v]))) for pt in pts]
                M.face([world(pts[q]) for q in order], [(pts[q][u] / uvscale(name), pts[q][v] / uvscale(name)) for q in order], ch, [cu[q] for q in order], [turn(nor[q]) for q in order], col, material(name))


def poly(M, p):
    name, col = style(p["surface"], p["tint"]); V = [np.array(q, float) for q in p["v"]]; k = uvscale(name); acc = {}
    normals = []
    for f in p["f"]:
        a, b, c = V[f[0]], V[f[1]], V[f[2]]; n = np.cross(b - a, c - a); n = n / (np.linalg.norm(n) or 1); normals.append(n)
        for i in f: acc[i] = acc.get(i, 0) + n
    for f, n in zip(p["f"], normals):
        axis = int(np.argmax(np.abs(n))); u, v = [(2, 1), (0, 2), (0, 1)][axis]; pts = [V[i] for i in f]
        us, vs = [q[u] for q in pts], [q[v] for q in pts]; w, h = max(us) - min(us), max(vs) - min(vs)
        big = w * h; ch = M.chart(w, h, 14 if big > 60 else 22 if big > .6 else 10)
        nn = [(acc[i] / (np.linalg.norm(acc[i]) or 1)) if p["smooth"] else n for i in f]
        uv = [((q[v] / k, q[u] / k) if rotated(name) and axis != 1 else (q[u] / k, q[v] / k)) for q in pts]
        if "tile" in p:
            t = p["tile"]
            uv = [((t%2*512+4+504*x)/1024, 1-(t//2*256+4+248*y)/1024) for x,y in ((0,1),(1,1),(1,0),(0,0))]
        M.face(pts, uv, ch, [((q[u] - min(us)) / (w or 1), (q[v] - min(vs)) / (h or 1)) for q in pts], nn, col, material(name))


def ring(M, rows, name, col, cap, smooth=True):
    """Skins rows of equally sized rings; one chart strip for the side."""
    n = len(rows[0]); L0 = sum(np.linalg.norm(np.array(rows[i + 1][0]) - rows[i][0]) for i in range(len(rows) - 1)); C = sum(np.linalg.norm(rows[0][(i + 1) % n] - rows[0][i]) for i in range(n))
    ch = M.chart(C, L0, 12); k = uvscale(name); mi = material(name); mid = [np.mean(r, axis=0) for r in rows]; t = 0
    for j in range(len(rows) - 1):
        l = np.linalg.norm(mid[j + 1] - mid[j])
        for i in range(n):
            a, b = i, (i + 1) % n; pts = [rows[j][a], rows[j][b], rows[j + 1][b], rows[j + 1][a]]
            nor = [pts[0] - mid[j], pts[1] - mid[j], pts[2] - mid[j + 1], pts[3] - mid[j + 1]]; nor = [q / (np.linalg.norm(q) or 1) for q in nor]
            order = (0, 1, 2, 3) if np.dot(np.cross(pts[1] - pts[0], pts[3] - pts[0]), nor[0]) > 0 else (3, 2, 1, 0)
            uv = [(i / n, t / L0), ((i + 1) / n, t / L0), ((i + 1) / n, (t + l) / L0), (i / n, (t + l) / L0)]
            M.face([pts[q] for q in order], [(uv[q][0] * C / k, uv[q][1] * L0 / k) for q in order], ch, [uv[q] for q in order], [nor[q] for q in order], col, mi)
        t += l
    if not cap: return
    for r, m, o in ((rows[0], mid[0], mid[1]), (rows[-1], mid[-1], mid[-2])):
        d = m - o; d = d / (np.linalg.norm(d) or 1); R = np.linalg.norm(r[0] - m) or 1; c2 = M.chart(2 * R, 2 * R, 14); x = (r[0] - m) / R; y = np.cross(d, x)
        q = list(r); order = q if np.dot(np.cross(q[1] - q[0], q[2] - q[1]), d) > 0 else q[::-1]
        pts = order; cu = [(.5 + np.dot(z - m, x) / R / 2, .5 + np.dot(z - m, y) / R / 2) for z in pts]
        M.face(pts, [(a * R * 2 / k, b * R * 2 / k) for a, b in cu], c2, cu, [d] * len(pts), col, mi)


def circle(c, d, r, n):
    d = d / np.linalg.norm(d); a = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)); a /= np.linalg.norm(a); b = np.cross(d, a)
    return [c + a * r * math.cos(2 * math.pi * i / n) + b * r * math.sin(2 * math.pi * i / n) for i in range(n)]


def cyl(M, p):
    a, b = np.array(p["a"], float), np.array(p["b"], float); name, col = style(p["surface"], p["tint"])
    ring(M, [circle(a, b - a, p["r"], p["n"]), circle(b, b - a, p["r2"], p["n"])], name, col, True)


def tube(M, p):
    P = [np.array(q, float) for q in p["p"]]; name, col = style(p["surface"], p["tint"]); rows = []
    for i, q in enumerate(P): d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]); rows.append(circle(q, d, p["r"], p["n"]))
    ring(M, rows, name, col, p["cap"])


def text(M, t, font):
    cu = bpy.data.curves.new("t", "FONT"); cu.body = t["body"]; cu.font = font; cu.size = t["size"] * 1.35; cu.align_x = "CENTER"; cu.align_y = "CENTER"; cu.resolution_u = 1 if t["size"] < .3 else 3
    if t["tube"]: cu.fill_mode = "NONE"; cu.bevel_depth = t["tube"]; cu.bevel_resolution = 0; cu.resolution_u = 2
    else: cu.extrude = t["depth"] / 2 if t["size"] > .3 else 0
    o = bpy.data.objects.new("t", cu); bpy.context.collection.objects.link(o); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o)
    name, col = style(t["surface"], t["tint"]); a = t["yaw"]; c, s = math.cos(a), math.sin(a); px, py, pz = t["p"]
    def place(v):  # text lies in its own XY plane, facing +z (or up)
        x, y, z = v
        if t["up"]: return (px + x * c - y * s, py + z, pz - x * s - y * c)
        return (px + x * c + z * s, py + y, pz - x * s + z * c)
    if not me.vertices: return
    xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]; w, h = max(xs) - min(xs), max(ys) - min(ys); ch = M.chart(w, h, 6); mi = material(name)
    me.calc_loop_triangles()
    for f in me.polygons:
        pts = [me.vertices[i].co for i in f.vertices]; cu2 = [((q.x - min(xs)) / w, (q.y - min(ys)) / h) for q in pts]
        n = f.normal; base = np.array(place((0, 0, 0))); nn = np.array(place(n)) - base
        M.face([place(q) for q in pts], [(q.x, q.y) for q in pts], ch, cu2, [nn] * len(pts), col, mi)
    bpy.data.meshes.remove(me)


# Props -----------------------------------------------------------------------
class Atlas:
    def __init__(s, size=2048, cells=16):
        s.size, s.n = size, cells; s.cell = size // cells; s.used = np.zeros((cells, cells), bool); s.tiles = {}
        s.diff = np.zeros((size, size, 4), np.float32); s.nor = np.zeros((size, size, 3), np.float32); s.nor[:] = (.5, .5, 1); s.arm = np.zeros((size, size, 3), np.float32); s.arm[:] = (1, .8, 0)
    def place(s, k):
        for y in range(s.n - k + 1):
            for x in range(s.n - k + 1):
                if not s.used[y:y + k, x:x + k].any(): s.used[y:y + k, x:x + k] = True; return x, y
        return None
    def add(s, key, mat, want):
        if key in s.tiles: return s.tiles[key]
        for k in range(want, 0, -1):
            spot = s.place(k)
            if spot: break
        else: raise RuntimeError("atlas full at " + str(key))
        x, y = spot
        px = s.cell * k; maps = images_of(mat); X, Y = x * s.cell, y * s.cell
        d = sample(maps["diff"], px) if maps["diff"] else None; a = sample(maps["alpha"], px)[..., 0] if maps["alpha"] else (d[..., 3] if d is not None else np.ones((px, px)))
        if d is None: d = np.ones((px, px, 4), np.float32) * np.array(maps["color"], np.float32)
        s.diff[Y:Y + px, X:X + px, :3] = d[..., :3]; s.diff[Y:Y + px, X:X + px, 3] = a
        if maps["nor"]: s.nor[Y:Y + px, X:X + px] = sample(maps["nor"], px)[..., :3]
        if maps["arm"]: s.arm[Y:Y + px, X:X + px] = sample(maps["arm"], px)[..., :3]
        alpha = bool((a < .5).mean() > .02); s.tiles[key] = (X / s.size, Y / s.size, px / s.size, alpha); return s.tiles[key]


def sample(img, px):
    c = img.copy(); c.scale(px, px); a = np.array(c.pixels[:], np.float32).reshape(px, px, 4); bpy.data.images.remove(c); return a


def images_of(mat):
    out = dict(diff=None, nor=None, arm=None, alpha=None, color=(.6, .6, .6, 1))
    if not mat or not mat.use_nodes: return out
    for n in mat.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED": out["color"] = tuple(n.inputs["Base Color"].default_value)
        if n.type != "TEX_IMAGE" or not n.image: continue
        k = n.image.name.lower() + os.path.basename(n.image.filepath).lower()
        if "nor" in k: out["nor"] = n.image
        elif "arm" in k or "rough" in k or "metal" in k: out["arm"] = n.image
        elif "alpha" in k or "opac" in k or "mask" in k: out["alpha"] = n.image
        else: out["diff"] = n.image
    return out


def load_prop(source, id, atlas, cache):
    if id in cache: return cache[id]
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f"{source}/poly/{id}/{id}.gltf"); new = [o for o in bpy.data.objects if o not in before]
    meshes = sorted((o for o in new if o.type == "MESH"), key=lambda o: o.name); tris = 0
    if id in ("exterior_aircon_unit", "concrete_road_barrier_02", "wild_rooibos_bush"): meshes = meshes[:1]
    for o in meshes: o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
    goal = TARGET.get(id, 700); ratio = min(1, goal / max(1, tris)); parts = []
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]; lo = Vector([min(q[i] for q in pts) for i in range(3)]); hi = Vector([max(q[i] for q in pts) for i in range(3)])
    base = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    for o in meshes:
        if ratio < .98:
            m = o.modifiers.new("d", "DECIMATE"); m.ratio = ratio; m.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        if "custom_normal" in me.attributes: me.attributes.remove(me.attributes["custom_normal"])
        me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(179 if id.startswith(("quiver", "potted", "wild")) else 66))
        uv = me.uv_layers.active.data if me.uv_layers else None; mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed(); cn = me.corner_normals
        for f in me.polygons:
            mat = o.material_slots[f.material_index].material if o.material_slots else None
            tile = atlas.add((id, mat.name if mat else ""), mat, CELLS.get(id, 2))
            loops = list(f.loop_indices); vs = [mw @ me.vertices[me.loops[l].vertex_index].co - base for l in loops]; us = [uv[l].uv[:] if uv else (0, 0) for l in loops]
            cu = math.floor(sum(u[0] for u in us) / len(us)), math.floor(sum(u[1] for u in us) / len(us))
            us = [(min(1, max(0, u[0] - cu[0])), min(1, max(0, u[1] - cu[1]))) for u in us]
            parts.append(([(v.x, v.z, -v.y) for v in vs], us, [(lambda q: (q.x, q.z, -q.y))((nm @ cn[l].vector).normalized()) for l in loops], tile))
        bpy.data.meshes.remove(me)
    for o in new: bpy.data.objects.remove(o)
    cache[id] = parts; print("PROP", id, tris, "->", len(parts)); return parts


def prop(M, p, parts):
    a, k = p["yaw"], p["scale"]; c, s = math.cos(a), math.sin(a); px, py, pz = p["p"]; charts = {}
    size = 72 if p["id"] in ("covered_car", "sofa_02", "sofa_03") else 48
    for pts, uv, nor, (X, Y, W, alpha) in parts:
        t = (X, Y)
        if t not in charts: M.charts.append((size, size)); charts[t] = len(M.charts) - 1
        place = lambda v, o=(px, py, pz), q=k: (o[0] + (v[0] * c + v[2] * s) * q, o[1] + v[1] * q, o[2] + (-v[0] * s + v[2] * c) * q)
        inset = lambda u: .002 + u * .996
        M.face([place(v) for v in pts], [(X + inset(u) * W, Y + inset(v) * W) for u, v in uv], charts[t], uv, [place(n, (0, 0, 0), 1) for n in nor], (1, 1, 1, 1), material("foliage" if alpha else "props"))


# Packing, baking, export ------------------------------------------------------
def pack(charts):
    order = sorted(range(len(charts)), key=lambda i: (-charts[i][1], -charts[i][0])); scale = 1.0
    while True:
        spots, x, y, row, ok = {}, 0, 0, 0, True
        for i in order:
            w, h = max(2, round(charts[i][0] * scale)), max(2, round(charts[i][1] * scale)); w = min(w, LM - 2)
            if x + w + 2 > LM: x = 0; y += row; row = 0
            if y + h + 2 > LM: ok = False; break
            spots[i] = (x + 1, y + 1, w, h); x += w + 2; row = max(row, h + 2)
        if ok: print("LIGHTMAP scale", round(scale, 3), "rows", y + row); return spots
        scale *= .965


def far_field(M):
    """Desert floor and mesa horizon around the arena."""
    rng = np.random.default_rng(4); name = "far"; mi = material(name); ch = M.chart(1, 1, 8)
    def col(h, k): t = np.array((.62, .36, .22)) * (1 - k) + np.array((.80, .55, .36)) * k; band = .86 + .14 * math.sin(h * 1.1); return (*np.clip(t * band, 0, 1), 1)
    n = 72; radii = [34, 52, 90, 160, 280, 460]; P = []
    for r in radii:
        for i in range(n):
            a = i / n * 2 * math.pi; q = max(abs(math.cos(a)) / 33.9, abs(math.sin(a)) / 18.9); rr = 1 / q if r == 34 else r
            P.append(np.array((math.cos(a) * rr, -.03 if r == 34 else -.4 + rng.uniform(-.5, .9) * r / 160, math.sin(a) * rr)))
    for j in range(len(radii) - 1):
        for i in range(n):
            a, b, c, d = j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i
            M.face([P[a], P[b], P[c], P[d]], [(P[q][0] / 9, P[q][2] / 9) for q in (a, b, c, d)], ch, [(.5, .5)] * 4, [(0, 1, 0)] * 4, (.86, .60, .42, 1), mi)
    # Wind-cut sandstone. A common radial profile carries gullies down the
    # cliff while harder caprock overhangs the undercut beds below it.
    for k in range(23):
        a = k * 2.4; D = rng.uniform(112, 178) if k%2 else rng.uniform(254, 380)
        H = D*rng.uniform(.065,.139) if k%2 else D*rng.uniform(.128,.241)
        R = D*rng.uniform(.054,.143); m = 56
        levels = [(0,2.1),(.19,1.52),(.32,1.15),(.39,1.06),(.55,.94),(.57,.951),(.62,.91),(.89,.77),(.92,.78),(1,.76),(1,.0)]
        rows = []
        for i in range(m):
            t = i*math.tau/m
            r = 1+.16*math.sin(3*t+k)+.09*math.sin(7*t-k)+rng.uniform(-.123,.123)
            crown = 1+.024*math.sin(3*t-k)+.021*math.sin(6*t)+rng.uniform(-.014,.014)
            if math.sin(4*t+k)>.78: crown -= .085
            rows.append([np.array((math.cos(a)*D+math.cos(t)*R*f*r*1.34,
                H*h*(crown if f else 1)-2, math.sin(a)*D+math.sin(t)*R*f*r)) for h,f in levels])
        def unit(n): return n/max(1e-7,np.linalg.norm(n))
        for j in range(len(levels)-1):
            normals = [unit(np.cross(row[j+1]-row[j],rows[(i+1)%m][j]-rows[i-1][j])) for i,row in enumerate(rows)]
            for i,row in enumerate(rows):
                u=(i+1)%m
                q=[row[j],row[j+1],rows[u][j+1],rows[u][j]]
                M.face(q,[(0,0)]*4,ch,[(.5,.5)]*4,[normals[i]]*2+[normals[u]]*2,col(j,.45),mi)


def split(M):
    """World, props and horizon ship as separate meshes so 16-bit positions stay under 2 mm."""
    group = [("far" if mats[i] == "far" else "props" if mats[i] in ("props", "foliage") else "world") for i in M.m]; out = []
    for name in ("world", "props", "far"):
        S = Mesh(); S.charts = M.charts; at = 0
        for f, g, mi in zip(M.f, group, M.m):
            n = len(f)
            if g == name:
                b = len(S.v); S.panel += M.panel[at:at+n]; S.v += M.v[at:at + n]; S.uv += M.uv[at:at + n]; S.lm += M.lm[at:at + n]; S.n += M.n[at:at + n]; S.c += M.c[at:at + n]; S.f.append(tuple(range(b, b + n))); S.m.append(mi)
            at += n
        out.append((name, S))
    return out


def to_object(M, spots, name="world"):
    me = bpy.data.meshes.new(name); v = np.array(M.v, np.float32); v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1); me.from_pydata(v.tolist(), [], M.f)
    n = np.array(M.n, np.float32); n = np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1)
    uv = me.uv_layers.new(name="UVMap"); uv.data.foreach_set("uv", np.array(M.uv, np.float32).ravel())
    lm = np.zeros((len(M.lm), 2), np.float32)
    for i, (c, a, b) in enumerate(M.lm):
        x, y, w, h = spots[c]; lm[i] = ((x + min(1, max(0, a)) * w) / LM, (y + min(1, max(0, b)) * h) / LM)
    l2 = me.uv_layers.new(name="Light"); l2.data.foreach_set("uv", lm.ravel())
    col = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER"); col.data.foreach_set("color", np.array(M.c, np.float32).ravel())
    me.polygons.foreach_set("material_index", np.array(M.m, np.int32)); me.polygons.foreach_set("use_smooth", np.ones(len(M.f), bool))
    me.normals_split_custom_set(n.tolist()); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o


def write_pam(a, path):
    """cwebp reads PAM, so no imaging library is needed inside Blender."""
    a = (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); h, w, c = a.shape
    with open(path, "wb") as f: f.write(f"P7\nWIDTH {w}\nHEIGHT {h}\nDEPTH {c}\nMAXVAL 255\nTUPLTYPE {'RGB' if c == 3 else 'RGB_ALPHA'}\nENDHDR\n".encode()); f.write(a.tobytes())


def webp(a, target, quality, size=None, *extra):
    tmp = target + ".pam"; write_pam(a, tmp); subprocess.run(["cwebp", "-quiet", "-q", str(quality), "-m", "6", *(["-resize", str(size[0]), str(size[1])] if size and (size[0], size[1]) != (a.shape[1], a.shape[0]) else []), *extra, tmp, "-o", target], check=True); os.remove(tmp)


def read_image(path):
    im = bpy.data.images.load(path); im.colorspace_settings.name = "Non-Color"; w, h = im.size; a = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3]; bpy.data.images.remove(im); return a


def prepare_textures(source, work, used=None, compact=False):
    out = {}
    for name, (tex, _, px, _, tintable, _) in SURFACES.items():
        if used is not None and name not in used: continue
        d, n = f"{source}/tex/{tex}_diff.jpg", f"{source}/tex/{tex}_nor.jpg"
        px = 1024 if name in ("asphalt","concrete","fleet","siding","stucco","corrugated","sand","planks") else 512
        if compact and name == "asphalt": px = 768
        arm = f"{source}/tex/{tex}_arm.jpg"
        mask = min(px, 384 if compact else 512)
        normal = min(px, 512 if compact else 768)
        if os.path.exists(arm):
            out[name, "arm"] = f"{work}/{name}_arm.webp"
            webp(read_image(arm), out[name, "arm"], 60, [mask,mask])
        if os.path.exists(d):
            a = read_image(d)
            if tintable:  # neutral and bright so vertex tints read as true paint colours
                g = a.mean(2, keepdims=True); a = g * .8 + a / a.reshape(-1, 3).mean(0) * a.mean() * .2; a = np.clip((a - a.mean()) * .9 + a.mean(), 0, 1); a = a * (.80 / a.mean())
            elif name in ("asphalt", "sand"): a = a * 1.12
            elif name == "grass": a = (a * .62 + a.mean(2, keepdims=True) * .38) * (1.33, 1.4, 1.38) + .038
            out[name, "d"] = f"{work}/{name}_diff.webp"; webp(a, out[name, "d"], 69 if compact else 76, [px, px])
        if os.path.exists(n): out[name, "n"] = f"{work}/{name}_nor.webp"; webp(read_image(n), out[name, "n"], 72, [normal,normal])
    return out


def make_material(name, files, atlas_files):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    def img(path, color=True):
        i = bpy.data.images.load(path, check_existing=True); i.colorspace_settings.name = "sRGB" if color else "Non-Color"; n = nt.nodes.new("ShaderNodeTexImage"); n.image = i
        if name in SURFACES: n.label = "tiled"
        return n
    d, n, arm = None, None, None
    if name in SURFACES:
        d, n = files.get((name, "d")), files.get((name, "n")); b.inputs["Roughness"].default_value = SURFACES[name][4 - 1]
    if name == "print": d = files[name, "d"]
    if name in ("props", "foliage"): d, n, arm = atlas_files
    vc = nt.nodes.new("ShaderNodeVertexColor"); vc.layer_name = "Color"
    if d:
        t = img(d); mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"; mix.inputs[0].default_value = 1
        nt.links.new(t.outputs["Color"], mix.inputs[6]); nt.links.new(vc.outputs["Color"], mix.inputs[7]); nt.links.new(mix.outputs[2], b.inputs["Base Color"])
        if name == "foliage": nt.links.new(t.outputs["Alpha"], b.inputs["Alpha"]); m.surface_render_method = "DITHERED"
    else: nt.links.new(vc.outputs["Color"], b.inputs["Base Color"])
    if n: t = img(n, False); nm = nt.nodes.new("ShaderNodeNormalMap"); nm.uv_map = "UVMap"; nt.links.new(t.outputs["Color"], nm.inputs["Color"]); nt.links.new(nm.outputs["Normal"], b.inputs["Normal"])
    if arm: t = img(arm, False); s = nt.nodes.new("ShaderNodeSeparateColor"); nt.links.new(t.outputs["Color"], s.inputs[0]); nt.links.new(s.outputs[1], b.inputs["Roughness"]); nt.links.new(s.outputs[2], b.inputs["Metallic"])
    if name == "glow": b.inputs["Roughness"].default_value = 1; nt.links.new(vc.outputs["Color"], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = .65
    if name == "glass": b.inputs["Alpha"].default_value = .25; m.surface_render_method = "BLENDED"; b.inputs["Roughness"].default_value = .05
    if name == "far": b.inputs["Roughness"].default_value = 1
    m.use_backface_culling = name != "foliage"
    return m


def bake(objects, sky, m, lights, out, samples):
    sc = bpy.context.scene; sc.render.engine = "CYCLES"; prefs = bpy.context.preferences.addons["cycles"].preferences
    backend = os.getenv("BLOCKZERO_GPU")
    for kind in ([backend] if backend else ["OPTIX", "CUDA"]):
        try: prefs.compute_device_type = kind; prefs.get_devices(); break
        except Exception: pass
    for d in prefs.devices: d.use = d.type != "CPU"
    sc.cycles.device = "GPU"; sc.cycles.samples = samples; sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 5; sc.cycles.sample_clamp_indirect = 4; sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    img = bpy.data.images.new("light", LM, LM, float_buffer=True, alpha=False); img.colorspace_settings.name = "Non-Color"
    made = list(objects[0].data.materials)
    for mat in made:
        t = mat.node_tree.nodes.new("ShaderNodeTexImage"); t.image = img; t.name = "BAKE"; u = mat.node_tree.nodes.new("ShaderNodeUVMap"); u.uv_map = "Light"; mat.node_tree.links.new(u.outputs[0], t.inputs[0]); mat.node_tree.nodes.active = t
    for o in objects: o.data.uv_layers.active = o.data.uv_layers["Light"]
    w = bpy.data.worlds.new("sky"); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes["Background"]; env = w.node_tree.nodes.new("ShaderNodeTexEnvironment"); env.image = bpy.data.images.load(sky)
    # Rotate the panorama so its sun lines up with the map sun, then clamp the disc.
    tc = w.node_tree.nodes.new("ShaderNodeTexCoord"); mp = w.node_tree.nodes.new("ShaderNodeMapping"); mp.inputs["Rotation"].default_value[2] = m["skyturn"]
    cl = w.node_tree.nodes.new("ShaderNodeMix"); cl.data_type = "RGBA"; cl.blend_type = "DARKEN"; cl.inputs[0].default_value = 1; cl.inputs[7].default_value = (6, 6, 6, 1); cl.clamp_result = False
    w.node_tree.links.new(tc.outputs["Generated"], mp.inputs[0]); w.node_tree.links.new(mp.outputs[0], env.inputs[0]); w.node_tree.links.new(env.outputs[0], cl.inputs[6]); w.node_tree.links.new(cl.outputs[2], bg.inputs[0])
    lamps = []
    for l in lights:
        d = bpy.data.lights.new("l", "AREA"); d.energy = l["power"] * 3.15; d.color = l["tint"]; d.size = l["size"]; q = bpy.data.objects.new("l", d); q.location = (l["p"][0], -l["p"][2], l["p"][1]); sc.collection.objects.link(q); lamps.append(q)
    sd = bpy.data.lights.new("sun", "SUN"); sd.energy = m["sun"]["intensity"]; sd.color = m["sun"]["color"]; sd.angle = .02; sun = bpy.data.objects.new("sun", sd); dx, dy, dz = m["sun"]["dir"]; sun.rotation_euler = Vector((dx, -dz, dy)).to_track_quat("Z", "Y").to_euler(); sc.collection.objects.link(sun)
    bpy.ops.object.select_all(action="DESELECT"); [q.select_set(True) for q in objects if q.name != "far"]; bpy.context.view_layer.objects.active = objects[0]; total = None
    for name, sky_on, direct in (("sky", 1.0, True), ("bounce", 0.0, False)):
        bg.inputs[1].default_value = sky_on * m["skylevel"]; sun.hide_render = name == "sky"
        for q in lamps: q.hide_render = name != "sky"
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"INDIRECT"} | ({"DIRECT"} if direct else set()), margin=2, margin_type="EXTEND", use_clear=True)
        a = np.array(img.pixels[:], np.float32).reshape(LM, LM, 4)[..., :3]; print("BAKE", name, a.mean(), np.percentile(a, 99)); total = a if total is None else total + a
    np.save(out, total)
    for q in lamps + [sun]: bpy.data.objects.remove(q)
    for mat in made: mat.node_tree.nodes.remove(mat.node_tree.nodes["BAKE"])
    for o in objects: o.data.uv_layers.active = o.data.uv_layers["UVMap"]
    return total


def encode_light(total, target, scale, work):
    a = np.clip(total / scale, 0, 1); a = np.where(a <= .0031308, a * 12.92, 1.055 * np.power(np.maximum(a, 1e-6), 1 / 2.4) - .055)
    webp(a[::-1], target, 78, None, "-sharp_yuv")


def sky_panorama(source, target, work, turn, exposure):
    """Low dynamic range visible sky; the sun disc is redrawn in the shader."""
    img = bpy.data.images.load(source, check_existing=True); w, h = img.size; a = np.array(img.pixels[:], np.float32).reshape(h, w, 4)[::-1, :, :3]
    a = np.roll(a, int(round(turn * w)), 1); top = a[: int(h * .56)] * exposure
    c = top / (1 + top.mean(2, keepdims=True) * .97) * 1.45; g = c.mean(2, keepdims=True); c = g + (c - g) * 1.14; c = np.clip(c, 0, 1) ** (1 / 2.2)
    webp(c, target, 80, [2048, 576])


def build(source, out, work, samples=256, reuse=False):
    bpy.ops.wm.read_factory_settings(use_empty=True); os.makedirs(work, exist_ok=True); os.makedirs(out, exist_ok=True)
    m = L.build()
    return build_layout(m, L.manifest(m), source, out, work, samples, reuse, far_field, save_scene=True)


def build_layout(m, info, source, out, work, samples, reuse=False, horizon=None, save_scene=False):
    """Compile a layout and its manifest using the common surface and lighting kit."""
    mats.clear(); mat_index.clear()
    M = Mesh(); font = bpy.data.fonts.load(f"{source}/font/Bebas.ttf")
    for p in m.prims: {"box": box, "mesh": poly, "cyl": cyl, "tube": tube}[p["kind"]](M, p)
    for t in m.texts: text(M, t, font)
    atlas, cache = Atlas(cells=18), {}
    for id in sorted({p["id"] for p in m.props}, key=lambda i: (-CELLS.get(i, 2), i)): load_prop(source, id, atlas, cache)
    for p in m.props: prop(M, p, cache[p["id"]])
    if horizon: horizon(M)
    print("TOTAL faces", len(M.f), "charts", len(M.charts), "materials", mats)
    files = []
    for key, a, size in (("diff", atlas.diff, 2048), ("nor", atlas.nor, 1024), ("arm", atlas.arm, 768)):
        webp(a[::-1], f"{work}/atlas_{key}.webp", {"diff": 64, "nor": 52, "arm": 35}[key], [size, size], "-alpha_q", "80"); files.append(f"{work}/atlas_{key}.webp")
    tex = prepare_textures(source, work, mats, compact=info["id"] != "testsite")
    tex["print", "d"] = work + "/murals.webp"
    subprocess.run(["python3", "-I", L.__file__, "--atlas", tex["print", "d"], source + "/font/Bebas.ttf"], check=True)
    spots = pack(M.charts); made = [make_material(name, tex, files) for name in mats]; parts = []
    for name, S in split(M):
        if not S.f: continue
        o = to_object(S, spots, name); parts.append(o); print("PART", name, len(S.f))
        for q in made: o.data.materials.append(q)
    # Panorama: sun column in the source image to the map sun azimuth.
    dx, dy, dz = info["sun"]["dir"]; az = math.atan2(-dz, dx)
    panorama = {"depot":"industrial_sunset_02", "skydeck":"sunset_jhbcentral"}.get(info["id"],"kloppenheim_06_puresky")
    sky = f"{source}/hdri/{panorama}.hdr"
    env = bpy.data.images.load(sky,check_existing=True)
    w,h = env.size
    pixels = np.array(env.pixels[:], np.float32).reshape(h,w,4)
    sky_band = pixels[h//2:,:,:3]
    sun_u = np.argmax(sky_band.sum(2)) % w / w
    # Align the actual HDR reflection probe with the visible sky. The direct
    # light is already evaluated by Three, so clip only the solar hot pixels.
    turn = math.atan2(dz,dx)/(2*math.pi)+.5-sun_u
    probe = env.copy()
    aligned = np.roll(pixels,round(w*turn),1)
    level = .55/max(.015, np.mean(sky_band.clip(0,2)))
    aligned[:,:,:3] = (aligned[:,:,:3]*level).clip(0,8)
    probe.pixels.foreach_set(aligned.ravel())
    # A diffuse/specular convolution needs less bandwidth than the 2K visible sky.
    probe.scale(384,192)
    probe.filepath_raw = out + "/probe.hdr"
    probe.file_format = "HDR"
    probe.save()
    bpy.data.images.remove(probe)
    info["files"]["hdr"] = "probe.hdr"
    info["skylevel"] = 1.15 if info["id"]=="testsite" else level*.73; info["skyturn"] = (sun_u - .5) * -2 * math.pi - az
    sky_panorama(sky, out + "/sky.webp", work, turn, level if info["id"]!="testsite" else 1)
    path = work + "/light.npy"; total = np.load(path) if reuse and os.path.exists(path) else bake(parts, sky, info, m.lights, path, samples)
    # A separable tent filter inside each UV island suppresses path noise
    # without bleeding daylight across the thin walls of the upstairs rooms.
    for x, y, w, h in spots.values():
        if min(w,h) < 7: continue
        chart = total[y:y+h, x:x+w]
        for axis in (0,1):
            a = chart.swapaxes(0,axis)
            b = np.pad(a, ((2,2),(0,0),(0,0)), mode="edge")
            a[:] = (b[:-4]+4*b[1:-3]+6*b[2:-2]+4*b[3:-1]+b[4:])/16
        total[y-1:y+h+1,x-1:x+w+1] = np.pad(chart,((1,1),(1,1),(0,0)),mode="edge")
    encode_light(total, out + "/light.webp", info["light"]["scale"], work)
    if save_scene: bpy.ops.wm.save_as_mainfile(filepath=work + "/world.blend")
    W = glb.Writer()
    for name in mats:
        d, n, arm = (tex.get((name, "d")), tex.get((name, "n")), tex.get((name, "arm"))) if name in SURFACES or name == "print" else tuple(files) if name in ("props", "foliage") else (None, None, None)
        extra = dict(alphaMode="MASK", alphaCutoff=.45, doubleSided=True) if name == "foliage" else dict(alphaMode="BLEND") if name == "glass" else {}
        W.material(name, d, n, arm, SURFACES[name][3] if name in SURFACES else .05 if name == "glass" else .4 if name == "paint" else 1, 0, **extra)
    for name, S in split(M):
        if not S.f: continue
        lm = np.zeros((len(S.lm), 2)); 
        for i, (c, u, v) in enumerate(S.lm): x, y, w, h = spots[c]; lm[i] = (x + min(1, max(0, u)) * w) / LM, 1 - (y + min(1, max(0, v)) * h) / LM
        uv = np.array(S.uv, np.float64); far = name == "far"
        channels = {mat_index[k] for k in ("planks", "oak", "siding") if k in mat_index}
        panel = np.array(S.panel)
        for i, f in enumerate(S.f):
            # Paint is untextured, so store the panel dimensions directly in UV0.
            if mats[S.m[i]] == "paint": uv[list(f)] = panel[list(f)]
            elif mats[S.m[i]] in ("props", "foliage", "print"): uv[list(f), 1] = 1 - uv[list(f), 1]
        W.mesh(name, S.v, S.n, S.f, S.m, None if far else uv, None if far else lm, S.c, panels=(channels,panel) if name == "world" else None)
    for q in W.stats: print("MESH", *q)
    W.save(work + "/world_raw.glb")
    info.pop("skyturn"); info.pop("skylevel"); json.dump(info, open(out + "/manifest.json", "w"), separators=(",", ":"))
    return info
