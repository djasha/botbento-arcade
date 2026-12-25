import { $, $$, sheet, modal, toast, copy, action } from "./ui.js";
import { connectLink } from "./account.js";
import { bindJoinForm, joinForm } from "./coop-code.js";
import { arcadeService, findRoom } from "./online.js";
import { multiplayerLinks } from "./invite.js";
import { buildBotDraftUrl } from "./studio-bridge.js";
import { coopConfig, coopOptions } from "./coop.js";
import { collection, playLink } from "./catalog.js";
import { BOT_PERSONALITIES, CHARACTER_ARCHETYPES, ENVIRONMENTS } from "./arena-profiles.js";
import { summarizeSessionRecording, createSessionPlayback } from "./session-recorder.js";
import { esc } from "./releases.js";
import { FIGHTERS, DUEL_STAGES } from "./games/ironveil/roster.js";

const BOT_TASKS = [
  ["play-together", "Play together"],
  ["bot-vs-bot", "Compare two bots"],
  ["story-roleplay", "Play a character"],
  ["qa-record", "Test the game"],
  ["recreate-edit", "Remix this game"],
];

export function buildBotInvitePrompt(game, opts = {}) {
  const mode = opts.mode || "play-together";
  const bots = (opts.bots?.length ? opts.bots : ["tactician", "trailblazer"]).join(", ");
  const record = opts.record !== false ? "Enable Session Recording and summarize structured Bot Feedback afterward." : "Skip session recording.";
  const gameUrl = game.isShowcase
    ? game.playUrl || "https://arcade.botbento.com/#featured"
    : new URL(playLink(game), "https://arcade.botbento.com/").href;
  const modelUrl = !game.isShowcase && game.model ? new URL(game.model, "https://arcade.botbento.com/").href : "";
  const extra = opts.environment ? ` Environment: ${opts.environment}.` : "";
  const targetBot = opts.targetBot ? `@${opts.targetBot} ` : "";
  const roomNote = opts.roomUrl ? ` Join live room: ${opts.roomUrl}.` : "";
  if (game.isShowcase) {
    const repoNote = game.repository
      ? ` Repo: ${game.repository}${game.repoVisibility === "private" ? " (private)" : ""}.`
      : "";
    return `${targetBot}Collaborate on "${game.title}" (${gameUrl})${repoNote} Mode: "${mode}". Review the latest release changelog (v${game.version || "0.1.0"}), track progress, or help build and test the next milestone.`;
  }
  const goal =
    mode === "recreate-edit"
      ? `${targetBot}Recreate and customize "${game.title}" (${gameUrl})${modelUrl ? ` starting from its MIT 3D model ${modelUrl}` : ""}. Keep a Studio Canvas progress tracker and use search_asset_library for extra environments, characters, and personalities.`
      : `${targetBot}Join "${game.title}" (${gameUrl}) with BotBento Multi-Bot Arena in "${mode}" mode using bot personalities [${bots}].${extra}${roomNote} ${record}`;
  return goal;
}

export function inviteBotModal(game, defaults = {}) {
  const story = game.id === "sunspire";
  const showcase = Boolean(game.isShowcase);
  const account = defaults.account || null;
  const myBots = account?.bots?.() || [];
  let selectedBot = "";
  const botRosterHtml = myBots.length
    ? `<div class="bot-roster"><span class="kicker">Your BotBento bots</span><div class="chip-row" id="my-bots">
        <button type="button" class="pill active" data-bot="">Any bot / group</button>
        ${myBots.map((b) => `<button type="button" class="pill" data-bot="${esc(b.id)}">${esc(b.name)}${myBots.some(other => other.name === b.name && other.id !== b.id) ? " · " + esc(b.id) : ""}</button>`).join("")}
      </div></div>`
    : `<p class="fine">${account?.isSignedIn?.() ? "Connected to BotBento. Choose a conversation there." : `<a id="invite-connect" class="inline-link" href="${esc(account?.signInHref?.() || "https://app.botbento.com/arcade/connect")}">Sign in with BotBento</a> to see your bots.`}</p>`;
  modal(
    "Invite a bot",
    `<div class="arena bot-invite">
      <p>Prepare a message for your bot or group. Review it in BotBento before sending.</p>
      ${botRosterHtml}
      <label>Task<select id="bot-task">${BOT_TASKS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></label>
      ${
        showcase
          ? ""
          : `<label>Play styles<select id="bot-pair">
        <option value="tactician,trailblazer">Competitive duo</option>
        <option value="chronicler,guardian,scholar">Story team</option>
        <option value="trickster,tactician,trailblazer">Chaos team</option>
      </select></label>`
      }
      ${story ? `<label>Environment<select id="bot-env">${choices(ENVIRONMENTS.slice(0, 3))}</select></label>` : ""}
      ${showcase ? "" : '<label class="bot-option"><input type="checkbox" id="bot-record"> Ask for a session recording and feedback</label>'}
      <details><summary>Preview message</summary><p id="bot-msg" class="bot-invite-msg"></p></details>
      <div class="actions">
        <a class="button bright" id="send-bot-app" target="_blank" rel="noopener noreferrer" href="#">${action("external", "Open in BotBento")}</a>
        <button class="button soft" id="copy-bot-msg">${action("copy", "Copy message")}</button>
      </div>

    </div>`,
    esc(game.title),
  );
  connectLink($("#invite-connect"), account, toast);
  if (defaults.mode && $("#bot-task")) $("#bot-task").value = defaults.mode;
  const refresh = () => {
    const options = {
      mode: $("#bot-task").value,
      bots: ($("#bot-pair")?.value || "tactician,trailblazer").split(","),
      environment: $("#bot-env")?.value ?? defaults.environment,
      record: $("#bot-record") ? $("#bot-record").checked : true,
      targetBot: selectedBot,
      roomUrl: defaults.roomUrl,
    };
    const prompt = buildBotInvitePrompt(game, options);
    $("#bot-msg").textContent = prompt;
    const link = $("#send-bot-app");
    if (link) link.href = buildBotDraftUrl(game, options);
    return prompt;
  };
  for (const btn of $$("#my-bots .pill")) {
    btn.onclick = () => {
      selectedBot = btn.dataset.bot || "";
      $$("#my-bots .pill").forEach((el) => el.classList.toggle("active", el === btn));
      refresh();
    };
  }
  for (const id of ["#bot-task", "#bot-pair", "#bot-env", "#bot-record"]) {
    if ($(id)) $(id).onchange = refresh;
  }
  const initialPrompt = refresh();
  $("#copy-bot-msg").onclick = () => copy(refresh() || initialPrompt, "Bot invite message copied — paste it to any bot or group!");
}

export function quickMultiplayerModal(game, { account = null } = {}) {
  const links = multiplayerLinks(game, new URL(playLink(game), document.baseURI));
  const coop = coopConfig(game);
  const localOnly = coop && !coop.onlineLockstep;
  const service = coop?.onlineLockstep && arcadeService(location.origin, import.meta.env.VITE_ARCADE_SERVICE);
  modal(
    "Play together",
    `<div class="arena play-together">
      <p>Invite once and switch games together.</p>
      ${service ? joinForm : ""}
      ${links.servers ? `<p><b>${esc(game.title)}</b> · Share an invite from your private match, or join a public server.</p>` :
        localOnly ? `<p>Play <b>${esc(game.title)}</b> together on one device with controllers or a shared keyboard.</p>` :
        `<p>Host <b>${esc(game.title)}</b> for up to ${coop?.twoOnly ? 2 : 4} players and 8 spectators. Share a player invite or a watch link from the room.</p>`}
      <div class="actions">
        ${localOnly ? "" : `<a class="button bright" id="start-party" href="${esc(new URL(playLink(game),document.baseURI).href)}#party">${action("users","Start a party")}</a>`}
        <a class="button ${localOnly ? "bright" : "glass"}" id="enter-room" href="${esc(localOnly ? playLink(game) : links.room)}">${action("play", localOnly ? "Open game" : links.servers ? "Set up private match" : "Host a room")}</a>
        ${links.servers ? `<a class="button soft" id="browse-servers" href="${esc(links.servers)}">${action("users", "Browse servers")}</a>` : ""}
        <button class="button text" id="quick-add-bot">${action("users", "Invite a BotBento bot")}</button>
      </div>
    </div>`,
  );
  bindJoinForm($(".join-code"), code => findRoom(service, code), room => location.assign(room.href));
  $("#quick-add-bot").onclick = () => inviteBotModal(game, { account });
}

const choices = (rows, index = 0) =>
  rows
    .map(
      ({ id, name }, i) => '<option value="' + id + '" ' + (index === i ? "selected" : "") + ">" + name + "</option>",
    )
    .join("");
export function arenaPanel(game, difficulty, play, account = null) {
  const story = game.id === "sunspire";
  const fighter = game.id === "ironveil";
  modal(
    "Bot Arena",
    `<div class="arena">
    <p>Local players · No credits used</p>
    ${
      story
        ? `<label>Environment<select id="environment">${choices(ENVIRONMENTS.slice(0, 3))}</select></label>
      <label>Character<select id="character">${choices(CHARACTER_ARCHETYPES)}</select></label>`
        : fighter
          ? `<label>Arena<select id="environment">${choices(DUEL_STAGES)}</select></label>
      <label>Player 1 fighter<select id="character">${choices(FIGHTERS, 0)}</select></label>
      <label>Player 2 / Rival fighter<select id="opponent">${choices(FIGHTERS, 1)}</select></label>`
          : ""
    }
    <label>Bot players<select id="seats"><option>1</option><option selected>2</option><option>3</option></select></label>
    ${[0, 1, 2].map((i) => `<label class="seat">Bot ${i + 1}<select>${choices(BOT_PERSONALITIES, [5, 1, 3][i])}</select></label>`).join("")}
    <button class="button bright" id="play-bots">${fighter ? "Play solo vs selected fighter" : "Play with bots"}</button>
    ${fighter ? '<button class="button bright" id="play-local-2p">Local 2P Versus (1 keyboard)</button>' : ""}
    ${fighter ? '<button class="button soft" id="watch-live-bots">Watch Live 3D Bot vs Bot</button>' : ""}
    <button class="button soft" id="watch-bots">${fighter ? "Run Bot Arena simulation" : "Watch bot vs bot"}</button>
    ${story ? '<button class="button soft" id="relay">Story roleplay experiment</button>' : ""}
    <button class="button soft" id="invite-botbento">Invite my BotBento bot →</button>
    <label class="button text">Inspect recording<input hidden type="file" id="import-run" accept=".json"></label>
  </div>`,
    game.title,
  );
  const seats = [...sheet.querySelectorAll(".seat")];
  const count = $("#seats");
  count.onchange = () => {
    seats.forEach((el, i) => (el.hidden = i >= +count.value));
    $("#watch-bots").hidden = +count.value < 2;
    if ($("#relay")) $("#relay").hidden = +count.value < 2;
  };
  count.onchange();
  const settings = (localMode) => ({
    gameId: game.id,
    difficulty,
    bots: seats.slice(0, +count.value).map((el) => el.querySelector("select").value),
    character: $("#character")?.value,
    opponent: $("#opponent")?.value,
    environment: $("#environment")?.value,
    ...(localMode ? { localMode } : {}),
  });
  $("#play-bots").onclick = () => {
    const config = settings();
    sheet.close();
    play(config);
  };
  if ($("#play-local-2p")) {
    $("#play-local-2p").onclick = () => {
      const config = settings("local2p");
      sheet.close();
      play(config);
    };
  }
  if ($("#watch-live-bots")) {
    $("#watch-live-bots").onclick = () => {
      const config = settings("botvbot");
      sheet.close();
      play(config);
    };
  }
  async function watch(mode) {
    const button = $("#watch-bots");
    button.disabled = true;
    try {
      // The home page opens invites from this file. Only a match needs the games and the 3D engine.
      const { runBotArenaMatch } = await import("./bot-arena.js");
      const session = await runBotArenaMatch({ ...settings(), mode });
      if (button.isConnected && sheet.open) await inspectSession(session, true);
    } catch {
      toast("Couldn’t play this match.");
    } finally {
      button.disabled = false;
    }
  }
  $("#watch-bots").onclick = () => watch("bot-vs-bot");
  if ($("#relay")) $("#relay").onclick = () => watch("story-roleplay");
  $("#invite-botbento").onclick = () => inviteBotModal(game, { ...settings(), account });
  $("#import-run").onchange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 32000000) throw Error();
      await inspectSession(JSON.parse(await file.text()));
    } catch {
      toast("Choose a valid Arcade session under 32 MB.");
    }
  };
}

export async function inspectSession(session, autoplay = false) {
  const game = collection.find((g) => g.id === session.gameId);
  if (!game) throw Error("Unknown game");
  const summary = summarizeSessionRecording(session),
    player = createSessionPlayback(session);
  const { createStage, loadGame } = await import("./scene.js");
  const mod = await loadGame(game.id);
  if (autoplay && !sheet.open) return;
  let stage,
    instance,
    raf,
    last = 0,
    tick = 0,
    focus,
    frames;
  let resize;
  const dispose = () => {
    resize?.disconnect();
    cancelAnimationFrame(raf);
    instance?.dispose?.();
    stage?.dispose();
  };
  modal(
    "Session replay",
    `<div class="arena">
    <canvas id="arena-view"></canvas>
    <div class="arena-scrub"><button class="button soft" id="toggle-run">Play</button>
      <input aria-label="Replay tick" id="seek-run" type="range" min="0" max="${summary.duration}" value="0"></div>
    <select id="follow" aria-label="Follow player"></select><output id="timeline"></output>
    <button class="button bright" id="export-run">Export recording (.json)</button>
    <div id="feedback"></div><details><summary>Inspect decisions & dialogue</summary><p id="transcript"></p></details>
  </div>`,
    game.title,
    dispose,
  );
  const follow = $("#follow"),
    slider = $("#seek-run"),
    toggle = $("#toggle-run"),
    canvas = $("#arena-view");
  for (const p of session.participants) follow.add(new Option(p.name, p.id));
  follow.hidden = session.mode === "story-roleplay" || follow.length === 1;
  for (const p of summary.ranks) {
    const f = session.botFeedback.find((f) => f.botId === p.id);
    const card = document.createElement("article");
    card.textContent = "#" + p.rank + "  " + p.name + " · " + p.score + " pts";
    if (f) {
      const notes = document.createElement("p");
      notes.textContent = [
        f.difficultyAssessment,
        "Pacing " + f.pacingScore + "/100",
        f.fairnessNotes,
        f.visualAndControlNotes,
        f.highlights,
        f.detectedIssues,
        f.suggestedImprovements,
      ]
        .filter((x) => x?.length)
        .join(" · ");
      card.append(notes);
    }
    $("#feedback").append(card);
  }
  $("#transcript").textContent = [
    ...summary.ranks.map((p) => {
      const m = summary.decisions[p.id];
      return (
        p.name +
        " · " +
        m.count +
        " decisions · " +
        m.averageLatencyMs.toFixed(1) +
        " ms · " +
        Math.round(100 * m.diversity) +
        "% distinct"
      );
    }),
    ...summary.anomalies,
    ...summary.dialogue.map((e) => e.tick + " · " + e.speakerName + ": " + e.text),
  ].join("\n");
  $("#export-run").onclick = () => {
    const link = document.createElement("a");
    link.download = game.id + "-session.json";
    link.href = URL.createObjectURL(new Blob([JSON.stringify(session)], { type: "application/json" }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  };
  stage = createStage(canvas, "low");
  function show(to) {
    if (to < tick) {
      instance.reset();
      tick = 0;
    }
    for (; tick < to; tick++) if (frames[tick]) instance.update(1 / 60, frames[tick]);
    const state = player.seek(tick);
    instance.render(1 / 60, "play");
    stage.draw();
    slider.value = tick;
    $("#timeline").textContent =
      (tick / 60).toFixed(1) +
      "s · " +
      session.participants.map((p) => p.name + " " + (state.keyframe?.scores?.[p.id] ?? 0)).join(" · ") +
      (state.dialogue.length ? " — " + state.dialogue.at(-1).speakerName + ": " + state.dialogue.at(-1).text : "");
  }
  follow.onchange = () => {
    const at = tick;
    tick = 0;
    focus = session.participants.find((p) => p.id === follow.value);
    frames = [];
    for (const e of session.events)
      if (e.kind === "input" && (session.mode === "story-roleplay" || e.participantId === focus.id))
        frames[e.tick - 1] = e.input;
    instance?.dispose?.();
    stage.clear();
    instance = mod.createGame({
      ...stage, stage,
      seed: session.seed,
      options: {
        difficulty: session.difficulty,
        environment: session.environment,
        character: focus.character,
        ...(game.coop && coopOptions(coopConfig(game), session.picks ?? {character:focus.character,environment:session.environment})),
        accent: BOT_PERSONALITIES.find((p) => p.id === focus.personality)?.accent ?? game.accent,
      },
      sound() {},
      finish() {},
    });
    instance.reset();
    show(at);
  };
  follow.onchange();
  function pause() {
    cancelAnimationFrame(raf);
    last = raf = 0;
    toggle.textContent = "Play";
  }
  function animate(now) {
    if (!last) last = now;
    const n = Math.floor((now - last) * 0.06);
    if (n) {
      show(Math.min(tick + n, player.duration));
      last += n / 0.06;
    }
    if (tick === player.duration) pause();
    else raf = requestAnimationFrame(animate);
  }
  slider.oninput = () => {
    pause();
    show(+slider.value);
  };
  toggle.onclick = () => {
    if (raf) return pause();
    if (tick === player.duration) show(0);
    toggle.textContent = "Pause";
    raf = requestAnimationFrame(animate);
  };
  resize = new ResizeObserver(() => {
    stage.resize();
    show(tick);
  });
  resize.observe(canvas);
  if (autoplay) toggle.click();
}
