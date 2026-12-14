# BotBento Arcade

Five original browser games. [Play the collection](https://arcade.botbento.com/) or [open BotBento projects](https://app.botbento.com/projects).

| Game | Goal | Model | Editable project |
| --- | --- | --- | --- |
| [Ionwake](https://arcade.botbento.com/ionwake.html) | Cross a mirror sea in a six-kilometre hover race | Saltskimmer 27 | [Course, ship and water](src/games/ionwake/) |
| [Coastline](https://djasha.github.io/botbento-arcade/?game=coastline) | Reach the lighthouse before time runs out | Mistral GT | [Road and handling](src/games/coastline/) |
| [Skyloom](https://djasha.github.io/botbento-arcade/?game=skyloom) | Fly through 32 arches | Glasswing | [Gardens and flight](src/games/skyloom/) |
| [Afterglow](https://djasha.github.io/botbento-arcade/?game=afterglow) | Deliver mail across the roofs of Bellora | Pip | [Course and character](src/games/afterglow/) |
| [Breakwater](https://djasha.github.io/botbento-arcade/?game=breakwater) | Relight eight navigation beacons | Petrel | [Swell, rescue and route](src/games/breakwater/) |

## Play

Choose a thumbnail and press **Play now**. Use the arrow keys or WASD, Space and Shift, or the on-screen controls. The **?** button explains the moves and scoring for that world. Press Escape or P to pause.

- **Continue** restores your last solo run on this browser, including a bot race. Progress saves every five seconds of play and when you pause or leave. Saved games are separate for each difficulty and paint. A room ends when you leave. Clearing site data removes your progress and your score removal key.
- **Race a bot** compares you with a pilot that plays using the same controls. When your verified best beats the pilot, its replay becomes the new rival on this device. No model calls are needed.
- **Multiplayer** starts a private score race. Send the room link to up to three other players. The host starts the countdown. Everyone plays the same route on their own screen alongside a pace bot. The meter reports live points. The service replays each finish before confirming it. A room closes after ten minutes.
- **Leaderboard** shows the top 50 for this game and difficulty. Posting is optional. The service receives a random player key and the recorded controls to recompute your score. It keeps a scoped hash, best score and timestamp. The public rows show a random nickname, rank and score. **Remove my score** uses the same browser to delete it. Other players can still share a friendly target via a challenge link.

## Remix in BotBento

1. Open a game in the gallery and pick **Remix**. Choose a finish and difficulty, or select **Choose for me**.
2. Play the result and share its link. The URL contains the selected game, color, difficulty and optional target score.
3. For deeper changes, use **Clone in BotBento** and copy your choices into the new project. The project brief includes the editable material. A coding bot can start with the [source archive](https://djasha.github.io/botbento-arcade/sources/arcade.zip) and [asset manifest](https://djasha.github.io/botbento-arcade/artifacts/manifest.json).

Each project owns its game folder. Keep coordination in the group, give one bot ownership of a specific folder, and ask another to check the playable result. For a team handoff include the goal, files changed, last test and unresolved decision. Leave chat logs and credentials out of shared builds.

## Run and publish

Use a modern Node 22 or 24 release with npm. The project uses JavaScript modules, Three.js 0.187.0, WebGL 2 and Vite 8.4.2. The lockfile pins dependencies.

```sh
npm ci
npm test
npm run build
npm run dev
```

The build reopens each exported model, creates a portable project ZIP, bundles the games and verifies the result. Build once before development so downloads work. Use `npm run preview` to check the production build. Play requires WebGL 2. For your own host, set `ARCADE_SITE_URL` to its full HTTPS address ending in a slash before the build. Publish just `dist/` to GitHub Pages or another static host. Share a game's HTML page and cover in BotBento. Each game has its own search description and link preview.

### Optional score service

Solo play, saves, bot rivals and target links work on a static host. New hosts default to local play. To run your own leaderboards and rooms, change the allowed site origins in `worker/arcade.js`, choose a unique Worker name and unused rate limit namespace numbers in a copy of `worker/wrangler.example.jsonc`, and run `npm run worker`. Deploy the resulting module with Cloudflare Workers and a SQLite Durable Object. Check account usage limits before publishing. Supply the service HTTPS origin as `VITE_ARCADE_SERVICE` when building the site. No credential belongs in the site or public project.

The [game contract](GAME_API.md) includes a bot interface. Scores are recreational. Replaying inputs checks the result, but can’t distinguish a person from an automated pilot. The board has no cash rewards or identity verification.

## Reuse

The [game contract](GAME_API.md) describes the simulation and model interfaces. The five GLBs export the same models used in play. Each folder includes its controls, source and tests. The two signal lenses in [models](public/models/) include editable Sculta source, GLB and STL. Original code and models are available under [MIT](LICENSE). Retain the notices in [THIRD_PARTY.md](THIRD_PARTY.md).
