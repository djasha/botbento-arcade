import { arenas } from "./games/blockzero/maps/catalog.js";
import { watchKey } from "./watch-key.js";

const key = /^[0-9a-f]{32}$/;
// Game metadata controls where Play together leads. Only a click in the game can host.
const PRIVATE_SETUP = "#private-match";
const SERVER_LIST = "#servers";

export function multiplayerLinks(game, url) {
  const base = new URL(url);
  base.hash = "";
  if (game.matchmaking === "servers") return { room: base.href + PRIVATE_SETUP, servers: base.href + SERVER_LIST };
  return { room: base.href + "#host" };
}

export function serverIntent(hash) {
  if (hash === PRIVATE_SETUP) return { privateSetup: true };
  if (hash === SERVER_LIST) return { privateSetup: false };
  return null;
}

export function entryMode(hash, game) {
  if (game === "blockzero" && /^#watch=bz_(wnam|enam|weur|eeur|apac|me)_[a-f0-9]{32}(?:&|$)/.test(hash)) return { mode: "menu" };
  if (hash === "#solo" || hash === "#host") return { mode: hash.slice(1) };
  const pair = /^#(watch|race|join)=([0-9a-f]{32})$/.exec(hash);
  if (pair) return { mode: pair[1], key: pair[2] };
  return { mode: /^#(?:watch|race|join)(?:=|$)/i.test(hash) ? "invalid" : "menu" };
}

export async function viewerLink(race) {
  const url = new URL(race);
  const entry = entryMode(url.hash);
  if (entry.mode !== "race") throw new TypeError("Expected a player invite");
  url.hash = "watch=" + await watchKey(entry.key);
  return url.href;
}

// Only the app frame that explicitly announces a chat can receive a draft.
// The app resolves the current conversation locally. No room information
// enters the game, and no links are sent until a player presses Share.
const appOrigin = "https://app.botbento.com";
function nativeBridge(win) {
  return win.parent===win && win.location?.origin==="https://arcade.botbento.com" &&
    /\bBotBentoArcade\/1\b/.test(win.navigator?.userAgent || "") &&
    typeof win.ReactNativeWebView?.postMessage==="function";
}
export function chatShare(win, signal) {
  if (!win.parent || win.location.origin !== "https://arcade.botbento.com") return null;
  const native = nativeBridge(win);
  if (win.parent === win && !native) return null;
  const send = data => native
    ? win.ReactNativeWebView.postMessage(JSON.stringify(data))
    : win.parent.postMessage(data, appOrigin);
  let active = false, visible = true, editions = false, seat, connected = false;
  let inlineParty=false, command;
  let inMatch=false;
  function playing(active) {
    if (signal.aborted || inMatch===Boolean(active)) return;
    inMatch=Boolean(active);
    send({type:"botbento.arcade.playing.v1",active:inMatch});
  }
  signal.addEventListener("abort",()=>{ if(inMatch) send({type:"botbento.arcade.playing.v1",active:false}); },{once:true});
  const visibility = new Set();
  const listeners = new Set();
  function receive(e) {
    let data = e.data;
    if (native) {
      if (typeof data !== "string" || data.length > 192 || (e.source && e.source !== win)) return;
      try { data = JSON.parse(data); } catch { return; }
    } else if (e.source !== win.parent || e.origin !== appOrigin) return;
    if (data?.type === "botbento.arcade.controls.v1" && active && inlineParty) {
      if (data.action==="menu" || data.action==="pick" || data.action==="invite") command?.(data.action);
      return;
    }
    if (data?.type !== "botbento.arcade.chat.v1") return;
    inlineParty = data.partyBar === true;
    editions = data.editions === true;
    if (typeof data.visible === "boolean" && visible !== data.visible) {
      visible = data.visible;
      for (const callback of visibility) callback(visible);
    }
    connected = data.enabled === true;
    const enabled = visible && connected;
    if (enabled && typeof data.seat === "string" && key.test(data.seat)) seat=data.seat;
    if (active === enabled) return;
    active = enabled;
    for (const callback of listeners) callback(active);
  }
  win.addEventListener("message", receive, {signal});
  if (native) win.document.addEventListener("message", receive, {signal});
  send({type: "botbento.arcade.ready.v1"});
  return {
    playing,
    // Only the trusted shell can restore the current seat. A message to
    // friends uses a separate action and never includes the seat proof.
    get seat(){return active ? seat : undefined;},
    get inlineParty(){return inlineParty;},
    controls(callback){command=callback;},
    bar(players,host) {
      if(inlineParty&&!signal.aborted)send({type:"botbento.arcade.bar.v1",players,host});
    },
    rememberSeat(code, proof) {
      // An account sheet hides the frame but must not lose a late welcome.
      if (connected && !signal.aborted && key.test(code) && key.test(proof))
        send({type:"botbento.arcade.seat.v1", code, seat:proof});
    },
    exitParty() {
      if (active && !signal.aborted) send({type:"botbento.arcade.party-exit.v1"});
    },
    party(game, code) {
      if (!active || signal.aborted || !/^[a-z]{1,24}$/.test(game)) return false;
      if (code && !key.test(code)) return false;
      send({type:"botbento.arcade.party.v1",game,...(code ? {code} : {})});
      return true;
    },
    get hidden() { return !visible; },
    get canEdit() { return active && editions && !signal.aborted; },
    edition(code) {
      if (!active || !editions || signal.aborted || typeof code !== "string" ||
          !/^(?:(?:standard|expert|relaxed)-[0-9a-f]{6}|v1-[012][456][0-9a-z]-[1-9a-f]{16,36})$/.test(code)) return false;
      // The host verifies the layout, supplies its own game ID and requests confirmation.
      send({ type: "botbento.arcade.edition.v1", code });
      return true;
    },
    onVisibility(callback) {
      visibility.add(callback);
      if (!visible) callback(false);
      return () => visibility.delete(callback);
    },
    listen(callback) {
      listeners.add(callback);
      callback(active);
      return () => listeners.delete(callback);
    },
    garden(code) {
      if (!active || signal.aborted || typeof code !== "string" ||
          !/^v1-[012][456][0-9a-z]-[1-9a-f]{16,36}$/.test(code)) return false;
      send({ type: "botbento.arcade.garden.v1", code });
      return true;
    },
    draft(mode, token) {
      if (!active || signal.aborted || !["race", "watch"].includes(mode) ||
          typeof token !== "string" || !key.test(token)) return false;
      send({ type: "botbento.arcade.draft.v1", mode, token });
      return true;
    },
  };
}

// Ranked and solo runs, races and the Lantern board share the same host
// signal. Watch pages never enter play, and live FPS owns its own lifecycle.
export function reportPlay(chat,mode,{spectator=false,disconnected=false,hidden=false}={}) {
  chat?.playing(mode==="play" && !spectator && !disconnected && !hidden && !chat.hidden);
}

// Keep only a reference to the current player's log. No view data leaves
// the game until a watcher connects, and an idle room costs no extra traffic.
export function viewStream(emit) {
  let watchers = 0, latest, finished = false, last = -1;
  function push(sync) {
    if (watchers && latest?.ticks && (sync || latest.ticks !== last)) {
      emit({type:"view", run:latest});
      last = latest.ticks;
    }
  }
  return {
    get count() { return watchers; },
    roster(n) { watchers = Number.isInteger(n) && n > 0 && n <= 8 ? n : 0; },
    update(log) { if (!finished) { latest = log; push(false); } },
    sync() { push(true); },
    finish(log) { if (!finished) { latest = log; finished = true; emit({type:"finish", run:log}); } },
  };
}

// Build a new, allowlisted payload. The lobby object can also carry a socket
// admission ticket, which must never be copied to the clipboard or host.
export function fpsMatchCard({roomId,map,mode,voiceMode="team"}) {
  if (typeof roomId!=="string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(roomId) ||
      !arenas.includes(map) ||
      !["tdm","ffa","domination","hardpoint","br","resurgence"].includes(mode) ||
      !["off","team","all"].includes(voiceMode)) throw new TypeError("Invalid match");
  const base="https://arcade.botbento.com/blockzero.html#";
  const params=roomId+"&map="+map+"&mode="+mode;
  return {game:"blockzero",roomId,map,mode,voiceMode,joinUrl:base+"fps="+params,watchUrl:base+"watch="+params};
}
export function fpsChatUrl(room) {
  const card=fpsMatchCard(room);
  const url=new URL(appOrigin);
  url.searchParams.set("arcadeInvite",card.joinUrl);
  url.searchParams.set("voice",card.voiceMode);
  return url.href;
}
export async function inviteFpsChat(win,room,notice=()=>{}) {
  if (nativeBridge(win)) {
    win.ReactNativeWebView.postMessage(JSON.stringify({type:"botbento.arcade.match.v1",card:fpsMatchCard(room)}));
  } else if (win.parent && win.parent!==win) {
    win.parent.postMessage({type:"botbento.arcade.match.v1",card:fpsMatchCard(room)},appOrigin);
  } else {
    const {joinUrl}=fpsMatchCard(room);
    try {
      await win.navigator.clipboard.writeText(joinUrl);
      notice("Invite link copied — paste in BotBento Chat or open BotBento");
    } catch {
      notice("Copy this invite link: "+joinUrl);
    }
    win.open(fpsChatUrl(room),"_blank","noopener,noreferrer");
  }
}
