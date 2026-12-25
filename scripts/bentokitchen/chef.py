"""Blender source for the chibi rig. Coordinates below are Y up, facing +Z."""
import math
from pathlib import Path
import sys

import bpy
from mathutils import Vector

work = Path(sys.argv[-1])
bpy.ops.wm.read_factory_settings(use_empty=True)
sky = bpy.data.images.load(str(work / 'sky.hdr'))
sky.scale(1024, 512)
sky.filepath_raw = str(work.parent / 'harbor.hdr')
sky.file_format = 'HDR'
sky.save()

parts = {}
cream, peach, ink, hair = 'fff9ee', 'ffc18b', '331d30', '522439'


def doll(part, tint, center, radii, roll=0, power=1, flutes=0):
    """Sculpt one cushion, pinching the poles and gathering the toque crown."""
    # Keep the 12 pleats and the face silhouette smooth. The eyes, buttons,
    # fingertips and cheek highlights occupy only a few pixels at play scale.
    size = max(radii)
    segments, rings = (48, 10) if flutes else (16, 10) if size > .3 else (10, 7) if size > .12 else (8, 5)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings)
    obj = bpy.context.object
    mesh = obj.data
    colors = mesh.color_attributes.new(name='Tint', type='BYTE_COLOR', domain='POINT')
    rgb = [v / 255 for v in bytes.fromhex(tint)]
    for v in mesh.vertices:
        x, y, z = v.co
        lathe = 1 + (.055 * math.cos(flutes * math.atan2(y, x)) if flutes else 0)
        a, b, c = [math.copysign(abs(q)**power, q) * r for q, r in zip((x, z, -y), radii)]
        if flutes:
            lathe *= 1 + .17 * z
            b += .045 * x
        a, c = a * lathe, c * lathe
        u, w = math.cos(roll), math.sin(roll)
        v.co = Vector((center[0]+u*a-w*b, -center[2]-c, center[1]+w*a+u*b))
        colors.data[v.index].color_srgb = [q*(.92+.08*(z+1)/2) for q in rgb]+[1]
    for poly in mesh.polygons:
        poly.use_smooth = True
    parts.setdefault(part, []).append(obj)


doll('Head', peach, (0,0,0), (.484,.423,.429), power=.81)
doll('Head', hair, (0,.095,-.115), (.505,.413,.398))
for i in (-1, 1):
    doll('Head', peach, (i*.48,-.053,0), (.096,.119,.083))
    doll('Head', 'f48c78', (i*.493,-.05,.058), (.054,.067,.04))
    doll('Head', hair, (i*.425,.145,.18), (.087,.216,.088), i*.31)
    doll('Head', 'ff887a', (i*.298,-.103,.378), (.081,.043,.025))
    doll('Head', ink, (i*.186,.152,.41), (.066,.021,.018), i*-.21)
    doll('Eyes', ink, (i*.19,0,.42), (.057,.087,.034))
    doll('Eyes', 'ffffff', (i*.19-.014,.036,.45), (.02,.023,.012))
    doll('Eyes', 'bc7155', (i*.19+.013,-.046,.442), (.018,.01,.009))
    doll('Head', hair, (i*.298,.304,.317), (.148,.152,.094), i*.43)
doll('Head', hair, (-.074,.297,.371), (.204,.107,.093), .32)
doll('Head', ink, (0,-.134,.424), (.076,.061,.018))
doll('Head', 'ff6876', (0,-.161,.437), (.05,.027,.012))
doll('Hat', cream, (0,.105,0), (.445,.182,.407), power=.36)
doll('Hat', cream, (0,.344,0), (.55,.259,.503), power=.78, flutes=12)
doll('Band', 'ffffff', (0,.05,0), (.451,.056,.414), power=.36)
doll('Body', cream, (0,.485,0), (.337,.322,.249), power=.78)
doll('Body', ink, (0,.219,0), (.292,.124,.209))
doll('Apron', 'ffffff', (0,.397,.171), (.314,.206,.098), power=.52)
doll('Apron', 'ffffff', (0,.651,0), (.333,.078,.253))
doll('Body', 'ffbc37', (0,.43,.274), (.061,.062,.021))
for i in (-1,1):
    doll('Apron', 'ffffff', (i*.16,.577,.209), (.038,.115,.035), i*-.085)
doll('Hand', cream, (0,0,0), (.13,.137,.148))
doll('Hand', peach, (0,0,.107), (.126,.126,.128))
doll('Hand', peach, (-.073,.055,.153), (.07,.072,.069))
doll('Boot', ink, (0,0,0), (.145,.107,.195), power=.74)
doll('Boot', 'be673d', (0,-.06,0), (.147,.048,.197), power=.6)

for name, objects in parts.items():
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    objects[0].name = name
bpy.ops.export_scene.gltf(filepath=str(work / 'chef.glb'), export_format='GLB',
                          export_texcoords=False, export_materials='NONE',
                          export_vertex_color='ACTIVE', export_all_vertex_colors=True)
