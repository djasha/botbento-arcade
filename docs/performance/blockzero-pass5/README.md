# Block Zero pass 5

## Map budgets

These are uncompressed file lengths in bytes. The folder includes the lobby thumbnail, manifest, light probe, sky, terrace shading and world. The last column also includes both prop atlases under `public/blockzero/tex`.

| Map | Playable area | Relative to Test Site | World GLB | Map folder | Including both prop atlases |
| --- | --- | ---: | ---: | ---: | ---: |
| Canyon Outpost | 96 × 54 m | 2.18× | 472,112 | 865,259 | 1,521,663 |
| Coastal Meridian | 112 × 74 m | 3.49× | 869,744 | 1,298,761 | 2,130,941 |

Each map has a collision-backed cover batch at spawn and a secondary scenery batch queued after the first draw. The world and both batches use Meshopt and WebP. The texture limit is 1024 pixels on either axis. The three terrace heights share one RGB shadow mask. The offline versions use the same colliders, spawns and navigation. All 14 single-file exports passed the 2,500,000-byte limit. The largest was Block Zero at 2,249,098 bytes.

The spawn checks exercise every start and ramp through both controllers. Full room checks found no overlapping or unsupported starts. Both maps passed with 100 Battle Royale drops. Coastal Meridian also passed with 100 players in both managed team modes. These checks simulate room state locally. They do not measure 100 remote connections.

## Cold start

A fresh Chromium process opened the production build over loopback at 1920 × 1080 with Auto graphics and ANGLE SwiftShader. After the lobby appeared and two animation frames elapsed, the test started a 12-player Test Site TDM. Activation measures the interval from that call until the live state became `match`. For the separate frame check, the test waited two more animation frames and synchronously read one WebGL pixel. Each timing below is in seconds.

| Build | Navigation to lobby | Play to activation | Play to frame check |
| --- | ---: | ---: | ---: |
| c11c454 | 1.19 | 10.93 | 16.14 |
| Pass 5 run 1 | 1.41 | 8.69 | 11.47 |
| Pass 5 run 2 | 1.38 | 8.94 | 11.57 |
| Pass 5 run 3 | 1.35 | 9.27 | 11.95 |

Median activation took 8.94 seconds, about 18% faster than the single baseline run. The 2.5-second target remains unmet on the software renderer. The frame check includes synchronization overhead. Hardware GPU performance was untested.

A separate Low preset rotation ran Canyon Outpost, Coastal Meridian, Test Site and Canyon Outpost again. Three.js reported 32 geometries and 55 textures on both visits to Canyon Outpost after the scenery batch appeared.

## Captures

The 1920 × 1080 map views use the production renderer at Medium with SMAA. The camera is positioned in the live scene with players, HUD and first-person weapon hidden. Each row reports the renderer counters for that view.

| View | Draw calls | Triangles |
| --- | ---: | ---: |
| [Canyon Outpost bridge](canyonoutpost-bridge.webp) | 27 | 136,679 |
| [Watchtower sightline](canyonoutpost-sniper.webp) | 27 | 158,667 |
| [Harbor Dockyard](coastalmeridian-harbor.webp) | 30 | 273,187 |
| [Hillside Town](coastalmeridian-town.webp) | 30 | 111,773 |

The [Gunsmith capture](gunsmith-3d-zoom.webp) shows the BX-14 optic. The browser check selected all four mounts, dragged the model through a full revolution, and switched back to Finishes to verify the wider framing.
