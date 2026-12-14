import { opening, lit, start, hint, spin, score } from "./board.js";

export const HINT = 16;
export const UNDO = 17;
export const MAX_ACTIONS = 1024;
export const MAX_UNDO = 60;

const TARGET = opening.solved.length;

export function createLanternReplay() {
  return { v: 1, actions: [] };
}

export function recordLanternAction(run, action) {
  if (!run || typeof run !== "object" || run.v !== 1 || !Array.isArray(run.actions)) {
    throw new TypeError("Invalid Lantern replay");
  }
  if (!Number.isInteger(action) || action < 0 || action > UNDO) {
    throw new TypeError("Invalid Lantern action");
  }
  if (run.actions.length >= MAX_ACTIONS) {
    throw new RangeError("Lantern replay too long");
  }
  run.actions.push(action);
  return run;
}

export function replayOpening(raw) {
  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    Object.keys(raw).length !== 2 ||
    !Object.hasOwn(raw, "v") ||
    !Object.hasOwn(raw, "actions") ||
    raw.v !== 1 ||
    !Array.isArray(raw.actions) ||
    raw.actions.length < 1 ||
    raw.actions.length > MAX_ACTIONS
  ) {
    return null;
  }

  let state = start(opening);
  const history = [];

  for (let i = 0; i < raw.actions.length; i++) {
    const action = raw.actions[i];
    if (!Number.isInteger(action) || action < 0 || action > UNDO) return null;

    if (action === UNDO) {
      if (!history.length) return null;
      const positions = history.pop();
      state = { positions, moves: state.moves, hints: state.hints };
      continue;
    }

    if (lit(opening, state.positions).size === TARGET) return null;

    let next;
    if (action === HINT) {
      const tile = hint(opening, state);
      if (tile < 0) return null;
      next = spin(opening, state, tile, true);
    } else {
      next = spin(opening, state, action, false);
    }

    if (next === state) return null;
    history.push(state.positions);
    if (history.length > MAX_UNDO) history.shift();
    state = next;
  }

  return { state, history };
}

export function checkLanternReplay(raw) {
  const played = replayOpening(raw);
  if (!played) return null;
  const {state} = played;
  if (lit(opening, state.positions).size !== TARGET) return null;
  const points = score(opening, state);
  if (!Number.isSafeInteger(points) || points < 1) return null;

  return {
    score: points,
    moves: state.moves,
    hints: state.hints,
    actions: raw.actions.length,
  };
}
