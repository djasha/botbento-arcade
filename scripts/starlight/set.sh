#!/usr/bin/env bash
# Packs Poly Haven and Objaverse sources into lean runtime files.
# usage: set.sh [cache folder]   needs gltf-transform, cwebp and ffmpeg
set -euo pipefail
cache="${1:-$HOME/.cache/starlight}"; here="$(cd "$(dirname "$0")" && pwd)"; out="$here/../../public/starlight"; work="$cache/build/set"
mkdir -p "$work" "$out/tex"
# name:source:keep ratio:texture size
props=(chandelier:Chandelier_02:.35:512 mirror:ornate_mirror_01:.3:512 console:ClassicConsole_01:.5:512 ottoman:Ottoman_01:.5:512 bust:marble_bust_01:.12:512
  olive:potted_plant_01:.3:512 filmcam:vintage_video_camera:.12:512 vase:brass_vase_03:.4:256 sofa:sofa_02:.4:512 planter:planter_box_01:.5:512)
files=()
one() { # name input ratio size
  gltf-transform copy "$2" "$work/$1.a.glb" >/dev/null
  gltf-transform weld "$work/$1.a.glb" "$work/$1.b.glb" >/dev/null
  gltf-transform simplify "$work/$1.b.glb" "$work/$1.c.glb" --ratio "$3" --error .004 >/dev/null
  gltf-transform webp "$work/$1.c.glb" "$work/$1.d.glb" --quality 78 >/dev/null
  gltf-transform resize "$work/$1.d.glb" "$work/$1.glb" --width "$4" --height "$4" >/dev/null
}
for p in "${props[@]}"; do IFS=: read -r name src ratio size <<<"$p"; one "$name" "$cache/models/$src/$src.gltf" "$ratio" "$size"; files+=("$work/$name.glb"); done
one sewing "$cache/objaverse/sewing_machine.glb" 1 512; files+=("$work/sewing.glb")
python3 -I - "$work" "${files[@]}" <<'PY'
# One named root per prop, so the runtime can find it after the merge.
import json, struct, sys
from pathlib import Path
for f in map(Path, sys.argv[2:]):
    d = f.read_bytes(); n = struct.unpack("<I", d[12:16])[0]; j = json.loads(d[20:20 + n]); rest = d[20 + n:]
    s = j["scenes"][j.get("scene", 0)]; j["nodes"].append(dict(name="prop_" + f.stem, children=s["nodes"])); s["nodes"] = [len(j["nodes"]) - 1]; j.pop("animations", None); j.pop("cameras", None)
    b = json.dumps(j, separators=(",", ":")).encode(); b += b" " * (-len(b) % 4); f.write_bytes(b"glTF" + struct.pack("<III", 2, 20 + len(b) + len(rest), len(b)) + b"JSON" + b + rest)
PY
gltf-transform merge "${files[@]}" "$work/all.glb" --merge-scenes >/dev/null
gltf-transform meshopt "$work/all.glb" "$out/props.glb" --level high --quantize-position 13 --quantize-texcoord 12 >/dev/null
# Surfaces: colour, normal, roughness. Sizes follow how much of the screen each fills.
surface() { # out source size
  cwebp -quiet -q 80 -m 6 -resize "$3" "$3" "$cache/surfaces/$2_diff.jpg" -o "$out/tex/$1_diff.webp"
  cwebp -quiet -q 82 -m 6 -resize "$3" "$3" "$cache/surfaces/$2_nor.jpg" -o "$out/tex/$1_nor.webp"
  cwebp -quiet -q 72 -m 6 -resize "$(($3 / 2))" "$(($3 / 2))" "$cache/surfaces/$2_rough.jpg" -o "$out/tex/$1_rough.webp"
}
surface marble marble_01 1024; surface parquet herringbone_parquet 1024; surface velvet velour_velvet 512; surface plaster white_plaster_02 512; surface terrazzo terrazzo_tiles 1024
# Cloth only needs its weave: normals for the garment material.
for c in satin:crepe_satin jacquard:floral_jacquard wool:poly_wool_herringbone leather:leather_white; do cwebp -quiet -q 82 -m 6 -resize 512 512 "$cache/surfaces/${c#*:}_nor.jpg" -o "$out/tex/${c%:*}_nor.webp"; done
for h in atelier:photo_studio_loft_hall prism:neon_photostudio riviera:venice_sunset; do ffmpeg -y -loglevel error -i "$cache/hdri/${h#*:}.hdr" -vf scale=512:256:flags=area "$out/${h%:*}.hdr"; done
du -ch "$out"/*.* "$out"/tex/* | sort -h | tail -50
