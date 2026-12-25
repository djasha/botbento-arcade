"""blender -b --factory-startup --python scripts/pawsfury/sculpt.py

Lathed and hand-profiled fighter blanks. Each part has its own articulation
origin. Work in Y-up, with the muzzle pointing down positive Z.
"""
import bpy
from pathlib import Path
from math import pi, cos, sin, copysign, tau

out = Path(__file__).resolve().parents[2] / 'public/pawsfury'
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)


def signed(x, power):
    return copysign(abs(x)**power, x)


def loft(name, profile, count=32, power=.9):
    points, faces = [], []
    for j, (y, rx, rz, ox, oz) in enumerate(profile):
        for i in range(count):
            a = i * tau / count
            x = ox + rx * signed(cos(a), power)
            z = oz + rz * signed(sin(a), power)
            points.append((x, -z, y))
            k = j * count + i
            n = j * count + (i + 1) % count
            if j:
                faces.append((k-count, k, n, n-count))
    faces += [tuple(range(count)), tuple(reversed(range(len(points)-count, len(points))))]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    mesh.update()
    for face in mesh.polygons:
        face.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def soften(profile):
    # Chaikin corner cutting preserves the cheek silhouette and rounded crown.
    for _ in range(2):
        profile = [profile[0]] + [tuple((1-t)*a+t*b for a,b in zip(p,q))
                   for p,q in zip(profile, profile[1:]) for t in (.25, .75)] + [profile[-1]]
    return profile


for name, width, chin, point, taper in [
        ('bao', 1, .84, .08, .36), ('shiba', .99, .79, .15, .54),
        ('kitsune', .96, .56, .22, .68), ('mochi', 1.06, .95, .05, .42),
        ('tanuki', 1.04, .91, .07, .23)]:
    loft(name+'Head', soften([
        (-.96, .03, .03, 0, .05), (-.91, .58*chin, .62, 0, .1),
        (-.7, .91*chin, .87, 0, point), (-.36, 1.06*width, .96, 0, .02),
        (-.04, 1.01*width, .99, 0, 0), (.25, .96, .95, 0, -.02),
        (.7, .8, .77, 0, -.03), (.94, .45, .45, 0, -.04),
        (1, .03, .03, 0, -.04)]), 48)
    loft(name+'Ear', soften([
        (-.94, .55, .46, 0, 0), (-.7, .94, .86, 0, 0),
        (-.3, 1, 1, .02, 0), (.22, .95-taper*.5, .76, .09, -.06),
        (.76, .77-taper, .47, .18, -.19), (1, .04, .08, .2, -.23)]), 24)
    loft(name+'Coat', soften([
        (-1, .06, .04, 0, 0), (-.92, .8, .74, 0, 0), (-.52, width, .98, 0, .07),
        (-.2, 1.06*width, 1, 0, .06), (.33, .86, .89, 0, 0),
        (.63, .98, .79, 0, -.02), (1, .44, .56, 0, 0)]), 28)
loft('glove', soften([
    (-1, .38, .38, 0, 0), (-.84, .88, .76, 0, .03), (-.38, 1, .96, 0, .02),
    (.39, .99, 1, 0, 0), (.85, .82, .85, 0, -.05), (1, .14, .18, 0, 0)]), 24, .73)
loft('boot', soften([
    (-.94, .72, .83, 0, .04), (-.81, .98, .98, 0, .09), (-.09, 1, 1, 0, .08),
    (.42, .82, .91, 0, -.04), (.86, .72, .51, 0, -.19), (.97, .21, .31, 0, -.16)]), 24)
bpy.ops.export_scene.gltf(filepath=str(out / 'sculpts.glb'), export_format='GLB',
                          export_yup=True, export_materials='NONE', export_extras=False)
