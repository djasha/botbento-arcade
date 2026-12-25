// Wave 28B: the connection pill, the interrupted-line banner, the way back into a
// lost match, the squad's line in the lobby and "Copied ✓".
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {homedir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {build} from "vite";
import {FpsParty} from "../worker/fps-party.js";
import {RETRIES, createParty} from "../src/games/blockzero/party.js";
import {createLobby} from "../src/games/blockzero/lobby.js";
import {createLive} from "../src/games/blockzero/live.js";
import {createHud} from "../src/games/blockzero/hud.js";
import {createMatch} from "../src/games/blockzero/sim.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {cleanSettings} from "../src/games/blockzero/profile.js";
import {cleanBuild, defaultLoadout} from "../src/games/blockzero/weapons.js";
import {LOOKS} from "../src/games/blockzero/operators.js";

const later=(ms=0)=>new Promise(done=>setTimeout(done,ms));
function replace(t,values) {
  for (const [name,value] of Object.entries(values)) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
    t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
  }
}


// A document and a party line without a browser, as in the Wave 15A tests ------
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
const LOST="The connection to the match was lost.";
const telemetry=(more={})=>({rttMs:48,jitterMs:4,packetLossPct:0,delayMs:60,quality:"good",reconnecting:false,reconnectAttempt:0,...more});

// The pill and the banner ------------------------------------------------------
const gun={id:"bx14",name:"BX-14",mag:30,size:30,reserve:90}, ranking=[{id:1,name:"Ann",team:0,kills:0},{id:2,name:"Ben",team:1,kills:0}];
const view=(more={})=>({me:1,team:0,mode:"tdm",alive:true,hp:100,time:300,matchTime:10,goal:75,score:[0,0],ranking,weapon:gun,other:{...gun,id:"m9"},tags:[],banked:[0,0,0],streak:0,frags:2,spread:1,ads:0,shield:0,overclock:0,uav:0,crosshair:"white",...more});
function screen(t) {
  t.mock.timers.enable({apis:["setTimeout"]});
  const web=page(t), hud=createHud(web.root,{label:a=>({kind:"key",text:a}),on:{}}); hud.show(true); hud.device("kbm");
  const $=s=>hud.el.querySelector(s), net=$(".net"), banner=$(".line-banner");
  const [chips,fps,link]=net.children, [jitter,loss]=chips.children;
  return {web,hud,$,net,banner,chips,fps,link,jitter,loss,
    tick(more,dt=.016) {hud.update(view(more),dt);},
    /** What the pill says to the eye. */
    get pill() {return net.hidden?null:{fps:fps.hidden?null:fps.textContent,ms:link.hidden?null:link.textContent,bars:net.getAttribute("data-bars"),tone:net.getAttribute("data-tone"),chips:chips.hidden?[]:chips.children.filter(n=>!n.hidden).map(n=>n.textContent)};},
    get line() {return banner.hidden?null:banner.textContent;}};
}

test("pill: four bars and the round trip, coloured by the line's own verdict",t=>{
  const s=screen(t);
  for (const [quality,bars,tone] of [["excellent","4","good"],["good","3","good"],["fair","2","fair"],["poor","1","poor"]]) {
    s.tick({online:true,fps:59.6,ping:48.4,telemetry:telemetry({quality})});
    assert.deepEqual(s.pill,{fps:"60 FPS",ms:"48 ms",bars,tone,chips:[]},quality);
  }
  // The signal icon is four bars, and says nothing to a screen reader that the number does not.
  assert.equal(s.link.firstElementChild.children.length,4); assert.equal(s.link.firstElementChild.getAttribute("aria-hidden"),"true");
});

test("pill: with the FPS overlay off a clean line shows nothing and a bad one still warns",t=>{
  const s=screen(t), off=more=>({online:true,fps:null,ping:null,rtt:48,telemetry:telemetry(more)});
  s.tick(off()); assert.equal(s.pill,null);
  s.tick(off({jitterMs:20,packetLossPct:2,quality:"fair"})); assert.equal(s.pill,null,"the limits themselves are not yet degraded");
  s.tick(off({jitterMs:20.5})); assert.deepEqual(s.pill,{fps:null,ms:"48 ms",bars:"3",tone:"good",chips:["JITTER"]});
  s.tick(off({packetLossPct:6.4})); assert.deepEqual(s.pill.chips,["LOSS 6%"]);
  s.tick(off({jitterMs:31,packetLossPct:11,quality:"poor"})); assert.deepEqual(s.pill,{fps:null,ms:"48 ms",bars:"1",tone:"poor",chips:["JITTER","LOSS 11%"]});
  s.tick(off({quality:"poor"})); assert.deepEqual(s.pill,{fps:null,ms:"48 ms",bars:"1",tone:"poor",chips:[]});
  s.tick(off()); assert.equal(s.pill,null,"gone again");
});

test("pill: a match against bots has no signal, only what the overlay asks for",t=>{
  const s=screen(t);
  s.tick({fps:120,ping:null}); assert.deepEqual([s.pill.fps,s.pill.ms,s.pill.chips],["120 FPS",null,[]]);
  s.tick({fps:null,ping:null,telemetry:telemetry({quality:"poor",packetLossPct:40})}); assert.equal(s.pill,null,"telemetry counts only online");
  // An online match without telemetry keeps the plain number, without bars.
  s.tick({online:true,fps:60,ping:33}); assert.equal(s.pill.ms,"33 ms"); assert.equal(s.link.firstElementChild.hidden,true);
});

test("banner: interrupted while the line is down, restored for 1.8 seconds after",t=>{
  const s=screen(t), down=attempt=>({online:true,lost:true,fps:null,ping:null,rtt:null,telemetry:telemetry({quality:"poor",reconnecting:true}),reconnect:{state:"reconnecting",attempt,maxAttempts:6,nextRetryMs:2000}});
  s.tick({online:true,telemetry:telemetry()}); assert.equal(s.line,null); assert.equal(s.banner.getAttribute("role"),"status");
  s.tick(down(2)); assert.equal(s.line,"CONNECTION INTERRUPTED · Reconnecting 2/6…"); assert.equal(s.banner.classList.contains("restored"),false);
  assert.equal(s.net.hidden,false,"the pill stays up with the overlay off"); assert.equal(s.net.getAttribute("data-tone"),"poor");
  s.tick(down(3)); assert.equal(s.line,"CONNECTION INTERRUPTED · Reconnecting 3/6…");
  s.tick({online:true,telemetry:telemetry()}); assert.equal(s.line,"CONNECTION RESTORED"); assert.equal(s.banner.classList.contains("restored"),true);
  s.tick({online:true,telemetry:telemetry()},1.7); assert.equal(s.line,"CONNECTION RESTORED");
  s.tick({online:true,telemetry:telemetry()},.2); assert.equal(s.line,null);
  // A second drop starts over, and without a count the banner still says what it does.
  s.tick({online:true,lost:true}); assert.equal(s.line,"CONNECTION INTERRUPTED · Reconnecting…");
});

test("banner: still for reduced motion, and no confirmation after a match is decided",t=>{
  const s=screen(t);
  s.tick({online:true,lost:true,still:true}); assert.equal(s.banner.classList.contains("still"),true);
  s.tick({online:true,lost:true}); assert.equal(s.banner.classList.contains("still"),false);
  s.hud.event({type:"end",winner:0}); s.tick({online:true,lost:true}); assert.equal(s.line,null);
  s.hud.round(); s.tick({online:true}); assert.equal(s.line,null,"nothing to restore in the next round");
});

for (const end of ["round","clearBanners"]) test("banner: hud."+end+"() takes it down without a late confirmation",t=>{
  const s=screen(t);
  s.tick({online:true,lost:true}); assert.notEqual(s.line,null);
  s.hud[end](); assert.equal(s.line,null); s.tick({online:true}); assert.equal(s.line,null);
  s.tick({online:true,lost:true}); s.tick({online:true}); assert.equal(s.line,"CONNECTION RESTORED"); s.hud[end](); assert.equal(s.line,null);
});

// The squad's line -------------------------------------------------------------
const plan={map:"testsite",mode:"tdm",difficulty:"standard"};
function squadLine(t) {
  const web=browser(t), k=parties(), told=[];
  const me={name:"Ann",look:0,gun:"bx14",build:cleanBuild("bx14"),camo:"factory"};
  const party=createParty({url:()=>"https://api.test",self:()=>me,WebSocketImpl:k.Line,timers:k.timers,now:()=>k.now,onState:info=>told.push(info)});
  return {web,k,party,told,states:()=>told.map(i=>i.state+" "+i.attempt)};
}
test("party: state, attempt and onState follow the line, and retry() dials at once",async t=>{
  const {k,party,told,states}=squadLine(t);
  assert.deepEqual([party.state,party.attempt,party.retry()],["idle",0,false]);
  party.sync({room:"ALPHA",plan}); assert.equal(party.state,"connecting"); await k.run(700);
  assert.deepEqual([party.state,party.attempt],["connected",0]); assert.equal(party.retry(),false,"a good line is left alone");
  assert.deepEqual(told.at(-1),{state:"connected",attempt:0,maxAttempts:RETRIES.length,room:"ALPHA"});
  k.net.refuse=1006; k.last.drop(); assert.deepEqual([party.state,party.attempt],["reconnecting",1]);
  await k.run(120_000); assert.deepEqual([party.state,party.attempt],["offline",RETRIES.length]);
  const dialled=k.lines.length; await k.run(120_000); assert.equal(k.lines.length,dialled,"given up");
  // Still down: a fresh set of attempts.
  assert.equal(party.retry(),true); assert.equal(k.lines.length,dialled+1,"at once"); await k.run(1); assert.deepEqual([party.state,party.attempt],["reconnecting",1]);
  k.net.refuse=null; assert.equal(party.retry(),true); await k.run(1); assert.deepEqual([party.state,party.attempt],["connected",0]);
  assert.equal(party.squad.count,1,"alone in the room");
  party.sync(null); assert.equal(party.state,"idle"); assert.equal(told.at(-1).state,"idle");
  assert.deepEqual(states().filter((s,i,all)=>s!==all[i-1]).slice(0,4),["connecting 0","connected 0","reconnecting 1","reconnecting 2"]);
  assert.ok(states().includes("offline "+RETRIES.length));
  for (let i=1;i<told.length;i++) assert.notDeepEqual(told[i],told[i-1],"news only when something changed");
  party.close(); assert.equal(k.jobs.size,0);
});
test("party: a refusal is offline at once, and close() ends in idle",async t=>{
  const {k,party}=squadLine(t); k.net.refuse=4003; party.sync({room:"ALPHA",plan}); await k.run(700);
  assert.equal(party.state,"offline"); k.net.refuse=null; assert.equal(party.retry(),true); await k.run(1); assert.equal(party.state,"connected");
  party.close(); assert.deepEqual([party.state,party.attempt],["idle",0]); assert.equal(k.jobs.size,0);
});

// The lobby --------------------------------------------------------------------
function menu(t,on={}) {
  const web=page(t), calls=[], note=name=>(...a)=>{calls.push([name,...a]);};
  const lobby=createLobby(web.root,{profile:person(),maps,looks:LOOKS,label:()=>({kind:"key",text:"?"}),on:{change() {},party() {},preview() {},ready:note("ready"),reconnect:note("reconnect"),dismiss:note("dismiss"),retry:note("retry"),...on}});
  web.window.getSelection=()=>"";
  const {el}=lobby, find=action=>el.querySelector(`[data-do="${action}"]`);
  const click=n=>{assert.ok(n);el.onpointerdown({target:n,pointerType:"mouse",button:0,preventDefault() {}});el.onclick({target:n,clientX:0});};
  return {...web,lobby,el,calls,find,click,press(action) {click(find(action));},$:q=>el.querySelector(q),
    get status() {return el.querySelector("[role=status]").textContent;},named:name=>calls.filter(c=>c[0]===name).length};
}
const friend={id:2,name:"Ben",look:3,gun:"bx14",build:cleanBuild("bx14"),camo:"factory",ready:true,host:false};
const squad={selfId:1,hostId:1,host:true,ready:false,plan:null,count:2,members:[friend]};

test("lobby: the lost match offers Reconnect beside its status, and ✕ or the message puts it away",t=>{
  const m=menu(t); m.lobby.open("home"); assert.equal(m.$(".rejoin"),null);
  m.lobby.update({status:LOST,reconnect:true});
  assert.equal(m.$(".rejoin [role=status]").textContent,LOST); assert.equal(m.el.querySelectorAll("[role=status]").length,1,"one status line, not two");
  assert.equal(m.find("reconnect").textContent,"Reconnect"); assert.equal(m.find("forget").getAttribute("aria-label"),"Dismiss reconnect");
  m.press("reconnect"); assert.equal(m.named("reconnect"),1); assert.ok(m.$(".rejoin"),"the game decides when it goes");
  m.press("forget"); assert.equal(m.$(".rejoin"),null); assert.equal(m.named("dismiss"),1);
  m.lobby.update({status:LOST,reconnect:true}); m.click(m.$("[role=status]")); assert.equal(m.$(".rejoin"),null); assert.equal(m.named("dismiss"),2); assert.equal(m.status,"");
  // Other news can be put away without giving up the way back.
  m.lobby.update({status:"Invite link copied.",reconnect:true}); m.click(m.$("[role=status]")); assert.equal(m.status,""); assert.ok(m.$(".rejoin"));
  assert.equal(m.$(".rejoin .rejoin-label").textContent,"Match connection lost");
  m.lobby.close(); m.lobby.open("home"); assert.equal(m.$(".rejoin"),null,"closing the menu forgets it");
});

test("lobby: the squad's line is a dot, then Reconnecting, then Squad offline with Retry",t=>{
  const m=menu(t); m.lobby.open("home"); const link=state=>m.lobby.update({squadLink:{state,attempt:1,maxAttempts:6,room:"ALPHA"}});
  link("reconnecting"); assert.equal(m.$(".squad-bar"),null,"the local queue has no squad");
  m.press("queue:online");
  assert.match(m.$(".squad-bar.down").textContent,/Reconnecting squad…/); assert.equal(m.find("squadRetry"),null);
  assert.equal(m.$(".squad-bar [aria-live]").getAttribute("aria-live"),"polite");
  link("offline"); assert.match(m.$(".squad-bar.down.offline").textContent,/Squad offline/); m.press("squadRetry"); assert.equal(m.named("retry"),1);
  link("connecting"); assert.equal(m.$(".squad-bar"),null); assert.equal(m.$(".room .squad-dot"),null);
  link("connected"); assert.equal(m.$(".squad-bar"),null); assert.equal(m.$(".room .squad-dot").getAttribute("aria-label"),"Squad line connected");
  // With friends the dot sits in the squad bar.
  m.lobby.update({party:squad}); assert.equal(m.$(".room .squad-dot"),null); assert.equal(m.$(".squad-bar .squad-dot").getAttribute("aria-label"),"Connected");
  m.press("ready"); assert.equal(m.named("ready"),1);
  m.lobby.update({party:null}); link("reconnecting"); assert.equal(m.el.querySelectorAll(".squad-bar").length,1); assert.match(m.$(".squad-bar").textContent,/Reconnecting/);
  link("idle"); assert.equal(m.$(".squad-bar"),null); assert.equal(m.$(".home").classList.contains("squadded"),false);
});

test("lobby: a squad update does not take the room code from under the player's fingers",t=>{
  const m=menu(t); m.lobby.open("home"); m.press("queue:online"); const field=m.$('[data-field="room"]');
  for (const state of ["reconnecting","offline","connected"]) {m.lobby.update({squadLink:{state}}); assert.equal(m.$('[data-field="room"]'),field,state);}
});

test("lobby: Copy invite answers with Copied ✓ for a moment",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const m=menu(t), wrote=[]; m.window.navigator.clipboard.writeText=async text=>{wrote.push(text);};
  m.lobby.open("home"); m.press("queue:online"); const plain=m.find("copy").textContent;
  m.press("copy"); for (let i=0;i<5;i++) await null;
  assert.equal(wrote.length,1); assert.equal(m.find("copy").textContent,"Copied ✓"); assert.ok(m.find("copy").classList.contains("copied"));
  t.mock.timers.tick(1700); assert.equal(m.find("copy").textContent,"Copied ✓");
  t.mock.timers.tick(200); assert.equal(m.find("copy").textContent,plain); assert.equal(m.find("copy").classList.contains("copied"),false);
  // A clipboard that refuses promises nothing.
  m.window.navigator.clipboard.writeText=async()=>{throw Error("no");}; m.press("copy"); for (let i=0;i<5;i++) await null; assert.equal(m.find("copy").textContent,plain);
});

// The game: drop, offer, rejoin -------------------------------------------------
/** A stage that takes every call and draws nothing. */
function nothing(known={}) {
  const made=new Map(), fn=()=>{};
  const stub=new Proxy(fn,{get:(_,k)=>{
    if (k in known) return known[k];
    if (k===Symbol.toPrimitive) return ()=>0; if (k===Symbol.iterator) return function*() {}; if (k==="then") return undefined;
    if (!made.has(k)) made.set(k,nothing()); return made.get(k);
  },set:(_,k,v)=>{known[k]=v;return true;},apply:()=>undefined});
  return stub;
}
function game(t,{fail=()=>false}={}) {
  t.mock.method(console,"warn",()=>{});
  // Hooks run in the order they were added: the game goes before its page does.
  let live; t.after(()=>live?.dispose());
  const web=page(t), root=web.document.createElement("div"), data=person(), asked=[], sessions=[]; web.root.append(root);
  replace(t,{requestAnimationFrame:f=>setTimeout(()=>f(0),1),fetch:async()=>new Response(null,{status:404}),innerWidth:1280,innerHeight:720});
  web.document.defaultView=Object.assign(web.window,web.document.defaultView);
  const world=mapWorld(), stage={lobby:true,post:null,world,configure() {},showHero:async()=>false,warm:async()=>{},render() {},react:()=>[],
    attach(match,id) {stage.match=match;stage.viewer=id;},actors:new Map(),activePings:[],finish:null,scope:0,ear:{x:0,y:0,z:0,yaw:0,pitch:0,indoor:0}}, theatre=nothing(stage);
  live=createLive({root,canvas:new EventTarget(),stage:{resize() {},draw() {},camera:nothing({fov:75,aspect:16/9})},profile:{data,change() {},dispose() {}},sound:null,theatre:()=>theatre,account:null,
    useMap:async()=>{},netplay:async options=>{
      asked.push(options); if (fail(asked.length)) throw Error("no route");
      const session={match:createMatch({world,mode:"tdm",seed:2,difficulty:"standard",player:{name:data.name,loadout:data.loadout}}),id:0,close() {this.closed=true;},step() {},loadout() {},
        ping:52,status:"connected",telemetry:telemetry({rttMs:52})};
      sessions.push(session); return session;
    }});
  const $=q=>root.querySelector(q), find=action=>$(`.lobby [data-do="${action}"]`);
  return {live,root,asked,sessions,$,find,get session() {return sessions.at(-1);},
    press(action) {assert.ok(find(action),action);$(".lobby").onclick({target:find(action),clientX:0});},
    async drop() {sessions.at(-1).onlost(); await later(20);}};
}
const wanted={mode:"tdm",map:"testsite",room:"friends-1",team:2,voiceMode:"team",ticket:"pass-1",url:"https://api.test",maxPlayers:12};
const descriptor=o=>Object.fromEntries(Object.keys(wanted).map(k=>[k,o[k]]));

test("game: a lost match leaves one click back into the same room",async t=>{
  const g=game(t); g.live.open("home"); await g.live.connect({...wanted}); assert.equal(g.live.state,"match");
  await g.drop(); assert.equal(g.live.state,"lobby"); assert.ok(g.session.closed);
  assert.equal(g.$(".lobby [role=status]").textContent,LOST); assert.ok(g.find("reconnect"));
  g.press("reconnect"); assert.equal(g.$(".rejoin"),null,"the banner goes with the click"); await later(60);
  assert.equal(g.live.state,"match"); assert.equal(g.asked.length,2); assert.deepEqual(descriptor(g.asked[1]),descriptor(g.asked[0])); assert.deepEqual(descriptor(g.asked[1]),wanted);
  // It can be lost and found again.
  await g.drop(); g.press("reconnect"); await later(60); assert.equal(g.asked.length,3); assert.equal(g.live.state,"match");
});

test("game: a rejoin that does not get through keeps the offer",async t=>{
  const g=game(t,{fail:n=>n===2}); g.live.open("home"); await g.live.connect({...wanted}); await g.drop();
  g.press("reconnect"); await later(60); assert.equal(g.live.state,"lobby"); assert.match(g.$(".lobby [role=status]").textContent,/Could not reach the match server/); assert.ok(g.find("reconnect"));
  g.press("reconnect"); await later(60); assert.equal(g.live.state,"match"); assert.equal(g.asked.length,3); assert.deepEqual(descriptor(g.asked[2]),wanted);
});

for (const [name,away] of [["dismissing it",g=>g.press("forget")],["opening the server browser",async g=>{g.press("queue:online");g.press("servers");await later(30);}],["starting a bot match",async g=>{void g.live.start();await later(60);}]])
  test("game: "+name+" forgets the lost match for good",async t=>{
    t.mock.method(console,"error",()=>{});
    const g=game(t); g.live.open("home"); await g.live.connect({...wanted}); await g.drop(); assert.ok(g.find("reconnect"));
    await away(g); assert.equal(g.find("reconnect"),null); g.live.open("home"); assert.equal(g.find("reconnect"),null); assert.equal(g.asked.length,1);
  });

test("game: a match left on purpose, or one that never started, offers nothing",async t=>{
  const g=game(t,{fail:n=>n===1}); g.live.open("home"); await g.live.connect({...wanted}); assert.equal(g.find("reconnect"),null,"never got in");
  await g.live.connect({...wanted}); g.live.close(); g.live.open("home"); assert.equal(g.find("reconnect"),null);
});

test("game: the line's telemetry and its attempts reach the HUD",async t=>{
  const g=game(t); g.live.open("home"); await g.live.connect({...wanted});
  const frame=()=>g.live.frame(1/60), net=()=>g.$(".hud .net"), banner=()=>g.$(".hud .line-banner");
  Object.assign(g.session.telemetry,{quality:"poor",jitterMs:40,packetLossPct:9}); frame();
  assert.equal(net().hidden,false); assert.match(net().textContent,/JITTER/); assert.match(net().textContent,/LOSS 9%/); assert.equal(net().getAttribute("data-tone"),"poor");
  g.session.status="reconnecting"; g.session.onconnection({state:"reconnecting",attempt:2,maxAttempts:6,nextRetryMs:1000}); frame();
  assert.equal(banner().hidden,false); assert.equal(banner().textContent,"CONNECTION INTERRUPTED · Reconnecting 2/6…");
  g.session.status="connected"; g.session.onconnection({state:"connected",attempt:2,maxAttempts:6,nextRetryMs:0}); frame();
  assert.equal(banner().textContent,"CONNECTION RESTORED");
  // The next drop does not borrow the last one's count.
  g.session.status="reconnecting"; frame(); assert.equal(banner().textContent,"CONNECTION INTERRUPTED · Reconnecting…");
});

// Both screens in a real browser, on the processor ------------------------------
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
const flags=["--headless","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--no-first-run","--disable-background-networking"];
const SIZES=[[1920,1080,false],[1280,720,false],[390,844,true],[320,568,true],[844,390,true]];
const entry=`
  import { createHud } from "/src/games/blockzero/hud.js";
  import { createLobby } from "/src/games/blockzero/lobby.js";
  import { createInput } from "/src/games/blockzero/input.js";
  import { cleanSettings } from "/src/games/blockzero/profile.js";
  import { defaultLoadout } from "/src/games/blockzero/weapons.js";
  import { LOOKS } from "/src/games/blockzero/operators.js";
  const touch=location.hash==="#touch", root=document.querySelector("main"), where=innerWidth+"x"+innerHeight+" ";
  const errors=[]; addEventListener("error",e=>errors.push(String(e.message))); const report=console.error; console.error=(...a)=>{ errors.push(a.join(" ")); report(...a); };
  const check=(ok,name)=>{ if(!ok) throw Error(where+name); };
  const box=n=>n.getBoundingClientRect(), shown=n=>!!n && !n.closest("[hidden]") && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const meet=(p,q)=>p.right>q.left+.5 && q.right>p.left+.5 && p.bottom>q.top+.5 && q.bottom>p.top+.5;
  const inside=n=>{ const p=box(n); return p.left>=-.5 && p.right<=innerWidth+.5 && p.top>=-.5 && p.bottom<=innerHeight+.5; };
  const json=n=>{ const p=box(n); return JSON.stringify([Math.round(p.left),Math.round(p.top),Math.round(p.right),Math.round(p.bottom)]); };
  const clear=(a,b,name)=>check(!(shown(a)&&shown(b)&&meet(box(a),box(b))),name+" "+(a&&json(a))+" "+(b&&json(b)));
  const flat=name=>check(document.documentElement.scrollWidth<=innerWidth && root.scrollWidth<=root.clientWidth,name+" scrolls sideways "+document.documentElement.scrollWidth);
  const settle=()=>{ for(const a of document.getAnimations()) try{ a.finish(); }catch{} };
  (async()=>{ try {
    const canvas=document.createElement("canvas"); root.append(canvas);
    const input=createInput({element:canvas,settings:{keys:{}},initialDevice:touch?"touch":"kbm",onDevice:k=>hud.device(k)});
    const hud=createHud(root,{label:input.label,touch,on:{}}); hud.show(true); hud.device(touch?"touch":"kbm");
    const $=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)];
    if(touch) $(".bz-touch").hidden=false;
    const ranking=[{id:1,team:0,name:"Viper",kills:5},{id:2,team:1,name:"Rook_The_Unreasonably_Long_Name",kills:4}];
    const tel={rttMs:96,jitterMs:4,packetLossPct:0,quality:"good"};
    const view={alive:true,hp:100,team:0,me:1,mode:"tdm",ffa:false,time:599,matchTime:10,score:[8,9],goal:75,ranking,weapon:{id:"bx14",mag:24,size:30,reserve:90,name:"BX-14"},other:{id:"m9"},frags:1,streak:1,banked:[0,0,0],tags:[],spread:8,ads:0,climb:0,above:0,online:true,fps:60,ping:96,telemetry:tel};
    const tick=(t=.016)=>hud.update(view,t), net=$(".net"), banner=$(".line-banner");
    const meets=(node,name)=>{ for(const s of [".match>div:first-child",".match small",".match p",".sweep",".ring-strip",".corner button",".feed .frag",".radio",".vitals",".arsenal",".aim",".death",".watch-bar",".staging"]) for(const n of all(".hud "+s)) clear(node,n,name+" meets "+s); };
    function placed(name) {
      settle();
      for(const n of [net,banner]) if(shown(n)) check(inside(n),name+" off screen "+json(n));
      if(shown(net)) meets(net,name+" pill");
      if(shown(banner)) { meets(banner,name+" banner"); for(const s of [".medal",".multi",".net"]) for(const n of all(".hud "+s)) clear(banner,n,name+" banner meets "+s); }
      flat(name);
    }
    /** Frames on which nothing changed must not touch the pill or the banner. */
    function still(name) {
      tick(); settle(); const seen=new MutationObserver(()=>{}), what={subtree:true,childList:true,attributes:true,characterData:true};
      seen.observe(net,what); seen.observe(banner,what); for(let i=0;i<60;i++) tick();
      const records=seen.takeRecords(); seen.disconnect(); check(!records.length,name+" rewrote "+records.map(r=>r.type+" "+r.target.nodeName+" "+r.attributeName));
    }
    tick(); check(shown(net),"pill with the overlay on"); placed("clean"); still("clean");
    Object.assign(tel,{jitterMs:31,packetLossPct:11,quality:"fair"}); tick(); check(net.textContent.includes("LOSS 11%") && net.textContent.includes("JITTER"),"chips "+net.textContent);
    check(getComputedStyle(net.querySelector(".net-link")).color==="rgb(255, 207, 107)","amber "+getComputedStyle(net.querySelector(".net-link")).color);
    placed("degraded"); still("degraded");
    for(const [quality,rgb] of [["excellent","rgb(79, 233, 218)"],["poor","rgb(255, 107, 107)"]]) { tel.quality=quality; tick(); check(getComputedStyle(net.querySelector(".net-link")).color===rgb,quality+" "+getComputedStyle(net.querySelector(".net-link")).color); }
    // The drop, with a medal and a multi-kill above the banner.
    Object.assign(view,{lost:true,reconnect:{attempt:2,maxAttempts:6}});
    hud.event({type:"kill",id:1,target:2,weapon:"bx14",zone:"head",head:true,first:true,streak:1}); tick(.05); hud.event({type:"kill",id:1,target:2,weapon:"bx14",zone:"head",streak:2}); tick(.3);
    check(shown(banner) && banner.textContent.includes("Reconnecting 2/6"),"banner "+banner.textContent);
    check(Math.abs((box(banner).left+box(banner).right)/2-innerWidth/2)<2,"centred "+json(banner));
    check(getComputedStyle(banner).pointerEvents==="none","blocks nothing");
    placed("interrupted"); still("interrupted");
    tick(9); tick(2); placed("interrupted alone");
    // Dead: the banner leaves the card and the spectator bar alone.
    Object.assign(view,{alive:false,hp:0,respawn:3,killer:{name:"Rook_The_Unreasonably_Long_Name",operator:"Warden",weapon:"bx14",zone:"head",distance:34,id:2}}); tick(); check(shown(banner),"banner while dead"); placed("dead");
    view.watch={name:"Kestrel",operator:"Warden",mode:"3P",hp:72,maxHp:100,weapon:"BX-14",ammo:"24 / 90",ride:"",record:"K/D 7 / 2"}; tick(); placed("spectating");
    Object.assign(view,{alive:true,hp:100,respawn:0,watch:null,killer:null,lost:false,reconnect:null}); tick();
    check(shown(banner) && banner.textContent==="CONNECTION RESTORED" && getComputedStyle(banner).color==="rgb(155, 250, 238)","restored in mint "+getComputedStyle(banner).color);
    placed("restored"); tick(2); check(!shown(banner),"confirmation leaves");
    Object.assign(tel,{jitterMs:2,packetLossPct:0,quality:"good"}); Object.assign(view,{fps:null,ping:null,rtt:96}); tick(); check(!shown(net),"a clean line stays quiet");
    hud.dispose(); input.dispose();

    // The lobby after the drop.
    const person={name:"Viper",look:0,settings:cleanSettings(),xp:0,stats:{},loadout:defaultLoadout()};
    const lobby=createLobby(root,{profile:person,maps:[{id:"testsite",name:"Test Site"}],looks:LOOKS,label:()=>({kind:"key",text:"?"}),on:{change(){},party(){},preview(){}}});
    lobby.open("home"); const el=lobby.el, q=s=>el.querySelector(s), press=a=>q('[data-do="'+a+'"]').click();
    press("queue:online"); await new Promise(r=>setTimeout(r,50));
    lobby.update({status:"The connection to the match was lost.",reconnect:true,squadLink:{state:"offline"}});
    await new Promise(r=>setTimeout(r,200)); settle();
    const rejoin=q(".rejoin"), again=q('[data-do="reconnect"]'), retry=q('[data-do="squadRetry"]');
    check(shown(rejoin) && inside(rejoin),"rejoin bar "+(rejoin&&json(rejoin)));
    check(shown(again) && inside(again) && box(again).height>=34,"Reconnect button "+json(again));
    const under=document.elementFromPoint((box(again).left+box(again).right)/2,(box(again).top+box(again).bottom)/2); check(again.contains(under),"Reconnect is covered by "+under?.outerHTML.slice(0,80));
    for(const n of el.querySelectorAll("nav button,nav a,.cta,.map-card,.squad-bar")) clear(rejoin,n,"rejoin meets "+n.className);
    check(rejoin.scrollWidth<=rejoin.clientWidth+1,"rejoin overflows");
    check(retry && shown(retry),"squad Retry");
    const bar=q(".squad-bar"); bar.scrollIntoView({block:"nearest"}); check(box(bar).left>=-.5 && box(bar).right<=innerWidth+.5,"squad bar "+json(bar));
    for(const n of bar.querySelectorAll("strong,button")) check(n.scrollWidth<=n.clientWidth+1,"squad bar text clipped "+n.textContent);
    flat("lobby");
    check(errors.length===0,"errors: "+errors.join(" | "));
    lobby.dispose(); parent.postMessage("PASS","*");
  } catch(e) { parent.postMessage(where+e.message+"\\n"+e.stack,"*"); } })();`;

test("pill, banner, rejoin bar and squad line fit at 1920, 1280, 390, 320 and sideways",{skip:!chrome,timeout:300000},async()=>{
  const [{output:[chunk]}]=await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
    plugins:[{name:"w28b",resolveId:id=>id.endsWith("w28b-entry")?"\0w28b-entry":null,load:id=>id==="\0w28b-entry"?entry:null}],
    build:{write:false,lib:{entry:"w28b-entry",formats:["iife"],name:"W28b"}}});
  const home=join(homedir(),".cache","botbento-scratch"); mkdirSync(home,{recursive:true});
  const dir=mkdtempSync(join(home,"bz-28b-"));
  try {
    writeFileSync(join(dir,"frame.html"),`<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%}</style><main style="position:absolute;inset:0;overflow:hidden"></main><script>${chunk.code.replaceAll("</script","<\\/script")}</script>`);
    writeFileSync(join(dir,"index.html"),`<!doctype html><meta charset="utf-8"><body><script>const said=[]; onmessage=e=>{ said.push(e.data); if(said.length===${SIZES.length}) document.body.textContent=said.every(s=>s==="PASS")?"ALL PASS":said.filter(s=>s!=="PASS").join("\\n"); };</script>
      ${SIZES.map(([w,h,touch])=>`<iframe width="${w}" height="${h}" style="border:0" src="frame.html${touch?"#touch":""}"></iframe>`).join("")}</body>`);
    const html=execFileSync(chrome,[...flags,"--window-size=1920,1080","--virtual-time-budget=12000","--user-data-dir="+join(dir,"user"),"--dump-dom",pathToFileURL(join(dir,"index.html")).href],
      {env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1",CUDA_VISIBLE_DEVICES:""},timeout:240000,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:3e7});
    assert.match(html,/<body>ALL PASS<\/body>/,html.slice(html.indexOf("<body>"),html.indexOf("<body>")+3000));
  } finally {rmSync(dir,{recursive:true,force:true});}
});
