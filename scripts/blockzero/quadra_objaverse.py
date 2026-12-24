"""Wave 24B: the Quadra V-Tech by kreanym, Block Zero's second drivable car.

    blender -b -t 8 --python scripts/blockzero/quadra_objaverse.py

Reads the original Sketchfab export (from ~/botbento-asset-library, or Objaverse
when that copy is missing), and writes public/blockzero/tex/quadra.glb. It never
renders, and Cycles is pinned to the processor. Needs cwebp and gltf-transform 4.

Coordinates of the result, in metres (Three.js, Y up): -Z is the nose, +Z the
tail, X the right-hand side, and the tyres stand on y = 0. Nodes:
  quadra_body               everything that does not turn, in place
  quadra_wheel_fl/fr/rl/rr  tyre and rim, modelled around the hub it is placed at
  quadra_nitro              two plumes, modelled around the mouths of the exhausts
The extras of a node that turns or grows name its pivot as `hub`.

"Cyberpunk 2077 - Quadra V-Tech" by kreanym, CC-BY-4.0.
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

UID = "6c8bc8c16f2c4e739b2f182e9d060873"
URL = f"https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-063/{UID}.glb"
SHELF = Path.home() / "botbento-asset-library/assets/vehicles/cyberpunk-2077-quadra-v-tech-6c8bc8c1.glb"
WORK = Path.home() / ".cache/botbento-scratch/wave24b"
OUTPUT = Path(__file__).resolve().parents[2] / "public/blockzero/tex/quadra.glb"
CREDIT = dict(title="Cyberpunk 2077 - Quadra V-Tech", author="kreanym",
              source=f"https://sketchfab.com/3d-models/cyberpunk-2077-quadra-v-tech-{UID}",
              license="CC-BY-4.0", licenseUrl="https://creativecommons.org/licenses/by/4.0/",
              changes="Separate wheels, game scale, graded PBR atlas, brighter lamps, nitro plumes")

LENGTH, WIDTH, HEIGHT = 4.6, 2.2, 1.155   # the original is 4.89 x 2.41 x 1.20 m
CORNERS = dict(fl=(-1, 1), fr=(1, 1), rl=(-1, -1), rr=(1, -1))   # signs of Blender's x and y


# Geometry -------------------------------------------------------------------------
def bounds(meshes):
    p = np.array([v.co for o in meshes for v in o.data.vertices])
    return p.min(0), p.max(0)


def load():
    source = SHELF
    if not source.exists():
        source = WORK / f"{UID}.glb"
        if not source.exists():
            urllib.request.urlretrieve(URL, source)
    bpy.ops.import_scene.gltf(filepath=str(source))
    parts = []
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH" or o.name.startswith("Boden"):
            continue   # "Boden" is the shadow plane under the model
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


def fit(parts):
    """Uniform scale by length. The track loses 3 % and the bodywork, never a wheel, gains 2 % in height."""
    low, high = bounds(parts)
    road = bounds([o for o in parts if " Rad " in o.name])[0][2]
    s = LENGTH / (high[1] - low[1])
    move = Matrix.Translation((-(low[0] + high[0]) / 2, -(low[1] + high[1]) / 2, -road))
    for o in parts:
        tall = s if " Rad " in o.name else HEIGHT / (high[2] - road)
        o.data.transform(Matrix.Diagonal((WIDTH / (high[0] - low[0]), s, tall, 1)) @ move)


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


def wheel(parts, corner, name):
    """The tyre and rim of one corner. Each axle is a single mesh in the original."""
    sx, sy = corner
    axle = next(o for o in parts if o.name.startswith("Sketchfab Rad " + ("vorne" if sy > 0 else "hinten")))
    o = axle.copy()
    o.data = axle.data.copy()
    o.name = o.data.name = name
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().x * sx < 0], context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    low, high = bounds([o])
    hub = Vector((low + high) / 2)
    o.data.transform(Matrix.Translation(-hub))
    o.location = hub
    o["hub"] = [round(n, 5) for n in (hub.x, hub.z, -hub.y)]
    return o


def nitro(exhaust):
    """One plume for each pair of tail pipes, wide and bright at the mouth and gone at the end."""
    p = np.array([v.co for v in exhaust.data.vertices])
    mouth = p[p[:, 1] < p[:, 1].min() + .04]
    x, y, z = np.abs(mouth[:, 0]).mean(), mouth[:, 1].min(), mouth[:, 2].mean()
    rings = [(0, .45, .9), (.10, .72, 1), (.36, .42, .5), (.78, .04, 0)]   # metres back, width, brightness
    verts, faces, light = [], [], []
    for side in (-1, 1):
        first = len(verts)
        for back, size, glow in rings:
            for i in range(12):
                a = i * math.tau / 12
                verts.append((side * x + math.cos(a) * .2 * size, -back, math.sin(a) * .058 * size))
                light.append((glow, glow * .62, glow * .34, 1))
        for r in range(len(rings) - 1):
            for i in range(12):
                a, b = first + r * 12 + i, first + r * 12 + (i + 1) % 12
                faces.append((a, b, b + 12, a + 12))
    mesh = bpy.data.meshes.new("quadra_nitro")
    mesh.from_pydata(verts, [], faces)
    paint = mesh.color_attributes.new("Color", "BYTE_COLOR", "POINT")
    mesh.color_attributes.active_color = paint
    paint.data.foreach_set("color", np.array(light, np.float32).ravel())
    m = bpy.data.materials.new("Nitro")
    m.use_nodes = True
    shade = m.node_tree.nodes.new("ShaderNodeVertexColor")
    shade.layer_name = "Color"
    m.node_tree.links.new(shade.outputs["Color"], m.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
    mesh.materials.append(m)
    o = bpy.data.objects.new("quadra_nitro", mesh)
    bpy.context.collection.objects.link(o)
    o.location = (0, y, z)
    o["hub"] = [0, round(float(z), 5), round(float(-y), 5)]
    return o


# Paint ----------------------------------------------------------------------------
def pixels(image):
    a = np.empty(len(image.pixels), np.float32)
    image.pixels.foreach_get(a)
    return a.reshape(image.size[1], image.size[0], 4)[:, :, :3]


def store(name, rgb, *options, data=True):
    """Writes an image as WebP and returns it. `rgb` holds the bytes / 255, as pixels() reads them."""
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


def soften(a, mask=1, times=1):
    """A binomial blur of 3 x 3 pixels, where `mask` allows it."""
    for _ in range(times):
        b = a
        for axis in (0, 1):
            b = (np.roll(b, 1, axis) + 2 * b + np.roll(b, -1, axis)) / 4
        a = a * (1 - mask) + b * mask
    return a


def dish(a):
    """The front wheels have a blank black face. Give them the drilled steel dish of the rear, a little smaller."""
    y, x = np.mgrid[-50:51, -50:51]
    face = np.hypot(x, y) < 50
    out = a.copy()
    row = lambda v: a.shape[0] - 1 - v   # Blender counts rows from the bottom
    out[row(463 + y[face]), 79 + x[face]] = a[row(np.rint(461 + y[face] * 1.12).astype(int)), np.rint(258.5 + x[face] * 1.12).astype(int)]
    return out


def iron(n, steps=80, edge=.03):
    """Wide panels turn by less than one step of the 8 bits, in squares that polished paint shows. Even out only those."""
    for _ in range(steps):
        flow = np.zeros_like(n)
        for axis in (0, 1):
            d = np.roll(n, -1, axis) - n
            d *= np.exp(-(d ** 2).sum(2, keepdims=True) / edge ** 2)
            flow += d - np.roll(d, 1, axis)
        n = n + flow * .22
    return n


def relief(image, glass):
    """The seams are drawn one hard pixel wide and glitter in steps on polished paint. The panes ripple."""
    n = soften(dish(pixels(image)) * 2 - 1)
    n = iron(soften(n, soften(glass, 1, 2) * glass, 40))
    return n / np.linalg.norm(n, axis=2, keepdims=True) / 2 + .5


def atlas():
    """The original has flat colours and one roughness. Tell its materials apart by their colour and finish each."""
    old = next(m for m in bpy.data.materials if m.name == "Material")
    images = {i.name: i for i in bpy.data.images if i.size[0] == 1024}
    link = {l.to_socket.name: l.from_node for l in old.node_tree.links}
    base = dish(pixels(link["Base Color"].image))
    glow = pixels(link["Emission Color"].image)
    bump = next(l.from_node.image for l in old.node_tree.links if l.to_node.type == "NORMAL_MAP")
    assert len(images) == 3

    v = np.arange(1024)[::-1, None] * np.ones((1, 1024))   # rows from the top of the picture
    u = np.arange(1024) * np.ones((1024, 1))
    # The panels end where their colour does, and the brushed steel behind would shine through. Carry the paint on.
    dark = np.linalg.norm(base - np.array([27, 25, 31]) / 255, axis=2) < .02
    near = soften(dark[:, :, None].astype(np.float32), 1, 8)[:, :, 0] > .01
    base[near & ~dark & (base.mean(2) > .2) & (np.abs(base - base.mean(2, keepdims=True)).max(2) < .06)
         & ((u > 340) | (v > 535)) & (u > 290) & (v > 340)] = np.array([27, 25, 31]) / 255

    def like(hexed, reach):
        want = np.array([int(hexed[i:i + 2], 16) for i in (0, 2, 4)]) / 255
        return np.clip(1.6 - np.linalg.norm(base - want, axis=2) / reach * 1.2, 0, 1)[:, :, None]

    grey = np.abs(base - base.mean(2, keepdims=True)).max(2) < .035
    level = base.mean(2)
    # The brushed panel holds rims, struts and pipes, the discs to its left the two faces of the wheels.
    steel = (grey & (level > .3) & (level < .75) & (v > 175) & (v < 680))[:, :, None]
    rubber = (grey & (level > .05) & (level < .13) & (v < 560) & (u < 440))[:, :, None]
    ink = (level < .03)[:, :, None]

    steel, rubber, ink = (soften(m.astype(np.float32), 1, 2) for m in (steel, rubber, ink))

    color, rough, metal = base.copy(), np.full((1024, 1024, 1), .5), np.zeros((1024, 1024, 1))
    for mask, paint, r, m in [
        (like("1b191f", .045), (.150, .145, .180), .30, .55),   # obsidian under clear lacquer
        (like("52371f", .12), (.660, .435, .200), .31, .85),    # bronze gold
        (like("0f171b", .025), (.035, .055, .068), .17, .1),    # smoked glass
        (like("7e0a0c", .20), (.620, .020, .030), .35, .2),     # crimson trim
        (steel, None, .33, .95),
        (rubber, None, .86, 0),
        (ink, None, .55, 0),
    ]:
        if paint:
            color = color * (1 - mask) + np.array(paint) * mask
        else:
            color = color * (1 - mask) + base * mask
        rough, metal = rough * (1 - mask) + r * mask, metal * (1 - mask) + m * mask
    color = color * (1 - steel) + np.clip(color * 1.28, 0, .86) * steel
    lamp = glow.max(2, keepdims=True)
    white = (glow[:, :, 2:] > .3)
    lamps = np.where(white, np.array([.93, .97, 1.0]) * lamp, np.array([1.0, .035, .045]) * lamp)
    return (store("quadra_color", color, "-q", "94", data=False),
            store("quadra_finish", np.concatenate([np.ones_like(rough), rough, metal], 2), "-q", "90"),
            store("quadra_lamps", lamps, "-q", "80", data=False),
            store("quadra_normal", relief(bump, like("0f171b", .025)), "-q", "99", "-sharp_yuv"))


def material():
    color, finish, lamps, normal = atlas()
    m = bpy.data.materials.new("Quadra")
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    shader = nodes["Principled BSDF"]

    def picture(image):
        n = nodes.new("ShaderNodeTexImage")
        n.image = image
        return n.outputs["Color"]
    links.new(picture(color), shader.inputs["Base Color"])
    split = nodes.new("ShaderNodeSeparateColor")
    links.new(picture(finish), split.inputs["Color"])
    links.new(split.outputs["Green"], shader.inputs["Roughness"])
    links.new(split.outputs["Blue"], shader.inputs["Metallic"])
    links.new(picture(lamps), shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = 4.2   # past the bloom threshold, like the Terzo's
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
    print(f"{path.name}: [{len(data) / 1024:.1f} kB, {len(j['nodes'])} nodes, {len(prims)} prims, {tris} tris]",
          "images", [j["bufferViews"][i["bufferView"]]["byteLength"] for i in j["images"]], hashlib.sha256(data).hexdigest()[:12])


def main():
    WORK.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.engine = "CYCLES"
    bpy.context.scene.cycles.device = "CPU"
    parts = load()
    fit(parts)
    paint = material()
    wheels = [wheel(parts, c, "quadra_wheel_" + k) for k, c in CORNERS.items()]
    plume = nitro(next(o for o in parts if o.name.startswith("Sketchfab Auspuff")))
    body = join([o for o in parts if " Rad " not in o.name], "quadra_body")
    for k, n in CREDIT.items():
        body[k] = n
    keep = [body, plume, *wheels]
    for o in list(bpy.context.scene.objects):
        if o not in keep:
            bpy.data.objects.remove(o)
    for o in [body, *wheels]:
        o.data.materials.clear()
        o.data.materials.append(paint)
        for f in o.data.polygons:
            f.material_index = 0
    raw = WORK / "quadra-raw.glb"
    bpy.ops.export_scene.gltf(filepath=str(raw), export_format="GLB", export_extras=True, export_image_format="AUTO",
                              export_tangents=False, export_animations=False, export_vertex_color="MATERIAL")
    subprocess.run(["gltf-transform", "meshopt", raw, OUTPUT, "--level", "high", "--quantize-texcoord", "14",
                    "--quantize-position", "14"], check=True)
    describe(raw)
    describe(OUTPUT)


main()
