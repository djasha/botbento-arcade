// The picker, room client and Worker use the same canonical IDs and modes.
const choices = list => (list ?? []).map(item => typeof item === "string" ? { id: item, name: item } : item);
const cameras = new Map([
  ["shared", "shared"], ["same-screen", "shared"],
  ["split", "split"], ["split-screen", "split"],
  ["dynamic", "dynamic"], ["dynamic-split", "dynamic"],
]);
export function coopConfig(game) {
  const meta = game?.coop;
  if (!meta) return null;
  const kind = meta.kind === "versus" ? "versus" : "coop";
  const supportsVersus = meta.kind === "coop-versus" || meta.supportsVersus === true;
  return {
    ...meta, kind, supportsVersus, subMode: kind, camera: cameras.get(meta.camera) ?? "shared",
    stages: choices(meta.stages),
    characters: choices(meta.characters),
    modes: supportsVersus ? ["coop", "versus"] : [kind],
    // Ironveil also hosts legacy 3–4 player score races and practice rooms.
    twoOnly: meta.onlineLockstep === true && game.id !== "ironveil",
  };
}

export function coopOptions(coop, picks = {}) {
  const { characters, stages, modes } = coop;
  const index = Math.max(0, characters.findIndex(c => c.id === picks.character));
  const character = characters[index]?.id;
  const partner = characters.find(c => c.id === (picks.partner ?? picks.opponent) && (!coop.distinctCharacters || c.id !== character))?.id
    ?? characters[index + 1]?.id ?? characters[0]?.id;
  const stageId = stages.find(s => s.id === (picks.stageId ?? picks.stage ?? picks.environment))?.id ?? stages[0]?.id;
  return {
    coopMode: ["local2p", "online2p"].includes(picks.coopMode) ? picks.coopMode : "solo",
    localSlot: picks.localSlot === 1 ? 1 : 0,
    subMode: modes.includes(picks.subMode) ? picks.subMode : coop.subMode,
    stageId, stage: stageId, character, partner,
    ...(typeof picks.rumble === "function" && { rumble: picks.rumble }),
  };
}
