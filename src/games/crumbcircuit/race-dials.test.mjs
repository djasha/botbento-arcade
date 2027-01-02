import assert from "node:assert/strict";
import { test } from "node:test";
import { callShape } from "./race-dials.js";

// Letter size, free width beside the gauge and full width, as the views give them.
const views = { split: [19.7, 360, 624], short: [17.4, 205, 406], portrait: [17.1, 196, 374], solo: [28, 1400, 1496] };
const messages = ["Perfect foam drift +220", "Perfect drift +170", "Release drift", "Tap drift / roll", "Draft / boost now", "Rail tap", "Finished"];

test("every race message fits its view at a readable, steady size", () => {
  for (const [name, [cap, beside, below]] of Object.entries(views))
    for (const text of messages.map((m) => m.toUpperCase()))
      for (const combo of [1, 5]) {
        const shape = callShape(text, combo, cap, beside, below),
          room = shape.under ? below : beside;
        assert.ok(shape.wide * shape.cap <= room + 0.01, `${name}: ${text} stays inside`);
        assert.ok(shape.cap >= cap * 0.9 && shape.cap >= 15, `${name}: ${text} stays readable`);
        assert.ok(shape.lines.length <= 2);
        assert.equal(shape.lines.join(" "), text);
      }
});

test("a long message moves under the gauge when there is no room beside it", () => {
  const shape = callShape("PERFECT FOAM DRIFT +220", 5, 20, 90, 380);
  assert.equal(shape.under, true);
  assert.equal(callShape("RAIL TAP", 1, 20, 190, 380).under, false);
});
