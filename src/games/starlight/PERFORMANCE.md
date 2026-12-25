# Starlight Runway performance check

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
