import { read, playback } from "./replay.js";
import { Race } from "./games/coastline/race.js";
import { flight } from "./games/skyloom/flight.js";
import { createRun } from "./games/afterglow/course.js";
import { createRescue } from "./games/breakwater/rescue.js";
import { createRace as createFrostRace } from "./games/frostline/race.js";
import { createRace as createStarRace } from "./games/starvault/race.js";
import { createIonRace } from "./games/ionwake/race.js";
import route from "./games/breakwater/route.json" with { type: "json" };

import { createStory } from "./games/sunspire/story.js";
import { createDuel } from "./games/ironveil/duel.js";
import { createSimulation as createIronroadRace } from "./games/ironroad/sim.js";
import { createSimulation as createDemolition } from "./games/wreckforge/sim.js";
import { createRace as createApexRace } from "./games/apexgt/sim.js";
import { createSimulation as createProvingRun } from "./games/blockzero/proving.js";

import { createSimulation as kitchen } from "./games/bentokitchen/sim.js";
import { createRace as crumbs } from "./games/crumbcircuit/sim.js";
import { createRace as kaze } from "./games/kazedrift/sim.js";
import { createRace as kart } from "./games/turbokart/sim.js";
import { createSimulation as brawl } from "./games/pawsfury/sim.js";
import { createSimulation as mosslight } from "./games/mosslight/sim.js";
import { createSimulation as starlight } from "./games/starlight/sim.js";
import { createSimulation as createNitroWash } from "./games/nitrowash/sim.js";

export function createSimulation({ game, seed, difficulty, picks }, finish) {
  const config = { seed, difficulty, finish, sound() {} };
  const options = { ...picks, difficulty, coopMode: "solo" };
  // The downloaded HTML only ever verifies its own replays. Resolve the
  // switch at build time so other games' physics stay out of that file.
  const only = typeof __SOLO_GAME__ === "string" ? __SOLO_GAME__ : game;
  if (game !== only) return;
  switch (only) {
    case "bentokitchen": return kitchen({ ...config, options });
    case "crumbcircuit": return crumbs({ ...config, options });
    case "kazedrift": return kaze({ ...config, options });
    case "turbokart": return kart({ ...config, options });
    case "pawsfury": return brawl({ ...config, options });
    case "mosslight": return mosslight({ ...config, options });
    case "starlight": return starlight({ ...config, ...options });
    case "sunspire": return createStory(config);
    case "ironveil": return createDuel(config);
    case "ironroad": return createIronroadRace(config);
    case "nitrowash": return createNitroWash(config);
    case "wreckforge": return createDemolition(config);
    case "apexgt": return createApexRace(config);
    case "blockzero": return createProvingRun(config);
    case "coastline": return new Race({ ...config, options: { difficulty } });
    case "skyloom": return flight(config);
    case "afterglow": return createRun(config);
    case "breakwater": return createRescue({ ...config, stations: route.stations });
    case "frostline": return createFrostRace(config);
    case "starvault": return createStarRace(config);
    case "ionwake": return createIonRace(config);
  }
}

// A completed score must come from the exact final tick of the real simulation.
// With finished:false accept only resumable progress. Never trust a saved score.
export function checkReplay(raw, { game, difficulty, score, finished = true } = {}) {
  const log = read(raw, game, difficulty);
  if (!log?.ticks || typeof finished !== "boolean") return null;
  let result = null;
  const sim = createSimulation(log, end => { result = end; });
  if (!sim) return null;
  const status = playback(log, sim, () => result !== null);
  if (!status || finished !== Boolean(result) ||
      !Number.isSafeInteger(status.score) || status.score < 0 ||
      (result && result.score !== status.score) ||
      (score !== undefined && score !== status.score)) return null;
  return {
    game: log.game, difficulty: log.difficulty, seed: log.seed, ticks: log.ticks,
    score: status.score, status, result,
  };
}
