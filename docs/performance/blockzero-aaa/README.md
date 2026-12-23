# Block Zero release checks

Captured on 24 December 2026 with Chromium 161.0.8219.4 on Ubuntu. The lobby, loadouts and matches run at 1920 × 1080 on a GeForce RTX 5050. The gallery uses the final production build in Chromium with software rendering. Both gallery widths have zero horizontal overflow.

## Screenshots

| Scene | Captures |
| --- | --- |
| Lobby and loadout | [Lobby](lobby.jpg) · [Vex](operator-vex.jpg) · [Kira](operator-kira.jpg) · [Brig](operator-brig.jpg) · [Nova](operator-nova.jpg) · [Ash](operator-ash.jpg) |
| Test Site | [Street](testsite-street.webp) · [Aiming down sights](testsite-ads.webp) · [Slide and elimination](slide-firefight.webp) · [Houses and ridges](testsite-overlook.webp) |
| Bento Depot | [Freight lanes](depot.webp) · [Cranes and perimeter](depot-overlook.webp) |
| Skydeck | [Roof and glass bridge](skydeck.webp) · [Skyline](skydeck-overlook.webp) |
| Arcade | [1440 × 1000](gallery-desktop.jpg) · [390 × 844](gallery-mobile.jpg) |

The capture script stages the starting positions, equipment, health, scores and inputs in local matches. The simulation produces the hits, movement and HUD. The screenshots use the game's own rendering throughout. At close range the vehicle trim and tires remain angular. Distant buildings reuse facade panels, and the silhouettes and colour grade remain stylized.

## Measurements and limits

[Frame data](performance.json) comes from a fresh browser context on a local Wrangler production build. The benchmark navigates directly to Block Zero, times the lobby after two animation frames, starts Test Site team deathmatch with 12 actors, warms up for 3.2 seconds and records 10 seconds with vsync disabled. Each sample reads back one WebGL pixel synchronously after a newly rendered frame. The drawing buffer stayed at 1920 × 1080 throughout.

Auto quality averaged 266.77 FPS across 2,668 frames in 10,001.3 ms. Frame intervals were 3.5 ms at p50, 5.1 ms at p95 and 6.5 ms at p99. Median draw workload was 63 calls and 602,962 triangles. Cold navigation to the lobby took 3,352.3 ms over loopback. Starting a match took another 276 ms. High and Ultra add cascaded shadows and screen-space occlusion. Performance with those options, a remote connection or a full battle royale remains unmeasured.

[Browser session data](online.json) covers separate player, opponent and spectator contexts at 980 × 640 on Low, public server discovery, private Depot joins, Quick Play, team chat filtering, all-chat delivery and direct WebRTC with synthetic microphone input. The test used local Worker bindings. Production BotBento accounts, external call handoff and forced TURN traversal were outside this run.

The RTX run preceded the final spotlight crop, first-person reload curves and shader precompilation fallback for browsers without KHR_parallel_shader_compile. A repeat attempt stalled in the NVIDIA kernel driver, which also blocked Blender and nvidia-smi. The earlier measurement is retained here with its original scope. The [final multiplayer rerun](online-software.json) used SwiftShader. Both runs recorded zero dropped snapshots, zero reported voice loss and no console, WebGL or HTTP errors.

## Packaging

The final test run passed 512 tests with zero skips, including 1,815 reload poses across 15 offline firearms. The simulated 100-client WebSocket test measured 0.0921 ms per server tick and 22,083 bytes per second per client. The 100-bot battle royale test measured 0.4082 ms per tick. These are local CPU tests.

The production build verified 73 web resources, 14 play links and GLBs, and 318 source files. The Worker built successfully. Fetching all 70 Block Zero art, data, font and audio files through local Wrangler returned 28,912,575 bytes in total with no failed responses. These include optional content and all three maps. The single-file export is 2,036,098 bytes and the largest arcade export is 2,119,144 bytes.

## Reproduction

Install dependencies and make Playwright, Chromium and Wrangler available. Set CHROME to a Chromium executable and PLAYWRIGHT_PATH to the Playwright package directory if installed outside the project.

```sh
VITE_ARCADE_SERVICE=self npm run build
npm run worker
wrangler dev --local --config worker/wrangler.assets.jsonc --port 8872
```

In a second shell run each check separately to avoid overlapping GPU workloads.

```sh
export BASE=http://127.0.0.1:8872/ NVIDIA=1
node scripts/blockzero-chrome.mjs --fps --report /tmp/performance.json
node scripts/blockzero-chrome.mjs --online --report /tmp/online.json
env -u NVIDIA node scripts/blockzero-chrome.mjs --software --online --report /tmp/online-software.json
node scripts/blockzero-chrome.mjs --portraits /tmp/blockzero
node scripts/blockzero-chrome.mjs --shots /tmp/blockzero --only street,duel,breach,depot,skydeck,overlook,yard,skyline
```
