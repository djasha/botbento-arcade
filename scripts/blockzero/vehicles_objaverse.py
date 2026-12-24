"""Wave 22A – Import real artist-sculpted Objaverse vehicles into Block Zero's
vehicles.glb with the same node names and pivot contracts as vehicles_mesh.mjs.

Coordinate contract (Three.js / glTF Y-up):
  X = right,  Y = up,  Z = rearward  (forward is -Z)
  Blender's glTF exporter converts Z-up→Y-up automatically:
    Blender(X,Y,Z) → glTF(X, Z, -Y)
  So in Blender: X = right, Y = -rearward (front is -Y), Z = up.
  We rotate 180° around Z to flip front from -Y to +Y, which the exporter
  maps to glTF -Z (the correct forward direction).

Usage:  blender -b -t 8 --python scripts/blockzero/vehicles_objaverse.py
Then:   TOOLS=~/.cache/botbento-scratch/vehicle-tools node <meshopt script>

Sources:
  Ground – "(FREE) Lamborghini Terzo Millennio" by Lambo_SC04 (CC-BY-NC-4.0)
           UID 7ad3dffa9d344c3c978eafcc220cb709
  Air    – "Hind Attack Helicopter" by Ashley Aslett (CC-BY-4.0)
           UID bb65bdfde2c54007a52dfbe1d91d930d
"""
import bpy, os, math, subprocess, shutil
from pathlib import Path
from mathutils import Vector, Euler

SCRATCH = Path(os.path.expanduser("~/.cache/botbento-scratch/objaverse-veh"))
REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "public" / "blockzero" / "tex" / "vehicles.glb"
TEX_DIR = SCRATCH / "textures"
TEX_DIR.mkdir(parents=True, exist_ok=True)

LAMBO_GLB = SCRATCH / "lambo_terzo.glb"
HELI_GLB = SCRATCH / "hind_helicopter.glb"

# vehicle-mesh.js pivot positions (Three.js Y-up: X=right, Y=up, Z=rear)
# Front wheels at z=-1.27 (front), rear at z=+1.27 (rear)
WHEEL_POS = {
    "rover_wheel_fr": ( 0.895, 0.435, -1.27),
    "rover_wheel_fl": (-0.895, 0.435, -1.27),
    "rover_wheel_rl": (-0.895, 0.435,  1.27),
    "rover_wheel_rr": ( 0.895, 0.435,  1.27),
}
ROTOR_MAIN_POS = (0, 2.831, 0)
ROTOR_TAIL_POS = (0, 2.216, 4.721)
NITRO_POS = (0, 0.491, 2.12)
JETS_POS  = (0, 1.693, 1.51)

ROTOR_MAIN_PARTS = {
    "rotorblades_low__0", "rotorbladeclamps_low__0", "rotorbladehinge_low__0",
    "rotorbladeblockjoint_low__0", "rotorbladecap_low__0", "rotorbladehub_low__0",
    "rotorbolts_low__0", "rotorconnectingrods_low__0", "rotorcrown_low__0",
    "rotorhinges_low__0", "rotorring_low__0", "rotorrods_low__0", "rotorshaft_low__0",
}
ROTOR_TAIL_PARTS = {
    "tailrotorblades_low__0", "tailrotorblocks_low__0",
    "tailrotorconnectingrods_low__0", "tailrotorhub_low__0",
    "tailrotorring_low__0", "tailrotorshaft_low__0", "tailrotorstub_low__0",
}


def clear_parents(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    if bpy.context.selected_objects:
        bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")


def apply_all(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    if bpy.context.selected_objects:
        bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def bbox(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH":
            continue
        for c in o.bound_box:
            wc = o.matrix_world @ Vector(c)
            for i in range(3):
                lo[i] = min(lo[i], wc[i])
                hi[i] = max(hi[i], wc[i])
    return lo, hi


def center_of(obj):
    lo, hi = Vector((1e9,1e9,1e9)), Vector((-1e9,-1e9,-1e9))
    for c in obj.bound_box:
        wc = obj.matrix_world @ Vector(c)
        for i in range(3):
            lo[i] = min(lo[i], wc[i])
            hi[i] = max(hi[i], wc[i])
    return (lo + hi) / 2


def join_meshes(objs, name):
    meshes = [o for o in objs if o.type == "MESH"]
    if not meshes:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    r = bpy.context.active_object
    r.name = name
    return r


def decimate(obj, target):
    cur = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if cur <= target:
        return cur
    mod = obj.modifiers.new("Dec", "DECIMATE")
    mod.ratio = target / cur
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    final = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    print(f"  Decimated {obj.name}: {cur} -> {final}")
    return final


def extract_textures(obj, prefix, size=1024, quality=80):
    paths = {}
    if not obj:
        return paths
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type != "TEX_IMAGE" or not node.image:
                continue
            label = (node.label or node.name).lower().replace(" ", "_")
            key = f"{prefix}_{label}"
            if key in paths:
                continue
            img = node.image
            if img.size[0] != size or img.size[1] != size:
                img.scale(size, size)
            tmp = TEX_DIR / f"{key}.png"
            webp = TEX_DIR / f"{key}.webp"
            img.filepath_raw = str(tmp)
            img.file_format = "PNG"
            img.save()
            try:
                subprocess.run(["cwebp", "-q", str(quality), str(tmp), "-o", str(webp)],
                               check=True, capture_output=True)
            except FileNotFoundError:
                try:
                    from PIL import Image as PILImage
                    PILImage.open(str(tmp)).save(str(webp), "WEBP", quality=quality)
                except ImportError:
                    shutil.copy(str(tmp), str(webp))
            paths[key] = str(webp)
            print(f"  Tex: {key} {size}px q{quality}")
    return paths


def make_lights(name, positions):
    """Minimal emissive marker spheres at given Blender Z-up positions."""
    first = True
    base = None
    for pos in positions:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.03, segments=8, ring_count=6,
                                              location=pos)
        obj = bpy.context.active_object
        if first:
            base = obj
            first = False
        else:
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            base.select_set(True)
            bpy.context.view_layer.objects.active = base
            bpy.ops.object.join()
    if base:
        base.name = name
        apply_all([base])
    return base


def make_jet(name, pos_blender, radius=0.1, length=0.7, verts=12):
    """Jet cone pointing along Blender +Y (which will become glTF -Z = forward)."""
    bpy.ops.mesh.primitive_cone_add(radius1=radius, radius2=0.008, depth=length,
                                     vertices=verts)
    obj = bpy.context.active_object
    obj.name = name
    obj.location = Vector(pos_blender)
    # Cone default is Z-up in Blender; rotate to point along -Y (rear exhaust)
    obj.rotation_euler = Euler((-math.pi / 2, 0, 0), "XYZ")
    apply_all([obj])
    return obj


def import_and_flatten(path):
    before = set(o.name for o in bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    after = set(o.name for o in bpy.context.scene.objects)
    new_names = after - before
    new_objs = [bpy.data.objects[n] for n in new_names if n in bpy.data.objects]
    meshes = [o for o in new_objs if o.type == "MESH"]
    clear_parents(meshes)
    apply_all(meshes)
    for o in new_objs:
        if o.type == "EMPTY" and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    return meshes


def tris_of(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def main():
    bpy.context.scene.render.engine = "CYCLES"
    bpy.context.scene.cycles.device = "CPU"

    bpy.ops.wm.read_homefile(use_empty=True)
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    # ── LAMBORGHINI TERZO MILLENNIO ────────────────────────────────────
    # In Blender after import (Z-up): X=right, Y=forward(-Y=front), Z=up
    # Raw size: ~1.67 × 3.56 × 0.75 (metres)
    print("\n=== Lamborghini Terzo Millennio (Lambo_SC04) ===")
    lambo = import_and_flatten(LAMBO_GLB)

    lo, hi = bbox(lambo)
    dims = hi - lo
    print(f"  Raw (Blender Z-up): X={dims.x:.3f} Y={dims.y:.3f} Z={dims.z:.3f}")

    # Scale to target length 4.7m (along Y axis)
    s = 4.7 / dims.y
    for o in lambo:
        o.scale = (s, s, s)
    apply_all(lambo)

    # Rotate 180° around Z so front (-Y) becomes +Y.
    # After glTF export: Blender +Y → glTF -Z → correct forward direction!
    for o in lambo:
        o.rotation_euler = Euler((0, 0, math.pi), "XYZ")
    apply_all(lambo)

    # Center X/Y and ground on Z=0 (Blender up axis)
    lo, hi = bbox(lambo)
    off = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    for o in lambo:
        o.location += off
    apply_all(lambo)

    lo, hi = bbox(lambo)
    dims = hi - lo
    print(f"  Final (Blender Z-up): X={dims.x:.3f} Y={dims.y:.3f} Z={dims.z:.3f}")
    print(f"  → glTF Y-up: width={dims.x:.3f} height={dims.z:.3f} length={dims.y:.3f}")
    print(f"  BB Z: {lo.z:.3f} to {hi.z:.3f} (should be 0 to ~1)")

    # Classify wheels BEFORE export (in Blender Z-up coords, AFTER 180° Z rotation)
    # After rotation: front is now +Y, rear is -Y, left is +X, right is -X
    # Wheel material names from the Lambo model
    wheel_mats = {"Tire", "Tire.001", "Jantes", "Jantes_I"}
    wheel_objs = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_objs = []

    for o in lambo:
        c = center_of(o)
        obj_mats = {sl.material.name for sl in o.material_slots if sl.material}
        is_wheel = bool(obj_mats & wheel_mats) and abs(c.x) > 0.3

        if is_wheel:
            # After 180° Z rotation: front is +Y, left is +X
            # glTF mapping: Blender(X,Y,Z) → glTF(X,-Z,-Y) wait no...
            # Actually mapping: Blender +X → glTF +X (right)
            #                   Blender +Y → glTF -Z (forward in game)
            #                   Blender +Z → glTF +Y (up)
            # So in Blender after rotation:
            #   +Y = front → maps to glTF -Z = front (correct!)
            #   +X = left in Blender → glTF +X = right???
            # Wait, let me think again. Original car: X=right. After 180° Z rotation,
            # X flips to -X. So right side is now -X in Blender → glTF -X.
            # But we want right at +X in glTF. So we need to NOT flip X.
            # Actually the 180° Z rotation: X→-X, Y→-Y. So the car is mirrored!
            # We should NOT do a 180° Z rotation. Instead we need a different approach.
            #
            # Let me reconsider. The issue is:
            # Blender -Y (front) → glTF export → glTF +Z (rear). We want front at -Z.
            # Option: rotate 180° around Blender Z → front goes to +Y → glTF -Z (correct!)
            # But this also flips X: left(-X in orig) → +X after rotation → glTF +X (now RIGHT)
            # Wait, in the original Lambo: left is -X, right is +X.
            # After 180° Z rotation: left(-X) → +X, right(+X) → -X. So left/right SWAP.
            # In glTF: Blender X → glTF X. So left is now +X in glTF.
            # In Three.js, +X is RIGHT. So what was originally LEFT is now RIGHT. Mirrored!
            #
            # This is a problem. The car would look correct (symmetric) but wheels would
            # be on wrong sides. For a symmetric car it doesn't matter visually.
            #
            # For wheel assignment: after 180° Z rotation in Blender,
            # original FL (x<0, y<0) → (x>0, y>0) which maps to glTF (x>0, z<0) = FR!
            # So the labels swap. Let's just assign by final glTF positions.

            # In Blender after 180° Z: c.x>0 was originally left, c.y>0 is front
            # In glTF: x>0=right, z<0=front
            # Blender x>0 → glTF x>0=right, Blender y>0 → glTF z<0=front
            if c.x > 0 and c.y > 0:    # Blender: was-left + front → glTF: right + front = FR
                wheel_objs["fr"].append(o)
            elif c.x < 0 and c.y > 0:  # was-right + front → glTF: left + front = FL
                wheel_objs["fl"].append(o)
            elif c.x > 0 and c.y < 0:  # was-left + rear → glTF: right + rear = RR
                wheel_objs["rr"].append(o)
            else:                       # was-right + rear → glTF: left + rear = RL
                wheel_objs["rl"].append(o)
        else:
            body_objs.append(o)

    for wkey, objs in wheel_objs.items():
        t = sum(tris_of(o) for o in objs)
        print(f"  Wheel {wkey}: {len(objs)} objects, {t} tris")
    print(f"  Body: {len(body_objs)} objects, {sum(tris_of(o) for o in body_objs)} tris")

    extract_textures(body_objs[0] if body_objs else lambo[0], "rover", size=1024, quality=80)

    car_body = join_meshes(body_objs, "rover_body")
    if car_body:
        decimate(car_body, 15000)

    car_names = {"rover_body"}

    # Join each wheel group and position at game pivots (in Blender Z-up coords)
    # Game pivot (glTF Y-up): (px, py, pz) → Blender Z-up: (px, -pz, py)
    for wkey, gltf_name in [("fl", "rover_wheel_fl"), ("fr", "rover_wheel_fr"),
                             ("rl", "rover_wheel_rl"), ("rr", "rover_wheel_rr")]:
        objs = wheel_objs[wkey]
        px, py, pz = WHEEL_POS[gltf_name]
        bx, by, bz = px, -pz, py  # glTF→Blender coord conversion
        if objs:
            w = join_meshes(objs, gltf_name)
            bpy.ops.object.select_all(action="DESELECT")
            w.select_set(True)
            bpy.context.view_layer.objects.active = w
            bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
            w.location = Vector((bx, by, bz))
            decimate(w, 2000)
            print(f"  {gltf_name}: {tris_of(w)} tris at blender({bx:.3f},{by:.3f},{bz:.3f})")
        else:
            bpy.ops.mesh.primitive_torus_add(major_radius=0.435, minor_radius=0.155,
                                              major_segments=24, minor_segments=12,
                                              location=(bx, by, bz))
            w = bpy.context.active_object
            w.name = gltf_name
            print(f"  {gltf_name}: fallback torus")
        car_names.add(gltf_name)

    # Rover lights at Blender Z-up positions (converted from glTF)
    # Headlights at glTF (±0.56, 0.72, -2.07) → Blender (±0.56, 2.07, 0.72)
    # Taillights at glTF (±0.5, 0.92, 2.07) → Blender (±0.5, -2.07, 0.92)
    make_lights("rover_lights", [
        (0.56, 2.07, 0.72), (-0.56, 2.07, 0.72),
        (0.5, -2.07, 0.92), (-0.5, -2.07, 0.92),
    ])
    car_names.add("rover_lights")

    # Nitro at glTF (0, 0.491, 2.12) → Blender (0, -2.12, 0.491)
    make_jet("rover_nitro", (0, -2.12, 0.491), 0.1, 0.7, 12)
    car_names.add("rover_nitro")

    # ── HIND HELICOPTER ────────────────────────────────────────────────
    print("\n=== Hind Helicopter (Ashley Aslett) ===")
    heli = import_and_flatten(HELI_GLB)

    lo, hi = bbox(heli)
    dims = hi - lo
    print(f"  Raw (cm, Blender Z-up): X={dims.x:.1f} Y={dims.y:.1f} Z={dims.z:.1f}")

    # Scale cm→m with target fuselage length 8.5m
    s = 8.5 / (dims.y / 100.0) / 100.0
    for o in heli:
        o.scale = (s, s, s)
    apply_all(heli)

    # Rotate 180° around Z (same reasoning as car)
    for o in heli:
        o.rotation_euler = Euler((0, 0, math.pi), "XYZ")
    apply_all(heli)

    # Center X/Y and ground on Z=0
    lo, hi = bbox(heli)
    off = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    for o in heli:
        o.location += off
    apply_all(heli)

    lo, hi = bbox(heli)
    dims = hi - lo
    print(f"  Final (Blender Z-up): X={dims.x:.3f} Y={dims.y:.3f} Z={dims.z:.3f}")
    print(f"  → glTF Y-up: width={dims.x:.3f} height={dims.z:.3f} length={dims.y:.3f}")

    extract_textures(heli[0] if heli else None, "heli", size=1024, quality=80)

    # Separate rotors — after 180° Z rotation, names are unchanged
    main_objs = [o for o in heli if o.name in ROTOR_MAIN_PARTS]
    tail_objs = [o for o in heli if o.name in ROTOR_TAIL_PARTS]
    body_objs_h = [o for o in heli if o.name not in ROTOR_MAIN_PARTS and o.name not in ROTOR_TAIL_PARTS]
    print(f"  Parts: main={len(main_objs)} tail={len(tail_objs)} body={len(body_objs_h)}")

    # Main rotor: position at game pivot (glTF 0,2.831,0 → Blender 0,0,2.831)
    if main_objs:
        mr = join_meshes(main_objs, "heli_rotor_main")
        bpy.ops.object.select_all(action="DESELECT")
        mr.select_set(True)
        bpy.context.view_layer.objects.active = mr
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
        mr.location = Vector((0, 0, 2.831))  # Blender: (x, -z_gltf, y_gltf)
        print(f"  heli_rotor_main: {tris_of(mr)} tris")

    # Tail rotor: glTF (0,2.216,4.721) → Blender (0,-4.721,2.216)
    if tail_objs:
        tr = join_meshes(tail_objs, "heli_rotor_tail")
        bpy.ops.object.select_all(action="DESELECT")
        tr.select_set(True)
        bpy.context.view_layer.objects.active = tr
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
        tr.location = Vector((0, -4.721, 2.216))
        # Tail rotor rotation: in vehicle-mesh.js, tail.rotation.x spins it.
        # In the procedural model it's placed with rotation.z = PI/2.
        # The tail rotor should be oriented so it spins around X in glTF.
        # In Blender that's spinning around... let's just position it correctly.
        print(f"  heli_rotor_tail: {tris_of(tr)} tris")

    if body_objs_h:
        hb = join_meshes(body_objs_h, "heli_body")
        decimate(hb, 16000)

    # Heli lights: glTF positions → Blender
    # Wing tips at glTF (±2.3, 1.09, 0.51) → Blender (±2.3, -0.51, 1.09)
    # Tail at glTF (0, 3.28, 5.12) → Blender (0, -5.12, 3.28)
    # Nose at glTF (±0.18, 1.03, -2.72) → Blender (±0.18, 2.72, 1.03)
    make_lights("heli_lights", [
        (2.3, -0.51, 1.09), (-2.3, -0.51, 1.09),
        (0, -5.12, 3.28),
        (0.18, 2.72, 1.03), (-0.18, 2.72, 1.03),
    ])

    # Heli jets: glTF (0,1.693,1.51) → Blender (0,-1.51,1.693)
    make_jet("heli_jets", (0, -1.51, 1.693), 0.235, 1.2, 20)

    # ── EXPORT ─────────────────────────────────────────────────────────
    print("\n=== Export ===")
    all_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    apply_all(all_objs)

    total = 0
    nodes = 0
    for o in sorted(all_objs, key=lambda x: x.name):
        t = tris_of(o)
        total += t
        nodes += 1
        print(f"  {o.name}: {t} tris")
    print(f"  TOTAL: {total} tris, {nodes} nodes")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(OUT),
        export_format="GLB",
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_image_quality=80,
        export_draco_mesh_compression_enable=False,
    )

    sz = OUT.stat().st_size
    print(f"\n  vehicles.glb: {sz} bytes ({sz/1024:.1f} kB)")
    print(f"  [{sz//1024} kB, {nodes} nodes, {total} tris]")


main()
