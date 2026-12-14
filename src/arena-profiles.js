export const BOT_PERSONALITIES = [
  ["tactician", "Tactician", "Strategist", "#849fff", 0.6, 0.6, 0.4, 0.5, 0.4, "Precise", 1, 6],
  ["trailblazer", "Trailblazer", "Explorer", "#ff7733", 0.9, 0.3, 0.8, 0.95, 0.3, "Fearless", 2, 3],
  ["chronicler", "Chronicler", "Witness", "#dc9efa", 0.2, 0.7, 0.95, 0.3, 0.85, "Poetic", 0, 14],
  ["scholar", "Scholar", "Researcher", "#47dcd7", 0.3, 0.6, 1, 0.25, 0.5, "Inquisitive", 1, 10],
  ["trickster", "Trickster", "Rival", "#fa567d", 0.8, 0.2, 0.7, 0.85, 0.2, "Playful", 2, 12],
  ["guardian", "Guardian", "Protector", "#96da62", 0.15, 1, 0.4, 0.1, 1, "Reassuring", 0, 18],
].map(
  ([
    id,
    name,
    role,
    accent,
    aggression,
    cooperation,
    curiosity,
    riskTolerance,
    empathy,
    voiceStyle,
    stance,
    reaction,
  ]) => ({
    id,
    name,
    role,
    accent,
    traits: { aggression, cooperation, curiosity, riskTolerance, empathy },
    voiceStyle,
    weights: { stance, reaction },
  }),
);

export const ENVIRONMENTS = [
  ["golden-bazaar", "Golden Bazaar", "#ffcd93", "#ffbb85", "#ffe2ae", "#d49a68", "#147c83"],
  ["starlight-observatory", "Starlight Observatory", "#10153d", "#383263", "#a1baff", "#44406d", "#8274f5"],
  ["mistwood-harbor", "Mistwood Harbor", "#9be3d9", "#74bdbb", "#ffe9c8", "#885140", "#197069"],
  ["alpine-glacier", "Alpine Glacier", "#acf2ff", "#d0e4ff", "#fffaff", "#b0d5ee", "#549aff"],
  ["orbital-ring", "Orbital Ring", "#161937", "#292243", "#cbddff", "#483d64", "#ffa151"],
].map(([id, name, sky, fog, light, ground, accent]) => ({ id, name, sky, fog, light, ground, accent }));

export const CHARACTER_ARCHETYPES = [
  ["archivist", "Archivist", "Tall crown", "#323466", "#64efe0", "Keeper", "Formal"],
  ["merchant", "Caravan Merchant", "Turban", "#b62e40", "#ffbd36", "Trader", "Warm"],
  ["scout", "Wayfinder Scout", "Wide brim", "#146451", "#aaff80", "Guide", "Direct"],
  ["trickster", "Rival Trickster", "Twin peaks", "#65328b", "#ff69ac", "Rival", "Wry"],
].map(([id, name, silhouette, cloak, outfit, startingRole, dialogueStyle]) => ({
  id,
  name,
  silhouette,
  cloak,
  outfit,
  startingRole,
  dialogueStyle,
}));
