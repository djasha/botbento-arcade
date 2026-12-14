// The level IS the solved tree. Links contain only geometry, a palette and a
// start tile. Progress, score and the author's private notes never travel.
export const worlds = ["Midnight Jade Sea", "Blushbloom Garden", "Copper Dawn"];
export const openingTip = "No rush. Rotate tiles to guide the light.";
export const tiles = [4, 5, 6];
export const steps = [1, 2, 4, 8]; // north, east, south, west
export const turn = (mask, n = 1) => {
  const s = ((n % 4) + 4) % 4;
  return ((mask << s) | (mask >>> (4 - s))) & 15;
};
export const opposite = (bit) => turn(bit, 2);
export function adjacent(i, bit, size) {
  if (bit === 1) return i < size ? -1 : i - size;
  if (bit === 2) return i % size === size - 1 ? -1 : i + 1;
  if (bit === 4) return i >= size * (size - 1) ? -1 : i + size;
  if (bit === 8) return i % size === 0 ? -1 : i - 1;
  return -1;
}
const direction = (a, b, size) =>
  steps.find((bit) => adjacent(a, bit, size) === b);
function requireRule(condition) {
  if (!condition) throw Error("Invalid Lantern Atlas board");
}
export function lit(layout, positions = layout.solved) {
  const { size, spring } = layout;
  const reached = new Set([spring]);
  for (const i of reached) {
    for (const bit of steps) {
      if (!(positions[i] & bit)) continue;
      const to = adjacent(i, bit, size);
      if (to >= 0 && positions[to] & opposite(bit)) reached.add(to);
    }
  }
  return reached;
}
export function validate(layout) {
  const { world, size, spring, solved } = layout;
  requireRule(
    Number.isInteger(world) &&
      world >= 0 &&
      world < worlds.length &&
      tiles.includes(size),
  );
  requireRule(
    Array.isArray(solved) &&
      solved.length === size * size &&
      Number.isInteger(spring) &&
      spring >= 0 &&
      spring < solved.length,
  );
  let count = 0;
  for (let i = 0; i < solved.length; i++) {
    const mask = solved[i];
    requireRule(Number.isInteger(mask) && mask >= 1 && mask <= 15);
    for (const bit of steps)
      if (mask & bit) {
        const j = adjacent(i, bit, size);
        requireRule(j !== -1 && solved[j] & opposite(bit));
        count++;
      }
  }
  requireRule(
    count === 2 * (solved.length - 1) && lit(layout).size === solved.length,
  );
  return layout;
}
export function build(world, size, spring, edges) {
  requireRule(
    tiles.includes(size) &&
      Array.isArray(edges) &&
      edges.length === size * size - 1,
  );
  const solved = Array(size * size).fill(0),
    seen = new Set([spring]);
  for (const [a, b] of edges) {
    const bit = direction(a, b, size);
    requireRule(
      seen.has(a) && !seen.has(b) && bit && b >= 0 && b < solved.length,
    );
    solved[a] |= bit;
    solved[b] |= opposite(bit);
    seen.add(b);
  }
  return validate({ world, size, spring, solved });
}
// Authored in the Arcade Director conversation in BotBento.
export const opening = build(1, 4, 8, [
  [8, 12],
  [12, 13],
  [13, 14],
  [14, 10],
  [10, 9],
  [9, 5],
  [5, 1],
  [1, 2],
  [2, 3],
  [3, 7],
  [7, 11],
  [11, 15],
  [10, 6],
  [5, 4],
  [1, 0],
]);
export function encode(layout) {
  const { world, size, spring, solved } = validate(layout);
  return (
    "v1-" +
    world +
    size +
    spring.toString(36) +
    "-" +
    solved.map((n) => n.toString(16)).join("")
  );
}
export function decode(code) {
  if (typeof code !== "string" || code.length > 43) return null;
  const m = /^v1-([012])([456])([0-9a-z])-([1-9a-f]{16,36})$/.exec(code);
  if (!m) return null;
  try {
    const board = {
      world: +m[1],
      size: +m[2],
      spring: parseInt(m[3], 36),
      solved: [...m[4]].map((n) => parseInt(n, 16)),
    };
    return encode(board) === code ? board : null;
  } catch {
    return null;
  }
}

export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
// Mix long meanders with side branches. Every step attaches one new tile.
export function grow(world, size, seed) {
  requireRule(tiles.includes(size));
  const rand = random(seed);
  const spring = Math.floor(rand() * size) * size;
  const stack = [spring],
    used = new Set(stack),
    edges = [];
  while (stack.length) {
    const at =
      rand() < 0.72 ? stack.length - 1 : Math.floor(rand() * stack.length);
    const a = stack[at];
    const options = steps
      .map((d) => adjacent(a, d, size))
      .filter((b) => b >= 0 && !used.has(b));
    if (!options.length) {
      stack.splice(at, 1);
      continue;
    }
    const b = options[Math.floor(rand() * options.length)];
    used.add(b);
    stack.push(b);
    edges.push([a, b]);
  }
  return build(world, size, spring, edges);
}

// Join two neighbours with one gesture. Remove the old path's final edge
// so every edit is still connected, has no loop and can always be solved.
export function join(layout, a, b) {
  const { size, solved } = validate(layout);
  if (
    !Number.isInteger(a) ||
    !Number.isInteger(b) ||
    a < 0 ||
    b < 0 ||
    a >= solved.length ||
    b >= solved.length
  )
    return layout;
  const bit = direction(a, b, size);
  if (!bit || solved[a] & bit) return layout;
  const parents = new Map([[a, null]]);
  for (const i of parents.keys()) {
    if (i === b) break;
    for (const d of steps) {
      const j = adjacent(i, d, size);
      if (solved[i] & d && !parents.has(j)) parents.set(j, i);
    }
  }
  const prev = parents.get(b);
  const remove = direction(b, prev, size);
  const next = solved.slice();
  next[prev] &= ~opposite(remove);
  next[b] &= ~remove;
  next[a] |= bit;
  next[b] |= opposite(bit);
  return validate({ ...layout, solved: next });
}

export function turnsTo(mask, target) {
  for (let n = 0; n < 4; ++n) if (turn(mask, n) === target) return n;
  return Infinity;
}
export function scramble(layout) {
  if (
    layout.spring === opening.spring &&
    layout.solved.length === opening.solved.length &&
    layout.solved.every((v, i) => v === opening.solved[i])
  ) {
    const pivots = new Set([1, 4, 5, 6, 7, 9, 11, 15]);
    return layout.solved.map((v, i) => (pivots.has(i) ? turn(v, -1) : v));
  }
  const seed = layout.solved.reduce(
    (h, v) => Math.imul(h ^ v, 16777619),
    2166136261,
  );
  const rand = random(seed);
  const positions = layout.solved.slice();
  let first;
  const covered = [...lit(layout)];
  const p = layout.size === 4 ? 0.44 : layout.size === 5 ? 0.62 : 0.75;
  for (const i of covered) {
    if (i === layout.spring || positions[i] === 15) continue;
    if (first === undefined) first = i;
    if (rand() < p)
      positions[i] = turn(
        positions[i],
        layout.size === 4 ? -1 : 1 + Math.floor(rand() * 3),
      );
  }
  // Keep a visible starting trail and an approachable first move.
  if (first !== undefined) positions[first] = layout.solved[first];
  const min = layout.size + 1;
  for (const i of covered.slice(2)) {
    if (positions.filter((v, i) => v !== layout.solved[i]).length >= min) break;
    if (positions[i] === layout.solved[i] && positions[i] !== 15)
      positions[i] = turn(positions[i], -1);
  }
  return positions;
}
export function start(layout) {
  return { positions: scramble(layout), moves: 0, hints: 0 };
}
export function hint(layout, state) {
  for (const i of lit(layout))
    if (state.positions[i] !== layout.solved[i]) return i;
  return -1;
}
export function spin(layout, state, index, help = false) {
  if (
    !Number.isInteger(index) ||
    index === layout.spring ||
    !(index in state.positions) ||
    state.positions[index] === 15 ||
    lit(layout, state.positions).size === layout.solved.length
  )
    return state;
  const positions = state.positions.slice();
  positions[index] = turn(positions[index]);
  return {
    positions,
    moves: state.moves + 1,
    hints: state.hints + Number(help),
  };
}
export function score(layout, state) {
  if (lit(layout, state.positions).size !== layout.solved.length) return 0;
  const par = scramble(layout).reduce(
    (sum, v, i) => sum + turnsTo(v, layout.solved[i]),
    0,
  );
  return Math.max(
    100,
    layout.solved.length * 125 +
      800 -
      Math.max(0, state.moves - par) * 35 -
      state.hints * 150,
  );
}
export function readSave(layout, saved) {
  const fallback = () => start(layout);
  if (typeof saved !== "string" || saved.length > 500) return fallback();
  try {
    const { positions, moves, hints } = JSON.parse(saved);
    if (
      !Number.isSafeInteger(moves) ||
      !Number.isSafeInteger(hints) ||
      hints < 0 ||
      hints > moves ||
      moves > 1e6 ||
      !Array.isArray(positions) ||
      positions.length !== layout.solved.length
    )
      return fallback();
    if (positions[layout.spring] !== layout.solved[layout.spring])
      return fallback();
    const base = scramble(layout);
    let minimum = 0;
    for (let i = 0; i < positions.length; i++)
      minimum += turnsTo(base[i], positions[i]);
    if (minimum > moves) return fallback();
    return { positions, moves, hints };
  } catch {
    return fallback();
  }
}
