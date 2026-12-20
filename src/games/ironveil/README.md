# Ironveil Duel

Original 2.5D/3D martial-arts fighting game built for BotBento Arcade's fixed-60-Hz replay, Bot Arena, and online room contracts.

## Files
- `duel.js` — Deterministic simulation (frame data, combos, blocking, sweeps, overheads, throws, projectiles, EX supers, opponent AI, symmetrical 2-player mode, `inspectSlot`, and `duelInput` bot driver). Keep this independent of rendering, palette, and wall-clock time so `checkReplay` and Worker leaderboards stay verifiable.
- `pvp.js` — Compact 1-byte digital input codec and deterministic 60 Hz lockstep synchronizer for live 2-player online duels (`#race=<token>` rooms) with AI takeover on disconnect.
- `roster.js` — Four original Mortal Kombat–styled fighters (`kaelen`, `nadia`, `tariq`, `vesper`) and three moody arenas (`lantern-courtyard`, `storm-dojo`, `basalt-crucible`). All fighters share balanced competitive frame data for fair verified leaderboards.
- `fighter-mesh.js` — Sculpted 8-head athletic anatomical loft meshes, quilted V-tabards, split loincloths, steel bracers, 5-knuckle combat fists, combat boots, respirator masks/helms, and signature weapons (crossed katanas, wrist blades, war-hammer, shadow-sickles).
- `textures.js` — Procedural 128×128 deterministic PBR normal/roughness maps (quilted leather, battle-scarred steel, twill cloth, temple ashlar) and dark arena equirectangular environment map for browser WebGL2 reflections (no-op in Node so GLB exports remain texture-free).
- `hud.js` — Mirrored fighting-game HUD (twin lifebars, round pips, timer, EX gauges, combo badges, signature move callouts) and live 3D fighter/stage launch chips.
- `index.js` — Three.js 3D arenas with flickering iron braziers, procedural melee animations, signature per-fighter projectiles, kinetic slash arcs, uppercut pillars, EX shockwaves, dynamic fighting camera, `botPolicy`, `fightHud`, and `createAsset()` export (`Ember Shinobi Champion`).
- `meta.js` — Gallery metadata, controls, and scoring text.
- `ironveil.test.mjs` — Deterministic Node unit tests (solo, 2P combat, lockstep PvP, disconnect fallback, split keyboard, Worker PvP relay).

## Commands
- `node --test src/games/ironveil/ironveil.test.mjs`
- Regenerate covers after visual edits with `scripts/ironveil-chrome.mjs --covers` (or `scripts/capture.html?game=ironveil` and `scripts/studio.html?game=ironveil`).
