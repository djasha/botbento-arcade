# Breakwater

A rescue run on a moving sea. Steer between the glowing pairs of buoys and line up with the central iris. The launch cruises forward. Boost with Space and brake into turns with Shift. Aim for 1,900 points on any difficulty.

- BotBento hosted Astra created the lighthouse and eight-station route. Connected Codex contributed the fixed-step rescue simulation and tests. Connected Claude Code added an independent control-only expert run. Both ran through BotBento on a coding computer.
- Edit the order and position of the stations in route.json. Distance increases forward along negative Z. The last station must precede the 865 m finish.
- The vessel is an independent mesh assembly in vessel.js. Call createAsset with a hex paint color. The waterline is at Y zero and the bow faces negative Z.
- ocean.js shares its wave definition across the GPU surface and the hull suspension. Editing the sky and water does not alter the scoring simulation.
- The six- and eight-hole signal lenses inside public/models are original Sculta designs. BotBento’s Sculta 0.4.6 worker exported the watertight GLB and STL files. Edit a .sculta source and export a replacement with the same name. The game alternates between the two cuts and adds a brass material in landmarks.js.
- Run npm test from the project root. The two simulation test files cover turns, misses, precision, boost, control feedback and single completion. The vessel tests check the model and binary export.
