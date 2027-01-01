# Block Zero Wave 35A · RTX 5050 at 1920×1080

**Eight of twelve runs met the 8.33 ms p95 target on both Wave 35A builds.** The final misses were Verdant Nexus at 9.5 ms High and 8.9 ms Ultra, and Neo Rebirth at 9.1 ms High and 9.3 ms Ultra. Every median exceeded 120 FPS. The changes removed the two observed in-match shader links and saved 7.91 MiB of SMAA edge storage at 1080p. The results show no overall 120 Hz improvement.

| Measure | [Wave 31A final](../blockzero-wave31a/README.md) | Wave 35A baseline | Wave 35A final |
|---|---:|---:|---:|
| Rows at or below 8.33 ms p95 | 9/12 | 8/12 | 8/12 |
| Frames over 1/120 s (out of 7,200) | 290 | 358 | 385 |
| Frames over 1/60 s (out of 7,200) | 6 | 10 | 1 |
| Links on the first shot / during sampling | 0 / 2 | 0 / 2 | 0 / 0 |
| Parked Frost Station draws, High / Ultra | 58 / 58 | 58 / 58 | 58 / 58 |
| Pass 2 → 3 growth per map, geometries / textures / programs | 0 / 0 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

## Conditions

On 1 January 2027, `nvidia-smi` on DOMI reported **NVIDIA GeForce RTX 5050**, driver **595.112.07**, 8,151 MiB total. Playwright Chromium **161.0.8219.4** reported WebGL2 on `ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 5050/PCIe/SSE2, OpenGL ES 3.2)`. The baseline was [43ae81d](https://github.com/djasha/botbento-arcade/commit/43ae81d4d893bf19b9494aeb02593f092713a54d). The final production build changed only [post.js](../../../src/games/blockzero/post.js).

Only one audit browser and one arena ran at a time. A temporary Playwright adapter closed Chromium between matrix rows. Each residency cycle intentionally retained one context across all twelve mounts. At preflight the driver reported 5,550 MiB in use, including 5,390 MiB for a resident `llama-server` with no observed SM activity in the preflight samples. WPE and desktop processes were also present. No unrelated process or system setting was changed. The median one-minute load at row start rose from 8.09 to 10.62. Wave 31A recorded 20.16 at matrix start. These were separate runs under variable host load.

Both builds used the same [Wave 27A production measurement](../../../test/blockzero-wave27a-gpu-120fps-audit.test.mjs) as Wave 31A, served from `dist` on `127.0.0.1`. Each row used a fresh page, seed 271, a fixed observer, hardware EGL, scale and DPR 1, SMAA, motion, shadows and bloom. Software rasterization, vsync and the browser frame cap were disabled. The adaptive scaler stayed out of the measurement. **Every measured drawing buffer was 1920×1080.**

Verdant and Neo ran 48-player Resurgence with bots, rain, ship, beams and six or five vehicles respectively. The other four ran 12-player TDM. BX14 fire started on tick 31 and repeated every 23 ticks on Neon. After detail streaming, 950 ms of settling and 120 warm-up frames, each of 600 intervals ended with a synchronous one-pixel read after grading. Simulation advanced by 1/120 s per frame. These are uncapped completion intervals, including browser scheduling and readback. They do not measure display presentation.

## Completed frames

Triples read **Wave 31A final → Wave 35A baseline → Wave 35A final**. Durations are milliseconds. Percentiles use nearest rank. Median FPS is 1,000 divided by p50. Late counts use the exact 1/120 and 1/60 second intervals. The existing 60 Hz p95 assertion passed in both matrices. The table applies the additional 120 Hz target.

| Arena | Preset | Median FPS | p50 | p95 | p99 | > 8.33 ms | > 16.67 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 149.3 → 158.7 → 158.7 | 6.7 → 6.3 → 6.3 | 11.2 → 9.4 → 9.5 | 14.2 → 13.2 → 12.7 | 84 → 80 → 84 | 4 → 3 → 0 |
| Neo Rebirth | High | 147.1 → 156.2 → 158.7 | 6.8 → 6.4 → 6.3 | 9.3 → 9.0 → 9.1 | 12.3 → 11.2 → 10.5 | 62 → 54 → 58 | 1 → 1 → 0 |
| Neon Quay | High | 222.2 → 222.2 → 238.1 | 4.5 → 4.5 → 4.2 | 5.9 → 6.0 → 6.1 | 8.3 → 8.2 → 7.7 | 6 → 6 → 4 | 1 → 1 → 0 |
| Spire District | High | 178.6 → 169.5 → 175.4 | 5.6 → 5.9 → 5.7 | 7.4 → 8.0 → 7.4 | 9.9 → 10.2 → 9.9 | 20 → 22 → 18 | 0 → 0 → 0 |
| Frost Station | High | 200.0 → 204.1 → 212.8 | 5.0 → 4.9 → 4.7 | 7.4 → 6.4 → 6.4 | 9.4 → 9.3 → 9.2 | 11 → 12 → 13 | 0 → 1 → 0 |
| Testsite | High | 192.3 → 196.1 → 196.1 | 5.2 → 5.1 → 5.1 | 6.9 → 6.8 → 6.9 | 8.9 → 8.5 → 8.6 | 10 → 7 → 11 | 0 → 0 → 0 |
| Verdant Nexus | Ultra | 156.3 → 158.7 → 163.9 | 6.4 → 6.3 → 6.1 | 8.7 → 9.3 → 8.9 | 12.2 → 12.1 → 11.0 | 41 → 80 → 63 | 0 → 1 → 0 |
| Neo Rebirth | Ultra | 163.9 → 151.5 → 156.3 | 6.1 → 6.6 → 6.4 | 7.7 → 8.9 → 9.3 | 9.4 → 10.5 → 11.6 | 16 → 49 → 68 | 0 → 2 → 0 |
| Neon Quay | Ultra | 222.2 → 217.4 → 217.4 | 4.5 → 4.6 → 4.6 | 6.3 → 6.3 → 6.0 | 7.5 → 8.6 → 8.2 | 3 → 9 → 6 | 0 → 1 → 0 |
| Spire District | Ultra | 175.4 → 175.4 → 169.5 | 5.7 → 5.7 → 5.9 | 7.9 → 7.8 → 8.3 | 9.5 → 10.4 → 10.1 | 22 → 22 → 30 | 0 → 0 → 0 |
| Frost Station | Ultra | 204.1 → 208.3 → 196.1 | 4.9 → 4.8 → 5.1 | 6.1 → 6.4 → 7.2 | 7.8 → 8.6 → 9.9 | 5 → 9 → 13 | 0 → 0 → 0 |
| Testsite | Ultra | 200.0 → 192.3 → 185.2 | 5.0 → 5.2 → 5.4 | 6.9 → 6.7 → 7.5 | 8.9 → 8.6 → 10.0 | 10 → 8 → 17 | 0 → 0 → 1 |

### Host load at the start of each completed-frame run

| Arena | Preset | Baseline 1 / 5 / 15 min | Final 1 / 5 / 15 min |
| --- | --- | ---: | ---: |
| Verdant Nexus | High | 7.14 / 7.38 / 8.00 | 10.39 / 8.79 / 8.41 |
| Neo Rebirth | High | 7.19 / 7.39 / 7.99 | 10.22 / 8.84 / 8.43 |
| Neon Quay | High | 7.47 / 7.44 / 8.00 | 9.64 / 8.74 / 8.40 |
| Spire District | High | 7.77 / 7.51 / 8.02 | 9.00 / 8.63 / 8.37 |
| Frost Station | High | 8.01 / 7.57 / 8.03 | 10.58 / 8.97 / 8.48 |
| Testsite | High | 8.01 / 7.58 / 8.03 | 10.13 / 8.91 / 8.46 |
| Verdant Nexus | Ultra | 8.17 / 7.63 / 8.04 | 10.65 / 9.06 / 8.52 |
| Neo Rebirth | Ultra | 9.22 / 7.87 / 8.12 | 11.37 / 9.27 / 8.59 |
| Neon Quay | Ultra | 9.08 / 7.89 / 8.12 | 10.85 / 9.23 / 8.58 |
| Spire District | Ultra | 9.40 / 7.97 / 8.15 | 11.18 / 9.32 / 8.62 |
| Frost Station | Ultra | 9.43 / 8.02 / 8.16 | 11.17 / 9.38 / 8.64 |
| Testsite | Ultra | 9.58 / 8.11 / 8.19 | 10.97 / 9.40 / 8.66 |

## Where time went

Separate instrumented repeats used 600 valid, non-disjoint `EXT_disjoint_timer_query_webgl2` queries per row. Each query started at the post pipeline's renderer counter reset and ended after the final grade, before readback. Results were collected after the sample. This kept queries out of the completed-frame matrix. Wave 31A published only a separate Verdant Ultra GPU diagnostic on its earlier build.

Pairs below read **Wave 35A baseline → final**. Gap runs from the previous completed read to the next live frame. Game includes simulation, theatre updates and HUD before the post pipeline. World covers submission through the world render including shadows. Read measures the blocking pixel read. GPU work overlaps submission and readback. Percentiles of these components cannot be summed. Load is the one-minute host average at the start of each diagnostic.

| Arena | Preset | GPU p50 | GPU p95 | Gap p95 | Game p95 | World p95 | Read p95 | Load |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 2.452 → 2.454 | 3.085 → 3.263 | 3.0 → 2.9 | 1.9 → 2.0 | 1.6 → 1.6 | 3.9 → 4.1 | 10.10 → 11.41 |
| Neo Rebirth | High | 2.415 → 2.531 | 2.998 → 3.203 | 2.5 → 2.3 | 2.0 → 2.0 | 1.6 → 1.5 | 4.1 → 4.1 | 10.01 → 11.20 |
| Neon Quay | High | 1.686 → 1.855 | 2.077 → 2.671 | 0.9 → 1.0 | 1.1 → 1.3 | 0.9 → 1.1 | 3.1 → 3.5 | 9.48 → 11.01 |
| Spire District | High | 2.829 → 2.751 | 3.367 → 3.753 | 1.2 → 1.3 | 1.2 → 1.3 | 1.0 → 1.2 | 4.4 → 4.9 | 9.28 → 10.93 |
| Frost Station | High | 1.809 → 1.946 | 2.402 → 2.713 | 1.1 → 1.1 | 1.3 → 1.5 | 1.3 → 1.5 | 3.3 → 3.5 | 8.69 → 11.12 |
| Testsite | High | 2.298 → 2.529 | 2.926 → 3.516 | 1.0 → 1.3 | 1.1 → 1.4 | 1.3 → 1.8 | 3.7 → 4.0 | 8.56 → 11.80 |
| Verdant Nexus | Ultra | 2.597 → 2.820 | 3.410 → 3.875 | 3.0 → 3.4 | 3.0 → 3.0 | 1.6 → 2.0 | 4.3 → 4.7 | 9.05 → 12.43 |
| Neo Rebirth | Ultra | 2.567 → 2.899 | 3.090 → 3.868 | 2.9 → 3.0 | 1.9 → 2.2 | 1.4 → 1.7 | 4.4 → 5.4 | 8.51 → 13.05 |
| Neon Quay | Ultra | 1.850 → 1.858 | 2.386 → 2.556 | 0.9 → 1.0 | 1.1 → 1.3 | 1.0 → 1.1 | 3.7 → 3.4 | 8.04 → 12.63 |
| Spire District | Ultra | 2.861 → 3.005 | 3.878 → 3.944 | 1.2 → 1.1 | 1.1 → 1.2 | 0.9 → 1.1 | 4.7 → 4.9 | 7.58 → 12.46 |
| Frost Station | Ultra | 1.919 → 1.849 | 2.343 → 2.362 | 1.1 → 1.1 | 1.3 → 1.3 | 1.3 → 1.4 | 3.3 → 3.1 | 7.77 → 12.26 |
| Testsite | Ultra | 2.314 → 2.458 | 2.784 → 3.137 | 1.0 → 1.1 | 1.1 → 1.3 | 1.4 → 1.6 | 3.6 → 3.5 | 8.11 → 11.93 |

The four slower Resurgence runs spent substantial time outside the GPU query. On baseline Verdant High, the median gap was 0.8 ms overall and 2.9 ms for late frames. Median GPU time was 2.452 ms in both groups. Radar refreshes coincided with 25 of the 63 late frames in that diagnostic, across 120 refreshes. This points to a mix of scheduling and game work. It does not isolate a driver or fragment-shader bottleneck.

### Optimization checks

- **Projectile shadows.** A High trace on Verdant (load 7.39) caught the first airborne grenade switching Three's shared depth material to instancing on tick 420. The next cascade then linked another static proxy variant under the active light count. In the separate timer runs those link frames took 12.3 ms on High and 14.2 ms on Ultra. The four projectile batches now use the existing precompiled depth material directly. A forced grenade on Verdant and Neo drew both cascades, with one link on the shared path and zero on the dedicated path. Switching paths on the same frame changed zero RGBA bytes. The forced checks ran at loads 9.47 / 9.19 before and 9.71 / 9.81 after. No new programs linked during either final Verdant sample.
- **SMAA storage.** The weight shader only reads red and green from the edge texture. With `EXT_color_buffer_float`, RG16F retains both half floats, linear filtering and native resolution. The weight and resolve buffers retain all four channels. Other devices retain the original format. Edge storage falls from 16,588,800 to 8,294,400 bytes per 1080p target before driver overhead. This is a calculated allocation saving, independent of the number of texture objects.
- **Radar experiment excluded.** Culling distant wall segments before the circular clip changed a few antialiased channels in 3 of 240 Verdant and 5 of 240 Neo radar comparisons (loads 8.06 and 7.89). The largest channel difference was two. The HUD, refresh cadence and radar resolution stayed unchanged.

The following isolated Ultra comparisons alternated the order of RGBA16F and RG16F for 100 samples each on a fixed scene. The timer encloses the three SMAA passes. Three scene frames and one grenade frame per map matched byte for byte at 1920×1080. The savings are small relative to whole-frame variance.

| Arena | Load | SMAA GPU p50, ms | SMAA GPU p95, ms |
|---|---:|---:|---:|
| Verdant Nexus | 8.36 | 0.1733 → 0.1684 | 0.1748 → 0.1696 |
| Neo Rebirth | 8.57 | 0.1753 → 0.1692 | 0.1772 → 0.1709 |
| Spire District | 9.01 | 0.2265 → 0.2133 | 0.2295 → 0.2161 |
| Neon Quay | 9.09 | 0.1879 → 0.1814 | 0.8317 → 0.7116 |

## First tick, first shot and compilation

Triples use the same three builds as the completed-frame table. Draw 1 is under the loading card. Link wait sums time in `getProgramInfoLog` in that draw. Tick 1 measures the first `match.step`. Shot 1 includes the event, update, render and synchronized readback. The link columns count calls to `gl.linkProgram`. A zero link count does not guarantee a fast first shot.

| Arena | Preset | Draw 1 | Link wait | Draw links | Tick 1 | Shot 1 | Shot links | Sample links |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 433.1 → 323.1 → 359.3 | 41.7 → 24.7 → 30.5 | 2 → 2 → 2 | 14.4 → 11.8 → 4.6 | 6.3 → 5.8 → 8.4 | 0 → 0 → 0 | 1 → 1 → 0 |
| Neo Rebirth | High | 298.1 → 276.7 → 273.4 | 25.2 → 27.5 → 28.9 | 2 → 2 → 2 | 7.7 → 11.0 → 5.6 | 7.4 → 5.6 → 6.0 | 0 → 0 → 0 | 0 → 0 → 0 |
| Neon Quay | High | 323.7 → 285.1 → 295.5 | 30.3 → 29.4 → 27.0 | 2 → 2 → 2 | 7.5 → 8.3 → 9.6 | 7.0 → 8.5 → 5.3 | 0 → 0 → 0 | 0 → 0 → 0 |
| Spire District | High | 303.9 → 356.5 → 257.0 | 31.2 → 28.7 → 24.7 | 3 → 3 → 3 | 6.6 → 2.9 → 7.9 | 5.5 → 5.8 → 7.9 | 0 → 0 → 0 | 0 → 0 → 0 |
| Frost Station | High | 289.5 → 276.6 → 258.4 | 29.6 → 30.5 → 30.6 | 3 → 3 → 3 | 10.5 → 7.6 → 6.7 | 4.8 → 7.2 → 12.2 | 0 → 0 → 0 | 0 → 0 → 0 |
| Testsite | High | 394.8 → 447.1 → 452.4 | 33.6 → 27.3 → 32.9 | 5 → 5 → 5 | 6.5 → 8.8 → 9.5 | 6.9 → 5.7 → 10.6 | 0 → 0 → 0 | 0 → 0 → 0 |
| Verdant Nexus | Ultra | 400.4 → 325.5 → 329.8 | 62.3 → 33.2 → 33.1 | 2 → 2 → 2 | 10.7 → 4.3 → 5.7 | 7.1 → 7.0 → 6.6 | 0 → 0 → 0 | 1 → 1 → 0 |
| Neo Rebirth | Ultra | 296.1 → 324.1 → 278.9 | 32.1 → 42.1 → 35.4 | 2 → 2 → 2 | 7.2 → 11.1 → 10.8 | 6.5 → 5.6 → 8.9 | 0 → 0 → 0 | 0 → 0 → 0 |
| Neon Quay | Ultra | 278.3 → 279.7 → 306.3 | 32.5 → 37.1 → 39.2 | 2 → 2 → 2 | 8.3 → 7.4 → 11.2 | 7.5 → 7.2 → 8.6 | 0 → 0 → 0 | 0 → 0 → 0 |
| Spire District | Ultra | 332.0 → 324.2 → 330.8 | 36.0 → 42.2 → 43.2 | 3 → 3 → 3 | 8.4 → 4.3 → 4.6 | 7.4 → 6.6 → 6.1 | 0 → 0 → 0 | 0 → 0 → 0 |
| Frost Station | Ultra | 296.9 → 281.3 → 332.1 | 35.7 → 37.2 → 42.5 | 3 → 3 → 3 | 7.2 → 7.3 → 13.0 | 5.6 → 5.6 → 7.5 | 0 → 0 → 0 | 0 → 0 → 0 |
| Testsite | Ultra | 414.3 → 492.7 → 499.1 | 41.4 → 37.8 → 39.9 | 5 → 5 → 5 | 12.9 → 5.3 → 4.9 | 5.4 → 7.8 → 8.1 | 0 → 0 → 0 | 0 → 0 → 0 |

## Draws and residency

Triples use the same build order. Draw and triangle counts are whole-frame medians, including shadows and post. The other columns are end-of-match Three.js counters. Visibility and streaming can vary. No median draw count changed. Verdant retained one fewer program per preset than on the Wave 35A baseline.

| Arena | Preset | Draws | Triangles | Geometries | Textures | Programs |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 87 → 87 → 87 | 515,984 → 535,811 → 515,984 | 77 → 77 → 77 | 126 → 126 → 126 | 146 → 148 → 147 |
| Neo Rebirth | High | 92 → 92 → 92 | 884,887 → 884,887 → 884,887 | 83 → 83 → 83 | 127 → 127 → 127 | 148 → 150 → 150 |
| Neon Quay | High | 61 → 61 → 61 | 379,855 → 380,051 → 378,600 | 51 → 51 → 51 | 102 → 102 → 102 | 106 → 108 → 108 |
| Spire District | High | 54 → 54 → 54 | 779,900 → 779,900 → 779,900 | 46 → 46 → 46 | 116 → 116 → 116 | 109 → 111 → 111 |
| Frost Station | High | 72 → 72 → 72 | 524,472 → 524,472 → 524,472 | 65 → 65 → 65 | 120 → 120 → 120 | 122 → 124 → 124 |
| Testsite | High | 80 → 80 → 80 | 1,326,714 → 1,326,714 → 1,326,714 | 63 → 63 → 63 | 142 → 142 → 142 | 137 → 139 → 139 |
| Verdant Nexus | Ultra | 87 → 87 → 87 | 515,984 → 515,984 → 515,984 | 77 → 77 → 77 | 126 → 126 → 126 | 146 → 148 → 147 |
| Neo Rebirth | Ultra | 92 → 92 → 92 | 884,887 → 884,887 → 884,887 | 83 → 83 → 83 | 127 → 127 → 127 | 148 → 150 → 150 |
| Neon Quay | Ultra | 61 → 61 → 61 | 379,855 → 379,855 → 379,855 | 51 → 51 → 51 | 102 → 102 → 102 | 106 → 108 → 108 |
| Spire District | Ultra | 54 → 54 → 54 | 779,900 → 779,900 → 779,900 | 46 → 46 → 46 | 116 → 116 → 116 | 109 → 111 → 111 |
| Frost Station | Ultra | 72 → 72 → 72 | 524,472 → 524,472 → 524,472 | 65 → 65 → 65 | 120 → 120 → 120 | 122 → 124 → 124 |
| Testsite | Ultra | 80 → 80 → 80 | 1,326,714 → 1,326,714 → 1,326,714 | 63 → 63 → 63 | 142 → 142 → 142 | 137 → 139 → 139 |

The separate **Frost Station ≤65 draw guard** used the Wave 23A rover view four frames into a fresh match, with actors hidden. High and Ultra both stayed at 58 draws before and after. The longer High residency measurement also settled at 58 draws and 204,557 triangles.

### Three passes through four maps

The [Wave 35A test](../../../test/blockzero-wave35a-rtx5050-framepacing.test.mjs) started High TDM on Verdant Nexus, Neon Quay, Frost Station and Spire District in order, three times in one WebGL2 context. Each load was sampled at the first renderer compile. After detail streaming and 950 ms of settling, each mount used 120 stationary observer frames with inactive actors and synchronized readback. Load gives the one-minute average at the start of each mount. Resource cells give **geometries / textures / programs**.

#### Baseline

| Arena | Load 1 / 2 / 3 | Loading 2 and 3 | Mounted 1 | Mounted 2 | Mounted 3 | Growth 2 → 3 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | 7.48 / 7.17 / 8.01 | 24 / 41 / 7 | 66 / 120 / 141 | 70 / 129 / 144 | 70 / 129 / 144 | 0 / 0 / 0 |
| Neon Quay | 7.36 / 7.32 / 8.65 | 22 / 46 / 7 | 60 / 118 / 111 | 60 / 118 / 111 | 60 / 118 / 111 | 0 / 0 / 0 |
| Frost Station | 7.36 / 7.32 / 8.65 | 31 / 47 / 7 | 67 / 126 / 127 | 67 / 126 / 127 | 67 / 126 / 127 | 0 / 0 / 0 |
| Spire District | 7.17 / 8.01 / 8.92 | 27 / 47 / 7 | 60 / 130 / 114 | 60 / 130 / 114 | 60 / 130 / 114 | 0 / 0 / 0 |

#### Final

| Arena | Load 1 / 2 / 3 | Loading 2 and 3 | Mounted 1 | Mounted 2 | Mounted 3 | Growth 2 → 3 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | 11.16 / 11.45 / 10.92 | 24 / 41 / 7 | 66 / 120 / 141 | 70 / 129 / 144 | 70 / 129 / 144 | 0 / 0 / 0 |
| Neon Quay | 11.31 / 11.17 / 10.92 | 22 / 46 / 7 | 60 / 118 / 111 | 60 / 118 / 111 | 60 / 118 / 111 | 0 / 0 / 0 |
| Frost Station | 11.31 / 11.17 / 10.92 | 31 / 47 / 7 | 67 / 126 / 127 | 67 / 126 / 127 | 67 / 126 / 127 | 0 / 0 / 0 |
| Spire District | 11.45 / 10.92 / 11.41 | 27 / 47 / 7 | 60 / 130 / 114 | 60 / 130 / 114 | 60 / 130 / 114 | 0 / 0 / 0 |

Verdant warmed additional assets on the first return. All four loading and mounted counts then held steady on both builds. Compared with Wave 31A, the warmed mounts held three more programs per map and one more geometry on all except Neon Quay. Texture counts matched Wave 31A. These differences were already present on the Wave 35A baseline. The counters measure resources tracked by Three.js. They cannot detect driver-private allocations, and a constant texture count can mask a change in bytes per texture.

## Ultra proofs

The three WebPs were exported directly from the final hardware WebGL2 canvas in play mode at **1920×1080**, quality 0.965, and inspected at native resolution. These were separate observer sessions with actors inactive. Verdant used the matrix vehicle placements. No geometry was added for the photographs. The positions below are camera → target and vertical field of view.

| Capture | Visible detail | Camera → target, FOV | Load at baseline / final / pixel check |
|---|---|---|---:|
| [Verdant Nexus](rtx5050-verdantnexus-ultra.webp) | Rain, foliage, helicopter spotlight, warm and cool headlights across the wet road | (−3.8, 1.26, −2) → (0, 2.9, 12), 50° | 8.92 / 9.63 / 11.19 |
| [Spire District](rtx5050-spiredistrict-ultra.webp) | Sunlit haze, tower crowns, individual lit windows and rooftop silhouettes | (0, 19, 22) → (18, 23.2, −15), 82° | 8.72 / 9.18 / 11.09 |
| [Neon Quay](rtx5050-neonquay-ultra.webp) | Rain streaks, woven flags, lamp bloom and reflections on the street | (−17.84, 1.57, 2.49) → (−4.16, 4.26, −2.06), 62° | 8.34 / 9.16 / 12.20 |

Five of seven independent baseline and final scene captures matched exactly, including the fleet, shore, ship, street and canal. Both Spire captures differed across fresh processes. For a controlled comparison, the final build drew each of the seven views again, switching only the edge target and its sampler back to RGBA16F without advancing the scene. All seven comparisons matched across **8,294,400 RGBA bytes per view** before WebP compression. The linked images come from the RG16F side of that check. The separate forced-grenade comparison above covers the other source change.

## Verification and reproduction

Build without the service override and serve the output on loopback. In a second shell, point `BZ_PLAYWRIGHT` at an installed Playwright module if needed. Check the device and host load before starting. Run the hardware tests separately with no competing browser work.

```sh
env -u VITE_ARCADE_SERVICE npm run build && env -u VITE_ARCADE_SERVICE npm run worker
npm run preview -- --port 43517 --strictPort
```

```sh
nvidia-smi
cat /proc/loadavg
BZ_GPU_SITE=http://127.0.0.1:43517/ node --test --test-name-pattern='production RTX' test/blockzero-wave27a-gpu-120fps-audit.test.mjs
BZ_RESIDENCY_SITE=http://127.0.0.1:43517/ node --test test/blockzero-wave35a-rtx5050-framepacing.test.mjs
```

The first command with a site URL reproduces the completed-frame workload. By default the Wave 27A harness closes each context and reuses Chromium. This audit also restarted the browser between rows. The GPU table required separate instrumentation around those same 600 draws. For each frame, begin a `TIME_ELAPSED_EXT` query at `renderer.info.reset`, end it on return from the screen render before `readPixels`, and keep the query until the sample ends. Reject disjoint or unavailable results and convert nanoseconds to milliseconds.

The serialized Wave 35A, 34A, 34B, 33A, 33B, 32C, 30A, 27A, 26A and asset-budget suites recorded **132 passes, zero failures and two skips**. The two opt-in hardware cases ran separately on both production builds and passed. SwiftShader ran after hardware measurement. In addition to Node’s `--test-concurrency=1`, a temporary Playwright adapter serialized the concurrent launches in Wave 34A and pages in Wave 33A. The original suites and thresholds were unchanged.

Both the production and worker builds completed with zero Vite warnings. Three’s GLTFExporter printed its existing normal normalization notices. A static import and re-export scan found 113 modules, 356 edges, no unresolved targets and zero cycles in `dist/assets/*.js`. All 21 offline HTML files were below 2,500,000 bytes. The largest was `mosslight.html` at 2,247,668 bytes. `blockzero.html` was 1,499,151 bytes. Both generated catalogs were restored.

No GPU stall, kernel Xid or WebGL context loss was observed.
