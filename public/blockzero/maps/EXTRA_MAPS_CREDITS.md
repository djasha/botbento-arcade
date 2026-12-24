# Block Zero maps

The Test Site houses, drivable-lane layout, walk-through bus, armored delivery truck, street furniture layout, signs and test dummies were made for Block Zero. Bento Depot and Skydeck use original layouts, industrial structures, service buildings and a shared exterior terrain mesh. The game uses simplified models and new texture atlases from the Arcade asset catalog. See [the third-party credits](../../../THIRD_PARTY.md) for individual authors, links and licenses.

## Environment lighting

The reflection probes and sky panoramas come from [Goegap](https://polyhaven.com/a/goegap), [Shanghai Riverside](https://polyhaven.com/a/shanghai_riverside) and [Homecoming Center Rooftop](https://polyhaven.com/a/homecoming_center_rooftop). The upper skies use [Kloppenheim](https://polyhaven.com/a/kloppenheim_06_puresky), [Industrial Sunset](https://polyhaven.com/a/industrial_sunset_02) and [Sunset JHB Central](https://polyhaven.com/a/sunset_jhbcentral). Poly Haven distributes these assets under [CC0](https://polyhaven.com/license).

## Canyon Outpost and Coastal Meridian

The desert uses Goegap. The harbor uses [Drakensberg Solitary Mountain](https://polyhaven.com/a/drakensberg_solitary_mountain) from Poly Haven. The field equipment and backdrop credits in [THIRD_PARTY.md](../../../THIRD_PARTY.md) list all adapted models, materials and skies.

To rebuild these two maps, set `WEB` to the verified web pack and `WORK` to a scratch directory. Use Python with NumPy, OpenCV and Pillow, and install the glTF Transform CLI. The cards use the matching 1080p captures in `docs/performance/blockzero-pass5`.

```sh
python3 scripts/blockzero/regions.py "$WEB" "$WORK"
for map in canyonoutpost coastalmeridian; do
  node scripts/blockzero/dress.mjs "$WEB" "$map"
  node scripts/blockzero/dress.mjs "$WEB" "$map-detail"
done
node scripts/blockzero/region-cards.mjs
```

## Rebuilding

Use Blender 5.3.1, cwebp, glTF Transform and the source tree described in `scripts/build-blockzero-assets.py`. The shipped Cycles bakes use CUDA at 128 samples for Test Site and 96 samples for Depot and Skydeck. The exterior props come from the Arcade catalog's web export at `3350d75`.

```sh
export BLOCKZERO_GPU=CUDA
blender -b --factory-startup -P scripts/build-blockzero-assets.py -- map --samples 128 --source "$BLOCKZERO_SOURCE"
blender -b --factory-startup -P scripts/build-blockzero-assets.py -- outskirts --source "$BLOCKZERO_SOURCE"
SAMPLES=96 python3 scripts/build-blockzero-extra-maps.py
node scripts/blockzero/dress.mjs "$ARCADE_PACK/web"
node scripts/blockzero-chrome.mjs --previews --covers
```

The capture script uses a running Vite build. Point BASE at its loopback URL. The catalog's original Rocketbox files go under `av/` in the operator build directory. The two additional cloud and model rendering passes are independent of gameplay collision.

## Verdant Nexus and Neo Rebirth

Block Zero supplies the layouts, architecture, industrial props, window lighting and bilingual artwork. The lettering uses DejaVu Sans and DejaVu Sans Mono. Verdant Nexus reuses the game's Cyber-Rover and Cyber-Heli for parked vehicles.

### Poly Haven sources

[Poly Haven](https://polyhaven.com/license) distributes these scans, panoramas and models under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The builders start from 2K colour, OpenGL normal and packed occlusion, roughness and metalness maps. They grade and downsample each surface for its streaming budget.

- Both maps combine [asphalt_pit_lane](https://polyhaven.com/a/asphalt_pit_lane) by Dimitrios Savva with fractures from [cracked_concrete_02](https://polyhaven.com/a/cracked_concrete_02) by Charlotte Baglioni. The latter also supplies wear on the lane markings.
- The cast walls use [concrete_wall_006](https://polyhaven.com/a/concrete_wall_006) by Dario Barresi and Charlotte Baglioni. Rob Tuytel's [dirty_concrete](https://polyhaven.com/a/dirty_concrete) supplies the lobby slabs and the weathering on signs.
- Stairs, housings and freight use [rusty_metal_02](https://polyhaven.com/a/rusty_metal_02) by Rob Tuytel and [rusty_corrugated_iron](https://polyhaven.com/a/rusty_corrugated_iron) by Charlotte Baglioni. Verdant Nexus also reuses the Apex GT conversion of [metal_plate_02](https://polyhaven.com/a/metal_plate_02) by Rob Tuytel.
- The mountains and coastline use [cliff_side](https://polyhaven.com/a/cliff_side) by James Ray Cock, Jenelle van Heerden and Dario Barresi. Verdant Nexus uses [brown_mud_leaves_01](https://polyhaven.com/a/brown_mud_leaves_01) by Rob Tuytel for its forest floor and [pine_bark](https://polyhaven.com/a/pine_bark) by Dimitrios Savva for its trunks.
- Verdant Nexus uses [evening_road_01_puresky](https://polyhaven.com/a/evening_road_01_puresky) by Sergej Majboroda and Jarod Guest. Neo Rebirth uses [shanghai_bund](https://polyhaven.com/a/shanghai_bund) by Greg Zaal. Each 2K HDR panorama supplies its map's sky and reflection probe. Both appear in the billboard artwork.
- The woodland atlas uses [pine_tree_01](https://polyhaven.com/a/pine_tree_01), [fir_tree_01](https://polyhaven.com/a/fir_tree_01), [jacaranda_tree](https://polyhaven.com/a/jacaranda_tree), [fern_02](https://polyhaven.com/a/fern_02), [grass_medium_01](https://polyhaven.com/a/grass_medium_01) and [pine_sapling_small](https://polyhaven.com/a/pine_sapling_small) by Rob Tuytel and Rico Cilliers. The simplified [namaqualand_boulder_03](https://polyhaven.com/a/namaqualand_boulder_03) by Jenelle van Heerden and Dario Barresi retains its original UVs.

### Facades

Lennart Demes publishes [Facade021A](https://ambientcg.com/a/Facade021A), [Facade022A](https://ambientcg.com/a/Facade022A), [Facade024A](https://ambientcg.com/a/Facade024A) and [Facade025A](https://ambientcg.com/a/Facade025A) under [ambientCG's CC0 license](https://docs.ambientcg.com/license/). Verdant Nexus uses all four photographs for its office towers. Neo Rebirth uses Facade025A for its skyline and window ribbons.

### Rebuilding the art on CPU

Install the project dependencies, glTF Transform CLI, DejaVu fonts, curl, Chromium and Playwright. Set `CHROMIUM` to the browser executable and `BZ_PLAYWRIGHT` to the Playwright module entry point if using external installations. Python needs NumPy, Pillow with RAQM, OpenCV, Numba, fast-simplification, SciPy and Shapely 2.1 or later.

The default exports leave the game layout, collision data and navigation meshes untouched. Downloads and intermediate files stay under the scratch directory. The optional capture run verifies SwiftShader and writes six 1080p views and both map cards.

```sh
export TMPDIR="$HOME/.cache/botbento-scratch"
mkdir -p "$TMPDIR"
export LIBGL_ALWAYS_SOFTWARE=1 CUDA_VISIBLE_DEVICES=""
export PYTHONPYCACHEPREFIX="$TMPDIR/pycache" NUMBA_CACHE_DIR="$TMPDIR/numba"
python3 scripts/blockzero/verdant.py
python3 scripts/blockzero/neorebirth.py
BZ_WAVE21C_CAPTURE=1 node --test test/blockzero-wave21c-photoreal-maps.test.mjs
```
