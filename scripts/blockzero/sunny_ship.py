"""Build sunny.glb with Python (NumPy, Pillow), Blender and gltf-transform 4.

Run python scripts/blockzero/sunny_ship.py from the checkout. The original
Sketchfab export is cached locally and never included in the game.
"""
from pathlib import Path
import hashlib
import os
import subprocess
import sys

import numpy as np

WORK = Path.home() / ".cache/botbento-scratch/wave22b"
SOURCE = WORK / "source.glb"
UID = "be2b9a66969a4dc694c7cc1628d64009"
URL = f"https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-038/{UID}.glb"
OUTPUT = Path(__file__).resolve().parents[2] / "public/blockzero/tex/sunny.glb"


def geometry():
    import bpy
    import bmesh

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.cycles.device = "CPU"
    bpy.ops.import_scene.gltf(filepath=str(SOURCE))
    # The two FBX batches share one atlas. The bind geometry (before the
    # armature modifier) already has the desired Y-up, +Z bow orientation.
    bm = bmesh.new()
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.parent and obj.data.materials:
            obj.data.transform(obj.matrix_world)
            bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.0001)
    mesh = bpy.data.meshes.new("Ship")
    bm.to_mesh(mesh)
    # Welding the mirrored sheets invalidates the imported split normals.
    if "custom_normal" in mesh.attributes:
        mesh.attributes.remove(mesh.attributes["custom_normal"])
    bm.free()
    ship = bpy.data.objects.new("Ship", mesh)
    bpy.context.collection.objects.link(ship)
    modifier = ship.modifiers.new("Reduce deck hardware", "DECIMATE")
    modifier.ratio = 17400 / len(mesh.polygons)
    modifier.use_collapse_triangulate = True
    reduced = ship.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    # Smooth the curved hull, figurehead and canvas without rounding rails.
    for face in reduced.polygons:
        face.use_smooth = True
    reduced.set_sharp_from_angle(angle=np.radians(42))
    corners = [i for t in reduced.loop_triangles for i in t.loops]
    p = np.array([reduced.vertices[reduced.loops[i].vertex_index].co for i in corners])
    n = np.array([reduced.corner_normals[i].vector for i in corners])
    uv = np.array([reduced.uv_layers.active.data[i].uv for i in corners])
    uv[:, 1] = 1 - uv[:, 1]
    np.savez(WORK / "rig.npz", p=p, n=n, uv=uv)
    image = next(i for i in bpy.data.images if i.packed_file)
    (WORK / "atlas.png").write_bytes(image.packed_file.data)


def details(rgb, uv):
    """The original mirrored emblem occupies 27 x 30 texels. Trace its contours
    into the unused top of the same atlas so it survives close views and mips.
    Reuse the source canvas weave on both sails and the mark on the pennants.
    """
    from PIL import Image, ImageDraw

    sheet = Image.fromarray(rgb[774:1024, :448].astype("uint8"))
    mark = Image.new("RGBA", sheet.size)
    ink, bone, straw = "#241919", "#eee8d8", "#d28d34"
    draw = ImageDraw.Draw(mark)
    for a, b in [(147, 51), (147, 193)]:
        for color, radius in [(ink, 13), (bone, 9)]:
            draw.line((a, b, 224, 122), fill=color, width=radius*2-3)
            for x, y in [(a-6, b), (a, b+(6 if b < 122 else -6))]:
                draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=color)
    draw.rounded_rectangle((197, 143, 251, 202), 16, fill=bone, outline=ink, width=5)
    for x in (205, 216, 227):
        draw.line((x, 157, x, 184), fill=ink, width=3)
    for y in (159, 170):
        draw.arc((187, y-17, 261, y+14), 0, 180, fill=ink, width=3)
    draw.ellipse((180, 61, 268, 160), fill=bone, outline=ink, width=5)
    draw.ellipse((192, 103, 217, 131), fill=ink)
    draw.ellipse((218, 133, 230, 145), fill=ink)
    draw.pieslice((180, 48, 268, 142), 180, 360, fill=straw, outline=ink, width=5)
    draw.rectangle((184, 81, 224, 92), fill="#a12820", outline=ink, width=3)
    draw.ellipse((150, 88, 298, 102), fill=straw, outline=ink, width=4)
    half = mark.crop((0, 0, 224, 250))
    mark.paste(half.transpose(Image.Transpose.FLIP_LEFT_RIGHT), (224, 0))
    weave = np.asarray(sheet, float)
    weave *= (1 - .09 * (np.arange(448) % 36 < 2))[None, :, None]
    paint = np.asarray(mark, float)
    cloth = np.where(paint[:, :, 3:] > 0, paint[:, :, :3] * (weave / 170), weave)
    rgb[:250, :448] = cloth
    rgb[:250, 448:896] = weave
    rgb[250:490, :448] = np.where(paint[5:-5, :, 3:] > 0, cloth[5:-5], weave[5:-5] * .13)

    # Extend the tiny painted eye, smile and paddle markings into free space
    # beside the flags. Give the lion's eyes a small enamel highlight.
    y, x = np.mgrid[0:230, 0:400]
    face = rgb[250:480, 448:848]
    face[:] = [208, 177, 84]
    face[np.hypot(x-226, y-84) < 23] = [27, 20, 17]
    face[np.hypot(x-232, y-77) < 5] = [255, 232, 173]
    y, x = np.mgrid[0:80, 0:174]
    muzzle = rgb[408:488, 850:1024]
    muzzle[:] = [228, 206, 142]
    muzzle[abs(x - 55 - y*.39) < 3] = [64, 37, 24]
    paddle = Image.fromarray(rgb[774:930, 32:188].astype("uint8"))
    paddle = Image.fromarray((np.asarray(paddle) * [.71, .54, .39]).astype("uint8"))
    draw = ImageDraw.Draw(paddle)
    draw.polygon([(55, 27), (99, 27), (99, 46), (91, 46), (91, 110),
                  (99, 110), (99, 128), (55, 128), (55, 110), (63, 110),
                  (63, 46), (55, 46)], fill="#aa4b31", outline=ink, width=4)
    rgb[250:406, 850:1006] = paddle

    # Map complete triangles, preserving the mirror seam along the centreline.
    texels = uv.reshape(-1, 3, 2) * 1024
    for lo, hi, start, end in [
        ((549.98, 658.23), (576.90, 688.65), (24, 236), (224, 16)),
        ((519.83, 739.11), (535.55, 754.26), (472, 236), (672, 16)),
        ((418.69, 653.52), (456.81, 675.12), (458, 260), (838, 470)),
        ((545.24, 498.27), (561.45, 506.17), (855, 414), (1018, 482)),
        ((307, 643), (343, 676), (854, 254), (1002, 402)),
        ((338, 643), (375, 676), (854, 254), (1002, 402)),
        ((583, 583.28), (598.5, 590.84), (24, 480), (424, 260)),
    ]:
        a, b = np.array(lo), np.array(hi)
        mask = ((texels >= a-.1) & (texels <= b+.1)).all(axis=(1, 2))
        texels[mask] = start + (texels[mask]-a) / (b-a) * np.subtract(end, start)
    uv[:] = texels.reshape(-1, 2) / 1024


def textures(uv):
    from PIL import Image

    rgb = np.asarray(Image.open(WORK / "atlas.png").convert("RGB"), float)
    # Lift the dark baked colours, preserving the grain and sail insignia.
    color = rgb * [1.32, 1.29, 1.23] + rgb.mean(axis=2, keepdims=True) * .09
    details(color, uv)
    Image.fromarray(np.clip(color, 0, 255).astype("uint8")).save(WORK / "canvas.webp", quality=94, method=6)
    arm = np.empty_like(rgb, dtype="uint8")
    arm[:] = [255, 190, 0]
    arm[623:774, :171] = [255, 210, 0]
    arm[:250, :896] = [255, 210, 0]
    # Two brass swatches cover the gunports and the smaller rail fittings.
    arm[566:623, 148:205] = [255, 110, 185]
    arm[654:676, 457:513] = [255, 102, 202]
    Image.fromarray(arm).save(WORK / "finish.webp", lossless=True)


def lanterns():
    # Mount hexagonal lamps directly on the curved quarterdeck and bow rails.
    verts, normals, uv, materials = [], [], [], []
    angles = np.arange(6) * np.pi / 3
    circle = np.column_stack((np.cos(angles), np.zeros(6), np.sin(angles)))
    for side in (-1, 1):
        for x, y, z in [(8.75, 3.86, -13.93), (10.55, 3.86, -8.45),
                        (10.24, 6.02, 10.37), (10.24, 6.02, 13.1)]:
            foot = np.array([side*x, y, z])
            ring = foot + circle * .32
            for mat, h, r in [(0, .16, .28), (1, .73, .28), (0, .78, .37), (0, .99, .04)]:
                top = foot + [0, h, 0] + circle * r
                for i in range(6):
                    for a, b, c in [(ring[i-1], top[i-1], top[i]), (ring[i-1], top[i], ring[i])]:
                        normal = np.cross(b-a, c-a)
                        verts.extend([a, b, c])
                        normals.extend([normal / np.linalg.norm(normal)] * 3)
                        uv.extend([[.17, .58]] * 3)
                        materials.append(mat)
                ring = top
    return verts, normals, uv, materials


def build():
    from urllib.request import urlretrieve
    from glb import Writer

    WORK.mkdir(parents=True, exist_ok=True)
    if not SOURCE.exists():
        urlretrieve(URL, SOURCE)
    if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != "36edd0433ae9ef3939605a4b4e4b315bb2a9a787e1f3bd9fab26f54fcb73222b":
        raise ValueError("Unexpected Sunny source")
    subprocess.run(["blender", "-b", "-t", "8", "--python-exit-code", "1", "-P", __file__],
                   env={**os.environ, "LIBGL_ALWAYS_SOFTWARE": "1", "CUDA_VISIBLE_DEVICES": "", "TMPDIR": str(WORK)},
                   check=True)
    rig = np.load(WORK / "rig.npz")
    corners = rig["uv"].copy()
    textures(corners)
    lamps, normals, uv, materials = lanterns()
    positions = np.vstack([rig["p"], lamps])
    # Set the load line at the bottom of the paddle housing. Leave the keel
    # 2.5 m below the origin, with the bow and stern equidistant from it.
    positions = (positions - [0, -8.15, 2.325]) * .5
    writer = Writer()
    writer.material("Timber, canvas and brass", str(WORK / "canvas.webp"),
                    arm=str(WORK / "finish.webp"), doubleSided=True)
    writer.material("Deck lanterns", emissiveFactor=[1, .4, .09], extensions={
        "KHR_materials_emissive_strength": {"emissiveStrength": 7}})
    writer.j["extensionsUsed"].append("KHR_materials_emissive_strength")
    faces = np.arange(len(positions)).reshape(-1, 3)
    writer.mesh("Thousand Sunny", positions, np.vstack([rig["n"], normals]), faces,
                [0] * (len(rig["p"]) // 3) + materials, uv=np.vstack([corners, uv]),
                extra=dict(title="Thusand Sunny", author="Bagus Sujiwa (hobianimasi)",
                           source=f"https://sketchfab.com/3d-models/thusand-sunny-{UID}",
                           license="CC-BY-4.0", licenseUrl="https://creativecommons.org/licenses/by/4.0/",
                           changes="Static rig, simplified geometry, scale, graded PBR atlas, retraced sail and hull markings, deck lanterns"))
    raw = WORK / "ship.glb"
    writer.save(raw)
    print(writer.stats)
    subprocess.run(["gltf-transform", "meshopt", raw, OUTPUT, "--level", "high",
                    "--quantize-texcoord", "14"], check=True)


if __name__ == "__main__":
    if "bpy" in sys.modules:
        geometry()
    else:
        build()
