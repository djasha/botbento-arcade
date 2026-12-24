# Paws & Fury: Brawler Clash

The arcade shell loads the choices in `meta.js`, awaits `prepare()` and calls `createGame()`. The shell owns the renderer, inputs, room, pause and results. All gameplay is in `sim.js` at 60 ticks per second. The view uses the same camera for both seats.

## Playing

Move with a stick, WASD or arrows. The closest threat gets soft lock. Tap A, Space, F or N for a light hit, or hold to chain through the launcher. A fresh press near a crate or bomb lifts it. Tap again to throw. Launch pads enable aerial attacks.

Tap B, Shift, G or M with neutral or forward input for a signature move. Sideways or backward input rolls through damage. Full Fury takes priority and spends the meter on a finisher.

- **Co-op** has four minion waves and Mecha-Tanuki. Alternate hits on one enemy within 40 action ticks for a volley. Stand beside a downed ally for 60 action ticks to revive them. With both meters full, press Special on the same tick for Twin Dragon.
- **Versus** starts with three stocks each. Empty HP or crossing the rim from knockback costs a stock. Stars restore 45 Fury and dumplings restore 32 HP.
- The floating bars show health above Fury. Orange is P1 and cyan is P2. The small squares count stocks in versus. Red circles warn of incoming attacks.

## Integration

Pass `options.coopMode` as `solo`, `local2p` or `online2p`, `subMode` as `coop` or `versus`, and the selected IDs as `stageId`, `character` and `partner`. Send inputs in P1, P2 order to `update(1/60, p1, p2)` on both devices. A missing or null slot invokes the deterministic bot. Use an empty object for a connected idle player. The shell handles digital input encoding and transport. The local slot only selects the status hint. The shell routes rumble by slot. Versus results include zero-based winner and both scores.

Edit `roster.js` for tuning and choices, `fighters.js` for joints and poses, `arenas.js` for stage art, and `vfx.js`, `hud.js` and `audio.js` for feedback. The Blender bank contains separate head, ear, coat, glove and boot surfaces. Three.js merges the detail pieces per rigid joint. Offline and synchronous model export use the same rig with primitive fallback forms when the bank is unavailable. No external assets are fetched at play time.

## Rebuild and check

From the repository root with Blender 5.3, Python 3 with Pillow 12, and the project's Node dependencies installed, run

```sh
blender -b -t 4 --factory-startup --python scripts/pawsfury/sculpt.py
python3 scripts/pawsfury/surfaces.py
node --test src/games/pawsfury/pawsfury.test.mjs
node scripts/pawsfury/pawsfury-chrome.mjs
```

Only the surface bake needs network access. It checks each source against Poly Haven's file metadata. An optional cache directory argument reuses JPGs named with the asset UID followed by `_diff.jpg`, `_nor.jpg` or `_arm.jpg`. See [credits](CREDITS.md).

The QA script uses Playwright available through Node's module search path. It builds in memory and intercepts local requests. Captures default to the ignored directory `scripts/pawsfury/captures.local`. Pass a directory as the first argument to change it. Set `CHROMIUM` for a custom executable, `PAWS_FLAGS` for Chromium arguments and `FRAMES` for measured frames after warmup. On Ubuntu with Intel Mesa, the hardware run used

```sh
VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/intel_icd.json \
PAWS_FLAGS="--use-gl=angle --use-angle=vulkan --enable-features=Vulkan --disable-vulkan-surface --enable-vulkan --disable-software-rasterizer" \
FRAMES=180 node scripts/pawsfury/pawsfury-chrome.mjs
```
