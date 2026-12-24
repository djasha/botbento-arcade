import { encode, signal, shelves } from "./campaign.js";

// The arcade carries button presses and nothing else between the page and the
// simulation, so the page speaks to the bistro with the keyboard: it plays the
// saved campaign in at the start, and turns a click in the bistro panel into
// the same cursor steps a player would press.
const CODES = { left: "KeyA", right: "KeyD", up: "KeyW", down: "KeyS", action: "KeyF", alt: "KeyG" };

export function createKeys(target = globalThis.window) {
  const down = new Set();
  let symbols = null,
    last = -1,
    stale = 0,
    goal = null,
    gap = 0;
  const works = typeof target?.dispatchEvent === "function" && typeof KeyboardEvent === "function";
  function send(type, name) {
    target.dispatchEvent(new KeyboardEvent(type, { code: CODES[name], key: "", bubbles: true, cancelable: true }));
  }
  function hold(names) {
    if (!works) return;
    for (const name of [...down])
      if (!names.includes(name)) {
        down.delete(name);
        send("keyup", name);
      }
    for (const name of names)
      if (!down.has(name)) {
        down.add(name);
        send("keydown", name);
      }
  }
  const release = () => hold([]);
  // Closed loop: always play the symbol the simulation waits for next. Input
  // delay online or a stray stick only makes it take a moment longer.
  function link(state, camp) {
    symbols ??= encode(camp);
    const { count } = state.link;
    stale = count === last ? stale + 1 : 0;
    last = count;
    if (stale > 40) {
      stale = 0;
      return release();
    }
    const { x, y, action, alt } = signal(symbols[count], count);
    hold([x < 0 ? "left" : x > 0 && "right", y < 0 ? "down" : y > 0 && "up", action && "action", alt && "alt"].filter(Boolean));
  }
  function drive(state, slot) {
    const { id } = goal;
    if (gap > 0) return gap--;
    if (down.size) {
      gap = 2;
      if (goal.done) goal = null;
      return release();
    }
    if (goal.done || ++goal.tries > 60) return (goal = null);
    const press = (...names) => hold(names);
    if (id === "skip") {
      if (state.phase !== "card") goal = null;
      else if (state.phaseTick > 20) {
        goal.done = true;
        press("action");
      }
    } else if (id === "bistro") {
      if (state.phase !== "play") goal = null;
      else {
        goal.done = true;
        press("action", "alt");
      }
    } else if (state.phase !== "shop") goal = null;
    else if (state.phaseTick > 41) {
      const c = state.shop.cursors[slot],
        row = shelves.findIndex((list) => list.includes(id));
      if (c.row !== row) return press(c.row < row ? "down" : "up");
      const col = shelves[row].indexOf(id);
      if (c.col !== col) return press(c.col < col ? "right" : "left");
      goal.done = true;
      press("action");
    }
  }
  return {
    /** Once per tick, after the simulation. `camp` is what this seat may send. */
    tick(state, camp, slot) {
      if (state.phase === "link") {
        if (camp) link(state, camp);
        return;
      }
      if (symbols) {
        symbols = null;
        release();
      }
      if (goal) drive(state, slot);
    },
    want(id) {
      goal = { id, tries: 0, done: false };
    },
    reset() {
      symbols = goal = null;
      last = -1;
      gap = stale = 0;
      release();
    },
    release,
    get busy() {
      return !!goal || down.size > 0;
    },
  };
}
