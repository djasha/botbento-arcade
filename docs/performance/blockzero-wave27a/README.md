# Block Zero Wave 27A • 1080p hardware audit

On 25 December 2026 the **NVIDIA GeForce RTX 5050** on Linux driver **595.112.07** completed 12 production runs before and 12 after the renderer changes. The first shot linked **34 → 0** new programs across the matrix. The longest first shot fell from **66.5 to 8.6 ms**. The largest remaining startup delay was Verdant Nexus's first simulation tick.

After warm-up, all 12 p95 measurements fit the 8.33 ms budget for 120 Hz. Across 7,200 completed frames per build, misses at 120 Hz fell from 98 to 51 and misses at 60 Hz from 9 to 2. This is uncapped throughput with occasional late frames. Neo Rebirth High and Frost Station Ultra had lower median FPS on the second run. Some p99s rose, especially on Frost Station, where more actors and triangles were in view.

## Completed frames

Each pair reads **before → after**. FPS is 1,000 divided by median frame time. The last columns count individual intervals over 1/120 and 1/60 second out of 600. Times are in milliseconds.

| Arena | Preset | Median FPS | p50 | p95 | p99 | Over 8.33 ms | Over 16.67 ms |
|---|---|---:|---:|---:|---:|---:|---:|
| Verdant Nexus | High | 166.7 → 204.1 | 6.0 → 4.9 | 8.4 → 6.2 | 10.3 → 9.5 | 31 → 9 | 0 → 1 |
| Neo Rebirth | High | 212.8 → 200.0 | 4.7 → 5.0 | 6.0 → 6.6 | 7.9 → 8.7 | 6 → 9 | 0 → 0 |
| Neon Quay | High | 294.1 → 294.1 | 3.4 → 3.4 | 5.1 → 4.6 | 7.1 → 6.5 | 4 → 2 | 3 → 0 |
| Spire District | High | 208.3 → 217.4 | 4.8 → 4.6 | 6.4 → 6.4 | 9.9 → 7.8 | 12 → 3 | 2 → 0 |
| Frost Station | High | 270.3 → 277.8 | 3.7 → 3.6 | 5.1 → 5.1 | 6.4 → 7.5 | 2 → 4 | 0 → 1 |
| Testsite | High | 232.6 → 250.0 | 4.3 → 4.0 | 5.2 → 5.0 | 6.5 → 6.6 | 2 → 2 | 0 → 0 |
| Verdant Nexus | Ultra | 217.4 → 222.2 | 4.6 → 4.5 | 6.0 → 5.7 | 10.1 → 8.3 | 10 → 6 | 4 → 0 |
| Neo Rebirth | Ultra | 185.2 → 204.1 | 5.4 → 4.9 | 6.9 → 6.3 | 8.1 → 9.0 | 5 → 8 | 0 → 0 |
| Neon Quay | Ultra | 243.9 → 285.7 | 4.1 → 3.5 | 5.4 → 4.4 | 6.7 → 6.1 | 1 → 0 | 0 → 0 |
| Spire District | Ultra | 185.2 → 217.4 | 5.4 → 4.6 | 7.9 → 6.0 | 9.9 → 7.8 | 20 → 4 | 0 → 0 |
| Frost Station | Ultra | 256.4 → 243.9 | 3.9 → 4.1 | 5.0 → 5.9 | 6.1 → 7.5 | 1 → 3 | 0 → 0 |
| Testsite | Ultra | 222.2 → 256.4 | 4.5 → 3.9 | 5.8 → 5.5 | 7.2 → 7.0 | 4 → 1 | 0 → 0 |

## Draws and residency

Calls and triangles are medians across the whole frame including shadows and post. The remaining columns are end-of-run Three.js counters. Active actors, streaming and visibility can vary even with the same camera and random seed. The table records that variation, including higher Frost Station combat counts.

| Arena | Preset | Calls | Triangles | Geometries | Textures | Programs |
|---|---|---:|---:|---:|---:|---:|
| Verdant Nexus | High | 88 → 87 | 515,267 → 525,377 | 74 → 74 | 127 → 126 | 148 → 145 |
| Neo Rebirth | High | 93 → 92 | 855,608 → 832,966 | 82 → 85 | 128 → 127 | 152 → 147 |
| Neon Quay | High | 62 → 61 | 368,672 → 379,855 | 51 → 51 | 103 → 102 | 108 → 106 |
| Spire District | High | 55 → 54 | 772,370 → 779,900 | 46 → 46 | 117 → 116 | 110 → 109 |
| Frost Station | High | 72 → 77 | 407,786 → 507,512 | 63 → 73 | 121 → 120 | 123 → 121 |
| Testsite | High | 81 → 81 | 1,317,904 → 1,212,069 | 66 → 63 | 143 → 142 | 140 → 137 |
| Verdant Nexus | Ultra | 88 → 87 | 525,723 → 525,377 | 74 → 74 | 127 → 126 | 148 → 145 |
| Neo Rebirth | Ultra | 98 → 92 | 847,173 → 832,966 | 85 → 85 | 128 → 127 | 154 → 147 |
| Neon Quay | Ultra | 62 → 61 | 429,596 → 379,855 | 51 → 51 | 103 → 102 | 108 → 106 |
| Spire District | Ultra | 55 → 54 | 772,370 → 779,900 | 46 → 46 | 117 → 116 | 110 → 109 |
| Frost Station | Ultra | 72 → 77 | 407,786 → 507,512 | 63 → 73 | 121 → 120 | 123 → 121 |
| Testsite | Ultra | 81 → 81 | 1,317,904 → 1,212,069 | 66 → 63 | 143 → 142 | 140 → 137 |

The **Frost Station ≤65** budget uses the parked Wave 23A camera, with no visible players and the rover in the frustum. A fresh fixture measured **62 calls** on both presets after four frames. The longer High check settled at **58 calls and 203,949 triangles** with both cascades cached. The 12-player match above reached a 77-call median at both presets. The budget does not hold for that combat workload.

## Startup and first fire

The first draw runs behind the loading card. Draw time spans the renderer counter reset through grade submission, including uploads and JavaScript work. **Link wait** sums wall time in WebGL `getProgramInfoLog` during that draw. This captures synchronous shader stalls. WebGL does not expose an isolated driver compilation duration. Link counts come from `gl.linkProgram`. Tick 1 measures only the first `match.step`. Shot time includes the fire event, simulation, rendering and synchronized readback. Live links are those in the 600-frame steady sample. All durations are in ms.

| Arena | Preset | First draw | Link wait | Draw links | Tick 1 | First shot | Shot links | Live links |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Verdant Nexus | High | 505.7 → 381.2 | 105.6 → 67.3 | 13 → 2 | 453.2 → 408.8 | 53.2 → 5.1 | 3 → 0 | 0 → 0 |
| Neo Rebirth | High | 405.0 → 257.0 | 80.7 → 27.5 | 15 → 2 | 32.6 → 29.1 | 66.5 → 4.9 | 6 → 0 | 0 → 1 |
| Neon Quay | High | 299.3 → 307.4 | 88.0 → 27.4 | 13 → 2 | 13.8 → 18.2 | 28.0 → 6.9 | 2 → 0 | 0 → 0 |
| Spire District | High | 375.8 → 292.6 | 75.0 → 29.6 | 14 → 3 | 9.3 → 6.1 | 41.3 → 7.6 | 1 → 0 | 0 → 0 |
| Frost Station | High | 323.3 → 328.1 | 77.6 → 26.8 | 14 → 3 | 11.0 → 12.7 | 45.5 → 8.0 | 3 → 0 | 0 → 1 |
| Testsite | High | 338.6 → 357.5 | 84.5 → 36.3 | 16 → 5 | 8.0 → 10.2 | 45.5 → 4.7 | 2 → 0 | 2 → 0 |
| Verdant Nexus | Ultra | 355.7 → 349.5 | 102.3 → 53.5 | 13 → 2 | 357.2 → 363.3 | 41.2 → 5.4 | 3 → 0 | 0 → 0 |
| Neo Rebirth | Ultra | 289.2 → 290.3 | 109.7 → 34.0 | 13 → 2 | 23.2 → 27.7 | 58.0 → 5.4 | 6 → 0 | 2 → 1 |
| Neon Quay | Ultra | 267.3 → 291.0 | 84.5 → 28.7 | 13 → 2 | 5.9 → 14.3 | 28.8 → 4.4 | 2 → 0 | 0 → 0 |
| Spire District | Ultra | 289.6 → 323.7 | 101.3 → 34.2 | 14 → 3 | 4.4 → 7.3 | 28.1 → 5.8 | 1 → 0 | 0 → 0 |
| Frost Station | Ultra | 299.5 → 311.5 | 117.3 → 52.8 | 14 → 3 | 12.0 → 16.5 | 34.5 → 8.6 | 3 → 0 | 0 → 1 |
| Testsite | Ultra | 354.2 → 348.7 | 91.6 → 45.7 | 16 → 5 | 5.9 → 7.5 | 42.1 → 7.4 | 2 → 0 | 2 → 0 |

The previously observed ~401 ms spike combined first fire with the first simulation step. In a separate trace, `match.step` alone took 333.1 ms of a 351.1 ms frame. In the matrix above, Verdant's first tick still took 408.8 ms on High and 363.3 ms on Ultra after the renderer changes. Firing on tick 31 separates that CPU startup work from shader and effect work. Four later program links remained across the 12 timed runs. These results show a first-shot fix, with further work needed on startup and occasional late frames.

A separate High check used the player's actual spawn camera with first-person hands visible. Verdant Nexus, Neon Quay and Frost Station took 14.2, 3.8 and 8.8 ms on the first shot respectively, each with zero new links.

## GPU time and changes

Separate High samples used 60 available, non-disjoint `EXT_disjoint_timer_query_webgl2` results per section. Each number is the median GPU time in ms. The world section excludes shadow rendering. Timer boundaries and different visible actors affect these short samples.

| Arena | Shadows | World | Ambient occlusion | Bloom | SMAA | Grade |
|---|---:|---:|---:|---:|---:|---:|
| Verdant Nexus | 0.291 → 0.704 | 1.368 → 1.399 | 0.458 → 0.403 | 0.070 → 0.075 | 0.170 → 0.170 | 0.108 → 0.108 |
| Frost Station | 0.328 → 0.455 | 0.649 → 0.696 | 0.467 → 0.423 | 0.070 → 0.069 | 0.167 → 0.167 | 0.106 → 0.106 |

- Queue the active AO, SMAA, bloom, grade and instanced projectile shadow programs during preparation. Use the appropriate HDR or screen output key. Reflect ready rain and effect programs in short animation-frame slices while the match loads. Preserve the zero-intensity muzzle light slot during world submission so streamed materials already use the firing variant.
- Send N8AO 2.1.2's composite directly to the existing HDR target. This saves one copy draw and one RGBA16F colour texture, about 15.8 MiB at 1080p before driver overhead. Dispose the nested quad materials and leave the borrowed target with its owner. The full-screen triangle still checks the same nine sun samples per vertex, now 27 reads per frame instead of 36.
- Reuse the two shadow maps only for stationary views with no dynamic caster. Refresh on camera, lens, layer, light direction or streamed geometry changes and after the last caster leaves. The active shadow pass was slower in these two timer samples. The measured saving applies to static scenes. Shadow resolution, four bloom levels, sun halo, puddles, grain, split tone and native render scale remain intact.
- With the normal adaptive controller enabled, Verdant Nexus and Neon Quay on High stayed at 1920×1080 throughout two additional 600-frame samples. The DPR caps and hysteresis are unchanged.

## Four-map teardown

In one WebGL context, three consecutive High passes visited Verdant Nexus → Neon Quay → Frost Station → Spire District. The observer held still with actors parked to control visibility. Each entry lists geometries / textures / programs. The loading column samples retained resources after leaving the previous arena, before preparing the named arena. Shared assets and the bounded map cache remain resident.

| Arena | Loading, passes 2 and 3 | Mounted, pass 1 | Mounted, pass 2 | Mounted, pass 3 | Growth 2 → 3 |
|---|---|---|---|---|---|
| Verdant Nexus | 24 / 39 / 7 | 69 / 120 / 145 | 72 / 129 / 149 | 72 / 129 / 149 | 0 / 0 / 0 |
| Neon Quay | 23 / 44 / 7 | 61 / 118 / 108 | 61 / 118 / 108 | 61 / 118 / 108 | 0 / 0 / 0 |
| Frost Station | 31 / 45 / 7 | 67 / 126 / 122 | 67 / 126 / 122 | 67 / 126 / 122 | 0 / 0 / 0 |
| Spire District | 27 / 45 / 7 | 60 / 130 / 111 | 60 / 130 / 111 | 60 / 130 / 111 | 0 / 0 / 0 |

A separate material disposal trace found three additional retained AO materials per switch before the fix. Afterward the count of previously seen materials still owning programs stayed at five shared materials through all eleven transitions. There was zero observed growth across warmed passes. These counters track WebGL resources and cannot measure driver-private memory.

## Reproduction

- Baseline commit `4e8709483080a0f3d375bbf370d5abcad0c10aa0` and this branch used the same production build command, `env -u VITE_ARCADE_SERVICE npm run build`. Both ran on driver 595.112.07 in Playwright Chromium 161.0.8219.4. The unmasked renderer was `ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 5050/PCIe/SSE2, OpenGL ES 3.2)`. EGL hardware acceleration and parallel shader compilation were available. Software rasterization, vsync and the browser FPS limit were disabled.
- The [hardware test](../../../test/blockzero-wave27a-gpu-120fps-audit.test.mjs) opens a fresh page for each preset and map. It uses the production live match, a fixed observer camera without a weapon overlay, seed 271, device scale 1, SMAA, motion, shadows and bloom. It pins the drawing buffer for comparison, checks every sample at 1920×1080 and advances game time by 1/120 second per animation frame. One synchronous pixel read after the grade includes GPU completion and readback overhead. It measures throughput independently of physical display refresh.
- Verdant Nexus and Neo Rebirth use 48-player Resurgence in rain, with six and five vehicles respectively, active beams and the Thousand Sunny loaded at the harbor. Both matches run with bots. The remaining arenas use 12-player TDM. Neon Quay has rain, wet storefronts and repeated BX14 fire every 23 ticks. Spire District uses the sunset avenue, Frost Station the rover view and Testsite the baked arena. Map detail streaming finishes before 120 settling frames and 600 measured intervals. Percentiles use nearest rank. Driver caches were left intact.
- Serve the production build locally. Set `BZ_GPU_SITE` to its URL and `BZ_PLAYWRIGHT` to the Playwright module path if needed, then run `node --test --test-name-pattern='production RTX' test/blockzero-wave27a-gpu-120fps-audit.test.mjs`. For the earlier build use the same harness with `BZ_GPU_BASELINE=1` to collect pre-fix timings without applying the new thresholds.

## Visual checks

The four High WebPs are direct 1920×1080 canvas captures. Inspection against the earlier views found no visible loss of lighting or detail. Actor placement differs between runs. The matrix, capture and swap runs reported zero console, WebGL, HTTP or request errors.

- [Verdant Nexus](verdantnexus-gpu-high.webp) shows rain, separate warm and cool headlights and the helicopter spotlight.
- [Neon Quay](neonquay-rain-gpu-high.webp) shows lit storefronts, rain streaks and sharp puddle reflections.
- [Spire District](spiredistrict-sunset-gpu-high.webp) shows the backlit tower, wet avenue and a tracer between operators.
- [Frost Station](froststation-gpu-high.webp) shows the snow, mountain silhouette, hangar lighting and parked vehicle.

## Verification

- The six Node suites ran 93 tests. 90 passed, none failed and three browser tests were opt-in. The Wave 21D file in this checkout is `blockzero-wave21d-filmic-cyberpunk-shaders.test.mjs`. The two software-only fixtures remained disabled.
- The hardware test passed separately with all 12 cases. This repeat found zero first-shot links, 5.3–8.0 ms first shots, 4.8–7.4 ms p95s and 6.1–12.5 ms p99s. Out of a further 7,200 frames, 82 missed 120 Hz and four missed 60 Hz. The tables above use the original paired comparison.
- Production and worker builds completed with zero warnings. All 19 offline HTMLs were below 2,500,000 bytes in both the public and built directories. The largest was `mosslight.html` at 2,418,872 bytes.
- The import graph had zero cycles across the 100 shipped JavaScript modules and zero within the 76 Block Zero source modules. The broader source tree still has two pre-existing cycles, between Mosslight's simulation and companion and between Starlight's models and generated assets.
