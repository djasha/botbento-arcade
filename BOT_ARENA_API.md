# Bot Arena and session replay

Use Node 22.14+ or the Arcade build. All built-in pilots, art and playback run locally. In the gallery choose Bot Arena beside How to play. In the player use the sliders beside Help. Choose one to three rivals, or watch two or three. Use Replay after a finish to inspect or save your session.

```js
import { runBotArenaMatch, BOT_PERSONALITIES, ENVIRONMENTS, CHARACTER_ARCHETYPES } from "./src/bot-arena.js";
import { createSessionPlayback, summarizeSessionRecording } from "./src/session-recorder.js";

const session = await runBotArenaMatch({
  gameId:"sunspire", difficulty:"standard", seed:721, mode:"story-roleplay",
  environment:"mistwood-harbor", character:"scout",
  bots:["guardian","trailblazer",{id:"scribe",name:"Lark",personality:"scholar"}]
});
console.log(summarizeSessionRecording(session).ranks);
const viewer = createSessionPlayback(session);
console.log(viewer.seek(120),viewer.step());
```

- Every catalogue game, from the eight racers to Sunspire, support bot-vs-bot (2–4 independent simulations) and human-vs-bots (up to three rivals). Supply humanInput(zeroBasedTick, standings) returning digital controls, or call createArena(options).step(input) once per 60 Hz tick in a live host. The human session remains playable with zero rivals. The browser records only the local controls in network rooms.
- Sunspire story-roleplay rotates the lead after each promise in one shared world. Players share the outcome and score. The next bot voices each NPC. An external controller receives role "npc" once per encounter and can return {dialogue:"..."}. The lead receives role "player" and the supplied npcDialogue. NPC dialogue reflects prior decisions. Environment and character are cosmetic. The first three environment presets apply to Sunspire.
- A bot object can supply async decide(observation, persona), or controller.decide. A top-level externalAgent function or object with decide drives all bots without an override. Each receives a detached observation with gameId, difficulty, seed, tick, participantId, players, state and status. Return {x,y,action,alt} with digital axes. The action is held for 30 ticks. Release a button before pressing again. With createArena, await decide() before step() for external players. Errors propagate. The host owns authorization, provider limits, timeouts and any inference costs. No provider calls are included. maxSteps defaults to 14,400. External decisions and measured latency can vary. Replaying uses recorded actions and never calls an agent.
- generateBotFeedback(session,participant) reports score rank, cadence, responses and completion. Pacing is the percent of non-neutral decisions. Control notes are simulation metrics. No pixels or microphone data are collected.

## Session v1

createSessionRecorder({gameId,mode,seed,difficulty,environment,participants}) accepts public participants with unique short id and name. Call recordInput(tick,id,input), recordDecision(tick,id,decision), recordDialogue(tick,id,name,text,choiceId), recordEvent(tick,type,detail) and recordKeyframe(tick,{scores,players}) in nondecreasing order. Tick zero is the initial frame. Input on tick one advances the first step. finalize({outcome,scores,botFeedback}) returns a portable JSON object. Scores are keyed by participant id. Use public game data only. The recorder drops private fields and redacts recognizable links and credentials. Never put private information in free text.

validateSessionRecording checks format and ordering. summarizeSessionRecording returns ranks, winners, score curves, dialogue, per-player mean latency and distinct-action fraction, duration in ticks and anomalies. Playback seek(tick) returns the latest keyframe, cumulative dialogue and events traversed since the previous position (from the start on rewind). step() advances one tick. The shell re-simulates inputs for visual inspection. Only the original compact human replay goes to score verification. Session JSON is local and never a leaderboard proof.
