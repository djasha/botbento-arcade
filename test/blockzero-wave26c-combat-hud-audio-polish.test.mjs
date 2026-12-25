// Wave 26C: what a hit, a kill, broken armour and incoming fire look and sound like.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { CALLS, createAnnouncer } from "../src/games/blockzero/announcer.js";
import { ARC_SECONDS, ARMOR_MARK, MARKS, arcFade, markOf } from "../src/games/blockzero/hud.js";
import { hitAngle } from "../src/games/blockzero/feed.js";
import { createSfxBank, synth } from "../src/games/blockzero/sfx-bank.js";
import { bed, ENVIRONMENTS } from "../src/games/blockzero/sfx-space.js";
import { wetCity } from "../src/games/blockzero/vehicle-mesh.js";

const seeded = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

// Marks and bearings ------------------------------------------------------------
test("armour has its own cyan mark beside the five that were there", () => {
  assert.equal(Object.keys(MARKS).length, 5);
  assert.equal(markOf({ type: "armor", how: "vehicle" }), ARMOR_MARK);
  assert.equal(markOf({ type: "hit", zone: "upper" }), MARKS.upper);
  assert.equal(markOf({ type: "hit", zone: "head" }), MARKS.head);
  assert.equal(markOf({ zone: "head" }, true), MARKS.kill);
  const colours = [MARKS.upper, MARKS.head, MARKS.kill, ARMOR_MARK].map(m => m[1]);
  assert.equal(new Set(colours).size, 4, "body, head, kill and armour are told apart by colour alone");
});

test("an arc's bearing runs clockwise from straight ahead", () => {
  const ear = { x: 10, z: -4, yaw: 0 }, at = (x, z, yaw = 0) => hitAngle({ fx: ear.x + x, fz: ear.z + z }, { ...ear, yaw });
  const near = (a, b) => assert.ok(Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-9, a + " is not " + b);
  near(at(0, -5), 0);                    // ahead
  near(at(5, 0), Math.PI / 2);           // right
  near(at(0, 5), Math.PI);               // behind
  near(at(-5, 0), -Math.PI / 2);         // left
  near(at(5, 0, -Math.PI / 2), 0);       // turned to face it
});

test("incoming fire holds briefly, then fades to nothing over 0.65 s", () => {
  assert.equal(ARC_SECONDS, .65);
  assert.equal(arcFade(ARC_SECONDS), 1); assert.equal(arcFade(ARC_SECONDS * .9), 1); assert.equal(arcFade(0), 0);
  assert.equal(arcFade(-1), 0); assert.equal(arcFade(9), 1);
  for (let i = 1; i <= 65; i++) assert.ok(arcFade(i / 100) >= arcFade((i - 1) / 100), "never brightens while ageing");
  assert.ok(arcFade(.2) < .3 && arcFade(.2) > .1);
});

// The radio ---------------------------------------------------------------------
const older = { deploying: [2, 20, 1.2], drop: [3, 20, 2.5], gas: [2, 12, 5], final: [2, 60, 5], supply: [1, 20, 5], redeploy: [1, 8, 2.5],
  locked: [3, 60, 8], wipe: [2, 4, 3], uav: [1, 30, 3], orbital: [2, 15, 1.5], victory: [4, 5, 9], failed: [4, 5, 9] };
const fresh = () => {
  const radio = createAnnouncer({ synth: () => null });
  const hear = (e, more) => { radio.event(e, { me: 1, team: 0, ffa: false, ranking: [{ id: 1, team: 0 }, { id: 2, team: 1 }, { id: 3, team: 0 }], ...more }); return radio.waiting; };
  return { radio, hear };
};
const kill = (more = {}) => ({ type: "kill", id: 1, target: 2, weapon: "bx14", streak: 1, ...more });

test("four new lines, the lowest priority, and every older call unchanged", () => {
  for (const [key, [priority, gap, seconds]] of Object.entries(older)) assert.deepEqual([CALLS[key].priority, CALLS[key].gap, CALLS[key].fresh], [priority, gap, seconds], key);
  assert.deepEqual(Object.keys(CALLS).sort(), [...Object.keys(older), "bladeKill", "firstBlood", "rampage", "vehicleDestroy"].sort());
  assert.equal(CALLS.firstBlood.text, "First blood — stay sharp.");
  assert.equal(CALLS.bladeKill.text, "Clean blade takedown.");
  assert.equal(CALLS.vehicleDestroy.text, "Enemy vehicle neutralized!");
  assert.equal(CALLS.rampage.text, "Unstoppable — enemy squad rattled.");
  for (const key of ["firstBlood", "bladeKill", "vehicleDestroy", "rampage"]) assert.equal(CALLS[key].priority, 1, key);
});

test("each new line is called for your own deed, in any mode", () => {
  assert.deepEqual(fresh().hear(kill({ first: true })), ["firstBlood"]);
  assert.deepEqual(fresh().hear(kill({ weapon: "melee" })), ["bladeKill"]);
  assert.deepEqual(fresh().hear(kill(), { knife: true }), ["bladeKill"], "online only the drawn blade tells");
  assert.deepEqual(fresh().hear(kill({ weapon: "frag" }), { knife: true }), []);
  assert.deepEqual(fresh().hear(kill({ streak: 5 })), ["rampage"]);
  assert.deepEqual(fresh().hear(kill({ streak: 10 })), ["rampage"]);
  assert.deepEqual(fresh().hear(kill({ streak: 4 })), []);
  assert.deepEqual(fresh().hear({ type: "explode", kind: "vehicle", owner: 1 }), ["vehicleDestroy"]);
});

test("nobody else's deed, no team kill and no accident is praised", () => {
  for (const e of [kill({ id: 2, target: 1, first: true }), kill({ target: 1, first: true }), kill({ self: true, first: true }), kill({ target: 3, first: true }),
    { type: "explode", kind: "vehicle", owner: 2 }, { type: "explode", kind: "frag", owner: 1 }]) assert.deepEqual(fresh().hear(e), [], JSON.stringify(e));
  assert.deepEqual(fresh().hear(kill({ target: 3, first: true }), { ffa: true }), ["firstBlood"]);
});

test("praise waits its cooldown and never pushes out a warning", () => {
  const { radio, hear } = fresh();
  hear({ type: "explode", kind: "vehicle", owner: 1 }); radio.update(.01); assert.equal(radio.key, "vehicleDestroy");
  for (let i = 0; i < 99; i++) radio.update(.05);   // 5 s: the line is over, its 10 s gap is not
  assert.equal(radio.say("vehicleDestroy"), false);
  for (let i = 0; i < 110; i++) radio.update(.05);
  assert.equal(radio.say("vehicleDestroy"), true);
  const full = createAnnouncer({ synth: () => null });
  for (const key of ["gas", "final", "wipe"]) assert.ok(full.say(key));
  assert.equal(full.say("firstBlood"), false); assert.deepEqual(full.waiting, ["gas", "final", "wipe"]);
  assert.ok(full.say("locked")); assert.equal(full.waiting[0], "locked");
});

// Sound -------------------------------------------------------------------------
function audio() {
  const started = [], param = v => ({ value: v, setTargetAtTime(x) { this.value = x; } });
  const node = extra => ({ connect: n => n, disconnect() {}, ...extra });
  const ctx = { currentTime: 0, sampleRate: 48000, state: "running", destination: node(), createGain: () => node({ gain: param(1) }), createStereoPanner: () => node({ pan: param(0) }),
    createBiquadFilter: () => node({ frequency: param(0), Q: param(0) }), createConvolver: () => node({ buffer: null }),
    createBufferSource: () => node({ playbackRate: param(1), start() { this.on = true; started.push(this); }, stop() { this.on = false; } }),
    createBuffer(channels, length, rate) { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { duration: length / rate, length, getChannelData: i => data[i] }; } };
  return { ctx, started };
}
/** Power of one frequency in a buffer (Goertzel). */
const power = (a, hz, rate = 24000) => { const k = 2 * Math.cos(2 * Math.PI * hz / rate); let x = 0, y = 0; for (const v of a) [x, y] = [v + k * x - y, x]; return x * x + y * y - k * x * y; };
const rendered = name => synth(audio().ctx, name, seeded()).getChannelData(0);

test("the dink, the shatter and the thump are audible, short and do not clip", () => {
  for (const name of ["helmet_ping", "armor_shatter", "kill_snap"]) {
    const a = rendered(name); let peak = 0, sum = 0;
    for (const v of a) { assert.ok(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); sum += v * v; }
    assert.ok(peak > .15 && peak < 1, name + " peaks at " + peak);
    assert.ok(Math.sqrt(sum / a.length) > .01, name + " is audible");
    assert.ok(a.length < 24000 * .4, name + " is short");
    assert.ok(Math.abs(a.at(-1)) < .01, name + " ends without a click");
  }
  assert.ok(power(rendered("helmet_ping"), 3520) > 30 * power(rendered("helmet_ping"), 1200), "the helmet rings on one high note");
  assert.ok(power(rendered("kill_snap"), 100) > 30 * power(rendered("kill_snap"), 1200), "the kill lands low");
});

test("head, armour and vehicle cues play for your own hits only", () => {
  const { ctx, started } = audio(), bank = createSfxBank({ context: ctx, fetch: async () => ({ ok: false }), random: seeded() });
  bank.resume();
  const count = run => { const n = started.length; ctx.currentTime += 1; run(); return started.length - n; };
  assert.equal(count(() => bank.playHitConfirm("head")), 2, "the dink rides on the head hit");
  assert.equal(count(() => bank.playHitConfirm("upper")), 1);
  assert.equal(count(() => bank.event({ type: "armor", id: 0, damage: 20 }, 0)), 1);
  assert.equal(count(() => bank.event({ type: "armor", id: 4, damage: 20 }, 0)), 0);
  const mine = count(() => bank.event({ type: "explode", kind: "vehicle", owner: 0, x: 0, y: 0, z: -4 }, 0));
  const theirs = count(() => bank.event({ type: "explode", kind: "vehicle", owner: 4, x: 0, y: 0, z: -4 }, 0));
  assert.equal(mine, theirs + 1, "only your own kill adds the break");
  bank.dispose();
});

test("night rain is quiet, seamless, off unless asked for and only on the wet maps", () => {
  const loop = bed(audio().ctx, "rain", seeded()), a = loop.getChannelData(0); let sum = 0, peak = 0;
  for (const v of a) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
  assert.ok(Math.sqrt(sum / a.length) < .02 && peak < .15); assert.ok(Math.abs(a[0] - a.at(-1)) < .03);
  assert.deepEqual(Object.keys(ENVIRONMENTS).filter(id => ENVIRONMENTS[id].rain).sort(), ["chromehelix", "neonquay", "neorebirth", "verdantnexus"], "where rain is heard");
  assert.deepEqual(Object.keys(ENVIRONMENTS).filter(wetCity).sort(), Object.keys(ENVIRONMENTS).filter(id => ENVIRONMENTS[id].rain).sort(), "it is heard where it is seen");

  const { ctx, started } = audio(), bank = createSfxBank({ context: ctx, fetch: async () => ({ ok: false }), random: seeded() });
  const loops = () => started.filter(s => s.loop && s.on).length;
  bank.resume(); bank.setEnvironment("neorebirth", 0); assert.equal(loops(), 1, "the air alone");
  bank.configure({ rain: true }); assert.equal(loops(), 2);
  bank.configure({ rain: true }); assert.equal(loops(), 2, "never stacked");
  bank.configure({ rain: false }); assert.equal(loops(), 1);
  bank.configure({ rain: true }); bank.setEnvironment("froststation", 0); assert.equal(loops(), 1, "no rain on a dry map");
  bank.setEnvironment("neonquay", 0); assert.equal(loops(), 2);
  bank.dispose(); assert.equal(loops(), 0);
});

// The HUD in a real browser, on the processor -----------------------------------
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
const flags = ["--headless", "--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--no-first-run", "--disable-background-networking"];
const SIZES = [[1920, 1080, false], [390, 844, true], [320, 568, true]];

const entry = `
  import { createHud } from "/src/games/blockzero/hud.js";
  import { createInput } from "/src/games/blockzero/input.js";
  const touch=location.hash==="#touch", root=document.querySelector("main"), $=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)], where=innerWidth+"x"+innerHeight+" ";
  const check=(ok,name)=>{ if(!ok) throw Error(where+name); };
  const box=n=>n.getBoundingClientRect(), shown=n=>!!n && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const meet=(p,q)=>p.right>q.left+.5 && q.right>p.left+.5 && p.bottom>q.top+.5 && q.bottom>p.top+.5;
  const union=nodes=>{ const b=nodes.filter(shown).map(box); return {left:Math.min(...b.map(r=>r.left)),top:Math.min(...b.map(r=>r.top)),right:Math.max(...b.map(r=>r.right)),bottom:Math.max(...b.map(r=>r.bottom))}; };
  try {
    const canvas=document.createElement("canvas"); root.append(canvas);
    const input=createInput({element:canvas,settings:{keys:{}},initialDevice:touch?"touch":"kbm",onDevice:k=>hud.device(k)});
    const hud=createHud(root,{label:input.label,touch,on:{}}); hud.show(true); hud.device(touch?"touch":"kbm");
    if(touch) $(".bz-touch").hidden=false;
    const view={alive:true,hp:100,team:0,me:1,mode:"tdm",ffa:false,time:599,matchTime:10,score:[8,9],goal:75,ranking:[{id:1,team:0,name:"Viper",kills:2},{id:2,team:1,name:"Rook",kills:1}],weapon:{id:"bx14",mag:24,size:30,reserve:90,name:"BX-14"},other:{id:"m9"},frags:1,streak:1,banked:[0,0,0],tags:[],spread:8,ads:0,climb:0,above:0};
    const tick=(t=.016)=>hud.update(view,t), hit=$(".hud .hit"), flinch=$(".hud .flinch"), arcs=all(".hud .arc"), lit=()=>arcs.filter(a=>!a.hidden);
    const has=(...names)=>names.every(n=>hit.classList.contains(n)), colour=()=>getComputedStyle(hit).color, moving=n=>getComputedStyle(n).animationName;
    const body=more=>hud.event({type:"hit",id:1,target:2,zone:"upper",damage:24,how:"bx14",...more});
    const slain=more=>hud.event({type:"kill",id:1,target:2,weapon:"bx14",zone:"upper",streak:1,...more});
    tick();
    check(arcs.length===3,"three pooled arcs");

    // 1. Body: white ticks, no outer ticks, no diamond.
    body(); tick(); check(!hit.hidden && has("upper") && colour()==="rgb(220, 255, 246)","body "+colour());
    check(getComputedStyle($(".hit b")).opacity==="0" && moving($(".hit s"))==="none","body stays plain");
    body({zone:"lower"}); tick(); check(has("lower") && !has("upper") && colour()==="rgb(255, 255, 255)","leg");
    // 2. Armour: cyan with a shatter pulse; a destroyed hull breaks wider.
    hud.event({type:"armor",id:1,damage:30,how:"vehicle"}); tick(); check(has("armor") && !has("break") && colour()==="rgb(56, 216, 255)","armour "+colour());
    check(moving($(".hit s")).startsWith("bz-shatter"),"shatter pulse");
    const narrow=$(".hit s").offsetWidth;
    hud.event({type:"explode",kind:"vehicle",owner:2}); tick(); check(!has("break"),"another's wreck");
    hud.event({type:"explode",kind:"vehicle",owner:1}); tick(); check(has("armor","break") && $(".hit s").offsetWidth>narrow,"break");
    // 3. Head: gold, with the second burst of ticks, and the animation restarts on every hit.
    body({zone:"head"}); tick(); check(has("head") && !has("armor") && !has("break") && colour()==="rgb(255, 197, 61)","head "+colour());
    check(getComputedStyle($(".hit b")).opacity==="1","double ticks");
    const first=moving($(".hit b")); body({zone:"head"}); tick(); check(first.startsWith("bz-burst") && moving($(".hit b"))!==first,"restarts");
    // 4. Kill: crimson double X that outranks the same burst, with a gold flare for a head.
    slain(); tick(); check(has("fatal") && !has("head") && colour()==="rgb(255, 35, 72)","kill "+colour());
    body(); tick(); check(has("fatal"),"a kill holds against the same burst");
    tick(.13); body(); tick(); check(has("upper") && !has("fatal"),"then the next hit shows");
    slain({head:true,zone:"head"}); tick(); check(has("fatal","head") && colour()==="rgb(255, 35, 72)","head kill");
    check(getComputedStyle($(".hit b")).backgroundColor==="rgb(255, 216, 106)","gold flare");
    tick(1); check(hit.hidden,"marks leave");

    // Arcs: turned to the bearing, one per attacker, three at most, gone after 0.65 s.
    const hurt=(id,angle,damage=40)=>hud.event({type:"damage",id,angle,damage});
    hurt(5,Math.PI/2); tick(); check(lit().length===1 && lit()[0].style.transform.includes("rotate(1.57rad)"),"points right "+lit()[0]?.style.transform);
    hurt(5,-1); tick(); check(lit().length===1 && lit()[0].style.transform.includes("rotate(-1rad)"),"same attacker, same arc");
    hurt(6,0); hurt(7,3); hurt(8,2); tick(); check(lit().length===3,"three at most");
    const strong=Number(lit()[0].style.opacity); tick(.45); check(lit().length===3 && Number(lit()[0].style.opacity)<strong*.6,"fading");
    tick(.2); check(lit().length===0,"gone after 0.65 s");
    hurt(9,undefined); tick(); check(!flinch.hidden && lit().length===0,"no bearing: the edge flushes"); tick(.7); check(flinch.hidden,"flush leaves");

    // Nothing is created per hit.
    let made=0; const watch=new MutationObserver(list=>{ for(const m of list) for(const n of m.addedNodes) if(n.nodeType===1) made++; }); watch.observe(root,{subtree:true,childList:true});
    for(let i=0;i<90;i++) { body({zone:i%3?"upper":"head"}); hurt(i%5,i/7); if(i%9===0) hud.event({type:"armor",id:1,damage:9,how:"vehicle"}); tick(); }
    made+=watch.takeRecords().flatMap(m=>[...m.addedNodes]).filter(n=>n.nodeType===1).length; watch.disconnect(); check(made===0,made+" elements made by hits");

    // A new round and cleared banners leave nothing behind.
    for(const reset of ["round","clearBanners"]) {
      tick(1); slain({head:true,zone:"head"}); hurt(5,1); hurt(6); tick(); hud[reset]();
      check(hit.hidden && flinch.hidden && lit().length===0 && $(".hud .badge").hidden,reset+" hides");
      check(!["lower","upper","blast","head","armor","fatal","break","still","a","b"].some(c=>hit.classList.contains(c)),reset+" clears classes "+hit.className);
      check(all(".amount").every(n=>n.hidden),reset+" numbers");
      check(hit.getAnimations({subtree:true}).filter(a=>a.playState==="running" && !a.animationName).length===0,reset+" animations");
      tick(); check(hit.hidden && lit().length===0 && flinch.hidden,reset+" stays clear");
      body(); tick(); check(!hit.hidden && has("upper"),reset+" works again"); tick(1);
    }

    // Layout: a resurgence round with everything showing at once.
    view.mode="resurgence"; view.battle={warmup:0,alive:31,squads:9,squadSize:4,phase:3,left:15,active:true,closing:true,hold:0,dropShield:0,capacity:48,radius:80,x:0,z:0};
    tick(); slain({head:true,zone:"head",first:true}); body({zone:"head"}); hurt(5,0,75); hurt(6,Math.PI/2,75); hurt(7,-Math.PI/2,75);
    hud.event({type:"explode",kind:"vehicle",owner:1}); tick(.05);
    check(!hit.hidden && lit().length===3,"marks and arcs up"); check(shown($(".hud .radio")) && shown($(".hud .ring-strip")),"radio and status up");
    check(document.documentElement.scrollWidth<=innerWidth && root.scrollWidth<=root.clientWidth,"scrolls sideways");
    const reticle=union([...all(".hit i"),...all(".hit b"),$(".hit s"),$(".hud .badge")]);
    // An arc's own square plus the chevron above it covers it at every bearing.
    const ring=lit().map(a=>{ const w=a.offsetWidth/2+13, c=box($(".hud .center")); return {left:c.left-w,top:c.top-w,right:c.left+w,bottom:c.top+w}; });
    const others=[".vitals",".arsenal",".match",".ring-strip",".radio",".sweep",".telemetry",".bz-touch button"].flatMap(s=>all(".hud "+s+","+s)).filter(n=>shown(n) && getComputedStyle(n).display!=="none");
    check(!touch || others.some(n=>n.matches(".bz-touch button")),"touch buttons are up");
    for(const n of others) for(const [name,p] of [["reticle",reticle],["arc",ring[0]]]) check(!meet(p,box(n)),name+" meets "+(n.className||n.textContent)+" "+JSON.stringify([p,box(n)]));
    for(const s of [".ring-strip",".radio",".match",".vitals",".arsenal"]) for(const n of all(".hud "+s)) if(shown(n)) { const p=box(n); check(p.left>=-.5 && p.right<=innerWidth+.5 && p.top>=-.5 && p.bottom<=innerHeight+.5,s+" leaves the screen "+JSON.stringify(p)); }
    check(!meet(box($(".hud .ring-strip")),box($(".hud .radio"))),"radio over status");
    // At the wheel the whole centre steps aside, so no mark or arc can cover the vehicle card.
    view.ride={air:false,kind:"rover",seats:[1,null,null,null],speed:20,boost:false,y:0,hp:500,maxHp:500}; view.seat=0; tick();
    check(!shown($(".hud .center")) || getComputedStyle($(".hud .center")).display==="none","centre hidden while driving");
    check(shown($(".telemetry")) && !meet(box($(".telemetry")),box($(".hud .ring-strip"))),"card clear of status");
    check(document.documentElement.scrollWidth<=innerWidth,"scrolls sideways driving");
    input.dispose(); hud.dispose(); parent.postMessage("PASS","*");
  } catch(e) { parent.postMessage(where+e.message+"\\n"+e.stack,"*"); }`;

test("four marker states, arcs, clean resets and 0px overflow at 1920, 390 and 320", { skip: !chrome, timeout: 300000 }, async () => {
  const [{ output: [chunk] }] = await build({ configFile: false, logLevel: "silent", define: { __ART_VERSION__: '"test"' },
    plugins: [{ name: "w26c", resolveId: id => id.endsWith("w26c-entry") ? "\0w26c-entry" : null, load: id => id === "\0w26c-entry" ? entry : null }],
    build: { write: false, lib: { entry: "w26c-entry", formats: ["iife"], name: "W26c" } } });
  const home = join(homedir(), ".cache", "botbento-scratch"); mkdirSync(home, { recursive: true });
  const dir = mkdtempSync(join(home, "bz-26c-"));
  try {
    writeFileSync(join(dir, "frame.html"), `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%}</style><main style="position:absolute;inset:0;overflow:hidden"></main><script>${chunk.code}</script>`);
    writeFileSync(join(dir, "index.html"), `<!doctype html><meta charset="utf-8"><body><script>const said=[]; onmessage=e=>{ said.push(e.data); if(said.length===${SIZES.length}) document.body.textContent=said.every(s=>s==="PASS")?"ALL PASS":said.filter(s=>s!=="PASS").join("\\n"); };</script>
      ${SIZES.map(([w, h, touch]) => `<iframe width="${w}" height="${h}" style="border:0" src="frame.html${touch ? "#touch" : ""}"></iframe>`).join("")}</body>`);
    const html = execFileSync(chrome, [...flags, "--window-size=1920,1080", "--virtual-time-budget=12000", "--user-data-dir=" + join(dir, "user"), "--dump-dom", pathToFileURL(join(dir, "index.html")).href],
      { env: { ...process.env, TMPDIR: dir, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" }, timeout: 240000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 3e7 });
    assert.match(html.slice(-3000), /<body>ALL PASS<\/body>/);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); }
});
