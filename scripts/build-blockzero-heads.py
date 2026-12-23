#!/usr/bin/env python3
"""Operator heads: shaped faces, painted skin, eyes, hair and beards in two levels of detail.

  python scripts/build-blockzero-heads.py --source MAKEHUMAN --targets TARGETS --packs PACKS --work DIR [--only mesh]

MAKEHUMAN holds base.obj and default.mhskel, TARGETS is makehuman/data/targets
from the MakeHuman repository and PACKS the unpacked CC0 asset packs
(makehuman_system_assets, skins01, skins02). Needs numpy, scipy, pillow,
trimesh and embreex, plus node, cwebp and gltf-transform."""
import argparse, os, pickle, shutil, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")); OUT = ROOT + "/public/blockzero/weapons/heads.glb"
sys.path.insert(0, ROOT + "/scripts/blockzero"); os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")


def main():
    import head_mesh, head_paint
    p = argparse.ArgumentParser(); [p.add_argument("--" + k, required=True) for k in ("source", "targets", "packs", "work")]; p.add_argument("--only", choices=["mesh"]); p.add_argument("--people", default="0123"); a = p.parse_args(); work = os.path.abspath(a.work); os.makedirs(work, exist_ok=True)
    base = head_mesh.read(a.source); heads, sheets = {}, []; colour, detail = work + "/heads.webp", work + "/heads_detail.webp"
    for i, who in enumerate(head_mesh.PEOPLE):
        kept = f"{work}/sheet{i}.pickle"; skin, near = head_mesh.assemble(i, base, a.targets, a.packs); heads[f"head{i}"] = near; heads[f"head{i}_far"] = head_mesh.distant(i, base, skin, work)
        if a.only != "mesh" and str(i) in a.people or not os.path.exists(kept): pickle.dump([s.astype("float16") for s in head_paint.paint(i, who, skin, a.packs)], open(kept, "wb"))
        sheets.append(pickle.load(open(kept, "rb")))
    if a.only != "mesh": head_paint.save([s[0].astype("float32") for s in sheets], colour, 80, .75, "-alpha_q", "70"); head_paint.save([s[1].astype("float32") for s in sheets], detail, 72, .5)
    raw, packed = work + "/heads_raw.glb", work + "/heads.glb"; head_mesh.write(raw, heads, colour, detail)
    subprocess.run(["gltf-transform", "meshopt", raw, packed, "--level", "high", "--quantize-position", "14", "--quantize-texcoord", "14", "--quantize-normal", "8"], check=True, stdout=subprocess.DEVNULL); shutil.copy(packed, OUT); print("WROTE heads.glb", *(round(os.path.getsize(f) / 1024) for f in (packed, colour, detail)), "KB (total, colour, detail)")


if __name__ == "__main__": main()
