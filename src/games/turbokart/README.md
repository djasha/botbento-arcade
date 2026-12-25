# Turbo Bento Kart

Choose a course and run three laps against six rivals. In solo play a seventh bot drives the second seat. Drift by holding a turn and Alt, then release after blue, orange or rainbow sparks. Cruise is automatic. Relaxed applies full throttle unless braking. The right lane under the crystal cave on Sugar Volcano cuts through the bend.

| Input | P1 | P2 | Controller | Touch |
| --- | --- | --- | --- | --- |
| Steer | A / D | Left / Right | Left stick or D-pad | Stick |
| Accelerate / brake and reverse | W / S | Up / Down | RT / LT, stick or D-pad | Stick or arrow pedals |
| Item | Space, F or J | N, / or numpad 1 | A, X or RB | Item |
| Hop and drift | Left Shift, G or K | M, ., numpad 2 or right Shift | B, Y or LB | Drift |

The grid holds for 1.8 seconds. Press accelerate while **2** is lit and hold through **GO!** for a rocket start. Holding from **3** stalls your kart for 0.35 seconds. Release and press again on **2** to recover. Each seat gets its own start, including in online play. Relaxed auto-throttle only takes over after the countdown.

The lap banner shows the fastest completed lap as minutes, seconds and hundredths. Timing starts at GO. After the finish, the camera follows the winning driver or team at the arch for nine seconds. Reduced motion keeps the camera still.

A single driver can use both sets of keys. Pressing hop up to seven ticks before landing still counts.

Rivals chase or wait for the leading human. `BANDS` in `sim.js` sets their pace, slack and catch-up for relaxed, standard and expert. A driven kart is never adjusted.

Team Cup awards combined distance, finishing bonuses and 100 points per sync. Draft within 17 metres to charge the link, or pass within 4.2 metres laterally at racing speed. Both drivers receive the boost. Combined places of 4 or less earn gold, 7 or less silver, and 11 or less bronze. Versus reports a zero-based winner and disables shared boosts and friendly-fire protection.

## Integration

The shell loads `meta.js`, awaits `prepare()`, then calls `createGame`. Supply `options.coopMode` as `solo`, `local2p` or `online2p`, plus `subMode`, `stageId`, `character`, `partner`, `difficulty` and `localSlot`. Optional `autoAccelerate` overrides the default assist. The shell owns input mapping, networking, stage selection and registration. This directory does not register a catalog entry or a network route.

- `sim.js` and `items.js` run one 60 Hz step per update. Always pass inputs in P1, P2 order. A disconnected seat uses null to enable the pilot. The 108 grid ticks count toward the room limit of 18,000 ticks. The selected camera and audio never feed the simulation.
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

The second command requires a resolvable Playwright installation. Set `NODE_PATH` to its module directory for a global install. The script intercepts requests in memory, exports the gallery GLB, drives two pilots, benchmarks 300 split-screen frames per course after 60 warm-up frames and checks WebGL state. The hardware path runs uncapped at 1280 × 720 with antialiasing. Each 60 Hz tick gets two presentations with interpolated poses. A one-pixel readback waits for GPU completion before the next animation callback. Frame times include that wait and browser scheduling. GPU times use disjoint timer queries when available. The report includes draw calls, frames at or over 8.3 ms, resource growth and late static texture uploads. Outside the timed window the script checks both rocket starts, samples the rest of the race every eight ticks and captures both lap banners and the podium. It rejects more than 34 draws in any sampled split-screen frame. Dynamic batch data changes as the karts move. It writes PNGs to the ignored `scripts/turbokart/test-results/` folder. Set `SOFTWARE=1` for SwiftShader on hosts without Vulkan. Use `FRAMES` and `CAPTURE_DIR` to change run length and output location.
