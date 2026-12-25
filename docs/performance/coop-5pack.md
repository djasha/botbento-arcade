# Five-game two-player release check

## Release candidate on 25 December 2026

The merged build at `b919f8a` ran on Ubuntu in Chromium 161.0.8219.4 with Intel Graphics (ARL), ANGLE and Vulkan. These checks used a local Wrangler Worker. The gallery and five play pages returned HTTP 200 with the ASSETS binding. Chromium decoded all six WebP and AVIF sizes per game. All five standalone HTML files launched offline.

Each row covers 180 consecutive local two-player frames after warmup in a 1280×720 window with adaptive resolution. GPU time uses WebGL 2 disjoint timer queries around the stage draw, with no disjoint samples. Frame intervals include browser scheduling. Draw counts include both views in split screen. The last column compares ordered input pairs and simulation snapshots for two isolated tabs in a WebSocket room.

| Game | Median buffer | GPU median / p95 (ms) | Frame median / p95 (ms) | Draws median / peak | Matching ticks |
| --- | --- | ---: | ---: | ---: | ---: |
| Bento Kitchen Rush, Tier 3 Story | 1280×674 | 7.26 / 8.24 | 13.8 / 15.7 | 19 / 19 | 300/300 |
| Mosslight, split | 896×471 | 5.61 / 6.07 | 9.7 / 11.7 | 66 / 68 | 300/300 |
| Turbo Bento Kart, split | 1280×674 | 3.08 / 3.44 | 8.5 / 11.4 | 59 / 65 | 300/300 |
| Starlight Runway | 1280×674 | 2.27 / 2.49 | 7.3 / 9.0 | 33 / 33 | 300/300 |
| Paws & Fury | 1216×640 | 3.70 / 3.87 | 8.3 / 9.5 | 23 / 25 | 300/300 |

The Kart baseline reproduced a 108.4 ms interval. The first bend triggered road and sand texture uploads while the program count stayed constant. Preloading and uploading those textures during initialization brought the peak to 21.2 ms in the table run. The separate three-course Chromium check observed no late surface uploads over 300 frames per course.

Kitchen completed Day 1 and resumed Day 2 after a reload. Mouse, keyboard and virtual gamepad purchases in Cozy persisted into Story. An online host shared a Day 12 save with five beds, five machines and ten recipes. The guest harvested scallions, replanted and watered the plot. Both simulations reflected those changes, the host saved them and the guest retained their own Day 2 save. A second Kitchen room on Bamboo Express also matched all 300 ticks.

## Earlier baseline

The checks below cover Bento Kitchen at `5599b1b`.

### Live rooms

Headless Chromium 161.0.8219.4 ran the built Arcade shell through Vite preview over local HTTPS with the site's document policy. The preview proxy forwarded WebSocket upgrades to a local Wrangler Worker and its Match Durable Object. Each room used two isolated browser contexts. Both clients received the same start time, three seconds after the host started the game.

The host chose the second stage. The guest picked a character. Both clients checked the mode selection, including a switch to versus and back in games that support it. In Mosslight the players also swapped roles. Both clients moved and used different action buttons. For each of the first 300 simulation ticks we compared the ordered input pair and the serialized simulation snapshot from each client, using Mosslight's simulation digest to exclude the camera. All 1,500 comparisons matched. The rates below count received input frames over elapsed wall time, excluding the first packet. Packets can contain multiple inputs.

| Game | Stage | P1 / P2 | Host Hz | Guest Hz | Matching ticks |
| --- | --- | --- | ---: | ---: | ---: |
| Bento Kitchen Rush | Bamboo Express | Momo / Hana | 59.92 | 59.90 | 300 |
| Mosslight | Clockwork Aqueduct | Pip / Lumi | 60.28 | 60.06 | 300 |
| Turbo Bento Kart | Lantern Skyway | Kibo / Saki | 60.52 | 59.94 | 300 |
| Starlight Runway | Shibuya Prism | Céline / Ren | 59.94 | 60.07 | 300 |
| Paws & Fury | Floating Toy-Ship | Bao / Mochi | 59.85 | 60.00 | 300 |

In three additional rooms, Turbo Bento Kart, Starlight Runway and Paws & Fury each started in versus mode on the third stage. All 300 input pairs and simulation snapshots matched in each room.

### Local play and offline files

The launch checks compared both play buttons and the available stage, character and mode choices against game metadata. Two virtual gamepads sent opposing steering inputs and different buttons. After the pads went neutral, each keyboard seat moved and used an action in the same tick. Turbo Bento Kart rendered two scissored views. Moving Lumi away from Pip took Mosslight from a shared camera to a full split.

The hint and controller indicators stayed below the canvas at 1440×900, 1100×720 and 390×844. A separate touch-enabled browser run started in portrait and covered 390×844, 360×780 and 844×390. A follow-up Starlight check confirmed that Backstage clears the recipe on portrait screens. All five downloaded HTML files reached gameplay with networking disabled. No console or WebGL errors occurred in the passing runs.

For the later HUDs, both local seats used the games' bot inputs to advance to the Paws & Fury boss fight and the Starlight catwalk and judging phases. The rail stayed outside the canvas at 390, 1100 and 1440 pixels wide.

### Local two-player rendering

Intel Graphics ARL (0x7D67), Mesa via ANGLE Vulkan 1.4.354. The render engine spent approximately two seconds in RC6 during a two-second idle check before launch. One game ran at a time with high quality, adaptive resolution, a 1280×720 viewport, a 1280×674 canvas area, and browser frame limiting and VSync disabled.

The sample began after tick 175 and a further 30 warm-up intervals. Each row covers 180 consecutive frames on the initial stage. Both split-screen games ran split. Calls include all Three.js passes between the start and end of the shell draw, with automatic counter resets suspended. Intervals measure wall time between successive draws. They include browser scheduling and rendering work. The sample does not measure isolated GPU execution or sustained performance through an entire round.

| Game | Median buffer | Draws median (range) | Median ms | Mean ms | p95 ms | Max ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Bento Kitchen Rush | 1088×572 | 25 (25–25) | 10.5 | 10.685 | 12.9 | 23.4 |
| Mosslight | 1152×606 | 66 (66–68) | 8.2 | 8.227 | 8.8 | 11.4 |
| Turbo Bento Kart | 1280×674 | 58 (56–65) | 8.1 | 9.451 | 10.4 | 108.0 |
| Starlight Runway | 1280×674 | 33 (33–33) | 7.1 | 7.248 | 8.8 | 11.3 |
| Paws & Fury | 1216×640 | 23 (20–25) | 8.1 | 8.207 | 9.7 | 11.4 |

Bento Kitchen varied from 1024×539 to 1216×640. Turbo Bento Kart had the longest individual interval. Every game's p95 exceeded the 8.33 ms budget for 120 FPS.
