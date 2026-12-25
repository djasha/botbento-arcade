# Block Zero Wave 31A • RTX 5050 at 1920×1080

**The final build missed the 120 Hz target in three of 12 runs.** Verdant Nexus measured 11.2 ms p95 on High and 8.7 ms on Ultra. Neo Rebirth High measured 9.3 ms. All 12 medians exceeded 120 FPS, every first shot linked **zero** new programs, and parked Frost Station used **58 draws** on both presets. The four-map cycle showed **zero growth** in warmed geometry, texture and program counts.

On 25 December 2026, **NVIDIA GeForce RTX 5050, driver 595.112.07** was confirmed by `nvidia-smi` on Linux. Playwright Chromium **161.0.8219.4** reported WebGL2 on `ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 5050/PCIe/SSE2, OpenGL ES 3.2)`. Each audit ran one browser and one arena at a time.

Each comparison reads **[Wave 27A after its fixes](../blockzero-wave27a/README.md) → Wave 30 at `e1db9fb` → Wave 31A after the changes below**. The first value comes from the published receipt. The other two come from complete production runs on this host. Durations are in milliseconds.

## Completed frames

Median FPS is 1,000 divided by p50. Percentiles use nearest rank. Counts use the exact 1/120 and 1/60 second thresholds, with 600 observations per row. Across 7,200 completed frames per build, 120 Hz misses were **51 → 131 → 290** and 60 Hz misses were **2 → 0 → 6**. The host was under heavier load during the final run.

| Arena | Preset | Median FPS | p50 | p95 | p99 | > 8.33 ms | > 16.67 ms |
|---|---|---:|---:|---:|---:|---:|---:|
| Verdant Nexus | High | 204.1 → 196.1 → 149.3 | 4.9 → 5.1 → 6.7 | 6.2 → 7.8 → 11.2 | 9.5 → 9.8 → 14.2 | 9 → 19 → 84 | 1 → 0 → 4 |
| Neo Rebirth | High | 200.0 → 192.3 → 147.1 | 5.0 → 5.2 → 6.8 | 6.6 → 6.8 → 9.3 | 8.7 → 8.9 → 12.3 | 9 → 8 → 62 | 0 → 0 → 1 |
| Neon Quay | High | 294.1 → 285.7 → 222.2 | 3.4 → 3.5 → 4.5 | 4.6 → 4.5 → 5.9 | 6.5 → 6.8 → 8.3 | 2 → 1 → 6 | 0 → 0 → 1 |
| Spire District | High | 217.4 → 212.8 → 178.6 | 4.6 → 4.7 → 5.6 | 6.4 → 6.3 → 7.4 | 7.8 → 8.7 → 9.9 | 3 → 8 → 20 | 0 → 0 → 0 |
| Frost Station | High | 277.8 → 208.3 → 200.0 | 3.6 → 4.8 → 5.0 | 5.1 → 6.2 → 7.4 | 7.5 → 8.0 → 9.4 | 4 → 4 → 11 | 1 → 0 → 0 |
| Testsite | High | 250.0 → 196.1 → 192.3 | 4.0 → 5.1 → 5.2 | 5.0 → 6.6 → 6.9 | 6.6 → 8.0 → 8.9 | 2 → 4 → 10 | 0 → 0 → 0 |
| Verdant Nexus | Ultra | 222.2 → 172.4 → 156.3 | 4.5 → 5.8 → 6.4 | 5.7 → 8.8 → 8.7 | 8.3 → 12.1 → 12.2 | 6 → 34 → 41 | 0 → 0 → 0 |
| Neo Rebirth | Ultra | 204.1 → 172.4 → 163.9 | 4.9 → 5.8 → 6.1 | 6.3 → 8.0 → 7.7 | 9.0 → 9.6 → 9.4 | 8 → 20 → 16 | 0 → 0 → 0 |
| Neon Quay | Ultra | 285.7 → 243.9 → 222.2 | 3.5 → 4.1 → 4.5 | 4.4 → 6.4 → 6.3 | 6.1 → 8.3 → 7.5 | 0 → 5 → 3 | 0 → 0 → 0 |
| Spire District | Ultra | 217.4 → 185.2 → 175.4 | 4.6 → 5.4 → 5.7 | 6.0 → 7.8 → 7.9 | 7.8 → 10.0 → 9.5 | 4 → 20 → 22 | 0 → 0 → 0 |
| Frost Station | Ultra | 243.9 → 208.3 → 204.1 | 4.1 → 4.8 → 4.9 | 5.9 → 6.2 → 6.1 | 7.5 → 7.7 → 7.8 | 3 → 5 → 5 | 0 → 0 → 0 |
| Testsite | Ultra | 256.4 → 204.1 → 200.0 | 3.9 → 4.9 → 5.0 | 5.5 → 6.7 → 6.9 | 7.0 → 8.1 → 8.9 | 1 → 3 → 10 | 0 → 0 → 0 |

## First tick and first fire

Verdant Nexus’s first `match.step` fell from **408.8 to 14.4 ms on High** and **363.3 to 10.7 ms on Ultra** in Chromium. [Wave 28C](../blockzero-wave28c/README.md) measured a 5.594 ms median in five fresh Node processes. The browser measurements confirm the large startup improvement, though neither reached 5.6 ms.

The first draw runs during loading. Link wait sums synchronous time in `getProgramInfoLog` during that draw. The first shot on tick 31 includes the weapon event, simulation, rendering and synchronized readback. Link counts come from `gl.linkProgram`. The two links during the final 600-frame samples occurred on Verdant, one per preset, well after the first shot.

| Arena | Preset | Draw 1 | Link wait | Draw links | Tick 1 | Shot 1 | Shot links | Sample links |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Verdant Nexus | High | 381.2 → 362.4 → 433.1 | 67.3 → 27.9 → 41.7 | 2 → 2 → 2 | 408.8 → 11.7 → 14.4 | 5.1 → 5.9 → 6.3 | 0 → 0 → 0 | 0 → 1 → 1 |
| Neo Rebirth | High | 257.0 → 250.1 → 298.1 | 27.5 → 26.8 → 25.2 | 2 → 4 → 2 | 29.1 → 8.4 → 7.7 | 4.9 → 9.1 → 7.4 | 0 → 0 → 0 | 1 → 0 → 0 |
| Neon Quay | High | 307.4 → 245.2 → 323.7 | 27.4 → 25.3 → 30.3 | 2 → 2 → 2 | 18.2 → 6.7 → 7.5 | 6.9 → 5.1 → 7.0 | 0 → 0 → 0 | 0 → 0 → 0 |
| Spire District | High | 292.6 → 259.1 → 303.9 | 29.6 → 29.4 → 31.2 | 3 → 3 → 3 | 6.1 → 3.6 → 6.6 | 7.6 → 5.5 → 5.5 | 0 → 0 → 0 | 0 → 0 → 0 |
| Frost Station | High | 328.1 → 328.2 → 289.5 | 26.8 → 29.4 → 29.6 | 3 → 3 → 3 | 12.7 → 6.3 → 10.5 | 8.0 → 5.9 → 4.8 | 0 → 0 → 0 | 1 → 0 → 0 |
| Testsite | High | 357.5 → 415.3 → 394.8 | 36.3 → 23.4 → 33.6 | 5 → 5 → 5 | 10.2 → 10.0 → 6.5 | 4.7 → 8.5 → 6.9 | 0 → 0 → 0 | 0 → 0 → 0 |
| Verdant Nexus | Ultra | 349.5 → 356.0 → 400.4 | 53.5 → 34.0 → 62.3 | 2 → 2 → 2 | 363.3 → 10.7 → 10.7 | 5.4 → 5.9 → 7.1 | 0 → 0 → 0 | 0 → 1 → 1 |
| Neo Rebirth | Ultra | 290.3 → 294.0 → 296.1 | 34.0 → 34.2 → 32.1 | 2 → 2 → 2 | 27.7 → 15.9 → 7.2 | 5.4 → 6.2 → 6.5 | 0 → 0 → 0 | 1 → 0 → 0 |
| Neon Quay | Ultra | 291.0 → 311.8 → 278.3 | 28.7 → 32.5 → 32.5 | 2 → 2 → 2 | 14.3 → 10.9 → 8.3 | 4.4 → 7.3 → 7.5 | 0 → 0 → 0 | 0 → 0 → 0 |
| Spire District | Ultra | 323.7 → 324.5 → 332.0 | 34.2 → 35.5 → 36.0 | 3 → 3 → 3 | 7.3 → 15.8 → 8.4 | 5.8 → 7.4 → 7.4 | 0 → 0 → 0 | 0 → 0 → 0 |
| Frost Station | Ultra | 311.5 → 298.5 → 296.9 | 52.8 → 34.3 → 35.7 | 3 → 3 → 3 | 16.5 → 5.7 → 7.2 | 8.6 → 6.0 → 5.6 | 0 → 0 → 0 | 1 → 0 → 0 |
| Testsite | Ultra | 348.7 → 382.4 → 414.3 | 45.7 → 35.9 → 41.4 | 5 → 5 → 5 | 7.5 → 11.1 → 12.9 | 7.4 → 5.4 → 5.4 | 0 → 0 → 0 | 0 → 0 → 0 |

## Draws and resources

Calls and triangles are medians for the whole frame including shadows and post-processing. Geometries, textures and programs are end-of-run Three.js counters. Streaming and actor visibility can vary between runs.

| Arena | Preset | Calls | Triangles | Geometries | Textures | Programs |
|---|---|---:|---:|---:|---:|---:|
| Verdant Nexus | High | 87 → 87 → 87 | 525,377 → 515,984 → 515,984 | 74 → 77 → 77 | 126 → 126 → 126 | 145 → 146 → 146 |
| Neo Rebirth | High | 92 → 92 → 92 | 832,966 → 884,887 → 884,887 | 85 → 83 → 83 | 127 → 127 → 127 | 147 → 148 → 148 |
| Neon Quay | High | 61 → 61 → 61 | 379,855 → 379,855 → 379,855 | 51 → 51 → 51 | 102 → 102 → 102 | 106 → 106 → 106 |
| Spire District | High | 54 → 54 → 54 | 779,900 → 779,900 → 779,900 | 46 → 46 → 46 | 116 → 116 → 116 | 109 → 109 → 109 |
| Frost Station | High | 77 → 72 → 72 | 507,512 → 524,472 → 524,472 | 73 → 65 → 65 | 120 → 120 → 120 | 121 → 122 → 122 |
| Testsite | High | 81 → 80 → 80 | 1,212,069 → 1,326,714 → 1,326,714 | 63 → 63 → 63 | 142 → 142 → 142 | 137 → 137 → 137 |
| Verdant Nexus | Ultra | 87 → 87 → 87 | 525,377 → 515,984 → 515,984 | 74 → 77 → 77 | 126 → 126 → 126 | 145 → 146 → 146 |
| Neo Rebirth | Ultra | 92 → 92 → 92 | 832,966 → 884,887 → 884,887 | 85 → 83 → 83 | 127 → 127 → 127 | 147 → 148 → 148 |
| Neon Quay | Ultra | 61 → 61 → 61 | 379,855 → 379,855 → 379,855 | 51 → 51 → 51 | 102 → 102 → 102 | 106 → 106 → 106 |
| Spire District | Ultra | 54 → 54 → 54 | 779,900 → 779,900 → 779,900 | 46 → 46 → 46 | 116 → 116 → 116 | 109 → 109 → 109 |
| Frost Station | Ultra | 77 → 72 → 72 | 507,512 → 524,472 → 524,472 | 73 → 65 → 65 | 120 → 120 → 120 | 121 → 122 → 122 |
| Testsite | Ultra | 81 → 80 → 80 | 1,212,069 → 1,326,714 → 1,326,714 | 63 → 63 → 63 | 142 → 142 → 142 | 137 → 137 → 137 |

The **Frost Station ≤65** guard uses the Wave 23A rover camera with actors hidden, four frames into a fresh match. Both presets measured **62 → 58 → 58** draws. The longer High residency check settled at 58 calls and 204,557 triangles. The combat medians above include players.

## Where the budget went

The original Wave 30 production run cleared 8.33 ms at p95 in **11 of 12** cases. Verdant Nexus Ultra missed at **8.8 ms**. Three independent repeats on that build gave 8.5, 8.2 and 7.8 ms. In a separate instrumented run, 600 valid, non-disjoint `EXT_disjoint_timer_query_webgl2` samples measured **2.615 ms median and 2.878 ms p95** of GPU work while completed frames reached **8.4 ms p95**. The wall-clock interval also includes simulation, browser scheduling, submission and synchronized readback. This evidence does not isolate the new shaders as the cause of the missed frames.

- [Verdant road](../../../src/games/blockzero/world.js) now renders after opaque vehicles and operators so the depth test can reject covered road fragments. In the parked fleet view, 100 interleaved Ultra GPU measurements per order gave **2.163 → 2.145 ms** median for the render. Full 1920×1080 RGBA comparisons matched byte for byte in the fleet, harbor and wooded shoreline views. Moving the water changed pixels in the harbor, so its order stayed unchanged.
- The road-only matrix still measured **8.8 ms** p95 on Verdant Ultra, with 11 of 12 cases inside budget, 186 late frames at 120 Hz, three at 60 Hz and zero first-shot links. The [operator material](../../../src/games/blockzero/operators.js) now uses the compact Wave 30C program key for atlas, studio and low-detail variants. Three.js still keys the texture slots. This avoids embedding the sampling shader in the key and restores the Wave 30C cache-key check without changing the shader output.
- The final run cleared **9 of 12** cases. The host's one-minute load average was 20.16 at the start of that run. The measured change to isolated GPU time is small compared with the variation across runs. The measurements do not demonstrate a sustained 120 Hz result or a net improvement in completed frame time.

## Three passes through four maps

One WebGL2 context ran High TDM with seed 271. Each pass started Verdant Nexus, Neon Quay, Frost Station and Spire District in that order, with the observer stationary and actors inactive. Loading samples were taken at the first renderer compile for the next map. Mounted samples followed detail streaming, 950 ms of settling and 120 observer frames with synchronized readback. Each cell gives **geometries / textures / programs**.

| Arena | Loading, passes 2 and 3 | Mounted 1 | Mounted 2 | Mounted 3 | Growth 2 → 3 |
|---|---|---|---|---|---|
| Verdant Nexus | 23 / 41 / 7 | 68 / 126 / 139 | 69 / 129 / 141 | 69 / 129 / 141 | 0 / 0 / 0 |
| Neon Quay | 22 / 46 / 7 | 60 / 118 / 108 | 60 / 118 / 108 | 60 / 118 / 108 | 0 / 0 / 0 |
| Frost Station | 30 / 47 / 7 | 66 / 126 / 124 | 66 / 126 / 124 | 66 / 126 / 124 | 0 / 0 / 0 |
| Spire District | 26 / 47 / 7 | 59 / 130 / 111 | 59 / 130 / 111 | 59 / 130 / 111 | 0 / 0 / 0 |

Verdant's counters grew on the first return. Loading and mounted counts then held steady across all four maps. These counters cover Three.js resources. Driver-private VRAM allocations are outside their scope.

## Native visual checks

Each link opens a single High play-mode frame exported directly from the RTX 5050 WebGL2 canvas at **1920×1080**, WebP quality 0.965. All four were inspected at native resolution. The three waterfront compositions use a temporary copy of the map's animated flag assembly beside the water. The cars and operators were posed for visibility. The staging affected only the photo sessions. The benchmark used the original maps and cameras. Verdant and Neon were captured after the road change, Coastal and Frost after the operator key change.

| Capture | Visible effects | Camera → target, vertical field of view |
|---|---|---|
| [Verdant Nexus](verdantnexus-12pillar-rtx5050.webp) | Caustics in the shallows, backlit foliage and woven flags, wet road, carbon Terzo and Quadra with Fresnel rims and cool and warm `hotCore` lamps | (−126, 1.83, 219.55) → (−138, 1.92, 225.05), 58° |
| [Neon Quay](neonquay-12pillar-rtx5050.webp) | Diagonal rain, amber puddles beside dry concrete, turquoise canal caustics, uplit woven flags, hot street lamps and two rim-lit operators. This arena has no drivable vehicle spawns. | (9.05, 3.42, 31.85) → (21.65, 2.54, 36.5), 70° |
| [Coastal Meridian](coastalmeridian-12pillar-rtx5050.webp) | Thousand Sunny, sparkling turquoise water and caustics, golden Mie haze on the horizon and backlit cloth | (5.1, 3.22, 35) → (−17.8, 7.3, 56.2), 78° |
| [Frost Station](froststation-12pillar-rtx5050.webp) | Ice-blue subsurface scattering on the snow and boulders, backlit roof flags and a glowing thermal doorway. This angle took 61 draws. | (−4.8, 2.17, −22.95) → (1.52, 5.2, −7.9), 68° |

For the flag copies, (x, y, z, yaw in radians) was (−146, 0, 219.2, 1.87) on Verdant, (21.16, 1.064, 39.02, −π) on Neon and (−5.6, 0, 35.74, 2.8) on Coastal. Frost retained the original roof flags. The Terzo and Quadra used (−130.55, 0.045, 225.5, −0.33) and (−135.9, 0.045, 224.95, −1.17). The two operators used (14.54, 0, 31.46, −0.84) and (17.55, 0, 28.58, 2.30).

## Wave 26A shadow cache

The [SwiftShader fixture](../../../test/blockzero-wave26a-rain-headlights-tracers.test.mjs) reproduced **53 calls against an expected 47** on Neon Quay. Counting depth submissions showed that camera placement refreshed the cascades and the previous caster state forced one more refresh on the second frame. Menu mode then reused the cached maps. An extra zero-delta frame after placement consumes that refresh before the measured play frame and before injecting combat effects.

| View | Play 1 / 2 / 3 / menu draws | Depth submissions in those frames | Measured play / dry |
|---|---|---|---|
| Neon Quay | 53 / 53 / 47 / 46 | 6 / 6 / 0 / 0 | 47 / 46 |
| Frost Station | 64 / 64 / 58 / 58 | 6 / 6 / 0 / 0 | 58 / 58 |
| Verdant Nexus | 80 / 80 / 79 / 78 | 2 / 2 / 0 / 0 | 79 / 78 |
| Combat | 58 / 58 / 61 / 60 | 8 / 8 / 8 / 8 | 61 / 60 |

The rain, dry-frame, six-beam, positive tracer peak and ≤65 draw checks are unchanged. The fixture also accepts `BZ_PLAYWRIGHT=1` to load the installed Playwright package and continues to accept a module path.

## Method and verification

The unchanged [Wave 27A hardware harness](../../../test/blockzero-wave27a-gpu-120fps-audit.test.mjs) opened a fresh page per arena and preset on a locally served production build. It used hardware EGL, seed 271, fixed observer cameras, scale 1, SMAA, motion, shadows and bloom. Software rasterization, vsync and the browser frame cap were disabled. Every timed drawing buffer was 1920×1080. Each animation frame advanced simulation by 1/120 second. After detail streaming, a 950 ms delay and 120 settling frames, each of the next 600 intervals ended with a synchronous one-pixel read after grading. These are uncapped completed-frame intervals. The harness asserts a 60 Hz p95 ceiling. This audit separately evaluates the tighter 120 Hz budget.

Verdant Nexus and Neo Rebirth ran 48-player Resurgence in rain with bots, six and five vehicles respectively, active beams and the ship loaded. The other arenas used 12-player TDM. Neon Quay repeated BX14 fire every 23 ticks after the first shot. To repeat the matrix, serve the production build locally and set `BZ_GPU_SITE` to its URL. Use a resolvable Playwright install or set `BZ_PLAYWRIGHT` to the module path.

```sh
env -u VITE_ARCADE_SERVICE npm run build
env -u VITE_ARCADE_SERVICE npm run worker
node --test --test-name-pattern='production RTX' test/blockzero-wave27a-gpu-120fps-audit.test.mjs
BZ_PLAYWRIGHT=1 node --test test/blockzero-wave26a-rain-headlights-tracers.test.mjs
node --test test/blockzero-wave27a-gpu-120fps-audit.test.mjs test/blockzero-wave30a-water-caustics-sss-atmosphere.test.mjs test/blockzero-wave30b-flags-and-fixtures-sss.test.mjs test/blockzero-wave30c-fresnel-rim-ao-hotcore.test.mjs
```

- The Wave 26A suite passed **9/9** with SwiftShader. The four other suites ran without the hardware URL and reported **40 passed, 5 opt-in skips, 0 failures**. The production RTX case ran separately.
- Production and worker builds completed with zero Vite warnings. Static imports and re-exports across 106 shipped JavaScript modules produced 317 edges, zero missing targets and zero cycles. All 20 built offline HTML files were below 2,500,000 bytes. The largest was `mosslight.html` at 2,468,446 bytes. Block Zero was 1,562,973 bytes.

### Browser incident and stopping point

During capture setup, Chromium blocked a new WebGL context on a scouting page. That session was closed. All four retained captures, three complete matrices and the residency check finished before the final diagnostic. A separate repeat restricted to CPU cores 0–7 encountered a framebuffer failure, an abandoned graphics context and a Chromium GPU-process exit (8704) with `CONTEXT_LOST_WEBGL`. The host's one-minute load average reached 142.09. The audit browser was terminated and no Chromium process remained on the RTX. No further browser runs were attempted. That partial repeat is excluded from all tables. `nvidia-smi` responded and the kernel log showed no NVIDIA Xid. The cause remains undetermined. No system settings were changed and the host was not rebooted.
