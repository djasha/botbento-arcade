"""Wave 25B: the Kusanagi GT, Block Zero's first motorcycle, after "Scifi Motorcycle Project_MX" by JonnyMANSON.

    blender -b -t 8 --python scripts/blockzero/bike_objaverse.py

Reads the original Sketchfab export (from ~/botbento-asset-library, or Objaverse
when that copy is missing), and writes public/blockzero/tex/bike.glb. The 306,000
triangles and 52 textures of the original are baked into one light mesh with one
atlas. Cycles is pinned to the processor. Needs cwebp and gltf-transform 4.

Coordinates of the result, in metres (Three.js, Y up): -Z is the nose, +Z the
tail, X the right-hand side, and both tyres stand on y = 0. Nodes:
  bike_body                everything that does not turn, lamps included, in place
  bike_wheel_front/_rear   tyre, rim and its neon ring, modelled around the hub it is placed at
  bike_nitro               two plumes, modelled around the mouths of the exhausts
The extras of a node that turns or grows name its pivot as `hub`.

"Scifi Motorcycle Project_MX" by JonnyMANSON, CC-BY-4.0.
"""
import hashlib
import heapq
import json
import math
import struct
import subprocess
import urllib.request
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, geometry
from mathutils.bvhtree import BVHTree

UID = "689d42690adf436fa781aee367d533e3"
URL = f"https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-146/{UID}.glb"
SHELF = Path.home() / "botbento-asset-library/assets/vehicles/scifi-motorcycle-project-mx-689d4269.glb"
WORK = Path.home() / ".cache/botbento-scratch/wave25b"
OUTPUT = Path(__file__).resolve().parents[2] / "public/blockzero/tex/bike.glb"
CREDIT = dict(title="Scifi Motorcycle Project_MX", author="JonnyMANSON",
              source=f"https://sketchfab.com/3d-models/scifi-motorcycle-project-mx-{UID}",
              license="CC-BY-4.0", licenseUrl="https://creativecommons.org/licenses/by/4.0/",
              changes="Reduced to one mesh and atlas, separate wheels, game scale, crimson paint, brighter lamps, exhausts and nitro plumes")

LENGTH, WIDTH, HEIGHT = 2.36, .88, 1.05   # the original is 2.36 x .69 x .92 m
SIZE = 1024
TRIS = dict(bike_body=7900, bike_wheel_front=1700, bike_wheel_rear=1150)   # without the lamps and pipes added here
SMALL = 1.2e-4   # share of all that can be seen below which a loose part is left out
SCRAP = 2.4e-4   # square metres below which a loose part is left out in the end


# Geometry -------------------------------------------------------------------------
def points(o):
    p = np.empty(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get("co", p)
    return p.reshape(-1, 3)


def move(o, p):
    o.data.vertices.foreach_set("co", p.ravel())
    o.data.update()


def bounds(meshes):
    p = np.vstack([points(o) for o in meshes])
    return p.min(0), p.max(0)


def load():
    source = SHELF
    if not source.exists():
        source = WORK / f"{UID}.glb"
        if not source.exists():
            urllib.request.urlretrieve(URL, source)
    bpy.ops.import_scene.gltf(filepath=str(source))
    parts = []
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = Matrix()
        o.data = o.data.copy()
        # Blender's importer leaves the nose at -Y. The exporter turns +Y into -Z, so face it that way.
        o.data.transform(Matrix.Rotation(math.pi, 4, "Z") @ world)
        if world.determinant() < 0:
            o.data.flip_normals()
        parts.append(o)
    for o in list(bpy.context.scene.objects):
        if o not in parts:
            bpy.data.objects.remove(o)
    return parts


def join(parts, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = out.data.name = name
    return out


def halves(o):
    """The front and the rear half of a mesh. The original keeps both tyres in one, and both rims."""
    out = []
    for sign in (1, -1):
        half = o.copy()
        half.data = o.data.copy()
        bpy.context.collection.objects.link(half)
        bm = bmesh.new()
        bm.from_mesh(half.data)
        middle = (points(o)[:, 1].min() + points(o)[:, 1].max()) / 2
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.calc_center_median().y - middle) * sign < 0], context="FACES")
        bm.to_mesh(half.data)
        bm.free()
        out.append(half)
    bpy.data.objects.remove(o)
    return out


def fit(body, tyres, rims):
    """Uniform scale by length, both tyres level on the road. The wheels stay round: only the bodywork gains
    width outside of the tyres and height above the hubs."""
    every = [*body, *tyres, *rims]
    low, high = bounds(every)
    s = LENGTH / (high[1] - low[1])
    for o in every:
        o.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation((-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, 0)))
    (fl, fh), (rl, rh) = (bounds([o]) for o in tyres)
    pitch = math.atan2(fl[2] - rl[2], (fl[1] + fh[1] - rl[1] - rh[1]) / 2)   # the front tyre hung 3 cm above the road
    for o in every:
        o.data.transform(Matrix.Rotation(-pitch, 4, "X"))
    road = np.mean([bounds([o])[0][2] for o in tyres])
    for o in every:
        o.data.transform(Matrix.Translation((0, 0, -road)))
    hub = np.mean([(a[2] + b[2]) / 2 for a, b in (bounds([o]) for o in tyres)])
    half, tall = bounds(body)[1][0], bounds(body)[1][2]
    inner = bounds(tyres)[1][0]
    for o in body:
        p = points(o)
        out = np.clip((np.abs(p[:, 0]) - inner) / (half - inner), 0, 1)
        p[:, 0] *= 1 + (WIDTH / 2 / half - 1) * (out * out * (3 - 2 * out))
        p[:, 2] += np.maximum(0, p[:, 2] - hub) * (HEIGHT - tall) / (tall - hub)
        move(o, p)


def shape(name, verts, faces, material):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    mesh.validate()
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return o


def lathe(name, center, axis, rings, sides, material):
    """Rings of (distance along the axis, radius) around `center`. The axis is 0 for X and 1 for Y."""
    verts, faces = [], []
    for along, r in rings:
        for i in range(sides):
            a = i * math.tau / sides
            q = [math.cos(a) * r, math.sin(a) * r]
            verts.append(tuple(np.array(center) + ([along, *q] if axis == 0 else [q[0], along, q[1]])))
    for k in range(len(rings) - 1):
        for i in range(sides):
            a, b = k * sides + i, k * sides + (i + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    return shape(name, verts, faces, material)


def neon(tyre, rim, material):
    """A thin ring of light where the rim meets the tyre, on both outer sides."""
    (low, high), p = bounds([rim]), points(rim)
    center = (low + high) / 2
    outer = (high[2] - low[2]) / 2
    out = []
    for side in (-1, 1):
        edge = p[np.hypot(p[:, 1] - center[1], p[:, 2] - center[2]) > outer * .93]
        x = np.abs(edge[:, 0]).max()
        out.append(lathe("neon", (side * x, center[1], center[2]), 0,
                         [(-.003 * side, outer * 1.012), (.006 * side, outer * 1.004), (.006 * side, outer * .97), (-.003 * side, outer * .962)], 44, material))
    return out


def exhausts(pods, tyre, steel, dark):
    """The original is electric. A pipe leaves the back of each side pod, beside the rear tyre and clear of it."""
    p, (low, high) = points(pods), bounds([tyre])
    p = p[(p[:, 1] > low[1] * .3 + high[1] * .7) & (p[:, 2] < high[2] * .35) & (np.abs(p[:, 0]) > high[0] * .75)]
    parts, mouths = [], []
    for side in (-1, 1):
        q = p[p[:, 0] * side > 0]
        tail = q[q[:, 1] < q[:, 1].min() + .04]
        x, y, z = (np.abs(tail[:, 0]).min() + np.abs(tail[:, 0]).max()) / 2, tail[:, 1].min(), (tail[:, 2].min() + tail[:, 2].max()) / 2
        x = max(x, high[0] + .06)
        at = (side * x, y, z)
        parts.append(lathe("pipe", at, 1, [(.09, .030), (-.10, .036), (-.105, .047), (-.250, .050), (-.256, .046), (-.250, .040)], 14, steel))
        parts.append(lathe("bore", at, 1, [(-.250, .040), (-.19, .037), (-.185, .001)], 14, dark))
        mouths.append((side * x, y - .256, z))
    return parts, mouths


def nitro(mouths):
    """One plume for each pipe, wide and bright at the mouth and gone at the end."""
    rings = [(0, .5, .9), (.08, .78, 1), (.30, .46, .5), (.66, .04, 0)]   # metres back, width, brightness
    verts, faces, light = [], [], []
    _, y, z = mouths[0]
    for x, _, _ in mouths:
        first = len(verts)
        for back, size, glow in rings:
            for i in range(10):
                a = i * math.tau / 10
                verts.append((x + math.cos(a) * .058 * size, -back, math.sin(a) * .058 * size))
                light.append((glow, glow * .62, glow * .34, 1))
        for r in range(len(rings) - 1):
            for i in range(10):
                a, b = first + r * 10 + i, first + r * 10 + (i + 1) % 10
                faces.append((a, b, b + 10, a + 10))
    m = bpy.data.materials.new("Nitro")
    m.use_nodes = True
    shade = m.node_tree.nodes.new("ShaderNodeVertexColor")
    shade.layer_name = "Color"
    m.node_tree.links.new(shade.outputs["Color"], m.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    mesh = bpy.data.meshes.new("bike_nitro")
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(m)
    paint = mesh.color_attributes.new("Color", "BYTE_COLOR", "POINT")
    mesh.color_attributes.active_color = paint
    paint.data.foreach_set("color", np.array(light, np.float32).ravel())
    o = bpy.data.objects.new("bike_nitro", mesh)
    bpy.context.collection.objects.link(o)
    o.location = (0, y, z)
    o["hub"] = [0, round(float(z), 5), round(float(-y), 5)]
    return o


def seen(all_parts, wide=460, views=44):
    """How often each polygon of each part is hit by rays from all around. What nobody can see is not worth a triangle."""
    trees, first, total = [], [], 0
    verts, faces = [], []
    for o in all_parts:
        base = len(verts)
        first.append(total)
        verts.extend(map(tuple, points(o)))
        faces.extend(tuple(base + i for i in f.vertices) for f in o.data.polygons)
        total += len(o.data.polygons)
    tree = BVHTree.FromPolygons(verts, faces)
    hits = np.zeros(total, np.int32)
    center = Vector((0, 0, HEIGHT / 2))
    for k in range(views):
        z = 1 - (k + .5) / views * 1.55   # down to a little below the horizon
        a = k * math.pi * (3 - math.sqrt(5))
        d = Vector((math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z))
        right = d.cross(Vector((0, 0, 1))).normalized()
        up = right.cross(d)
        for i in range(wide):
            for j in range(int(wide * .55)):
                u, v = (i / wide - .5) * 2.6, (j / wide / .55 - .5) * 1.5
                index = tree.ray_cast(center + d * 4 + right * u + up * v, -d)[2]
                if index is not None:
                    hits[index] += 1
    return {o: hits[a:a + len(o.data.polygons)] for o, a in zip(all_parts, first)}


def loose(bm):
    """The faces of every loose part of a mesh."""
    left = set(bm.faces)
    while left:
        stack, part = [left.pop()], []
        while stack:
            f = stack.pop()
            part.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g in left:
                        left.discard(g)
                        stack.append(g)
        yield part


def reduce(high, hits, name):
    """The outside of `high` in TRIS[name] triangles."""
    o = high.copy()
    o.data = high.data.copy()
    o.name = o.data.name = name
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    count = bm.faces.layers.int.new("hits")
    for f, n in zip(bm.faces, hits):
        f[count] = int(n)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0003)
    # Loose parts that take up next to nothing of any picture go first, then the faces nobody sees.
    small = [part for part in loose(bm) if sum(f[count] for f in part) < SMALL * hits.sum()]
    gone = [f for part in small for f in part]
    gone = set(gone)
    near = {f for f in bm.faces if f[count] > 1}
    for _ in range(2):
        near |= {g for f in near for v in f.verts for g in v.link_faces}
    gone |= {f for f in bm.faces if f not in near}
    bmesh.ops.delete(bm, geom=list(gone), context="FACES")
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(o.data)
    bm.free()
    before = len(o.data.polygons)
    if o.data.has_custom_normals:
        bpy.context.view_layer.objects.active = o
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new("less", "DECIMATE")
    m.ratio = min(1, TRIS[name] / before)
    bpy.ops.object.modifier_apply(modifier=m.name)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=.0002)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.delete(bm, geom=[f for part in loose(bm) if sum(f.calc_area() for f in part) < SCRAP for f in part], context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(42))
    for f in o.data.polygons:
        f.material_index = 0
    o.data.materials.clear()
    print(f"{name}: {len(high.data.polygons)} -> {before} seen ({len(small)} small parts out) -> {len(o.data.polygons)}")
    return o


def cut(o, spread=.5, least=9):
    """Charts for the atlas. Each grows from its largest face as long as the surface still looks its way.
    Blender's own projection cut a reduced mesh of 11,000 triangles into 2,000 scraps.
    A chart is laid flat along its own mean direction, side by side with the others until they are packed."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    chart = [-1] * len(bm.faces)
    sums = []

    def grow(k, seed):
        chart[seed.index] = k
        total = seed.normal * seed.calc_area()
        queue = [(0, seed.index)]
        while queue:
            f = bm.faces[heapq.heappop(queue)[1]]
            for e in f.edges:
                for g in e.link_faces:
                    if chart[g.index] >= 0:
                        continue
                    look = g.normal.dot(total.normalized())
                    if look > spread and g.normal.dot(f.normal) > .1:
                        chart[g.index] = k
                        total += g.normal * g.calc_area()
                        heapq.heappush(queue, (-look, g.index))
        sums.append(total)
    for f in sorted(bm.faces, key=lambda f: -f.calc_area()):
        if chart[f.index] < 0:
            grow(len(sums), f)
    # Scraps join the neighbour they share the longest border with, unless they would fold over it.
    for _ in range(6):
        members = {}
        for f in bm.faces:
            members.setdefault(chart[f.index], []).append(f)
        for k, faces in sorted(members.items(), key=lambda m: len(m[1])):
            if len(faces) >= least:
                break
            border = {}
            for f in faces:
                for e in f.edges:
                    for g in e.link_faces:
                        if chart[g.index] != k and f.normal.dot(sums[chart[g.index]].normalized()) > .05:
                            border[chart[g.index]] = border.get(chart[g.index], 0) + e.calc_length()
            if border:
                to = max(border, key=border.get)
                for f in faces:
                    chart[f.index] = to
    uv = bm.loops.layers.uv.active
    for e in bm.edges:
        e.seam = len(e.link_faces) != 2 or chart[e.link_faces[0].index] != chart[e.link_faces[1].index]
    for f in bm.faces:
        k = chart[f.index]
        n = sums[k].normalized()
        right = (Vector((0, 0, 1)) if abs(n.z) < .9 else Vector((0, 1, 0))).cross(n).normalized()
        up = n.cross(right)
        for l in f.loops:
            l[uv].uv = (l.vert.co.dot(right) + k % 40 * 4, l.vert.co.dot(up) + k // 40 * 4)
    bm.to_mesh(o.data)
    bm.free()


# Paint ----------------------------------------------------------------------------
def plain(name, color, rough, metal, glow=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    s = m.node_tree.nodes["Principled BSDF"]
    s.inputs["Base Color"].default_value = (*color, 1)
    s.inputs["Roughness"].default_value, s.inputs["Metallic"].default_value = rough, metal
    s.inputs["Emission Color"].default_value = (*(glow or (0, 0, 0)), 1)
    s.inputs["Emission Strength"].default_value = 1 if glow else 0
    return m


def repaint(parts):
    """The fairing and the tank wear a deep crimson lacquer. The shading and the panel lines of the original stay."""
    for m in {s.material for o in parts for s in o.material_slots if s.material.name == "cor_base02.004"}:
        nodes, links = m.node_tree.nodes, m.node_tree.links
        socket = nodes["Principled BSDF"].inputs["Base Color"]
        old = socket.links[0].from_socket
        tint = nodes.new("ShaderNodeVectorMath")
        tint.operation = "MULTIPLY_ADD"
        links.new(old, tint.inputs[0])
        tint.inputs[1].default_value, tint.inputs[2].default_value = CRIMSON, (.012, 0, .001)
        links.new(tint.outputs[0], socket)


def headlights(parts, white, crimson):
    """The lamps in the nose burn white, the two at the tail crimson."""
    for o in parts:
        name = o.material_slots[0].material.name
        if name in ("luz.001", "luz02.002", "material", "vidro", "vidro.001"):
            o.data.materials.append(crimson)
            o.data.materials.append(white)
            for f in o.data.polygons:
                c = f.center
                if c.y < -.62 and c.z > .5:
                    f.material_index = 1
                elif c.y > .45 and c.z > .6:
                    f.material_index = 2


def lenses(lights, white, crimson):
    """Six flat panes in front of the lamps, whose own lenses are too small and too deep to survive the reduction."""
    p, out = points(lights), []
    for low, high, step, material in [((.11, .6, .8), (.16, .7, .86), .004, white), ((.22, .4, .82), (.29, .5, .87), .012, white),
                                      ((.2, -.85, .68), (.3, -.78, .77), -.013, crimson)]:
        for side in (-1, 1):
            q = p * (side, 1, 1)
            q = q[((q > low) & (q < high)).all(1)]
            hull = geometry.convex_hull_2d([(a, c) for a, _, c in q])
            rim = np.array([(q[i][0], q[i][2]) for i in hull])
            rim = rim.mean(0) + (rim - rim.mean(0)) * 1.12
            y = (q[:, 1].max() if step > 0 else q[:, 1].min()) + step
            verts = [(side * a, y, c) for a, c in rim]
            pane = shape("lens", verts, [tuple(range(len(verts)))], material)
            if pane.data.polygons[0].normal.y * step < 0:
                pane.data.flip_normals()
            out.append(pane)
    return out


def tailbar(tail, material):
    """A bar of light along the trailing edge of the seat arch."""
    p = points(tail)
    p = p[(p[:, 1] < -.5) & (p[:, 2] > p[:, 2].max() - .07) & (np.abs(p[:, 0]) < .12)]
    row = []
    for x in np.linspace(-.075, .075, 7):
        q = p[np.abs(p[:, 0] - x) < .014]
        row.append(q[q[:, 1].argmin()])
    verts, faces = [], []
    for x, y, z in row:
        verts += [(x, y - .006 + a, z + b) for a, b in ((.012, .011), (-.006, .009), (-.006, -.009), (.012, -.011))]
    for k in range(len(row) - 1):
        for i in range(4):
            a, b = k * 4 + i, k * 4 + (i + 1) % 4
            faces.append((a, b, b + 4, a + 4))
    faces += [(0, 1, 2, 3), tuple(len(verts) - 4 + i for i in range(4))]
    return shape("tailbar", verts, faces, material)


def bake(pairs):
    """Bakes every socket of the original's materials, its relief and its corners from `high` to the atlas of `low`."""
    scene = bpy.context.scene
    materials = {s.material for _, high in pairs for s in high.material_slots if s.material}
    wires = []
    for m in materials:
        nodes, links = m.node_tree.nodes, m.node_tree.links
        shader = nodes["Principled BSDF"]
        out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
        glow = nodes.new("ShaderNodeEmission")
        wires.append((m, nodes, links, shader, out, glow))
    target = bpy.data.materials.new("Bike")
    target.use_nodes = True
    slot = target.node_tree.nodes.new("ShaderNodeTexImage")
    target.node_tree.nodes.active = slot
    for low, _ in pairs:
        low.data.materials.append(target)

    def run(name, kind, samples, socket=None):
        for m, nodes, links, shader, out, glow in wires:
            if not socket:
                links.new(shader.outputs[0], out.inputs["Surface"])
                continue
            links.new(glow.outputs[0], out.inputs["Surface"])
            for l in list(glow.inputs["Color"].links):
                links.remove(l)
            s = shader.inputs[socket]
            glow.inputs["Strength"].default_value = shader.inputs["Emission Strength"].default_value if socket == "Emission Color" else 1
            if s.links:
                links.new(s.links[0].from_socket, glow.inputs["Color"])
            else:
                v = s.default_value
                glow.inputs["Color"].default_value = tuple(v) if hasattr(v, "__len__") else (v, v, v, 1)
        image = bpy.data.images.new(name, SIZE, SIZE, float_buffer=True)
        image.colorspace_settings.name = "Non-Color"
        image.pixels.foreach_set(np.full(SIZE * SIZE * 4, -1, np.float32))
        slot.image = image
        scene.cycles.samples = samples
        for low, high in pairs:
            for o in scene.objects:
                o.select_set(o in (low, high))
                o.hide_render = o in [a for a, _ in pairs]
            low.hide_render = False
            bpy.context.view_layer.objects.active = low
            bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=.018, max_ray_distance=.05,
                                margin=0, use_clear=False, normal_space="TANGENT")
        a = np.empty(SIZE * SIZE * 4, np.float32)
        image.pixels.foreach_get(a)
        return spill(a.reshape(SIZE, SIZE, 4)[:, :, :3])

    color = run("base", "EMIT", 4, "Base Color")
    rough = run("rough", "EMIT", 4, "Roughness")[:, :, :1]
    metal = run("metal", "EMIT", 4, "Metallic")[:, :, :1]
    lamps = run("lamps", "EMIT", 4, "Emission Color")
    relief = run("relief", "NORMAL", 4)
    scene.world = scene.world or bpy.data.worlds.new("World")
    scene.world.light_settings.distance = .25
    corners = run("corners", "AO", 48)[:, :, :1]
    return color, rough, metal, lamps, relief, corners


def spill(a, reach=12):
    """Runs the edge of every island out over the empty texels around it, marked by -1. Blender's own margin also writes
    over the islands of the meshes baked before, which put the glow of the wheels on the bodywork."""
    a, full = a.copy(), a[:, :, 0] > -.5
    for _ in range(reach):
        total, count = np.zeros_like(a), np.zeros(full.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            near = np.roll(full, (dy, dx), (0, 1))
            total += np.roll(a, (dy, dx), (0, 1)) * near[:, :, None]
            count += near
        new = ~full & (count > 0)
        a[new] = total[new] / count[new][:, None]
        full |= new
    a[~full] = 0
    return a


def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def store(name, rgb, *options, data=True):
    """Writes an image as WebP and returns it. `rgb` holds the bytes / 255."""
    h, w = rgb.shape[:2]
    image = bpy.data.images.new(name, w, h)
    image.colorspace_settings.name = "Non-Color" if data else "sRGB"
    full = np.ones((h, w, 4), np.float32)
    full[:, :, :3] = np.clip(rgb, 0, 1)
    image.pixels.foreach_set(full.ravel())
    image.filepath_raw, image.file_format = str(WORK / f"{name}.png"), "PNG"
    image.save()
    subprocess.run(["cwebp", "-quiet", "-m", "6", *options, WORK / f"{name}.png", "-o", WORK / f"{name}.webp"], check=True)
    out = bpy.data.images.load(str(WORK / f"{name}.webp"))
    out.name = name
    out.colorspace_settings.name = image.colorspace_settings.name
    return out


def finish(maps):
    color, rough, metal, lamps, relief, corners = maps
    shade = .42 + .58 * np.clip(corners * 1.15, 0, 1)
    # Bare metal of a few percent reflectance is a black hole at night. Lift the graphite and keep the mirrors calm.
    dark = np.clip(1 - color.max(2, keepdims=True) / .06, 0, 1)
    color = color + dark * np.array([.012, .013, .016])
    rough, metal = np.clip(rough, .2, 1), np.clip(metal, 0, .92)
    empty = np.linalg.norm(relief, axis=2, keepdims=True) < .2
    # Where a ray met the far side of a fold the relief points into the surface. Lay it flat again.
    lost = empty | (relief[:, :, 2:] < .62)
    relief = np.where(lost, np.array([.5, .5, 1]), relief)
    images = (store("bike_color", srgb(color * shade), "-q", "75", "-resize", "896", "896", data=False),
              store("bike_finish", np.concatenate([np.ones_like(rough), rough, metal], 2), "-q", "70", "-resize", "512", "512"),
              store("bike_lamps", srgb(lamps), "-q", "74", "-resize", "512", "512", data=False),
              store("bike_normal", relief, "-q", "56", "-resize", "768", "768"))
    m = bpy.data.materials.new("Kusanagi")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = nodes["Principled BSDF"]

    def picture(image):
        n = nodes.new("ShaderNodeTexImage")
        n.image = image
        return n.outputs["Color"]
    links.new(picture(images[0]), shader.inputs["Base Color"])
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(picture(images[1]), split.inputs["Color"])
    links.new(split.outputs["Green"], shader.inputs["Roughness"])
    links.new(split.outputs["Blue"], shader.inputs["Metallic"])
    links.new(picture(images[2]), shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = 4.2   # past the bloom threshold, like the Terzo's
    bump = nodes.new("ShaderNodeNormalMap")
    links.new(picture(images[3]), bump.inputs["Color"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    m.use_backface_culling = False
    return m


# Export ---------------------------------------------------------------------------
def pivot(o, hub):
    o.data.transform(Matrix.Translation(-Vector(hub)))
    o.location = hub
    o["hub"] = [round(float(n), 5) for n in (hub[0], hub[2], -hub[1])]


def describe(path):
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    j = json.loads(data[20:20 + size])
    prims = [p for m in j["meshes"] for p in m["primitives"]]
    tris = sum(j["accessors"][p["indices"]]["count"] // 3 for p in prims)
    print(f"{path.name}: {len(data)} bytes [{len(data) / 1024:.1f} KiB, {len(j['nodes'])} nodes, {len(prims)} prims, {tris} tris]",
          "images", [j["bufferViews"][i["bufferView"]]["byteLength"] for i in j["images"]], hashlib.sha256(data).hexdigest()[:12])


CRIMSON = (4.6, .16, .22)


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.render.threads_mode, scene.render.threads = "FIXED", 8
    parts = load()
    tyre, rim = (next(o for o in parts if word in o.name) for word in ("_Pneu_", "_roda_"))
    body = [o for o in parts if o not in (tyre, rim)]
    pods, arch, lights = (next(o for o in body if word in o.name) for word in ("cor_base02.003", "cor_base02_0", "luz.001"))
    tyres, rims = halves(tyre), halves(rim)
    fit(body, tyres, rims)

    white = plain("lamp white", (.8, .9, 1), .2, 0, (.86, .95, 1))
    crimson = plain("lamp crimson", (.5, .01, .02), .3, 0, (1, .022, .04))
    cyan = plain("lamp cyan", (.05, .5, .6), .3, 0, (.015, .62, .85))
    steel, bore = plain("titanium", (.42, .34, .30), .26, .92), plain("bore", (.006, .006, .008), .7, .2)
    repaint(body)
    headlights(body, white, crimson)
    pipes, mouths = exhausts(pods, tyres[1], steel, bore)
    # What is added here is light already. It goes into the result as it is.
    extra = dict(bike_body=[*pipes, *lenses(lights, white, crimson), tailbar(arch, crimson)])
    groups = dict(bike_body=body)
    for k, name in enumerate(("bike_wheel_front", "bike_wheel_rear")):
        groups[name], extra[name] = [tyres[k], rims[k]], neon(tyres[k], rims[k], cyan)
    hubs = [tuple((a + b) / 2 for a, b in zip(*bounds([t]))) for t in tyres]

    highs = {name: join(list(group), name + "_high") for name, group in groups.items()}
    hits = seen(list(highs.values()))
    lows = {name: reduce(high, hits[high], name) for name, high in highs.items()}
    for name, added in extra.items():
        copies = []
        for o in added:
            copies.append(o.copy())
            copies[-1].data = o.data.copy()
            copies[-1].data.materials.clear()
            bpy.context.collection.objects.link(copies[-1])
            for f in copies[-1].data.polygons:
                f.use_smooth = True
        lows[name] = join([lows[name], *copies], name)
        highs[name] = join([highs[name], *added], name + "_high")
    # One atlas for all three.
    bpy.ops.object.select_all(action="DESELECT")
    for o in lows.values():
        o.select_set(True)
        o.data.uv_layers.new(name="UVMap")
        cut(o)
    bpy.context.view_layer.objects.active = lows["bike_body"]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=.0025, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    paint = finish(bake([(lows[n], highs[n]) for n in lows]))
    for high in highs.values():
        bpy.data.objects.remove(high)
    for o in lows.values():
        o.data.materials.clear()
        o.data.materials.append(paint)
        o.hide_render = False
    pivot(lows["bike_wheel_front"], hubs[0])
    pivot(lows["bike_wheel_rear"], hubs[1])
    nitro(mouths)
    for k, n in CREDIT.items():
        lows["bike_body"][k] = n
    raw = WORK / "bike-raw.glb"
    bpy.ops.export_scene.gltf(filepath=str(raw), export_format="GLB", export_extras=True, export_image_format="AUTO",
                              export_tangents=False, export_animations=False, export_vertex_color="MATERIAL")
    subprocess.run(["gltf-transform", "meshopt", raw, OUTPUT, "--level", "high", "--quantize-texcoord", "12",
                    "--quantize-position", "13", "--quantize-normal", "8"], check=True)
    describe(raw)
    describe(OUTPUT)


main()
