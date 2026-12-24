# Block Zero · Frost Station and Olive Citadel

## Measurements

The pack total includes every file in the map folder and the matching prop GLB in the shared texture folder. The limits are 1,100,000 bytes per world and 2,400,000 bytes per pack.

| Arena | Size | World bytes | Prop bytes | Pack bytes | Colliders | Reachable nodes |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Frost Station | 112 × 84 m | 613,664 | 578,220 | 1,688,477 | 302 | 5,624 |
| Olive Citadel | 118 × 92 m | 998,608 | 722,428 | 2,244,192 | 623 | 6,246 |

Each map has 40 starts per team, 104 FFA positions, five objective locations and 100 open-sky insertion sites. The FFA pool includes both team pools. The automated checks run 1,090 bot routes across the two maps, verify both directions of the navigation graph and exercise full TDM, FFA, Hardpoint, Domination and BR rooms. The worker selects BR drops from its own ground graph. Both manifests also expose Resurgence coordinates for consumers that support that mode. The current worker has no Resurgence playlist.

All eleven layouts share one raw DEFLATE stream. The browser, offline game and worker decode it synchronously with Three's bundled fflate. The standalone Block Zero page measured 2,260,498 bytes. All fourteen pages were below 2,500,000 bytes.

## 1920 × 1080 captures

These WebP files came from the game's high graphics preset with shadows, bloom and SMAA. Playwright used Chromium with ANGLE SwiftShader. The capture checks recorded no console errors, failed requests, HTTP errors or WebGL errors. The first and fourth views supply the cropped lobby cards.

- [Frost Station outpost](froststation-outpost.webp) and [peaks and helipad](froststation-peaks.webp)
- [Olive Citadel keep](citadelruins-keep.webp) and [market square](citadelruins-square.webp)
- [Test Site](testsite-upgraded-vista.webp), [Bento Depot](depot-upgraded-vista.webp) and [Skydeck](skydeck-upgraded-vista.webp)

The three original maps retain their collision, spawn and objective data from commit `1a93ab13`. The tests check those fields against their original hashes and trace the new facade fixtures back to a supporting surface. Distant geometry uses a separate 0.00072 per metre extinction coefficient. The playable area keeps its own haze.

## Rebuilding

Use Node 22.14 or newer, the project dependencies, glTF Transform CLI 4.5.1, Python with NumPy, Pillow and OpenCV, and DejaVu Sans. The capture step needs Playwright on the Node module search path and Chromium at `CHROMIUM` or Playwright's default path. The geometry, texture and contact passes run on CPU. Run from the repository root with the verified web catalog in `WEB`.

```sh
export WEB="$HOME/.cache/botbento-asset-pack/fresh/web"
export WORK="$HOME/.cache/botbento-scratch/maps1011"
mkdir -p "$WORK"
export TMPDIR="$WORK" TMP="$WORK" TEMP="$WORK" PYTHONDONTWRITEBYTECODE=1
export LIBGL_ALWAYS_SOFTWARE=1 CUDA_VISIBLE_DEVICES="" HIP_VISIBLE_DEVICES=""
python3 scripts/blockzero/highlands.py "$WEB" "$WORK"
python3 scripts/blockzero/vistas.py "$WEB" "$WORK"
for map in testsite-detail depot skydeck
do
  node scripts/blockzero/dress.mjs "$WEB" "$map" --props-only
done
node scripts/blockzero/pack-layouts.mjs
node scripts/blockzero/highlands-capture.mjs
node --test test/blockzero-maps10-11.test.mjs
```

Run `pack-layouts.mjs` again after any manifest edit or legacy map export. The registry test compares every decoded entry to the public JSON.

## Sources

The original structures, vehicles, embroidery, olive branches, snow, aurora and terrain use the project's procedural mesh and texture tools. The cached CC0 inputs came from [Poly Haven](https://polyhaven.com/license) and [ambientCG](https://ambientcg.com/a/Ground093C).

- The skies use [Drakensberg Solitary Mountain](https://polyhaven.com/a/drakensberg_solitary_mountain), [Kiara 4 Mid-Morning](https://polyhaven.com/a/kiara_4_mid-morning), [Goegap](https://polyhaven.com/a/goegap), [Shanghai Riverside](https://polyhaven.com/a/shanghai_riverside) and [Homecoming Center Rooftop](https://polyhaven.com/a/homecoming_center_rooftop). The [existing cloud credits](../../../public/blockzero/maps/EXTRA_MAPS_CREDITS.md) cover the blended upper skies.
- Surface inputs include Ground 093 C, [Marble Cliff 03](https://polyhaven.com/a/marble_cliff_03), [Rock Face 03](https://polyhaven.com/a/rock_face_03), [Cliff Side](https://polyhaven.com/a/cliff_side), [Sandstone Cracks](https://polyhaven.com/a/sandstone_cracks) and [Brushed Concrete](https://polyhaven.com/a/brushed_concrete).
- Additional Poly Haven props include Exterior Aircon Unit, Roller Shutter Windows 01 and 02, Roller Shutter Door, Modular Airduct Rectangular 01, Modular Electric Cables, Power Box 01, Security Light, Rock Face 01, Namaqualand Boulder 04 and Shrub 04. See the [project credits](../../../THIRD_PARTY.md) for the shared catalog.
