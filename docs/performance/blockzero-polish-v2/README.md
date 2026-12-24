# Block Zero polish pass 2

## Frame time and startup

[Baseline capture](before.json) used `b87fbf7`. [After capture](after.json) includes intervening changes from `5e37104` and the polish branch through `34839d6`. The baseline is a single run. After values are medians of [run 1](run-1.json), [run 2](run-2.json) and [run 3](run-3.json). Each run used local Wrangler assets, a fresh Chromium browser and Intel Mesa graphics on DOMI. This is a local comparison. Public CDN performance, RTX 5050 and MacBook Pro were unmeasured.

| Metric | Before | After |
| --- | ---: | ---: |
| Interactive lobby | 5,065 ms | 511 ms |
| Additional time after immediate Play | 751 ms | 9,341 ms |
| Mean FPS | 46.1 | 40.8 |
| Median frame | 19.6 ms | 20.0 ms |
| 95th percentile | 25.0 ms | 27.9 ms |
| 99th percentile | 43.2 ms | 36.3 ms |
| Median draw calls | 67 | 66 |
| Median triangles per frame | 1,131,292 | 632,416 |

The lobby timer ends two animation frames after the menu opens. A poster is available immediately while the live operator loads. Pressing Play immediately also waits for Test Site, model decoding, GPU uploads and shader warmup. That work shifted out of the lobby. The combined cold-to-match time was 5.82 s before and 9.85 s after.

The ten-second run used 12 actors on Test Site, the Auto preset and a 1920×1080 viewport. Each measured frame includes a one-pixel synchronous WebGL readback. After the changes the adaptive drawing buffers were 1920×1080, 1728×972, 1536×864, 1344×756. This GPU did not meet the 120 FPS goal.

## 1080p comparisons

Each link opens a full-size capture. The paired scenes use the same camera scripts. Captures after the changes enabled MSAA 4× and SMAA. Names, bot activity, wind and effects vary between runs. Test Site retains the playable cargo bed and loading ramp so its cover still matches collision.

| Scene | Baseline | New build |
| --- | --- | --- |
| Test Site street and bus | [Before](before/street.webp) | [After](after/street.webp) |
| KamAZ cab and walk-through cargo hold | [Before](before/cargo.webp) | [After](after/cargo.webp) |
| Passenger car by the north fence | [Before](before/sedan.webp) | [After](after/sedan.webp) |
| Test Site overlook and distant hills | [Before](before/overlook.webp) | [After](after/overlook.webp) |
| Bus cabin | [Before](before/cabin.webp) | [After](after/cabin.webp) |
| House interior | [Before](before/interior.webp) | [After](after/interior.webp) |
| Power lines and railings | [Before](before/wire.webp) | [After](after/wire.webp) |
| Asphalt and weapon detail | [Before](before/asphalt.webp) | [After](after/asphalt.webp) |
| Bento Depot freight lane | [Before](before/depot.webp) | [After](after/depot.webp) |
| Port equipment and horizon | [Before](before/yard.webp) | [After](after/yard.webp) |
| Skydeck tower facades | [Before](before/skyline.webp) | [After](after/skyline.webp) |
| Skydeck roofline | [Before](before/skydeck.webp) | [After](after/skydeck.webp) |
| BX-14 aiming down sights | [Before](before/duel.webp) | [After](after/duel.webp) |
| Longbow scope | [Before](before/sniper.webp) | [After](after/sniper.webp) |
| Slide through a firefight | [Before](before/breach.webp) | [After](after/breach.webp) |

## Combat and multiplayer

BX-14 at close range against a 100 HP target. The [lower body](hits/lower.webp) takes 17 damage, [upper body](hits/upper.webp) 28 and [head](hits/head.webp) 60. [Headshot confirmation](hits/kill.webp) and [collapse](hits/fall.webp) follow the final shot. The head-only example uses a fresh target.

[Three-client results](online.json) cover a public match, spectator, private invite, Quick Play, all and team chat and two direct WebRTC peers with test microphones. Both players opted into all-voice for cross-team verification. A separate layout run checked the menu and HUD at both viewport sizes.

| View | 1920×1080 | 390×844 touch |
| --- | --- | --- |
| Online lobby | [Desktop](ui/desktop-online.webp) | [Phone](ui/touch-online.webp) |
| Server browser | [Desktop](ui/desktop-servers.webp) | [Phone](ui/touch-servers.webp) |
| Quick Play | [Desktop](ui/desktop-quick.webp) | [Phone](ui/touch-quick.webp) |
| Team chat | [Desktop](ui/desktop-chat.webp) | [Phone](ui/touch-chat.webp) |

## Verification

All 547 tests passed with browser audio enabled. The production build and Worker build passed. All 14 offline pages were smaller than 2,500,000 bytes. Block Zero was the largest at 2,177,168 bytes. The recorded runs reported no console, HTTP or WebGL errors. The local room tests use an isolated directory so repeated room creation does not consume the same test quota.

## Reproduce locally

Use a production build and a clean local directory for test rooms. Set `CHROME` and `PLAYWRIGHT_PATH` if Playwright is installed outside the project. Start Wrangler in one terminal and run the browser commands in another.

```sh
VITE_ARCADE_SERVICE=self npm run build && npm run worker
wrangler dev --local --config worker/wrangler.assets.jsonc --port 8902 --persist-to "$(mktemp -d)"
```

```sh
export BASE=http://127.0.0.1:8902/
node scripts/blockzero-chrome.mjs --fps --report /tmp/blockzero-fps.json
node scripts/blockzero-chrome.mjs --online --report /tmp/blockzero-online.json
node scripts/blockzero-chrome.mjs --ui /tmp/blockzero-ui
node scripts/blockzero-chrome.mjs --shots /tmp/blockzero-scenes --smaa --only street,cargo,sedan,overlook,cabin,interior,wire,asphalt,depot,yard,skyline,skydeck,duel,sniper,breach,zones,helmet
```

The comparison uses frame 0 of each scene except `duel` (2) and `sniper` (1). The hit sequence uses `zones` frames 0 through 3 and `helmet` frame 0. Captures were encoded as WebP at quality 90 without resizing.
