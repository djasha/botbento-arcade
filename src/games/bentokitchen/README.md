# Bento Kitchen Rush

| Mode | What it is |
| --- | --- |
| Story Campaign | *From Harbor Stall to Grand Lantern Bistro.* 90-second days with a story card in the morning and the bistro panel at night. |
| Classic Rush | The three timed two-minute kitchens. Scores, replays and lockstep are byte for byte what they were before the bistro. |
| Cozy Bistro | The same saved bistro with no expiring tickets. Open the panel at any time. |

Two chefs share the kitchen in every mode. Walk to a counter, take an ingredient with Action and follow the steps on ticket A or B. Hold Alt at the marked counter to prep. Add each finished ingredient to the matching tray, collect the completed dish with Action and take it to Serve.

- **Reach.** The lit counter is the one Action and Alt will use. Selection favors the counter you face and the one your food belongs on.
- **Prep.** Holding Alt at the right counter plants the chef there. Pushing away leaves, and the progress is kept until the food leaves your hands.
- **Bins.** Tapping the same supply again returns an ingredient. A different supply swaps it. Finished food that a ticket still needs takes two taps to discard.
- **Toss and dash.** Tap Alt while holding food to throw it the way you face, to a teammate, free counter or matching tray. Tap it on the move with empty hands to dash.
- **Train.** The bridge moves. Cross it empty-handed, and use a teammate or the yellow belt carrier to move food across. A throw toward the far side finds a free teammate first, then the belt.

| Kitchen | First orders | Star thresholds on Standard |
| --- | --- | --- |
| Harbor Bento Stall | Onigiri and salmon sashimi | 200 / 1,000 / 3,200 |
| Bamboo Express Train | Ramen and tempura | 300 / 1,250 / 2,900 |
| Sakura Night Market | Golden bento and ramen | 500 / 1,800 / 4,200 |

| Difficulty | Ticket time | Chain window | Time tip | Payout | Star thresholds |
| --- | --- | --- | --- | --- | --- |
| Relaxed | 1.4× | 1.25× | up to 40 | 0.8× | 0.85× |
| Standard | 1× | 1× | up to 40 | 1× | 1× |
| Expert | 0.64× | 0.75× | up to 80 | 1.25× | 1.25× |

In Classic Rush, every third chained order starts double-scoring fever. A missed ticket breaks the chain. Each stage keeps its best star count for this page session. The highest rating equips an apron trim, petal toque or golden toque on the next shift. The shell can launch any kitchen.

## The bistro

Coins, stars, day, wings, machines, recipes, beds, crops and outfits belong to one saved bistro. Story and Cozy both use it, alone or together.

| Territory | Cost | Opens |
| --- | --- | --- |
| Tier 1, core stall | – | The counters, a bed by the shelf and the first four machines |
| Tier 2, Garden Terrace Wing | 300 | Four more cedar beds and Yuzu Grilled Salmon |
| Tier 3, Grand VIP Sushi & Tea Wing | 750 | The golden pass (+25%), the brewer and its two dishes |

| Machine | Cost | In the kitchen |
| --- | --- | --- |
| Auto Rice Cooker | 120 | Holds six servings and refills one a second. The old pot holds three and takes 3.3 seconds each. |
| Turbo Prep Board | 200 | Chops twice as fast |
| Dual-Burner Wok | 320 | Fries two dishes at once, hands-free |
| Heated Pass Shelf | 280 | 25% more patience, +15% coins, and a plated dish never expires |
| Matcha & Dessert Brewer | 380 | Whisks matcha and yuzu tea |

- **Ten recipes.** Onigiri, sashimi, ramen, tempura and the golden bento, plus Garden Shiso Maki, Crispy Gyoza, Yuzu Grilled Salmon, Matcha Mochi Parfait and the Imperial Grand Bento. Tickets show each step as an icon.
- **Garden.** Action plants, waters and harvests. Alt at an empty bed changes the seed. A crop grows from seed to sprout, lush leaves and golden ripe, four times faster when watered. A harvest puts one herb in hand and two in the herb crate. Garden food keeps its star through every step and pays 50% more.
- **Panel.** Each chef has a cursor. Either controller can start a day with A, browse with the D-pad or stick, buy with A and close with B. In Cozy, press A and B together to open the shop. Clicks and taps do the same through `keys.js`. Reset Campaign asks twice and only the host can choose it. Outfits survive.

### Daily events

Every Story day brings one of four events. The morning card announces it with its own jingle, and a small tag beside the tickets keeps it in view.

| Event | Days | In the simulation | On the harbor |
| --- | --- | --- | --- |
| Grand Critic Visit | 4, 8, 12, … | Every third ticket is a critic who asks for the best dish on the menu and tips +50% | Three firework shells for each critic served |
| Lantern Festival Night | 1, 5, 9, 13, 15, … | Fever pays 2× instead of 1.5× | The sky, sea and lamps ease into golden dusk |
| Sunlit Garden Bloom | 2, 6, 10, … | Every crop grows twice as fast, on top of watering | Drifting golden pollen |
| Harbor Lunch Rush | 3, 7, 11, … | Dishes that continue a chain pay +25%. Tickets are 10% shorter | Guests walk in in 0.55× the time |

`dailyOf(day)` in `campaign.js` reads nothing but the day number, so a replay, a score check and both online seats agree without another recorded bit. Day 15 is always the lantern festival because the story says so. Cozy has calm days and Classic Rush has no events. A Story replay recorded before the events were added recomputes to a different score.

### Recipe book

The Recipes pill, `R` or View / Select / Y on a controller opens all ten recipes with their steps, tools and base pay. Scroll with the D-pad or stick and press B to close. Each card is marked as unlocked, next or locked, with the way to unlock it. The five herb and tea dishes carry the +50% Garden Fresh badge. `recipeCards(state)` in `book.js` is the data behind it and never writes to the state.

- Alone or on a shared screen the book presses the arcade's own Pause. No tick is played or recorded until it closes.
- Online it is a small drawer beside a running shift. The controller scrolls the book while it is open. Touch and keyboard controls stay available, and the book folds away when the day ends.

### How the save reaches the simulation

The arcade records, relays and verifies button bytes and nothing else. So a Story or Cozy run opens in a `link` phase, and the page plays the saved campaign into player one's input as 36 four-bit symbols with a 12-bit checksum. That takes under a second. A replay, a score check, a spectator and an online partner then all rebuild the same bistro from the same bytes. A shared screen records nothing and loads its save directly.

- `save.js` writes `botbento.arcade.bentokitchen.campaign.v1` in `localStorage`. Every change raises `rev` and an older run never overwrites a newer one. Without storage the bistro lasts for the visit and the pill says so.
- Online, both players cook in the host's bistro. Only the host's device saves. A guest's own bistro is not touched.
- The arcade stops recording a solo run at four minutes and an online one at five. A sitting therefore ends just before that, after the panel, with everything saved. Play again continues. A shared screen has no limit.
- The campaign in a run is whatever the page sent, so treat Story and Cozy scores as friendly numbers. Classic Rush is the competitive mode.

## Integration

- Register the slug `bentokitchen` and the metadata from `meta.js` in the shared integration wave. Include the public art directory in the site's asset manifest and cache version. Shared routes, controls, networking, cover art and release packaging are owned by the host project.
- Await `prepare()` before `createGame()` for the Blender rig and maps. Browser assets use the Arcade art worker and local URLs. The independent model exporter, Node tests and portable player also have synchronous geometry.
- Call `update(1/60, p1, p2)` in seat order. An absent second input runs the assistant. An explicit null first input supports takeover after disconnect. Neutral human input is an empty object. The HUD follows the renderer canvas and is removed on dispose.
- Prices, story cards, gifts and the save codec are in `campaign.js`. Counters, cooking times, the garden and the bistro's sous-chef are in `bistro.js`. Both are free of three.js and the DOM, because the score check imports them.
- Edit station coordinates, menus, star thresholds, timers and the difficulty table of the classic kitchens in `sim.js`. It also exposes `createSimulation({ seed, stageId, difficulty })`, `step(p1, p2)`, `inspect()`, `reset()` and `botPolicy(slot)`. No render timing or cosmetic progression enters simulation.
- `wings.js` builds everything that can appear or change in the bistro as a skinned assembly. Its index buffer skips hidden upgrades and crops. `harbor.js` draws the water, steam and contact shadows, with simple counter shapes for the directional light. `panel.js` is the DOM on top: mode switch, status pill, story card, bistro panel and controls strip. `book.js` is the recipe book beside it. Both exist only inside the arcade's `.stage`.
- The islets are vertex-painted and join the backdrop's single draw. `tide()` moves the buoys, the sail and the foam in the vertex shader from a `drift` attribute, and stands still with reduced motion.
- Change shared props and the lantern tables in `props.js`, the cherry trees in `sakura.js`, the harbor islets, Torii gate, buoys and sailboat in `islets.js`, the scene and lighting in `world.js`, joint poses in `chefs.js`, tickets in `hud.js` and food symbols in `icons.js`. `options.accent` tints the apron and toque trim of this device's own chef.
- Both top-level and options-based rumble callbacks are supported.

## Customers

Each live ticket brings a guest to the walkway. Green, amber and red rings show patience. A guest receives the actual plated dish, celebrates and carries it away. Cozy guests always stay happy. In Tier 3, tray B and premium dishes go to the golden pass. The chefs can still serve either tray at either counter.

**Dining in.** Two lantern tables stand on the walkway in Harbor, the Night Market and any bistro from Tier 2. The train and the first stall have no room for them. A guest served while a stool is free carries the meal over, sits, eats for 3.5 seconds, waves and strolls off. With both stools taken the guest leaves with the meal as before. In Tier 3 the right-hand stool moves to the inner side, clear of the golden pass.

**Favorites.** A golden star on the dish bubble marks a guest's favorite.

| Guest | Loves |
| --- | --- |
| Harbor fisherman | Salmon Sashimi Bento, Yuzu Grilled Salmon |
| Sakura traveler | Garden Shiso Maki, Matcha Mochi Parfait |
| Foodie | Ebi Tempura, Crispy Gyoza |
| Student | Onigiri, Tonkotsu Ramen |
| Grand critic | Golden Festival Bento, Imperial Grand Bento |

| | Story and Cozy | Classic Rush |
| --- | --- | --- |
| Meal finished at a table | +15 coins, Dine-In Delight | Shown only |
| Favorite dish | +20% coins | Shown only |

Tips fill the till and the score but not the day's star goals, which still count dishes. Anyone at a table when the day closes pays on the way out. The rules are in `dining.js`, on integer clocks and free of three.js. The bistro runs them inside the simulation. In Classic Rush the customer observer runs the same rules beside the shift, so its scores and replays have not moved. A Story or Cozy replay recorded before this change recomputes to a different score.

**High fives.** Both chefs raise a palm when a fever starts, or when a pass is still in the catcher's hands as it lands. `highFives` in `chefs.js` watches events and never writes to the simulation.

`customers.js` observes the ticket array and replacement events once per simulation step. It uses the day clock so opening the Cozy panel freezes the walk. The six reusable poses cover two active orders, two departures and two diners. The ready screen uses a separate idle pose. Customer state never enters the save, input stream, simulation RNG or replay. `batch.js` packs interchangeable parts for the diners and all moving food into two skins. `signs.js` draws the dish bubbles, celebration effects and critic fireworks in one instanced draw.

## Sound

The doorbell, sparkle and sigh are short mono WAV effects generated with Sound, normalized and downsampled to 24 kHz. They use the existing effects mixer with built-in fallbacks for offline play. `synth.js` renders the instruments and effects once, `music.js` holds one 16-bar tune per classic kitchen, a gentle one for the bistro, and the sequencer, and `audio.js` owns the mix and the context.

- No `AudioContext` exists until a shift is drawn in `play` mode with `options.audible()` on. A context the browser holds back resumes on the next touch or key.
- The shell stops drawing a paused game without telling it. A 60 ms timer watches the stage mode, the mute switch, tab visibility and the time since the last frame. It fades the mix out, then suspends the context. The tune continues from the same beat.
- `reset()` rewinds the tune. `dispose()` fades, closes the context and removes its listeners.
- Events wait for the next drawn frame. Restoring a save replays ticks without drawing, so that stays silent.
- Fever plays the tune 13% faster with a bell line on top. The last 20 seconds run 5% faster.

## Bake and verify

Run from the repository root with the project's Node dependencies installed.

```sh
node --test src/games/bentokitchen/bentokitchen.test.mjs test/coop-platform.test.mjs
node scripts/bentokitchen/bentokitchen-chrome.mjs
```

For a phone and two-controller check of both Kitchen and Starlight, run `node scripts/bentokitchen/phone-check.mjs` with Playwright and Intel Vulkan. When testing before Wave 11A is merged, set `SHELL_SRC` to its `src` directory.

`bentokitchen-chrome.mjs` needs Playwright and Chromium. It bundles in memory with Vite, intercepts all requests and writes ready and two-player captures into ignored `scripts/bentokitchen/qa.local/`. Pass scene names such as `harbor-stall`, `story-day-1`, `cozy-grand`, `portrait` or `shop` to limit the run. `story-critic`, `story-lantern`, `story-bloom` and `story-rush` show the four daily events. With `SHELL_HUD=1` the run also opens the recipe book, checks that it pauses and closes, and captures it. A scene that needs more than 25 draw calls fails. Chromium is pinned to the Intel Vulkan and EGL drivers unless `VK_DRIVER_FILES` and `__EGL_VENDOR_LIBRARY_FILENAMES` say otherwise. Set `CHROMIUM` to select a binary, `FRAMES` to adjust the sample length, `SHELL_HUD=1` to reserve the host's top row and to include the arcade-only panel, or `HARDWARE=1` for Vulkan instead of SwiftShader. Check the reported renderer and frame intervals separately from JavaScript submission time.

To capture the approach, order, handoff, celebration, departure, seated diners, tip and high five from real two-player bot inputs, run the following. It also checks the customer audio decodes and measures the projected bubble bounds against the ticket band. Add `ONLINE=1` for the second online seat with both inputs supplied locally.

```sh
CUSTOMERS=1 HARDWARE=1 SHELL_HUD=1 CHROMIUM="$(which chromium)" node scripts/bentokitchen/bentokitchen-chrome.mjs harbor-stall story-grand lantern-market
```

For the Tier 3 Story benchmark, run the following with a Vulkan-capable Chromium binary.

```sh
BENCH=1 CHROMIUM="$(which chromium)" node scripts/bentokitchen/bentokitchen-chrome.mjs story-grand
```

This measures 180 consecutive two-player draws after 90 warmup frames at 1280×720. It reports GPU timer queries, wall-clock frame intervals, JavaScript time before and after draw submission, triangles and calls including shadows. The run rejects software rendering, disjoint queries, WebGL errors, 150,000 or more triangles, a median GPU time of 4.4 ms or higher and more than 25 draws. Add `FULL=1` to start timing with both stools taken, the busiest view. Add `ADAPTIVE=1` to reserve the co-op rail, warm up for 600 frames and use the arcade resolution scaler with a 120 Hz target. The reported buffer is the median render size. Both modes leave the HUD at display resolution. This harness bundles the game and its HUD in isolation and does not load the rest of the arcade.

The committed assets are ready to use. To rebuild them, install Python 3 with Pillow and requests, Blender 5.3 and the glTF Transform CLI on PATH. Then run the following command.

```sh
python3 scripts/bentokitchen/bake.py
```

The baker checks the original 2K downloads against Poly Haven metadata, resizes PBR maps, brushes the steel, writes a 1024 × 512 Radiance environment, regenerates the vertex-painted joint meshes from `chef.py` and applies meshopt compression. It also rebuilds [the source credits](CREDITS.md).

## Light and surfaces

The chefs and food catch a warm rim from the lanterns. The noren, steel and cedar use separate grain and gloss. The harbor has moving caustics and painted reflections along the changing shoreline. The overhead camera sees mostly sky in a planar mirror.
