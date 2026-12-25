# Paws & Fury: Brawler Clash

The arcade shell loads the choices in `meta.js`, awaits `prepare()` and calls `createGame()`. The shell owns the renderer, inputs, room, pause and results. All gameplay is in `sim.js` at 60 ticks per second. The view uses the same camera for both seats.

## Playing

| | Move | Strike | Special |
| --- | --- | --- | --- |
| Alone or online | WASD or arrows | Space, F, N, J | Shift, G, M, K |
| Shared keyboard, P1 | WASD | F, Space, J | G, Left Shift, K |
| Shared keyboard, P2 | Arrows | N, /, Numpad 1 | M, ., Numpad 2, Right Shift |
| Each controller | Stick or D-pad | A, X, RB, RT | B, Y, LB, LT |
| Touch | On-screen stick | Strike | Special |

The closest threat gets soft lock. Tap Strike for a light hit, or hold it to chain through the launcher. A strike just out of reach steps in. A fresh press near a crate or bomb lifts it unless a rival is within reach. Tap again to throw. Launch pads enable aerial attacks. Presses are remembered for 14 ticks on Strike and 10 on Special. A Special tap keeps the stick direction you pressed, even during hitstop.

Special with neutral or forward input casts a signature move. Sideways or backward input rolls through damage, even with full Fury, and cancels the end of a strike. A second roll within 46 ticks has a shorter safe window. Full Fury spends the meter on a finisher.

- **Co-op** has four minion waves and Mecha-Tanuki. Alternate hits on one enemy within 40 action ticks for a volley. Unbroken swaps pay 75, 100, 125 and then 150 points and hit harder. Three in a row staggers the boss. Stand beside a downed ally for 60 action ticks to revive them. That gives both of you 25 Fury and knocks nearby minions back.
- **Style** counts hits less than 48 action ticks apart. Hitstop pauses the timer. In solo co-op only your contacts count. In two-player co-op both partners build the same combo. At 2, 5, 8 and 12 hits you reach B, A, S and SS! The highest rank pays 50, 125, 250 or 500 points once per cleared wave. In versus each player earns their own bonus at match end.
- **Floor warnings** converge on Dojo tiles for the last 50 ticks before a shock. On the Toy-Ship, arrows point out of each cannon and toward the downhill rail. The charge lane turns white when Mecha-Tanuki locks its heading for the last 14 ticks.
- **Twin Dragon** needs both meters full. The first Special calls the partner for 30 ticks. If the second arrives in time, both cast it. Otherwise the caller casts a solo finisher.
- **Mecha-Tanuki** slams inside a red circle. Below 60% health, marked on its bar, it also charges down a marked lane. A charge that meets a rail stuns it for 70 ticks.
- **Versus** starts with three stocks each. Empty HP or crossing the rim from knockback costs a stock. Fighters fly further as their health drops. Stars restore 45 Fury and dumplings restore 32 HP.
- The floating bars show health above Fury. Orange is P1 and cyan is P2. The small squares count stocks in versus. The pale strip behind health is damage just taken.

## Integration

Pass `options.coopMode` as `solo`, `local2p` or `online2p`, `subMode` as `coop` or `versus`, and the selected IDs as `stageId`, `character` and `partner`. Send inputs in P1, P2 order to `update(1/60, p1, p2)` on both devices. A missing or null slot invokes the deterministic bot. Use an empty object for a connected idle player. The shell handles digital input encoding and transport. The local slot only selects the status hint. The shell routes rumble by slot. Versus results include zero-based winner and both scores.

`difficulty` is `relaxed`, `standard` or `expert`. It scales enemy health, damage, speed and warning time in co-op, and how often the CPU commits in solo versus. It does not change a two-player duel. `accent` recolors P1. The stock accent keeps the fighter's own color. `quality` and `reducedMotion` only affect the view.

The final KO still finishes the simulation on the impact tick. The game stretches the hit over 0.45 seconds and pivots to the winners in the ended view. Because the shell only draws one ended frame, the game requests up to 2.6 seconds of additional stage draws, cancelled by reset or disposal. Reduced motion uses a still pose and immediate results.

## Sound

`score.js` holds the three songs, the effects and their synth voices. `audio.js` paints them into buffers off the main thread once per page and plays them. Each song has a second layer, a semitone up, for the boss and for a last stock. The shell passes `options.audible`. Without it, the game uses the shell's own `sound`.

The shell stops calling `render` when it pauses or the tab hides, and sends no other signal. Each drawn frame therefore keeps the sound gate open for 0.2 seconds. When frames stop, the gate closes and the audio context suspends. The music resumes from the same beat. Events from a restored save are dropped unless they happened in the last eight ticks.

Edit `roster.js` for tuning and choices, `fighters.js` for joints and poses, `arenas.js` for stage art, `galleon.js` for the Toy-Ship's hull, rails and sails, `vfx.js` and `hud.js` for feedback, and `score.js` for music and effects. The Blender bank contains separate head, ear, coat, glove and boot surfaces. Three.js merges the detail pieces per rigid joint. Offline and synchronous model export use the same rig with primitive fallback forms when the bank is unavailable. No external assets are fetched at play time.

## Drawing budget

Keep peak draw calls at 20 or fewer. Auto scales the multisampled desktop buffer to 80% on each axis. High retains full resolution. Each layer is one merged, vertex-coloured draw. `cull()` drops faces that no camera can see. `bake()` folds the stage's fixed lights into the vertex colours, so scenery needs no lighting. The planks use `boards()`, which lights a floor that never turns. Keep new scenery inside an existing batch, and call `cull()` before `bake()`. The cameras that `cull()` allows for are listed in `assets.js`; widen them if a camera moves further.

The six clockworks share one skin. Its draw range covers the active fighters. Weapons are part of the fighter's skin and shrink to nothing when sheathed. The glow on a weapon grows with Fury, and all of it comes from the shared pools in `vfx.js`.

## Rebuild and check

From the repository root with Blender 5.3, Python 3 with Pillow 12, and the project's Node dependencies installed, run

```sh
blender -b -t 4 --factory-startup --python scripts/pawsfury/sculpt.py
python3 scripts/pawsfury/surfaces.py
node --test src/games/pawsfury/pawsfury.test.mjs test/coop-platform.test.mjs
node scripts/pawsfury/pawsfury-chrome.mjs
npm run build && node scripts/pawsfury/shell-bench.mjs
```

Only the surface bake needs network access. It checks each source against Poly Haven's file metadata. An optional cache directory argument reuses JPGs named with the asset UID followed by `_diff.jpg` or `_nor.jpg`. See [credits](CREDITS.md).

The QA script uses Playwright available through Node's module search path. It builds in memory and intercepts local requests. Captures default to the ignored directory `scripts/pawsfury/captures.local`. Pass a directory as the first argument to change it. Set `CHROMIUM` for a custom executable, `PAWS_FLAGS` for Chromium arguments and `FRAMES` for measured frames after warmup. Run one Chromium at a time. On Ubuntu with Intel Mesa, the hardware run used

```sh
__EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/egl_vendor.d/50_mesa.json \
VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/intel_icd.json \
PAWS_FLAGS="--use-gl=angle --use-angle=vulkan --enable-features=Vulkan --disable-vulkan-surface --enable-vulkan --disable-software-rasterizer" \
FRAMES=180 node scripts/pawsfury/pawsfury-chrome.mjs
```

`shell-bench.mjs` measures the built arcade page, with the shell's HUD and adaptive resolution. It reports the buffer size, draws, GPU, CPU and frame time as median / p95 for the lobby, a co-op wave, the boss and versus on each stage. Pass another build directory to compare two versions, and a second directory for captures. `CASES=ship-coop,tea-boss,dojo-wave4` picks cases. It uses the same `CHROMIUM`, `PAWS_FLAGS` and `FRAMES` variables. Compare builds by alternating them on an idle machine, because integrated GPUs change clock speed between runs.
