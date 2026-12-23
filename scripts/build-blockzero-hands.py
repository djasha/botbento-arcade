#!/usr/bin/env python3
"""First-person hands: anatomy, glove, textures and a solved grip for every gun.

  python scripts/build-blockzero-hands.py --source MAKEHUMAN --work DIR [--only grips]

MAKEHUMAN holds base.obj, default.mhskel and default_weights.mhw from MakeHuman's
CC0 data. Needs numpy, scipy, pillow, trimesh and embreex, plus node, cwebp and
gltf-transform. Run it after the weapons step: the grips fit the shipped guns."""
import argparse, json, os, pickle, shutil, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")); OUT = ROOT + "/public/blockzero/weapons"
sys.path.insert(0, ROOT + "/scripts/blockzero"); os.environ.setdefault("OMP_NUM_THREADS", "2"); os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")


def main():
    import grips, hand_mesh, hand_paint
    p = argparse.ArgumentParser(); p.add_argument("--source", required=True); p.add_argument("--work", required=True); p.add_argument("--only", choices=["grips", "mesh"]); a = p.parse_args(); work = os.path.abspath(a.work); os.makedirs(work, exist_ok=True); solved = work + "/grips.pickle"
    if a.only != "mesh": subprocess.run(["node", ROOT + "/scripts/blockzero/triangles.mjs", work + "/guns"], check=True); poses = grips.every(json.load(open(work + "/guns/arms.json")), a.source, work + "/guns"); pickle.dump(poses, open(solved, "wb"))
    poses = pickle.load(open(solved, "rb"))
    m = hand_mesh.measure(hand_mesh.unwrap(hand_mesh.subdivide(hand_mesh.read(a.source)))); parts = hand_mesh.dress(m); kept = work + "/textures.json"
    if a.only == "grips" and os.path.exists(kept): textures = json.load(open(kept))
    else: textures = hand_paint.atlas(m, a.source, work, work); json.dump(textures, open(kept, "w")); [shutil.copy(f"{work}/hands_{k}.webp", f"{OUT}/hands_{k}.webp") for k in (1, 2, 3)]
    raw, packed = work + "/hands_raw.glb", work + "/hands.glb"; hand_mesh.save(m, parts, raw, textures, poses)
    subprocess.run(["gltf-transform", "meshopt", raw, packed, "--level", "high", "--quantize-position", "14", "--quantize-texcoord", "14", "--quantize-normal", "8"], check=True, stdout=subprocess.DEVNULL); shutil.copy(packed, OUT + "/hands.glb"); print("WROTE hands.glb", round(os.path.getsize(packed) / 1024), "KB")


if __name__ == "__main__": main()
