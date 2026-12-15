import { $, $$, sheet, modal, toast, copy, action } from "./ui.js";
import { collection, playLink } from "./catalog.js";
import { createStage, loadGame } from "./scene.js";
import { runBotArenaMatch, BOT_PERSONALITIES, CHARACTER_ARCHETYPES, ENVIRONMENTS } from "./bot-arena.js";
import { summarizeSessionRecording, createSessionPlayback } from "./session-recorder.js";
import { randomId } from "./online.js";
import { viewerLink } from "./invite.js";
import { buildChatInviteUrl } from "./studio-bridge.js";
import { esc } from "./releases.js";

const BOT_TASKS = [
  ["play-together", "Play together (co-op / rivals)"],
  ["bot-vs-bot", "Bot vs Bot experiment & feedback"],
  ["story-roleplay", "Story & Roleplay NPCs"],
  ["qa-record", "QA playtest + session recording"],
  ["recreate-edit", "Recreate, remix & edit this game"],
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
  const projectHref = game.project ? `${game.project}?intent=bot-play` : "https://app.botbento.com/projects";
  const account = defaults.account || null;
  const myBots = account?.bots?.() || [];
  let selectedBot = "";
  const buildAppHref = (prompt) => {
    const params = new URLSearchParams({
      project: showcase ? game.id : `arcade-${game.id}`,
      intent: "bot-play",
      title: game.title,
      prompt,
    });
    if (selectedBot) params.set("bot", selectedBot);
    return `https://app.botbento.com/?${params.toString()}`;
  };
  const botRosterHtml = myBots.length
    ? `<div class="bot-roster"><span class="kicker">Your BotBento bots</span><div class="chip-row" id="my-bots">
        <button type="button" class="pill active" data-bot="">Any bot / group</button>
        ${myBots.map((b) => `<button type="button" class="pill" data-bot="${esc(b.name)}">@${esc(b.name)}</button>`).join("")}
      </div></div>`
    : `<p class="fine">${account?.isSignedIn?.() ? "Connected to BotBento — choose a personal bot or group after clicking Send." : `<a class="inline-link" href="${esc(account?.signInHref?.() || "https://app.botbento.com/arcade/connect")}">Sign in with BotBento</a> to pick directly from your bots.`}</p>`;
  modal(
    "Invite BotBento bots",
    `<div class="arena">
      <p>Send <b>${esc(game.title)}</b> straight to any personal bot or group chat so it joins, configures players/NPCs, records the run, or helps you remix it.</p>
      ${botRosterHtml}
      <label>What should your bot do?<select id="bot-task">${BOT_TASKS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></label>
      ${
        showcase
          ? ""
          : `<label>Bot personalities<select id="bot-pair">
        <option value="tactician,trailblazer">Tactician + Trailblazer (competitive)</option>
        <option value="chronicler,guardian,scholar">Chronicler + Guardian + Scholar (story / co-op)</option>
        <option value="trickster,tactician,trailblazer">Trickster + Tactician + Trailblazer (chaos test)</option>
      </select></label>`
      }
      ${story ? `<label>Environment<select id="bot-env">${choices(ENVIRONMENTS.slice(0, 3))}</select></label>` : ""}
      ${showcase ? "" : '<label><input type="checkbox" id="bot-record" checked> Auto-enable Session Recording &amp; Bot Feedback</label>'}
      <details open><summary>Ready-to-send bot message</summary><p id="bot-msg" class="bot-invite-msg"></p></details>
      <div class="actions">
        <a class="button bright" id="send-bot-app" target="_blank" rel="noopener noreferrer" href="#">${action("external", "Send to BotBento")}</a>
        <button class="button soft" id="copy-bot-msg">${action("copy", "Copy bot invite")}</button>
      </div>
      <div class="actions">
        <a class="button text" target="_blank" rel="noopener noreferrer" href="${esc(projectHref)}">Open project blueprint</a>
        <a class="button text" target="_blank" rel="noopener noreferrer" href="https://app.botbento.com/assets">Browse 3D assets</a>
      </div>
    </div>`,
    esc(game.title),
  );
  if (defaults.mode && $("#bot-task")) $("#bot-task").value = defaults.mode;
  const refresh = () => {
    const prompt = buildBotInvitePrompt(game, {
      mode: $("#bot-task").value,
      bots: ($("#bot-pair")?.value || "tactician,trailblazer").split(","),
      environment: $("#bot-env")?.value ?? defaults.environment,
      record: $("#bot-record") ? $("#bot-record").checked : true,
      targetBot: selectedBot,
      roomUrl: defaults.roomUrl,
    });
    $("#bot-msg").textContent = prompt;
    const link = $("#send-bot-app");
    if (link) link.href = buildAppHref(prompt);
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
  const token = randomId();
  const base = document.baseURI || "https://arcade.botbento.com/";
  const joinUrl = new URL(playLink(game), base);
  joinUrl.hash = "join=" + token;
  const canonicalRace = new URL(playLink(game, {}, true), "https://arcade.botbento.com/");
  canonicalRace.hash = "race=" + token;
  const hostUrl = new URL(playLink(game), base);
  hostUrl.hash = "join=" + token;
  let watchHref = "";
  const chatHref = buildChatInviteUrl({
    gameId: game.id,
    title: game.title,
    inviteUrl: canonicalRace.href,
    mode: "race",
  });
  modal(
    "Play together",
    `<div class="arena">
      <p>Start a live 2–4 player room for <b>${esc(game.title)}</b> right from the Arcade. Invite friends, share a read-only watch link (up to 8 viewers), or add a bot.</p>
      <div class="invite-box">
        <span class="kicker">Room invite link</span>
        <code class="invite-url" id="quick-room-url">${esc(canonicalRace.href)}</code>
      </div>
      <div class="actions">
        <a class="button bright" id="enter-room" href="${esc(hostUrl.href)}">${action("play", "Open room now")}</a>
        <button class="button soft" id="copy-room-url">${action("copy", "Copy invite")}</button>
      </div>
      <div class="actions">
        <a class="button soft" id="invite-chat-app" target="_blank" rel="noopener noreferrer" href="${esc(chatHref)}">${action("external", "Invite in BotBento")}</a>
        <button class="button soft" id="copy-watch-url" disabled>${action("share", "Copy watch link")}</button>
        <button class="button text" id="quick-add-bot">${action("users", "Add BotBento bot →")}</button>
      </div>
      <p class="fine">Up to 4 players can join before the host starts the countdown. You can also toggle Bento · Practice bot inside the room lobby. Rooms expire after 10 minutes.</p>
    </div>`,
    esc(game.title) + " · Multiplayer",
  );
  $("#copy-room-url").onclick = () => copy(canonicalRace.href, "Multiplayer invite link copied");
  $("#quick-add-bot").onclick = () => inviteBotModal(game, { account, roomUrl: canonicalRace.href });
  viewerLink(canonicalRace.href)
    .then((href) => {
      watchHref = href;
      const btn = $("#copy-watch-url");
      if (btn) {
        btn.disabled = false;
        btn.onclick = () => copy(watchHref, "Watch link copied");
      }
    })
    .catch(() => {});
  const chatBtn = $("#invite-chat-app");
  if (account?.embedded && chatBtn) {
    chatBtn.onclick = (e) => {
      e.preventDefault();
      if (account.sendHostMessage({ type: "botbento.arcade.draft.v1", mode: "race", token })) {
        toast("Invite drafted in your BotBento chat");
      } else {
        window.open(chatHref, "_blank", "noopener,noreferrer");
      }
    };
  }
}

const choices = (rows, index = 0) =>
  rows
    .map(
      ({ id, name }, i) => '<option value="' + id + '" ' + (index === i ? "selected" : "") + ">" + name + "</option>",
    )
    .join("");
export function arenaPanel(game, difficulty, play) {
  const story = game.id === "sunspire";
  modal(
    "Bot Arena",
    `<div class="arena">
    <p>Local players · No credits used</p>
    ${
      story
        ? `<label>Environment<select id="environment">${choices(ENVIRONMENTS.slice(0, 3))}</select></label>
      <label>Character<select id="character">${choices(CHARACTER_ARCHETYPES)}</select></label>`
        : ""
    }
    <label>Bot players<select id="seats"><option>1</option><option selected>2</option><option>3</option></select></label>
    ${[0, 1, 2].map((i) => `<label class="seat">Bot ${i + 1}<select>${choices(BOT_PERSONALITIES, [5, 1, 3][i])}</select></label>`).join("")}
    <button class="button bright" id="play-bots">Play with bots</button>
    <button class="button soft" id="watch-bots">Watch bot vs bot</button>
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
  const settings = () => ({
    gameId: game.id,
    difficulty,
    bots: seats.slice(0, +count.value).map((el) => el.querySelector("select").value),
    character: $("#character")?.value,
    environment: $("#environment")?.value,
  });
  $("#play-bots").onclick = () => {
    const config = settings();
    sheet.close();
    play(config);
  };
  async function watch(mode) {
    const button = $("#watch-bots");
    button.disabled = true;
    try {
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
  $("#invite-botbento").onclick = () => inviteBotModal(game, settings());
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
      ...stage,
      seed: session.seed,
      options: {
        difficulty: session.difficulty,
        environment: session.environment,
        character: focus.character,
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
