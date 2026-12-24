import test from "node:test";
import assert from "node:assert/strict";
import { titles, playLink } from "../src/catalog.js";
import { bentoRows, categories, hasMultiplayer } from "../src/gallery-filters.js";

test("every gallery title has a category and a portable quick-play destination", () => {
  const genres = Object.values(categories).filter(category => category.matches !== hasMultiplayer);
  for (const game of titles) {
    assert.equal(genres.filter(category => category.matches(game)).length, 1, game.id);
    assert.equal(playLink(game, {}, true), "./" + game.id + ".html");
  }
  assert.deepEqual(titles.filter(g => !categories.multiplayer.matches(g)).map(g => g.id), ["lantern"]);
  assert.ok(categories.racing.matches(titles.find(g => g.id === "frostline")));
});

test("game tiles leave no gaps on four or two columns, whatever a filter returns", () => {
  assert.deepEqual(bentoRows(0), []);
  for (let count = 1; count <= 40; count++) {
    const tiles = bentoRows(count);
    assert.equal(tiles.length, count);
    if (count < 3) assert.ok(tiles.every(Boolean));
    for (const columns of [4, 2]) {
      let filled = 0;
      for (const wide of tiles) {
        const size = wide ? 2 : 1;
        assert.ok((filled % columns) + size <= columns, count + " games leave a hole in " + columns + " columns");
        filled += size;
      }
      if (count !== 1 || columns === 2) assert.equal(filled % columns, 0, count + " games end short of " + columns + " columns");
    }
  }
});
