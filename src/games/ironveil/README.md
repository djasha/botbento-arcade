# Ironveil Duel

Original 2.5D/3D martial-arts fighting game built for BotBento Arcade's fixed-60-Hz replay, Bot Arena, and online room contracts.

## Files
- `duel.js` — Deterministic simulation (frame data, combos, blocking, sweeps, overheads, throws, projectiles, EX supers, opponent AI, symmetrical 2-player mode, `inspectSlot`, and `duelInput` bot driver). Keep this independent of rendering, palette, and wall-clock time so `checkReplay` and Worker leaderboards stay verifiable.
- `pvp.js` — Compact 1-byte digital input codec and deterministic 60 Hz lockstep synchronizer for live 2-player online duels (`#race=<token>` rooms) with AI takeover on disconnect.
- `roster.js` — Four original fighters (`kaelen`, `nadia`, `tariq`, `vesper`) and three stages (`lantern-courtyard`, `storm-dojo`, `basalt-crucible`). All fighters share balanced competitive frame data for fair verified leaderboards.
- `index.js` — Three.js 3D arenas, articulated fighter rigs, procedural melee animations, signature per-fighter projectiles, kinetic slash arcs, uppercut pillars, EX shockwaves, diegetic HP/EX/round-pip bars, dynamic fighting camera, `botPolicy`, and `createAsset()` export (`Ember Ronin Champion`).
- `meta.js` — Gallery metadata, controls, and scoring text.
- `ironveil.test.mjs` — Deterministic Node unit tests (solo, 2P combat, lockstep PvP, disconnect fallback, split keyboard, Worker PvP relay).

## Commands
- `node --test src/games/ironveil/ironveil.test.mjs`
- Regenerate covers after visual edits with `scripts/ironveil-chrome.mjs --covers` (or `scripts/capture.html?game=ironveil` and `scripts/studio.html?game=ironveil`).
