# Ironveil Duel

Original 2.5D/3D martial-arts fighting game built for BotBento Arcade's fixed-60-Hz replay, Bot Arena, and online room contracts.

## Files
- `duel.js` — Deterministic simulation (frame data, combos, blocking, sweeps, overheads, throws, projectiles, EX supers, opponent AI, symmetrical 2-player mode, `inspectSlot`, and `duelInput` bot driver). Keep this independent of rendering, palette, and wall-clock time so `checkReplay` and Worker leaderboards stay verifiable.
- `pvp.js` — Compact 1-byte digital input codec and deterministic 60 Hz lockstep synchronizer for live 2-player online duels (`#race=<token>` rooms) with AI takeover on disconnect.
- `roster.js` — Four original Mortal Kombat–styled fighters (`kaelen`, `nadia`, `tariq`, `vesper`) and three moody arenas (`lantern-courtyard`, `storm-dojo`, `basalt-crucible`). All fighters share balanced competitive frame data for fair verified leaderboards.
- `assets.js` — Browser asset loader and `THREE.AnimationMixer` skeletal combat controller binding the four rigged PBR fighter GLBs (`public/ironveil/{kaelen,nadia,tariq,vesper}.glb`), 17 CC0 Mesh2Motion combat motion clips (`public/ironveil/anims.json`), and Poly Haven CC0 environment props, PBR textures, and 360° skies (`public/ironveil/props.glb`, `public/ironveil/tex/`). Falls back cleanly in Node exports and single-file offline HTML.
- `fighter-mesh.js` — Offline/Node fallback procedural sculpted fighter rig (used for texture-free `public/artifacts/ironveil.glb` export and `offline/ironveil.html`).
- `textures.js` — Offline/Node procedural PBR map & reflection fallback.
- `post.js` — Opt-in HDR `EffectComposer` pipeline (`RenderPass`, `UnrealBloomPass`, filmic vignette & split-tone grade `ShaderPass`, `OutputPass`) registered via `stage.setDraw`.
- `hud.js` — Mirrored fighting-game HUD (twin lifebars, round pips, timer, EX gauges, combo badges, animated round/KO/super callouts) and live 3D fighter/stage launch chips.
- `index.js` — Three.js cinematic ACES Filmic arenas with Poly Haven CC0 stone/roof PBR materials, sculpted stone fire pits, guardian statues, temple lanterns, cliff outcrops, pagoda architecture, ground mist, skeletal fighting animations, signature projectiles, VFX, `botPolicy`, `fightHud`, `prepare()`, `createShowcaseAsset()`, and `createAsset()`.
- `meta.js` — Gallery metadata, controls, and scoring text.
- `ironveil.test.mjs` — Deterministic Node unit tests (solo, 2P combat, lockstep PvP, disconnect fallback, split keyboard, Worker PvP relay).

## Commands
- `node --test src/games/ironveil/ironveil.test.mjs`
- Regenerate covers after visual edits with `scripts/ironveil-chrome.mjs --covers` (or `scripts/capture.html?game=ironveil` and `scripts/studio.html?game=ironveil`).

## Light and surfaces

Silk standards and the fighters catch the arena’s backlight. Only the rain on the Storm Roof Dojo reflects the fight, and only on high quality. The thin film has no submerged bed for caustics. Contact shadows stay under both fighters in either mode.
