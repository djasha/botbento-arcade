# Wave 27C checkpoint (delete this file before the final commit)

Paused for a DOMI NVIDIA driver replacement and reboot. Resume only after the
coordinator reports the new boot ready. No Chrome, tests, builds or GPU work had run.

Branch: arcade/wave27c-medals-killcam-mvp-hud, cut from origin/main 4e87094.
Its upstream is origin/main: push with `git push -u origin arcade/wave27c-medals-killcam-mvp-hud`.
node_modules is absent in this worktree (run `npm ci`).

## Written, not yet run or tested
- medals.js: COMBAT_MEDALS, medalIcon, medalDetail, BADGED, classifyKill,
  createMedalQueue (frame clocked: push/update/clear). createMedals is unchanged.
- spectator.js: watchedBy(collision) registry, weaponName, finishName, killTag,
  killcam(k,zone), watchTelemetry(p,opts,out).
- feed.js: medalTriggers(e,view), view.range(), view.watch, killer.operator;
  recap() now also returns id and finish.

## Still to do
1. hud.js
   - `.medals` holds one `.medal` badge fed by createMedalQueue; drop the old award() pool.
     Keep the `.medal` class (wave15a test). Tick the queue in update(); hold banners while a badge is up.
   - event(): kill/explode/squadWipe -> medalTriggers; debounce the wreck's "vehicle" (~.25 s);
     drop collector ribbons in BADGED. Per-match medal tally resets in round() and clearBanners()
     only, not wipe() (pause calls show(false)).
   - KILLCAM card in `.death`: keep the details row as the first div. Skip (Space / gamepad A / tap)
     shrinks it to the respawn line. Show it up to 6 s for BR eliminations (respawn 0).
   - `.watch-bar` SPECTATING from view.watch, stacked with `.death` in a `.fallen` column.
     Switching is bound to [ ] and triggers, not arrows or bumpers: alias ArrowLeft/Right to
     BracketLeft/Right so the arrow hints are true; gamepad hints show label("ads")/label("fire").
   - Results: `.mvp` class on ranking[0]'s row (CSS ::before crown), tally strip
     (K/D, headshots p.heads, best streak p.best, medals) after the header.
2. ui-style.js: badge, killcam, watch bar, MVP and tally CSS. Hide `.bz-watch` while `.watch-bar`
   shows; radio moves up when `.fallen` is visible; on narrow screens keep feed and supply toast
   clear of the badge; on coarse screens keep the watch bar above the touch buttons.
3. test/blockzero-wave27c-medals-killcam-mvp.test.mjs, three webp proofs, the listed test run,
   build + worker, `git checkout -- public/releases/catalog.json`, push, verify SHA.

## To report at the end
- SQUAD WIPE badge reads +200 XP as briefed; the game awards 150 (WIPE_XP). Badge XP is display only.
- No run-over mechanic exists, so the badge is VEHICLE TAKEDOWN only (no ROADKILL).
- Online, other players' ammo is not synced, so the spectator bar omits it.
