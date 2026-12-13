import { points, playLink, pretty } from "./catalog.js";
import { modal, $, sheet, copy, share, action, toast } from "./ui.js";
import { randomId } from "./online.js";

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

export function lobby(edition, online, invite, onStart, unlock) {
  const token = invite || randomId();
  const url = new URL(playLink(edition.game, {...edition,target:0}), document.baseURI);
  url.hash = "race=" + token;
  let socket, timer, started = false, inactive = false;
  let number, host, joined = [], countdown = 0, lastSent = 0, progress = 0;
  const results = new Map();
  function stop() {
    inactive = true;
    clearTimeout(timer);
    try { socket?.close(1000); } catch {}
  }
  modal("Race together", `
    <p>Up to four players and a pace bot on the same course. Race for points on your own screens. Anyone with the link can join before the start.</p>
    <div class="race-seats" aria-label="Players"></div>
    <div id="room-status" role="status">Connecting…</div>
    <div class="actions" id="room-actions">
      <button class="button bright" id="invite" disabled>${action("share","Invite players")}</button>
      <button class="button glass" id="copy-invite" disabled>Copy link</button>
      <button class="button bright" id="start-race" hidden>Start race</button>
    </div>
    <p class="fine">Rooms close after 10 minutes. The room shares your live score and checks the final run. A public score is always optional.</p>`, label(edition), () => { if (!started) stop(); });
  const status = $("#room-status"), seats = $(".race-seats"), start = $("#start-race");
  const send = $("#invite"), copyButton = $("#copy-invite"), actions = $("#room-actions");
  copyButton.onclick = () => copy(url.href,"Invite link copied");
  send.onclick = () => share(url.href,edition.game.title,"Join my score race!");
  const emit = message => {
    if (!inactive && socket.readyState === 1) socket.send(JSON.stringify(message));
  };
  start.onclick = () => {
    unlock();
    start.disabled = true;
    emit({ type:"start" });
  };
  const race = {
    stop,
    send(state) {
      const now = performance.now();
      if (now - lastSent < 400 || inactive) return;
      lastSent = now;
      progress = Math.max(progress,Math.round(1000 * Math.max(0, Math.min(1, state.progress || 0))));
      emit({type:"tick",score:Math.floor(state.score),progress});
    },
    finish(run) { emit({type:"finish",run}); },
    line() {
      if (inactive) return "Room closed · Playing locally";
      const others = joined.filter(n=>n!==number).map(n=>{
        const r = results.get(n);
        return "P"+n+"  "+(r ? points(r.score)+(r.done?" ✓":"") : "…");
      });
      return "You · P"+number+"    "+(others.join("    ") || "Others left");
    },
    outcome() {
      if (inactive) return "Room closed";
      if (results.get(number)?.invalid) return "This run could not be verified in the room.";
      const done = [...results].filter(([,v])=>v.done).sort((a,b)=>b[1].score-a[1].score);
      const remaining = joined.some(n=>!results.get(n)?.done);
      const rank = done.findIndex(([n])=>n===number);
      const place = rank<0 ? "Verifying your run…" : remaining ? "Waiting for the other finishers…" :
        done.length===1 ? "Run verified" : "You placed #"+(1+done.filter(([,v])=>v.score>done[rank][1].score).length);
      return place + (done.length ? " · "+done.map(([n,row])=>"P"+n+" "+points(row.score)).join(" / ") : "");
    }
  };
  const refresh = () => {
    const score = $("#race-summary");
    if (started && score) score.textContent = race.outcome();
  };
  function roster() {
    seats.replaceChildren();
    for (let i=1;i<=4;i++) {
      const seat = document.createElement("span");
      const inside = joined.includes(i);
      seat.textContent = inside ? (i===number ? "You" : "P"+i) + (i===host ? " · Host" : "") : "Open";
      if (inside) seat.className = "filled";
      seats.append(seat);
    }
    start.hidden = host!==number || joined.length<2;
    start.disabled = false;
    status.textContent = joined.length<2 ? "Waiting for someone to join…" : host===number ?
      "Everyone here? Start when you’re ready." : "The host will start the race.";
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
      status.textContent = "Can’t join. The race may have started or filled up. Close to play locally or start another room.";
      actions.hidden = true;
    } else {
      refresh();
      toast("Room closed. Your local game is still available.");
    }
  }
  try { socket = online.socket(token); }
  catch { disconnect(); return; }
  timer = setTimeout(disconnect,12000);
  socket.onclose = socket.onerror = disconnect;
  socket.onmessage = event => {
    if (inactive) return;
    const data = JSON.parse(event.data);
    switch (data.type) {
      case "welcome": clearTimeout(timer); number = data.number; break;
      case "roster":
        joined = data.players;
        host = data.host;
        if (!countdown && !started) roster();
        refresh();
        break;
      case "start":
        if (countdown || started) break;
        actions.hidden = true;
        countdown = performance.now()+Math.max(0,data.start-data.now);
        pulse();
        break;
      case "tick": case "finish":
        if (!results.get(data.number)?.done)
          results.set(data.number,{score:data.score,done:data.type==="finish"});
        if (data.type==="finish") refresh();
        break;
      case "invalid":
        results.set(number,{invalid:true});
        refresh();
        break;
    }
  };
}
