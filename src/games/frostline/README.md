# Frostline

Carve with A/D or the arrows. Hold W or ↑ to accelerate, Space to tuck, Shift or ↓ to brake and drift. On touch, combine steering with the accelerate, Tuck or Drift pedal.

The 3 km descent lasts at most 100 seconds. Orange gates replenish boost and build a streak. Yellow gates launch the Dart. The clock, gates, jump and scoring live in `race.js` and run at 60 Hz in both the browser and the replay verifier. Change the gate sequence there. Keep the course fixed for existing scores.

Edit the ridges, ice and piste in `valley.js`, the chase camera and spray in `index.js`, and the Glacier Dart cross sections in `model.js`. Each craft owns its Livery material. The shared shell handles room standings, spectators, practice, automatic scores and offline solo play.

Run `node --test src/games/frostline/*.test.mjs` from the repository root. The model test exports and reloads the playable asset without a browser.
