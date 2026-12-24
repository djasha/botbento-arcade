# Block Zero pass 4

## Captures

The six WebPs in this directory are 1920 × 1080 Chromium captures using ANGLE SwiftShader. The operator studio shows the BX-14 with a holographic sight, suppressor, angled grip, extended magazine and Damascus finish. The account capture shows a guest session. The street and skyline views use stationary cameras in a local Spire District match with players hidden.

The two map views recorded 35 draw calls each and approximately 155k and 166k triangles respectively. These counts exclude live players. They don't measure frame rate on a physical GPU.

## Asset delivery

The studio streams six 2048 × 2048 WebPs for the selected operator. Both the head and body have color, tangent-space normal and roughness maps. Crimson and Ace share a uniform set, and Vex and Nova share a helmet set. The renderer disposes of the previous selection's textures and uses the smaller match atlases until the new selection finishes loading. Matches use the same skeleton, collision hull and animation clips across the roster.

The street operators share a 639,428-byte Meshopt GLB. The 42 studio textures total 27,053,486 bytes across all eight operators. The Spire District map directory and prop pack total 3,932,346 bytes. The flag, lighting and background variation use the shared arena renderer.

## BotBento integration

Public listings contain anonymous public room metadata. The friends-playing endpoint returns 403. A signed-in, synced, embedded arcade sends the host a `botbento.arcade.presence.v1` message for visible sessions. The host owns contact filtering and distribution. Private rooms, passcodes, identities and tickets stay out of these messages.

The optional Worker service binding `BOTBENTO_CONTACTS.matchContext(profileKey, roomId)` supplies verified relationship data. The first argument is the server-side scoped profile key. The response can include a room-specific `peer` alias, a `contacts` array of peer aliases, an `invitedByFriend` boolean and a verified `handle`. Aliases are 32 lowercase hexadecimal characters. The Worker accepts up to 100 contacts. Room aliases must be consistent for contacts within a room and distinct across rooms.

The automated tests use a stand-in for this binding. Without the binding the server withholds public handles, denies friends-only voice and blocks automatic acceptance of friends-only invitations. Players can still choose to join with an explicit link and any required passcode. The host and its contact service need a separate integration check in a signed-in environment.
