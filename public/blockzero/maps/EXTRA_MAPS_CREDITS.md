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
