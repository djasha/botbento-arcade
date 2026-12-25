"""Wave 25C: the Thermal Katana, Block Zero's blade, built from "No Name - Katana".

    blender -b -t 8 --python scripts/blockzero/katana_objaverse.py

Reads the original Sketchfab export (from ~/botbento-asset-library, or Objaverse
when that copy is missing), and writes public/blockzero/tex/katana.glb. It never
renders, and Cycles is pinned to the processor. Needs cwebp and gltf-transform 4.

The drawn sword is kept (spine frame, blade, guard fins and pommel). The sheaths
and the spare sword go. The flat box grip is replaced by an oval tsuka with a
diamond wrap, a disc tsuba and a habaki are added, the lower part of the blade
is split off as the hot edge, and one painted atlas covers everything.

Coordinates of the result, in metres (Three.js, Y up): the middle of the grip is
the origin, the blade runs forward along -Z and the cutting edge faces -Y.
  katana_hilt    wrap, pommel, tsuba, fins, spine frame and their light strips
  katana_blade   the flat of the steel
  katana_edge    the superheated cutting edge

"No Name - Katana" by Wawann, CC-BY-4.0.
"""
import hashlib
import json
import math
import struct
import subprocess
import urllib.request
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

UID = "80d9caaa1fa04502af666135196456e1"
URL = f"https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-144/{UID}.glb"
SHELF = Path.home() / "botbento-asset-library/assets/weapons/no-name-katana-80d9caaa.glb"
WORK = Path.home() / ".cache/botbento-scratch/wave25c"
OUTPUT = Path(__file__).resolve().parents[2] / "public/blockzero/tex/katana.glb"
CREDIT = dict(title="No Name - Katana", author="Wawann",
              source=f"https://sketchfab.com/3d-models/no-name-katana-{UID}",
              license="CC-BY-4.0", licenseUrl="https://creativecommons.org/licenses/by/4.0/",
              changes="One drawn sword, new wrapped grip, tsuba and habaki, game scale, painted PBR atlas, glowing edge")

# Metres per unit of the original. Its sword is 4 units from the tip to the pommel.
ALONG, TALL, WIDE = 0.915 / 3.998, 0.34, 0.27
ORIGIN = 0.835 + 0.085 / ALONG    # where along the original the middle of the grip falls
AXIS = 0.286                      # height of the grip's axis in the original
EDGE = 0.2795                     # faces of the blade wholly below this are the hot edge
SPINE = 0.009                     # metres the back of the blade is raised, to show dark steel above the heat

# Parts of the atlas: left, bottom, width, height (v counts from the bottom).
W, H = 1024, 512
BLADE = (0.0, 0.66, 1.0, 0.34)
WRAP = (0.0, 0.33, 0.5, 0.33)
STEEL = (0.5, 0.33, 0.25, 0.33)
CRIMSON = (0.75, 0.33, 0.25, 0.33)
DISC = (0.0, 0.0, 0.25, 0.33)
GLOW = (0.25, 0.0, 0.25, 0.33)
# What the blade's part spans, forward along the sword and up from the grip's axis.
SPAN, RISE = (0.05, 0.81), (-0.052, 0.032)
GRIP = (-0.088, 0.078)            # the tsuka, from the pommel to the tsuba
RADII = (0.012, 0.0155)           # half the grip's width and height
DISC_AT, DISC_R = 0.080, (0.025, 0.031)


# Geometry -------------------------------------------------------------------------
def load():
    """The drawn sword's parts, in game space: x right, y forward, z up."""
    source = SHELF
    if not source.exists():
        source = WORK / f"{UID}.glb"
        if not source.exists():
            urllib.request.urlretrieve(URL, source)
    bpy.ops.import_scene.gltf(filepath=str(source))
    bpy.context.view_layer.update()
    parts = {}
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH" or o.name.startswith(("Cube", "Corp.001", "Corp_4")):
            continue   # the sheaths, the sheathed sword and the box grip
        world = o.matrix_world.copy()
        if max((world @ v.co).z for v in o.data.vertices) > 0.5:
            continue   # the fins of the sheathed sword
        mesh = o.data.copy()
        mesh.transform(world)
        if world.determinant() < 0:
            mesh.flip_normals()
        parts[o.name] = mesh
    for o in list(bpy.context.scene.objects):
        bpy.data.objects.remove(o)
    return parts


def place(mesh):
    """Original units to metres, turned half a circle so the blade points forward."""
    for v in mesh.vertices:
        x, y, z = v.co
        v.co = (-x * WIDE, (ORIGIN - y) * ALONG, (z - AXIS) * TALL)


def heighten(mesh):
    """The original blade is a wire at game scale. Raise its back and leave the edge alone."""
    for v in mesh.vertices:
        if v.co.z > (0.29 - AXIS) * TALL and v.co.y > SPAN[0]:
            v.co.z += SPINE


def thing(name, mesh):
    o = bpy.data.objects.new(name, mesh)
    mesh.name = name
    bpy.context.collection.objects.link(o)
    return o


def inside(region, u, v):
    """A point of the unit square as a point of one part of the atlas, two pixels in."""
    left, bottom, width, height = region
    return (left + 2 / W + min(max(u, 0), 1) * (width - 4 / W),
            bottom + 2 / H + min(max(v, 0), 1) * (height - 4 / H))


def unwrap(mesh, chart):
    """`chart(position, normal)` gives the atlas point of each corner."""
    while mesh.uv_layers:
        mesh.uv_layers.remove(mesh.uv_layers[0])
    uv = mesh.uv_layers.new(name="UVMap").data
    for face in mesh.polygons:
        for i in face.loop_indices:
            uv[i].uv = chart(mesh.vertices[mesh.loops[i].vertex_index].co, face.normal)


def side(x, y, z):
    """The blade's own chart: along it and across it, the same on both faces."""
    return inside(BLADE, (y - SPAN[0]) / (SPAN[1] - SPAN[0]), (z - RISE[0]) / (RISE[1] - RISE[0]))


def box(region, y0, y1):
    """Fittings: along the sword and whichever of height or width the face shows."""
    def chart(p, n):
        across = p.z if abs(n.x) >= abs(n.z) else p.x
        return inside(region, (p.y - y0) / (y1 - y0), (across + 0.05) / 0.1)
    return chart


def swatch(p, n):
    return inside(GLOW, 0.5 + p.x * 8, 0.5 + p.z * 8)


def grip():
    """An oval tsuka with a slight waist, seamed along the spine."""
    rings, around = 12, 16
    bm = bmesh.new()
    rows = []
    for i in range(rings + 1):
        t = i / rings
        y = GRIP[0] + (GRIP[1] - GRIP[0]) * t
        waist = 1 - 0.09 * math.sin(math.pi * t) + 0.05 * t
        rows.append([bm.verts.new((math.sin(a) * RADII[0] * waist, y, math.cos(a) * RADII[1] * waist))
                     for a in (j * math.tau / around for j in range(around))])
    uv = bm.loops.layers.uv.new("UVMap")
    for i in range(rings):
        for j in range(around):
            corners = [(rows[i][j], i, j), (rows[i + 1][j], i + 1, j),
                       (rows[i + 1][(j + 1) % around], i + 1, j + 1), (rows[i][(j + 1) % around], i, j + 1)]
            face = bm.faces.new([c[0] for c in corners])
            face.smooth = True
            for loop, (_, row, column) in zip(face.loops, corners):
                loop[uv].uv = inside(WRAP, row / rings, column / around)
    for row, flip in ((rows[0], True), (rows[-1], False)):
        cap = bm.faces.new(row[::-1] if flip else row)
        for loop in cap.loops:
            loop[uv].uv = inside(STEEL, 0.5 + loop.vert.co.x * 10, 0.5 + loop.vert.co.z * 10)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("grip")
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def tsuba():
    """An octagonal disc with a chamfered rim, painted face on."""
    rim = []
    for i in range(16):
        a = (i + 0.5) * math.tau / 16
        flat = 1 if i % 4 in (0, 3) else 0.93
        rim.append((math.sin(a) * DISC_R[0] * flat, math.cos(a) * DISC_R[1] * flat))
    layers = [(-0.0034, 0.86), (-0.0018, 1), (0.0018, 1), (0.0034, 0.86)]
    bm = bmesh.new()
    rows = [[bm.verts.new((x * k, DISC_AT + y, z * k)) for x, z in rim] for y, k in layers]
    for a, b in zip(rows, rows[1:]):
        for i in range(16):
            bm.faces.new((a[i], b[i], b[(i + 1) % 16], a[(i + 1) % 16]))
    bm.faces.new(rows[0])
    bm.faces.new(rows[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uv = bm.loops.layers.uv.new("UVMap")
    for face in bm.faces:
        for loop in face.loops:
            p = loop.vert.co
            loop[uv].uv = inside(DISC, 0.5 + p.x / (DISC_R[1] * 2), 0.5 + p.z / (DISC_R[1] * 2))
    mesh = bpy.data.meshes.new("tsuba")
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def habaki():
    """The collar that seats the blade in the guard."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(0.0075, 0.02, 0.029), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0.092, -0.0045), verts=bm.verts)
    for v in bm.verts:
        if v.co.y > 0.095:
            v.co.x *= 0.7
            v.co.z *= 0.85
    mesh = bpy.data.meshes.new("habaki")
    bm.to_mesh(mesh)
    bm.free()
    unwrap(mesh, box(STEEL, 0.0, 0.2))
    return mesh


def split(mesh):
    """The blade's lower faces are the edge; everything above is the flat."""
    out = []
    for hot in (False, True):
        bm = bmesh.new()
        bm.from_mesh(mesh)
        low = (EDGE - AXIS) * TALL
        drop = [f for f in bm.faces
                if (max(v.co.z for v in f.verts) <= low and f.calc_center_median().y > SPAN[0]) != hot]
        bmesh.ops.delete(bm, geom=drop, context="FACES")
        half = mesh.copy()
        bm.to_mesh(half)
        bm.free()
        out.append(half)
    return out


def join(objects, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = out.data.name = name
    return out


# Paint ----------------------------------------------------------------------------
def rect(region):
    left, bottom, width, height = region
    return slice(round(bottom * H), round((bottom + height) * H)), slice(round(left * W), round((left + width) * W))


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(shape, cells, rng):
    """Smooth value noise with `cells` (rows, columns) across the picture."""
    rows, cols = cells
    grid = rng.random((rows + 2, cols + 2))
    y = np.linspace(0, rows, shape[0], endpoint=False)
    x = np.linspace(0, cols, shape[1], endpoint=False)
    iy, ix = y.astype(int), x.astype(int)
    fy, fx = smooth(0, 1, y - iy)[:, None], smooth(0, 1, x - ix)[None, :]
    a, b = grid[iy][:, ix], grid[iy][:, ix + 1]
    c, d = grid[iy + 1][:, ix], grid[iy + 1][:, ix + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def flakes(shape, count, stretch, rng):
    """Forged carbon: each pixel takes the tone of its nearest chip."""
    h, w = shape
    points = rng.random((count, 2)) * (h, w)
    tone = rng.random(count)
    best = np.full(shape, np.inf)
    value = np.zeros(shape)
    y, x = np.mgrid[0:h, 0:w]
    for (py, px), t in zip(points, tone):
        d = ((y - py) * stretch) ** 2 + (x - px) ** 2 + 90 * np.abs((y - py) * (t - .5) + (x - px) * (t * t - .3))
        near = d < best
        best[near] = d[near]
        value[near] = t
    return value


def rgb(*c):
    return np.array(c, float) / 255


def mix(a, b, t):
    return a + (b - a) * t[..., None]


class Atlas:
    def __init__(self):
        self.color = np.zeros((H, W, 3))
        self.rough = np.full((H, W), 0.5)
        self.metal = np.zeros((H, W))
        self.height = np.zeros((H, W))
        self.glow = np.zeros((H, W, 3))

    def put(self, region, color, rough, metal, height=0.0, glow=0.0):
        at = rect(region)
        self.color[at], self.rough[at], self.metal[at], self.height[at], self.glow[at] = color, rough, metal, height, glow


def paint_blade(atlas, rng):
    at = rect(BLADE)
    shape = atlas.rough[at].shape
    h, w = shape
    y = SPAN[0] + (SPAN[1] - SPAN[0]) * (np.arange(w) + .5)[None, :] / w * np.ones((h, 1))   # forward, m
    z = RISE[0] + (RISE[1] - RISE[0]) * (np.arange(h) + .5)[:, None] / h * np.ones((1, w))   # up, m
    low = (0.243 - AXIS) * TALL    # the very edge
    step = (EDGE - AXIS) * TALL    # where the edge's own mesh ends
    wave = .0013 * np.sin(y * 118) + .0007 * np.sin(y * 291 + 1.7) + (noise(shape, (3, 70), rng) - .5) * .0016
    hamon = step + .0028 + wave
    carbon = flakes(shape, 520, 2.6, rng)
    brush = noise(shape, (h // 2, 9), rng) * .6 + noise(shape, (h // 3, 40), rng) * .4
    color = mix(rgb(24, 25, 29), rgb(70, 73, 82), carbon ** 1.6)
    rough = .34 + .22 * carbon
    spine = smooth(.0116, .0128, z)
    color = mix(color, mix(rgb(84, 88, 98), rgb(150, 154, 164), brush), spine)
    rough = rough * (1 - spine) + (.2 + .14 * brush) * spine
    # A dark groove with a bright lip runs below the spine.
    groove = np.exp(-((z - .0108) / .0006) ** 2)
    color = mix(color, rgb(8, 8, 10), groove)
    height = -groove * 1.4 + spine * .5 + carbon * .12
    # Temper colours above the hamon: straw, then bruised violet, then blue.
    up = z - hamon
    for centre, width, tint, strength in ((.0007, .0007, rgb(176, 118, 48), .8), (.0022, .0009, rgb(92, 34, 74), .65),
                                          (.0038, .0010, rgb(26, 44, 92), .45)):
        color = mix(color, tint, np.exp(-((up - centre) / width) ** 2) * strength)
    hot = 1 - smooth(-.0006, .0006, up)
    steel = mix(rgb(84, 44, 34), rgb(150, 112, 98), brush * .5 + .25)
    color = mix(color, steel, hot)
    rough = rough * (1 - hot) + (.22 + .1 * brush) * hot
    height = height * (1 - hot) + brush * .06
    color = mix(color, rgb(226, 232, 244), np.exp(-(up / .00042) ** 2) * .8)
    metal = np.full(shape, .9)
    # Heat: white gold on the edge, orange above it, crimson up to the hamon.
    k = np.clip((z - low) / np.maximum(hamon - low, .003), 0, 1.6)
    flicker = .74 + .26 * noise(shape, (4, 120), rng) + .1 * (noise(shape, (8, 34), rng) - .5)
    stops = [(0, rgb(255, 170, 62)), (.16, rgb(255, 88, 8)), (.42, rgb(214, 28, 2)), (.72, rgb(136, 5, 5)), (1.0, rgb(66, 0, 9)),
             (1.35, rgb(0, 0, 0))]
    heat = np.zeros(shape + (3,))
    for c in range(3):
        heat[..., c] = np.interp(k, [s for s, _ in stops], [t[c] for _, t in stops])
    heat *= flicker[..., None]
    # Fine conductors feed the edge from the spine.
    wire = np.zeros(shape)
    for start in np.arange(.13, .76, .052):
        climb = np.clip((z - hamon) / .006, 0, 1.3)
        path = start + .008 * climb + .006 * (climb > .65)
        wire = np.maximum(wire, (np.abs(y - path) < .0006) * (up > 0) * (z < .0095))
        wire = np.maximum(wire, ((np.abs(y - start - .02) < .011) & (np.abs(z - .0088) < .0004)).astype(float))
    heat = np.maximum(heat, wire[..., None] * rgb(190, 46, 6))
    color = mix(color, rgb(150, 70, 36), wire * .7)
    height = height - wire * .5
    # The collar end stays cold.
    heat *= smooth(.108, .14, y)[..., None]
    atlas.put(BLADE, color, rough, metal, height, heat)


def paint_wrap(atlas, rng):
    """Black ito crossed over pale ray skin: diamonds on both flats of the grip."""
    shape = atlas.rough[rect(WRAP)].shape
    h, w = shape
    u = (np.arange(w) + .5)[None, :] / w * np.ones((h, 1))       # pommel to tsuba
    v = (np.arange(h) + .5)[:, None] / h * np.ones((1, w))       # around, 0 on the spine
    p, s = u * 7.5, v * 2
    fold = lambda t: np.abs(t - np.floor(t) - .5)
    hole = fold(p) * 1.15 + fold(s)
    skin = 1 - smooth(.27, .33, hole)
    a, b = p + s, p - s
    over = ((np.floor(a + .5) + np.floor(b + .5)) % 2)
    ply = np.where(over > 0, fold(a * 3), fold(b * 3))           # three flat threads to a band
    thread = smooth(.02, .2, .5 - ply)
    weave = noise(shape, (h // 2, w // 2), rng)
    ito = mix(rgb(17, 16, 20), rgb(52, 46, 56), thread * .75 + weave * .25)
    stitch = (np.where(over > 0, fold(a + .5), fold(b + .5)) > .47) & (skin < .5)
    ito = mix(ito, rgb(148, 22, 26), stitch * .85)
    grain = flakes(shape, 1500, 1.0, rng)
    same = mix(rgb(118, 104, 92), rgb(214, 204, 184), grain ** .8)
    color = mix(ito, same, skin)
    rough = (.64 - .16 * thread) * (1 - skin) + (.42 + .2 * grain) * skin
    rim = smooth(.33, .4, hole)
    height = (1.9 + thread * .7 + over * .5) * rim * (1 - skin) + skin * grain * .55
    atlas.put(WRAP, color, rough, np.full(shape, .08), height)


def paint_fittings(atlas, rng):
    shape = atlas.rough[rect(STEEL)].shape
    h, w = shape
    brush = noise(shape, (h // 2, 6), rng) * .65 + noise(shape, (h, 28), rng) * .35
    chip = flakes(shape, 150, 1.7, rng)
    for region, dark, light, rough in ((STEEL, rgb(38, 40, 47), rgb(104, 108, 120), .36),
                                       (CRIMSON, rgb(62, 6, 12), rgb(168, 24, 30), .3)):
        color = mix(dark, light, brush * .65 + chip * .35)
        y, x = np.mgrid[0:h, 0:w]
        seam = ((np.abs((x + y * .35) % 58 - 29) < .9) | (np.abs(y % 41 - 20) < .7)).astype(float)
        color = mix(color, rgb(10, 10, 12), seam * .8)
        screw = np.hypot((x % 58) - 9, (y % 41) - 6)
        color = mix(color, rgb(150, 154, 166), ((screw < 3.2) & (screw > 1.4)) * .8)
        atlas.put(region, color, rough + .16 * chip, np.full(shape, .86), -seam * 1.2 + (screw < 3.2) * .9 + brush * .18)


def paint_disc(atlas, rng):
    shape = atlas.rough[rect(DISC)].shape
    h, w = shape
    y, x = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]
    r, t = np.hypot(x, y), np.arctan2(y, x)
    spin = noise((h, w), (60, 3), rng)[(np.clip(r, 0, .999) * h).astype(int), ((t / math.tau + .5) * (w - 1)).astype(int)]
    color = mix(rgb(30, 30, 36), rgb(92, 92, 104), spin)
    lip = np.exp(-((r - .76) / .045) ** 2)
    color = mix(color, rgb(150, 26, 24), lip)
    slot = ((r > .42) & (r < .64) & (np.abs(np.cos(t * 2)) < .45)).astype(float)
    color = mix(color, rgb(6, 6, 8), slot)
    inlay = np.exp(-((r - .7) / .016) ** 2) * (np.abs(np.sin(t * 6)) > .22)
    atlas.put(DISC, color, .34 + .2 * spin, np.full(shape, .88), lip * 1.2 - slot * 2,
              inlay[..., None] * rgb(255, 82, 10))


def paint_glow(atlas, rng):
    shape = atlas.rough[rect(GLOW)].shape
    pulse = .82 + .18 * noise(shape, (5, 9), rng)
    atlas.put(GLOW, np.broadcast_to(rgb(120, 44, 18), shape + (3,)), .35, np.full(shape, .2), 0,
              pulse[..., None] * rgb(255, 92, 12))


def store(name, pixels, *options, data=True):
    """Writes an array (rows from the bottom) as WebP and loads it back."""
    h, w = pixels.shape[:2]
    image = bpy.data.images.new(name, w, h)
    image.colorspace_settings.name = "Non-Color" if data else "sRGB"
    full = np.ones((h, w, 4), np.float32)
    full[:, :, :3] = np.clip(pixels, 0, 1)
    image.pixels.foreach_set(full.ravel())
    image.filepath_raw, image.file_format = str(WORK / f"{name}.png"), "PNG"
    image.save()
    subprocess.run(["cwebp", "-quiet", "-m", "6", *options, WORK / f"{name}.png", "-o", WORK / f"{name}.webp"], check=True)
    out = bpy.data.images.load(str(WORK / f"{name}.webp"))
    out.name = name
    out.colorspace_settings.name = image.colorspace_settings.name
    return out


def images():
    rng = np.random.default_rng(25)
    atlas = Atlas()
    paint_blade(atlas, rng)
    paint_wrap(atlas, rng)
    paint_fittings(atlas, rng)
    paint_disc(atlas, rng)
    paint_glow(atlas, rng)
    gy, gx = np.gradient(atlas.height)
    normal = np.dstack([-gx * .55, -gy * .55, np.ones((H, W))])
    normal = normal / np.linalg.norm(normal, axis=2, keepdims=True) / 2 + .5
    finish = np.dstack([np.ones((H, W)), atlas.rough, atlas.metal])
    return (store("katana_color", atlas.color, "-q", "84", "-sharp_yuv", data=False),
            store("katana_finish", finish[::2, ::2], "-q", "80"),
            store("katana_heat", atlas.glow, "-q", "84", "-sharp_yuv", data=False),
            store("katana_normal", normal, "-q", "82", "-sharp_yuv"))


def material(name, pictures, strength):
    color, finish, heat, normal = pictures
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = nodes["Principled BSDF"]

    def picture(image):
        n = nodes.new("ShaderNodeTexImage")
        n.image = image
        return n.outputs["Color"]
    links.new(picture(color), shader.inputs["Base Color"])
    split_ = nodes.new("ShaderNodeSeparateColor")
    links.new(picture(finish), split_.inputs["Color"])
    links.new(split_.outputs["Green"], shader.inputs["Roughness"])
    links.new(split_.outputs["Blue"], shader.inputs["Metallic"])
    links.new(picture(heat), shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = strength
    bump = nodes.new("ShaderNodeNormalMap")
    links.new(picture(normal), bump.inputs["Color"])
    links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    m.use_backface_culling = False
    return m


# Export ---------------------------------------------------------------------------
def describe(path):
    data = path.read_bytes()
    size = struct.unpack_from("<I", data, 12)[0]
    j = json.loads(data[20:20 + size])
    prims = [p for m in j["meshes"] for p in m["primitives"]]
    tris = sum(j["accessors"][p["indices"]]["count"] // 3 for p in prims)
    print(f"{path.name}: {len(data)} bytes, {len(j['nodes'])} nodes, {len(prims)} prims, {tris} tris,",
          "images", [j["bufferViews"][i["bufferView"]]["byteLength"] for i in j["images"]],
          hashlib.sha256(data).hexdigest()[:12])


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.engine = "CYCLES"
    bpy.context.scene.cycles.device = "CPU"
    parts = load()
    for mesh in parts.values():
        place(mesh)

    steel, fins = box(STEEL, -0.13, 0.36), box(CRIMSON, -0.02, 0.14)
    hilt = []
    for name, mesh in parts.items():
        if name == "Corp_1":
            continue
        look = mesh.materials[0].name
        unwrap(mesh, swatch if look.startswith("Light") else steel if look.startswith("Garde") else fins)
        hilt.append(thing(name, mesh))
    hilt += [thing("grip", grip()), thing("tsuba", tsuba()), thing("habaki", habaki())]
    blade = parts["Corp_1"]
    heighten(blade)
    unwrap(blade, lambda p, n: side(p.x, p.y, p.z))
    flat, edge = split(blade)

    pictures = images()
    hilt_look, blade_look, edge_look = (material(n, pictures, k) for n, k in
                                        (("katana_fittings", 1.6), ("katana_steel", 1.6), ("katana_heat", 3.0)))
    groups = [(join(hilt, "katana_hilt"), hilt_look),
              (thing("katana_blade", flat), blade_look),
              (thing("katana_edge", edge), edge_look)]
    for o, look in groups:
        o.data.materials.clear()
        o.data.materials.append(look)
        for f in o.data.polygons:
            f.material_index = 0
            f.use_smooth = True
        o.data.set_sharp_from_angle(angle=math.radians(34))
    for k, v in CREDIT.items():
        groups[0][0][k] = v
    for o in list(bpy.context.scene.objects):
        if o not in [g[0] for g in groups]:
            bpy.data.objects.remove(o)
    raw = WORK / "katana-raw.glb"
    bpy.ops.export_scene.gltf(filepath=str(raw), export_format="GLB", export_extras=True, export_image_format="AUTO",
                              export_tangents=False, export_animations=False)
    subprocess.run(["gltf-transform", "meshopt", raw, OUTPUT, "--level", "high", "--quantize-texcoord", "14",
                    "--quantize-position", "14"], check=True)
    describe(raw)
    describe(OUTPUT)


main()
