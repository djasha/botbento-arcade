import { meta } from "./meta.js";

export const CUP_KEY = "botbento.arcade.turbokart.cups.v1";
export const courses = meta.coop.stages;
const points = [15, 12, 10, 8, 6, 4, 2, 1];
const levels = ["relaxed", "standard", "expert"];
const trophies = ["Gold", "Silver", "Bronze"];
const formats = ["solo", "team", "versus"];
const validLap = (ticks) => Number.isInteger(ticks) && ticks > 0 && ticks <= 18000;
const validRanks = (ranks) => Array.isArray(ranks) && ranks.length === 8 &&
  new Set(ranks).size === 8 && ranks.every((place) => Number.isInteger(place) && place >= 1 && place <= 8);

// Keep the actual classifications. Points, tie breaks and medals can then
// always be reconstructed without trusting a second set of saved totals.
export function standings(rounds, team) {
  const rows = Array.from({ length: team ? 4 : 8 }, (_, id) => ({ id, points: 0, last: 0 }));
  for (const ranks of rounds) {
    for (const row of rows) {
      const i = team ? 2 * row.id : row.id;
      row.points += points[ranks[i] - 1];
      if (team) row.points += points[ranks[i + 1] - 1];
      row.last = team ? Math.min(ranks[i], ranks[i + 1]) : ranks[i];
    }
  }
  // Ties favour the higher finisher in the latest round.
  return rows.sort((a, b) => b.points - a.points || a.last - b.last);
}

function decode(raw) {
  const data = { laps: {}, trophies: {}, runs: {} };
  for (const { id } of courses) if (validLap(raw?.laps?.[id])) data.laps[id] = raw.laps[id];
  for (const level of levels) {
    const medal = raw?.trophies?.[level];
    if (trophies.includes(medal)) data.trophies[level] = medal;
    for (const format of formats) {
      const key = level + "-" + format;
      const rounds = raw?.runs?.[key];
      if (Array.isArray(rounds) && rounds.length < courses.length && rounds.every(validRanks))
        data.runs[key] = rounds;
    }
  }
  return data;
}

export function createCup(storage) {
  let memory;
  function read() {
    if (memory) return memory;
    try {
      return decode(JSON.parse((storage ?? globalThis.localStorage).getItem(CUP_KEY)));
    } catch {
      return decode();
    }
  }
  function save(data) {
    try {
      (storage ?? globalThis.localStorage).setItem(CUP_KEY, JSON.stringify(data));
    } catch {
      memory = data;
    }
  }
  function view(data, level, format) {
    const rounds = data.runs[level + "-" + format] ?? [];
    return {
      table: standings(rounds, format === "team"), round: rounds.length,
      best: data.trophies[level], laps: data.laps, temporary: !!memory,
    };
  }
  return {
    preview(level, format) {
      return view(read(), level, format);
    },
    record(level, format, { stageId, ranks, laps }, seats) {
      const data = read();
      const key = level + "-" + format;
      const rounds = data.runs[key] ?? [];
      const lap = Math.min(...seats.map((id) => laps[id]).filter(validLap));
      const record = lap < (data.laps[stageId] ?? Infinity);
      if (record) data.laps[stageId] = lap;
      // Play Again and free choice of stage remain single races. Only the
      // expected course can advance an unfinished championship.
      const counted = courses[rounds.length].id === stageId;
      if (counted) data.runs[key] = [...rounds, ranks.slice()];
      const result = view(data, level, format);
      if (result.round === courses.length) {
        const winner = result.table.findIndex(({ id }) => format === "team" ? id === 0 : seats.includes(id));
        result.medal = trophies[winner];
        if (result.medal && (!result.best || winner < trophies.indexOf(result.best)))
          result.best = data.trophies[level] = result.medal;
        delete data.runs[key];
      }
      if (record || counted) save(data);
      return { ...result, counted, record, temporary: !!memory };
    },
  };
}

// Shared across course rebuilds, including when storage is unavailable.
export const cup = createCup();
