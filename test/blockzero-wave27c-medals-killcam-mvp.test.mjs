// Wave 27C: combat medal badges, the KILLCAM card, the SPECTATING bar and the post-match MVP strip.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { CAMOS } from "../src/games/blockzero/awards.js";
import { WIPE_XP } from "../src/games/blockzero/battle.js";
import { BADGED, classifyKill, COMBAT_MEDALS, createMedalQueue, LONGSHOT_METRES, medalDetail, medalIcon, MEDAL_QUEUE, MEDAL_SECONDS, medalTriggers } from "../src/games/blockzero/medals.js";
import { finishName, killcam, killTag, watchedBy, spectator, watchTelemetry, weaponName } from "../src/games/blockzero/spectator.js";
import { recap } from "../src/games/blockzero/feed.js";

// Which badges a kill earns ------------------------------------------------------
const kill = (more = {}) => ({ type: "kill", id: 1, target: 2, weapon: "bx14", streak: 1, ...more });
const mine = (more = {}) => ({ me: 1, team: 0, ffa: false, ranking: [{ id: 1, team: 0 }, { id: 2, team: 1 }, { id: 3, team: 0 }], ...more });

test("every badge has its title, colour, art and the XP the game pays", () => {
  const titles = Object.values(COMBAT_MEDALS).map(m => m.title);
  for (const title of ["HEADSHOT", "LONGSHOT", "THERMAL BLADE", "VEHICLE TAKEDOWN", "FIRST BLOOD", "SQUAD WIPE", "BLOODTHIRSTY", "MERCILESS", "UNSTOPPABLE"]) assert.ok(titles.includes(title), title);
  assert.deepEqual(["headshot", "longshot", "blade", "vehicle", "firstblood", "squadwipe"].map(id => COMBAT_MEDALS[id].xp), [50, 100, 100, 125, 100, WIPE_XP]);
  assert.equal(WIPE_XP, 150);
  assert.equal(medalDetail("squadwipe"), "+150 XP"); assert.equal(medalDetail("headshot", 3), "+150 XP"); assert.equal(medalDetail("merciless"), "10 KILL STREAK");
  for (const id in COMBAT_MEDALS) {
    assert.match(medalIcon(id), /^<svg .*viewBox="0 0 32 32".*<\/svg>$/);
    assert.match(COMBAT_MEDALS[id].tone, /^#[0-9a-f]{6}$/);
  }
  assert.deepEqual(["bloodthirsty", "merciless", "unstoppable"].map(id => [COMBAT_MEDALS[id].streak, COMBAT_MEDALS[id].prestige]), [[5, true], [10, true], [15, true]]);
});

test("a kill is classified by weapon, range, hit zone, streak and first blood", () => {
  assert.deepEqual(classifyKill(kill()), []);
  assert.deepEqual(classifyKill(kill({ head: true })), ["headshot"]);
  assert.equal(LONGSHOT_METRES, 45);
  assert.deepEqual(classifyKill(kill({ far: 44.9 })), []);
  assert.deepEqual(classifyKill(kill({ far: 45 })), ["longshot"]);
  assert.deepEqual(classifyKill(kill(), { far: 80 }), ["longshot"], "online the range comes from the positions");
  assert.deepEqual(classifyKill(kill({ weapon: "melee" })), ["blade"]);
  assert.deepEqual(classifyKill(kill({ weapon: "vehicle", far: 90, head: true })), ["vehicle"], "a wreck is no marksmanship");
  assert.deepEqual(classifyKill(kill({ weapon: "frag", far: 90 })), []);
  assert.deepEqual(classifyKill(kill(), { chute: true }), ["skydrop"]);
  for (const [streak, id] of [[5, "bloodthirsty"], [10, "merciless"], [15, "unstoppable"]]) assert.deepEqual(classifyKill(kill({ streak })), [id]);
  for (const streak of [4, 6, 11, 16]) assert.deepEqual(classifyKill(kill({ streak })), []);
  assert.deepEqual(classifyKill(kill({ first: true, head: true, far: 60 })), ["firstblood", "longshot", "headshot"]);
});

test("only your own deeds are badged", () => {
  assert.deepEqual(medalTriggers(kill({ head: true }), mine()), ["headshot"]);
  assert.deepEqual(medalTriggers(kill(), mine({ range: () => 52 })), ["longshot"]);
  for (const e of [kill({ head: true, id: 2, target: 1 }), kill({ head: true, self: true }), kill({ head: true, target: 1 }), kill({ head: true, target: 3 })])
    assert.deepEqual(medalTriggers(e, mine()), [], JSON.stringify(e));
  assert.deepEqual(medalTriggers(kill({ head: true, target: 3 }), mine({ ffa: true })), ["headshot"]);
  assert.deepEqual(medalTriggers({ type: "squadWipe", team: 0 }, mine()), ["squadwipe"]);
  assert.deepEqual(medalTriggers({ type: "squadWipe", team: 1 }, mine()), []);
  assert.deepEqual(medalTriggers({ type: "explode", kind: "vehicle", owner: 1 }, mine()), ["vehicle"]);
  assert.deepEqual(medalTriggers({ type: "explode", kind: "vehicle", owner: 2 }, mine()), []);
  assert.deepEqual(medalTriggers({ type: "explode", kind: "frag", owner: 1 }, mine()), []);
});

// One badge at a time ------------------------------------------------------------
function queue() {
  const shown = [], q = createMedalQueue(card => shown.push(card && card.id));
  return { q, shown };
}

test("badges never stack: one shows for 1.6 s, the best of the rest follows", () => {
  const { q, shown } = queue();
  assert.equal(MEDAL_SECONDS, 1.6);
  q.push("headshot"); q.push("longshot"); q.push("firstblood");
  assert.equal(q.current.id, "headshot", "what is on screen finishes"); assert.equal(q.size, 2);
  q.update(1.59); assert.equal(q.current.id, "headshot");
  q.update(.02); assert.equal(q.current.id, "firstblood", "the rarer one next");
  q.update(1.6); assert.equal(q.current.id, "longshot");
  q.update(1.6); assert.equal(q.current, null); assert.equal(q.size, 0);
  assert.deepEqual(shown, ["headshot", "firstblood", "longshot", null]);
});

test("a repeat stacks a count, the line holds four and clearing empties it", () => {
  const { q, shown } = queue();
  q.push("headshot"); q.update(1); q.push("headshot");
  assert.equal(q.current.count, 2); assert.equal(q.life, MEDAL_SECONDS, "the repeat gets its full time");
  q.push("blade"); q.push("blade"); assert.equal(q.size, 1);
  for (const id of ["vehicle", "skydrop", "longshot", "firstblood", "squadwipe"]) q.push(id);
  assert.equal(MEDAL_QUEUE, 4); assert.equal(q.size, 4, "the least of them is dropped");
  q.push("nonsense"); assert.equal(q.size, 4);
  q.clear(); assert.equal(q.current, null); assert.equal(q.size, 0); assert.equal(shown.at(-1), null);
  const before = shown.length; q.update(10); assert.equal(shown.length, before, "nothing comes back");
});

// What the two cards say -----------------------------------------------------------
test("the KILLCAM card names the weapon, its finish, the range and the kind of kill", () => {
  const camo = CAMOS.find(c => c.id !== "factory");
  assert.equal(finishName(camo.id), camo.name);
  for (const none of ["factory", undefined, "nope"]) assert.equal(finishName(none), "");
  assert.equal(weaponName("melee"), "Thermal Blade"); assert.equal(weaponName("gas"), "Ring gas"); assert.equal(weaponName("?"), "");
  assert.equal(killTag({ weapon: "melee", zone: "head" }), "THERMAL BLADE"); assert.equal(killTag({ weapon: "vehicle" }), "VEHICLE");
  assert.equal(killTag({ weapon: "frag", zone: "head" }), "EXPLOSIVE"); assert.equal(killTag({ weapon: "bx14", zone: "head" }), "HEADSHOT"); assert.equal(killTag({ weapon: "bx14", zone: "upper" }), "");
  const k = killcam({ weapon: "bx14", zone: "head", distance: 33.6, finish: camo.name, operator: "Warden" });
  assert.deepEqual([k.finish, k.operator, k.tag, k.distance], [camo.name, "Warden", "HEADSHOT", "34m"]);
  assert.ok(k.weapon);
  assert.equal(killcam({ weapon: "gas", distance: null }).distance, "");

  const shooter = { id: 2, name: "Rook", x: 30, y: 0, z: 0, loadout: { camos: { bx14: camo.id } } };
  const report = recap(kill({ id: 2, target: 1, zone: "upper", head: true }), shooter, { id: 1, x: 0, y: 0, z: 0 });
  assert.deepEqual([report.name, report.id, report.finish, report.distance, report.zone], ["Rook", 2, camo.name, 30, "head"]);
  const me = { id: 1 }, fall = recap({ weapon: "fall", self: true }, me, me);
  assert.deepEqual([fall.id, fall.finish, fall.distance], [null, "", null]);
});

test("the SPECTATING bar reads health, gun, ammo, record and ride", () => {
  const p = { name: "Kestrel", hp: 71.2, maxHp: 100, gun: 0, guns: [{ mag: 24, reserve: 90, stats: { name: "BX-14" } }], kills: 7, deaths: 2 };
  const bar = watchTelemetry(p, { operator: "Warden", mode: "3P" });
  assert.deepEqual([bar.name, bar.operator, bar.mode, bar.hp, bar.maxHp, bar.weapon, bar.ammo, bar.ride, bar.record], ["Kestrel", "Warden", "3P", 72, 100, "BX-14", "24 / 90", "", "K/D 7 / 2"]);
  assert.equal(watchTelemetry({ ...p, knife: true }).weapon, "Thermal Blade");
  assert.equal(watchTelemetry({ ...p, knife: true }).ammo, "");
  assert.equal(watchTelemetry({ ...p, remote: true }).ammo, "", "another player's magazine is not sent online");
  assert.match(watchTelemetry({ ...p, ride: { kind: "rover", air: false }, seat: 0 }).ride, / · Driving$/);
  assert.match(watchTelemetry({ ...p, ride: { kind: "heli", air: true }, seat: 0 }).ride, / · Flying$/);
  assert.match(watchTelemetry({ ...p, ride: { kind: "rover", air: false }, seat: 1 }).ride, / · Passenger$/);
  assert.equal(watchTelemetry({ ...p, hp: -4 }).hp, 0);
  const out = {}; assert.equal(watchTelemetry(p, {}, out), out, "a frame makes nothing new");

  const world = {}, camera = spectator(world);
  assert.equal(watchedBy(world).id, null);
  camera.pick([{ id: 4, yaw: 0, pitch: 0 }]); assert.equal(watchedBy(world).id, 4);
  camera.toggle(); assert.equal(watchedBy(world).mode, "3P");
  camera.reset(); assert.equal(watchedBy(world).id, null);
});

// The HUD in a real browser, on the processor -------------------------------------
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
const flags = ["--headless", "--disable-gpu", "--disable-gpu-compositing", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-vulkan", "--no-sandbox", "--no-first-run", "--disable-background-networking"];
const SIZES = [[1920, 1080, false], [390, 844, true], [320, 568, true], [844, 390, true]];

const entry = `
  import { createHud } from "/src/games/blockzero/hud.js";
  import { createInput } from "/src/games/blockzero/input.js";
  const touch=location.hash==="#touch", root=document.querySelector("main"), $=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)], where=innerWidth+"x"+innerHeight+" ";
  const errors=[]; addEventListener("error",e=>errors.push(String(e.message))); const report=console.error; console.error=(...a)=>{ errors.push(a.join(" ")); report(...a); };
  const check=(ok,name)=>{ if(!ok) throw Error(where+name); };
  const box=n=>n.getBoundingClientRect(), shown=n=>!!n && box(n).width>0 && box(n).height>0 && getComputedStyle(n).visibility!=="hidden";
  const meet=(p,q)=>p.right>q.left+.5 && q.right>p.left+.5 && p.bottom>q.top+.5 && q.bottom>p.top+.5;
  const inside=n=>{ const p=box(n); return p.left>=-.5 && p.right<=innerWidth+.5 && p.top>=-.5 && p.bottom<=innerHeight+.5; };
  const json=n=>{ const p=box(n); return JSON.stringify([Math.round(p.left),Math.round(p.top),Math.round(p.right),Math.round(p.bottom)]); };
  const clear=(a,b,name)=>check(!(shown(a)&&shown(b)&&meet(box(a),box(b))),name+" "+(a&&json(a))+" "+(b&&json(b)));
  const flat=name=>{ check(document.documentElement.scrollWidth<=innerWidth && root.scrollWidth<=root.clientWidth,name+" scrolls sideways "+document.documentElement.scrollWidth); };
  try {
    const canvas=document.createElement("canvas"); root.append(canvas);
    const input=createInput({element:canvas,settings:{keys:{}},initialDevice:touch?"touch":"kbm",onDevice:k=>hud.device(k)});
    const hud=createHud(root,{label:input.label,touch,on:{}}); hud.show(true); hud.device(touch?"touch":"kbm");
    if(touch) $(".bz-touch").hidden=false;
    const ranking=[{id:1,team:0,name:"Viper",kills:5,deaths:2,assists:3,score:900,heads:3,best:4},{id:2,team:1,name:"Rook_The_Unreasonably_Long_Name",kills:4,deaths:3,assists:1,score:700,bot:true},{id:3,team:0,name:"Kestrel",kills:2,deaths:4,assists:2,score:300,bot:true}];
    const view={alive:true,hp:100,team:0,me:1,mode:"tdm",ffa:false,time:599,matchTime:10,score:[8,9],goal:75,ranking,weapon:{id:"bx14",mag:24,size:30,reserve:90,name:"BX-14"},other:{id:"m9"},frags:1,streak:1,banked:[0,0,0],tags:[],spread:8,ads:0,climb:0,above:0};
    const tick=(t=.016)=>hud.update(view,t), medal=$(".medal"), match=$(".match"), death=$(".death"), watch=$(".watch-bar");
    const slain=more=>hud.event({type:"kill",id:1,target:2,weapon:"bx14",zone:"upper",streak:1,...more});
    const title=()=>medal.querySelector("b").textContent;
    tick();
    check(all(".medal").length===1 && medal.hidden,"one badge element, resting");

    // The badge: top centre, under the score bar, above the crosshair.
    // Pop-ins are clocked by the page, not the match: end them before measuring.
    const settle=()=>{ for(const a of document.getAnimations()) try{ a.finish(); }catch{} };
    function placed(name) {
      settle();
      check(shown(medal) && inside(medal),name+" on screen "+json(medal));
      const p=box(medal), mid=(p.left+p.right)/2;
      check(Math.abs(mid-innerWidth/2)<2,name+" centred "+json(medal));
      check(p.bottom<innerHeight/2-24,name+" above the crosshair "+json(medal));
      for(const n of match.children) if(shown(n)) check(p.top>=box(n).bottom-.5,name+" below the score bar "+json(medal)+json(n));
      for(const s of [".multi",".radio",".sweep",".ring-strip",".feed .frag",".corner",".net"]) for(const n of all(".hud "+s)) clear(medal,n,name+" meets "+s);
      flat(name);
    }
    slain({head:true,first:true,far:61}); tick(.3); placed("first blood");
    check(title()==="FIRST BLOOD" && medal.querySelector("small").textContent==="+100 XP","rarest first "+title());
    tick(1.4); check(title()==="LONGSHOT","then "+title()); tick(1.6); check(title()==="HEADSHOT","then "+title());
    tick(1.6); check(medal.hidden,"the line runs out");
    // A multi-kill banner pushes the badge a step down.
    slain({weapon:"melee"}); tick(.05); slain({weapon:"melee",target:2}); tick(.3);
    check(shown($(".hud .multi")),"multi-kill up"); placed("with multi-kill");
    check(title()==="THERMAL BLADE" && medal.querySelector("em").textContent==="×2","stacked "+medal.textContent);
    tick(9); tick(2); check(medal.hidden && $(".hud .multi").hidden,"both leave");
    // Prestige trim, one wreck for one blast, and no second say from the ribbon.
    slain({streak:10}); tick(.3); check(medal.classList.contains("prestige") && title()==="MERCILESS","prestige"); placed("prestige"); tick(3);
    slain({streak:1,weapon:"vehicle"}); hud.event({type:"explode",kind:"vehicle",owner:1}); tick(.3); check(title()==="VEHICLE TAKEDOWN" && medal.querySelector("em").hidden,"one takedown "+medal.textContent); placed("widest badge"); tick(9); tick(2);
    hud.event({type:"medal",name:"HEADSHOT"}); tick(); check(!$(".honours .ribbon"),"no ribbon for a badged medal");
    hud.event({type:"squadWipe",team:0}); tick(.3); check(title()==="SQUAD WIPE" && medal.querySelector("small").textContent==="+150 XP","squad wipe"); tick(3);
    // A new round and cleared banners take the badge and its whole line.
    for(const reset of ["round","clearBanners"]) {
      slain({head:true,first:true,far:61}); tick(); hud[reset](); check(medal.hidden,reset+" hides");
      for(let i=0;i<6;i++) tick(1); check(medal.hidden,reset+" drops the line");
      check(medal.getAnimations({subtree:true}).filter(a=>a.playState==="running").length===0,reset+" animation");
    }

    // The KILLCAM card.
    slain({head:true}); tick(3); slain({weapon:"melee"}); tick(3); slain({weapon:"melee"}); tick(3); hud.event({type:"squadWipe",team:0}); tick(3);   // badges to total up later
    Object.assign(view,{alive:false,hp:0,respawn:3,killer:{name:"Rook_The_Unreasonably_Long_Name",operator:"Warden",weapon:"bx14",zone:"head",distance:34,finish:"Ember Weave",id:2}}); tick();
    const skip=death.querySelector(".skip");
    check(shown(death) && inside(death),"card on screen "+json(death));
    for(const word of ["KILLCAM","Rook_The","Warden","Ember Weave","34m","Headshot","SKIP"]) check(death.textContent.includes(word),"card says "+word+": "+death.textContent);
    check(shown(skip.querySelector("kbd"))===!touch,"prompt fits the device");
    if(!touch) check(skip.querySelector("kbd").textContent==="Space","space");
    flat("card");
    // A kill that lands after your death still gets its badge, clear of the card.
    slain({weapon:"frag",head:false,streak:5}); tick(.3); settle(); check(shown(medal) && title()==="BLOODTHIRSTY","badge while dead "+title());
    clear(medal,death,"badge meets card");
    for(const s of [".radio",".ring-strip",".redeploy",".match",".sweep",".net"]) for(const n of all(".hud "+s)) clear(death,n,"card meets "+s);
    clear(skip,death.querySelector("small b"),"skip over the label"); clear(skip,death.querySelector("small span"),"skip over the label"); clear(skip,death.querySelector("h2"),"skip over the name");
    // The spectator bar shares its column.
    view.watch={name:"Kestrel_With_A_Very_Long_Callsign",operator:"Warden",mode:"3P",hp:72,maxHp:100,weapon:"BX-14",ammo:"24 / 90",ride:"Rover · Driving",record:"K/D 7 / 2"}; tick();
    check(shown(watch) && inside(watch),"bar on screen "+json(watch)); clear(death,watch,"card meets bar");
    settle(); clear(medal,death,"badge meets card"); clear(medal,watch,"badge meets bar"); clear(medal,$(".radio"),"badge meets radio");
    for(const word of ["SPECTATING","Kestrel","Warden","72 HP","BX-14","24 / 90","Rover · Driving","K/D 7 / 2","Switch"]) check(watch.textContent.includes(word),"bar says "+word);
    for(const n of watch.querySelectorAll("header,.watch-who,.watch-hp,.watch-kit,.watch-hint")) check(n.scrollWidth<=n.clientWidth+1,n.className+" overflows "+n.scrollWidth+">"+n.clientWidth);
    check(watch.querySelector("u").style.transform==="scaleX(0.72)","health bar");
    flat("bar");
    const keys=[]; const heard=e=>keys.push(e.code); addEventListener("keydown",heard);
    for(const b of watch.querySelectorAll("[data-watch]")) b.click();
    check(keys.join()==="BracketLeft,BracketRight","arrows switch "+keys);
    keys.length=0; dispatchEvent(new KeyboardEvent("keydown",{code:"ArrowRight",cancelable:true})); check(keys.includes("BracketRight"),"arrow key "+keys);
    removeEventListener("keydown",heard);
    if(!touch) { dispatchEvent(new KeyboardEvent("keydown",{code:"Space",cancelable:true})); } else skip.click();
    tick(); check(death.classList.contains("slim") && !shown(skip) && !shown(death.querySelector("h2")) && shown(death.querySelector("p")),"skip folds the card");
    clear(death,watch,"folded card meets bar");
    Object.assign(view,{alive:true,hp:100,respawn:0,watch:null,killer:null}); tick(); check(death.hidden && watch.hidden,"both leave on respawn");
    Object.assign(view,{alive:false,hp:0,respawn:3,killer:{name:"Rook",weapon:"gas",distance:null}}); tick(); check(!death.classList.contains("slim"),"next death, full card");
    // In a battle royale the redeploy line takes the foot of the screen.
    view.mode="resurgence"; view.battle={warmup:0,alive:31,squads:9,squadSize:4,phase:3,left:15,active:true,closing:true,hold:0,dropShield:0,capacity:48,radius:80,x:0,z:0};
    view.watch={name:"Kestrel",operator:"Warden",mode:"1P",hp:20,maxHp:100,weapon:"BX-14",ammo:"",ride:"",record:"K/D 1 / 1"}; tick();
    const redeploy=$(".redeploy");
    check(shown(redeploy) && shown(death) && shown(watch),"all three up");
    clear(death,redeploy,"card meets redeploy"); clear(watch,redeploy,"bar meets redeploy"); clear(death,watch,"card meets bar");
    check(inside(death) && inside(watch),"column fits "+json(death)+json(watch)); flat("battle");
    delete view.battle; view.mode="tdm"; Object.assign(view,{alive:true,hp:100,respawn:0,watch:null,killer:null}); tick();

    // Pausing hides the HUD; the match's medals stay until the match goes.
    hud.show(false); hud.show(true); tick();
    hud.event({type:"end",winner:0}); tick();
    const board=$(".results"), tally=$(".tally"), cells=[...tally.children].slice(0,4).map(c=>c.querySelector("b").textContent);
    check(shown(tally),"summary strip");
    check(cells[0]==="2.50" && tally.querySelector("i").textContent==="5 / 2","K/D "+cells[0]);
    check(cells[1]==="3" && cells[2]==="4","headshots and streak "+cells);
    const chips=[...tally.querySelectorAll("li")];
    check(cells[3]==="5" && chips.length===4 && chips[0].textContent.includes("SQUAD WIPE"),"medals earned "+cells[3]+" "+chips.length);
    check(chips.some(n=>n.textContent.includes("SQUAD WIPE")) && chips.some(n=>n.textContent.includes("THERMAL BLADE×")),"named "+chips.map(n=>n.textContent));
    const best=all(".row.mvp"); check(best.length===1 && best[0].textContent.includes("Viper"),"one MVP");
    check(getComputedStyle(best[0].firstElementChild,"::before").content.includes("MVP"),"crown label");
    const section=board.querySelector("section");
    check(section.scrollWidth<=section.clientWidth+1 && board.scrollWidth<=board.clientWidth+1,"scoreboard scrolls sideways "+section.scrollWidth+">"+section.clientWidth);
    for(const n of [tally,...tally.children,...chips,best[0]]) if(shown(n)) { const p=box(n), q=box(section); check(p.left>=q.left-.5 && p.right<=q.right+.5,"leaves the card "+json(n)); }
    flat("scoreboard");
    hud.round(); tick(); hud.event({type:"end",winner:0}); tick();
    check(tally.querySelectorAll("div>b")[3].textContent==="0" && !shown(tally.querySelector("ul")),"a new match starts its tally again");

    check(errors.length===0,"errors: "+errors.join(" | "));
    input.dispose(); hud.dispose(); parent.postMessage("PASS","*");
  } catch(e) { parent.postMessage(where+e.message+"\\n"+e.stack,"*"); }`;

test("badge, killcam, spectator bar and MVP strip fit at 1920, 390, 320 and sideways", { skip: !chrome, timeout: 300000 }, async () => {
  const [{ output: [chunk] }] = await build({ configFile: false, logLevel: "silent", define: { __ART_VERSION__: '"test"' },
    plugins: [{ name: "w27c", resolveId: id => id.endsWith("w27c-entry") ? "\0w27c-entry" : null, load: id => id === "\0w27c-entry" ? entry : null }],
    build: { write: false, lib: { entry: "w27c-entry", formats: ["iife"], name: "W27c" } } });
  const home = join(homedir(), ".cache", "botbento-scratch"); mkdirSync(home, { recursive: true });
  const dir = mkdtempSync(join(home, "bz-27c-"));
  try {
    writeFileSync(join(dir, "frame.html"), `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%}</style><main style="position:absolute;inset:0;overflow:hidden"></main><script>${chunk.code}</script>`);
    writeFileSync(join(dir, "index.html"), `<!doctype html><meta charset="utf-8"><body><script>const said=[]; onmessage=e=>{ said.push(e.data); if(said.length===${SIZES.length}) document.body.textContent=said.every(s=>s==="PASS")?"ALL PASS":said.filter(s=>s!=="PASS").join("\\n"); };</script>
      ${SIZES.map(([w, h, touch]) => `<iframe width="${w}" height="${h}" style="border:0" src="frame.html${touch ? "#touch" : ""}"></iframe>`).join("")}</body>`);
    const html = execFileSync(chrome, [...flags, "--window-size=1920,1080", "--virtual-time-budget=12000", "--user-data-dir=" + join(dir, "user"), "--dump-dom", pathToFileURL(join(dir, "index.html")).href],
      { env: { ...process.env, TMPDIR: dir, LIBGL_ALWAYS_SOFTWARE: "1", CUDA_VISIBLE_DEVICES: "" }, timeout: 240000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 3e7 });
    assert.match(html, /<body>ALL PASS<\/body>/, html.slice(html.indexOf("<body>"), html.indexOf("<body>") + 3000));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the collector's medals that a badge already shows are the badge's alone", () => {
  assert.deepEqual([...BADGED].sort(), ["BLOODTHIRSTY (5 STREAK)", "FIRST BLOOD", "HEADSHOT", "LONGSHOT", "SQUAD WIPE"]);
});
