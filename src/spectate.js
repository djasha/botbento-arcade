import "./play.css";
import "./spectate.css";
import { chatShare } from "./invite.js";
import { companion, practice } from "./practice.js";
import { points, pretty, seed } from "./catalog.js";
import { app, icon, iconBtn, reduced, toast, $ } from "./ui.js";
import { createStage, loadGame } from "./scene.js";
import { arcadeService } from "./online.js";
import { backLink } from "./back.js";
import { choose, createFeed, createPlayback, parse, status, watchUrl } from "./watch-playback.js";
import { createPvpSpectator } from "./games/ironveil/pvp.js";
import { mountFightHud } from "./games/ironveil/hud.js";

const RETRIES = 5;

// Read-only: this view never sends, stores, plays sound or submits a score.
export async function watch(edition, watchKey) {
  const { game: g, difficulty, accent } = edition;
  document.title = "Watching " + g.title + " · BotBento Arcade";
  document.body.className = "game watch";
  app.innerHTML = `
    <div class="stage" data-mode="loading">
      <img class="poster" src="${g.cover}" alt="">
      <canvas id="world" aria-label="Live view of ${g.title}"></canvas>
      <div class="watch-top">
        <a class="round" id="leave" href="./games/${g.id}" aria-label="Back">${icon("back")}</a>
        <div class="watch-name"><b>${g.title}</b><small><span id="watch-badge">Connecting</span> · ${pretty(difficulty)}<span id="watch-count"></span></small></div>
        <div id="watch-stats" hidden>
          <div><small>Score</small><b></b></div>
          <div><small>${g.primaryLabel}</small><b></b></div>
          <div><small>${g.secondaryLabel}</small><b></b></div>
        </div>
        ${iconBtn("wide", "Full screen", "watch-full")}
      </div>
      <div id="watch-card" role="status" aria-live="polite"><b></b><p></p><button type="button" class="button bright" hidden>Retry</button></div>
      <div class="watch-bottom"><div id="watch-players" role="group" aria-label="Choose a player"></div><div id="watch-progress" hidden><i></i></div></div>
    </div>`;

  backLink($("#leave"));
  const root = $(".stage"), canvas = $("#world"), card = $("#watch-card"), stats = $("#watch-stats");
  const fightHud = g.id === "ironveil" ? mountFightHud(root) : null;
  if (g.id === "ironveil") root.dataset.fighter = "1";
  const badge = $("#watch-badge"), count = $("#watch-count"), players = $("#watch-players"), progress = $("#watch-progress");
  const retryButton = card.querySelector("button"), values = stats.querySelectorAll("b");
  const feed = createFeed(g.id, difficulty);
  const service = arcadeService(location.origin, import.meta.env.VITE_ARCADE_SERVICE);
  const url = watchUrl(service, g.id, difficulty, watchKey);
  const listener = new AbortController();
  const { signal } = listener;
  const chat = chatShare(window, signal);
  if (chat) $(".watch-top a").style.visibility="hidden";
  let socket, timer, ticker, frameId = 0, last = 0, disposed = false;
  let link = "connecting", attempts = 0, started = false, startedAt = null;
  let roster = [], host = null, picked = null, current = null, since = performance.now();
  let bot;
  let mod, game, stage, playback, phase = "empty", phaseOf = null, shown = "";
  let pvpMode = false, pvpPlay = null, pvpAt = 0, pvpResult = null, pvpQueued = [];
  let pvpPicks = ["kaelen", "nadia"], pvpStage = "lantern-courtyard";

  function initPvpView() {
    if (!mod || !stage || pvpPlay) return;
    game?.dispose?.();
    stage.clear();
    game = mod.createGame({
      ...stage, seed,
      options: { difficulty, accent, mode: "pvp", localSlot: 0, character: pvpPicks[0], opponent: pvpPicks[1], environment: pvpStage },
      reducedMotion: reduced,
      finish: () => pvpPlay?.end(),
      sound() {},
    });
    pvpPlay = createPvpSpectator(game, () => performance.now());
    game.reset();
    for (const q of pvpQueued) {
      if (q.type === "pvp") pvpPlay.push(q.number - 1, q.tick, q.frames);
      else if (q.type === "pvpSync") pvpPlay.loadRuns(q.number - 1, q.runs);
    }
    pvpQueued = [];
  }

  const set = (element, value) => { if (element.textContent !== value) element.textContent = value; };

  function disconnect() {
    clearTimeout(timer);
    if (!socket) return;
    socket.onmessage = socket.onclose = null;
    try { socket.close(1000); } catch {}
    socket = null;
  }
  function interrupted(reason = "") {
    disconnect();
    if (/expired/i.test(reason)) link = "expired";
    else if (++attempts > RETRIES) link = "failed";
    else {
      link = "retrying";
      timer = setTimeout(connect, Math.min(8000, 500 * 2 ** attempts));
    }
    refresh();
  }
  function connect() {
    if (disposed) return;
    disconnect();
    if (link !== "retrying") link = "connecting";
    try { socket = new WebSocket(url); }
    catch { link = "failed"; refresh(); return; }
    socket.onmessage = event => receive(event.data);
    socket.onclose = event => interrupted(event.reason);
    refresh();
  }
  function restart() {
    feed.clear();
    bot = undefined;
    picked = current = phaseOf = null;
    pvpMode = false;
    pvpPlay = null;
    pvpAt = 0;
    pvpResult = null;
    pvpQueued = [];
  }
  function receive(raw) {
    const m = parse(raw);
    if (!m) return;
    link = "open";
    attempts = 0;
    if (m.type === "watching") {
      if (!m.started && started) { restart(); startedAt = null; }
      started = m.started;
    } else if (m.type === "roster") {
      ({ players: roster, host } = m);
      if (m.practice) roster.push(companion);
      else if (picked === companion) picked = null;
      if (pvpMode && pvpPlay) {
        if (!roster.includes(1)) pvpPlay.markLeft(0);
        if (!roster.includes(2)) pvpPlay.markLeft(1);
      }
      set(count, m.watchers ? " · " + m.watchers + " watching" : "");
    } else if (m.type === "start") {
      if (startedAt !== null && startedAt !== m.start) restart();
      startedAt = m.start;
      started = true;
      since = performance.now();
      if (m.pvp === true && g.id === "ironveil") {
        pvpMode = true;
        if (Array.isArray(m.picks) && m.picks.length === 2) pvpPicks = m.picks;
        if (typeof m.stage === "string") pvpStage = m.stage;
        initPvpView();
      } else if (m.practice === true && Number.isFinite(m.now) && !bot) {
        bot = practice(g.id, difficulty, since + m.start - m.now);
      }
    } else if (m.type === "pvp") {
      if (g.id === "ironveil") {
        pvpMode = true;
        started = true;
        pvpAt = performance.now();
        if (pvpPlay) pvpPlay.push(m.number - 1, m.tick, m.frames);
        else { initPvpView(); if (pvpPlay) pvpPlay.push(m.number - 1, m.tick, m.frames); else pvpQueued.push(m); }
      }
    } else if (m.type === "pvpSync") {
      if (g.id === "ironveil") {
        pvpMode = true;
        started = true;
        pvpAt = performance.now();
        if (pvpPlay) pvpPlay.loadRuns(m.number - 1, m.runs);
        else { initPvpView(); if (pvpPlay) pvpPlay.loadRuns(m.number - 1, m.runs); else pvpQueued.push(m); }
      }
    } else if (m.type === "view") {
      if (feed.view(m.number, m.run, performance.now()) !== "invalid") started = true;
    } else if (m.type === "finish") {
      feed.finish(m.number, m.score);
      if (pvpMode) pvpResult = { score: m.score, winner: m.winner === 1 || m.winner === 2 ? m.winner : m.number };
    } else feed.unranked(m.number);
    refresh();
  }

  function seats() {
    if (pvpMode) {
      const next = "pvp|" + roster.join();
      if (next === shown) return;
      shown = next;
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "Live 1v1 · P1 vs P2";
      b.setAttribute("aria-pressed", "true");
      players.replaceChildren(b);
      return;
    }
    const all = [...new Set([...roster, ...feed.runs.keys()])].sort((a,b) =>
      (a === companion ? 5 : a) - (b === companion ? 5 : b));
    const next = all.join() + "|" + host + "|" + current;
    if (next === shown) return;
    shown = next;
    const focused = document.activeElement?.dataset?.player;
    players.replaceChildren(...all.map(n => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.player = n;
      b.textContent = n === companion ? "Bento · Bot" : "P" + n + (n === host ? " · Host" : "");
      b.setAttribute("aria-pressed", n === current);
      b.onclick = () => { picked = n; since = performance.now(); refresh(); };
      return b;
    }));
    if (focused) players.querySelector('[data-player="' + focused + '"]')?.focus();
  }
  // Text and controls. The 3D world is driven by frame().
  function refresh() {
    if (disposed) return;
    current = choose({ picked, current, roster, host, feed });
    seats();
    const entry = pvpMode ? null : feed.runs.get(current);
    const result = pvpMode ? pvpResult : feed.results.get(current);
    const view = status({
      link, started,
      number: pvpMode ? (pvpResult?.winner ?? 1) : current,
      result,
      practice: !pvpMode && current === companion,
      phase: pvpMode ? phase : (current === phaseOf ? phase : "buffering"), // Not yet rendered.
      quiet: performance.now() - Math.max(since, pvpMode ? pvpAt : (entry?.at ?? 0)),
    });
    if (!game && !["expired", "failed", "retrying"].includes(view.id)) {
      set(card.querySelector("b"), "Loading " + g.title + "…");
      return;
    }
    root.dataset.watch = view.id;
    set(badge, view.badge);
    card.hidden = view.id === "live";
    set(card.querySelector("b"), view.title);
    set(card.querySelector("p"), view.detail);
    retryButton.hidden = !view.retry;
    const live = !!game && (pvpMode ? Boolean(pvpPlay && pvpPlay.tick > 0) : (!!entry && playback.tick > 0));
    stats.hidden = progress.hidden = !live;
    fightHud?.update(game?.fightHud?.(), live);
    if (live) {
      const now = game.status();
      set(values[0], points(view.id === "finished" && result ? result.score : now.score));
      set(values[1], String(now.primary));
      set(values[2], String(now.secondary));
      progress.firstChild.style.transform = "scaleX(" + Math.max(0, Math.min(1, now.progress)) + ")";
    }
    schedule();
  }

  function schedule() {
    if (!frameId && game && !disposed && !document.hidden && !chat?.hidden) frameId = requestAnimationFrame(frame);
  }
  function frame(now) {
    frameId = 0;
    if (disposed || document.hidden || chat?.hidden) return;
    const active = phase === "playing" || phase === "catching";
    if (!active && last && now - last < 1000 / 25) { schedule(); return; }
    const dt = last ? Math.min(.1, (now - last) / 1000) : 0;
    last = now;
    const before = phase;
    if (pvpMode) {
      if (!pvpPlay) initPvpView();
      phase = pvpPlay ? pvpPlay.advance(dt, Boolean(pvpResult)) : "empty";
    } else {
      current = choose({ picked, current, roster, host, feed });
      if (current === companion && bot && link === "open") bot.follow(feed,now);
      phaseOf = current;
      phase = playback.advance(feed.runs.get(current), dt, feed.results.has(current));
    }
    const moving = phase === "playing" || phase === "catching";
    const curTick = pvpMode ? (pvpPlay?.tick ?? 0) : playback.tick;
    const mode = moving ? "play" : phase === "ended" || phase === "drained" ? "ended" : curTick ? "paused" : "ready";
    root.dataset.mode = mode;
    if (moving) stage.adapt(dt);
    game.render(Math.min(.067, dt), mode, moving ? (pvpMode ? pvpPlay.alpha : playback.alpha) : 1);
    stage.draw();
    if (moving || phase !== before) refresh();
    // Still frames are enough once nothing can move. A message wakes the loop.
    const done = pvpMode ? Boolean(pvpResult) : feed.results.has(current);
    if (moving || (!reduced || !pvpMode && current === companion && bot && link === "open") &&
        !done && link !== "expired" && link !== "failed") schedule();
  }

  function stop() {
    if (disposed) return;
    disposed = true;
    disconnect();
    listener.abort();
    clearInterval(ticker);
    cancelAnimationFrame(frameId);
    observer.disconnect();
    fightHud?.destroy();
    game?.dispose?.();
    stage?.dispose();
  }
  function unavailable(title, detail) {
    stop();
    root.dataset.mode = root.dataset.watch = "unavailable";
    stats.hidden = progress.hidden = true;
    set(badge, "Unavailable");
    set(card.querySelector("b"), title);
    set(card.querySelector("p"), detail);
    card.hidden = false;
    retryButton.hidden = false;
    retryButton.onclick = () => location.reload();
  }
  const observer = new ResizeObserver(() => {
    if (!game || disposed) return;
    stage.resize();
    game.render(0, root.dataset.mode);
    stage.draw();
  });

  const full = $("#watch-full");
  if (chat || !document.fullscreenEnabled) full.hidden = true;
  else {
    full.onclick = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch { toast("Fullscreen is unavailable in this view."); }
    };
    document.addEventListener("fullscreenchange", () => {
      full.title = document.fullscreenElement ? "Exit full screen" : "Full screen";
      full.setAttribute("aria-label", full.title);
    }, { signal });
  }
  if (!url) { unavailable("Watching is unavailable", "This copy of the arcade has no live service for this link."); return stop; }

  retryButton.onclick = () => { attempts = 0; since = performance.now(); link = "connecting"; connect(); };
  function visibility() {
    if (document.hidden || chat?.hidden) { cancelAnimationFrame(frameId); frameId = 0; return; }
    last = 0;
    since = performance.now();
    if (link === "retrying" || link === "failed") retryButton.onclick();
    else refresh();
  }
  chat?.onVisibility(visibility);
  document.addEventListener("visibilitychange", visibility, {signal});
  window.addEventListener("pagehide", e => { if (!e.persisted) stop(); }, { signal });
  window.addEventListener("hashchange", () => { stop(); location.reload(); }, { signal });
  canvas.addEventListener("webglcontextlost", e => {
    e.preventDefault();
    unavailable("3D is unavailable", "Reload in a browser with WebGL 2 and hardware acceleration.");
  }, { signal });
  ticker = setInterval(refresh, 500); // Notices a silent feed while nothing renders.
  connect();

  try {
    const quality = matchMedia("(pointer: coarse), (max-width: 760px)").matches ? "low" : "high";
    mod = await loadGame(g.id);
    if (disposed) return stop;
    stage = createStage(canvas, quality);
    game = mod.createGame({ ...stage, seed, options: { difficulty, accent }, reducedMotion: reduced, finish: () => playback.end(), sound() {} });
    playback = createPlayback(game, () => performance.now());
    if (pvpMode) initPvpView();
    game.reset();
    root.dataset.mode = "ready";
    game.render(0, "ready");
    stage.draw();
    observer.observe(canvas);
    refresh();
  } catch (error) {
    console.error(error);
    unavailable("3D is unavailable", "Reload in a browser with WebGL 2 and hardware acceleration.");
  }
  return stop;
}
