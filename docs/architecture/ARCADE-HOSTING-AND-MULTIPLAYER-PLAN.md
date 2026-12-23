# Block Zero hosting and multiplayer plan

**23 December 2026 · Decision.** Serve the lobby from Workers Static Assets. Start arenas on one Durable Object per match. Pilot BR on a regional Fly performance Machine alongside the DO benchmark before opening 100-seat rooms to the public. Keep small-party voice opt-in and reuse BotBento Calls for larger groups. The examples below are USD scenarios, with separate measurements and assumptions.

## Integration tonight

The branch already exports `FpsRoom`, `FpsProfile` and `FpsDirectory` from `worker/arcade.js`. Its `/v1/fps/` branch calls `handleFps(request,env,trusted)` before the leaderboard router. That handler dispatches ICE, profile, directory, ping and socket requests. Keep the existing origin allowlist and READS/WRITES rate limiters. Merge the bindings in `worker/wrangler.example.jsonc` into the deployment config, preserving all prior migrations. On a deployment with only Arena, append this migration once.

```json
{
  "durable_objects": {"bindings": [
    {"name":"ARCADE","class_name":"Arena"},
    {"name":"FPS","class_name":"FpsRoom"},
    {"name":"FPS_PROFILE","class_name":"FpsProfile"},
    {"name":"FPS_DIRECTORY","class_name":"FpsDirectory"}
  ]},
  "migrations": [
    {"tag":"v1","new_sqlite_classes":["Arena"]},
    {"tag":"v2-fps","new_sqlite_classes":["FpsRoom","FpsProfile","FpsDirectory"]}
  ]
}
```

If FPS classes already exist, add only missing classes under a new tag. Run `npm run worker`. Set `CF_TURN_TOKEN_ID` and `CF_TURN_API_TOKEN` using Wrangler secrets on that Worker. Use the TURN key ID and matching key secret from [Cloudflare Realtime](https://developers.cloudflare.com/realtime/turn/generate-credentials/). Omit both for STUN-only. The endpoint issues 1,200-second credentials on demand. Before wide release, bind TURN issuance to authenticated room membership, add per-account quotas and alert on egress. The current origin and IP limits alone cannot prove membership.

Mount from the game entry once Lane A supplies the canvas and view. The root must be positioned. Pass the shared account if the shell already consumed the sign-in fragment. Use `location.origin` on arcade.botbento.com or the absolute HTTPS Worker origin on a static mirror.

```js
import { createFpsLobby } from "./lobby.js";
import { createFpsNetClient } from "./net.js";
import { createFpsComms } from "./comms.js";

export function mountOnline({root, canvas, account, initial, applyProfile, onSnapshot}) {
  let net, comms;
  function leave() {
    comms?.destroy();
    net?.close();
    net = comms = null;
    lobby.showMatch(null);
    lobby.show();
  }
  const lobby = createFpsLobby({
    root, account, initial, onProfile: applyProfile,
    onJoin(options) {
      comms?.destroy();
      net?.close();
      net = createFpsNetClient({...options, onSnapshot, onWelcome: lobby.hide, onStatus({state}) {
        if (state === "ended" || state === "rejected") leave();
      }});
      comms = createFpsComms({net, canvas, root, active: () => document.activeElement === canvas});
    }
  });
  return {
    lobby, leave, get net() { return net; },
    save: lobby.sync.save,
    destroy() { comms?.destroy(); net?.close(); return lobby.destroy(); }
  };
}
```

Use `online.net?.updateCommand(cmd, player)` in the game loop. Send Gunsmith, settings and progression patches via `online.save({builds, settings, xp, rank})` on local edits. Keep the lobby mounted and call `online.lobby.show()` in pause for sharing, then `hide()` to resume. The client parses player and spectator fragments automatically. The server accepts 2–100 BR seats, with 50–100 in the creation UI. Passcodes require private visibility. Share the passcode separately. The admission ticket stays in memory on the client, travels in the WebSocket subprotocol and lasts for the room's lifetime. Redact upgrade headers in logs.

## 1. Move the static origin

`worker/site.js` fetches djasha.github.io on a Cloudflare cache miss and buffers HTML and metadata to replace the upstream URL. Its 60-second metadata TTL can repeat that work across edges. Hits already benefit from caching. This branch adds Block Zero map packs to the existing file allowlist for the transition. Cloudflare reports [300+ network cities](https://www.cloudflare.com/network/). Each city can serve cached content, while room placement has separate constraints.

1. Build `dist` in CI with the Arcade canonical origin baked into HTML, sitemap and llms.txt. Inspect the release manifest, exclude private files, and deploy a canary Worker. Add `"assets":{"directory":"../dist","binding":"ASSETS","html_handling":"none","run_worker_first":["/v1/*","/health","/packs/*","/"]}` relative to the Worker config. Route root to `env.ASSETS.fetch(new Request(new URL("/index.html",request.url),request))`. Preserve exact .html paths with fragments. Replace the final Pages fallback with an asset lookup and a real 404. Recreate robots.txt, CSP, frame ancestors, no-referrer, nosniff, CORS and offline attachment/sandbox rules in generated `_headers` or the Worker for dynamic paths. Test HTML metadata, iframe mic permissions, MIME types, range and HEAD.
2. Serve hashed JS, CSS and models with `public,max-age=31536000,immutable`. Use `no-cache` plus ETags for HTML and manifests. [Static requests are free](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) and [files are capped at 25 MiB](https://developers.cloudflare.com/workers/platform/limits/). Move larger or independently versioned packs into R2 Standard, bind `PACKS`, and upload content-hashed keys before publishing manifests. Match only approved keys under `/packs/`. For GET check `caches.default.match`, stream `env.PACKS.get(key)` on miss, set metadata and ETag and use `ctx.waitUntil(cache.put(keyRequest,response.clone()))` for complete 200s. Bypass cache writes for ranges, errors and private data. [Cache API contents are local to each data center](https://developers.cloudflare.com/workers/runtime-apis/cache/). [R2 egress is free](https://developers.cloudflare.com/r2/pricing/), with storage and operations billed separately.
3. Enable [HTTP/3](https://developers.cloudflare.com/speed/optimization/protocol/http3/) at the proxied Arcade hostname. Defer world models and skies until map selection. Depot alone uses 1,324,446 bytes for world and sky, or 1.060 s at 10 Mbit/s before decode. A 350 kB compressed lobby costs 280 ms on that link. Budget 150 ms TTFB plus 350 ms parse/paint for a 780 ms modeled load. Target p75 interactive lobby under 1 s. Compare cold and warm TTFB, LCP, bytes, map-ready and error rates over 30 runs per region on the same device/network. Promote canary after parity, keep prior packs and Worker version for rollback.

## 2. Regional matches and capacity

One SQLite directory stores metadata. Every 12 s the browser samples an HTTP round trip to one room per represented region. Quick Play excludes private, expired, full, reserved and closed drops, matches filters, prefers populated rooms, then uses the lowest measured regional RTT. Missing measurements fall back to a geographic preference. The Worker sends `locationHint` at first access to the path-named room. `wnam`, `enam`, `weur`, `eeur`, `apac` and `me` are [best effort, with me currently placed nearby](https://developers.cloudflare.com/durable-objects/reference/data-location/). The global directory is outside the tick path. Rooms report changes and heartbeat every 20 s. Entries expire after 60 s without updates. Admission is authoritative in the room and concurrent Quick Play picks can race for the last seat. Retry on full. Shard by region and cache public summaries briefly if directory p95 exceeds 100 ms.

At 30 Hz a tick lasts 33.33 ms. With 40 ms RTT, mean command-to-reply is approximately 40 + 16.67 ms of tick wait + processing. The client separately buffers remote movement by 80 ms. Target p95 in-match RTT below 80 ms, p99 tick below 16 ms and snapshot gaps below 1%. Measure PONG RTT, upgrade duration, input queues and tick drift by region for 30 minutes at 12/24/50/100 humans before increasing limits.

**Local evidence.** Node 22.24.0, Intel Core Ultra 7 270K Plus, Skydeck, 900 measured ticks after 60 warmups in `test/fps-netcode.test.mjs`. Socket send is simulated. These means exclude network, input handling, TLS and platform overhead.

| Players | Mean ms/tick | Tick CPU at 30 Hz, one core | Snapshot B/s per client | 30-day snapshot GB |
| --- | ---: | ---: | ---: | ---: |
| 12 | 0.0099 | 0.0297% | 10,620 | 330.32 |
| 24 | 0.0232 | 0.0696% | 6,291 | 391.35 |
| 100 | 0.1068 | 0.3204% | 22,083 | 5,723.91 |

The 100-bot simulation averaged 0.4337 ms/tick. Interest filtering reduces 24-seat per-client traffic below the 12-seat full snapshot. At 100 humans, 3,000 inputs/s before shots, voice signaling or retries make event handling the priority to test. Batch inputs or move BR to a dedicated process if the measured queue grows.

**Monthly scenario.** One continuously full room, 2,592,000 seconds, 30 incoming messages/s/player. Excludes ancillary services, other account usage, tax, signaling, edge request overages and protocol overhead.

| Service | Capacity and cost model | Recommendation |
| --- | --- | --- |
| [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) | Single-threaded object. 0.125 GB × seconds = 324,000 GB-s within 400,000 included. Incoming messages ÷ 20 = 93.312M at 24 or 388.8M at 100. After 1M included and rounding up at $0.15/M, add $13.95 or $58.20 to the [Workers $5 plan](https://developers.cloudflare.com/workers/platform/pricing/). Totals $18.95 or $63.20. Extra duration costs $12.50/M GB-s. | Arena default. Active timers and accepted sockets consume duration. Use [WebSocket Hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/) for an idle waiting room only after moving metadata to storage and removing timers. The current lobby polls HTTP. |
| [Fly Machines](https://fly.io/docs/about/pricing/) | Ashburn performance-1x, 2 GB, $33 + $0.02/GB = $40.83 or $147.48. Six always-on nodes at this base rate would be $198 before egress. Regional rates vary. | BR pilot. Keep warm capacity and compare measured jitter at identical loads. |
| [Hathora / GameFabric](https://hathora.dev/pricing) | The former pricing URL redirects to GameFabric. Request a quote for 720 dedicated core-hours plus the measured GB and burst headroom. | Evaluate if managed fleet allocation and bare metal justify the quote. |
| [Rivet](https://rivet.dev/pricing/) | Hobby control plane $18 + one R-20 node with 1 vCPU and 4 GB at $52 = $70 before extras. | Consider for managed actor placement after testing binary transport cost. |
| [Colyseus](https://colyseus.io/pricing/) | Open-source runtime or managed hosting from $15/location. Six locations start at $90 plus upgrades. | Useful for a new room framework. Migration requires benchmarking synchronization and prediction changes. |

## 3. Voice and Calls

Start with mesh for 2–12 players. At 32 kbit/s per active stream, 12-way open voice needs 66 peer links and up to 352 kbit/s upload per speaker. At 100 that reaches 4,950 links and 3.168 Mbit/s per speaker. TURN solves reachability but preserves the fan-out. For 100 hours, 12 × 11 × 25% speaking × 20% relayed × 0.0144 GB/stream-hour = 9.504 GB. [Realtime TURN and SFU](https://developers.cloudflare.com/realtime/sfu/platform/pricing/) share 1,000 GB/month free, then $0.05/GB. That example costs $0 within allowance or $0.48 at the marginal rate.

For 12–100, prefer BotBento LiveKit with team-scoped authorization and [selective subscriptions](https://docs.livekit.io/transport/media/subscribe/). Limit playback to four active speakers. One hundred listeners × four streams × 100 hours = 576 GB before overhead. Cloudflare Realtime SFU would cost $0 within allowance or $28.80 after it, and needs a signaling and permission service. Compare that with actual LiveKit host CPU, participant-minutes and egress. Existing service capacity is unverified. Until the host is ready, keep large-room mesh disabled operationally via voice-off rooms. The current bridge hands off on click and stops the local mic. It does not automatically deploy an SFU.

## 4. BotBento application contract

The local BotBento checkout at `652f5e50e8` has the call endpoints in `server/calls/routes.ts`. The Arcade handlers below still need an app-side implementation or confirmation on the release branch.

- **Identity.** On `botbento.arcade.ready.v1`, validate the source iframe and exact Arcade origin. Send `{type:"botbento.arcade.account.v1",displayName,handle,scoreSeed}` to that origin and send `connected:false` on sign-out. Issue a stable per-account Arcade-only 48–128 hex seed from the authenticated backend. For standalone `GET /arcade/connect?returnTo=…`, allowlist the exact Arcade return URL, authenticate, then hand off the same payload via `#bb_connect=<base64url JSON>` per the existing account module. Prefer a redeemable single-use code in a future coordinated protocol update. The game derives a separate 48-hex profile capability for `blockzero/profile`. GET/PATCH `/v1/fps/profile` already exists. Progress is self-reported. Never use it for verified awards.
- **Chat.** Accept `{type:"botbento.arcade.match.v1",card:{game:"blockzero",roomId,map,mode,voiceMode,joinUrl,watchUrl}}` only from that iframe. Standalone consumes `/?arcadeInvite=<encoded joinUrl>&voice=team`, then removes the query. Validate the canonical HTTPS host, exact path, bounded room key and enums. Rebuild links locally. Let the user select the conversation and confirm the draft using the existing message composer. Never put passcodes, tickets or account credentials in cards.
- **Live card.** While cards are visible, share a 12-second GET of `https://arcade.botbento.com/v1/fps/servers` and index `servers` by roomId. Render **Join Block Zero Match (4/12 · Test Site · TDM)** from humanCount/maxPlayers, map and mode. Offer Watch on a full room. An unlisted invite stays generic until the player opens it. The game handles passcode prompts via POST `/v1/fps/servers/join` and reports expiry. No new public roster endpoint is required.
- **Calls.** Handle `{type:"botbento.arcade.call.v1",game:"blockzero",roomId,map,mode,voiceMode}`. Resolve the actual chat workspace and conversation server-side. Start via `POST /api/calls` with `{workspaceId,roomId:chatRoomId,intentId,deviceId,kind:"voice"}` and join via `POST /api/calls/:id/join` with `{version:1,workspaceId,roomId:chatRoomId,deviceId}`. Use UUIDs for intent and device. Enforce existing membership and consent. Keep LiveKit grants in the host. Treat match IDs as metadata only. For team-only calls require verified team admission or keep the in-game team channel. Allow microphone access on the trusted iframe.
