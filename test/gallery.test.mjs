import test from "node:test";
import assert from "node:assert/strict";
import { titles, playLink } from "../src/catalog.js";
import { bentoRows, categories, genres } from "../src/gallery-filters.js";

test("every gallery title has a category and a portable quick-play destination", () => {
  for (const game of titles) {
    assert.equal(Object.values(genres).filter(category => category.matches(game)).length, 1, game.id);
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

test("2P Co-Op shows exactly the local pairs, independently of genre and multiplayer", () => {
  assert.equal(categories.coop.label, "2P Co-Op");
  assert.deepEqual(titles.filter(categories.coop.matches).map(g => g.id).sort(),
    ["bentokitchen", "crumbcircuit", "ironveil", "kazedrift", "mosslight", "pawsfury", "starlight", "turbokart"]);
  assert.equal(categories.coop.matches({ coop: {} }), true);
  assert.equal(categories.coop.matches({ coop: null }), false);
});

test("the printed gallery and game pages expose only supported capabilities and quick launches", async () => {
  const { tile, gamePage, homePage } = await import("../src/views.js");
  assert.match(homePage(), /data-filter="coop"[^>]*>2P Co-Op/);
  for (const g of titles) {
    const hero = gamePage(g).split('<dl class="stats">')[0];
    for (const html of [tile(g), hero]) {
      const badges = html.match(/class="capabilities">(.+?)\n/)?.[1] ?? "";
      assert.equal(badges.includes("2 Joysticks"), !!g.coop, g.id);
      assert.equal(badges.includes("2P Co-Op"), !!g.coop && g.coop.kind !== "versus", g.id);
      assert.equal(badges.includes("2P Versus"), g.coop?.kind === "versus", g.id);
      assert.equal(badges.includes("Split-Screen"), ["turbokart", "mosslight", "crumbcircuit", "kazedrift"].includes(g.id), g.id);
    }
    assert.equal(hero.includes(`href="./${g.id}.html#local2p"`), !!g.coop);
    assert.equal(hero.includes("Play Online / Join Code"), !!g.coop?.onlineLockstep);
    if (hero.includes("data-together")) assert.match(hero, /data-together disabled>/);
  }
});
