#!/usr/bin/env bash
# Rebuilds every baked file of Mosslight from source.
#   scripts/mosslight/build.sh [cache folder]
# Needs Node 22, Blender 5, ffmpeg, cwebp and gltf-transform.
set -euo pipefail
cd "$(dirname "$0")/../.."
cache="${1:-${TMPDIR:-/tmp}/mosslight-sources}"
mkdir -p "$cache"
node scripts/mosslight/textures.mjs "$cache/art"
[ -d "$cache/scans/bull_head" ] || node scripts/mosslight/models.mjs "$cache/scans"
blender -b --factory-startup -P scripts/mosslight/sprites.py
blender -b --factory-startup -P scripts/mosslight/kit.py -- "$cache/scans" "$cache/kit.glb"
gltf-transform meshopt "$cache/kit.glb" public/mosslight/props.glb --level high
