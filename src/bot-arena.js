import { BOT_PERSONALITIES, ENVIRONMENTS, CHARACTER_ARCHETYPES } from "./arena-profiles.js";
import { createSessionRecorder } from "./session-recorder.js";
import { driver } from "./rival.js";
import { createSimulation } from "./verify-run.js";
import { collection, levels } from "./catalog.js";
import { MAX_TICKS } from "./replay.js";
export { BOT_PERSONALITIES, ENVIRONMENTS, CHARACTER_ARCHETYPES };

export function generateBotFeedback(session, bot) {
  const botId = bot.id,
    score = session.scores[botId];
  const rank = 1 + Object.values(session.scores).filter((v) => v > score).length;
  const events = session.events,
    end = events.find((e) => e.type === "finish" && e.detail.id === botId);
  const moves = events.filter((e) => e.kind === "decision" && e.participantId === botId);
  const replies = events.filter((e) => e.kind === "dialogue" && e.speakerId === botId);
  const elapsed = end?.tick ?? events.at(-1).tick;
  const idle = moves.filter((e) => e.decision.input && !Object.values(e.decision.input).some(Boolean)).length;
  const issues = end && end.detail.success ? [] : ["Did not finish in the allotted time"];
  const story = session.gameId === "sunspire";
  return {
    botId,
    name: bot.name,
    personality: bot.personality,
    score,
    rank,
    difficultyAssessment:
      session.difficulty + " · " + (end ? "finished in " + (elapsed / 60).toFixed(1) + "s" : "incomplete"),
    pacingScore: Math.round(100 * (1 - idle / Math.max(1, moves.length))),
    fairnessNotes:
      session.mode === "story-roleplay" ? "Shared quest, rotating lead" : "Same seed and fixed 60 Hz clock",
    visualAndControlNotes: moves.length + " control decisions · " + idle + " neutral (simulation only)",
    highlights: replies.length ? replies.map((e) => e.text) : [score + " points at tick " + elapsed],
    detectedIssues: issues,
    suggestedImprovements: [
      !end
        ? "Review the final approach"
        : story
          ? "Compare trust after a different reply"
          : idle > moves.length / 3
            ? "Try earlier acceleration"
            : "Compare a shorter steering interval",
    ],
  };
}

function buttons(move, prev) {
  const axis = (n) => (Number.isFinite(n) ? Math.sign(n) : 0);
  const action = !!(move.action || move.pressed),
    alt = !!(move.alt || move.altPressed);
  return {
    x: axis(move.x),
    y: axis(move.y),
    action,
    alt,
    pressed: action && (!prev.action || !!move.pressed),
    altPressed: alt && (!prev.alt || !!move.altPressed),
  };
}

// Human play and headless experiments advance the very same participants.
// The shared story hands the controls to the next actor after each promise.
export function createArena({
  gameId,
  difficulty = "standard",
  seed = 721,
  bots = ["guardian", "trailblazer"],
  mode = "bot-vs-bot",
  environment = "golden-bazaar",
  character = "archivist",
  picks,
  externalAgent,
}) {
  const relay = mode === "story-roleplay",
    human = mode === "human-vs-bots";
  if (
    !collection.some((g) => g.id === gameId) ||
    !levels.includes(difficulty) ||
    !Number.isInteger(seed) ||
    seed < 0 ||
    seed > 0xffffffff ||
    (!human && !relay && mode !== "bot-vs-bot") ||
    (relay && gameId !== "sunspire") ||
    !Array.isArray(bots) ||
    bots.length < (human ? 0 : 2) ||
    bots.length > (human ? 3 : 4)
  )
    throw new TypeError("Invalid arena settings");
  const config = { game: gameId, seed, difficulty, picks };
  const players = bots.map((b, i) => {
    const persona = BOT_PERSONALITIES.find((p) => p.id === (typeof b === "string" ? b : (b.personality ?? b.id)));
    if (!persona) throw new TypeError("Unknown personality");
    const id = typeof b === "string" ? "bot-" + (i + 1) : (b.id ?? "bot-" + (i + 1));
    return {
      id,
      name: b.name ?? persona.name,
      personality: persona.id,
      persona,
      role: persona.role,
      character: b.character ?? character,
      agent:
        b.decide ??
        b.controller?.decide?.bind(b.controller) ??
        (typeof externalAgent === "function" ? externalAgent : externalAgent?.decide?.bind(externalAgent)),
    };
  });
  if (human) players.unshift({ id: "human", name: "You", role: "Player", character });
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new TypeError("Duplicate participant");
  const recorder = createSessionRecorder({ gameId, mode, seed, difficulty, environment, picks, participants: players });
  let tick = 0,
    shared;
  for (const p of players) {
    p.sim =
      shared ??
      createSimulation(config, (result) => {
        p.result = result;
      });
    if (relay) shared = p.sim;
    if (p.persona) p.drive = driver(config, p.sim, p.persona);
    p.input = {};
    p.score = 0;
    p.steps = 0;
  }
  const scores = () => Object.fromEntries(players.map((p) => [p.id, p.score]));
  const snapshot = () =>
    players.map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      finished: !!p.result,
      progress: p.sim.status().progress,
    }));
  const frame = () => recorder.recordKeyframe(tick, { scores: scores(), players: snapshot() });
  frame();
  const active = () => (shared ? [players[shared.inspect().step % players.length]] : players.filter((p) => !p.result));
  const finished = () => players.every((p) => p.result);
  let voiced = -1,
    npcLine;
  function speaker(state) {
    return players[(state.step + 1) % players.length];
  }
  function voiceQuest(state) {
    const npc = speaker(state);
    const style = ["We can help each other.", "Consider the price.", "No time to lose!"][npc.persona.weights.stance];
    const text = npcLine?.text || state.prompt + " " + style;
    recorder.recordDecision(tick, npc.id, { role: "npc", text, latencyMs: npcLine?.latencyMs ?? 0 });
    recorder.recordDialogue(tick, npc.id, npc.name + " as " + state.name, text);
    voiced = state.step;
    npcLine = null;
  }
  function step(humanInput = {}) {
    if (finished() || tick >= MAX_TICKS) return;
    tick++;
    for (const p of active()) {
      const before = gameId === "sunspire" ? p.sim.inspect() : null;
      if (shared && voiced !== before.step) voiceQuest(before);
      const raw = p.agent ? p.move : p.drive ? p.drive(p.steps) : humanInput;
      const input = buttons(raw ?? {}, p.input);
      if (p.agent && p.steps % 30) {
        input.pressed = false;
        input.altPressed = false;
      }
      if (p.persona && p.steps % (p.agent ? 30 : p.persona.weights.reaction) === 0)
        recorder.recordDecision(tick, p.id, { input, latencyMs: p.latency ?? 0 });
      p.input = input;
      p.steps++;
      recorder.recordInput(tick, p.id, input);
      p.sim.update(1 / 60, input);
      const status = p.sim.status();
      p.score = status.score;
      if (before && p.sim.inspect().step > before.step) {
        const choice = p.sim.inspect().choices.at(-1);
        if (!shared) recorder.recordDialogue(tick, "npc-" + before.target, before.name, before.prompt);
        recorder.recordDialogue(tick, p.id, p.name, before.replies[choice], choice);
        recorder.recordEvent(tick, "promise", { id: p.id, act: before.act, trust: p.sim.inspect().trust });
      }
      if (shared) {
        for (const member of players) {
          member.score = p.score;
          member.result = players[0].result;
        }
        if (before.step !== shared.inspect().step) {
          const next = active()[0];
          next.steps = 0;
          next.input = {};
          next.drive = driver(config, shared, next.persona);
        }
      }
      if (p.result)
        for (const member of shared ? players : [p])
          recorder.recordEvent(tick, "finish", {
            id: member.id,
            score: p.score,
            success: !before || p.sim.inspect().step === 6,
          });
    }
    if (tick % 30 === 0 || finished()) frame();
  }
  async function decide() {
    if (shared && voiced !== shared.inspect().step) {
      const state = shared.inspect(),
        npc = speaker(state);
      if (npc.agent) {
        const start = performance.now();
        const response = await npc.agent(
          structuredClone({
            gameId,
            seed,
            difficulty,
            tick,
            role: "npc",
            participantId: npc.id,
            players: snapshot(),
            state,
            status: shared.status(),
          }),
          structuredClone(npc.persona),
        );
        npcLine = {
          text: typeof response?.dialogue === "string" ? response.dialogue.trim() : "",
          latencyMs: Math.round(performance.now() - start),
        };
      }
    }
    await Promise.all(
      active()
        .filter((p) => p.agent && p.steps % 30 === 0)
        .map(async (p) => {
          const start = performance.now();
          const observation = {
            gameId,
            seed,
            difficulty,
            tick,
            role: "player",
            npcDialogue: npcLine?.text,
            participantId: p.id,
            players: snapshot(),
            state: p.sim.inspect(),
            status: p.sim.status(),
          };
          p.move = await p.agent(structuredClone(observation), structuredClone(p.persona));
          p.latency = Math.round(performance.now() - start);
        }),
    );
  }
  function finalize() {
    if (tick % 30 && !finished()) frame();
    const session = recorder.finalize({ outcome: finished() ? "finished" : "step-limit", scores: scores() });
    session.botFeedback = session.participants.filter((p) => p.personality).map((p) => generateBotFeedback(session, p));
    return session;
  }
  return { step, decide, finished, snapshot, finalize, external: players.some((p) => p.agent) };
}

export async function runBotArenaMatch(options) {
  const { maxSteps = MAX_TICKS, humanInput } = options;
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > MAX_TICKS) throw new RangeError("Invalid step limit");
  const arena = createArena(options);
  for (let i = 0; i < maxSteps && !arena.finished(); i++) {
    if (arena.external) await arena.decide();
    arena.step(humanInput?.(i, arena.snapshot()));
  }
  return arena.finalize();
}
