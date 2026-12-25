# Starvault

Tap left or right to slide onto a magnetic guide. Hold the accelerator to cruise faster, use Boost to burn plasma and Brake to catch a slide. On a keyboard use A/D or the arrows, W or ↑, Space and Shift or ↓ respectively.

The 60 Hz simulation in `race.js` drives both play and replay verification. Its 36 rings span 4 km. Each hit adds 22 plasma and 150 points times the current chain, capped at 6×. A miss breaks the chain. The clock expires at 100 seconds.

Edit the planet, guide rails and ring assemblies in `orbit.js`, the chase camera and exhaust in `index.js` and the Valkyrie Pod stations in `model.js`. Each pod owns its paint. The shared arcade shell provides practice rivals, verified scores, live rooms, spectators and standalone solo files.

Run `node --test src/games/starvault/*.test.mjs` for physics, scoring, disposal and a standalone GLB round trip.

## Light and surfaces

The orbital ribbon catches the pod’s shadow and the solar fins transmit violet light. Plasma collars and gate tubes carry the strongest glow. There is no standing water in orbit, so mirrors and caustics are omitted.
