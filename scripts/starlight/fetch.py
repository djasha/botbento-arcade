#!/usr/bin/env python3
"""Download every third-party source used by Starlight Runway into a work folder.

    python3 scripts/starlight/fetch.py ~/.cache/starlight

Poly Haven (CC0) surfaces, sets and HDRIs, plus Objaverse models listed in OBJAVERSE.
MakeHuman CC0 files come from a local checkout, see README.md. Nothing here is committed."""
import gzip, hashlib, json, sys, urllib.request
from pathlib import Path

WORK = Path(sys.argv[1] if len(sys.argv) > 1 else "~/.cache/starlight").expanduser()
SURFACES = ["marble_01", "herringbone_parquet", "velour_velvet", "crepe_satin", "floral_jacquard",
            "leather_white", "white_plaster_02", "terrazzo_tiles", "poly_wool_herringbone"]
MODELS = ["Chandelier_02", "ornate_mirror_01", "ClassicConsole_01", "Ottoman_01", "marble_bust_01", "potted_plant_01",
          "vintage_video_camera", "brass_vase_03", "sofa_02", "planter_box_01"]
HDRIS = ["photo_studio_loft_hall", "neon_photostudio", "venice_sunset"]
OBJAVERSE = json.loads((Path(__file__).parent / "objaverse.json").read_text()) if (Path(__file__).parent / "objaverse.json").exists() else []


def get(url, to=None, md5=None):
    if to and to.exists() and (not md5 or hashlib.md5(to.read_bytes()).hexdigest() == md5): return to
    data = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "arcade-asset-pipeline"}), timeout=120).read()
    if not to: return data
    if md5 and hashlib.md5(data).hexdigest() != md5: raise SystemExit("Checksum mismatch: " + url)
    to.parent.mkdir(parents=True, exist_ok=True); to.write_bytes(data); print("+", to.relative_to(WORK), len(data)); return to


files = lambda name: json.loads(get("https://api.polyhaven.com/files/" + name))
for name in SURFACES:
    f = files(name)
    for kind, key in (("diff", "Diffuse"), ("nor", "nor_gl"), ("rough", "Rough")):
        if key in f: e = f[key]["2k"]["jpg"]; get(e["url"], WORK / "surfaces" / f"{name}_{kind}.jpg", e["md5"])
for name in MODELS:
    e = files(name)["gltf"]["1k"]["gltf"]; root = WORK / "models" / name
    get(e["url"], root / (name + ".gltf"), e["md5"])
    for path, part in e["include"].items(): get(part["url"], root / path, part["md5"])
for name in HDRIS:
    e = files(name)["hdri"]["1k"]["hdr"]; get(e["url"], WORK / "hdri" / (name + ".hdr"), e["md5"])
for o in OBJAVERSE:
    get("https://huggingface.co/datasets/allenai/objaverse/resolve/main/" + o["path"], WORK / "objaverse" / (o["name"] + ".glb"))
