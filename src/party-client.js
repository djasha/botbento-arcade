// One websocket for the group. Each round still uses the game's own netcode.
const key = /^[a-f0-9]{32}$/;
const id = () => crypto.randomUUID().replaceAll("-", "");
const storageKey = code => "bb.party." + code;
export function partyEntry(hash) {
  return /^#party(?:=[a-f0-9]{32})?$/.test(hash) ? {code:hash.slice(7)} : null;
}

export function connectParty({base, game, code, change, state, welcomed, signal, embedded, seat}) {
  let proof = code && embedded ? seat : undefined;
  try { if (!embedded && code) proof = sessionStorage.getItem(storageKey(code)); } catch {}
  if (!key.test(proof)) proof = id();
  let socket, retry, timeout, heartbeat, probe, attempts = 0, ended = false, lastSeen = 0;
  let round, selected, confirmed = false;
  function cancelProbe() {
    clearTimeout(probe);
    probe = undefined;
  }
  function clear() {
    cancelProbe();
    clearTimeout(retry);
    clearTimeout(timeout);
    clearInterval(heartbeat);
  }
  function disconnect() {
    clear();
    confirmed = false;
    const prev = socket;
    socket = null;
    try { prev?.close(1000); } catch {}
  }
  function stop(reason) {
    ended = true;
    disconnect();
    if (reason) state(reason);
  }
  function lost(reason) {
    if (reason === 4003) return stop("full");
    if (reason === 4004) return stop("expired");
    if (reason === 4009) return stop("elsewhere");
    disconnect();
    if (ended || signal.aborted) return;
    state("offline");
    if (attempts < 7) retry = setTimeout(open, Math.min(12000, 600 * 2**attempts++));
    else state("retry");
  }
  // A socket can still report OPEN after a network switch. Check the link
  // before replacing it, preserving a live seat on a slow or suspended device.
  function ping(ws) {
    if (socket !== ws || probe !== undefined) return;
    if (ws.readyState !== 1) return lost();
    if (!document.hidden) {
      probe = setTimeout(() => {
        probe = undefined;
        if (socket === ws && !document.hidden) lost();
      },5000);
    }
    try { ws.send("ping"); } catch { lost(); }
  }
  function open() {
    if (ended || signal.aborted) return;
    disconnect();
    state(attempts || code ? "connecting" : "creating");
    const url = new URL("/v1/party",base);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    let ws;
    try {
      ws = socket = new WebSocket(url, ["bb-party-v1", code ? "join." + code : "create." + game, "seat." + proof]);
    } catch { lost(); return; }
    timeout = setTimeout(() => lost(), 12000);
    ws.onclose = e => { if (socket === ws) lost(e.code); };
    ws.onmessage = e => {
      if (socket !== ws || typeof e.data !== "string" || e.data.length > 2048) return;
      cancelProbe();
      lastSeen = Date.now();
      if (e.data === "pong") return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m?.type === "ended") return lost(m.code);
      if (m?.type === "welcome" && key.test(m.code) && (!code || code === m.code)) {
        code = m.code;
        try { if (!embedded) sessionStorage.setItem(storageKey(code), proof); } catch {}
        welcomed(code,proof);
      }
      if (m?.type !== "party" || !code || !Array.isArray(m.seats) || !m.seats.some(s => s.n === m.you)) return;
      if (!confirmed) {
        clearTimeout(timeout);
        confirmed = true;
        attempts = 0;
        heartbeat = setInterval(() => ping(ws),25000);
      }
      round = m.round;
      selected = m.game;
      change(m);
    };
  }
  function resume(event) {
    if (ended || signal.aborted) return;
    if (document.hidden) return cancelProbe();
    if (!socket) return open();
    if (confirmed && (event.type === "online" || Date.now() - lastSeen > 2000)) ping(socket);
  }
  window.addEventListener("focus",resume,{signal});
  window.addEventListener("online",resume,{signal});
  window.addEventListener("pageshow",resume,{signal});
  window.addEventListener("pagehide",disconnect,{signal});
  document.addEventListener("visibilitychange",resume,{signal});
  signal.addEventListener("abort",() => stop(),{once:true});
  open();
  return {
    reconnect() { attempts = 0; open(); },
    send(action, data) {
      if (!confirmed || socket?.readyState !== 1) return false;
      // Re-selecting the current game must not reset everyone’s ready state or match.
      if (action === "select" && selected && data?.game === selected) return true;
      try {
        socket.send(JSON.stringify({action,round,...data}));
        return true;
      } catch {
        lost();
        return false;
      }
    },
    leave() {
      this.send("leave");
      try { if (!embedded) sessionStorage.removeItem(storageKey(code)); } catch {}
      stop("left");
    },
  };
}
