// Shared by the launch menu, room clients and the Worker. Only catalog choices
// are legal on the wire. Strings are shorthand for { id, name }.
const choices = list => (list ?? []).map(item => typeof item === "string" ? { id: item, name: item } : item);
export function coopConfig(game) {
  const meta = game?.coop;
  if (!meta) return null;
  const subMode = meta.kind === "versus" ? "versus" : "coop";
  return {
    ...meta, subMode,
    stages: choices(meta.stages),
    characters: choices(meta.characters),
    modes: meta.supportsVersus === true ? ["coop", "versus"] : [subMode],
    // Ironveil also hosts legacy 3–4 player score races and practice rooms.
    twoOnly: meta.onlineLockstep === true && game.id !== "ironveil",
  };
}

export function coopOptions(coop, { coopMode = "solo", localSlot = 0, subMode, stageId, character, partner } = {}) {
  character ??= coop.characters[0]?.id;
  const index = coop.characters.findIndex(c => c.id === character);
  return {
    coopMode, localSlot, subMode: subMode ?? coop.subMode,
    stageId: stageId ?? coop.stages[0]?.id, character,
    partner: partner ?? coop.characters[index + 1]?.id ?? coop.characters[0]?.id,
  };
}
