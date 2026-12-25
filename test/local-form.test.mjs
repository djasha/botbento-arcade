import test from "node:test";
import assert from "node:assert/strict";
import { localForm } from "../src/local-form.js";

test("a sandboxed local form can commit on activation without a submit event", () => {
  const button = {};
  const form = { querySelector: () => button, reportValidity: () => valid };
  const calls = [];
  let valid = false;
  const activate = () => {
    const e = new Event("click", { cancelable: true });
    button.onclick(e);
    assert.ok(e.defaultPrevented);
  };
  localForm(form, () => calls.push("A"));
  activate();
  assert.deepEqual(calls, []);
  valid = true;
  activate();
  assert.deepEqual(calls, ["A"]);

  // Reopening a private lobby must not also join the previous room.
  localForm(form, () => calls.push("B"));
  button.disabled = true;
  activate();
  assert.deepEqual(calls, ["A"]);
  button.disabled = false;
  activate();
  assert.deepEqual(calls, ["A", "B"]);
  const submit = new Event("submit", { cancelable: true });
  form.onsubmit(submit);
  assert.ok(submit.defaultPrevented);
  assert.deepEqual(calls, ["A", "B", "B"]);
});
