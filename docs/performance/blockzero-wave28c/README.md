# Block Zero Wave 28C • CPU startup and multiplayer

Verdant Nexus's first simulation tick fell from **447.107 to 5.594 ms** in Node. A separate instrumented baseline run spent **456.599 of 463.866 ms** inside 47 calls to `nav.path`. The bots checked vehicle occupancy 4,944,733 times that tick. The graph was already built before `createMatch` began.

## Cold startup

Each cell shows the median in milliseconds **before → after**. Five fresh Node processes ran per map per revision on 25 December 2026. The baseline was `372e2a509fdf9cbc421a1beeeac771d604eb2c95`. The machine ran Linux and Node 22.24.0 on an Intel Core Ultra 7 270K Plus. These CPU-only wall times exclude module imports, browser startup, rendering and GPU work. The [Wave 27A hardware audit](../blockzero-wave27a/README.md) measured 408.8 ms in Chromium with the High preset.

| Arena | mapWorld including collision and nav | createMatch | Tick 1 | Tick 2 | Tick 3 | Tick 4 | Tick 5 |
|---|---:|---:|---:|---:|---:|---:|---:|
| Verdant Nexus | 2355.670 → 1229.539 | 1124.059 → 1086.996 | 447.107 → 5.594 | 0.505 → 3.648 | 0.232 → 4.261 | 0.211 → 2.132 | 0.203 → 7.019 |
| Neo Rebirth | 218.870 → 196.588 | 52.777 → 50.920 | 27.988 → 12.618 | 0.361 → 2.676 | 0.221 → 1.707 | 0.200 → 3.850 | 0.198 → 0.232 |
| Spire District | 32.625 → 24.698 | 3.265 → 3.299 | 5.590 → 5.284 | 0.218 → 0.212 | 0.102 → 0.099 | 0.068 → 0.067 | 0.060 → 0.059 |
| Testsite | 51.707 → 52.119 | 3.135 → 3.071 | 8.115 → 8.175 | 0.175 → 0.170 | 0.091 → 0.093 | 0.062 → 0.060 | 0.099 → 0.098 |

The larger maps spend more time on some later ticks because bots start walking routes in groups. Over the first 24 ticks on Verdant, the median total was **127.292 ms** after the change. The median of the five run maxima was **16.435 ms** and the slowest single tick was **16.500 ms**. Some ticks still exceed the 8.33 ms budget for 120 Hz. World and match creation still take over a second each on Verdant. Testsite's first tick increased by 0.060 ms, within the measured run-to-run spread.

## What changed

- The first tick still chooses goals, lane bias and hold times in roster order. The graph size, player count and player ID determine when a bot runs its first search. This takes up to 24 ticks on Verdant and four on Neo Rebirth with 48 players. Bots can still react to enemies, seek vehicles and escape the storm immediately. The timing of initial walking can change. The scheduler reads no wall clock.
- A* uses a lower bound on the extra distance cost away from the preferred lane. Grid-only maps use octile distance. Maps with free-position waypoints use Euclidean distance. Vehicle penalties are checked once per destination per search and expire with that search. Verdant needed 389,484 occupancy checks across all 24 opening ticks in the regression fixture.
- Graph construction skips repeated heights and stops at the highest attainable surface. On continuous flat ground, an expanded mask of the other colliders identifies cells whose links need no collision probes. Cover still checks eight directions. Sight rays stop when a direction already reaches the 60 m cap.
- Comparing the baseline and new graph builders on all 12 shipped maps gave identical digests of reachable node IDs, positions, ordered links and costs, jump links, cover, sight and reachability. The [regression suite](../../../test/blockzero-wave28c-netcode-smoothing-and-first-tick.test.mjs) checks the 209,361-node Verdant graph size, all 47 opening routes against the baseline, and two full deterministic runs through tick 24. The flat-floor fixture used 17,959 ground probes with the mask and 192,773 without it.

## Network checks

The remote buffer accepts up to 42 m/s of horizontal movement with a 6 m minimum and a 28 m cap. Life changes reset the track immediately. A culled actor gets up to 200 ms of history and returns gradually to the near display clock. During a stall the buffer coasts for 30 ms, then reduces velocity quadratically to zero at 65 ms. At 35 m/s this permits at most 1.46 m of travel beyond the final sample, reduced by a forward wall check. Directory animations derive velocity from timestamped samples and seated actors follow the hull.

Both clients ping at welcome and 350 ms later, then every two seconds. With scripted replies of 100 and 20 ms the readout reached 48 ms at 370 ms. Actual arrival times depend on the network. The tests exercise duplicate and previous-socket pongs, timestamp wraparound, loss recovery, same-life handover, input sequence reset, mount, dismount and respawn.

## Reproduction

Run the following from each revision with dependencies installed. Take the median of each column for each map. The first two values measure `mapWorld` and `createMatch`. Subsequent values measure individual calls to `step`. The original baseline recorded five steps. The updated run continued through tick 24 to capture all the scheduled searches.

```bash
for run in 1 2 3 4 5; do
  for map in verdantnexus neorebirth spiredistrict testsite; do
    node --input-type=module - "$map" <<'JS'
import { mapWorld } from "./src/games/blockzero/maps/registry.js";
import { createMatch } from "./src/games/blockzero/sim.js";
const map = process.argv[2], large = map === "verdantnexus" || map === "neorebirth";
let last = performance.now();
const times = [];
function mark() {
  const now = performance.now();
  times.push(+(now - last).toFixed(3));
  last = now;
}
const world = mapWorld(map);
mark();
const match = createMatch({world,seed:271,mode:large?"resurgence":"tdm",size:large?48:12,player:{loadout:{}}});
mark();
for (let i=0; i<24; i++) { match.step(); mark(); }
console.log(map, times);
JS
  done
done
```

## Verification

- Production and worker builds ran with `VITE_ARCADE_SERVICE` unset and emitted zero Vite warnings. All 19 built offline pages were below 2,500,000 bytes. The largest was `mosslight.html` at 2,420,932 bytes. Block Zero was 1,510,001 bytes.
- Vite's parser found zero static import or re-export cycles across 99 built JavaScript assets and 284 static edges. Including lazy imports identified two cycles, `index ↔ party-page` and `player ↔ social`. A separate in-memory Vite build using the six original source files from `372e2a5` reproduced both. Neither cycle includes Block Zero.
- The 51 matching existing test files ran 972 tests with 963 passes, nine skips and zero failures. The final repository-wide `npm test` run included all 17 new regressions and finished with 1,890 passes, 10 opt-in skips and zero failures out of 1,900 tests. The hardware GPU audit stayed disabled.
