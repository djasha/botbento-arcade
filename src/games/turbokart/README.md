# Turbo Bento Kart

Choose a course and run three laps against six rivals. In solo play a seventh bot drives the second seat. Drift by holding a turn and Alt, then release after blue, orange or rainbow sparks. Cruise is automatic. Touch and Relaxed apply full throttle after GO unless braking. The right lane under the crystal cave on Sugar Volcano cuts through the bend.

| Input | P1 | P2 | Controller | Touch |
| --- | --- | --- | --- | --- |
| Steer | A / D | Left / Right | Left stick or D-pad | Stick |
| Accelerate / brake and reverse | W / S | Up / Down | RT / LT, stick or D-pad | Stick or arrow pedals |
| Item | Space, F or J | N, / or numpad 1 | A, X or RB | Item |
| Hop and drift | Left Shift, G or K | M, ., numpad 2 or right Shift | B, Y or LB | Drift |

The grid holds for 1.8 seconds. Press accelerate while **2** is lit and hold through **GO!** for a rocket start. Holding from **3** stalls your kart for 0.35 seconds. Release and press again on **2** to recover. Each seat gets its own start, including in online play. On touch, leave the stick centered and hold ↑ from **2** for a rocket start. Use ↓ to brake. The shell records the resulting pedal inputs before sending them to a peer or saving a replay.

The lap banner shows the fastest completed lap as minutes, seconds and hundredths. Timing starts at GO. After the finish, the camera follows the winning driver or team at the arch for nine seconds. Reduced motion keeps the camera still.

A single driver can use both sets of keys. Pressing hop up to seven ticks before landing still counts.

Rivals chase or wait for the leading human. `BANDS` in `sim.js` sets their pace, slack and catch-up for relaxed, standard and expert. A driven kart is never adjusted.

Team Cup awards combined distance, finishing bonuses and 100 points per sync. Draft within 17 metres to charge the link, or pass within 4.2 metres laterally at racing speed. Both drivers receive the boost. Combined places of 4 or less earn gold, 7 or less silver, and 11 or less bronze. Versus reports a zero-based winner and disables shared boosts and friendly-fire protection.

## Grand Prix

Finish Coral Boardwalk, Lantern Skyway and Sugar Volcano in order at the same difficulty. The Grand Prix banner shows the next stage. Select its name to return to the course picker with that stage selected, then start the same mode. Online, the host uses Next stage. Play Again and other out-of-order races can improve a lap record without changing the standings.

First through eighth earn 15, 12, 10, 8, 6, 4, 2 and 1 points. Solo scores the player individually, even with an AI partner. Two-player Co-Op adds both drivers’ points against three fixed pairs of rivals. Versus scores each driver individually. Ties go to the higher finisher in the latest race. Open Standings on the result card for the whole field.

The top three earn Gold, Silver or Bronze. Local Versus keeps the higher local finish. Online Versus awards the trophy for your own seat. After the final race the next cup starts at Coral. Each difficulty keeps its best trophy and separate progress for Solo, Co-Op and Versus. Each course keeps the fastest lap by a local driver across all difficulties and modes.

## Integration

The shell loads `meta.js`, awaits `prepare()`, then calls `createGame`. Supply `options.coopMode` as `solo`, `local2p` or `online2p`, plus `subMode`, `stageId`, `character`, `partner`, `difficulty` and `localSlot`. Optional `autoAccelerate` overrides the default assist. The shell owns input mapping, networking, stage selection and registration. This directory does not register a catalog entry or a network route.

- `sim.js` and `items.js` run one 60 Hz step per update. Always pass inputs in P1, P2 order. A disconnected seat uses null to enable the pilot. The 108 grid ticks count toward the room limit of 18,000 ticks. The selected camera and audio never feed the simulation.
- `cup.js` stores finish orders, trophies and lap ticks under `botbento.arcade.turbokart.cups.v1` in localStorage. If saving fails, progress lasts for the visit. Only the player's results screen records a race. Replays, spectators and simulation ticks never consult this data.
- `tracks.js` owns the closed splines, bank profile, pickups and shortcuts. `world.js` merges the surface ribbons by material and batches prelit scenery in 38 m sections for per-camera culling. The asphalt shader uses the track photograph for both exposed aggregate and roughness.
- `index.js` turns race events into sound and spring motion, places everything at the sub-tick `alpha`, and installs a custom stage draw pass. In local play the left or upper view follows P1. Online play draws the local slot full-screen.
- `hud.js` paints every label and item picture into one texture at load, then draws each view's overlay as a single instanced call. The views share centreline samples and reuse their buffers between simulation ticks. `shellEdges` reads how far the shell's stats and touch pad reach into the canvas, so nothing is covered.
- `audio.js` runs one Web Audio graph: two engines, tires, turbo, slipstream, cues and the tune. Each frame holds the master gain open for 180 ms on the audio clock. When the shell stops drawing on pause or a hidden tab, the sound closes by itself and the context is suspended. It reads `options.audible()` every frame and while the podium fanfare plays. A restored run replays its ticks silently.
- `music.js` holds three original 16-bar tunes as text and renders each to a loop once, off the frame loop. Lap three raises tempo and pitch by two semitones and adds a drum and arpeggio layer.
- `karts.js` assembles the animated rigs and builds the same indexed racing slicks for the race and gallery. The boost cores, translucent shells and motes share the glow batch. A race packs all eight karts and their effects into four batched meshes. The standalone gallery and network-restricted offline edition use `assets.js`, a synchronous recipe generated from the same Blender source. The offline edition uses flat surface colors.
- `CREDITS.md` lists the original photos, panorama and output sizes.

## Rebuild from the repository root

Use Blender 5.3, Python 3 with Pillow and curl. Only the surface bake needs internet access. It resolves the current 2K files through Poly Haven's asset API and verifies each download against its published checksum.

```sh
python3 scripts/turbokart/surfaces.py
blender --background --factory-startup -t 4 --python-exit-code 1 --python scripts/turbokart/kart.py
```

## Verify

```sh
node --test src/games/turbokart/turbokart.test.mjs test/coop-platform.test.mjs
CHROMIUM="$(command -v chromium)" node scripts/turbokart/turbokart-chrome.mjs
```

The second command requires a resolvable Playwright installation. Set `NODE_PATH` to its module directory for a global install. The script intercepts requests in memory, exports the gallery GLB, drives two pilots, benchmarks 300 split-screen frames per course after 60 warm-up frames and checks WebGL state. The hardware path runs uncapped at 1280 × 720 with antialiasing. Each 60 Hz tick gets two presentations with interpolated poses. A one-pixel readback waits for GPU completion before the next animation callback. Frame times include that wait and browser scheduling. GPU times use disjoint timer queries when available. The report includes draw calls, frames at or over 8.3 ms, resource growth and late static texture uploads. Outside the timed window the script checks both rocket starts, samples the rest of the race every eight ticks and captures both lap banners and the podium. It checks the next-course controls, standings, trophy and lap saves, and rejects more than 34 draws in any sampled split-screen frame. Dynamic batch data changes as the karts move. It writes PNGs to the ignored `scripts/turbokart/test-results/` folder. Set `SOFTWARE=1` for SwiftShader on hosts without Vulkan. Use `FRAMES` and `CAPTURE_DIR` to change run length and output location.

## Light and surfaces

Paint, chrome and tires share a draw with separate roughness values. Each view has its own checkpoint glow and tire contacts. The banked road uses a painted sky reflection, and its thin polish has no underwater caustics. Light passing through leaves and flags is baked into the scenery.
