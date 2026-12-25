# Block Zero Wave 29C multiplayer QA

The [13 integration tests](../../../test/blockzero-wave29c-multiplayer-e2e-stress.test.mjs) reproduced one reconnect race on `255bd9c`. All 13 passed in three consecutive Node processes after the fix. Each run exercised 16 successful mid-match resumes, two exhausted retry budgets, three deadline cases and three live round changes.

## Late RESUME in LiveRoom

Keep a second player connected so the room continues ticking. Drop one socket, fail the first five retries and allow the sixth upgrade at 16,300 ms after loss. Delay its RESUME until the times below. The socket opens within grace and the next once-per-second expiry sweep has yet to run.

| RESUME after loss | Original worker | Fixed worker |
| --- | --- | --- |
| 19,999 ms | Reclaimed seat | Reclaimed seat and current score |
| 20,000 ms | Reclaimed expired seat | Closed with 4001, fresh entry scored zero |
| 20,005 ms | Reclaimed expired seat | Closed with 4001, fresh entry scored zero |

Replaying the three cases with `worker/fps-live.js` from `255bd9c` failed both expired cases. [LiveRoom.join](../../../worker/fps-live.js) previously accepted any token still in the session map. It now checks the disconnected seat's deadline when it receives RESUME, matching `FpsRoom.join`. The client handles 4001 by sending a fresh ENTER on a new socket. The room finishes with two sessions and discards the old token.

## Measured scenarios

| Path | Result per run |
| --- | --- |
| Squad | Three clients synchronized operator, gun, camo and ready state. Player two inherited the plan immediately. The former host reconnected as a follower. Both followers received identical orders and joined the host on Skydeck TDM team 2 or Frost Station Resurgence squad 1. |
| Discovery | Six rooms across five regions sent occupancy heartbeats. The private room stayed unlisted. The browser sorted open, populated rooms by ping and occupancy. The count changed from **5 servers · 8 players** to **4 servers · 6 players** with Hide full, then **1 server · 3 players** for the search. Clearing search, joining by code and refreshing raised the filtered total to seven. |
| Admission | Missing and incorrect passcodes each returned 403. A valid passcode admitted a player. A `#watch=` link entered a full room as player 0. Releasing a successful response after cancellation opened zero sockets and claimed zero seats. |
| Vehicle | On Neo Rebirth, 17 players and one spectator triggered distance filtering. Over 300 view steps the spectator received 76 snapshots and the distant client saw 13 rider updates at 5 Hz. At 31 m/s the maximum longitudinal lag was 6.200 m. During a 100 ms stall the spectator's estimate coasted 0.962 m and stopped 0.32 m short of cover. Both tracks stayed continuous after boarding and ended within 0.02 m of the rider along the route. |
| Rotation | Three clients in each room received the leader's choice. A follower could not force an early start. Both TDM rooms changed from Depot to Skydeck Hardpoint with sides swapped. Frost Station solo Resurgence rotated to Coastal Meridian BR duos. After the eight-second break every seat kept its ID and token, received one round callback and had new inputs acknowledged. |
| Arcade party | Four clients switched from Block Zero to Ironveil and back. Player two inherited hosting. A returning host and a new arrival both waited outside the locked round. One Ironveil launch and 12 Block Zero launches produced 13 distinct room codes. Reopening the SQLite state after everyone left showed no seats and host 0. The idle alarm deleted the record after a simulated day. |

### Reconnect soak

| Room | Players | Successful resumes | Failed attempts in final outage | Client gave up after |
| --- | ---: | ---: | ---: | ---: |
| LiveRoom, 120 Hz simulation | 3 | 8 | 6 | 16,101 ms |
| FpsRoom, 30 Hz Resurgence | 2 | 8 | 6 | 16,278 ms |

On each successful retry player two went from reconnecting to connected at attempt 1. The welcome rotated the token and preserved the seat, team, three kills and 375 points. With injected round trips of 32, 12, 42, 18, 38, 10, 24 and 16 ms, the readout matched each delay by the second pong. Quality returned from poor to excellent with zero measured frame loss.

Each final outage produced one loss callback. Only healthy clients and the server timer remained at 19.9 s. Online and visibility events triggered no more attempts. The room released the expired seat by 21.1 s. TDM accepted a fresh join immediately. The last solo survivor won Resurgence, so the returning player used the same room's next deployment. Teardown left zero browser timers, wake listeners, open sockets or FPS sessions.

## Method and reproduction

Linux, Node 22.24.0, 25 December 2026. The suite routes requests through the Worker entry point, using in-memory SQLite, copied WebSocket frames and a seeded virtual clock. It runs the production party, lobby, match, prediction and reconnect code. A limited DOM exercises the lobby template and controls without rendering. The harness seeds scores, aligns the vehicle with cover and accelerates round finish conditions. Timing and distance results describe the simulated network. They exclude Internet latency, deployed infrastructure and GPU rendering.

```sh
for run in 1 2 3
do
  node --test test/blockzero-wave29c-multiplayer-e2e-stress.test.mjs || exit 1
done
env -u VITE_ARCADE_SERVICE npm run build
env -u VITE_ARCADE_SERVICE npm run worker
env -u BZ_GPU_SITE LIBGL_ALWAYS_SOFTWARE=1 CUDA_VISIBLE_DEVICES='' npm test
```

## Verification

- The three focused runs passed 13/13 each with zero skips, cancellations or failures. Wall times were 2.281, 2.402 and 2.255 seconds. All reported the same retry and vehicle measurements.
- The final `npm test` run completed in 181.093 seconds with **1,951 tests, 1,941 passes, 10 skips and zero failures**. The hardware GPU audit stayed disabled.
- The first complete repository run had one failure. The existing Wave 25B 100-player vehicle benchmark measured 0.164 ms per tick against its 0.150 ms limit. With CPU affinity restricted to the Intel Core Ultra 7 270K Plus performance cores (`taskset --cpu-list 0-7`), it measured 0.1493 ms in isolation and 0.1400 ms during the full rerun. The test and threshold were unchanged.
- The site and worker builds emitted zero Vite warnings. Vite's parser found 284 static import and re-export edges across 99 site JavaScript files and the worker module. A depth-first traversal found zero cycles.
- All 19 offline HTML files were below 2,500,000 bytes. The largest was `mosslight.html` at 2,420,932 bytes. `blockzero.html` was 1,517,989 bytes.
