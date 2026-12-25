// Wave 27B: the MELEE tab, rain you hear where you see it, and who gets the credit for a blade or a wreck.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import { build } from "vite";
import { createAnnouncer } from "../src/games/blockzero/announcer.js";
import { createSound } from "../src/games/blockzero/audio.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { BTN, createMatch } from "../src/games/blockzero/sim.js";
import { createTheatre } from "../src/games/blockzero/theatre.js";
import { createWeather } from "../src/games/blockzero/weather.js";

const WET = ["verdantnexus", "neorebirth", "neonquay", "chromehelix"];
const DRY = ["canyonoutpost", "coastalmeridian", "froststation", "citadelruins", "spiredistrict", "depot", "skydeck", "testsite"];

// Who gets the credit -----------------------------------------------------------
const idle = { yaw: 0, pitch: 0, moveX: 0, moveZ: 0, buttons: 0, slot: -1, streak: -1 };
/** Players 0 and 1 are blue, 2 is red. Nobody moves unless told to. */
const fixture = (mode = "tdm") => createMatch({ world: mapWorld("neorebirth"), mode,
  roster: [0, 0, 1].map((team, id) => ({ id, team, bot: false, loadout: { primary: "bx14" } })) });
const advance = (m, seconds, commands = {}) => { const out = []; for (let i = 0; i < Math.round(seconds * 120); i++) { m.step(commands); out.push(...m.drain()); } return out; };
const kills = events => events.filter(e => e.type === "kill");
/** What your own radio says about it. */
const radio = (e, view = {}) => { const r = createAnnouncer({ synth: () => null }); r.event(e, { me: 0, team: 0, ffa: false, ranking: [{ id: 0, team: 0 }, { id: 1, team: 0 }, { id: 2, team: 1 }], ...view }); return r.waiting; };

test("a quick slash from a gun is a blade kill, and the gun is back in hand", () => {
  const m = fixture(), [me, , foe] = m.list;
  advance(m, .5);
  Object.assign(foe, { x: me.x, y: me.y, z: me.z - 1.4, yaw: 0, shield: 0, hp: 100 }); Object.assign(me, { yaw: 0, pitch: 0 });
  const events = advance(m, .4, { 0: { ...idle, buttons: BTN.melee }, 2: idle }), [kill] = kills(events);
  assert.equal(kill?.weapon, "melee"); assert.equal(kill.id, 0); assert.equal(kill.target, 2);
  assert.equal(me.knife, false, "the blade was never drawn"); assert.equal(me.guns[me.gun].id, "bx14");
  assert.deepEqual(radio({ ...kill, first: false }), ["bladeKill"]);
  m.credit(kill); assert.equal(kill.weapon, "melee", "asking twice changes nothing");
});

test("a directory room names the gun behind a blade kill: the match works out the blade", () => {
  const m = fixture(), [me, , foe] = m.list;
  Object.assign(foe, { x: me.x, y: me.y, z: me.z - 2 });
  const told = (more, set = {}) => { Object.assign(me, { knife: false, melee: 0 }, set); return m.credit({ type: "kill", id: 0, target: 2, weapon: "bx14", ...more }).weapon; };
  assert.equal(told({}, { melee: .3 }), "bx14", "other rooms and offline matches name the weapon themselves");
  m.directoryMode = "tdm";
  assert.equal(told({}, { melee: .3 }), "melee", "quick slash");
  assert.equal(told({}, { knife: true }), "melee", "drawn blade");
  assert.equal(told({}), "bx14", "an ordinary shot");
  assert.equal(told({ head: true }, { melee: .3 }), "bx14", "a blade has no headshot");
  assert.equal(told({ weapon: "frag" }, { melee: .3 }), "frag"); assert.equal(told({ weapon: "gl40" }, { melee: .3 }), "gl40");
  assert.equal(told({ self: true }, { melee: .3 }), "bx14");
  foe.x += 9; assert.equal(told({}, { melee: .3 }), "bx14", "out of any blade's reach");
});

/** Blows up a rover after `before` had its way with it. Returns the explosion. */
function wreck(before = () => {}) {
  const m = fixture(), v = m.vehicles.find(v => !v.air);
  const board = p => { Object.assign(p, { x: v.x + 3, y: v.y, z: v.z, shield: 0, wait: 0 }); assert.ok(m.fleet.request(p, 1)); assert.equal(p.ride, v); };
  before(m, board, v); m.drain();
  m.fleet.damage(v, m.list[0], 9999);
  const e = m.drain().find(e => e.type === "explode" && e.kind === "vehicle");
  assert.equal(e?.owner, 0); return e;
}
test("a wreck counts as a takedown only with an enemy aboard or just out", () => {
  assert.equal(wreck().crewed, false, "an empty parked car");
  assert.equal(wreck((m, board) => board(m.list[2])).crewed, true, "shot in the tick they got in");
  assert.equal(wreck((m, board) => { board(m.list[2]); advance(m, 1); }).crewed, true, "enemy at the wheel");
  const left = seconds => (m, board) => { board(m.list[2]); advance(m, .5); assert.ok(m.fleet.exit(m.list[2])); advance(m, seconds); };
  assert.equal(wreck(left(5)).crewed, true, "bailed out 5 s ago");
  assert.equal(wreck(left(7)).crewed, false, "abandoned 7 s ago");
  assert.equal(wreck((m, board) => { board(m.list[1]); advance(m, .5); assert.ok(m.fleet.exit(m.list[1])); advance(m, .5); }).crewed, false, "a teammate's parked car");
});

test("a room that does not say who sat in a wreck is filled in from what this side saw", () => {
  const m = fixture(), v = m.vehicles.find(v => !v.air), boom = more => m.credit({ type: "explode", kind: "vehicle", owner: 0, x: v.x + 2, y: v.y + 1, z: v.z, ...more }).crewed;
  assert.equal(boom(), false);
  Object.assign(m.list[2], { x: v.x + 3, y: v.y, z: v.z, wait: 0 }); assert.ok(m.fleet.request(m.list[2], 1)); advance(m, .1);
  assert.equal(boom(), true); assert.equal(boom({ crewed: false }), false, "what the simulation said stands");
  assert.equal(boom({ x: v.x + 60 }), false, "another hull"); assert.equal(boom({ owner: 2 }), false, "their own car");
  assert.equal(m.credit({ type: "explode", kind: "frag", owner: 0, x: v.x, y: v.y, z: v.z }).crewed, undefined);
});

// Rain ---------------------------------------------------------------------------
test("rain falls on the four wet cities at medium and above, never on dry maps, on low or with reduced motion", () => {
  const scene = new THREE.Scene();
  for (const id of DRY) for (const tier of ["low", "medium", "high", "ultra"]) assert.equal(createWeather(scene, mapWorld(id), tier), null, id + " " + tier);
  for (const id of WET) {
    assert.equal(createWeather(scene, mapWorld(id), "low"), null, id + " low");
    for (const tier of ["medium", "high", "ultra"]) { const w = createWeather(scene, mapWorld(id), tier); assert.ok(w, id + " " + tier); w.dispose(); }
  }
  const weather = (settings, reducedMotion = false) => { const t = createTheatre({ stage: { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() }, world: mapWorld("neonquay"), settings, reducedMotion }); const on = !!t.weather;
    t.configure({ graphics: "low" }); assert.equal(!!t.weather, false, "turned down in a match"); t.dispose(); return on; };
  assert.equal(weather({ graphics: "high" }), true); assert.equal(weather({ graphics: "high" }, true), false); assert.equal(weather({ graphics: "high", motion: false }), false);
});

/** The game's own sound on a fake device. `loops` are the beds still running, `muffle` the filter they share. */
async function speakers(t) {
  let ctx; const started = [], param = v => ({ value: v, setTargetAtTime(x) { this.value = x; } });
  const node = more => ({ to: [], connect(n) { this.to.push(n); return n; }, disconnect() {}, ...more });
  class Context {
    constructor() { ctx = this; Object.assign(this, { currentTime: 0, sampleRate: 24000, state: "running", destination: node(), listener: { setPosition() {}, setOrientation() {} } }); }
    async resume() {} async close() {}
    createGain() { return node({ gain: param(1) }); } createConvolver() { return node({}); } createStereoPanner() { return node({ pan: param(0) }); } createWaveShaper() { return node({}); }
    createPanner() { return node({ positionX: param(0), positionY: param(0), positionZ: param(0), setPosition() {} }); } createBiquadFilter() { return node({ frequency: param(0), Q: param(0) }); }
    createDynamicsCompressor() { return node({ threshold: param(0), knee: param(0), ratio: param(0), attack: param(0), release: param(0) }); }
    createBufferSource() { return node({ playbackRate: param(1), start() { this.on = true; started.push(this); }, stop() { this.on = false; } }); }
    createBuffer(n, length, rate) { const d = Array.from({ length: n }, () => new Float32Array(length)); return { duration: length / rate, length, sampleRate: rate, numberOfChannels: n, getChannelData: i => d[i] }; }
    async decodeAudioData() { throw Error("no clips"); }
  }
  const before = [globalThis.AudioContext, globalThis.fetch]; globalThis.AudioContext = Context; globalThis.fetch = async () => ({ ok: false });
  const sound = createSound({ music: false }); await sound.resume();
  t.after(() => { sound.dispose(); [globalThis.AudioContext, globalThis.fetch] = before; });
  const loops = () => started.filter(s => s.loop && s.on), filter = () => loops().find(s => s.to[0].frequency).to[0];
  return { sound, loops, muffle: () => filter().frequency.value, level: () => filter().to[0].gain.value };
}
const open = [0, 30, 0];   // above every roof
const hear = (sound, map, air, at = open) => sound.listener(...at, 0, 0, map, undefined, air);

test("rain is one more loop on wet maps when it is seen, and no menu or dry map keeps it", async t => {
  const { sound, loops } = await speakers(t); sound.ambience(false);
  for (const id of WET) {
    hear(sound, id, { rain: false, shelter: 0 }); assert.equal(loops().length, 1, id + " without weather");
    hear(sound, id, { rain: true, shelter: 0 }); hear(sound, id, { rain: true, shelter: 0 }); assert.equal(loops().length, 2, id);
  }
  for (const id of DRY) { hear(sound, id, { rain: true, shelter: 0 }); assert.equal(loops().length, 1, id); }
  hear(sound, "neonquay", { rain: true, shelter: 0 }); assert.equal(loops().length, 2);
  hear(sound, "neonquay"); assert.equal(loops().length, 1, "nobody says it rains");
  hear(sound, "neonquay", { rain: true, shelter: 0 }); sound.ambience(true);
  const menu = loops().length; hear(sound, "neonquay", { rain: true, shelter: 0 }); assert.equal(loops().length, menu, "the lobby stays dry");
  sound.ambience(false); assert.equal(loops().length, 1, "and so does the way out of it"); hear(sound, "neonquay", { rain: true, shelter: 0 }); assert.equal(loops().length, 2);
});

test("shelter dulls and lowers the rain step by step", async t => {
  const { sound, loops, muffle, level } = await speakers(t); sound.ambience(false);
  const at = shelter => { sound.setEnvironment("neonquay", { rain: true, shelter }); return [muffle(), level()]; };
  const [out, half, inside] = [at(0), at(.5), at(1)];
  for (const i of [0, 1]) assert.ok(out[i] > half[i] && half[i] > inside[i] && inside[i] > 0, ["filter", "level"][i] + " " + [out[i], half[i], inside[i]]);
  assert.ok(inside[0] < 1000, "a room takes the hiss away"); assert.equal(loops().length, 2, "the rain itself goes on");
  assert.deepEqual(at(0), out);
  // Nobody measured the shelter: the map's own rooms decide.
  const [left, floor, back, right, , front] = mapWorld("neonquay").manifest.indoor[0], room = [(left + right) / 2, floor + 1, (back + front) / 2];
  hear(sound, "neonquay", undefined, room); assert.equal(muffle(), inside[0]);
});

// The menu and the match in a real browser, on the processor ----------------------
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
const flags = ["--headless", "--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--no-first-run", "--disable-background-networking"];
const SIZES = [[1920, 1080], [1280, 720], [390, 844], [320, 568]];

const menu = `
  import { createLobby } from "/src/games/blockzero/lobby.js";
  import { createProfile } from "/src/games/blockzero/profile.js";
  async function menu() {
    const root=document.querySelector("main"), $=s=>root.querySelector(s), button=id=>$('[data-do="'+id+'"]');
    const pad={id:"Xbox",connected:true,index:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))}, pads=[];
    Object.defineProperty(navigator,"getGamepads",{value:()=>pads,configurable:true});
    const raf=new Map(), own=[window.requestAnimationFrame,window.cancelAnimationFrame]; let serial=0,time=0,turned=0;
    window.requestAnimationFrame=f=>{raf.set(++serial,f);return serial}; window.cancelAnimationFrame=i=>raf.delete(i);
    const frame=()=>{time+=16;for(const [i,f] of [...raf]) {raf.delete(i);f(time)}};
    const tap=i=>{pad.buttons[i].pressed=true;frame();pad.buttons[i].pressed=false;frame()};
    const key=k=>document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key:k,bubbles:true,cancelable:true}));
    const {data}=createProfile({storage:{getItem:()=>null,setItem(){}}}), shown=[];
    const lobby=createLobby(root,{profile:data,looks:[{id:0,name:"Nova",role:"Medic",bio:""}],maps:[{id:"testsite",name:"Test Site"}],
      on:{preview:p=>shown.push(p),stick:x=>turned+=x,change(){},play(){}}});
    const last=()=>shown.at(-1), active=()=>$('.kit [data-do^="slot:"][aria-pressed="true"]')?.dataset.do.slice(5);
    lobby.open(); button("page:loadout").click();
    const load=JSON.stringify(data.loadout);

    // Four tabs in one row, with room for every name, whatever tab is open.
    for (const slot of ["primary","secondary","operator","melee"]) {
      button("slot:"+slot).click(); check(active()===slot,"opens "+slot);
      const tabs=[...root.querySelectorAll('.kit [data-do^="slot:"]')], boxes=tabs.map(t=>t.getBoundingClientRect());
      check(tabs.map(t=>t.textContent).join()==="Primary,Secondary,Operator,Melee","names "+tabs.map(t=>t.textContent));
      check(new Set(boxes.map(b=>Math.round(b.top))).size===1,slot+": one row"); check(tabs.every(t=>t.scrollWidth<=t.clientWidth),slot+": a name is cut");
      check(boxes[0].left>=0 && boxes[3].right<=innerWidth,slot+": tabs on screen");
      const kit=$(".kit"); check(kit.scrollWidth<=kit.clientWidth && lobby.el.scrollWidth<=lobby.el.clientWidth && document.documentElement.scrollWidth<=innerWidth,slot+": scrolls sideways");
    }
    // The blade: one card, its numbers, its keys and the turntable.
    check(last().weapon==="melee" && last().rect.width>0 && last().build===undefined,"preview "+JSON.stringify(last()));
    const card=$(".kit").textContent, specs=$(".specs").textContent;
    check(card.includes("Thermal Katana") && card.includes("For Close-Quarters & Quick Melee"),"card "+card);
    for (const text of ["Thermal Katana","Damage","120","60","Swing speed","0.62s","Lunge reach","2.15 m","Movement speed","m/s"]) check(specs.includes(text),"specs lack "+text+": "+specs);
    for (const row of $(".specs").querySelectorAll(".track")) { const b=row.previousElementSibling.getBoundingClientRect(), t=row.getBoundingClientRect(); check(b.bottom<=t.top+1,"a number sits on its bar: "+row.parentElement.textContent); }
    const legend=[...root.querySelectorAll(".kit .shortcuts>div")].map(d=>d.textContent);
    check(/Slot 3.*3$/.test(legend[0]) && /quick slash.*F/.test(legend[1]) && /Inspect.*I/.test(legend[2]),"keys "+legend);
    check(!$(".kit .attachment") && !button("pane:parts"),"a blade has no parts"); check(JSON.stringify(data.loadout)===load,"looking changes nothing");
    button("blade").click(); check(active()==="melee" && last().weapon==="melee","its card is safe to press");

    // Keyboard: along the row and back, Enter opens.
    button("slot:primary").focus();
    for (const slot of ["secondary","operator","melee"]) { key("ArrowRight"); check(document.activeElement===button("slot:"+slot),"right to "+slot); }
    button("slot:primary").click(); button("slot:melee").focus(); document.activeElement.click(); check(active()==="melee","chosen");
    button("slot:melee").focus(); key("ArrowLeft"); check(document.activeElement===button("slot:operator"),"left again");

    // Controller: RB and LB go round all four, the triggers leave the blade alone, the stick turns it.
    pads.push(pad); frame(); button("slot:primary").click(); button("slot:primary").focus();
    for (const slot of ["secondary","operator","melee","primary"]) { tap(5); check(active()===slot,"RB to "+slot+" not "+active()); }
    tap(4); check(active()==="melee" && last().weapon==="melee","LB back to melee");
    const glyphs=$(".kit .shortcuts").textContent; check(glyphs.includes("RS"),"pad glyph "+glyphs);
    tap(7); tap(6); check(active()==="melee" && button("blade"),"triggers"); pad.axes[2]=.9; frame(); pad.axes[2]=0; frame(); check(turned>0,"stick turns it");
    tap(4); check(active()==="operator","LB to operator");
    // A finger has one button for it.
    lobby.el.dispatchEvent(new PointerEvent("pointerdown",{pointerType:"touch",bubbles:true})); button("slot:melee").click();
    check($(".kit .shortcuts").textContent==="Instant quick slashMelee button","touch "+$(".kit .shortcuts").textContent);
    // Between lives it is there too.
    lobby.open("respawn"); button("slot:melee").click(); check(last().weapon==="melee" && button("resume"),"respawn");
    lobby.dispose(); [window.requestAnimationFrame,window.cancelAnimationFrame]=own;
  }`;

const live = `
  import { PerspectiveCamera } from "three";
  import { createLive } from "/src/games/blockzero/live.js";
  import { createMatch } from "/src/games/blockzero/sim.js";
  import { mapWorld } from "/src/games/blockzero/maps/registry.js";
  async function match() {
    // Chrome paints nothing on a virtual clock, so animation frames are timers here.
    window.requestAnimationFrame=f=>setTimeout(()=>f(performance.now()),1); window.cancelAnimationFrame=clearTimeout;
    const root=document.querySelector("main"), $=s=>root.querySelector(s), profile=createProfile({storage:{getItem:()=>null,setItem(){}}}), world=mapWorld("neorebirth");
    // The theatre stands in for the picture: only the ear, the weather and the viewer are of interest.
    const nothing=new Proxy(function(){},{get:(f,k)=>k===Symbol.toPrimitive?()=>0:k==="then"?undefined:nothing,apply:()=>undefined,set:()=>true});
    const spot={x:0,y:30,z:0}, theatre={lobby:true,post:null,world,viewer:0,pov:0,weather:null,ear:{...spot,yaw:0,pitch:0,indoor:0},hands:{inspect(){},scene:{}},map:nothing,
      configure(){},showHero:async()=>false,warm:async()=>{},actors:new Map(),fx:nothing,project:()=>null,attach(m,id){this.match=m;this.viewer=this.pov=id},capture(){},react:()=>[],refresh(){},outfit(){},render(){},focus(){}};
    let air=null, listened=0, dry=0; const heard=[];
    const sound=new Proxy({listener(...a){listened++;air={...a[7]}},setEnvironment(map,rest){if(map==="neorebirth"&&!rest)dry++},event:e=>heard.push({...e})},{get:(o,k)=>k in o?o[k]:()=>{}});
    const queue=[]; let joined;
    const host={root,canvas:root.appendChild(document.createElement("canvas")),stage:{resize(){},draw(){},camera:new PerspectiveCamera()},profile,sound,theatre:()=>theatre,useMap:async()=>{},account:null,
      netplay:async()=>{ joined=createMatch({world,mode:"tdm",passive:true,roster:[0,0,1].map((team,id)=>({id,team,bot:false,loadout:{primary:"bx14"}}))}); joined.directoryMode="tdm";
        const drain=joined.drain; joined.drain=out=>{ const events=drain(out); events.push(...queue.splice(0)); return events; };
        return {match:joined,id:0,step(){},close(){},loadout(){}}; }};
    const game=createLive(host), run=(n=1)=>{ for(let i=0;i<n;i++) game.frame(1/60); };
    game.open("home"); theatre.weather={}; run(5); check(listened===0,"the lobby has no ear in the rain");
    await game.connect({mode:"tdm",map:"neorebirth",room:"x"}); check(game.state==="match","in the match: "+game.state+" "+$(".lobby [role=status]")?.textContent);

    // Rain is heard exactly while it is drawn, and any roof takes some of it away.
    run(2); check(air.rain===true && air.shelter===0,"open sky "+JSON.stringify(air));
    theatre.ear.indoor=.2; run(); const first=air.shelter; check(first>0 && first<.5,"fades in "+first); run(120); check(air.shelter>.98,"one step inside a room is inside "+air.shelter);
    theatre.ear.indoor=0; run(180); check(air.shelter===0,"and out again "+air.shelter);
    const roof=world.collision.ceiling; world.collision.ceiling=()=>6; run(180); check(Math.abs(air.shelter-.5)<.02,"under a bridge "+air.shelter);
    theatre.weather=null; run(180); check(air.rain===false && air.shelter===0,"no weather: low, dry map or reduced motion"); world.collision.ceiling=roof;

    // A directory room's kill names the gun. The feed shows the blade and the radio says so.
    const [me,,foe]=joined.list; Object.assign(foe,{x:me.x,y:me.y,z:me.z-1.5}); me.melee=.3;
    const radio=()=>{ run(12); const n=$(".hud .radio"); return n.hidden?"":n.querySelector("span").textContent; };
    queue.push({type:"kill",id:0,target:2,weapon:"bx14",zone:"upper",streak:1}); const said=radio();
    check(heard.some(e=>e.type==="kill" && e.weapon==="melee"),"sound told of the blade"); check(said==="Clean blade takedown.","radio said "+said);
    const icons=[...root.querySelectorAll('.hud .feed [data-id]:not([hidden])')].map(n=>n.dataset.id); check(icons.includes("melee") && !icons.includes("bx14"),"feed icon "+icons);
    // An empty car is scrap, an enemy's is a takedown.
    me.melee=0; run(900); const v=joined.vehicles.find(v=>!v.air), boom={type:"explode",kind:"vehicle",owner:0,x:v.x,y:v.y+1,z:v.z};
    queue.push({...boom}); check(radio()==="","empty car: "+radio());
    foe.rode=v; foe.rodeAt=joined.time; queue.push({...boom}); const down=radio(); check(down==="Enemy vehicle neutralized!","crewed car: "+down);
    const was=dry; game.close(); check(dry===was+1,"leaving dries the air"); game.dispose();
  }`;

test("browser: the MELEE tab by mouse, keyboard, pad and touch at four sizes, then rain and credit in a live match", { skip: !chrome, timeout: 300000 }, async () => {
  const entry = menu + live + `
    const check=(ok,name)=>{ if(!ok) throw Error(innerWidth+"x"+innerHeight+" "+name); };
    // The names are measured in the game's own narrow letters.
    const font=new FontFace("Block Zero","url(data:font/woff2;base64,${readFileSync(new URL("../public/blockzero/display.woff2", import.meta.url)).toString("base64")})");
    font.load().then(f=>{document.fonts.add(f);return location.hash==="#live"?match():menu();}).then(()=>parent.postMessage("PASS","*"),e=>parent.postMessage(e.message+"\\n"+e.stack,"*"));`;
  const [{ output }] = await build({ configFile: false, logLevel: "silent", define: { __ART_VERSION__: '"test"' },
    plugins: [{ name: "w27b", resolveId: id => id.endsWith("w27b-entry") ? "\0w27b-entry" : null, load: id => id === "\0w27b-entry" ? entry : null }],
    build: { write: false, lib: { entry: "w27b-entry", formats: ["iife"], name: "W27b" } } });
  const home = join(homedir(), ".cache", "botbento-scratch"); mkdirSync(home, { recursive: true });
  const dir = mkdtempSync(join(home, "bz-27b-"));
  try {
    writeFileSync(join(dir, "game.js"), output.find(c => c.isEntry).code);
    writeFileSync(join(dir, "frame.html"), `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%}</style><main style="position:absolute;inset:0;overflow:hidden"></main><script>onerror=(m,f,line,col,e)=>parent.postMessage(e?.stack??m,"*")</script><script src="game.js"></script>`);
    // The match comes first: a frame below the window gets no animation frames.
    const frames = [[1280, 720, "#live"], ...SIZES.map(size => [...size, ""])];
    writeFileSync(join(dir, "index.html"), `<!doctype html><meta charset="utf-8"><body><script>const said=[]; onmessage=e=>{ said.push(e.data); if(said.length===${frames.length}) document.body.textContent=said.every(s=>s==="PASS")?"ALL PASS":said.filter(s=>s!=="PASS").join("\\n"); };</script>
      ${frames.map(([w, h, hash]) => `<iframe width="${w}" height="${h}" style="border:0" src="frame.html${hash}"></iframe>`).join("")}</body>`);
    const html = execFileSync(chrome, [...flags, "--window-size=1920,1080", "--virtual-time-budget=20000", "--user-data-dir=" + join(dir, "user"), "--dump-dom", pathToFileURL(join(dir, "index.html")).href],
      { env: { ...process.env, TMPDIR: dir, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" }, timeout: 240000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 3e7 });
    assert.match(html.slice(-3000), /<body>ALL PASS<\/body>/);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
});
