# Starlight Runway

A co-op fashion atelier and catwalk show for two. Each of three rounds gives both stylists 45 seconds backstage to dress two runway models for the theme on the marquee, then 25 seconds on the catwalk to land every pose. Play the **Duo Couture Show** together or go head to head in **Style-Off**, on one screen, on two devices, or alone with an AI co-stylist.

## Play

| | Move | Action | Alt |
| --- | --- | --- | --- |
| Solo or online | WASD, arrows or stick | Space / A | Shift / B |
| Local player 1 | WASD | F | G |
| Local player 2 | Arrows | N | M |
| Controllers 1 and 2 | Left stick or D-pad | A / RT | B / LT |
| Wave 0 touch | Stick | Style / Pose | Tailor / Twirl |

The controller labels above use the Xbox layout. The in-game prompts follow the connected controller family. On a shared touchscreen, player two uses keys or a controller.

**Backstage.** Action picks up, places and dresses. Alt works on what you carry: hold it at the sewing machine and let go inside the gold band for a couture finish, or tap it at the dye fountain to step through six dyes. Elsewhere, Alt passes your garment to a free teammate in co-op. It dashes when no pass is possible. The styling table holds three pieces.

Step up to a pedestal or dress its model to see the outfit turn through 360°. Each look card checks dye, silhouette and requested accessories separately. In co-op the meter between the pedestals lights when both silhouettes match and the dyes are distinct palette colours.

**Catwalk.** Cues slide toward the ring. Tilt for the four directions, press Action for a Signature Pose and Alt for a Twirl. Steer into the drifting spotlight for extra hype. Press Action on the large last cue for the Duo Finale. Land Great or Perfect together to earn the cover shot. The camera and models hold for a third of a second while the show clock keeps running.

## Scoring

- A look earns up to 100: silhouette 22, dye 16, tailoring 16, four accessories 11 each, and 2 for a complete look.
- **Duo Harmony** needs both looks in theme silhouettes and in two *different* dyes from the theme's palette.
- Three judges give one to five stars each for style, show and theme. Twelve stars or more unlocks a prestige finish for that stylist's later rounds.
- Synced poses pay the team. Two flawless looks lift the curtain early and bank the time.

## Lookbook

Each finished show earns one to five stars: the average judge's star, over both looks when sharing and over your own when competing. On one screen in Style-Off, the better player's rating counts. The **Lookbook** button on the ready and results screens shows the stars collected, the best show at each venue and the signature pieces:

| Signature | Stars | Effect |
| --- | ---: | --- |
| Rose-Gold Sequin Sheen | 3 | Rose-gold trim and brighter sequins on stitched garments |
| Diamond Starburst Tiara | 9 | Turns the Star Tiara to white diamonds |
| Imperial Velvet Cape | 16 | Turns the Silk Cape to burgundy velvet |
| Aurora Prism Halo | 25 | A ring of prism light behind the model |

Either controller can open the Lookbook with Y from the ready or results screen. Browse with the D-pad or stick, press A to wear or remove a piece and B to close.

An unlocked signature is worn at once and can be taken off in the Lookbook. Signatures never change a score. Online, each player sees only their own.

Progress is kept in this browser under `botbento.arcade.starlight.collection.v1`. If storage is blocked or full, the Lookbook says so and counts until the page closes. Bot matches, spectators and headless runs keep no collection. Tests can pass their own with `options.collection`.

## Files

| File | Holds |
| --- | --- |
| `sim.js` | The whole show at 60 Hz: movement, stations, cues, judging and both AI stylists |
| `wardrobe.js` | Garments, dyes, themes, scoring rules, signatures and the show rating |
| `collection.js` | Stars, venue ratings and unlocks, saved on the device |
| `lookbook.js` | The Lookbook button and dialog |
| `index.js` | Game entry: poses, cameras and events turned into effects |
| `models.js` | Skeleton, poses, couture material, dressable figures and `createAsset` |
| `generated.js` | Figures, garments and guests drawn from code for Node and the offline edition |
| `world.js` | The three venues, crowd, garment rail lights, instanced lights and particles |
| `flowers.js` | The Riviera arch garland, grown as painted geometry for the trim batch |
| `pipeline.js` | Atelier colour and depth cache, runway reflections, bloom and colour grade |
| `hud.js`, `audio.js` | Overlay, and the synthesised music and effects |
| `assets.js` | Loads the baked set from `public/starlight/` |

The simulation uses only `+ - * /` and `Math.sqrt` on game values, so two devices given the same inputs stay identical to the last bit. A `null` input hands that stylist to the AI until inputs return. `coopMode`, `subMode`, `localSlot`, `stageId`, `character` and `partner` (or `opponent`) come in through `options`; the venue is only a look and never changes a score.

The Wave 0 shell supplies a zero-based local slot for camera, feedback and HUD only. Both peers evaluate the same P1/P2 order and share a seed and difficulty. Style-Off reports winner 0 or 1, or null for a draw. `stageId` takes precedence over `stage`. Accent and rumble follow the local seat. Quality controls the HDR pass and effects density. Reduced motion disables camera sweeps, flashes and particles.

Rendering samples the previous and current simulation ticks using the shell’s fractional `alpha`. The stationary atelier is drawn once with overscan and depth for occlusion. The stylists, models, handoffs and workstations stay live. High quality reflects the show in the polished deck from a second camera every other frame. Performance mode keeps the grazing highlights and contact shadows. The catwalk is dry, so it needs no water caustics. Both scenes within a venue and the wardrobe are warmed at game creation.

Without the baked files, as in Node or the single-file offline edition, the game draws generated stand-ins and plays the same.

## Rebuild the art

Needs Blender 5, Python 3, `gltf-transform`, `cwebp`, `ffmpeg`, and MakeHuman's CC0 data. Set `MAKEHUMAN` to a folder with `mhgit/` (the makehuman repository) and `mhpacks/` (the `makehuman_system_assets` and `skins01` asset packs, unpacked); it defaults to `~/opbuild/dl`.

```sh
python3 scripts/starlight/fetch.py ~/.cache/starlight
bash scripts/starlight/set.sh ~/.cache/starlight
blender -b --factory-startup --python-exit-code 3 -P scripts/starlight/bake.py -- ~/.cache/starlight
```

`figure.py` shapes the body and skeleton, `cloth.py` is the tailoring toolkit, `wardrobe.py` cuts the garments, `people.py` paints the four faces and `guests.py` seats the front row.

## Check

[Read the fixed-resolution measurements for all three venues.](PERFORMANCE.md)

```sh
node --test src/games/starlight/starlight.test.mjs test/coop-platform.test.mjs
node scripts/starlight/starlight-chrome.mjs --audio --check-budget --no-fps --out /tmp/starlight
node scripts/starlight/starlight-chrome.mjs --baseline --fixed --uncapped --only atelier,dressing,strut,pose,finale --out /tmp/starlight-before
node scripts/starlight/starlight-chrome.mjs --fixed --uncapped --audio --check-budget --out /tmp/starlight-after
```

Playwright is required. Set `PLAYWRIGHT_PATH` for an external install. The default run plays three rounds in each venue, saves screenshots, and checks console and WebGL errors. `--audio` checks gesture unlock, shell pause without a render, resume, mute and disposal before the timed run. Fast-forward and benchmarks run muted. `--check-budget` rejects sampled frames with more than 37 calls and new shader programs after warmup. Use `--mode online2p --slot 1 --versus --reduced-motion --quality low --touch --size 412x915` for the portrait second-seat HUD.

`--baseline` serves the original game from commit `170b0e4` through the same harness. `--fixed` disables adaptive resolution. `--uncapped` requests uncapped animation frames. A one-pixel GPU readback synchronizes each frame. For each nine-second sample, `settled`, `meanMs` and `p95ms` cover the last three seconds. Peaks cover the whole sample and count all passes. The transition probe measures 75 consecutive frames across the curtain cut and catwalk start.

With Wave 0 integrated, run `node scripts/starlight/lockstep.mjs`. On the original game branch, pass the path to Wave 0’s `src` directory as the first argument. The script delivers delayed packets in both directions, compares equal-tick peer states and verifies final results in both modes. Set `STARLIGHT_CONTROLS` to Wave 0’s `controls.js` path to exercise that input adapter in the Node suite.

`scripts/starlight/closeup.mjs` photographs any look through the real pipeline, and `scripts/starlight/timing.mjs` reports GPU and frame times. Pass `--root` to time another checkout with the same code. `--stars 25` dresses either of them, or the full run, in all four signatures. `closeup.mjs --near gown,cyber` walks the stylists up to those rails.

`scripts/starlight/lookbook.mjs` opens the real Arcade page and works the Lookbook by mouse, keyboard, touch and a mocked controller, then with storage blocked. `--show` also plays one whole show in real time and checks that it is saved.

On DOMI Ubuntu, run one Chromium benchmark at a time. For the Intel Vulkan driver use

```sh
export __EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/egl_vendor.d/50_mesa.json
export VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json
export CHROME_ARGS="--use-angle=vulkan --enable-features=Vulkan --enable-gpu --ignore-gpu-blocklist --enable-zero-copy --enable-gpu-rasterization --enable-native-gpu-memory-buffers"
taskset -c 0-7 node scripts/starlight/timing.mjs --wave5
taskset -c 0-7 node scripts/starlight/timing.mjs --check-budget
```

These commands pin the benchmark to DOMI’s performance cores. The first serves Starlight from `255bd9c`. The second checks the working tree. The timing check runs both phases in all three venues at fixed 1280 × 720 high. It rejects a GPU median above 3.8 ms, frame p95 of 8 ms or more, over 37 draws, new programs, invalid timer results and browser errors. Use `--scene shibuya-runway,riviera-backstage` for an individual investigation.

See [CREDITS.md](CREDITS.md) for third-party art.
