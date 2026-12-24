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

## Verdant Nexus

The city plan, buildings, mountain layout, signage and highway are original to Block Zero. The parked vehicles use the same Cyber-Rover and Cyber-Heli models as the game. The signs use DejaVu Sans.

[Poly Haven](https://polyhaven.com/license) publishes the following models, materials and panorama under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- Rob Tuytel and Rico Cilliers made [Pine Tree 01](https://polyhaven.com/a/pine_tree_01), [Fir Tree 01](https://polyhaven.com/a/fir_tree_01), [Jacaranda Tree](https://polyhaven.com/a/jacaranda_tree) and [Fern 02](https://polyhaven.com/a/fern_02). The builder renders the source meshes from two directions and packs their silhouettes into a shared atlas.
- Jenelle van Heerden and Dario Barresi made [Namaqualand Boulder 03](https://polyhaven.com/a/namaqualand_boulder_03). The forest uses a simplified version with the original UVs.
- Greg Zaal and Jarod Guest made [Qwantani Sunset](https://polyhaven.com/a/qwantani_sunset). The background and reflection probe share the same rotated sunset.
- Charlotte Baglioni made [Leafy Grass](https://polyhaven.com/a/leafy_grass). Dario Barresi and Dimitrios Savva made [Brushed Concrete](https://polyhaven.com/a/brushed_concrete). Rob Tuytel made [Large Grey Tiles](https://polyhaven.com/a/large_grey_tiles). The map uses color, normal and packed surface maps.
- Iron Road supplies the Arcade conversions of [Asphalt 02](https://polyhaven.com/a/asphalt_02) by Rob Tuytel, [Cliff Side](https://polyhaven.com/a/cliff_side) by James Ray Cock, Jenelle van Heerden and Dario Barresi, and [Container Side](https://polyhaven.com/a/container_side) by Dimitrios Savva. The Apex GT pack supplies [Metal Plate 02](https://polyhaven.com/a/metal_plate_02) by Rob Tuytel.

Lennart Demes publishes [Facade 021A](https://ambientcg.com/a/Facade021A), [022A](https://ambientcg.com/a/Facade022A), [024A](https://ambientcg.com/a/Facade024A) and [025A](https://ambientcg.com/a/Facade025A) under [ambientCG's CC0 license](https://docs.ambientcg.com/license/). These provide the tower glazing and relief, with new illuminated window patterns.

### Rebuilding Verdant Nexus on CPU

Install the project dependencies, glTF Transform CLI, DejaVu Sans, curl and a Playwright Chromium installation. Make Playwright available to Node. The Python baker needs NumPy, Pillow with RAQM, OpenCV, Numba, fast-simplification, SciPy and Shapely 2.1 or later. It caches the original downloads and intermediate files in `~/.cache/botbento-scratch/verdant18b`. The capture command uses SwiftShader and writes the five gallery images and the map card.

```sh
export LIBGL_ALWAYS_SOFTWARE=1
export TMPDIR="$HOME/.cache/botbento-scratch/verdant18b"
mkdir -p "$TMPDIR"
python3 scripts/blockzero/verdant.py
node scripts/blockzero/verdant.mjs --capture
```
