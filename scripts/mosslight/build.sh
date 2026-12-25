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
gltf-transform meshopt "$cache/kit.glb" "$cache/compressed.glb" --level high
# Keep optional art tooling out of the Arcade's runtime dependency tree.
npm install --prefix "$cache/tools" --no-save --no-audit --no-fund \
  @gltf-transform/core@4.5.1 @gltf-transform/extensions@4.5.1 @gltf-transform/functions@4.5.1 meshoptimizer@1.3.0
cp scripts/mosslight/simplify.mjs "$cache/tools/simplify.mjs"
node "$cache/tools/simplify.mjs" "$cache/compressed.glb" public/mosslight/props.glb
