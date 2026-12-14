import {decode, encode, opening} from "./board.js";
import {get, save} from "./portable.js";

export const undoLimit = 48;

// The original puzzle owns its draft. Only the opening garden sees the
// previous unscoped save. It remains intact until the player chooses a design.
export function designSession(store, original) {
  const source = encode(original);
  const key = "design:" + source;
  let revision = get(store, key);
  let draft = null, undo = [];
  if (revision === null && source === encode(opening)) {
    draft = decode(get(store, "design"));
  } else if (revision && revision.length <= 3072) {
    try {
      const data = JSON.parse(revision);
      draft = decode(data.current);
      if (draft && Array.isArray(data.undo) && data.undo.length <= undoLimit)
        undo = data.undo.map(decode).filter(Boolean);
    } catch {
      // A damaged save must never stop the original garden from opening.
    }
  }
  return {
    draft, undo,
    write(current, history) {
      if (get(store, key) !== revision) return "changed";
      const value = JSON.stringify({
        current: encode(current),
        undo: history.slice(-undoLimit).map(encode),
      });
      if (!save(store, key, value)) return "unavailable";
      revision = value;
      return "saved";
    },
  };
}
