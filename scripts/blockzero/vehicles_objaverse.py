"""Wave 22A – Import real artist-sculpted Objaverse vehicles into Block Zero's
vehicles.glb.

Coordinate contract (Three.js / glTF Y-up):
  X = right,  Y = up,  -Z = forward
  Blender glTF exporter auto-converts: Blender(X,Y,Z) → glTF(X, Z, -Y)

Node contract (from vehicle-mesh.js streamed()):
  rover_body        — body in world space, translation (0,0,0)
  rover_wheel_fr    — wheel mesh centred on hub, translation at hub world pos
  rover_wheel_fl/rl/rr — same, InstancedMesh uses rover_wheel_fr geometry
  rover_lights      — emissive markers at (0,0,0)
  rover_nitro       — jet cone, translation (0, 0.491, 2.12) = rear
  heli_body         — fuselage in world space, translation (0,0,0)
  heli_rotor_main   — rotor centred on hub, translation (0, 2.831, 0)
  heli_rotor_tail   — tail rotor centred on hub, translation (0, 2.216, 4.721)
  heli_lights       — emissive markers at (0,0,0)
  heli_jets         — jet cone, translation (0, 1.693, 1.51)

Usage:  blender -b -t 8 --python scripts/blockzero/vehicles_objaverse.py

Sources:
  Ground – "(FREE) Lamborghini Terzo Millennio" by Lambo_SC04 (CC-BY-NC-4.0)
  Air    – "Hind Attack Helicopter" by Ashley Aslett (CC-BY-4.0)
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
    cur = tris_of(obj)
    if cur <= target:
        return cur
    mod = obj.modifiers.new("Dec", "DECIMATE")
    mod.ratio = target / cur
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)
    final = tris_of(obj)
    print(f"  Decimated {obj.name}: {cur} -> {final}")
    return final


def tris_of(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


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


def make_lights(name, positions_blender):
    """Small spheres at given Blender Z-up positions."""
    first = True
    base = None
    for pos in positions_blender:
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
    """Jet cone pointing along Blender -Y (which becomes glTF +Z = rear)."""
    bpy.ops.mesh.primitive_cone_add(radius1=radius, radius2=0.008, depth=length,
                                     vertices=verts)
    obj = bpy.context.active_object
    obj.name = name
    obj.location = Vector(pos_blender)
    obj.rotation_euler = Euler((math.pi / 2, 0, 0), "XYZ")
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


def gltf_to_blender(x, y, z):
    """Convert glTF Y-up coords to Blender Z-up coords.
    glTF(X,Y,Z) → Blender(X, -Z, Y)"""
    return (x, -z, y)


def rotate_verts_z180(objs):
    """Rotate all vertex positions 180° around Z axis directly in mesh data.
    bpy.ops.object.transform_apply sometimes silently fails on imported GLB meshes,
    so we transform vertices manually."""
    from mathutils import Matrix
    mat = Matrix.Rotation(math.pi, 4, "Z")
    for o in objs:
        if o.type != "MESH":
            continue
        for v in o.data.vertices:
            v.co = mat @ v.co
        o.data.update()


def main():
    bpy.context.scene.render.engine = "CYCLES"
    bpy.context.scene.cycles.device = "CPU"

    bpy.ops.wm.read_homefile(use_empty=True)
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    # ── LAMBORGHINI TERZO MILLENNIO ────────────────────────────────────
    # After glTF import into Blender: Blender auto-converts Y-up → Z-up
    # So in Blender: X=right, Y=rear (Blender -Y=forward), Z=up
    # The Lambo's nose is at Blender -Y (front), tail at Blender +Y (rear)
    #
    # In glTF/Three.js we need: -Z = forward
    # Blender exporter maps: Blender Y → glTF -Z
    # So Blender +Y (rear) → glTF -Z (which would be forward — WRONG!)
    # We need: Blender +Y → glTF -Z to be REAR
    # Actually: Blender -Y (front) → glTF +Z → that's rear in Three.js!
    # So we must rotate the car 180° around Z to flip it.
    #
    # After 180° Z rotation: front is now +Y → glTF -Z → correct forward!
    # But 180° Z also flips X: left↔right. For symmetric car this is fine.

    print("\n=== Lamborghini Terzo Millennio (Lambo_SC04) ===")
    lambo = import_and_flatten(LAMBO_GLB)

    lo, hi = bbox(lambo)
    dims = hi - lo
    print(f"  Raw (Blender Z-up): X={dims.x:.3f} Y={dims.y:.3f} Z={dims.z:.3f}")

    # The game's wheelbase: front z=-1.27, rear z=+1.27 → wheelbase 2.54m
    # The game's track: ±0.895 → track 1.79m
    # The game's total rover length is about 4.3m (body extends ~0.1m beyond wheels)
    # We need the Lambo's wheelbase to match 2.54m in Blender Y axis (before rotation)
    # Lambo raw: front wheels at y≈-1.04, rear at y≈+1.04 → wheelbase ≈ 2.08m
    # Scale = 2.54 / 2.08 = 1.221
    target_wheelbase = 2.54
    raw_wheelbase = 2.08  # measured from inspection
    s = target_wheelbase / raw_wheelbase
    for o in lambo:
        o.scale = (s, s, s)
    apply_all(lambo)

    lo, hi = bbox(lambo)
    dims = hi - lo
    print(f"  Scaled: X={dims.x:.3f} Y={dims.y:.3f} Z={dims.z:.3f}")

    # CLASSIFY WHEELS BEFORE ROTATION (in Blender coords: X=right, -Y=front, Z=up)
    # Lambo wheel hub positions after scaling:
    #   FL: x≈-0.93, y≈-1.27, z≈0.31 (front-left)
    #   FR: x≈+0.93, y≈-1.27, z≈0.31 (front-right)
    #   RL: x≈-0.94, y≈+1.27, z≈0.33 (rear-left)
    #   RR: x≈+0.94, y≈+1.27, z≈0.33 (rear-right)
    wheel_mats = {"Tire", "Tire.001", "Jantes", "Jantes_I"}
    wheel_objs = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_objs = []

    for o in lambo:
        c = center_of(o)
        obj_mats = {sl.material.name for sl in o.material_slots if sl.material}
        # Wheel: has wheel material, is at a lateral extreme (|x|>0.3), AND at a
        # front/rear axle position (|y|>0.8). Objects at |y|<0.8 or |x|<0.3
        # (like centered tires or interior parts) stay in the body.
        is_wheel = bool(obj_mats & wheel_mats) and abs(c.x) > 0.3 and abs(c.y) > 0.8

        if is_wheel:
            if c.x < 0 and c.y < 0:
                wheel_objs["fl"].append(o)
            elif c.x > 0 and c.y < 0:
                wheel_objs["fr"].append(o)
            elif c.x < 0 and c.y > 0:
                wheel_objs["rl"].append(o)
            else:
                wheel_objs["rr"].append(o)
        else:
            body_objs.append(o)

    for wkey, objs in wheel_objs.items():
        t = sum(tris_of(o) for o in objs)
        print(f"  Wheel {wkey}: {len(objs)} objects, {t} tris")
    print(f"  Body: {len(body_objs)} objects, {sum(tris_of(o) for o in body_objs)} tris")

    # Rotate everything 180° around Z (flip front/rear)
    all_lambo = body_objs[:]
    for objs in wheel_objs.values():
        all_lambo.extend(objs)
    rotate_verts_z180(all_lambo)

    # Center X/Y and ground Z=0
    lo, hi = bbox(all_lambo)
    off = Vector((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z))
    for o in all_lambo:
        o.location += off
    apply_all(all_lambo)

    lo, hi = bbox(all_lambo)
    dims = hi - lo
    print(f"  Final (Blender Z-up): X={dims.x:.3f} Y={dims.y:.3f} Z={dims.z:.3f}")

    # After 180° Z rotation + recentering, the Blender coords are:
    # Front at +Y (was -Y), rear at -Y (was +Y), left at -X (was +X), right at +X (was -X)
    # After glTF export: Blender(X,Y,Z) → glTF(X, Z, -Y)
    # So: Blender +Y (front) → glTF -Z → correct Three.js forward!
    # And: Blender -Y (rear) → glTF +Z → correct Three.js rear!
    # Also: 180° Z flipped left/right, so original left(-X)→+X→glTF+X=right
    # This means FL→FR, FR→FL etc. We need to swap our wheel labels:
    # After rotation: what was FL (orig x<0,y<0) is now at (x>0,y>0)
    # In glTF this becomes x>0, z<0 which is FR. So "fl" label should be "fr" in final.
    # Let's just re-detect wheel positions after rotation.

    # Re-classify wheels by their actual Blender position after rotation
    # In Blender after rotation: +Y=front→glTF -Z=front, +X=right→glTF +X=right
    # So: FR in glTF = x>0, z<0 (front) = Blender x>0, y>0 (front)
    #     FL in glTF = x<0, z<0 (front) = Blender x<0, y>0 (front)
    #     RR in glTF = x>0, z>0 (rear) = Blender x>0, y<0 (rear)
    #     RL in glTF = x<0, z>0 (rear) = Blender x<0, y<0 (rear)
    final_wheels = {"fl": [], "fr": [], "rl": [], "rr": []}
    for key, objs in wheel_objs.items():
        for o in objs:
            c = center_of(o)
            if c.x > 0 and c.y > 0:
                final_wheels["fr"].append(o)
            elif c.x < 0 and c.y > 0:
                final_wheels["fl"].append(o)
            elif c.x > 0 and c.y < 0:
                final_wheels["rr"].append(o)
            else:
                final_wheels["rl"].append(o)

    for wkey, objs in final_wheels.items():
        t = sum(tris_of(o) for o in objs)
        print(f"  Final wheel {wkey}: {len(objs)} objects, {t} tris")

    # Extract textures from body
    extract_textures(body_objs[0] if body_objs else all_lambo[0], "rover", size=1024, quality=80)

    # Join body
    car_body = join_meshes(body_objs, "rover_body")
    if car_body:
        decimate(car_body, 15000)
    car_names = {"rover_body"}

    # Join each wheel group and set origin to geometry centre
    # The node translation should be the hub centre in Blender coords.
    # In glTF: FR at (0.895, 0.435, -1.27) → Blender: (0.895, 1.27, 0.435)
    gltf_wheel_pos = {
        "rover_wheel_fr": ( 0.895, 0.435, -1.27),
        "rover_wheel_fl": (-0.895, 0.435, -1.27),
        "rover_wheel_rl": (-0.895, 0.435,  1.27),
        "rover_wheel_rr": ( 0.895, 0.435,  1.27),
    }
    for wkey, gltf_name in [("fl","rover_wheel_fl"),("fr","rover_wheel_fr"),
                             ("rl","rover_wheel_rl"),("rr","rover_wheel_rr")]:
        objs = final_wheels[wkey]
        gx, gy, gz = gltf_wheel_pos[gltf_name]
        bx, by, bz = gltf_to_blender(gx, gy, gz)
        if objs:
            w = join_meshes(objs, gltf_name)
            bpy.ops.object.select_all(action="DESELECT")
            w.select_set(True)
            bpy.context.view_layer.objects.active = w
            bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
            # Don't move the wheel - let it stay at its natural position.
            # The node translation will be set by the exporter from the object's location.
            # Actually we need the wheel geometry centred at the hub and the node
            # translation at the hub world position.
            # Set origin to bounds centre (hub), then position stays correct.
            decimate(w, 2000)
            c = center_of(w)
            print(f"  {gltf_name}: {tris_of(w)} tris, centre=({c.x:.3f},{c.y:.3f},{c.z:.3f})")
        else:
            bpy.ops.mesh.primitive_torus_add(major_radius=0.435, minor_radius=0.155,
                                              major_segments=24, minor_segments=12,
                                              location=(bx, by, bz))
            w = bpy.context.active_object
            w.name = gltf_name
            print(f"  {gltf_name}: fallback torus at ({bx:.3f},{by:.3f},{bz:.3f})")
        car_names.add(gltf_name)

    # Lights at Blender coords (converted from glTF)
    make_lights("rover_lights", [
        gltf_to_blender(0.56, 0.72, -2.07), gltf_to_blender(-0.56, 0.72, -2.07),
        gltf_to_blender(0.5, 0.92, 2.07), gltf_to_blender(-0.5, 0.92, 2.07),
    ])
    car_names.add("rover_lights")

    # Nitro: glTF (0, 0.491, 2.12) → Blender
    make_jet("rover_nitro", gltf_to_blender(0, 0.491, 2.12), 0.1, 0.7, 12)
    car_names.add("rover_nitro")

    # ── HIND HELICOPTER ────────────────────────────────────────────────
    print("\n=== Hind Helicopter (Ashley Aslett) ===")
    heli = import_and_flatten(HELI_GLB)

    lo, hi = bbox(heli)
    dims = hi - lo
    print(f"  Raw (cm, Blender Z-up): X={dims.x:.1f} Y={dims.y:.1f} Z={dims.z:.1f}")

    # Scale to target total length ~8.5m (Y axis in Blender = length)
    s = 8.5 / (dims.y / 100.0) / 100.0
    for o in heli:
        o.scale = (s, s, s)
    apply_all(heli)

    # Rotate 180° around Z (same as car)
    rotate_verts_z180(heli)

    # Centre and ground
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

    # Separate rotors
    main_objs = [o for o in heli if o.name in ROTOR_MAIN_PARTS]
    tail_objs = [o for o in heli if o.name in ROTOR_TAIL_PARTS]
    body_objs_h = [o for o in heli
                   if o.name not in ROTOR_MAIN_PARTS and o.name not in ROTOR_TAIL_PARTS]
    print(f"  Parts: main={len(main_objs)} tail={len(tail_objs)} body={len(body_objs_h)}")

    # Main rotor
    if main_objs:
        mr = join_meshes(main_objs, "heli_rotor_main")
        bpy.ops.object.select_all(action="DESELECT")
        mr.select_set(True)
        bpy.context.view_layer.objects.active = mr
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
        c = center_of(mr)
        print(f"  heli_rotor_main: {tris_of(mr)} tris, centre=({c.x:.3f},{c.y:.3f},{c.z:.3f})")

    # Tail rotor
    if tail_objs:
        tr = join_meshes(tail_objs, "heli_rotor_tail")
        bpy.ops.object.select_all(action="DESELECT")
        tr.select_set(True)
        bpy.context.view_layer.objects.active = tr
        bpy.ops.object.origin_set(type="ORIGIN_GEOMETRY", center="BOUNDS")
        c = center_of(tr)
        print(f"  heli_rotor_tail: {tris_of(tr)} tris, centre=({c.x:.3f},{c.y:.3f},{c.z:.3f})")

    # Body
    if body_objs_h:
        hb = join_meshes(body_objs_h, "heli_body")
        decimate(hb, 16000)

    # Lights
    make_lights("heli_lights", [
        gltf_to_blender(2.3, 1.09, 0.51), gltf_to_blender(-2.3, 1.09, 0.51),
        gltf_to_blender(0, 3.28, 5.12),
        gltf_to_blender(0.18, 1.03, -2.72), gltf_to_blender(-0.18, 1.03, -2.72),
    ])

    # Jets
    make_jet("heli_jets", gltf_to_blender(0, 1.693, 1.51), 0.235, 1.2, 20)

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
        c = center_of(o)
        print(f"  {o.name}: {t} tris at blender({c.x:.3f},{c.y:.3f},{c.z:.3f})")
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
