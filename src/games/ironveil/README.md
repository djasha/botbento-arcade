# Ironveil Duel

Original 2.5D/3D martial-arts fighting game built for BotBento Arcade's fixed-60-Hz replay, Bot Arena, and online room contracts.

## Files
- `duel.js` — Deterministic simulation (frame data, combos, blocking, sweeps, overheads, throws, projectiles, EX supers, opponent AI, and `duelInput` bot driver). Keep this independent of rendering, palette, and wall-clock time so `checkReplay` and Worker leaderboards stay verifiable.
- `roster.js` — Four original fighters (`kaelen`, `nadia`, `tariq`, `vesper`) and three stages (`lantern-courtyard`, `storm-dojo`, `basalt-crucible`). All fighters share balanced competitive frame data for fair verified leaderboards.
- `index.js` — Three.js 3D arenas, articulated fighter rigs, procedural melee animations, pooled VFX, diegetic overhead HP/EX bars, dynamic fighting camera, and `createAsset()` export (`Ember Ronin Champion`).
- `meta.js` — Gallery metadata, controls, and scoring text.
- `ironveil.test.mjs` — Deterministic Node unit tests.

## Commands
- `node --test src/games/ironveil/ironveil.test.mjs`
- Regenerate covers after visual edits with `scripts/ironveil-chrome.mjs --covers` (or `scripts/capture.html?game=ironveil` and `scripts/studio.html?game=ironveil`).
