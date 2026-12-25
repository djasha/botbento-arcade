// A stall, a failed tick or a sleeping phone must not cost a player the match or
// the lobby, and a menu must answer every key without leaving anything behind.
import test from "node:test";
import assert from "node:assert/strict";
import {register} from "node:module";
import * as wire from "../worker/fps-protocol.js";
import {LiveRoom} from "../worker/fps-live.js";
import {FpsParty, cleanPlan} from "../worker/fps-party.js";
import {encodeCommands, encodeEnter, quantise} from "../src/games/blockzero/netcode.js";
import {random} from "../src/games/blockzero/sim.js";
import {RETRIES, createParty} from "../src/games/blockzero/party.js";
import {createLobby} from "../src/games/blockzero/lobby.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {createLive} from "../src/games/blockzero/live.js";
import {createHud} from "../src/games/blockzero/hud.js";
import {createFpsLobby} from "../src/games/blockzero/cloud-lobby.js";
import {bindings} from "../src/games/blockzero/input.js";
import {cleanSettings} from "../src/games/blockzero/profile.js";
import {cleanBuild, defaultLoadout} from "../src/games/blockzero/weapons.js";
import {ACHIEVEMENTS} from "../src/games/blockzero/awards.js";
import {LOOKS} from "../src/games/blockzero/operators.js";
import {BREAK_SECONDS} from "../src/games/blockzero/rules.js";

// The room class of the deployment names a Cloudflare builtin that Node does not have.
register("data:text/javascript,"+encodeURIComponent(`export const resolve=(name,context,next)=>name==="cloudflare:workers"
  ?{url:"data:text/javascript,export class DurableObject {}",shortCircuit:true}:next(name,context);`));
const {FpsRoom:DeployedRoom}=await import("../worker/arcade.js");

const later=(ms=0)=>new Promise(done=>setTimeout(done,ms));
function replace(t,values) {
  for (const [name,value] of Object.entries(values)) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
}

// The live room ---------------------------------------------------------------
/** What a 120 Hz client sends. Pings are counted by the shared base class, commands by the live room itself. */
const COMMAND=encodeCommands([quantise({moveX:0,moveZ:0,yaw:0,pitch:0,buttons:0,slot:-1,streak:-1})],{first:1,life:1,view:0});
const PING=wire.encodePacket({type:wire.MSG_C2S_PING,timestamp:1});
function live(options={}) {
  const clock={now:1000}, room=new LiveRoom({mode:"tdm",random:random(5),now:()=>clock.now,...options});
  let ticks=0;
  return {room,clock,
    /** Whole room ticks, as the 60 Hz timer calls them. Joined people keep their heartbeat. */
    run(seconds,people=[]) {
      for (let n=Math.round(seconds*60);n>0;n--) {clock.now+=1000/60;if (++ticks%30===0) for (const s of people) if (!s.code) room.receive(s,PING);room.tick();}
    },
    enter(packet=encodeEnter({name:"Ana",team:1,look:1})) {
      const s={got:[],bufferedAmount:0,send(d) {const p=wire.decodePacket(d);if (p) this.got.push(p);},close(code,reason) {this.code??=code;this.reason??=reason;}};
      room.connect(s); room.receive(s,packet); s.seat=room.clients.get(s)?.player;
      s.token=s.got.find(p=>p.type===wire.MSG_S2C_WELCOME)?.resumeToken; return s;
    }};
}
const resume=token=>wire.encodePacket({type:wire.MSG_C2S_RESUME,resumeToken:token});

test("live room: the burst after a stall is forgiven, at most eight seconds of it",()=>{
  for (const [stall,burst,code] of [[0,90,undefined],[0,210,4008],[2000,280,undefined],[5000,700,undefined],[5000,1100,4008],[60000,1100,undefined],[60000,1500,4008]]) {
    const {room,clock,enter}=live(), a=enter(); assert.ok(a.seat); clock.now+=stall;
    for (let i=0;i<burst;i++) room.receive(a,COMMAND);
    assert.equal(a.code,code,stall+" ms, "+burst+" packets");
  }
});
test("live room: a sustained flood is still cut, also right after a forgiven burst",()=>{
  const {room,clock,enter}=live(), a=enter(); let n=0;
  while (!a.code && n<9000) {clock.now+=1000/300;room.receive(a,COMMAND);n++;}
  assert.equal(a.code,4008); assert.ok(n<1200,"twice the allowed rate lasted "+n+" packets");
  const b=enter(encodeEnter({name:"Ben",team:2,look:2})); clock.now+=5000; for (let i=0;i<700;i++) room.receive(b,COMMAND); assert.equal(b.code,undefined);
  for (n=0;!b.code && n<2000;n++) {clock.now+=1000/300;room.receive(b,COMMAND);} assert.equal(b.code,4008,"one stall buys one burst");
  // 120 packets a second is ordinary play and never runs dry.
  const c=enter(encodeEnter({name:"Cat",team:1,look:3})); for (n=0;n<6000;n++) {clock.now+=1000/120;room.receive(c,COMMAND);} assert.equal(c.code,undefined);
});
test("live room: a seat can be resumed in the break after a match and plays the next one",()=>{
  const {room,run,enter}=live(), a=enter(), {seat}=a; run(1,[a]); Object.assign(seat.p,{kills:9,score:900});
  room.match.seconds=0; run(.2,[a]); assert.ok(room.match.finished && room.rotation,"the break has started");
  room.disconnect(a,1006); run(2); assert.ok(seat.away);
  const b=enter(resume(a.token)); assert.equal(b.code,undefined,b.reason); assert.equal(b.seat,seat); assert.equal(seat.away,false);
  assert.equal(seat.p.kills,9); assert.notEqual(b.token,a.token);
  const {match}=room; run(BREAK_SECONDS,[b]); assert.notEqual(room.match,match,"the next round"); assert.equal(room.match.finished,false);
  assert.equal(room.rotation,null); assert.equal(b.code,undefined); assert.ok(room.players.includes(seat) && !seat.isBot);
});
test("live room: someone who enters an emptied room in its break gets a match, not the old countdown",()=>{
  const {room,run,enter}=live(), a=enter(); run(.5,[a]); room.match.seconds=0; run(.2,[a]); assert.ok(room.rotation);
  room.disconnect(a,1000,"",true); const b=enter(encodeEnter({name:"Ben",team:1,look:2}));
  assert.ok(b.seat); assert.equal(room.match.finished,false); assert.equal(room.rotation,null);
  const {match}=room; run(BREAK_SECONDS+1,[b]); assert.equal(room.match,match,"rotated in the middle of a round");
});
test("live room: a tick that fails never stops the clock, the break or the others",t=>{
  const log=t.mock.method(console,"error",()=>{}), {room,run,enter}=live(), a=enter(), b=enter(encodeEnter({name:"Ben",team:2,look:2})); run(.5,[a,b]);
  const fail=(object,key,times=Infinity)=>{const real=object[key];object[key]=function(...args) {if (times-->0) throw Error(key);return real.apply(this,args);};return ()=>{object[key]=real;};};
  const at=()=>[room.frame,room.serverTick];
  for (const [object,key] of [[room.match,"step"],[room.match,"drain"],[room,"publish"],[room,"trail"],[room,"expire"],[room,"drive"]]) {
    const undo=fail(object,key), [frame,tick]=at(); assert.doesNotThrow(()=>run(2,[a,b]),key); undo();
    assert.deepEqual(at(),[frame+120,tick+120],key+" stopped the clock"); assert.equal(a.code??b.code,undefined);
  }
  assert.equal(log.mock.callCount(),1,"one line in the log, not sixty a second");
  const before=a.got.length; run(1,[a,b]); assert.ok(a.got.length>before,"the room answers again");
  // Even if every step fails, time runs out and the next match starts.
  const {match}=room; fail(match,"step"); match.seconds=match.time; run(.1,[a,b]); assert.ok(match.finished); assert.notEqual(match.winner,undefined);
  const undo=fail(room,"begin",1); run(BREAK_SECONDS+.5,[a,b]); undo(); assert.ok(room.players.includes(a.seat),"a failed start keeps every place");
  run(BREAK_SECONDS+.5,[a,b]); assert.notEqual(room.match,match); assert.equal(room.match.finished,false);
});
test("directory rooms on the same class survive a failed tick too",t=>{
  t.mock.method(console,"error",()=>{}); const clock={now:0}, room=new LiveRoom({mode:"resurgence",targetPlayers:40,random:random(3),now:()=>clock.now});
  assert.equal(room.world,null); room.tick(); const at=room.serverTick; room.think=()=>{throw Error("bot");};
  for (let i=0;i<30;i++) {clock.now+=1000/30;assert.doesNotThrow(()=>room.tick());} assert.ok(room.serverTick>=at+30);
});

// The party ----------------------------------------------------------------------
/** A page that counts who listens. */
function browser(t) {
  class Target extends EventTarget {
    count=0;
    addEventListener(...a) {this.count++;super.addEventListener(...a);} removeEventListener(...a) {this.count--;super.removeEventListener(...a);}
  }
  const window=new Target(), document=Object.assign(new Target(),{visibilityState:"visible"}), navigator={onLine:true};
  replace(t,{window,document,navigator});
  return {window,document,navigator,get listeners() {return window.count+document.count;},
    online() {window.dispatchEvent(new Event("online"));},show(on) {document.visibilityState=on?"visible":"hidden";document.dispatchEvent(new Event("visibilitychange"));}};
}
/** Real party objects and controllers on one clock. The test owns every cable. */
function parties() {
  let now=1_000_000, ids=0; const jobs=new Map(), rooms=new Map(), lines=[];
  const timers={setTimeout:(fn,ms)=>{jobs.set(++ids,{fn,at:now+ms});return ids;},clearTimeout:id=>jobs.delete(id),
    setInterval:(fn,ms)=>{jobs.set(++ids,{fn,at:now+ms,every:ms});return ids;},clearInterval:id=>jobs.delete(id)};
  function room(code) {
    if (!rooms.has(code)) {
      const sockets=[], ctx={alarm:null,storage:{setAlarm:at=>{ctx.alarm=+at;}},getWebSockets:()=>sockets.filter(s=>s.readyState===1)};
      rooms.set(code,{sockets,ctx,party:new FpsParty(ctx,()=>now)});
    }
    return rooms.get(code);
  }
  const net={refuse:null,mute:false};
  class Line {
    readyState=0; sent=[];
    constructor(url) {
      lines.push(this); this.url=url; if (net.refuse==="hang") return;
      queueMicrotask(()=>{
        if (net.refuse) return this.onclose?.({code:net.refuse});
        const code=new URL(url).searchParams.get("room"), r=this.room=room(code), line=this;
        this.far={readyState:1,out:[],state:{room:code,at:now},serializeAttachment(s) {this.state=structuredClone(s);},deserializeAttachment() {return structuredClone(this.state);},
          send(text) {assert.equal(this.readyState,1);this.out.push(text);if (!line.dead) line.onmessage?.({data:text});},
          close(c) {if (this.readyState===3) return;this.readyState=3;r.party.closed(this,c);if (!line.dead) line.onclose?.({code:c});}};
        r.sockets.push(this.far); this.readyState=1; this.onopen?.();
      });
    }
    send(text) {this.sent.push(text);if (!this.dead) this.room.party.receive(this.far,text);}
    close() {this.closed=true;if (this.dead || this.far?.readyState!==1) return;this.far.readyState=3;this.room.party.closed(this.far,1000);}
    /** The socket still looks open, but nothing gets through in either direction. */
    freeze() {this.dead=true;} drop() {this.dead=true;this.onclose?.({code:1006});}
    get pings() {return this.sent.filter(s=>s==="ping").length;}
  }
  return {rooms,lines,jobs,net,room,Line,timers,get last() {return lines.at(-1);},get now() {return now;},
    /** Time passes and the timers run in it. */
    async run(ms) {
      for (const end=now+ms;now<end;) {
        now=Math.min(end,...[...jobs.values()].map(j=>Math.max(j.at,now)));
        for (const [id,j] of [...jobs]) if (j.at<=now && jobs.has(id)) {if (j.every) j.at=now+j.every;else jobs.delete(id);j.fn();}
        for (const {ctx,party} of rooms.values()) if (ctx.alarm!=null && ctx.alarm<=now) {ctx.alarm=null;party.sweep();}
        await null; await null; if (now>=end) break;
      }
      await null;
    },
    /** Time passes and nothing runs: a phone in a pocket. */
    sleep(ms) {now+=ms;},
    player(name,more={}) {
      const me={name,look:0,gun:"bx14",build:cleanBuild("bx14"),camo:"factory",...more}, seen=[];
      return {me,seen,party:createParty({url:()=>"https://api.test",self:()=>me,onChange:s=>seen.push(s),WebSocketImpl:Line,timers,now:()=>now})};
    }};
}
const plan={map:"testsite",mode:"tdm",difficulty:"standard"};
const names=p=>p.party.squad?.members.map(m=>m.name).join();
async function pair(t) {
  const web=browser(t), k=parties(), a=k.player("Ann"), b=k.player("Ben",{look:3});
  a.party.sync({room:"ALPHA",plan}); await k.run(600); b.party.sync({room:"ALPHA",plan}); await k.run(600);
  assert.deepEqual([names(a),names(b)],["Ben","Ann"]); return {web,k,a,b,line:k.lines[0],other:k.lines[1]};
}

test("party: the server answers ping with pong, and an idle lobby lives for hours",async t=>{
  const {k,a,b,line}=await pair(t); const far=line.far; k.room("ALPHA").party.receive(far,"ping"); assert.equal(far.out.at(-1),"pong");
  const people=far.out.filter(s=>s!=="pong").length; await k.run(2*3600_000);
  assert.equal(k.lines.length,2,"nobody had to reconnect"); assert.deepEqual([names(a),names(b)],["Ben","Ann"]);
  assert.equal(far.out.filter(s=>s!=="pong").length,people,"a heartbeat is no news"); assert.ok(line.pings>200);
  a.party.close(); b.party.close(); assert.equal(k.jobs.size,0);
});
for (const event of ["online","visibilitychange"]) test("party: "+event+" ends a slow backoff at once, and pings an open line",async t=>{
  const {web,k,a,b,line}=await pair(t); const wake=()=>event==="online"?web.online():web.show(true);
  const pings=line.pings; wake(); assert.equal(line.pings,pings+1,"an open line is asked"); assert.equal(k.lines.length,2); await k.run(1);
  if (event==="visibilitychange") {web.show(false);assert.equal(line.pings,pings+1,"hiding asks nothing");web.show(true);await k.run(1);}
  k.net.refuse=1006; line.drop(); for (const wait of RETRIES.slice(0,4)) await k.run(wait);
  assert.equal(a.party.connected,false); const dialled=k.lines.length; await k.run(3000); assert.equal(k.lines.length,dialled,"15 s of waiting are ahead");
  k.net.refuse=null; wake(); await k.run(1); assert.equal(k.lines.length,dialled+1); assert.ok(a.party.connected);
  assert.deepEqual([names(a),names(b)],["Ben","Ann"]); assert.equal(a.party.squad.selfId,1,"the old place, not a second one");
  wake(); wake(); await k.run(20000); assert.equal(k.lines.length,dialled+1,"the old timer is gone");
  a.party.close(); b.party.close();
});
test("party: waking also helps after the last retry, but never against a refusal",async t=>{
  const web=browser(t), k=parties(), a=k.player("Ann"); k.net.refuse=1006; a.party.sync({room:"ALPHA",plan}); await k.run(120_000);
  const given=k.lines.length; assert.equal(given,1+RETRIES.length); await k.run(600_000); assert.equal(k.lines.length,given);
  k.net.refuse=null; web.online(); await k.run(1); assert.ok(a.party.connected); a.party.close();
  const c=k.player("Cat"); k.net.refuse=4003; c.party.sync({room:"BRAVO",plan}); await k.run(700); const n=k.lines.length; web.online(); web.show(true); await k.run(60_000);
  assert.equal(k.lines.length,n,"a full party is not asked again and again");
  k.net.refuse=null; c.party.sync({room:"CHARLIE",plan}); await k.run(700); assert.ok(c.party.connected,"another code is another question"); c.party.close();
});
test("party: a half-open socket is noticed in seconds and replaced",async t=>{
  const {web,k,a,b,line}=await pair(t); await k.run(10_000); line.freeze(); web.online();
  await k.run(6000); assert.ok(a.party.connected,"an answer may take a moment"); await k.run(8000);
  assert.ok(line.closed); assert.ok(a.party.connected && k.lines.length===3); assert.deepEqual([names(a),names(b)],["Ben","Ann"]); assert.equal(a.party.squad.count,2,"no ghost of the old line");
  // Without any event the heartbeat finds it.
  const second=k.last; second.freeze(); await k.run(30_000+16_000); assert.ok(second.closed); assert.ok(a.party.connected); assert.equal(names(b),"Ann");
  // A line that never opens is given up as well.
  k.net.refuse="hang"; k.last.drop(); await k.run(1000); const hung=k.last; k.net.refuse=null; await k.run(25_000); assert.ok(hung.closed); assert.ok(a.party.connected);
  a.party.close(); b.party.close(); assert.equal(k.jobs.size,0);
});
test("party: hidden time does not count as silence",async t=>{
  const {web,k,a,b,line}=await pair(t); web.show(false); line.freeze(); await k.run(300_000); assert.equal(line.closed,undefined,"gave up in the background");
  line.dead=false; line.far.readyState=1; web.show(true); await k.run(100); assert.ok(a.party.connected && !line.closed);
  // Asleep with the whole device: the first late timer asks again instead of giving up.
  a.party.update(); await k.run(1000); k.sleep(60_000); await k.run(5000); assert.equal(line.closed,undefined); assert.ok(a.party.connected);
  a.party.close(); b.party.close();
});
test("party: a friend whose phone died leaves the lobby even if nobody touches anything",async t=>{
  const {k,a,b,other}=await pair(t); other.freeze(); b.party.close(); assert.equal(names(a),"Ben","the server cannot know yet");
  assert.ok(k.room("ALPHA").ctx.alarm,"but it will look"); await k.run(140_000);
  assert.equal(names(a),""); assert.equal(other.far.readyState,3); assert.equal(k.lines.length,2); a.party.close();
  // Rooms of the deployment pass the alarm on, and a match without a party ignores it.
  const room=new DeployedRoom({getWebSockets:()=>[]},{}); assert.equal(typeof room.alarm,"function"); assert.doesNotThrow(()=>room.alarm());
});
test("party: close() and leaving remove every listener and timer, from any state",async t=>{
  const web=browser(t), k=parties();
  for (const prepare of [()=>{},()=>k.run(600),async()=>{await k.run(600);k.last.drop();},async()=>{await k.run(600);k.last.freeze();web.online();},async()=>{k.net.refuse="hang";await k.run(600);k.net.refuse=null;}]) for (const end of ["close","leave"]) {
    const a=k.player("Ann"); assert.equal(web.listeners,0,"listens before it is needed"); a.party.sync({room:"ALPHA",plan}); a.party.sync({room:"ALPHA",plan}); assert.equal(web.listeners,2);
    await prepare(); assert.equal(web.listeners,2); end==="close"?a.party.close():a.party.sync(null);
    assert.equal(web.listeners,0); assert.equal(k.jobs.size,0); const n=k.lines.length; web.online(); web.show(true); await k.run(60_000); assert.equal(k.lines.length,n); a.party.close();
  }
});

// The menus -------------------------------------------------------------------
const empty=new Set(["img","input","br","path","use","circle","rect","source"]);
/** Splits at commas outside brackets. */
const split=s=>{let depth=0,out=[""];for (const c of s) {if ("([".includes(c)) depth++;if (")]".includes(c)) depth--;if (c==="," && !depth) out.push("");else out[out.length-1]+=c;}return out.map(p=>p.trim());};
const unescape=s=>s.replace(/&(amp|lt|gt|quot|#39);/g,(_,c)=>({amp:"&",lt:"<",gt:">",quot:'"',"#39":"'"})[c]);
/** Enough of a document to run the lobby, the HUD and the server browser without a browser. */
function page(t) {
  class Node extends EventTarget {
    constructor(tag) {
      super(); Object.assign(this,{tag,attrs:{},childNodes:[],parentNode:null,own:""}); const self=this, name=k=>"data-"+k.replace(/[A-Z]/g,c=>"-"+c.toLowerCase());
      this.dataset=new Proxy({},{get:(_,k)=>self.attrs[name(k)],set:(_,k,v)=>{self.attrs[name(k)]=String(v);return true;},has:(_,k)=>name(k) in self.attrs});
      this.style=Object.assign({},{setProperty(k,v) {this[k]=v;}});
    }
    get tagName() {return this.tag.toUpperCase();} get className() {return this.attrs.class??"";} set className(v) {this.attrs.class=v;}
    get classList() {
      const list=()=>this.className.split(/\s+/).filter(Boolean);
      return {contains:c=>list().includes(c),add:c=>{this.className=[...new Set([...list(),c])].join(" ");},remove:c=>{this.className=list().filter(x=>x!==c).join(" ");},toggle:(c,on=!list().includes(c))=>on?this.classList.add(c):this.classList.remove(c)};
    }
    get ownerDocument() {return document;} get parentElement() {return this.parentNode;} get children() {return this.childNodes.filter(n=>n.tag!=="#text");} get childElementCount() {return this.children.length;}
    get firstChild() {return this.childNodes[0]??null;} get firstElementChild() {return this.children[0]??null;} get lastElementChild() {return this.children.at(-1)??null;}
    get previousElementSibling() {const all=this.parentNode.children;return all[all.indexOf(this)-1]??null;}
    get textContent() {return this.own+this.childNodes.map(c=>c.textContent).join("");} set textContent(v) {this.replaceChildren();if (v!=="") this.append(String(v));}
    append(...n) {for (let c of n) {if (typeof c==="string") {const text=new Node("#text");text.own=c;c=text;}c.remove();c.parentNode=this;this.childNodes.push(c);}}
    remove() {if (this.parentNode) this.parentNode.childNodes=this.parentNode.childNodes.filter(c=>c!==this);this.parentNode=null;}
    replaceChildren(...n) {for (const c of this.childNodes) c.parentNode=null;this.childNodes=[];this.append(...n);}
    replaceWith(n) {const p=this.parentNode, i=p.childNodes.indexOf(this);n.remove();this.parentNode=null;n.parentNode=p;p.childNodes[i]=n;}
    set innerHTML(html) {this.html=html;this.replaceChildren();this.insertAdjacentHTML("beforeend",html);} get innerHTML() {return this.html;}
    insertAdjacentHTML(_,html) {
      let at=this;
      for (const [,close,tag,attrs,text] of html.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g)) {
        if (text!==undefined) {if (text.trim()) at.append(unescape(text));continue;}
        if (close) {let p=at;while (p!==this && p.tag!==tag) p=p.parentNode;if (p!==this) at=p.parentNode;continue;}
        const n=new Node(tag);for (const [,k,a,b,c] of attrs.matchAll(/([\w:-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) n.attrs[k]=unescape(a??b??c??"");
        at.append(n);if (!empty.has(tag) && !attrs.trimEnd().endsWith("/")) at=n;
      }
    }
    one(sel) {
      if (this.tag==="#text") return false;
      const parts=sel.match(/^[\w#-]+|\.[\w-]+|#[\w-]+|\[[^\]]+\]|:(?:not|is|has)\((?:[^()]|\([^)]*\))*\)|:[\w-]+/g)??[];
      return parts.length>0 && parts.every(p=>{
        if (p[0]===".") return this.classList.contains(p.slice(1)); if (p[0]==="#") return this.attrs.id===p.slice(1);
        if (p.startsWith(":not(")) return !this.matches(p.slice(5,-1)); if (p.startsWith(":is(")) return this.matches(p.slice(4,-1));
        if (p===":disabled") return this.disabled; if (p===":focus") return document.activeElement===this; if (p[0]===":") return false;
        if (p[0]==="[") {const [,k,v]=/^\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]$/.exec(p)??[];return k in this.attrs && (v===undefined || this.attrs[k]===v);}
        return p===this.tag;});
    }
    matches(query) {
      return split(query).some(s=>{
        const parts=s.replace(/\s*>\s*/g," > ").split(/\s+(?![^(\[]*[)\]])/); let n=this; if (!n.one(parts.pop())) return false;
        while (parts.length) {const child=parts.at(-1)===">";if (child) parts.pop();const want=parts.pop();n=n.parentNode;if (!child) while (n && !n.one(want)) n=n.parentNode;if (!n?.one(want)) return false;}
        return true;});
    }
    closest(q) {let n=this;while (n && !n.matches(q)) n=n.parentNode;return n;} contains(n) {while (n && n!==this) n=n.parentNode;return !!n;}
    querySelectorAll(q) {return this.childNodes.flatMap(c=>[...(c.matches(q)?[c]:[]),...c.querySelectorAll(q)]);} querySelector(q) {return this.querySelectorAll(q)[0]??null;}
    // Form controls.
    get type() {return this.attrs.type??"";} set type(v) {this.attrs.type=v;} get name() {return this.attrs.name;} get id() {return this.attrs.id;}
    get options() {return this.querySelectorAll("option");} get selected() {return this.closest("select").value===this.value;}
    get value() {
      if (this.tag!=="select") return this._value??this.attrs.value??(this.tag==="option"?this.textContent:"");
      const all=this.options;return (all.find(o=>o.attrs.value===this._value)??all.find(o=>"selected" in o.attrs)??all[0])?.attrs.value??"";
    }
    set value(v) {this._value=String(v);} get checked() {return this._checked??"checked" in this.attrs;} set checked(v) {this._checked=v;}
    get disabled() {return "disabled" in this.attrs;} set disabled(v) {if (v) this.attrs.disabled="";else delete this.attrs.disabled;}
    get hidden() {return "hidden" in this.attrs;} set hidden(v) {if (v) this.attrs.hidden="";else delete this.attrs.hidden;}
    get open() {return "open" in this.attrs;} set open(v) {if (v) this.attrs.open="";else delete this.attrs.open;}
    showModal() {assert.ok(!this.open);this.open=true;} close() {if (!this.open) return;this.open=false;this.onclose?.();}
    get elements() {
      const all=this.querySelectorAll("input,select,button"); return new Proxy({},{get(_,k) {
        const found=all.filter(n=>n.name===k); if (found[0]?.type!=="radio") return found[0];
        return {get value() {return found.find(n=>n.checked)?.value??"";},set value(v) {for (const n of found) n.checked=n.value===v;}};}});
    }
    attachShadow() {return this.shadow=new Node("#shadow");}
    getBoundingClientRect() {return this.box??{left:0,top:0,right:0,bottom:0,width:0,height:0};} get clientWidth() {return 0;} get clientHeight() {return 0;} get offsetWidth() {return 0;} get offsetLeft() {return 0;}
    focus() {document.activeElement=this;} blur() {if (document.activeElement===this) document.activeElement=null;} select() {} scrollIntoView() {} setSelectionRange() {}
    setAttribute(k,v) {this.attrs[k]=String(v);} getAttribute(k) {return this.attrs[k]??null;} removeAttribute(k) {delete this.attrs[k];}
    animate() {const a={cancel:()=>{this.playing=this.playing.filter(x=>x!==a);}};(this.playing??=[]).push(a);return a;} getAnimations({subtree}={}) {return [...this.playing??[],...subtree?this.children.flatMap(c=>c.getAnimations({subtree})):[]];}
    getContext() {return new Proxy({},{get:(o,k)=>o[k]??(()=>({addColorStop() {}})),set:(o,k,v)=>{o[k]=v;return true;}});}
  }
  const document=new Node("html"); document.head=new Node("head"); document.body=new Node("body"); document.append(document.head,document.body); document.hidden=false; document.visibilityState="visible";
  document.createElement=tag=>new Node(tag); document.activeElement=null; document.baseURI="https://arcade.test/"; document.exitPointerLock=()=>{}; document.defaultView={HTMLElement:class {}};
  const window=Object.assign(new EventTarget(),{location:new URL("https://arcade.test/blockzero.html"),document,navigator:{clipboard:{writeText:async()=>{}}}});
  const frames=[], pads=[]; window.parent=window;
  replace(t,{document,window,location:window.location,ResizeObserver:class {observe() {} disconnect() {}},requestAnimationFrame:f=>frames.push(f),cancelAnimationFrame() {},Path2D:class {moveTo() {} lineTo() {}},
    matchMedia:()=>({matches:false,addEventListener() {}}),addEventListener() {},removeEventListener() {},navigator:{getGamepads:()=>pads,clipboard:window.navigator.clipboard},CSS:{supports:()=>false},__ART_VERSION__:"test"});
  /** A key as the window sees it first. Returns whether the menu took it. */
  const key=(code,more={})=>{const e=Object.assign(new Event("keydown",{cancelable:true,bubbles:true}),{code,key:code.replace(/^(Key|Digit)/,""),repeat:false,...more});window.dispatchEvent(e);return e.defaultPrevented;};
  return {document,window,root:document.body,key,pads,frame() {for (const f of frames.splice(0)) f(performance.now());}};
}
const person=(more={})=>({name:"Ann",look:0,settings:cleanSettings(),xp:0,stats:{},loadout:defaultLoadout(),...more});
const maps=[{id:"testsite",name:"Test Site"},{id:"depot",name:"Depot"}];
function menu(t,on={},profile=person()) {
  const web=page(t), log=[], note=name=>(...a)=>{log.push([name,...a]);};
  const lobby=createLobby(web.root,{profile,maps,looks:LOOKS,label:()=>({kind:"key",text:"?"}),on:{change:note("change"),party:note("party"),preview() {},online:note("online"),play:note("play"),servers:note("servers"),resume:note("resume"),quit:note("quit"),...on}});
  const {el}=lobby, find=action=>el.querySelector(`[data-do="${action}"]`);
  const click=n=>{assert.ok(n);el.onpointerdown({target:n,pointerType:"mouse",button:0,preventDefault() {}});el.onclick({target:n,clientX:0});};
  return {...web,lobby,el,log,find,profile,click,press(action) {const b=find(action);assert.ok(b && !b.disabled,action);click(b);},
    get status() {return el.querySelector("[role=status]").textContent;},calls:name=>log.filter(l=>l[0]===name)};
}

test("Settings → Controls names every control with its key, and the shortcuts that have no key of their own",t=>{
  const m=menu(t); m.lobby.open("home"); m.press("page:settings"); m.press("group:Controls & shortcuts");
  const row=action=>[m.find("bind:"+action).querySelector("span").textContent,m.find("bind:"+action).querySelector("kbd").textContent];
  assert.deepEqual(m.el.querySelectorAll("button").map(b=>b.dataset.do).filter(d=>d?.startsWith("bind:")).map(d=>d.slice(5)).sort(),Object.keys(bindings).sort(),"no action is missing, none is listed twice");
  assert.deepEqual(row("ping"),["Tactical ping","Z"]); assert.deepEqual(row("inspect"),["Inspect weapon","I"]); assert.deepEqual(row("quick"),["Quick loadout · Field supply loadout","B"]);
  assert.deepEqual(row("mute"),["Mute microphone","M"]); assert.deepEqual(row("talk"),["Push to talk","V"]); assert.deepEqual(row("crouch"),["Crouch · Slide","Ctrl"]); assert.deepEqual(row("ads"),["Aim down sights","RMB"]);
  const fixed=()=>Object.fromEntries(m.el.querySelectorAll(".shortcuts>div").map(d=>[d.querySelector("dt").textContent,d.querySelector("dd").textContent]));
  assert.deepEqual(fixed(),{"Squad ping":"Z / Middle click","Danger ping":"Double-tap Z / Middle click","Enter / exit vehicle":"F","Change vehicle seat":"1–4 / Tab / E",
    "Helicopter climb / descend":"Space / C or Ctrl","Cut Grav-Chute":"Space / Ctrl","Open supply drop":"E","Pick from field supply":"B, then 1–9","Loadout slots 1–5":"F2–F6","Fullscreen":"F11 / Alt+Enter","Back / close window":"Esc"});
  // A new key shows everywhere it is named, and a mouse button that has another job does not ping any more.
  m.press("bind:ping"); assert.match(m.find("bind:ping").textContent,/Press a key…/); m.key("KeyP"); assert.deepEqual(row("ping"),["Tactical ping","P"]); assert.equal(fixed()["Danger ping"],"Double-tap P / Middle click");
  m.press("bind:inspect"); m.el.onpointerdown({target:m.find("bind:inspect"),pointerType:"mouse",button:0,preventDefault() {}}); assert.deepEqual(row("inspect"),["Inspect weapon","LMB"]); assert.deepEqual(row("fire"),["Fire","I"]); assert.equal(m.status,"Swapped with Fire");
  m.lobby.dispose();
});
test("a binding refuses keys the match or the page listens for itself, and goes on waiting",t=>{
  const m=menu(t); m.lobby.open("home"); m.press("page:settings"); m.press("group:Controls & shortcuts"); m.press("bind:ping");
  for (const [code,why] of [["F2",/^F2 picks a loadout slot/],["F6",/^F6 picks/],["F11",/^F11 is for fullscreen/]]) {m.key(code);assert.match(m.status,why);assert.equal(m.profile.settings.keys.ping,undefined);}
  m.key("F7"); assert.equal(m.profile.settings.keys.ping,"F7"); m.press("bind:inspect"); m.key("Escape"); assert.equal(m.profile.settings.keys.inspect,"KeyI"); assert.equal(m.find("bind:inspect").querySelector("kbd").textContent,"I");
  assert.ok(m.find("group:Graphics"),"Escape cancelled the binding, not the page"); m.lobby.dispose();
});
test("Reset Controls and Reset All Settings restore clean values, the latter on the second press",t=>{
  const m=menu(t), clean=cleanSettings(); m.lobby.open("home"); m.press("page:settings"); m.press("group:Controls & shortcuts");
  m.press("bind:ping"); m.key("KeyP"); Object.assign(m.profile.settings,{mouse:9,holdAds:false,fov:110,sfx:.1});
  m.press("reset:controls"); assert.deepEqual(m.profile.settings.keys,clean.keys); assert.equal(m.profile.settings.mouse,clean.mouse); assert.equal(m.profile.settings.holdAds,clean.holdAds);
  assert.deepEqual([m.profile.settings.fov,m.profile.settings.sfx],[110,.1],"the rest is not a control"); assert.equal(m.find("bind:ping").querySelector("kbd").textContent,"Z"); assert.equal(m.status,"Controls restored");
  m.press("reset:all"); assert.equal(m.profile.settings.fov,110,"asked first"); assert.match(m.find("reset:all").textContent,/Confirm/); m.press("reset:all"); assert.deepEqual(m.profile.settings,clean);
  m.lobby.dispose();
});
test("Escape closes the Match Rules only, one step for one press",t=>{
  const m=menu(t); m.lobby.open("home"); m.press("rules"); assert.ok(m.el.querySelector(".rule-dialog")); assert.ok(m.el.querySelector(".behind-rules"));
  assert.ok(m.key("Escape")); assert.equal(m.el.querySelector(".rule-dialog"),null); assert.equal(m.lobby.screen,"home"); assert.equal(m.el.hidden,false); assert.equal(m.document.activeElement,m.find("rules"));
  // Settings, Loadout and Career lead home.
  for (const name of ["settings","loadout","career"]) {m.press("page:"+name);assert.equal(m.lobby.screen,name);m.key("Escape");assert.equal(m.lobby.screen,"home");}
  // In a paused match they lead to the pause menu, and only a new press resumes.
  m.lobby.open("pause"); m.press("page:settings"); m.key("Escape"); assert.equal(m.lobby.screen,"pause"); m.key("Escape",{repeat:true}); m.key("Escape",{repeat:true}); assert.equal(m.calls("resume").length,0,"held Escape resumed the match");
  m.key("Escape"); assert.equal(m.calls("resume").length,1); assert.equal(m.calls("quit").length,0); m.lobby.dispose();
});
test("a press beside the Match Rules closes them and reaches nothing underneath",t=>{
  const m=menu(t); m.lobby.open("home"); m.press("rules"); const shade=m.el.querySelector(".rule-shade"), panel=m.el.querySelector(".rule-dialog"), before=m.log.length;
  m.click(panel); assert.ok(m.el.querySelector(".rule-dialog"),"the panel itself");
  m.el.onpointerdown({target:panel}); m.el.onclick({target:shade}); assert.ok(m.el.querySelector(".rule-dialog"),"a drag that ends outside");
  m.click(shade); assert.equal(m.el.querySelector(".rule-dialog"),null); assert.equal(m.lobby.screen,"home"); assert.ok(m.log.slice(before).every(([name])=>name==="party"),"something else ran"); m.lobby.dispose();
});
test("a gamepad button held from the match does not press the first menu button",t=>{
  const m=menu(t), pad={axes:[0,0],buttons:Array.from({length:17},()=>({pressed:false}))}; m.pads.push(pad); pad.buttons[1].pressed=true;
  m.lobby.open("pause"); m.frame(); m.frame(); assert.equal(m.calls("resume").length,0); pad.buttons[1].pressed=false; m.frame(); pad.buttons[1].pressed=true; m.frame(); assert.equal(m.calls("resume").length,1); m.lobby.dispose();
});
test("old notices go when the player moves on, and confirmations go by themselves",t=>{
  t.mock.timers.enable({apis:["setTimeout"]}); const m=menu(t); m.lobby.open("home");
  const failed="The connection to the match was lost.", say=(status,more)=>m.lobby.update({status,...more});
  for (const go of [()=>m.press("page:settings"),()=>m.press("page:loadout"),()=>m.press("page:career"),()=>m.key("Escape"),()=>m.press("queue:online"),()=>m.press("play")]) {
    if (!m.find("play") && go.toString().includes("play\"")) m.press("queue:local");
    say(failed); assert.equal(m.status,failed); go(); assert.equal(m.status,"",go.toString());
  }
  // A match, a pause or a new visit starts without it.
  say(failed); m.lobby.load({map:"depot",mode:"tdm"}); assert.equal(m.status,""); say(failed); m.lobby.close(); m.lobby.open("home"); assert.equal(m.status,"");
  say(failed); t.mock.timers.tick(60_000); assert.equal(m.status,failed,"an error waits until it was read");
  for (const text of ["Cloud synced","Spectator link copied","Invite link copied. Send it to your friend, then start the match."]) for (const more of [{},{sync:"Synced"}]) {say(text,more);assert.equal(m.status,text);t.mock.timers.tick(5000);assert.equal(m.status,"",text);}
  say("Cloud synced"); t.mock.timers.tick(3000); say(failed); t.mock.timers.tick(3000); assert.equal(m.status,failed,"the timer of the last notice took this one"); m.lobby.dispose();
});
test("the party stays on one line through Home, Loadout, Career and Settings, and sees every change",async t=>{
  const k=parties(); let party; const ann=person(), m=menu(t,{party:next=>next?party.sync(next):party.sync(null),change:()=>party.update()},ann);
  party=createParty({url:()=>"https://api.test",WebSocketImpl:k.Line,timers:k.timers,now:()=>k.now,onChange:squad=>m.lobby.update({party:squad}),
    self:()=>({name:ann.name,look:ann.look,gun:ann.loadout.primary,build:ann.loadout.builds[ann.loadout.primary],camo:"factory"})});
  const ben=k.player("Ben"); m.lobby.update({queue:"online",room:"ALPHA"}); m.lobby.open("home"); await k.run(600); ben.party.sync({room:"ALPHA",plan}); await k.run(600);
  assert.match(m.el.querySelector(".squad-bar").textContent,/SQUAD 2\/4/); const seen=()=>ben.party.squad.members[0], drops=ben.seen.length;
  m.press("page:loadout"); m.press("class:smg"); m.press("gun:wasp"); assert.equal(seen().gun,"wasp"); m.press("pane:parts"); m.press("part:optic:reflex"); assert.equal(seen().build.optic,"reflex");
  m.press("slot:operator"); m.press("inspect:7"); m.press("default"); assert.equal(seen().look,7);
  for (const to of ["career","settings","loadout","home"]) {m.press("page:"+to);await k.run(40_000);assert.ok(party.connected,to);assert.equal(names(ben),"Ann",to);}
  assert.equal(k.lines.length,2,"nobody dialled again"); assert.ok(ben.seen.slice(drops).every(s=>s?.count===2),"never gone, not even for a moment");
  assert.match(m.el.querySelector(".squad-bar").textContent,/SQUAD 2\/4/); m.lobby.load({map:"depot",mode:"tdm"}); assert.equal(names(ben),"","a match does leave"); m.lobby.dispose(); ben.party.close(); assert.equal(k.jobs.size,0);
});
test("long names and codes reach the page whole and escaped",t=>{
  const m=menu(t,{},person({name:"<W".repeat(8)})); m.lobby.open("home"); m.press("page:career"); assert.equal(m.el.querySelector(".crest h2").textContent,"<W".repeat(8)); assert.equal(m.el.querySelector("w"),null); m.lobby.dispose();
});
test("the sheet keeps the menus reachable on a short phone",async t=>{
  const m=menu(t); m.lobby.open("home"); const css=m.document.querySelector("style[data-blockzero]").textContent.replace(/\s+/g," ");
  assert.match(css,/@container \(height < 480px\) and \(width >= 480px\) \{ & \.pause\{display:grid;grid-template-columns:repeat\(2/,"ten pause buttons in two columns");
  assert.match(css,/& main\{[^}]*overflow:auto/); assert.match(css,/\.rule-dialog\{[^}]*max-height:100%/); assert.match(css,/\.rule-dialog \.bz-rules\{overflow:auto/); assert.match(css,/\.rule-dialog \.cta\{[^}]*flex:none/);
  assert.match(css,/\.preferences \.tabs\{[^}]*overflow-x:auto/); assert.match(css,/\.slot-row\{display:grid;grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/); assert.doesNotMatch(css,/bind:ping/,"the key of a ping is written once");
  assert.equal(css.split("{").length,css.split("}").length,"balanced"); m.lobby.dispose();
});

// The game around the menu ---------------------------------------------------------
test("party waits for a playable map and all friends before joining the FPS room",async t=>{
  t.mock.method(console,"warn",()=>{});
  const web=page(t), root=web.document.createElement("div"), order=[];
  web.root.append(root);
  replace(t,{requestAnimationFrame:f=>setTimeout(()=>f(0),1),fetch:async()=>new Response(null,{status:404})});
  const theatre={lobby:true,post:null,world:mapWorld(),configure() {},showHero:async()=>false,
    warm:async()=>order.push("warm"),attach() {},render() {}};
  const game=createLive({root,canvas:new EventTarget(),stage:{resize() {},draw() {}},
    profile:{data:person(),change() {},dispose() {}},sound:null,theatre:()=>theatre,account:null,
    useMap:async map=>order.push(map),netplay:async ({room})=>{order.push(room);throw Error("test ends at join");}});
  game.open("home");
  const plan={mode:"tdm",map:"testsite"};
  const ready=Promise.withResolvers(), start=Promise.withResolvers();
  const joined=game.connect({...plan,waitForParty(){ready.resolve();return start.promise;}});
  await Promise.race([ready.promise,joined]);
  assert.deepEqual(order,["testsite","warm"]);
  start.resolve({room:"friends"});
  await joined;
  assert.deepEqual(order,["testsite","warm","friends"]);
  order.length=0;
  await game.connect({...plan,waitForParty:async()=>null});
  assert.deepEqual(order,["testsite","warm"],"leaving while waiting never falls back to a public match");
  game.dispose();
});
for(const map of ["testsite","depot"])test(`a party prepares each map once and draws the live ${map} match before control`,async t=>{
  const {createMatch}=await import("../src/games/blockzero/sim.js");
  const web=page(t),root=web.document.createElement("div"),world=mapWorld(),data=person();
  web.root.append(root);
  replace(t,{requestAnimationFrame:f=>setTimeout(()=>f(0),1),fetch:async()=>new Response(null,{status:404})});
  web.document.defaultView=Object.assign(web.window,web.document.defaultView);
  replace(t,{innerWidth:390,innerHeight:810});
  let warmups=0,attached,live,drawn;
  const theatre={lobby:true,post:null,world,configure(){},showHero:async()=>false,
    warm:async()=>{warmups++},attach(match){attached=match},render(){}};
  const game=createLive({root,canvas:new EventTarget(),stage:{resize(){},draw(){drawn=attached}},
    profile:{data,change(){},dispose(){}},sound:null,theatre:()=>theatre,account:null,
    useMap:async id=>{theatre.world=mapWorld(id)},netplay:async()=>{
      live=createMatch({world:mapWorld(map),mode:"tdm",seed:2,difficulty:"standard",player:{name:data.name,loadout:data.loadout}});
      return {match:live,id:0,close(){}};
    }});
  try{
    game.open("home");
    await game.connect({mode:"tdm",map:"testsite",waitForParty:async()=>({room:"friends"})});
    assert.equal(warmups,map==="testsite"?1:2);
    assert.ok(live && attached===live && drawn===live);
    assert.equal(game.state,"match");
  }finally{game.dispose()}
});
test("a match that cannot start says so once, and the next start begins clean",async t=>{
  t.mock.method(console,"warn",()=>{}); const web=page(t), data=person(), root=web.document.createElement("div"); web.root.append(root);
  replace(t,{requestAnimationFrame:f=>setTimeout(()=>f(0),1),fetch:async()=>new Response(null,{status:404})});
  const stage={lobby:true,post:null,world:{id:"testsite"},configure() {},showHero:async()=>false,warm:async()=>{},attach() {},render() {}};
  const game=createLive({root,canvas:new EventTarget(),stage:{resize() {},draw() {}},profile:{data,change() {},dispose() {}},sound:null,theatre:()=>stage,useMap:async()=>{throw Error("no map");},account:null});
  const find=action=>game.lobby?.el?.querySelector?.(`[data-do="${action}"]`)??root.querySelector(`[data-do="${action}"]`), press=action=>root.querySelector(".lobby").onclick({target:find(action),clientX:0}), status=()=>root.querySelector(".lobby [role=status]").textContent;
  game.open("home"); press("play"); await later(80); assert.equal(root.dataset.live,"lobby","the page is a lobby again"); assert.equal(game.state,"lobby"); assert.notEqual(status(),""); press("page:settings"); assert.equal(status(),"");
  // The server browser cannot load here. That is a message, not an unhandled error, and the lobby stays.
  press("page:home"); press("queue:online"); press("servers"); await later(20); assert.match(status(),/Couldn’t open multiplayer/); assert.equal(root.querySelector(".lobby").hidden,false); press("page:home"); assert.equal(status(),""); game.dispose();
});

// The server browser -------------------------------------------------------------
function servers(t,{respond=()=>({servers:[]}),initial}={}) {
  const web=page(t), log=[], joins=[];
  const account={embedded:false,listen(cb) {cb(null);return ()=>{};},current:()=>null,signInHref:()=>"https://app.test/connect",sendHostMessage() {}};
  replace(t,{FormData:class {constructor(form) {this.form=form;} *[Symbol.iterator]() {for (const n of this.form.querySelectorAll("input,select")) if (n.name && (n.type!=="radio" || n.checked)) yield [n.name,n.value];}}});
  const b=createFpsLobby({root:web.root,win:web.window,account,url:"https://api.test",hidden:true,autoJoin:false,initial,storage:{getItem:()=>null,setItem() {},removeItem() {}},onBack:()=>log.push("back"),onProfile:p=>log.push(p),onJoin:async o=>{joins.push(o);},
    fetchImpl:async(url,options)=>{const out=await respond(new URL(url).pathname,options.body && JSON.parse(options.body));return Response.json(out.error?{error:out.error}:out,{status:out.status??200});}});
  const ui=web.root.children.at(-1).shadow; t.after(()=>b.destroy());
  return {...web,b,log,joins,$:q=>ui.querySelector(q),host:web.root.children.at(-1)};
}
const rules={difficulty:"hardened",botCount:7,minutes:10,target:100,health:150,respawn:1.5,weapons:"all",headshots:false,friendlyFire:false,radar:"normal",regeneration:true};
test("server browser: Escape closes a dialog first, then the browser, and says so once",async t=>{
  const s=servers(t); s.b.show(rules,"tdm",false,"depot"); assert.equal(s.host.hidden,false); assert.equal(s.document.activeElement,s.$("#back"));
  s.$("#create").onclick(); assert.ok(s.$("#setup").open); assert.ok(s.key("Escape")); assert.equal(s.$("#setup").open,false); assert.equal(s.host.hidden,false); assert.deepEqual(s.log.filter(l=>l==="back"),[]);
  s.key("Escape",{repeat:true}); assert.equal(s.host.hidden,false,"a held key"); s.key("Escape"); assert.equal(s.host.hidden,true); assert.deepEqual(s.log.filter(l=>l==="back"),["back"]);
  assert.equal(s.key("Escape"),false,"a closed browser listens no more"); assert.equal(s.log.filter(l=>l==="back").length,1);
  // Beside the dialog closes it, inside does not, and neither does a drag from inside.
  s.b.show(rules,"tdm"); s.$("#create").onclick(); const d=s.$("#setup"); d.box={left:100,top:100,right:500,bottom:400,width:400,height:300};
  const at=(x,y,target=d)=>({target,clientX:x,clientY:y}); d.onpointerdown(at(200,200)); d.onclick(at(20,20)); assert.ok(d.open); d.onpointerdown(at(20,20)); d.onclick(at(20,20)); assert.equal(d.open,false); assert.equal(s.host.hidden,false);
});
test("server browser: it shows and uses the lobby's rules, bots, arena and privacy",async t=>{
  const s=servers(t); await s.b.sync.ready; s.b.sync.save({settings:{defaultRoomJoin:"open"}}); s.b.show(rules,"hardpoint",false,"depot"); const terms=s.$("#terms").textContent;
  assert.match(terms,/Hardened/i); assert.match(terms,/New servers:/); s.$("#create").onclick(); const fields=s.$("#setup form").elements;
  assert.deepEqual([fields.mode.value,fields.map.value],["hardpoint","depot"]); assert.equal(s.$('[data-rule="difficulty"]').value,"hardened"); assert.equal(s.$('[data-rule="botCount"]').value,"7");
  // A change here is the same preference as in the lobby.
  const field=s.$('[data-rule="difficulty"]'); field.value="expert"; s.$("#setup form").onchange({target:field}); assert.equal(s.b.sync.profile.settings.difficulty,"expert"); assert.match(s.$("#terms").textContent,/Expert/i);
  // Opened again with other rules, nothing of the last visit is left.
  s.b.tell("Old news"); s.b.hide(); assert.equal(s.$("#setup").open,false); s.b.show({...rules,difficulty:"beginner"},"tdm",false,"testsite"); assert.equal(s.$("#notice").textContent,""); assert.match(s.$("#terms").textContent,/Beginner/i);
});
test("server browser: a join that was cancelled opens nothing, and errors do not outlive the next step",async t=>{
  let answer; const s=servers(t,{respond:path=>path.endsWith("quickplay")?new Promise(done=>{answer=done;}):{servers:[]}}); s.b.show(rules,"tdm");
  s.$("#quick").onclick(); await later(5); assert.equal(s.$("#notice").textContent,"Connecting…"); s.key("Escape"); assert.equal(s.host.hidden,true);
  answer({roomId:"bz_eu_"+"0a".repeat(16),map:"depot",mode:"tdm",maxPlayers:12}); await later(5); assert.equal(s.joins.length,0,"joined after leaving");
  s.b.show(rules,"tdm"); assert.equal(s.$("#notice").textContent,""); s.$("#quick").onclick(); await later(5); answer({error:"No region is open",status:503}); await later(5); assert.equal(s.$("#notice").textContent,"No region is open");
  s.$("#map").onchange(); assert.equal(s.$("#notice").textContent,""); s.$("#quick").onclick(); await later(5); answer({roomId:"bz_eu_"+"0a".repeat(16),map:"depot",mode:"tdm",maxPlayers:12}); await later(5); assert.equal(s.joins.length,1); assert.equal(s.joins[0].map,"depot");
});

// The HUD ----------------------------------------------------------------------------
const gun={id:"bx14",name:"BX-14",mag:30,size:30,reserve:90}, ranking=[{id:1,name:"Ann",team:0,kills:0},{id:2,name:"Ben",team:1,kills:0},{id:3,name:"Cat",team:1,kills:0}];
const view=(more={})=>({me:1,team:0,mode:"tdm",alive:true,hp:100,time:300,matchTime:10,goal:75,score:[0,0],ranking,weapon:gun,other:{...gun,id:"m9"},tags:[],banked:[0,0,0],streak:0,frags:2,spread:1,ads:0,shield:0,overclock:0,uav:0,crosshair:"white",...more});
/** Everything the player may see right now, by class. */
const shown=(hud,layer)=>[...hud.el.querySelectorAll(".multi,.death,.supply-toast,.supply-use,.supply-field,.chute,.board,.telemetry,.redeploy,.ring-strip,.marker,.hit,.badge,.frag,.award,.medal,.arc,.amount,.ping").filter(n=>!n.hidden),...layer.hidden?[]:[layer]].map(n=>n.className);
function screen(t) {
  t.mock.timers.enable({apis:["setTimeout"]}); const web=page(t), hud=createHud(web.root,{label:a=>({kind:"key",text:a}),on:{}}); hud.show(true); hud.device("kbm");
  return {web,hud,layer:web.root.querySelector(".honours"),
    /** Every prompt, popup and pin at once. */
    crowd() {
      hud.update(view({mode:"resurgence",battle:{alive:9,squads:3,left:60,phase:1,active:true,squadSize:2,canOpen:true,fieldLeft:9},chute:80,pings:[{kind:"danger",distance:12,alpha:1,screen:{x:9,y:9}},{kind:"move",distance:4,alpha:1,screen:{x:50,y:9}}]}),.01);
      hud.event({type:"supplyInbound"}); for (const target of [2,3]) hud.event({type:"kill",id:1,target,weapon:"bx14",head:true,first:true});
      hud.event({type:"damage",id:2,damage:30,x:1,z:1,angle:1}); hud.event({type:"hit",id:1,target:2,damage:20,zone:"head"}); hud.event({type:"score",id:1,points:100,reason:"kill"});
    }};
}
for (const end of ["round","clearBanners"]) test("hud."+end+"() leaves no prompt, popup, pin, animation or timer",t=>{
  const {web,hud,layer,crowd}=screen(t); hud.event({type:"unlock",achievement:ACHIEVEMENTS[0].id}); hud.event({type:"rankup",rank:3,xp:50}); assert.equal(layer.hidden,false); crowd();
  const now=shown(hud,layer).join(" "); for (const name of ["multi","supply-toast","supply-use","supply-field","chute","ping danger","frag","award","medal","arc"]) assert.ok(now.includes(name),name+" is on screen: "+now);
  hud[end](); assert.deepEqual(shown(hud,layer),[]); assert.equal(hud.el.querySelectorAll(".ping").length,0,"pins stay in the page"); assert.deepEqual(hud.el.getAnimations({subtree:true}),[]);
  assert.equal(layer.children.length,0); t.mock.timers.tick(60_000); assert.deepEqual(shown(hud,layer),[],"a timer brought something back");
  // The next match starts with a new chain, and everything can come again.
  hud.update(view({matchTime:11}),.01); assert.deepEqual(shown(hud,layer),[]); hud.event({type:"kill",id:1,target:2,weapon:"bx14"}); assert.ok(!shown(hud,layer).includes("multi"),"a chain across two rounds"); crowd(); assert.ok(shown(hud,layer).includes("multi")); assert.equal(hud.el.querySelectorAll(".ping").length,2);
  hud.dispose(); assert.equal(web.root.querySelector(".hud"),null); assert.equal(web.root.querySelector(".honours"),null);
});
test("the death recap belongs to one death",t=>{
  const {hud,layer}=screen(t), death=hud.el.querySelector(".death"), gunLine=()=>death.querySelector("div").hidden; hud.update(view(),.01);
  hud.update(view({alive:false,hp:0,respawn:3,killer:{name:"Ben",weapon:"bx14",distance:12}}),.01); assert.equal(death.hidden,false); assert.equal(gunLine(),false); assert.match(death.textContent,/Ben/);
  hud.round(); assert.equal(death.hidden,true); hud.update(view({alive:false,hp:0,respawn:3}),.01); assert.match(death.textContent,/Environment/); assert.equal(gunLine(),true,"the gun of the last killer");
  hud.show(false); hud.show(true); assert.deepEqual(shown(hud,layer),[]); hud.dispose();
});
test("an unlock at the end of a match is still shown over the lobby",t=>{
  const {hud,layer,crowd}=screen(t); crowd(); hud.clearBanners(); hud.show(false); hud.event({type:"unlock",achievement:ACHIEVEMENTS[0].id}); assert.equal(layer.hidden,false);
  t.mock.timers.tick(10_000); assert.equal(layer.hidden,true); hud.dispose();
});
