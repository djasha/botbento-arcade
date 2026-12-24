# BotBento Arcade game contract

## Pilot and replay

Run a bot without a display or paid model inference. For example, this JavaScript belongs in a module in the project root.

```js
import { createRival } from "./src/rival.js";
import { checkReplay } from "./src/verify-run.js";
const pilot = createRival("breakwater", "standard");
while (!pilot.snapshot().finished) pilot.step();
const log = pilot.exportReplay();
console.log(checkReplay(log).score);
```

For a custom policy, use `createReplay`, `record` and `createSimulation` from the same modules as the browser. Each tick is 1/60 second. Check a candidate with `checkReplay` and compare on all three difficulties before replacing your last good policy. Give each game its own Git branch and run the full tests. Keep private saves and invite links out of commits. To compare a replay against live play, pass `{replay: log}` as the third argument of `createRival`. For automatic local improvement, supply `{bestReplay: log}`. A malformed, unfinished or wrong-course candidate never replaces the built-in pilot.

## Room events

The player explicitly joins a room on the approved site. The WebSocket route is `/v1/race/{game}/{difficulty}/{room}` with a random 128-bit invite in lowercase hex. The service returns `welcome` with a seat number, then `roster` with seats and host. The host sends `{"type":"start"}` after at least two players join. All drivers wait for the difference between `start` and `now` in milliseconds. Send at most one `tick` every 400 ms with integer `score` and nondecreasing `progress` from 0 to 1000. On the last tick send `{"type":"finish","run":...}` with the recorded input log, in real time. Room scores are independent of voluntary public leaderboard posts.

## Two-player games

Add `coop` to the game's catalog metadata to enable solo and two-player local play. Only `onlineLockstep: true` enables live two-player rooms. All fields are optional. An example for a game with two modes follows.

```js
coop: {
  kind: "coop-versus",      // "coop" (default), "versus" or both, starting in Co-Op
  camera: "dynamic",        // "shared", "split" or "dynamic", implemented by the game
  triggers: "buttons",      // "buttons" or "drive", defaults to the game's usual mapping
  onlineLockstep: true,
  localLabel: "2P Local",
  onlineLabel: "Play Co-Op Online",
  stages: [{ id: "hill", name: "Hill" }, "grove"],
  characters: [{ id: "fern", name: "Fern", accent: "#71e490" }, "ash"],
  supportsVersus: true,     // show both modes, initially selecting kind
}
```

Stage and character entries accept string IDs or objects with a unique string `id`, optional `name` (or `label`) and optional hex `accent`. The first stage and character are the defaults. The local picker starts with the first two characters and lets you change either seat. In a room each player selects their own character. The host selects the stage and mode.

The shell calls `createGame` with `stage`, `rumble(slot, strong, weak, ms)`, and the usual options plus `coopMode` (`solo`, `local2p`, `online2p`), `localSlot` (0 or 1), `subMode` (`coop` or `versus`), `stageId`, `character` (P1 ID) and `partner` (P2 ID). The top-level `stage` is the rendering surface with `setDraw`. The selected ID is available as both `options.stage` and `options.stageId`. The same rumble callback is available as `options.rumble`. Camera aliases `same-screen`, `split-screen` and `dynamic-split` normalize to `shared`, `split` and `dynamic`. IDs are undefined without a roster. Use `localSlot` for the view, HUD and feedback only. Motor strengths range from 0 to 1. An online player feels only their own slot.

Implement `update(1 / 60, p1, p2)` in fixed slot order. Supply deterministic AI for a missing input (`p2` is omitted in solo, either slot can be `null` after a disconnect). P1 uses WASD and F/G, P2 uses arrows and N/M. Each can use a controller. Online play uses three neutral delay ticks and one-byte digital inputs. Spectators replay both streams. Two-player runs stay out of solo checkpoints and rankings. Versus games pass a zero-based `winner` to `finish`. Co-op games can omit it.

For two cameras, import `createSplitScreen` from `../../split-screen.js`. The game positions both cameras in `render`. The stage owns drawing, resolution changes and disposal.

```js
const draw = createSplitScreen({ renderer, scene, camera1: camera, camera2: camera.clone() });
draw.setSplit(options.coopMode === "local2p", options.localSlot);
stage.setDraw(draw);
```

Call `draw.setSplit(enabled, activeSlot)` as the players move together or apart. The active slot chooses the full-screen camera. The default orientation uses a vertical divider in landscape and a horizontal divider in portrait. Override with `orientation` set to `"vertical"` or `"horizontal"`. Optional `onBeforePass(slot, camera)` and `postPass(slot, camera)` run around each render. The divider defaults to four CSS pixels and `#111624`.

## Rendering

Each game owns only src/games/<slug>/ and exports two functions from index.js. The shared shell owns the renderer, DOM, inputs, audio, pauses, run storage and route. Write vanilla ES modules importing * as THREE from "three" (r187). Use relative imports within the folder and three/addons as needed. All original, editable geometry and materials. Ship offline, no CDN, no remote requests. No source outside this project. No branding from other games.

- export function createGame({ scene, camera, renderer, seed, options, quality, reducedMotion, finish, sound }). Starts immediately in a beautiful ready view. scene is a new THREE.Scene, camera is a PerspectiveCamera (aspect maintained by shell), renderer a WebGLRenderer, sRGB output, NoToneMapping by default, shadows enabled on high only, pixel ratio capped. quality is "low" or "high". seed is an unsigned integer. options is { accent: "#rrggbb", difficulty: "relaxed"|"standard"|"expert" }. Use accent for vehicle/outfit. Defaults for each game in metadata. No listeners or RAF needed. Do not mutate renderer state that cannot be reset on game switch.
- Return { reset(), update(dt, input), render(dt, mode), status(), dispose?(), inspect?() }. Shell calls reset() before start and replay. update runs only during play at fixed 1/60 second. input is { x, y, action, alt, pressed, altPressed }, x = left -1..1 right, y = brake/back -1..1 forward, action & alt booleans (Space and Shift, touch buttons); pressed and altPressed are their just-pressed edges. Auto-run with neutral input. Give time to learn, avoid instant death. render(dt, mode) updates visual animation/camera only (mode "ready", "play", "paused", "ended"; dt variable 0..0.067, zero on pause/end). It MUST position camera and scene for a gorgeous initial ready shot without player input. Shell renders the scene. Optional inspect() returns compact numeric game state for tests.
- status() returns {score: nonnegative integer, primary: "12 / 20", secondary: "350 m", progress: fraction 0..1, hint?: short situational message}. Real score throughout. finish({score, title, detail}) once per end; higher scores better. sound("jump"|"coin"|"boost"|"hit"|"land"|"win"|"lose"|"chime") for discreet events, shell handles user mute.
- export function createAsset(accent = "#...") returns an independent THREE.Group with the star model, centered near origin, true mesh geometry using standard, basic or physical materials that work in GLTFExporter. Export and reuse this actual model in the game. No DOM/renderer required for createAsset. Aim for high visual detail, dramatic color contrast, silhouettes, atmospheric depth, contact shadows, alive environment and intentional composition, portrait and landscape. Keep CPU/GPU work modest via merging or instancing and distance budgets.
- export const meta = {title, tagline, description, accent, assetName, assetDescription, primaryLabel, secondaryLabel, action, alt, controls:[{keys:"...",label:"..."}], objective, scoring} in meta.js. Use short, clear copy. Shell imports only meta.js on gallery. Hero falls in middle, upper and lower edges under light HUD, central area clear. No opaque title screen inside a game. No UI labels or DOM controls inside the scene, diegetic details welcome.
- Add deterministic Node tests inside your game folder in <name>.test.mjs (no special deps). No main shell or global file edits. Include a brief handoff in your own directory explaining what to edit. Keep all files original and ready for public release. No private data or tooling paths.
