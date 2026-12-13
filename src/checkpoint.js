import { read } from "./replay.js";
import { checkReplay } from "./verify-run.js";

// Checkpoints and best runs are separate. A second tab must not clear or
// overwrite progress written since this tab last saw the save slot.
export function checkpoints(storage, { game: { id: game }, difficulty, accent }) {
  const scope = "botbento.arcade.v1." + game + "." + difficulty;
  const key = scope + ".save." + accent.slice(1).toLowerCase();
  const recordKey = scope + ".bestRun";
  const load = k => {
    try { return storage?.getItem(k) ?? null; } catch { return null; }
  };
  let current = load(key);
  function resume() {
    if (!current || current.length > 61000) return null;
    try {
      const saved = JSON.parse(current);
      const log = read(saved?.run, game, difficulty);
      const result = log && checkReplay(log, { game, difficulty, finished: false });
      return result ? { log, bot: saved.bot === true, score: result.score } : null;
    } catch { return null; }
  }
  function replace(value) {
    try {
      if (!storage) return "unavailable";
      if (storage.getItem(key) !== current) return "changed";
      if (value == null) storage.removeItem(key);
      else storage.setItem(key, value);
      current = value;
      return "saved";
    } catch { return "unavailable"; }
  }
  function save(run, bot = false) {
    if (!run?.ticks || run.game !== game || run.difficulty !== difficulty) return "empty";
    return replace(JSON.stringify({ run, bot }));
  }
  function top() {
    const log = read(load(recordKey), game, difficulty);
    const result = log && checkReplay(log, { game, difficulty });
    return result ? { log, score: result.score } : null;
  }
  function remember(log, score) {
    if (!storage || !score || (top()?.score ?? 0) >= score) return false;
    if (!checkReplay(log, { game, difficulty, score })) return false;
    try { storage.setItem(recordKey, JSON.stringify(log)); return true; }
    catch { return false; }
  }
  return { resume, save, clear: () => replace(null), top, remember };
}
