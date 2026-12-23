"""Build a mountain horizon GLB from real US terrain: USGS elevation with USGS aerial photos draped over it.

blender -b --python-exit-code 1 -P scripts/assets/vista.py -- --lat 36.60 --lon -118.08 --out vista.glb
        [--reach 22] [--radius 820] [--hole 110] [--lift 1.25] [--texture 2048] [--rings 96] [--spokes 448]

The result is a ring around the origin in metres, Y up, north = -Z: open ground inside --hole for the map,
peaks out to --radius. --reach is how many real kilometres that radius covers. The scale is uniform apart from
--lift, so a peak keeps nearly its true angle above the horizon as seen from the map.

US ground only. There both layers are public domain; elsewhere the elevation comes from other agencies.
"""
import argparse, concurrent.futures, math, os, sys, tempfile, time, urllib.request
import bpy
import numpy as np

p = argparse.ArgumentParser()
p.add_argument("--lat", type=float, required=True)
p.add_argument("--lon", type=float, required=True)
p.add_argument("--out", required=True)
for name, value in dict(reach=22.0, radius=820.0, hole=110.0, lift=1.25).items():
    p.add_argument("--" + name, type=float, default=value)
for name, value in dict(texture=2048, rings=96, spokes=448).items():
    p.add_argument("--" + name, type=int, default=value)
a = p.parse_args(sys.argv[sys.argv.index("--") + 1:])
if not (24.5 < a.lat < 49 and -125 < a.lon < -66.9):
    raise SystemExit("Pick a place in the contiguous United States: only that data is public domain")
if not 0 < a.hole < a.radius:
    raise SystemExit("--hole must be smaller than --radius")

HEIGHT = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
PHOTO = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"
CREDIT = "Elevation courtesy of the U.S. Geological Survey, tiles by Mapzen; imagery: USDA, USGS The National Map: Orthoimagery. Public domain."
WORLD = 40075016.686
ground = WORLD * math.cos(math.radians(a.lat))  # metres per full map turn at this latitude
half = a.reach * 1000 / ground                  # reach as a fraction of the web-mercator map
mid_x = a.lon / 360 + .5
mid_y = .5 - math.log(math.tan(math.pi / 4 + math.radians(a.lat) / 2)) / (2 * math.pi)


def tile(job):
    url, name = job
    for attempt in range(4):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "botbento-asset-tool/1.0"})
            with urllib.request.urlopen(request, timeout=30) as reply, open(name, "wb") as f:
                f.write(reply.read())
            return
        except OSError:
            if attempt == 3:
                raise
            time.sleep(1 + attempt)


def mosaic(url, zoom, folder):
    """Fetch the tiles covering the square and return RGB rows (north first) with their map frame."""
    n = 2 ** zoom
    x0, x1 = int((mid_x - half) * n), int((mid_x + half) * n)
    y0, y1 = int((mid_y - half) * n), int((mid_y + half) * n)
    spots = [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
    names = [os.path.join(folder, f"{zoom}-{x}-{y}") for x, y in spots]
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        list(pool.map(tile, [(url.format(z=zoom, x=x, y=y), name) for (x, y), name in zip(spots, names)]))
    full = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, 3), np.float32)
    for (x, y), name in zip(spots, names):
        image = bpy.data.images.load(name)
        image.colorspace_settings.name = "Non-Color"
        if tuple(image.size) != (256, 256):
            raise SystemExit(f"Bad tile {zoom}/{x}/{y}")
        data = np.empty(256 * 256 * image.channels, np.float32)
        image.pixels.foreach_get(data)
        r, c = (y - y0) * 256, (x - x0) * 256
        full[r:r + 256, c:c + 256] = data.reshape(256, 256, -1)[::-1, :, :3]
        bpy.data.images.remove(image)
    return full, x0 / n, y0 / n, n * 256


def sample(data, x0, y0, scale, u, v):
    """Bilinear lookup at map position u, v."""
    x = np.clip((u - x0) * scale - .5, 0, data.shape[1] - 1.001)
    y = np.clip((v - y0) * scale - .5, 0, data.shape[0] - 1.001)
    i, j = x.astype(int), y.astype(int)
    fx, fy = x - i, y - j
    if data.ndim == 3:
        fx, fy = fx[..., None], fy[..., None]
    return (data[j, i] * (1 - fx) + data[j, i + 1] * fx) * (1 - fy) + (data[j + 1, i] * (1 - fx) + data[j + 1, i + 1] * fx) * fy


bpy.ops.wm.read_factory_settings(use_empty=True)
with tempfile.TemporaryDirectory() as folder:
    os.mkdir(os.path.join(folder, "h")), os.mkdir(os.path.join(folder, "p"))
    level = lambda pixels: math.ceil(math.log2(pixels / (2 * half) / 256))
    rgb, *height_frame = mosaic(HEIGHT, min(14, level(900)), os.path.join(folder, "h"))
    photo, *photo_frame = mosaic(PHOTO, min(16, level(a.texture)), os.path.join(folder, "p"))
rgb = np.round(rgb * 255)
height = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768

# Rings are closer together near the map, without starving the far ridges that draw the skyline.
step = np.linspace(0, 1, a.rings)
radii = (a.hole * (a.radius / a.hole) ** step + a.hole + (a.radius - a.hole) * step) / 2
turn = np.linspace(0, 2 * np.pi, a.spokes, endpoint=False)
r, t = np.meshgrid(radii, turn, indexing="ij")
east, north = r * np.sin(t), r * np.cos(t)
to_map = half / a.radius
real = sample(height, *height_frame, mid_x + east * to_map, mid_y - north * to_map)
floor = float(np.median(real[0]))
metres = (real - floor) * a.radius / (a.reach * 1000) * a.lift
blend = np.clip((r - a.hole) / (a.hole * .9), 0, 1)
up = metres * blend * blend * (3 - 2 * blend)   # meets the map's own ground at height 0

count = a.rings * a.spokes
index = np.arange(count).reshape(a.rings, a.spokes)
inner, outer = index[:-1], index[1:]
faces = np.stack([inner, outer, np.roll(outer, -1, 1), np.roll(inner, -1, 1)], -1).reshape(-1, 4)[:, ::-1]
mesh = bpy.data.meshes.new("vista")
mesh.from_pydata(np.stack([east, north, up], -1).reshape(-1, 3).tolist(), [], faces.tolist())
uv = np.stack([.5 + east / a.radius / 2, .5 + north / a.radius / 2], -1).reshape(-1, 2)
loops = np.empty(len(mesh.loops), np.int32)
mesh.loops.foreach_get("vertex_index", loops)
mesh.uv_layers.new(name="UVMap").data.foreach_set("uv", uv[loops].astype(np.float32).ravel())
mesh.polygons.foreach_set("use_smooth", np.ones(len(mesh.polygons), bool))
mesh.update()

size = a.texture
line = (np.arange(size) + .5) / size * 2 - 1
u, v = np.meshgrid(mid_x + line * half, mid_y + line * half)
color = sample(photo, *photo_frame, u, v)
pixels = np.ones((size, size, 4), np.float32)
pixels[..., :3] = color[::-1]
image = bpy.data.images.new("vista", size, size)
image.pixels.foreach_set(pixels.ravel())
image.pack()

material = bpy.data.materials.new("vista")
material.use_nodes = True
shader = next(n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
shader.inputs["Roughness"].default_value = 1
shader.inputs["Metallic"].default_value = 0
node = material.node_tree.nodes.new("ShaderNodeTexImage")
node.image = image
material.node_tree.links.new(node.outputs["Color"], shader.inputs["Base Color"])
mesh.materials.append(material)
bpy.context.scene.collection.objects.link(bpy.data.objects.new("vista", mesh))
bpy.ops.export_scene.gltf(filepath=os.path.abspath(a.out), export_format="GLB", export_image_format="JPEG", export_jpeg_quality=95, export_copyright=CREDIT)
angle = np.degrees(np.arctan2(up, r)).max(0)
print(f"VISTA {a.out}: {len(faces) * 2} triangles, floor {floor:.0f} m, peak {float(real.max()):.0f} m, skyline {np.median(angle):.1f} deg typical, {angle.max():.1f} deg highest")
