# Wave 1 performance and visual checks

Chromium 161.0.8219.4 on the NVIDIA GeForce RTX 5050, using ANGLE OpenGL ES 3.2 on Ubuntu. The baseline was built from `7ac0b1c` before edits. Each pair reads **baseline → Wave 1**. The [baseline](before.json) and [updated measurements](after.json) include unrounded timings and individual long tasks.

## Network and startup

Each column shows one run per build. Transfer sizes are HTTP Resource Timing bytes including navigation and estimated headers. The two network profiles gave identical transfer sizes and counts. Ready covers the first frame after the shell drew the scene and enabled play. Total includes the subsequent background downloads.

| Game | Ready at 25 Mbps (ms) | Ready locally (ms) | Ready bytes | Ready requests | Total bytes | Total requests |
|---|---:|---:|---:|---:|---:|---:|
| Ironveil | 3718.8 → 2178.6 | 636.3 → 690.8 | 6,394,340 → 2,512,361 | 40 → 33 | 6,394,903 → 3,311,488 | 41 → 45 |
| Ironroad | 8773.4 → 4642.4 | 1753.2 → 1070.5 | 10,974,233 → 2,289,076 | 48 → 29 | 10,974,796 → 4,930,541 | 49 → 56 |
| Wreckforge | 7672.5 → 1672.0 | 1274.3 → 682.8 | 12,568,087 → 2,189,717 | 53 → 28 | 12,568,650 → 7,503,144 | 54 → 60 |
| Apex GT | 9074.3 → 4530.7 | 2075.4 → 1100.1 | 10,476,420 → 1,437,604 | 68 → 27 | 10,476,983 → 6,535,693 | 69 → 75 |

## Startup work and frame pacing

Times in milliseconds. Prepare includes asynchronous downloads, decoding and worker waits. Create measures the synchronous game factory. Longest task is the largest main-thread task that started before ready, including renderer setup and the initial draw. These measurements overlap. Frame percentiles measure uncapped animation callback intervals during play. They include background streaming and exclude the later screenshot and canvas probes.

| Game | Link | Prepare | Create | Longest task | p50 | p95 | p99 |
|---|---|---:|---:|---:|---:|---:|---:|
| Ironveil | 25 Mbps | 1972.4 → 749.6 | 33.4 → 40.1 | 1481.0 → 1013.0 | 1.2 → 1.0 | 16.1 → 14.4 | 27.4 → 22.5 |
| Ironroad | 25 Mbps | 3469.5 → 681.1 | 666.8 → 391.9 | 5031.0 → 3543.0 | 3.0 → 2.3 | 19.0 → 16.8 | 22.5 → 22.6 |
| Wreckforge | 25 Mbps | 4027.7 → 668.1 | 226.7 → 153.0 | 3381.0 → 602.0 | 1.4 → 1.2 | 21.1 → 12.1 | 44.6 → 28.0 |
| Apex GT | 25 Mbps | 3245.3 → 552.5 | 842.2 → 211.4 | 5555.0 → 3575.0 | 1.7 → 1.3 | 28.0 → 15.1 | 33.4 → 28.9 |
| Ironveil | Local | 95.4 → 83.4 | 32.2 → 24.9 | 431.0 → 338.0 | 1.0 → 0.9 | 17.9 → 9.4 | 27.7 → 24.0 |
| Ironroad | Local | 101.4 → 287.7 | 648.0 → 282.8 | 1567.0 → 647.0 | 3.4 → 2.9 | 17.8 → 14.0 | 25.0 → 16.5 |
| Wreckforge | Local | 157.4 → 149.5 | 217.5 → 153.6 | 1048.0 → 436.0 | 1.2 → 1.1 | 16.3 → 16.2 | 47.9 → 56.4 |
| Apex GT | Local | 58.2 → 406.7 | 877.0 → 200.9 | 1949.0 → 581.0 | 1.6 → 1.2 | 29.4 → 17.2 | 33.5 → 29.8 |

All four initial transfers fit under 3.5 MB. Wreckforge reached the 3× cold-load goal on the throttled run. Ironveil, Ironroad and Apex GT fell short. Initial rendering still has long tasks, particularly on Ironroad and Apex GT. The local Ironveil sample took longer than the baseline. The Wreckforge local p99 also increased. The 8.33 ms budget for a steady 120 Hz display remains a target. Callback intervals cannot establish the refresh rate of a physical display.

## Reproduction

Build with `npm run build` and run `node scripts/flagship-bench.mjs` from the checkout root with Playwright and its Chromium installed. To measure the baseline, copy just the benchmark script to the baseline checkout. Set `PLAYWRIGHT_PATH` to the Playwright entry module for an external installation and `QA_SHOT_DIR` to an existing directory for captures. This hybrid graphics machine used `__NV_PRIME_RENDER_OFFLOAD=1` and `__GLX_VENDOR_LIBRARY_NAME=nvidia`. Check the renderer printed on launch.

The harness serves the build through the site Worker on loopback, substitutes local files for the upstream origin and gzips JS, HTML, CSS and JSON. A fresh cache-disabled browser context loads each game, first at 25 Mbps with 20 ms CDP latency, then locally. Browser and driver shader caches can remain warm, particularly for localhost. These single observations are sensitive to shader compilation and GPU scheduling.

The harness adds startup marks to the built JS in memory, uses a 1920 × 1080 viewport and holds W and Space after starting. It samples at least 420 frame intervals through at least 3.6 seconds from ready. The initial baseline harness sampled transfer counts immediately after ready and at the end of play. The updated harness filters the ready sample by response completion time and waits for network idle for totals. It additionally checks rendered pixels after timing to catch black frames that pass WebGL error checks.

The former 840.63 kB online bundle contained most of Three.js. The online chunk now measures 95.55 kB, plus 365.04 kB for the renderer and 383.11 kB for the core. Games still need Three.js. The page defers Bot Arena, rival, social and replay inspection code until needed. GLTFLoader and HDRLoader were already separate chunks. GLTFExporter is used for asset packaging.

## Inspected 1080p gameplay frames

- [Ironveil](ironveil.webp) shows the animated fighters, statue detail and reflected lantern light. Kaelen's dark costume blends into the wall in shadow.
- [Ironroad](ironroad.webp) shows nitro exhaust, a nearby rival and a clear view of the barrier ahead.
- [Wreckforge](wreckforge.webp) shows the rig, flash, dust, debris and distant buildings together. The previous bloom pass could turn the entire canvas black during explosions.
- [Apex GT](apexgt.webp) shows the pack, blue exhaust reflections and sunlit wet asphalt.

The existing gallery covers remain in place. Each launch page uses a smaller poster rendition of its cover. The gameplay frames above are review copies and are excluded from the production build.

## Asset preparation

The large files in the original packs included a 2.96 MB Wreckforge prop library, a 2.43 MB Ironroad prop library, a 1.90 MB Ironroad asphalt normal map and 1.12–1.19 MB HDR skies. The published game folders now contain 3.25 MB for Ironveil, 4.45 MB for Ironroad, 7.09 MB for Wreckforge and 6.55 MB for Apex GT, including posters and secondary detail.

- Encode source JPEGs with cwebp using method 6 and sharp YUV. Use quality 83 for diffuse and normal maps up to 1024 pixels, 78 for roughness and packed ARM maps up to 512 pixels, and 88 for skies at their original dimensions. Use Blender to resample the HDR light maps to 512 × 256.
- Generate each preview atlas from sorted diffuse filenames and the tree texture if present, with four 128 × 128 tiles per row. Keep this order synchronized with the surface loader. Encode the atlas as WebP at quality 86. Posters use a 960-pixel wide WebP at quality 76.
- Use glTF Transform to weld, deduplicate, prune and encode embedded images as WebP. Preserve node names and hierarchy by disabling flattening, joining, instancing, palette conversion and simplification. Reorder for size, split secondary scenery into its own file, and encode with Meshopt. Quantize fighter positions to 16 bits and normals to 12 bits, leaving bones and weights out of the quantization pattern. The 17 animation clips are stored separately in the original motion JSON.
- The decoder ships with Three.js and runs in a same-origin worker. WebP uses browser decoding. No external transcoder, new executable file extension or change to the page CSP is needed.

## Functional checks

The test suite passed 394 tests. The production build verified all 13 games through the site Worker, and the separate Worker build passed. The largest single-file HTML was Ironveil at 1,998,906 bytes. All four flagship offline editions launched from disk without HTTP requests. Browser checks covered desktop keys, emulated mobile touch, bot play while deliberately holding back secondary files, and two players plus a spectator connected to the local Match implementation. Production rooms and physical phones were outside these checks.

The gameplay changes affect the outcome of recorded inputs. Release the matching replay verifier and clients together. The tests cover resuming and verifying recordings made under the new rules. Older saves and mixed-version matches may diverge.
