# Block Zero Wave 32C • CPU time at 120 Hz

## Damage-enabled matches and isolated updates

Verdant Nexus with 100 players saw the largest change. Tick p95 fell 88% and p99 fell 54%. Fleet work averaged 0.0170 ms per tick, well under Wave 25B's 0.150 ms limit. The table compares the base commit with Wave 32C, using five fresh Node processes per revision.

| Workload | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Retained B/update |
|---|---:|---:|---:|---:|---:|
| Verdant Nexus · 48 | 0.365 → 0.228 | 0.199 → 0.161 | 0.585 → 0.422 | 3.640 → 1.377 | 681.4 → 684.4 |
| Verdant Nexus · 100 | 1.692 → 0.619 | 0.473 → 0.364 | 9.552 → 1.158 | 15.575 → 7.232 | 712.7 → 710.1 |
| Neo Rebirth · 48 | 0.274 → 0.200 | 0.195 → 0.148 | 0.582 → 0.401 | 2.707 → 1.710 | −606.5 → 334.0 |
| Operators · 48 | 0.152 → 0.151 | 0.119 → 0.110 | 0.300 → 0.315 | 0.479 → 0.786 | −17.2 → −8.3 |
| Operators · 100 | 0.233 → 0.225 | 0.222 → 0.209 | 0.379 → 0.361 | 0.576 → 0.556 | −4.0 → −9.1 |
| Fleet · 100 | 0.0712 → 0.0170 | 0.0097 → 0.0062 | 0.0261 → 0.0220 | 3.5942 → 0.0319 | 52.3 → 105.2 |

All three simulation workloads came in below the 8.33 ms tick budget at the median of the five p99s. Individual Verdant 100 p99s were 7.232, 4.919, 5.391, 11.361 and 9.173 ms. Two of those five exceeded the budget. At 48 actors the median pose update got faster, but p95 and p99 increased by 0.015 and 0.307 ms. Both tails improved at 100 actors.

The fleet runs inside the simulation, and the pose test is a separate workload. Adding these rows would double-count work. These CPU measurements cannot establish a locked 120 Hz frame rate. No hardware GPU tests ran.

The retained heap figures include game state and compiled code. The largest median increase over a 600-tick window was about 416 KiB of live heap for the 100-player simulation. Neither actor count showed positive median retention. The route optimization also trades some setup memory for lower tick cost. It stores tile indices per survey and reserves five bytes of additional typed-array storage per road cell per fleet for the queue and occupancy mask.

## Opening practice window

For a second five-pair run, the simulation used a local loadout and the initial nonlethal period. The fleet and operator fixtures stayed the same, so those rows also show how the timing varies between runs.

| Workload | Mean (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Retained B/update |
|---|---:|---:|---:|---:|---:|
| Verdant Nexus · 48 | 0.259 → 0.204 | 0.199 → 0.163 | 0.331 → 0.316 | 1.036 → 0.966 | 766.0 → 667.5 |
| Verdant Nexus · 100 | 1.621 → 0.492 | 0.466 → 0.322 | 9.254 → 0.842 | 14.761 → 6.866 | 749.4 → 631.2 |
| Neo Rebirth · 48 | 0.315 → 0.264 | 0.249 → 0.199 | 0.537 → 0.437 | 1.268 → 1.325 | −523.6 → −463.0 |
| Operators · 48 | 0.154 → 0.142 | 0.117 → 0.110 | 0.353 → 0.311 | 0.473 → 0.469 | −21.7 → −20.5 |
| Operators · 100 | 0.237 → 0.218 | 0.223 → 0.210 | 0.379 → 0.260 | 0.553 → 0.529 | −3.9 → −8.4 |
| Fleet · 100 | 0.0603 → 0.0148 | 0.0095 → 0.0062 | 0.0255 → 0.0210 | 2.8952 → 0.0306 | 80.9 → 111.0 |

One Verdant 100 practice run exceeded the tick budget at p99 (9.814 ms). Neo Rebirth practice p99 rose by 0.057 ms despite a lower median and p95. The 48-actor p99 increase in the first table did not repeat here. Neither run shows a consistent tail improvement for that pose workload.

## What the profiles showed

In the original 100-player Verdant practice window, V8's sampling profiler attributed 26.5% of samples to vehicle distance checks (`gap`), 17.7% to deciding whether to board (`wanted`) and 6.6% to finding a destination (`closest`). A bot could scan the island's open landing sites or a whole road network when considering a single trip. In the 100-actor pose profile, replay took 10.7% and writing bone rows took 10.2%. These separate inspector runs used a requested 70 µs sampling interval.

- [Vehicles](../../../src/games/blockzero/vehicles.js) index the static road and landing surveys in 16 m tiles. The destination tile gives an initial bound. A tile is skipped only when its horizontal separation alone exceeds the best cost. Surviving candidates use the same distance, elevation and chute terms. Equal costs use the original survey index. The road search reuses a queue and marks blocked cells under expanded hull footprints before walking the same incoming edges. The final contact and exit checks keep their original radii and door order.
- [Simulation](../../../src/games/blockzero/sim.js) reserves spawn and crew fields on combatants so V8 can keep fast properties. With integer zero initializers, V8's migration trace showed 47 other combatants changing representation when the first one started firing. Reading positive zero from a double slot for fractional fields removed those migrations. The simulation clears only occupied separation cells, skips distant pairs on the X axis, computes climb direction only for climb attempts and reuses pellet hit records in first-contact order. Events and tracer rays remain independent after draining.
- [Operators](../../../src/games/blockzero/operators.js) reuse spring decay factors and spine and leg rotations. The bone writer skips zero coefficients for axis-aligned inverse binds with a yaw-only root. Other transforms retain the general matrix path. The 20 looks, pose timing, shader code and compact program key are unchanged.

## Method

Linux, Intel Core Ultra 7 270K Plus, Node v22.24.0. The [fixture](../../../test/blockzero-wave32c-120hz-cpu-tail-opt.test.mjs) runs five pairs of fresh Node processes, alternating which revision runs first. The reference loads only the three original modules from Git at `71b777e0fbd4371269da6d57f953692ecb8ec606` in memory. Both sides use the same runner, assets and dependencies. Each column is the median of the five process statistics. Times are elapsed milliseconds from `performance.now()` with nearest-rank percentiles. Scheduling and natural GC pauses count. No renderer runs in the benchmark.

- Simulation uses seed 271, default Resurgence quads, one stationary local player and the remaining slots filled by bots. Each process times 600 calls to `match.step()` after 30 untimed ticks at 1/120 s. Draining events is outside the timer. The default run starts directly on the ground with damage enabled. Passing `--practice` supplies a local loadout as in Wave 28C and measures the opening six-second nonlethal period through tick 630.
- Operator inputs keep all 48 or 100 actors visible, cycling through all 20 looks with the shipped clips, meshes, gloves and weapons. A 60° camera sees both close poses and far replay. The test times 600 updates after 30 warm-up frames with culling and pose spreading enabled.
- The fleet has no single step method. As in Wave 25B, the runner sums the time in `crew`, `drive`, `tick` and `separate` per match tick on Verdant, seed 3, starting after 30 seconds and measuring 1,200 ticks. The 0.150 ms guard applies to the mean.
- Heap values are signed changes in V8 heap used between forced collections divided by 600 updates, outside the timed sections. The simulation repeats the same 30 + 600 window in a fresh match. Operators continue for 600 frames. To isolate fleet retention, the final roster runs just the four fleet operations without timing wrappers for another 600 warm-up and 600 measured ticks. These measurements include live state and JIT effects. Negative values mean collection freed more memory than the window retained. They do not measure total allocation traffic.

```sh
node --test test/blockzero-wave32c-120hz-cpu-tail-opt.test.mjs
taskset -c 1-4 node test/blockzero-wave32c-120hz-cpu-tail-opt.test.mjs --compare
taskset -c 1-4 node test/blockzero-wave32c-120hz-cpu-tail-opt.test.mjs --compare --practice
```

The optional comparison needs the base commit and Node with `module.registerHooks`. The normal test has no Git dependency. It uses a 120 Hz p95 and a 60 Hz p99 guard to tolerate parallel test load. The five-process comparison requires p99 below 8.333… ms and improved p50 for simulation and poses, plus improved mean fleet cost.

## Verification

- Four active replays each ran twice against pre-change SHA-256 digests. The digests cover every tick's ordered events and unrounded state every 30 ticks, including positions, velocities, aim, weapons, HP, scores, targets, paths, seats and vehicle motion. Verdant ran 48 players for 630 ticks and 100 for 4,800. Neo Rebirth ran 48 and Testsite TDM ran 12 for 630 ticks each. A separate tie case puts the first landing site across a tile boundary.
- A separate side-by-side run against the original modules compared movement, seats, vehicle physics, scores, ring state and all 15,023 ordered events at every tick. All 7,350 ticks matched, including the transition from practice to a sky drop on Verdant (1,650 ticks) and Neo (2,100), plus Testsite Hardpoint and Free-for-All (1,800 each).
- The bone textures at frame 630 matched the reference at both actor counts. A separate comparison of 600 moving frames at 100 actors also matched every bone row and visible equipment matrix with the shipped packs and offline fallback, including turns, slides, jumps, reloads, hits and falls. Wave 16C measured 0.0000 px close-body p99 at 1080p at both roster sizes.
- The seven requested suites and 54 additional matching suites ran with hardware GPU tests disabled. The automatic browser checks used software rendering. Across 61 files, 1,159 passed, 12 optional checks skipped and zero remained failing. One Wave 31B short-code reconnect assertion saw `reconnecting` instead of `connected` in a combined run. It passed three isolated retries and the full 13-test Wave 31B rerun. The total counts each test once using that rerun.
- Production and worker builds with `VITE_ARCADE_SERVICE` unset emitted zero Vite warnings. The production graph had 109 JavaScript modules, 337 static import and re-export edges, no missing targets and no cycles. All 20 offline games were under 2,500,000 bytes. The largest was Mosslight at 2,488,508 bytes. Block Zero was 1,571,952 bytes. Both generated catalogs were restored.
