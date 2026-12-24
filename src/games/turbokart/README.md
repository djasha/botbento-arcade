# Turbo Bento Kart

Choose a course and run three laps against six rivals. In solo play a seventh bot drives the second seat. Drift by holding a turn and Alt, then release after blue, orange or rainbow sparks. Cruise is automatic. Relaxed applies full throttle unless braking. The right lane under the crystal cave on Sugar Volcano cuts through the bend.

| Input | P1 | P2 | Controller |
| --- | --- | --- | --- |
| Steer | A / D | Left / Right | Left stick |
| Accelerate / brake and reverse | W / S | Up / Down | RT / LT |
| Item | Space or F | N | A |
| Hop and drift | Shift or G | M | B |

Team Cup awards combined distance, finishing bonuses and 100 points per sync. Draft within 17 metres to charge the link, or pass within 4.2 metres laterally at racing speed. Both drivers receive the boost. Combined places of 4 or less earn gold, 7 or less silver, and 11 or less bronze. Versus reports a zero-based winner and disables shared boosts and friendly-fire protection.

## Integration

The shell loads `meta.js`, awaits `prepare()`, then calls `createGame`. Supply `options.coopMode` as `solo`, `local2p` or `online2p`, plus `subMode`, `stageId`, `character`, `partner`, `difficulty` and `localSlot`. Optional `autoAccelerate` overrides the default assist. The shell owns input mapping, networking, stage selection and registration. This directory does not register a catalog entry or a network route.

- `sim.js` and `items.js` run one 60 Hz step per update. Always pass inputs in P1, P2 order. A disconnected seat uses null to enable the pilot. The room limit is 18,000 ticks. The selected camera and audio never feed the simulation.
- `tracks.js` owns the closed splines, bank profile, pickups and shortcuts. `world.js` builds mesh ribbons and instanced scenery grouped in roughly 95 m sections.
- `index.js` installs a custom stage draw pass. In local play the left or upper view follows P1. Online play draws the local slot full-screen. `hud.js` draws each viewport's overlay with a canvas texture. `audio.js` follows the shell mute setting and uses shell event cues alongside local motor, tire and boost effects.
- `karts.js` assembles the animated rigs. The standalone gallery and network-restricted offline edition use `assets.js`, a synchronous recipe generated from the same Blender source. The offline edition uses flat surface colors.
- `CREDITS.md` lists the original photos, panorama and output sizes.

## Rebuild from the repository root

Use Blender 5.3, Python 3 with Pillow and curl. Only the surface bake needs internet access. It resolves the current 2K files through Poly Haven's asset API and verifies each download against its published checksum.

```sh
python3 scripts/turbokart/surfaces.py
blender --background --factory-startup -t 4 --python-exit-code 1 --python scripts/turbokart/kart.py
```

## Verify

```sh
node --test src/games/turbokart/turbokart.test.mjs
CHROMIUM="$(command -v chromium)" node scripts/turbokart/turbokart-chrome.mjs
```

The second command requires a resolvable Playwright installation. Set `NODE_PATH` to its module directory for a global install. The script intercepts requests in memory, exports the gallery GLB, drives two pilots, benchmarks 300 animation frames per course after warm-up and checks WebGL state. It writes PNGs to the ignored `scripts/turbokart/test-results/` folder. Set `SOFTWARE=1` for SwiftShader on hosts without Vulkan. Use `FRAMES` and `CAPTURE_DIR` to change run length and output location.
