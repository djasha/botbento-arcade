# Starlight Runway performance check

## Wave 9C

Compares the base at `13900d3` with the floral arch, rack glow and Lookbook signatures, on the same machine and settings as Wave 7E. The new build wears all four signatures (`--stars 25`). Each value is the median of three alternating runs, one browser at a time.

| Scene | GPU median ms | Frame p95 ms | Draws |
| --- | ---: | ---: | ---: |
| Paris · Backstage | 2.44 → 2.66 | 18.0 → 11.4 | 24 → 24 |
| Paris · Runway | 3.78 → 3.60 | 13.4 → 11.5 | 31 → 31 |
| Shibuya · Backstage | 3.03 → 2.62 | 19.4 → 10.3 | 25 → 25 |
| Shibuya · Runway | 3.71 → 3.55 | 21.6 → 13.1 | 31 → 31 |
| Riviera · Backstage | 2.92 → 2.69 | 11.1 → 12.4 | 24 → 24 |
| Riviera · Runway | 3.73 → 3.99 | 17.7 → 17.4 | 37 → 37 |

**These runs do not confirm the 1.8 ms GPU and 8 ms p95 budgets.** Other jobs, including an Android emulator, kept the load average between 20 and 28, and the unchanged base missed both budgets too. The differences between columns are mostly noise. Repeat `timing.mjs --check-budget --stars 25` on a quiet machine before relying on them.

A steadier test switched parts of one Riviera frame on and off within a single session, 350 GPU samples each. The garland costs 0.16–0.20 ms, about 5% of the runway frame at that load. The first version cost 0.25–0.49 ms with 51,000 triangles; the garland now has 32,000. The halos cost 0.03 ms or less.

Whole shows peak at 33 draws in Paris, 34 in Shibuya and 37 in Riviera, the same as the base, with no programs compiled during play and no console or WebGL errors. Riviera peaks at 264,000 triangles, up from 231,000.

## Wave 7E

Measured on DOMI Ubuntu with Chromium, Intel Graphics (ARL), Mesa and ANGLE Vulkan. Each column compares the base at `255bd9c` with this change. Each build used a single Chromium session for all six samples, high quality at 1280 × 720, local two-player bots and seed 721. Both runs used CPU cores 0–7, zero-copy, GPU rasterization and native GPU memory buffers. Both the HDR scene and final image use the full drawing buffer. See the [driver settings and reproduction commands](README.md#check).

| Scene | GPU median ms | Frame median ms | Frame p95 ms | Peak draws |
| --- | ---: | ---: | ---: | ---: |
| Paris · Backstage | 1.20 → 1.14 | 3.80 → 4.50 | 6.50 → 6.60 | 31 → 24 |
| Paris · Runway | 2.60 → 1.54 | 5.80 → 5.10 | 9.20 → 7.10 | 36 → 31 |
| Shibuya · Backstage | 1.30 → 1.41 | 5.40 → 4.30 | 8.20 → 7.00 | 32 → 25 |
| Shibuya · Runway | 3.30 → 1.62 | 7.00 → 5.30 | 10.10 → 7.40 | 34 → 31 |
| Riviera · Backstage | 1.38 → 1.29 | 4.10 → 4.40 | 6.60 → 7.20 | 31 → 24 |
| Riviera · Runway | 2.36 → 1.56 | 6.90 → 4.10 | 11.30 → 6.70 | 40 → 37 |

Each sample starts at backstage tick 300, runway tick 330 in Paris and Shibuya, or finale tick 1385 in Riviera. The clock continues during the 40 warmup and 300 measured frames, so a slower finale sample can include the start of judging. Timings include a blocking one-pixel readback. GPU queries returned 299 samples per scene with no disjoint events. Neither build logged console or WebGL errors.

Draw-level timer queries identified the full-screen grade, spotlight blending, overlapping trains and venue trim as significant costs. The renderer now gathers bloom at quarter width and height, lights beams and sheer fabric at their vertices, preserves indexed stage geometry and culls guests and plants per instance. Backstage the eight accessory samples share a draw. The cover cuts away without a full-screen opacity fade.

All six scenes passed together in the pinned run. The measurements are sensitive to GPU clock, process scheduling and other work on this shared machine. With default Chromium flags and no CPU affinity, a separate run returned runway frame p95 values of 8.2 ms in Paris, 7.6 ms in Shibuya and 8.6 ms in Riviera. The timing script checks all six samples independently.

## Wave 5

Measured on the same machine at 1280 × 720 high with two local players, before (`6c1977a`) and after the Wave 5 art. `timing.mjs` ran twice per build, alternating, one browser at a time over ANGLE Vulkan. The host was busy with other work (load average above 90), so results moved more between runs than between builds. Ranges show both runs.

| Scene | GPU median ms | GPU p95 ms | Frame p95 ms | Calls |
| --- | ---: | ---: | ---: | ---: |
| Paris · Backstage | 2.51–2.55 → 1.72–2.17 | 2.57–2.70 → 1.74–2.49 | 5.7–6.7 → 4.3–5.2 | 35 → 31 |
| Shibuya · Runway | 4.21–5.11 → 4.02–5.96 | 4.94–5.57 → 6.15–6.36 | 9.9–10.6 → 9.8–10.8 | 35 → 34 |
| Riviera · Runway | 3.03–5.30 → 4.79–6.09 | 5.68–5.72 → 5.39–7.36 | 9.6–10.1 → 9.2–13 | 42 → 40 |

Peak calls over complete shows are 37 in Paris, 39 in Shibuya and 40 in Riviera, sampled every third tick. Shibuya was checked with four seeds and casts. No programs compile during play.

## Original optimization

Tested on DOMI Ubuntu with Chromium and ANGLE over Mesa Intel Graphics (ARL), at 1600 × 900 high, device scale 1. The original game came from `170b0e4`. Both builds used the same two-player seed, uncapped rAF, fixed resolution, and blocking one-pixel GPU readback. See [the reproduction commands](README.md#check).

Each entry shows the original and optimized result. FPS, mean and p95 describe the last three seconds of each nine-second sample. Worst frame, draw calls and triangles are maxima over the entire sample. Calls include all render passes.

| Venue and phase | FPS | Mean ms | p95 ms | Worst ms | Calls | Triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Paris · Backstage | 48 → 108 | 20.63 → 9.29 | 23.2 → 10.6 | 51.7 → 30 | 159 → 37 | 624884 → 116298 |
| Paris · Runway | 44 → 93 | 22.56 → 10.79 | 30.2 → 11.8 | 37.4 → 30.6 | 139 → 37 | 682512 → 148428 |
| Shibuya · Backstage | 61 → 160 | 16.29 → 6.25 | 19.4 → 7.6 | 34.3 → 20.9 | 146 → 39 | 565332 → 116302 |
| Shibuya · Runway | 47 → 61 | 21.36 → 16.31 | 25.1 → 17.2 | 31.8 → 20.2 | 134 → 36 | 547698 → 126047 |
| Riviera · Backstage | 56 → 121 | 17.78 → 8.24 | 20.8 → 9 | 43.4 → 19.4 | 147 → 37 | 758894 → 116298 |
| Riviera · Runway | 47 → 123 | 21.39 → 8.16 | 25.8 → 8.7 | 30.3 → 17.8 | 177 → 41 | 1083456 → 211345 |

## Curtain transition

The probe renders 75 synchronized frames from the closed curtain through the opening of the catwalk. Cut and catwalk times include simulation, rendering and GPU readback. Whole-show peaks include the ready screen, timed samples and additional checkpoints.

| Venue | Curtain cut ms | First catwalk tick ms | Worst transition ms | Whole-show peak calls after | New programs after warmup |
| --- | ---: | ---: | ---: | ---: | ---: |
| Paris | 22.4 → 5.8 | 26.5 → 7.1 | 26.6 → 8.4 | 41 | 0 |
| Shibuya | 17.1 → 10.9 | 20.1 → 13.1 | 20.1 → 13.1 | 43 | 0 |
| Riviera | 17.3 → 5.1 | 22.7 → 6.5 | 22.7 → 6.6 | 42 | 0 |

The 100 ms Paris spike from the earlier report did not recur in the baseline. Concurrent work on the shared host varied during the tests. These measurements describe individual runs. The 8.33 ms budget was exceeded on some frames. No console or WebGL errors were reported.

The full-show browser check also exercises Web Audio lifecycle transitions before timing begins. The lockstep check uses Wave 0’s packet implementation with simulated delivery delays. The controller tests inject keyboard, pointer and Gamepad API events.
