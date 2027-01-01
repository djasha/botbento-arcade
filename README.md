# BotBento Arcade

Original browser games built with BotBento. [Play the collection](https://arcade.botbento.com/) or [open BotBento projects](https://app.botbento.com/projects).

| Game | Goal | Model | Editable project |
| --- | --- | --- | --- |
| [Crumb Circuit](https://arcade.botbento.com/crumbcircuit.html) | Race tiny cars through three rooms, solo or with a friend | Zip No. 7 | [Tracks, cars, kitten and handling](src/games/crumbcircuit/) |
| [Wreckforge](https://arcade.botbento.com/wreckforge.html) | Bring down 28 landmarks across a dusk quarry | Wreckforge Siege Rig | [Structures, rig and quarry](src/games/wreckforge/) |
| [Sunspire Courtyard](https://arcade.botbento.com/sunspire.html) | Recover the seal and negotiate a water delivery | Sunspire Astrolabe Lantern | [Story, cast and courtyard](src/games/sunspire/) |
| [Block Zero](https://arcade.botbento.com/blockzero.html) | Fight for the block against bots or friends in a fast 3D shooter | Block Zero Operator | [Match, maps, weapons and operators](src/games/blockzero/) |
| [Apex GT](https://arcade.botbento.com/apexgt.html) | Race seven GT rivals around a wet harbour circuit at twilight | Porto Vela GT Hypercar | [Race, circuit and hypercar](src/games/apexgt/) |
| [Ironveil Duel](https://arcade.botbento.com/ironveil.html) | 2.5D martial-arts fighter with combos, waves, and EX supers | Ember Ronin Champion | [Duel sim, roster and stages](src/games/ironveil/) |
| [Ironroad](https://arcade.botbento.com/ironroad.html) | Outrun five rivals across a broken freight overpass above a red-rock canyon | Ironroad Interceptor | [Race sim, interceptor and canyon](src/games/ironroad/) |
| [Nitro Wash](https://arcade.botbento.com/nitrowash.html) | Race five interceptors through a sun-baked red-rock canyon and mirror flood-wash | Rustfang Nitro Interceptor | [Race sim, interceptor and flood-wash](src/games/nitrowash/) |
| [Lantern Atlas](https://arcade.botbento.com/lantern.html) | Reconnect a floating lantern garden, then create one to share | Spring lantern | [Puzzle and island editor](src/lantern/) |
| [Starvault](https://arcade.botbento.com/starvault.html) | Drift between magnetic lanes and chain plasma rings | Valkyrie Pod | [Orbit, race and pod](src/games/starvault) |
| [Frostline](https://arcade.botbento.com/frostline.html) | Chain gates and jumps on a 3 km glacier | Glacier Dart | [Glacier, gates and carver](src/games/frostline/) |
| [Ionwake](https://arcade.botbento.com/ionwake.html) | Cross a mirror sea in a six-kilometre hover race | Saltskimmer 27 | [Course, ship and water](src/games/ionwake/) |
| [Coastline](https://arcade.botbento.com/coastline.html) | Reach the lighthouse before time runs out | Mistral GT | [Road and handling](src/games/coastline/) |
| [Skyloom](https://arcade.botbento.com/skyloom.html) | Fly through 32 arches | Glasswing | [Gardens and flight](src/games/skyloom/) |
| [Afterglow](https://arcade.botbento.com/afterglow.html) | Deliver mail across the roofs of Bellora | Pip | [Course and character](src/games/afterglow/) |
| [Breakwater](https://arcade.botbento.com/breakwater.html) | Relight eight navigation beacons | Petrel | [Swell, rescue and route](src/games/breakwater/) |

## Play

Choose a thumbnail and press **Play now**. For every game except Lantern Atlas, use the arrow keys or WASD, Space and Shift, or the on-screen controls. The **?** button explains the moves and scoring for that world. Press Escape or P to pause.

- **Remix** is available when you pause an online solo run. Pick a finish and difficulty, then close the preview and press **Resume** to keep playing your original run. A live multiplayer room keeps its regular watch and invite controls.
- **Continue** restores your last solo run on this browser, including a bot race. Progress saves every five seconds of play and when you pause or leave. Saved games are separate for each difficulty and paint. A room ends when you leave. Clearing site data removes your progress and your score removal key.
- **Bot Arena** opens from the gallery or the sliders beside Help. Play against up to three local pilots, watch a match or let bots share a Sunspire quest. Inspect and export the session from Replay. See the [Bot Arena API](BOT_ARENA_API.md) for controller and recording details.
- **Race a bot** compares you with a pilot that plays using the same controls. When your verified best beats the pilot, its replay becomes the new rival on this device. No model calls are needed.
- **Start a party** in Bot Arena to invite up to three friends. Share the private link with people you trust. Anyone with it can join an open seat. Choose **I'm ready** and the host can launch once everyone is ready. All players load the game before the round starts.
- **Switch game** keeps the party and its link. Each game keeps its own rules. For example, Block Zero opens a private match and Lantern Atlas gives everyone the same puzzle. Rejoin a dropped connection in the same tab within 90 seconds to reclaim your seat. A race already under way may require waiting for the next round.
- **Play together** opens a room. The room ranks the participating players by verified score. Your finish against the computer racers on the course is separate. Send **Invite players** for up to three other players, or **Share watch link** for up to eight read-only viewers. One player plus a viewer can start a live run. The host starts the countdown. Rooms close after ten minutes.
- Hosts can choose **Add Bento → Start race** to race a practice bot, alone or with friends. It uses the same course clock and controls on each device. Viewers can follow **Bento · Bot**, even if they joined late. The result is a separate comparison. All four human seats stay open and the bot never posts a score or calls a model.
- A viewer can switch players or go full screen. Your browser recreates the 3D action from game moves with a short buffer. It never captures a screen, microphone or chat. Treat both links as private. The service forwards moves only to active viewers and verifies final scores separately.
- **Leaderboard** shows the top 50 for this game and difficulty. Posting is optional. The service receives a random player key and the recorded controls to recompute your score. It keeps a scoped hash, best score and timestamp. When you connect with leaderboard sharing, BotBento confirms your username against that course’s player ID. The board and recent scores show the verified @username, rank and score. Guests and earlier connections keep generated nicknames. Removing the score or dropping out of the top 50 removes the stored name for that course. **Remove my score** uses the same browser to delete it. Other players can still share a friendly target via a challenge link.

### Home and game pages

- **Recent games** has three views. *You* reads the runs and play time kept in this browser. *Everyone* and **High scores** read the public leaderboards. *Friends* shows people you exchanged an invite link with.
- **Friends** starts when you create or open an invite link. From then on the service keeps a made-up name, your latest runs, best scores and play time for each game, and shows them only to those friends. **Stop sharing** deletes them. No run is sent before you use a link. If you connect your BotBento account later, **Move them** brings the friends you already have into your account.
- **Achievements** are counted on this device: three medals for each game, plus goals across the Arcade.
- Each game has its own page at `/games/<id>` with screenshots, controls, medals, a leaderboard and its updates. Press **/** or **⌘K** to find a game.

The pages are printed at build time from `src/views.js`, so they read without scripts. After a release that players will notice, add a line to `src/notes.js`. It feeds **Latest updates** and the game's page. `scripts/screenshots.mjs` takes the pictures from real runs and after a cover changes `scripts/auras.mjs` refreshes the background light and `scripts/covers.mjs <game>` makes its smaller AVIF copies.

## Lantern Atlas

Tap or click tiles to carry light from the spring across the island. Use **Create** to choose a setting, connect adjacent tiles and play a new puzzle. Share a link, send a puzzle code or download the complete game as a single offline HTML file. The link encodes the board. Your progress stays private. Each original garden keeps a separate draft in this browser, with up to 48 edits to undo. Reopen the same link and choose **Create → Resume saved design** to pick up where you left off. If a different tab saved first or storage is unavailable, use **Share → Save offline game** to keep your copy.

The opening garden has a public leaderboard. Open **How to play** or finish the garden, then choose **Leaderboard**. Posting is optional. Custom gardens and offline copies keep scores locally. Use **Remove my score** on the same device to clear a submission. The [lamp](src/lantern/lamp.js) accepts a color and the geometry of the [six-hole lens](public/models/iris-six.glb).

## Remix in BotBento

1. Open a game in the gallery and pick **Remix**. Choose a finish and difficulty, or select **Choose for me**.
2. Play the result and share its link. The URL contains the selected game, color, difficulty and optional target score.
3. Select **Copy choices** and **Clone in BotBento**, then paste into the new chat. For Lantern Atlas, use **Copy play link** and clone the project. In chats that offer **Review in BotBento**, you can take the chosen design directly into a private bot project. Saved progress, scores and room invites stay behind.
4. A coding bot can start with the [source repository](https://github.com/djasha/botbento-arcade) and [asset manifest](https://djasha.github.io/botbento-arcade/artifacts/manifest.json). The public release catalog generates a shareable screenshot page for each featured project. Private builds and their source stay outside the gallery.

Each project owns its game folder. Keep coordination in the group, give one bot ownership of a specific folder, and ask another to check the playable result. For a team handoff include the goal, files changed, last test and unresolved decision. Leave chat logs and credentials out of shared builds.

## Run and publish

Use a modern Node 22 or 24 release with npm. The project uses JavaScript modules, Three.js 0.187.0, WebGL 2 and Vite 8.4.2. The lockfile pins dependencies.

```sh
npm ci
npm test
npm run build
npm run dev
```

The build reopens each exported model, creates a portable project ZIP, bundles the games and verifies the result. Build once before development so downloads work. Use `npm run preview` to check the production build. Play requires WebGL 2. For your own host, set `ARCADE_SITE_URL` to its full HTTPS address ending in a slash before the build. Publish just `dist/` to GitHub Pages or another static host. The host must serve `/games/coastline` from `games/coastline.html`, as GitHub Pages does. Share a game's HTML page and cover in BotBento. Each game has its own search description and link preview.

### Save one game or host a copy

Choose **How to play** or finish **Remix**, then open **Download game**. In Lantern Atlas, use **Share** after choosing a garden. If you are playing inside a chat, open the game link in a browser for downloads.

- **Save offline game** gives you a complete HTML file. Open it in a WebGL 2 browser. Progress stays in the browser when local storage is available. Some browsers restrict storage or file previews on phones.
- **Hosting ZIP** includes one file named `index.html`. Upload the ZIP to a static host that accepts archives, or extract it and upload `index.html` to a site's web root. No build command, keys or backend needed. A host must permit inline scripts and styles.
- The file contains the chosen difficulty and finish or the garden's puzzle layout. Private room invites, saved runs, chat messages, names and scores stay out of it. Downloads play solo and the action games also offer a local practice bot. Online rooms and public rankings stay on the full Arcade.
- For automation, look up each game's `offline` entry in `artifacts/manifest.json`. Resolve the URL relative to the site root and verify the byte count and SHA-256 before using it. The source archive includes the packer and the tests.

### Optional score service

Solo play, saves, bot rivals and target links work on a static host. New hosts default to local play. To run your own leaderboards and rooms, change the allowed site origins in `worker/arcade.js`, choose a unique Worker name and unused rate limit namespace numbers in a copy of `worker/wrangler.example.jsonc`, and run `npm run worker`. Deploy the resulting module with Cloudflare Workers and a SQLite Durable Object. Check account usage limits before publishing. Supply the service HTTPS origin as `VITE_ARCADE_SERVICE` when building the site. No credential belongs in the site or public project.

The [game contract](GAME_API.md) includes a bot interface. Scores are recreational. Replaying inputs checks the result, but can’t distinguish a person from an automated pilot. The board has no cash rewards or identity verification.

## Reuse

The [game contract](GAME_API.md) describes the simulation and model interfaces. The GLB downloads contain the same models used in play. Each folder includes its controls, source and tests. The two signal lenses in [models](public/models/) include editable Sculta source, GLB and STL. Original code and models are available under [MIT](LICENSE). Retain the notices in [THIRD_PARTY.md](THIRD_PARTY.md).
