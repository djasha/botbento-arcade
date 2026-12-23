import test from "node:test";
import assert from "node:assert/strict";
import { titles, playLink } from "../src/catalog.js";
import { categories, hasMultiplayer } from "../src/gallery-filters.js";

test("every gallery title has a category and a portable quick-play destination", () => {
  const genres = Object.values(categories).filter(category => category.matches !== hasMultiplayer);
  for (const game of titles) {
    assert.equal(genres.filter(category => category.matches(game)).length, 1, game.id);
    assert.equal(playLink(game, {}, true), "./" + game.id + ".html");
  }
  assert.deepEqual(titles.filter(g => !categories.multiplayer.matches(g)).map(g => g.id), ["lantern"]);
  assert.ok(categories.racing.matches(titles.find(g => g.id === "frostline")));
});
