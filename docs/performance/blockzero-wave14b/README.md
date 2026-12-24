# Block Zero map graphics · Wave 14B

The linked frames are 1920 × 1080 WebP captures from the game renderer in Chromium with CPU SwiftShader. The High preset used SMAA, bloom and shadows. Fixed cameras and hidden operators keep the environment visible. The other four maps used 320 × 180 validation frames.

The three instance counts cover only the new props, before camera culling. High and Ultra use the same placements. Each batch uses one instanced geometry. Frame draws include the rest of the scene, shadows and post-processing. These are measurements for the listed views, and hardware frame rates remain unmeasured.

| Map | Low | Medium | High / Ultra | New batches | Frame draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Neo Rebirth](neorebirth-aaa.webp) | 9 | 33 | 54 | 19 | 87 |
| [Neon Quay](neonquay-aaa.webp) | 8 | 26 | 46 | 12 | 44 |
| [Chrome Helix](chromehelix-aaa.webp) | 10 | 36 | 52 | 10 | 48 |
| [Frost Station](froststation-aaa.webp) | 13 | 53 | 86 | 12 | 53 |
| [Olive Citadel](citadelruins-aaa.webp) | 22 | 66 | 88 | 11 | 53 |
| [Canyon Outpost](canyonoutpost-aaa.webp) | 6 | 26 | 46 | 11 | 64 |
| [Coastal Meridian](coastalmeridian-aaa.webp) | 4 | 22 | 48 | 11 | 59 |
| Bento Depot | 2 | 4 | 6 | 3 | 51 |
| Skydeck | 2 | 4 | 6 | 3 | 50 |
| Test Site | 2 | 4 | 6 | 3 | 78 |
| Spire District | 8 | 16 | 24 | 3 | 48 |

## Assets and verification

The new placements reuse the shipped Depot, Skydeck, Spire District and Test Site detail atlases. Other maps request those files after the first frame. The browser test checks shared requests across the first three maps, compiles the materials, checks WebGL and HTTP errors and verifies instance disposal on every switch. The unchanged 52 GLBs total 39,039,276 bytes against a 39,200,000-byte limit.

The 2048 × 1024 sky plates reuse two Poly Haven CC0 sources in the [arcade credits](../../../THIRD_PARTY.md). Neo Rebirth uses a night grade of Wreckforge’s Belfast Sunset Pure Sky. Spire District uses a dusk projection of Apex GT’s The Sky Is On Fire. The sky files weigh 68,364 and 117,416 bytes respectively.

## Regenerate the captures

From the repository root, set `BZ_PLAYWRIGHT` to the absolute path of a Playwright ESM entry and `CHROME_BIN` to the Chromium executable. The [test](../../../test/blockzero-wave14b-aaa-map-graphics.test.mjs) sets the CPU-only Chromium flags and checks that the renderer reports SwiftShader.

```sh
export TMPDIR="$HOME/.cache/botbento-scratch/wave14b"
mkdir -p "$TMPDIR"
LIBGL_ALWAYS_SOFTWARE=1 BZ_WAVE14B_CAPTURE=1 env -u VITE_ARCADE_SERVICE \
  node --test test/blockzero-wave14b-aaa-map-graphics.test.mjs test/blockzero-asset-budget.test.mjs
```
