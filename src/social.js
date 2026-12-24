import { points, playLink, pretty } from "./catalog.js";
import { modal, $, sheet, copy, share, action, toast } from "./ui.js";
import { randomId, standings } from "./online.js";
import { viewerLink, viewStream, entryMode } from "./invite.js";
import { practice, practiceResult } from "./practice.js";
import { createDuelLockstep } from "./games/ironveil/pvp.js";
import { DUEL_STAGES, FIGHTERS } from "./games/ironveil/roster.js";

function label({ game, difficulty }) {
  return game.title + " · " + pretty(difficulty);
}

export function leaderboard(edition, online, best) {
  const intro = best
    ? "Post your best run to share a random nickname and your score. The server replays your controls to verify it. Remove it here on this device."
    : "Finish a run to post your score under a random nickname. Each difficulty has its own top 50.";
  modal("Leaderboard", `
    <p>${intro}</p>
    <div class="actions" id="board-actions">
      <button id="post" class="button bright" ${best ? "" : "hidden"}>Post best · ${points(best?.score || 0)}</button>
      <button id="remove-score" class="button glass" hidden>Remove my score</button>
      <button id="refresh-board" class="button text">Refresh</button>
    </div>
    <div class="board-message" role="status"></div>
    <ol id="leaders" aria-label="High scores"></ol>`,label(edition));
  const post = $("#post"), remove = $("#remove-score"), refresh = $("#refresh-board");
  const list = $("#leaders"), status = $(".board-message");
  async function update(task) {
    if (post.disabled) return;
    post.disabled = remove.disabled = refresh.disabled = true;
    status.textContent = task==="submit" ? "Checking your replay…" : task==="remove" ? "Removing score…" : "Fetching scores…";
    try {
      const result = await online[task](best?.log);
      if (!list.isConnected) return;
      const name = online.name();
      list.replaceChildren();
      for (const row of result.rows) {
        const item = document.createElement("li");
        const rank = document.createElement("span");
        const who = document.createElement("span");
        const count = document.createElement("b");
        rank.textContent = String(row.rank).padStart(2,"0");
        who.textContent = row.name;
        count.textContent = points(row.score);
        if (name === row.name) {
          who.textContent += " · You";
          item.classList.add("mine");
        }
        item.append(rank,who,count);
        list.append(item);
      }
      const own = result.rows.find(row=>row.name===name);
      status.textContent = result.removed ? "Score removed. Your local best is safe." :
        own ? "You’re #" + own.rank + " as " + name + "." :
        result.name ? "Run verified. Beat the 50th score to join the board." :
        result.rows.length ? "Top " + result.rows.length + " · Ranked by points" :
        "Be the first to set a score.";
      post.hidden = !best || (own?.score ?? 0) >= best.score;
    } catch (e) { status.textContent = e.message; }
    finally {
      post.disabled = remove.disabled = refresh.disabled = false;
      remove.hidden = !online.canRemove();
    }
  }
  post.onclick = () => update("submit");
  refresh.onclick = () => update("read");
  remove.onclick = () => update("remove");
  update("read");
}

export function lobby(edition, online, invite, onStart, unlock, chat, initialPick = null, party = null) {
  const token = invite || randomId();
  const url = new URL(playLink(edition.game, {...edition,target:0}), document.baseURI);
  url.hash = "race=" + token;
  const isDuel = edition.game.id === "ironveil";
  let socket, timer, started = false, inactive = false, leave, watchUrl, inChat = false;
  let connected = false;
  if (party) party.signal.addEventListener("abort",stop,{once:true});
  let canPractice = false, withBento = false, companion, scoreTimer;
  let number, host, joined = [], countdown = 0, lastSent = 0, progress = 0;
  let pvp = false, lockstep = null, pvpWinner = 0;
  let lobbyPicks = {}, lobbyStage = initialPick?.stage || "lantern-courtyard";
  let startPicks = ["kaelen", "nadia"], startStage = lobbyStage;
  const results = new Map();
  function stop() {
    inactive = true;
    clearTimeout(timer);
    clearTimeout(scoreTimer);
    leave?.();
    try { socket?.close(1000); } catch {}
  }
  const introText = isDuel
    ? "2 players fight live head-to-head in the same arena; 3–4 players race scores. A watch link only shows the match."
    : "Invite up to three friends to race. A watch link only shows the game.";
  const duelLobbyUi = isDuel ? `
    <div class="lobby-pick" id="lobby-duel-pick">
      <div class="duel-pick-row"><span class="duel-pick-label">Fighter</span>${FIGHTERS.map(f => `<button type="button" class="duel-chip" data-pick-fighter="${f.id}" aria-pressed="false"><i style="background:${f.accent}"></i>${f.name.split(" · ")[0]}</button>`).join("")}</div>
      <div class="duel-pick-row" id="lobby-stage-row"><span class="duel-pick-label">Arena</span>${DUEL_STAGES.map(s => `<button type="button" class="duel-chip" data-pick-stage="${s.id}" aria-pressed="false">${s.name}</button>`).join("")}</div>
    </div>` : "";
  modal(isDuel ? "Duel together" : "Race together", `
    <p>${introText}</p>
    <div class="race-seats" aria-label="Players"></div>
    ${duelLobbyUi}
    <div id="practice-row" hidden>
      <img src="./favicon.svg" width="32" height="32" alt="">
      <span><b>Bento</b><small>Practice bot · no public score</small></span>
      <button id="practice" type="button" aria-label="Add Bento" aria-pressed="false">Add</button>
    </div>
    <div id="room-status" role="status">Connecting…</div>
    <div class="actions" id="room-actions">
      <button class="button bright" id="start-race" hidden>Start race</button>
      <button class="button bright" id="invite" disabled>${action("share","Invite players")}</button>
      <button class="button glass" id="watch-link" disabled>Share watch link</button>
      <button class="button text" id="copy-invite" disabled>Copy race link</button>
    </div>
    <p class="fine">Anyone with the race link can join before the start. Up to 8 viewers can follow your run. Rooms close after 10 minutes. Posting a score is optional.</p>`, label(edition), () => {
    leave?.();
    if (!started) { stop(); if (party && !party.signal.aborted) party.back(); }
  });
  const status = $("#room-status"), seats = $(".race-seats"), start = $("#start-race");
  const send = $("#invite"), copyButton = $("#copy-invite"), actions = $("#room-actions");
  copyButton.onclick = () => copy(url.href,"Invite link copied");
  const watchButton = $("#watch-link");
  const botButton = $("#practice"), botRow = $("#practice-row");
  const shareInvite = (mode, link) => {
    const token = entryMode(new URL(link).hash).key;
    if (inChat && chat?.draft(mode, token)) return;
    return share(link,edition.game.title, mode === "race" ? "Race with me!" : "Watch my race live");
  };
  leave = chat?.listen(ready => {
    inChat = ready;
    send.innerHTML = action("share", ready ? "Invite in chat" : "Invite players");
    watchButton.textContent = ready ? "Watch link in chat" : "Share watch link";
  });
  send.onclick = () => shareInvite("race", url.href);
  watchButton.onclick = () => { if (watchUrl) shareInvite("watch", watchUrl); };
  viewerLink(url.href).then(href => {
    watchUrl = href;
    if (connected && !inactive && !started) watchButton.disabled = stream.count >= 8;
  }).catch(() => { watchButton.hidden = true; });
  if (party) {
    actions.hidden = true;
    botRow.hidden = true;
    sheet.classList.add("party-race");
    sheet.addEventListener("close",()=>sheet.classList.remove("party-race"),{once:true});
  }
  const emit = message => {
    if (inactive || socket.readyState !== 1) return;
    if (message.type === "view" && socket.bufferedAmount > 65536) return;
    socket.send(JSON.stringify(message));
  };
  const stream = viewStream(emit);
  botButton.onclick = () => {
    if (!canPractice || number !== host || started || countdown || inactive) return;
    emit({ type:"practice", enabled:!withBento });
  };
  start.onclick = () => {
    unlock();
    start.disabled = true;
    emit({ type:"start" });
  };
  const race = {
    stop,
    get disconnected() { return inactive; },
    get pvp() { return pvp; },
    get slot() { return number === 2 ? 1 : 0; },
    get lockstep() { return lockstep; },
    get picks() { return startPicks; },
    get stage() { return startStage; },
    canWatch() { return Boolean(watchUrl && !inactive && stream.count < 8); },
    inviteViewer() { if (this.canWatch()) return shareInvite("watch", watchUrl); },
    send(state, log) {
      const now = performance.now();
      if (now - lastSent < 400 || inactive) return;
      lastSent = now;
      progress = Math.max(progress,Math.round(1000 * Math.max(0, Math.min(1, state.progress || 0))));
      if (pvp) {
        emit({type:"tick",score:Math.floor(state.score),progress});
        return;
      }
      emit({type:"tick",score:Math.floor(state.score),progress});
      stream.update(log);
    },
    finishPvp(res) {
      lockstep?.flush();
      const score = Math.max(0, Math.floor(res?.score || 0));
      const winner = res?.winner === 1 ? 2 : 1;
      pvpWinner = winner;
      results.set(number, { score, done: true });
      emit({ type: "pvpFinish", score, winner });
    },
    finish(run) {
      stream.finish(run);
      if (companion) {
        // Once the player stops rendering, keep the comparison up to date.
        const check = () => {
          if (inactive) return;
          if (!document.hidden && !chat?.hidden) {
            refresh();
            if (companion.advance(performance.now()).finished) { refresh(); return; }
          }
          scoreTimer = setTimeout(check, 500);
        };
        scoreTimer = setTimeout(check, 500);
      }
    },
    line() {
      if (inactive) return "Room closed · Playing locally";
      if (pvp) {
        const opp = number === 1 ? 2 : 1;
        const statusText = lockstep?.remoteLeft ? "P" + opp + " left (AI took over)" : lockstep?.stalled ? "Syncing P" + opp + "…" : "Live 1v1 vs P" + opp;
        return "You · P" + number + "    " + statusText + (stream.count ? "  ·  " + stream.count + " watching" : "");
      }
      const others = joined.filter(n=>n!==number).map(n=>{
        const r = results.get(n);
        return "P"+n+"  "+(r?.invalid ? "Unranked" : r ? points(r.score)+(r.done?" ✓":"") : "…");
      });
      if (companion) {
        const bot = companion.advance(performance.now());
        others.push("Bento  " + points(bot.score) + (bot.finished ? " ✓" : ""));
      }
      return "You · P"+number+"    "+(others.join("    ") || (stream.count ? "" : "Others left"))+(stream.count?"  ·  "+stream.count+" watching":"");
    },
    outcome() {
      if (inactive) return "Room closed";
      if (pvp) {
        const winText = pvpWinner === number ? "You won the 1v1 duel" : pvpWinner ? "P" + pvpWinner + " won the 1v1 duel" : "1v1 duel finished";
        return winText + (lockstep?.remoteLeft ? " (opponent left)" : "");
      }
      const standingsText = standings(results,joined,number);
      return companion ? standingsText+" · "+practiceResult(results.get(number),companion.advance(performance.now())) : standingsText;
    }
  };
  const refresh = () => {
    const score = $("#race-summary");
    if (started && score) score.textContent = race.outcome();
  };
  if (isDuel) {
    for (const btn of sheet.querySelectorAll("[data-pick-fighter]")) {
      btn.onclick = () => {
        if (started || countdown || inactive || !connected) return;
        emit({ type: "pick", fighter: btn.dataset.pickFighter });
      };
    }
    for (const btn of sheet.querySelectorAll("[data-pick-stage]")) {
      btn.onclick = () => {
        if (started || countdown || inactive || !connected || number !== host) return;
        emit({ type: "pick", stage: btn.dataset.pickStage });
      };
    }
  }
  function roster() {
    seats.replaceChildren();
    for (let i=1;i<=4;i++) {
      const seat = document.createElement("span");
      const inside = joined.includes(i);
      const picked = isDuel && inside && lobbyPicks[i] ? " · " + lobbyPicks[i][0].toUpperCase() + lobbyPicks[i].slice(1) : "";
      seat.textContent = inside ? (i===number ? "You" : "P"+i) + (i===host ? " · Host" : "") + picked : "Open";
      if (inside) seat.className = "filled";
      seats.append(seat);
    }
    if (isDuel) {
      const myFighter = lobbyPicks[number];
      for (const btn of sheet.querySelectorAll("[data-pick-fighter]")) {
        btn.setAttribute("aria-pressed", String(btn.dataset.pickFighter === myFighter));
      }
      const stageRow = $("#lobby-stage-row");
      if (stageRow) stageRow.hidden = host !== number;
      for (const btn of sheet.querySelectorAll("[data-pick-stage]")) {
        btn.setAttribute("aria-pressed", String(btn.dataset.pickStage === lobbyStage));
      }
    }
    botRow.hidden = !canPractice || (!withBento && host !== number);
    botButton.disabled = host !== number;
    botButton.textContent = host !== number ? "Racing" : withBento ? "Remove" : "Add";
    botButton.setAttribute("aria-pressed", String(withBento));
    botButton.setAttribute("aria-label", host !== number ? "Bento is racing" : withBento ? "Remove Bento" : "Add Bento");
    if (party) {
      botRow.hidden = true;
      status.textContent = "Joining your party · " + joined.length + " / " + party.size;
      if (number === host && joined.length === party.size && !start.disabled) {
        start.disabled = true;
        emit({type:"start"});
      }
      return;
    }
    const ready = joined.length > 1 || stream.count > 0 || withBento;
    start.hidden = host !== number || !ready;
    start.disabled = false;
    send.classList.toggle("bright", start.hidden);
    send.classList.toggle("glass", !start.hidden);
    const note = !ready ? "Waiting for a player or viewer…" : host === number ?
      "Start when you’re ready." : "Waiting for the host to start.";
    status.textContent = stream.count ? stream.count + " watching · " + note : note;
    watchButton.disabled = !watchUrl || stream.count >= 8;
    send.disabled = copyButton.disabled = joined.length===4;
  }
  function pulse() {
    if (inactive || !sheet.open) return;
    const left = Math.ceil((countdown-performance.now())/1000);
    if (left>0) {
      status.textContent = "Get ready · "+left;
      timer = setTimeout(pulse,100);
    } else {
      started = true;
      sheet.close();
      onStart(race);
    }
  }
  function disconnect() {
    if (inactive) return;
    stop();
    if (!started) {
      if (party) { party.failed(); return; }
      status.textContent = "Can’t join. The race may have started or filled up. Close to play locally or start another room.";
      actions.hidden = true;
    } else {
      chat?.playing(false);
      refresh();
      toast("Room closed. Your local game is still available.");
    }
  }
  try { socket = online.socket(token); }
  catch { disconnect(); return; }
  timer = setTimeout(disconnect,12000);
  if (party) {
    const wait = setTimeout(()=>{ if (!inactive && !started && !countdown) disconnect(); }, 30000);
    party.signal.addEventListener("abort",()=>clearTimeout(wait),{once:true});
  }
  socket.onclose = socket.onerror = disconnect;
  socket.onmessage = event => {
    if (inactive) return;
    let data;
    try { data = JSON.parse(event.data); } catch { return; }
    if (!data || typeof data !== "object") return;
    switch (data.type) {
      case "welcome":
        clearTimeout(timer);
        number = data.number;
        connected = true;
        canPractice = data.practiceAvailable === true;
        if (isDuel && initialPick) {
          emit({ type: "pick", ...(initialPick.fighter ? { fighter: initialPick.fighter } : {}), ...(initialPick.stage ? { stage: initialPick.stage } : {}) });
        }
        break;
      case "sync":
        if (pvp && lockstep) emit({ type: "pvpSync", runs: lockstep.exportRuns() });
        else stream.sync();
        break;
      case "roster":
        if(!Array.isArray(data.players)) return;
        joined = data.players;
        withBento = data.practice === true;
        if (data.picks && typeof data.picks === "object") lobbyPicks = data.picks;
        if (typeof data.stage === "string") lobbyStage = data.stage;
        stream.roster(data.watchers);
        host = data.host;
        if (started && pvp && lockstep && !joined.includes(number === 1 ? 2 : 1)) {
          lockstep.markRemoteLeft();
        }
        if (!countdown && !started) roster();
        refresh();
        break;
      case "start":
        if (countdown || started) break;
        actions.hidden = true;
        botButton.disabled = true;
        pvp = data.pvp === true && edition.game.id === "ironveil";
        if (Array.isArray(data.picks) && data.picks.length === 2) startPicks = data.picks;
        if (typeof data.stage === "string") startStage = data.stage;
        if (pvp) {
          lockstep = createDuelLockstep({ localSlot: number === 2 ? 1 : 0, send: emit });
        }
        countdown = performance.now()+Math.max(0,data.start-data.now);
        if (data.practice === true) companion = practice(edition.game.id,edition.difficulty,countdown);
        pulse();
        break;
      case "pvp":
        if (pvp && lockstep && data.number !== number) {
          lockstep.receiveRemote(data.tick, data.frames);
        }
        break;
      case "tick": case "finish":
        if (data.type === "finish" && (data.winner === 1 || data.winner === 2)) pvpWinner = data.winner;
        if (!results.get(data.number)?.done && !results.get(data.number)?.invalid)
          results.set(data.number,{score:data.score,done:data.type==="finish"});
        if (data.type==="finish") refresh();
        break;
      case "unranked":
        results.set(data.number,{invalid:true});
        refresh();
        break;
      case "invalid":
        results.set(number,{invalid:true});
        refresh();
        break;
    }
  };
}
