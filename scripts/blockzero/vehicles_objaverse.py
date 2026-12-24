"""Wave 22A – Import real artist-sculpted Objaverse vehicles into Block Zero's
vehicles.glb with the same node names and pivot contracts as vehicles_mesh.mjs.

Usage (CPU-only, no GPU):
  blender -b -t 8 --python scripts/blockzero/vehicles_objaverse.py
Then run:
  TOOLS=$HOME/.cache/botbento-scratch/vehicle-tools node scripts/blockzero/vehicles_objaverse_compress.mjs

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

# Hind helicopter rotor part names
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

# Lambo wheel object centres (from inspection):
# FL: center ~(-0.76, -1.04, 0.26) — objects at x<-0.4, y<-0.5
# FR: center ~( 0.76, -1.04, 0.26) — objects at x> 0.4, y<-0.5
# RL: center ~(-0.77,  1.04, 0.28) — objects at x<-0.4, y> 0.5
# RR: center ~( 0.78,  1.04, 0.28) — objects at x> 0.4, y> 0.5
LAMBO_WHEEL_REGIONS = {
    "fl": {"x": (-1.2, -0.4), "y": (-1.6, -0.5), "z": (-0.1, 0.65)},
    "fr": {"x": ( 0.4,  1.2), "y": (-1.6, -0.5), "z": (-0.1, 0.65)},
    "rl": {"x": (-1.2, -0.4), "y": ( 0.5,  1.6), "z": (-0.1, 0.65)},
    "rr": {"x": ( 0.4,  1.2), "y": ( 0.5,  1.6), "z": (-0.1, 0.65)},
}


def clear_parents(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    if bpy.context.selected_objects:
        bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")


def apply_transforms(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    if bpy.context.selected_objects:
        bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def world_bbox(objs):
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


def world_center(obj):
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
        apply_transforms([base])
    return base


def make_jet(name, pos, radius=0.1, length=0.7, verts=12):
    bpy.ops.mesh.primitive_cone_add(radius1=radius, radius2=0.008, depth=length,
                                     vertices=verts)
    obj = bpy.context.active_object
    obj.name = name
    obj.location = Vector(pos)
    obj.rotation_euler = Euler((math.pi / 2, 0, 0), "XYZ")
    apply_transforms([obj])
    return obj


def import_and_flatten(path):
    """Import GLB, flatten hierarchy, return new mesh objects."""
    before = set(o.name for o in bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    after = set(o.name for o in bpy.context.scene.objects)
    new_names = after - before
    new_objs = [bpy.data.objects[n] for n in new_names if n in bpy.data.objects]
    meshes = [o for o in new_objs if o.type == "MESH"]
    clear_parents(meshes)
    apply_transforms(meshes)
    for o in new_objs:
        if o.type == "EMPTY" and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    return meshes


def main():
    bpy.context.scene.render.engine = "CYCLES"
    bpy.context.scene.cycles.device = "CPU"

    bpy.ops.wm.read_homefile(use_empty=True)
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    # ── LAMBORGHINI TERZO MILLENNIO ────────────────────────────────────
    print("\n=== Lamborghini Terzo Millennio (Lambo_SC04) ===")
    lambo_meshes = import_and_flatten(LAMBO_GLB)

    lo, hi = world_bbox(lambo_meshes)
    dims = hi - lo
    print(f"  Raw dims (m): {dims.x:.3f} x {dims.y:.3f} x {dims.z:.3f}")

    # Model is already in metres, Y-forward, Z-up (~1.7×3.6×2.0)
    # Scale length from ~3.6m to ~4.7m (real Lambo length)
    target_len = 4.7
    s = target_len / dims.y
    for o in lambo_meshes:
        o.scale = (s, s, s)
    apply_transforms(lambo_meshes)

    # CLASSIFY WHEELS BEFORE ROTATION (in original Blender coords: Y-forward, Z-up)
    # Wheels are at: FL (x<0, y≈-1.04*s), FR (x>0, y≈-1.04*s),
    #                RL (x<0, y≈ 1.04*s), RR (x>0, y≈ 1.04*s)
    # With z < 0.5*s (below body center)
    wheel_mat_names = {"Tire", "Tire.001", "Jantes", "Jantes_I"}
    wheel_objs = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_objs = []

    for o in lambo_meshes:
        center = world_center(o)
        obj_mats = {sl.material.name for sl in o.material_slots if sl.material}
        is_wheel = bool(obj_mats & wheel_mat_names)

        if is_wheel and abs(center.x) > 0.3 * s:
            # Assign by quadrant (Y-forward in original coords)
            if center.x < 0 and center.y < 0:
                wheel_objs["fl"].append(o)
            elif center.x > 0 and center.y < 0:
                wheel_objs["fr"].append(o)
            elif center.x < 0 and center.y > 0:
                wheel_objs["rl"].append(o)
            else:
                wheel_objs["rr"].append(o)
        elif is_wheel and abs(center.x) < 0.3 * s:
            # Tire meshes centered at x≈0 span both sides — split by Y
            # These are shared tire meshes; just add to body since wheels will
            # be instanced from rover_wheel_fr anyway
            body_objs.append(o)
        else:
            body_objs.append(o)

    # Rotate Z-up -> Y-up for glTF (-90° around X)
    all_lambo = []
    for objs in wheel_objs.values():
        all_lambo.extend(objs)
    all_lambo.extend(body_objs)
    for o in all_lambo:
        o.rotation_euler = Euler((-math.pi / 2, 0, 0), "XYZ")
    apply_transforms(all_lambo)

    # Center and ground
    lo, hi = world_bbox(all_lambo)
    off = Vector((-(lo.x + hi.x) / 2, -lo.y, -(lo.z + hi.z) / 2))
    for o in all_lambo:
        o.location += off
    apply_transforms(all_lambo)

    lo, hi = world_bbox(all_lambo)
    dims = hi - lo
    print(f"  Final dims (m): {dims.x:.3f} x {dims.y:.3f} x {dims.z:.3f}")

    for wkey, objs in wheel_objs.items():
        t = sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in objs)
        print(f"  Wheel {wkey}: {len(objs)} objects, {t} tris")
    body_tris = sum(sum(len(p.vertices)-2 for p in o.data.polygons) for o in body_objs)
    print(f"  Body: {len(body_objs)} objects, {body_tris} tris")

    # Extract textures from body
    if body_objs:
        extract_textures(body_objs[0], "rover", size=1024, quality=80)

    # Join and name body
    car_body = join_meshes(body_objs, "rover_body")
    if car_body:
        decimate(car_body, 15000)

    car_names = {"rover_body"}

    # Join each wheel group
    for wkey, suffix in [("fl", "rover_wheel_fl"), ("fr", "rover_wheel_fr"),
                          ("rl", "rover_wheel_rl"), ("rr", "rover_wheel_rr")]:
        objs = wheel_objs[wkey]
        if objs:
            w = join_meshes(objs, suffix)
            bpy.ops.object.select_all(action="DESELECT")
            w.select_set(True)
            bpy.context.view_layer.objects.active = w
            bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
            px, py, pz = WHEEL_POS[suffix]
            w.location = Vector((px, py, pz))
            decimate(w, 2000)
            t = sum(len(p.vertices) - 2 for p in w.data.polygons)
            print(f"  {suffix}: {t} tris at ({px},{py},{pz})")
        else:
            # Fallback torus wheel
            bpy.ops.mesh.primitive_torus_add(major_radius=0.435, minor_radius=0.155,
                                              major_segments=24, minor_segments=12,
                                              location=WHEEL_POS[suffix])
            w = bpy.context.active_object
            w.name = suffix
            if "l" in suffix[-2:]:
                w.rotation_euler = Euler((0, math.pi, 0), "XYZ")
                apply_transforms([w])
            print(f"  {suffix}: fallback torus")
        car_names.add(suffix)

    # Rover lights
    make_lights("rover_lights", [
        (0.56, 0.72, -2.07), (-0.56, 0.72, -2.07),
        (0.5, 0.92, 2.07), (-0.5, 0.92, 2.07),
    ])
    car_names.add("rover_lights")

    # Nitro
    make_jet("rover_nitro", NITRO_POS, 0.1, 0.7, 12)
    car_names.add("rover_nitro")

    # ── HIND HELICOPTER ────────────────────────────────────────────────
    print("\n=== Hind Helicopter (Ashley Aslett) ===")
    heli_meshes = import_and_flatten(HELI_GLB)

    lo, hi = world_bbox(heli_meshes)
    dims = hi - lo
    print(f"  Raw dims (cm): {dims.x:.1f} x {dims.y:.1f} x {dims.z:.1f}")

    s = 8.5 / (dims.y / 100.0) / 100.0
    for o in heli_meshes:
        o.scale = (s, s, s)
    apply_transforms(heli_meshes)

    for o in heli_meshes:
        o.rotation_euler = Euler((-math.pi / 2, 0, 0), "XYZ")
    apply_transforms(heli_meshes)

    lo, hi = world_bbox(heli_meshes)
    off = Vector((-(lo.x + hi.x) / 2, -lo.y, -(lo.z + hi.z) / 2))
    for o in heli_meshes:
        o.location += off
    apply_transforms(heli_meshes)

    lo, hi = world_bbox(heli_meshes)
    dims = hi - lo
    print(f"  Final dims (m): {dims.x:.3f} x {dims.y:.3f} x {dims.z:.3f}")

    extract_textures(heli_meshes[0] if heli_meshes else None, "heli", size=1024, quality=80)

    main_objs = [o for o in heli_meshes if o.name in ROTOR_MAIN_PARTS]
    tail_objs = [o for o in heli_meshes if o.name in ROTOR_TAIL_PARTS]
    body_objs = [o for o in heli_meshes
                 if o.name not in ROTOR_MAIN_PARTS and o.name not in ROTOR_TAIL_PARTS]
    print(f"  Parts: main rotor={len(main_objs)}, tail={len(tail_objs)}, body={len(body_objs)}")

    if main_objs:
        mr = join_meshes(main_objs, "heli_rotor_main")
        bpy.ops.object.select_all(action="DESELECT")
        mr.select_set(True)
        bpy.context.view_layer.objects.active = mr
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
        mr.location = Vector(ROTOR_MAIN_POS)
        t = sum(len(p.vertices) - 2 for p in mr.data.polygons)
        print(f"  heli_rotor_main: {t} tris")

    if tail_objs:
        tr = join_meshes(tail_objs, "heli_rotor_tail")
        bpy.ops.object.select_all(action="DESELECT")
        tr.select_set(True)
        bpy.context.view_layer.objects.active = tr
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
        tr.location = Vector(ROTOR_TAIL_POS)
        tr.rotation_euler = Euler((0, 0, math.pi / 2), "XYZ")
        apply_transforms([tr])
        t = sum(len(p.vertices) - 2 for p in tr.data.polygons)
        print(f"  heli_rotor_tail: {t} tris")

    if body_objs:
        hb = join_meshes(body_objs, "heli_body")
        decimate(hb, 16000)

    make_lights("heli_lights", [
        (2.3, 1.09, 0.51), (-2.3, 1.09, 0.51),
        (0, 3.28, 5.12),
        (0.18, 1.03, -2.72), (-0.18, 1.03, -2.72),
    ])

    make_jet("heli_jets", JETS_POS, 0.235, 1.2, 20)

    # ── EXPORT ─────────────────────────────────────────────────────────
    print("\n=== Export ===")
    all_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    apply_transforms(all_objs)

    total = 0
    nodes = 0
    for o in sorted(all_objs, key=lambda x: x.name):
        t = sum(len(p.vertices) - 2 for p in o.data.polygons)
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
