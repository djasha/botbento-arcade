import assert from "node:assert/strict";
import test from "node:test";
import { collection, playLink } from "../src/catalog.js";
import { entryMode, multiplayerLinks, serverIntent } from "../src/invite.js";

test("Play together uses each game's actual lobby in a build and during development", () => {
  for (const game of collection) for (const production of [true, false]) {
    const base = new URL(playLink(game, {}, production), "https://arcade.botbento.com/");
    const links = multiplayerLinks(game, base);
    if (game.id !== "blockzero") {
      assert.deepEqual(links, { room: base.href + "#host" });
      assert.equal(entryMode("#host", game.id).mode, "host");
      continue;
    }
    assert.equal(links.room, base.href + "#private-match");
    assert.equal(links.servers, base.href + "#servers");
    for (const link of Object.values(links)) assert.equal(entryMode(new URL(link).hash, game.id).mode, "menu");
    assert.deepEqual(serverIntent(new URL(links.room).hash), { privateSetup: true });
    assert.deepEqual(serverIntent(new URL(links.servers).hash), { privateSetup: false });
    assert.equal(base.hash, "");
  }
});

test("a match setup shortcut cannot select a room, choose public visibility, or interfere with invites", () => {
  for (const hash of ["", "#host", "#fps=123", "#watch=a", "#private-match&visibility=public", "#servers&room=123"])
    assert.equal(serverIntent(hash), null);
});
