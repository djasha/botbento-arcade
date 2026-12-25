const schema = "botbento.arcade.session.v1";
const privateKey =
  /room|invite|secret|passwd|password|token|cookie|authorization|api.?key|session.?id|url|href|email|credential|__proto__|constructor|prototype/i;
const privateText =
  /(?:[a-z]+:\/\/|www\.|#(?:join|watch|room|race)|(?:^|\s)\/\/[a-z]|\b(?:data|mailto|blob):|\b(?:bearer|invite|token|password|api.?key)\s*[:= ]|\b(?:sk-|ghp_)|[a-f\d]{32}|[\w-]{40,}|\S+@\S+\.\S+)/i;
const obj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const id = (v) => typeof v === "string" && /^[\w-]{1,48}$/.test(v) && !privateText.test(v) && !privateKey.test(v);
const tickOK = (t) => Number.isSafeInteger(t) && t >= 0 && t <= 14400;
function clean(v, depth = 0) {
  if (depth > 12) throw new RangeError("Session data too deep");
  if (typeof v === "string") return privateText.test(v) ? "[redacted]" : v.slice(0, 1024);
  if (Array.isArray(v)) return v.map((x) => clean(x, depth + 1));
  if (obj(v))
    return Object.fromEntries(
      Object.entries(v)
        .filter(([k, x]) => !privateKey.test(k) && !privateText.test(k) && x !== undefined && typeof x !== "function")
        .map(([k, x]) => [k, clean(x, depth + 1)]),
    );
  return Number.isFinite(v) || typeof v === "boolean" ? v : null;
}

export function createSessionRecorder({
  gameId,
  mode,
  seed = 721,
  difficulty = "standard",
  environment = null,
  picks,
  participants,
}) {
  const header = clean({
    schema,
    gameId,
    mode,
    seed,
    difficulty,
    environment,
    picks,
    participants: participants.map(({ id, name, personality, character, role }) => ({
      id,
      name,
      personality,
      character,
      role,
    })),
  });
  const events = [];
  function add(tick, kind, data) {
    if (!tickOK(tick) || tick < (events.at(-1)?.tick ?? 0)) throw new RangeError("Expected ordered ticks");
    events.push({ tick, kind, ...clean(data) });
  }
  return {
    recordInput: (t, participantId, input) => add(t, "input", { participantId, input }),
    recordDecision: (t, participantId, decision) => add(t, "decision", { participantId, decision }),
    recordDialogue: (t, speakerId, speakerName, text, choiceId) =>
      add(t, "dialogue", { speakerId, speakerName, text, choiceId }),
    recordKeyframe: (t, state) => add(t, "keyframe", { state }),
    recordEvent: (t, type, detail) => add(t, "event", { type, detail }),
    finalize({ outcome, scores, botFeedback = [] }) {
      const result = { ...header, events: events.slice(), ...clean({ outcome, scores, botFeedback }) };
      if (!valid(result)) throw new TypeError("Malformed session");
      return structuredClone(result);
    },
  };
}
function valid(r) {
  if (
    !obj(r) ||
    r.schema !== schema ||
    !id(r.gameId) ||
    !id(r.mode) ||
    !Number.isInteger(r.seed) ||
    r.seed < 0 ||
    r.seed > 0xffffffff ||
    !["relaxed", "standard", "expert"].includes(r.difficulty) ||
    !Array.isArray(r.participants) ||
    !r.participants.length ||
    r.participants.length > 5 ||
    !Array.isArray(r.events) ||
    r.events.length > 160000 ||
    !obj(r.scores) ||
    !Array.isArray(r.botFeedback) ||
    r.outcome == null
  )
    return false;
  const ids = new Set();
  for (const p of r.participants) {
    if (!obj(p) || !id(p.id) || ids.has(p.id) || typeof p.name !== "string" || !Number.isFinite(r.scores[p.id]))
      return false;
    ids.add(p.id);
  }
  if (Object.keys(r.scores).length !== ids.size || !r.botFeedback.every((f) => obj(f) && ids.has(f.botId)))
    return false;
  let prev = 0;
  return r.events.every((e) => {
    if (!obj(e) || !tickOK(e.tick) || e.tick < prev) return false;
    prev = e.tick;
    switch (e.kind) {
      case "input":
        return ids.has(e.participantId) && obj(e.input);
      case "decision":
        return ids.has(e.participantId) && obj(e.decision);
      case "keyframe":
        return obj(e.state);
      case "dialogue":
        return id(e.speakerId) && typeof e.text === "string" && typeof e.speakerName === "string";
      case "event":
        return typeof e.type === "string";
      default:
        return false;
    }
  });
}
export function validateSessionRecording(r) {
  try {
    return valid(r) && JSON.stringify(clean(r)) === JSON.stringify(r);
  } catch {
    return false;
  }
}
export function summarizeSessionRecording(r) {
  if (!validateSessionRecording(r)) throw new TypeError("Invalid recording");
  const dialogue = [],
    scoreCurves = {},
    decisions = {},
    anomalies = [];
  const ranks = r.participants
    .map(({ id, name }) => ({ id, name, score: r.scores[id] }))
    .sort((a, b) => b.score - a.score);
  ranks.forEach((p, i) => {
    p.rank = i && p.score === ranks[i - 1].score ? ranks[i - 1].rank : i + 1;
    scoreCurves[p.id] = [];
    decisions[p.id] = { count: 0, latency: 0, actions: new Set() };
  });
  for (const e of r.events) {
    if (e.kind === "dialogue") dialogue.push(e);
    if (e.kind === "keyframe")
      for (const { id } of ranks) {
        const score = e.state.scores?.[id] ?? e.state[id]?.score ?? (ranks.length === 1 ? e.state.score : null);
        if (Number.isFinite(score)) scoreCurves[id].push({ tick: e.tick, score });
      }
    if (e.kind === "decision") {
      const m = decisions[e.participantId],
        { latencyMs = 0, ...action } = e.decision;
      m.count++;
      m.actions.add(JSON.stringify(action));
      if (!Number.isFinite(latencyMs) || latencyMs < 0) anomalies.push("Invalid decision latency at " + e.tick);
      else m.latency += latencyMs;
    }
  }
  for (const { id, score } of ranks) {
    const curve = scoreCurves[id],
      m = decisions[id];
    if (!curve.length || curve.at(-1).score !== score) anomalies.push("Missing or inconsistent final score for " + id);
    decisions[id] = {
      count: m.count,
      averageLatencyMs: m.latency / (m.count || 1),
      diversity: m.actions.size / (m.count || 1),
    };
  }
  return {
    ranks,
    winners: ranks.filter((p) => p.rank === 1),
    scoreCurves,
    dialogue,
    decisions,
    anomalies,
    duration: r.events.at(-1)?.tick ?? 0,
  };
}

export function createSessionPlayback(recording) {
  if (!validateSessionRecording(recording)) throw new TypeError("Invalid recording");
  const events = structuredClone(recording.events),
    duration = events.at(-1)?.tick ?? 0;
  let tick = -1,
    index = 0,
    keyframe = null,
    dialogue = [];
  function seek(to) {
    if (!tickOK(to)) throw new RangeError("Bad tick");
    if (to < tick) {
      index = 0;
      keyframe = null;
      dialogue = [];
    }
    tick = Math.min(to, duration);
    const start = index;
    while (index < events.length && events[index].tick <= tick) {
      const e = events[index++];
      if (e.kind === "keyframe") keyframe = e.state;
      if (e.kind === "dialogue") dialogue.push(e);
    }
    return structuredClone({
      tick,
      keyframe,
      dialogue,
      events: events.slice(start, index),
      done: index === events.length,
    });
  }
  return { seek, step: () => seek(Math.min(duration, tick + 1)), duration };
}
