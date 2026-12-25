import test from "node:test";
import assert from "node:assert/strict";
import { connectParty } from "../src/party-client.js";

function lobby(t) {
  t.mock.timers.enable({ apis:["Date","setInterval","setTimeout"], now:1000 });
  const sockets = [], states = [], ctrl = new AbortController();
  class Wire {
    readyState = 1;
    sent = [];
    constructor(url,protocols) { this.protocols=protocols; sockets.push(this); }
    send(text) { this.sent.push(text); }
    close() { this.readyState = 3; }
    message(data) { this.onmessage({ data }); }
  }
  const doc = new EventTarget(), win = new EventTarget();
  for (const [key,value] of Object.entries({document:doc,window:win,WebSocket:Wire})) {
    const old = Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(() => { if (old) Object.defineProperty(globalThis,key,old); else delete globalThis[key]; });
  }
  t.after(() => ctrl.abort());
  const code = "ba".repeat(16);
  const connection = connectParty({base:"https://arcade.botbento.com",game:"blockzero",code,
    embedded:true,seat:"cb".repeat(16),signal:ctrl.signal,state:s=>states.push(s),
    welcomed(){},change(){states.push("ready");}});
  function welcome(ws) {
    ws.message(JSON.stringify({type:"welcome",code}));
    ws.message(JSON.stringify({type:"party",round:7,you:2,seats:[{n:2}]}));
  }
  welcome(sockets[0]);
  return { sockets, states, connection, welcome, hide(hidden) {
    doc.hidden = hidden;
    doc.dispatchEvent(new Event("visibilitychange"));
  }, emit:e=>win.dispatchEvent(new Event(e)), tick:ms=>t.mock.timers.tick(ms) };
}

test("tapping the game already selected by the server never restarts the round", t => {
  const {sockets:[socket],connection}=lobby(t);
  function current(game,round) {
    socket.message(JSON.stringify({type:"party",game,round,you:2,seats:[{n:2}]}));
    assert.equal(connection.send("select",{game}),true);
  }
  current("blockzero",7);
  assert.deepEqual(socket.sent,[]);
  assert.equal(connection.send("select",{game:"lantern"}),true);
  current("lantern",8);
  assert.deepEqual(socket.sent.map(s=>JSON.parse(s)),[{action:"select",round:7,game:"lantern"}]);
});

test("resume checks a silent line once, restores the same seat and ignores the old socket", t => {
  const {sockets,states,hide,emit,tick,welcome,connection} = lobby(t);
  const old = sockets[0];
  hide(true); tick(12000); hide(false); emit("online"); emit("focus");
  assert.deepEqual(old.sent,["ping"]);
  tick(5000); tick(600);
  assert.equal(sockets.length,2);
  assert.deepEqual(sockets[1].protocols,old.protocols);
  assert.equal(old.readyState,3);
  welcome(sockets[1]);
  old.onclose({code:4009});
  assert.equal(states.at(-1),"ready");
  assert.equal(connection.send("loaded"),true);
  assert.deepEqual(JSON.parse(sockets[1].sent[0]),{action:"loaded",round:7});
  connection.leave(); emit("online"); tick(30000);
  assert.equal(sockets.length,2);
});

test("a healthy suspended party survives long timers, real replies and a back/forward restore", t => {
  const {sockets,hide,emit,tick,welcome} = lobby(t);
  const ws = sockets[0];
  tick(3100); emit("focus");
  hide(true); tick(94000); hide(false);
  assert.equal(sockets.length,1);
  const sent = ws.sent.length;
  emit("pageshow"); emit("focus");
  assert.equal(ws.sent.length,sent);
  ws.message("pong"); tick(6000);
  assert.equal(sockets.length,1);
  emit("pagehide"); emit("pageshow"); emit("online");
  assert.equal(sockets.length,2);
  welcome(sockets[1]); tick(10000);
  assert.equal(sockets.length,2);
});

test("a transport write failure recovers without crashing the game", t => {
  const {sockets,connection,tick,states} = lobby(t);
  sockets[0].send=()=>{throw new Error("network changed");};
  assert.equal(connection.send("ready"),false);
  assert.equal(states.at(-1),"offline");
  tick(600);
  assert.equal(sockets.length,2);
});
