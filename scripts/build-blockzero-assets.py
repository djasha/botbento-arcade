#!/usr/bin/env python3
"""Block Zero asset pipeline.

  blender -b -P scripts/build-blockzero-assets.py -- <map|weapons|operator|motion|outskirts> --source DIR [--samples N] [--reuse]

For operators, DIR holds Rocketbox av/ and the hands/ build intermediates.
See rocketbox_mesh.py for Python dependencies. Other targets use CC0 downloads (poly/, tex/, hdri/, font/,
guns/, m2m/). Every step writes into public/blockzero/ and finishes with
gltf-transform (Meshopt). Work files go to DIR/../build."""
import argparse, os, shutil, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")); PUBLIC = ROOT + "/public/blockzero"
sys.path.insert(0, ROOT + "/scripts/blockzero")


def pack(raw, target):
    """Reorder and Meshopt-compress a GLB written by glb.py, which already quantised and welded it."""
    tmp = raw.replace(".glb", "_m.glb"); subprocess.run(["gltf-transform", "meshopt", raw, tmp, "--level", "high", "--quantize-position", "16", "--quantize-texcoord", "16", "--quantize-normal", "8"], check=True, stdout=subprocess.DEVNULL)
    shutil.move(tmp, target); print("WROTE", os.path.relpath(target, ROOT), round(os.path.getsize(target) / 1024), "KB")


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser(); p.add_argument("what", choices=["map", "weapons", "operator", "motion", "outskirts"]); p.add_argument("--source", required=True); p.add_argument("--samples", type=int, default=256); p.add_argument("--reuse", action="store_true"); p.add_argument("--only")
    a = p.parse_args(argv); work = os.path.abspath(a.source) + "/../build/" + a.what; os.makedirs(work, exist_ok=True)
    if a.what == "map":
        import world
        out = PUBLIC + "/maps/testsite"; world.build(a.source, out, work, a.samples, a.reuse); pack(work + "/world_raw.glb", out + "/world.glb")
    elif a.what == "outskirts":
        import outskirts
        outskirts.build(a.source, PUBLIC + "/tex", work, pack)
    elif a.what == "weapons":
        import weapons
        weapons.build(a.source, PUBLIC + "/weapons", work, pack, a.only)
    elif a.what == "motion":
        import operator_mesh
        operator_mesh.build(a.source, PUBLIC + "/weapons", work, pack)
    else:
        import rocketbox_mesh
        rocketbox_mesh.build(a.source, PUBLIC + "/weapons", work, pack, a.reuse)


main()
