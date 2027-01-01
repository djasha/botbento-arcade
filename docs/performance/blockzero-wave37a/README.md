# Block Zero Wave 37A · RTX 5050 frame completion at 1920×1080

**Six of twelve rows met the 8.33 ms p95 target on both Wave 37A builds.** Verdant Nexus and Neo Rebirth still missed at both presets. Spire District also missed twice on the unmodified baseline and twice on the final build. All medians exceeded 120 FPS. The result does not establish sustained 120 Hz on these maps.

One change in [world.js](../../../src/games/blockzero/world.js) sends the first part of the two island scenes to WebGL earlier. Across their 2,400 intervals, frames over budget fell from **318 to 273**. Median completion improved by 0.2–0.5 ms in all four rows. Verdant Ultra had **12 more** late frames despite a lower p95. Neo Ultra p99 rose from **11.2 to 12.6 ms**. On the other four maps, where the callback stays off, late frames rose from 133 to 150. Host load varied between runs.

| Measure | [Wave 35A final](../blockzero-wave35a/README.md) | [Wave 37A baseline](https://github.com/djasha/botbento-arcade/commit/990ea0bba9636db4ff0cefc7f6045f4968c5dc43) | Wave 37A final |
| --- | ---: | ---: | ---: |
| p95 within 1/120 s | 8/12 | 6/12 | 6/12 |
| Over 1/120 s, islands only | 273 | 318 | 273 |
| Over 1/120 s, all 7,200 intervals | 385 | 451 | 423 |
| Over 1/60 s, all 7,200 intervals | 1 | 9 | 8 |
| First-shot / steady links, full matrix | 0 / 0 | 0 / 0 | 0 / 0 |
| Parked Frost Station draws, High / Ultra | 58 / 58 | 58 / 58 | 58 / 58 |
| Warm growth per map, geometries / textures / programs | 0 / 0 / 0 | 0 / 0 / 0 | Incomplete, see residency |
| Median one-minute load at launch | 10.62 | 13.66 | 15.76 |

## What the baseline showed

Before editing the game, I repeated the [Wave 27A workload](../../../test/blockzero-wave27a-gpu-120fps-audit.test.mjs) with CPU phase timers and WebGL2 time-elapsed queries. Three observations drove the change.

1. **The gap between completed reads and the next game frame grew on the islands.** Its p95 was 3.3–3.6 ms there and 0.8–1.5 ms on the four TDM maps. This interval includes browser scheduling, presentation work and the tail of the previous callback. On Verdant Ultra, GPU p95 was 2.562 ms while the same instrumented run had a 9.7 ms completion p95. The [Wave 31A](../blockzero-wave31a/README.md) discrepancy persists.
2. **Resurgence did more work before drawing.** The 48-player game took 1.9–2.3 ms p95 through the start of post, versus 1.2–1.4 ms in TDM. Simulation alone took 0.6–0.7 ms versus 0.2–0.3 ms. The two islands also had 15 pedestrians, five or six vehicles, and 87–97 median calls for the full frame. Operator work was 0.3–0.4 ms p95 and pedestrian work 0.1 ms. The existing visibility and shadow tests already skip many poses.
3. **The CPU submitted the colour draws while substantial work still lay ahead of the blocking read.** Colour calls cost 0.9–1.2 ms p95, the complete world submission 1.4–1.9 ms and the read 3.5–3.9 ms. Most map matrices were already frozen. Only 10 of 48 Verdant map objects and 11 of 69 Neo objects still had automatic local updates. The measured matrix, light-camera and cascade work gave little scope for savings. No extra transform freezes, approximate camera thresholds or actor culling shipped.

## Submission experiment

The renderer already freezes the scene root and static map transforms. The base `glow` mesh on each island is a single opaque batch exempt from frustum culling. Its `onAfterRender` now calls `gl.flush()` once on High or Ultra. This lets the driver start queued shadow and opaque commands while Three prepares later draws. There is no wait, extra pass, render-order change or new WebGL resource. Other tiers and maps keep the original path. Tier changes and teardown remove only the installed callback because the decoded scene can be reused. A pre-existing custom callback takes priority.

Before changing production code, three temporary experiments interleaved variants within 600-frame runs on each island and preset. Each line pools the four runs for that variant. The callback and repeat trials shifted the rotation every 30 ticks. Compare each variant with its own control. The last column starts at the final screen draw and includes grading and readback.

| Trial | Submission point | Frames | p50 | p95 | p99 | >8.33 ms | Grade through read p95 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Placement | Control | 400 | 6.3 | 9.1 | 11.6 | 39 | 3.9 |
| Placement | End of world | 400 | 6.2 | 9.0 | 10.7 | 35 | 3.7 |
| Placement | Tenth direct draw | 400 | 5.8 | 8.6 | 9.8 | 24 | 3.3 |
| Placement | World before HUD | 400 | 6.0 | 8.5 | 9.9 | 26 | 3.6 |
| Placement | Tenth draw + world before HUD | 400 | 5.6 | 8.7 | 10.8 | 31 | 3.3 |
| Placement | Every 16 draws + world before HUD | 400 | 5.6 | 8.8 | 16.1 | 29 | 3.2 |
| Callback | Control | 400 | 6.6 | 10.0 | 13.3 | 62 | 3.7 |
| Callback | Before proxy | 400 | 6.2 | 10.1 | 11.4 | 60 | 3.4 |
| Callback | After first shadow proxy | 400 | 6.4 | 10.2 | 16.8 | 72 | 3.5 |
| Callback | Both proxy points | 400 | 6.0 | 9.7 | 12.3 | 66 | 3.2 |
| Callback | After lamps | 400 | 6.0 | 9.5 | 11.8 | 43 | 3.3 |
| Callback | Lamps + before proxy | 400 | 6.1 | 10.0 | 12.1 | 57 | 3.2 |
| Repeat | Control | 800 | 6.4 | 9.8 | 13.2 | 97 | 3.9 |
| Repeat | After lamps | 800 | 6.0 | 9.2 | 10.6 | 89 | 3.4 |
| Repeat | Lamps + world before HUD | 800 | 5.8 | 9.2 | 11.8 | 71 | 3.6 |

The first measured frame showed the base lamp batch at direct draw 6 on Verdant and 11 on Neo, counting depth draws. The lamp callback improved both p95 and p99 in two interleaved trials. In the larger repeat, p95 fell 9.8 → 9.2 ms and p99 fell 13.2 → 10.6 ms. Moving world rendering ahead of HUD work too had the same p95 and a worse p99. The retained change avoids reordering game work or relying on a hard-coded draw number. The final standalone matrix below shows how far these results carried over.

**Trial loads** are 1 / 5 / 15 minute host averages at each launch.

| Arena | Preset | Placement | Callback | Repeat |
| --- | --- | ---: | ---: | ---: |
| Verdant Nexus | High | 15.19 / 13.77 / 11.31 | 14.21 / 13.74 / 11.40 | 15.37 / 14.26 / 11.74 |
| Neo Rebirth | High | 15.43 / 13.88 / 11.37 | 14.28 / 13.77 / 11.45 | 14.84 / 14.18 / 11.75 |
| Verdant Nexus | Ultra | 14.89 / 13.82 / 11.37 | 14.93 / 13.93 / 11.53 | 14.33 / 14.10 / 11.74 |
| Neo Rebirth | Ultra | 14.97 / 13.87 / 11.42 | 16.62 / 14.36 / 11.71 | 14.86 / 14.21 / 11.82 |

An additional unmodified-build Spire High experiment at load 15.12 / 14.30 / 11.89 alternated 300 frames each with and without the lamp flush. Both had 22 late frames and p95 moved from 9.0 to 9.2 ms. This experiment also saw seven links during sampling, extra resident resources and large wall-clock outliers. I closed the browser and checked the driver and kernel log. The driver responded, with no reported Xid or lost context. This outlier run is separate from the matrices. Spire retains its original path.

## Hardware and method

On 1 January 2027 on DOMI, `nvidia-smi` reported an **NVIDIA GeForce RTX 5050** with driver **595.112.07**. Playwright Chromium **161.0.8219.4** used WebGL2 through ANGLE, NVIDIA OpenGL ES 3.2 and EGL. An adapter closed Chromium between rows. The audit ran one browser and one arena at a time, retaining a single context only for consecutive mounts within a residency cycle. The kernel log and WebGL context were monitored. No driver or system configuration changed.

A resident `llama-server` held 5,390 MiB and showed no SM activity at preflight. Desktop services and intermittent WPE browser activity were visible on the device. The final runner waited at launch if WPE was present. Processes could return during a row, so the measurements cannot establish complete host isolation. The residency retry also hit a busy-device preflight timeout before launching a browser. I deferred the hardware checks while running the software suites. No unrelated process was stopped. Load tables use 1 / 5 / 15 minutes throughout.

Both Wave 37A builds used `env -u VITE_ARCADE_SERVICE npm run build` and ran from local production `dist`. Every matrix row used seed 271, native 1920×1080, DPR and scale 1, SMAA, motion, shadows and bloom. The adaptive scaler was held out. Software rasterization, vsync and the browser frame cap were off. The fixed cameras and BX14 shot on tick 31 follow Wave 27A, including repeated fire every 23 ticks on Neon. Verdant and Neo ran 48-player Resurgence with bots, rain, beams and the ship. The remaining maps ran 12-player TDM.

After detail streaming, a 950 ms settle and 120 warm-up frames, each of 600 intervals ended with a synchronous one-pixel read after grading. Simulation advanced 1/120 s per frame. These measurements include scheduling and readback. They do not measure display presentation. Percentiles use nearest rank. Times are in milliseconds, median FPS is 1,000 / unrounded p50 and late counts use the exact 1/120 and 1/60 second budgets. **Triples read Wave 35A final → Wave 37A baseline → Wave 37A final. Pairs read Wave 37A baseline → final.**

## Completed frames

| Arena | Preset | Median FPS | p50 | p95 | p99 | >8.33 ms | >16.67 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 158.7 → 156.3 → 169.5 | 6.3 → 6.4 → 5.9 | 9.5 → 9.9 → 9.5 | 12.7 → 12.3 → 12.0 | 84 → 110 → 82 | 0 → 3 → 2 |
| Neo Rebirth | High | 158.7 → 163.9 → 169.5 | 6.3 → 6.1 → 5.9 | 9.1 → 9.2 → 9.2 | 10.5 → 11.1 → 10.5 | 58 → 56 → 49 | 0 → 1 → 1 |
| Neon Quay | High | 238.1 → 250.0 → 232.6 | 4.2 → 4.0 → 4.3 | 6.1 → 5.8 → 7.3 | 7.7 → 7.9 → 10.2 | 4 → 5 → 18 | 0 → 0 → 1 |
| Spire District | High | 175.4 → 169.5 → 169.5 | 5.7 → 5.9 → 5.9 | 7.4 → 8.8 → 9.1 | 9.9 → 12.4 → 13.5 | 18 → 39 → 40 | 0 → 2 → 0 |
| Frost Station | High | 212.8 → 204.1 → 222.2 | 4.7 → 4.9 → 4.5 | 6.4 → 6.8 → 6.2 | 9.2 → 8.7 → 8.0 | 13 → 8 → 5 | 0 → 0 → 0 |
| Testsite | High | 196.1 → 181.8 → 196.1 | 5.1 → 5.5 → 5.1 | 6.9 → 7.7 → 8.0 | 8.6 → 11.4 → 10.3 | 11 → 24 → 23 | 0 → 0 → 0 |
| Verdant Nexus | Ultra | 163.9 → 158.7 → 166.7 | 6.1 → 6.3 → 6.0 | 8.9 → 9.6 → 9.5 | 11.0 → 11.9 → 11.3 | 63 → 77 → 89 | 0 → 1 → 2 |
| Neo Rebirth | Ultra | 156.3 → 156.3 → 169.5 | 6.4 → 6.4 → 5.9 | 9.3 → 9.2 → 9.1 | 11.6 → 11.2 → 12.6 | 68 → 75 → 53 | 0 → 0 → 2 |
| Neon Quay | Ultra | 217.4 → 232.6 → 243.9 | 4.6 → 4.3 → 4.1 | 6.0 → 5.5 → 5.5 | 8.2 → 7.4 → 7.5 | 6 → 3 → 6 | 0 → 0 → 0 |
| Spire District | Ultra | 169.5 → 172.4 → 169.5 | 5.9 → 5.8 → 5.9 | 8.3 → 8.4 → 9.1 | 10.1 → 10.1 → 12.5 | 30 → 32 → 42 | 0 → 1 → 0 |
| Frost Station | Ultra | 196.1 → 227.3 → 232.6 | 5.1 → 4.4 → 4.3 | 7.2 → 6.2 → 5.8 | 9.9 → 7.8 → 7.4 | 13 → 5 → 3 | 0 → 0 → 0 |
| Testsite | Ultra | 185.2 → 192.3 → 200.0 | 5.4 → 5.2 → 5.0 | 7.5 → 7.5 → 7.2 | 10.0 → 10.0 → 10.0 | 17 → 17 → 13 | 1 → 1 → 0 |

### Matrix launch loads

| Arena | Preset | 35A final | 37A base | 37A final |
| --- | --- | ---: | ---: | ---: |
| Verdant Nexus | High | 10.39 / 8.79 / 8.41 | 13.83 / 11.65 / 10.02 | 17.76 / 15.65 / 12.70 |
| Neo Rebirth | High | 10.22 / 8.84 / 8.43 | 13.94 / 11.78 / 10.09 | 17.42 / 15.64 / 12.73 |
| Neon Quay | High | 9.64 / 8.74 / 8.40 | 13.56 / 11.77 / 10.10 | 17.33 / 15.69 / 12.78 |
| Spire District | High | 9.00 / 8.63 / 8.37 | 13.20 / 11.72 / 10.10 | 16.06 / 15.47 / 12.73 |
| Frost Station | High | 10.58 / 8.97 / 8.48 | 12.77 / 11.68 / 10.10 | 16.13 / 15.49 / 12.76 |
| Testsite | High | 10.13 / 8.91 / 8.46 | 12.79 / 11.70 / 10.12 | 17.17 / 15.74 / 12.87 |
| Verdant Nexus | Ultra | 10.65 / 9.06 / 8.52 | 13.58 / 11.91 / 10.20 | 14.91 / 15.33 / 12.86 |
| Neo Rebirth | Ultra | 11.37 / 9.27 / 8.59 | 13.67 / 12.02 / 10.26 | 14.88 / 15.32 / 12.94 |
| Neon Quay | Ultra | 10.85 / 9.23 / 8.58 | 13.65 / 12.06 / 10.30 | 15.45 / 15.42 / 13.00 |
| Spire District | Ultra | 11.18 / 9.32 / 8.62 | 13.92 / 12.15 / 10.33 | 15.42 / 15.42 / 13.01 |
| Frost Station | Ultra | 11.17 / 9.38 / 8.64 | 14.08 / 12.24 / 10.38 | 15.14 / 15.35 / 13.02 |
| Testsite | Ultra | 10.97 / 9.40 / 8.66 | 13.83 / 12.22 / 10.39 | 15.37 / 15.40 / 13.04 |

### Rendering and shader guards

Draw calls and triangles are medians for active matches. Resource counts are end-of-sample snapshots. Independent live matches can differ in visible actors and streamed assets. The controlled comparisons below hold scene state fixed. Both Wave 37A matrices had zero calls to `gl.linkProgram` on the first shot and throughout sampling. Both Frost Station tiers used 58 draws in the separate parked check against a limit of 65.

| Arena | Preset | Draws | Triangles | Shot / sample links | Geometries / textures / programs |
| --- | --- | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 87 → 87 → 87 | 515,984 → 516,012 → 530,072 | 0 / 0 → 0 / 0 → 0 / 0 | 77 / 126 / 147 → 74 / 126 / 147 → 74 / 126 / 147 |
| Neo Rebirth | High | 92 → 92 → 96 | 884,887 → 830,753 → 858,344 | 0 / 0 → 0 / 0 → 0 / 0 | 83 / 127 / 150 → 82 / 127 / 150 → 86 / 127 / 150 |
| Neon Quay | High | 61 → 61 → 61 | 378,600 → 378,854 → 378,854 | 0 / 0 → 0 / 0 → 0 / 0 | 51 / 102 / 108 → 51 / 102 / 108 → 51 / 102 / 108 |
| Spire District | High | 54 → 54 → 54 | 779,900 → 713,798 → 713,798 | 0 / 0 → 0 / 0 → 0 / 0 | 46 / 116 / 111 → 47 / 116 / 111 → 47 / 116 / 111 |
| Frost Station | High | 72 → 69 → 69 | 524,472 → 419,374 → 419,374 | 0 / 0 → 0 / 0 → 0 / 0 | 65 / 120 / 124 → 64 / 120 / 124 → 64 / 120 / 124 |
| Testsite | High | 80 → 80 → 80 | 1,326,714 → 1,274,345 → 1,274,345 | 0 / 0 → 0 / 0 → 0 / 0 | 63 / 142 / 139 → 62 / 142 / 139 → 62 / 142 / 139 |
| Verdant Nexus | Ultra | 87 → 87 → 87 | 515,984 → 530,072 → 516,012 | 0 / 0 → 0 / 0 → 0 / 0 | 77 / 126 / 147 → 74 / 126 / 147 → 74 / 126 / 147 |
| Neo Rebirth | Ultra | 92 → 97 → 96 | 884,887 → 876,589 → 858,344 | 0 / 0 → 0 / 0 → 0 / 0 | 83 / 127 / 150 → 85 / 127 / 150 → 86 / 127 / 150 |
| Neon Quay | Ultra | 61 → 61 → 61 | 379,855 → 378,854 → 381,920 | 0 / 0 → 0 / 0 → 0 / 0 | 51 / 102 / 108 → 51 / 102 / 108 → 54 / 102 / 108 |
| Spire District | Ultra | 54 → 54 → 54 | 779,900 → 713,798 → 713,798 | 0 / 0 → 0 / 0 → 0 / 0 | 46 / 116 / 111 → 47 / 116 / 111 → 47 / 116 / 111 |
| Frost Station | Ultra | 72 → 69 → 69 | 524,472 → 419,374 → 419,374 | 0 / 0 → 0 / 0 → 0 / 0 | 65 / 120 / 124 → 64 / 120 / 124 → 64 / 120 / 124 |
| Testsite | Ultra | 80 → 80 → 80 | 1,326,714 → 1,274,345 → 1,274,345 | 0 / 0 → 0 / 0 → 0 / 0 | 63 / 142 / 139 → 62 / 142 / 139 → 62 / 142 / 139 |

## Phase breakdown

Each diagnostic row used a separate repeat with 600 valid, non-disjoint `EXT_disjoint_timer_query_webgl2` results. The GPU interval starts at the post pipeline's renderer counter reset and ends immediately after the final grade, before the readback. Results were retrieved after sampling. The query overlaps CPU submission and can include gaps between commands. Temporary timing wrappers add overhead and are absent from the completed-frame matrix and the shipped game.

**The last six columns are Wave 37A baseline p95 values.** The final build completed its uninstrumented matrix. The RTX 5050 stayed busy too long for separate final GPU timer runs. Dashes mark those missing readings. The interleaved before/after comparison below provides the measured phase changes. Gap starts at the previous completed read. Game covers frame entry through simulation, theatre and HUD to the counter reset. World ends when the world scene render returns. Post covers remaining passes through grade. Read covers the final blocking readback. Phase percentiles occur on different frames and cannot be added.

| Arena | Preset | GPU p50 | GPU p95 | Gap | Game | World | Post | Read | Total |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 2.454 → 2.461 → — | 3.263 → 2.806 → — | 3.3 | 2.1 | 1.4 | 0.2 | 3.9 | 9.2 |
| Neo Rebirth | High | 2.531 → 2.399 → — | 3.203 → 2.691 → — | 3.3 | 2.2 | 1.6 | 0.2 | 3.5 | 9.3 |
| Neon Quay | High | 1.855 → 1.661 → — | 2.671 → 1.977 → — | 0.9 | 1.3 | 1.2 | 0.2 | 3.2 | 6.2 |
| Spire District | High | 2.751 → 2.634 → — | 3.753 → 3.110 → — | 1.5 | 1.4 | 1.4 | 0.3 | 4.4 | 8.7 |
| Frost Station | High | 1.946 → 1.749 → — | 2.713 → 1.950 → — | 1.1 | 1.2 | 1.2 | 0.2 | 2.7 | 5.7 |
| Testsite | High | 2.529 → 2.242 → — | 3.516 → 2.712 → — | 1.1 | 1.2 | 1.5 | 0.2 | 3.4 | 7.3 |
| Verdant Nexus | Ultra | 2.820 → 2.550 → — | 3.875 → 2.562 → — | 3.6 | 1.9 | 1.8 | 0.3 | 3.5 | 9.7 |
| Neo Rebirth | Ultra | 2.899 → 2.522 → — | 3.868 → 2.956 → — | 3.5 | 2.3 | 1.9 | 0.3 | 3.9 | 10.2 |
| Neon Quay | Ultra | 1.858 → 1.805 → — | 2.556 → 2.260 → — | 0.8 | 1.2 | 1.1 | 0.2 | 3.2 | 6.1 |
| Spire District | Ultra | 3.005 → 2.740 → — | 3.944 → 3.449 → — | 1.3 | 1.2 | 1.1 | 0.2 | 4.9 | 8.3 |
| Frost Station | Ultra | 1.849 → 1.867 → — | 2.362 → 2.064 → — | 1.1 | 1.3 | 1.4 | 0.2 | 2.8 | 6.6 |
| Testsite | Ultra | 2.458 → 2.310 → — | 3.137 → 2.991 → — | 1.2 | 1.3 | 1.7 | 0.2 | 3.3 | 7.3 |

### What the slowest frames cost

For an additive breakdown, these are the **means of the 30 slowest completed intervals** in each Wave 37A baseline diagnostic. The first five columns sum to Total within rounding. GPU overlaps those times.

| Arena | Preset | Gap | Game | World | Post | Read | Total | GPU |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 2.60 | 2.13 | 1.47 | 0.15 | 4.64 | 10.99 | 2.57 |
| Neo Rebirth | High | 2.89 | 2.69 | 1.53 | 0.16 | 3.48 | 10.75 | 2.41 |
| Verdant Nexus | Ultra | 3.21 | 2.43 | 1.88 | 0.19 | 3.34 | 11.05 | 2.58 |
| Neo Rebirth | Ultra | 2.82 | 3.55 | 2.55 | 0.24 | 4.41 | 13.58 | 2.67 |

### Measured phase changes with early submission

In the interleaved repeat above, the control and lamp callback each ran for 200 frames per row. Pairs here mean **control → lamp callback** in that single session. The first four columns are means. The first three span a complete interval, with the boundary before the final screen draw. The last two columns give whole-frame percentiles. The time from grade through read fell on all four rows by 0.40–0.59 ms on average. This includes driver waiting and readback.

| Arena | Preset | Gap | Frame to grade | Grade through read | Total | p95 | p99 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 0.98 → 0.97 | 2.35 → 2.41 | 3.02 → 2.62 | 6.35 → 6.00 | 9.1 → 8.4 | 10.3 → 9.3 |
| Neo Rebirth | High | 1.01 → 1.04 | 3.04 → 2.97 | 2.89 → 2.44 | 6.94 → 6.45 | 10.2 → 9.8 | 14.6 → 12.0 |
| Verdant Nexus | Ultra | 1.13 → 1.07 | 2.77 → 2.75 | 3.11 → 2.62 | 7.01 → 6.44 | 9.7 → 9.1 | 11.1 → 9.5 |
| Neo Rebirth | Ultra | 0.99 → 1.03 | 3.14 → 3.15 | 2.97 → 2.38 | 7.10 → 6.57 | 9.8 → 9.3 | 11.5 → 11.5 |

### Inside Game

Step measures `match.step`. Theatre covers the whole theatre update and contains operators, walkers, fleet, map and cascaded shadow map (CSM) updates. The CSM measurement spans the end of effects through entry into `map.update`. Feed covers time after theatre returns through the post reset, including HUD and other application work. All columns are Wave 37A baseline p95.

| Arena | Preset | Step | Theatre | Operators | Walkers | Fleet | Map | CSM | Feed |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 0.6 | 0.4 | 0.3 | 0.1 | 0.1 | 0.1 | 0.1 | 0.8 |
| Neo Rebirth | High | 0.7 | 0.6 | 0.4 | 0.1 | 0.1 | 0.1 | 0.1 | 0.8 |
| Verdant Nexus | Ultra | 0.6 | 0.5 | 0.3 | 0.1 | 0.1 | 0.1 | 0.1 | 0.8 |
| Neo Rebirth | Ultra | 0.6 | 0.7 | 0.4 | 0.1 | 0.1 | 0.1 | 0.1 | 0.8 |

### Inside World

Matrices measures `scene.updateMatrixWorld`. Project + sort spans its return through entry to the shadow renderer, including camera work, visibility tests and render-list sorting. Shadows includes culling, light matrices and depth draws. Light setup spans the end of shadows to the first main draw. Depth and colour sum `renderBufferDirect` calls within each frame, including material, texture and uniform submission. Render covers the world call to `renderer.render`. Nested columns overlap. All columns are Wave 37A baseline p95.

| Arena | Preset | Matrices | Project + sort | Shadows | Light matrices | Depth draws | Light setup | Colour draws | Render |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 0.1 | 0.2 | 0.2 | 0.1 | 0.2 | 0.1 | 0.9 | 1.4 |
| Neo Rebirth | High | 0.1 | 0.3 | 0.3 | 0.1 | 0.3 | 0.1 | 1.0 | 1.6 |
| Verdant Nexus | Ultra | 0.1 | 0.2 | 0.3 | 0.1 | 0.2 | 0.1 | 1.1 | 1.7 |
| Neo Rebirth | Ultra | 0.1 | 0.3 | 0.3 | 0.1 | 0.3 | 0.1 | 1.2 | 1.9 |

The browser clock resolves roughly 0.1 ms. Small values below are means over 600 frames. The lit draw count is the median number of main draws with an explicit environment map or a standard material using the scene environment. Uniform updates and environment binding are included in submission time. These measurements do not isolate their cost.

| Arena | Preset | Matrices | Map | CSM | Light matrices | Colour draws | Read | Lit draws p50 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 0.048 | 0.008 | 0.014 | 0.009 | 0.658 | 3.125 | 50 |
| Neo Rebirth | High | 0.052 | 0.014 | 0.009 | 0.007 | 0.765 | 2.888 | 55 |
| Verdant Nexus | Ultra | 0.057 | 0.012 | 0.020 | 0.010 | 0.836 | 2.932 | 50 |
| Neo Rebirth | Ultra | 0.052 | 0.018 | 0.012 | 0.009 | 0.865 | 3.003 | 54 |

### Scheduling and radar

Late means over 1/120 s in an instrumented repeat. A radar tick means the tactical radar canvas was cleared during that game frame. In each island baseline there were 120 refreshes in 600 frames. On refresh frames, median time from theatre return through the post reset was 0.6–0.7 ms versus 0.1–0.2 ms across all frames. Refresh frames accounted for 130 of 314 late intervals in those four diagnostic runs. The overlap is observational. No HUD timing or refresh cadence changed.

| Arena | Preset | Late | On radar tick | Late gap median | All gap median | Late GPU median | All GPU median |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | High | 72 | 33 | 3.2 | 0.8 | 2.461 | 2.461 |
| Neo Rebirth | High | 62 | 30 | 3.3 | 0.9 | 2.399 | 2.399 |
| Verdant Nexus | Ultra | 85 | 37 | 3.5 | 0.9 | 2.548 | 2.550 |
| Neo Rebirth | Ultra | 95 | 30 | 3.2 | 0.8 | 2.525 | 2.522 |

### Diagnostic launch loads

| Arena | Preset | 35A final | 37A base |
| --- | --- | ---: | ---: |
| Verdant Nexus | High | 11.41 / 9.70 / 8.79 | 15.36 / 12.78 / 10.66 |
| Neo Rebirth | High | 11.20 / 9.74 / 8.82 | 15.30 / 12.86 / 10.71 |
| Neon Quay | High | 11.01 / 9.75 / 8.83 | 14.95 / 12.86 / 10.73 |
| Spire District | High | 10.93 / 9.76 / 8.84 | 16.04 / 13.16 / 10.85 |
| Frost Station | High | 11.12 / 9.83 / 8.87 | 16.20 / 13.24 / 10.89 |
| Testsite | High | 11.80 / 10.02 / 8.94 | 16.31 / 13.37 / 10.96 |
| Verdant Nexus | Ultra | 12.43 / 10.22 / 9.02 | 17.09 / 13.58 / 11.04 |
| Neo Rebirth | Ultra | 13.05 / 10.42 / 9.10 | 16.48 / 13.62 / 11.09 |
| Neon Quay | Ultra | 12.63 / 10.42 / 9.11 | 16.33 / 13.68 / 11.14 |
| Spire District | Ultra | 12.46 / 10.46 / 9.14 | 16.42 / 13.79 / 11.20 |
| Frost Station | Ultra | 12.26 / 10.45 / 9.15 | 16.47 / 13.84 / 11.23 |
| Testsite | Ultra | 11.93 / 10.44 / 9.15 | 15.31 / 13.68 / 11.21 |

## Residency

The [Wave 35A High test](../../../test/blockzero-wave35a-rtx5050-framepacing.test.mjs) mounts Verdant → Neon → Frost → Spire three times in one renderer and WebGL context. It uses a fixed observer, inactive actors and the same native buffer. Loading records the first compile after teardown. Mounted records the 120th completed read after detail streaming and 950 ms of settling. Counts are geometries / textures / programs. The test requires **exact equality** for both snapshots from pass 2 to pass 3.

The first final attempt stopped at Frost on pass 3. Its mounted counts fell from 67 / 126 / 127 to 65 / 120 / 126, with 58 draws and unchanged loading counts. The strict equality check failed even though counts fell. The test did not identify the cause. The bounded retries stopped at the busy-device preflight. There is no final pass 3 Spire sample and no complete final zero-growth result.

### Wave 37A final first attempt

| Arena | Pass | Host load | Loading | Mounted | Draws | Delta 2 → 3 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | 1 | 15.56 / 15.43 / 13.08 | 9 / 30 / 8 | 68 / 126 / 141 | 75 | — |
| Neon Quay | 1 | 15.43 / 15.41 / 13.09 | 22 / 46 / 7 | 60 / 118 / 111 | 47 | — |
| Frost Station | 1 | 15.08 / 15.34 / 13.07 | 31 / 47 / 7 | 67 / 126 / 127 | 58 | — |
| Spire District | 1 | 15.08 / 15.34 / 13.07 | 27 / 47 / 7 | 60 / 130 / 114 | 42 | — |
| Verdant Nexus | 2 | 14.99 / 15.31 / 13.08 | 24 / 41 / 7 | 70 / 129 / 144 | 75 | — |
| Neon Quay | 2 | 14.99 / 15.31 / 13.08 | 22 / 46 / 7 | 60 / 118 / 111 | 47 | — |
| Frost Station | 2 | 14.59 / 15.23 / 13.06 | 31 / 47 / 7 | 67 / 126 / 127 | 58 | — |
| Spire District | 2 | 14.59 / 15.23 / 13.06 | 27 / 47 / 7 | 60 / 130 / 114 | 42 | — |
| Verdant Nexus | 3 | 14.30 / 15.16 / 13.05 | 24 / 41 / 7 | 70 / 129 / 144 | 75 | 0 / 0 / 0 |
| Neon Quay | 3 | 14.30 / 15.16 / 13.05 | 22 / 46 / 7 | 60 / 118 / 111 | 47 | 0 / 0 / 0 |
| Frost Station | 3 | 15.88 / 15.47 / 13.16 | 31 / 47 / 7 | 65 / 120 / 126 | 58 | -2 / -6 / -1 |

### Wave 37A baseline

| Arena | Pass | Host load | Loading | Mounted | Draws | Growth 2 → 3 |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Verdant Nexus | 1 | 13.09 / 12.11 / 10.37 | 9 / 30 / 8 | 66 / 120 / 141 | 75 | — |
| Verdant Nexus | 2 | 12.98 / 12.14 / 10.41 | 24 / 41 / 7 | 70 / 129 / 144 | 75 | — |
| Verdant Nexus | 3 | 15.36 / 12.69 / 10.61 | 24 / 41 / 7 | 70 / 129 / 144 | 75 | 0 / 0 / 0 |
| Neon Quay | 1 | 13.17 / 12.14 / 10.39 | 22 / 46 / 7 | 60 / 118 / 111 | 47 | — |
| Neon Quay | 2 | 12.98 / 12.14 / 10.41 | 22 / 46 / 7 | 60 / 118 / 111 | 47 | — |
| Neon Quay | 3 | 15.36 / 12.69 / 10.61 | 22 / 46 / 7 | 60 / 118 / 111 | 47 | 0 / 0 / 0 |
| Frost Station | 1 | 13.15 / 12.16 / 10.41 | 31 / 47 / 7 | 67 / 126 / 127 | 58 | — |
| Frost Station | 2 | 15.30 / 12.64 / 10.58 | 31 / 47 / 7 | 67 / 126 / 127 | 58 | — |
| Frost Station | 3 | 15.65 / 12.80 / 10.65 | 31 / 47 / 7 | 67 / 126 / 127 | 58 | 0 / 0 / 0 |
| Spire District | 1 | 13.15 / 12.16 / 10.41 | 27 / 47 / 7 | 60 / 130 / 114 | 42 | — |
| Spire District | 2 | 15.30 / 12.64 / 10.58 | 27 / 47 / 7 | 60 / 130 / 114 | 42 | — |
| Spire District | 3 | 15.65 / 12.80 / 10.65 | 27 / 47 / 7 | 60 / 130 / 114 | 42 | 0 / 0 / 0 |

## Pixel parity and Ultra proofs

In each comparison the renderer drew exactly the same scene twice without advancing the simulation, wind, rain, exposure or post clock. The first render used the new callback. The reference temporarily removed just that callback. Spire repeated its unchanged path. I compared all 2,073,600 RGBA pixels before WebP encoding. Separate cold launches of the baseline and final differed even on unchanged Spire, so the same-frame pairs isolate the change.

**Fixed Ultra views.** The captures use an observer with actors inactive and six 1/120 s updates per view, shadows enabled and four bloom levels. Active sampler uniforms, including array sizes, peaked at 15 per program.

| Arena | Views | 37A base | 37A final | Changed pixels, final A/B | Peak samplers |
| --- | --- | ---: | ---: | ---: | ---: |
| Verdant Nexus | 3 | 15.11 / 13.69 / 11.24 | 18.41 / 15.61 / 12.62 | 0 | 15 |
| Spire District | 2 | 14.86 / 13.66 / 11.25 | 18.25 / 15.67 / 12.67 | 0 | 15 |
| Neo Rebirth | 3 | 15.12 / 13.74 / 11.28 | 17.91 / 15.64 / 12.68 | 0 | 15 |

**Active Resurgence.** The [Wave 37A hardware test](../../../test/blockzero-wave37a-120hz-tail-opt.test.mjs) checks two islands at both presets, with 48 players, rain and shadows. The device stayed busy, so this additional test could not run. The eight fixed-view comparisons above completed on the RTX 5050 before the extended contention.

I inspected these native 1920×1080 WebPs directly. The canvas encoded each at quality 0.965 without resizing. Camera values are position → target and vertical field of view.

| Ultra proof | Camera | Visible details |
| --- | --- | --- |
| [Verdant Nexus](rtx5050-verdantnexus-ultra.webp) | (−3.8, 1.26, −2) → (0, 2.9, 12), 50° | Rain, trees, vehicle beams and the helicopter spotlight |
| [Neo Rebirth](rtx5050-neorebirth-ultra.webp) | (−30.3, 10.68, 59) → (−16, 6.4, 29), 64° | Wet rooftops, flags and illuminated transit |
| [Spire District](rtx5050-spiredistrict-ultra.webp) | (0, 19, 22) → (18, 23.2, −15), 82° | Tower crowns, fire escapes, flags and water towers |

## Verification

The new tests exercise the shipped map models, static matrices, animated glow, shadows, visibility, tier switching, remounts, callback ownership, cleanup and native proof dimensions. Set `BZ_WAVE37A_SITE` to a locally served production build for the RTX comparison. The existing hardware suites use `BZ_GPU_SITE` for the matrix and `BZ_RESIDENCY_SITE` for the cycle. Each uses `BZ_PLAYWRIGHT` for the Playwright module. A temporary adapter serialized Chromium launches even for suites that schedule several cases concurrently.

The sequential run passed 147 tests with no failures. Three opt-in RTX cases were excluded from this count. The 12-row Wave 27A matrix passed. The Wave 35A residency check stopped at the Frost mismatch above. The new active-match test was deferred.

| Sequential suite | Passed | Failed | RTX cases excluded | Suite load |
| --- | --- | ---: | ---: | ---: |
| wave37a | 4 | 0 | 1 | 14.11 / 14.46 / 13.45 |
| wave35a | 5 | 0 | 1 | 14.11 / 14.46 / 13.45 |
| wave34a | 7 | 0 | 0 | 14.11 / 14.46 / 13.45 |
| wave33a | 9 | 0 | 0 | 19.89 / 16.08 / 14.10 |
| wave32c | 6 | 0 | 0 | 21.64 / 16.79 / 14.38 |
| wave30a | 5 | 0 | 0 | 21.03 / 16.89 / 14.45 |
| wave30b | 23 | 0 | 0 | 18.08 / 17.06 / 14.72 |
| wave30c | 9 | 0 | 0 | 19.08 / 17.43 / 14.94 |
| wave27a | 7 | 0 | 1 | 19.62 / 17.66 / 15.07 |
| wave26a | 9 | 0 | 0 | 19.62 / 17.66 / 15.07 |
| asset-budget | 63 | 0 | 0 | 19.96 / 17.86 / 15.19 |

`env -u VITE_ARCADE_SERVICE npm run build` and `env -u VITE_ARCADE_SERVICE npm run worker` succeeded with zero Vite warnings. Production verification checked 347 web resources, 21 play links and GLBs, and 938 source files with their checksums. Parsing static imports and re-exports in 112 emitted JS modules found 353 edges, zero missing targets and zero cycles. All 21 offline HTMLs were under 2,500,000 bytes. The largest was Mosslight at 2,248,352 bytes. Block Zero was 1,512,147 bytes. The generated catalogs were restored.
