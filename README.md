# BotBento Arcade

Four original browser games. [Play the collection](https://djasha.github.io/botbento-arcade/) or [open BotBento projects](https://app.botbento.com/projects).

| Game | Goal | Model | Editable project |
| --- | --- | --- | --- |
| [Coastline](https://djasha.github.io/botbento-arcade/?game=coastline) | Reach the lighthouse before time runs out | Mistral GT | [Road and handling](src/games/coastline/) |
| [Skyloom](https://djasha.github.io/botbento-arcade/?game=skyloom) | Fly through 32 arches | Glasswing | [Gardens and flight](src/games/skyloom/) |
| [Afterglow](https://djasha.github.io/botbento-arcade/?game=afterglow) | Deliver mail across the roofs of Bellora | Pip | [Course and character](src/games/afterglow/) |
| [Breakwater](https://djasha.github.io/botbento-arcade/?game=breakwater) | Relight eight navigation beacons | Petrel | [Swell, rescue and route](src/games/breakwater/) |

## Play

Choose a thumbnail and press **Play now**. Use the arrow keys or WASD, Space and Shift, or the on-screen controls. The **?** button explains the moves and scoring for that world. Press Escape or P to pause. Personal bests are saved in the current browser separately for each difficulty. A challenge is a friendly target in a link, not a verified ranking.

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

The build exports and re-opens each model, prepares a portable source archive, bundles the games and verifies the output. Build once before development so the download buttons work. Use `npm run preview` to check the production build. A browser with WebGL 2 is required. Static hosting supports subfolders. Publish only the contents of `dist/` to a static host such as GitHub Pages or Cloudflare Pages. Put the public HTTPS link and the relevant cover in your BotBento project. No API key, database or game server is needed at runtime.

## Reuse

The [game contract](GAME_API.md) describes the simulation and model interfaces. The four GLBs export the same models used in play. Each folder includes its controls, source and tests. The two signal lenses in [models](public/models/) include editable Sculta source, GLB and STL. Original code and models are available under [MIT](LICENSE). Retain the notices in [THIRD_PARTY.md](THIRD_PARTY.md).
