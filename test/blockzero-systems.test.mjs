import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assist, bindings, cleanKeys, createInput, curve, deadzone } from "../src/games/blockzero/input.js";
import { cleanSettings, createProfile, fromRemote, PROFILE_KEY, toRemote } from "../src/games/blockzero/profile.js";
import { GUNS, PRIMARIES, SECONDARIES, wireId } from "../src/games/blockzero/weapons.js";
import { STATS, createTally } from "../src/games/blockzero/awards.js";
import { createSound } from "../src/games/blockzero/audio.js";

class Target extends EventTarget {
  style = { setProperty(key, value) { this[key] = value; } };
  dataset = {};
  children = [];
  append(node) { this.children.push(node); }
  remove() { this.removed = true; }
  querySelector() { return new Target(); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 400 }; }
  send(type, props) { this.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), props)); }
}
function inputFixture(settings, pad) {
  const element = new Target(), doc = new Target(), win = new Target(), actions = [], devices = [];
  element.ownerDocument = doc; element.parentElement = new Target();
  doc.createElement = () => new Target(); doc.defaultView = win;
  win.navigator = { getGamepads: () => [pad] };
  const input = createInput({ element, settings, onDevice: d => devices.push(d), onAction: (...a) => actions.push(a) });
  return { input, element, doc, win, actions, devices, root: element.parentElement.children[0] };
}
test("radial deadzone, signed curve, limited assist, allowlisted bindings", () => {
  assert.equal(deadzone(.09), 0); assert.equal(deadzone(1.3), 1); assert.equal(deadzone(.75,.5), .5);
  assert.equal(curve(-.5), -curve(.5)); assert.ok(curve(.5) < .5);
  assert.equal(assist({ yaw: .4, pitch: 0, distance: 8 }, .016), 0);
  assert.equal(assist({ yaw: 0, pitch: 0, distance: 90 }, .016), 0);
  const w = assist({ yaw: .01, pitch: 0, distance: 8 }, .016); assert.ok(w > 0 && w < .08);
  assert.deepEqual(cleanKeys({ jump: "KeyK", crouch: "<x>", bad: "A" }), { jump: "KeyK" });
  assert.equal(bindings.jump, "Space");
});
test("after a slow map load, click to aim without firing or repeating a denied request", async () => {
  const { input, element, doc, win } = inputFixture({});
  const activation = win.navigator.userActivation = { isActive: false };
  const requests = [];
  element.requestPointerLock = async opts => {
    requests.push(Boolean(opts));
    if (opts) throw new DOMException("Raw movement unavailable", "NotSupportedError");
    doc.pointerLockElement = element;
  };
  doc.exitPointerLock = () => { doc.pointerLockElement = null; };
  assert.equal(await input.lock(), false);
  assert.deepEqual(requests, []);
  activation.isActive = true;
  element.send("mousedown", { button: 0 });
  assert.equal(input.sample(.016).buttons & 1, 0);
  win.send("mouseup", { button: 0 });
  assert.ok(await input.lock());
  assert.deepEqual(requests, [true, false]);
  element.send("mousedown", { button: 0 });
  assert.equal(input.sample(.016).buttons & 1, 1);
  win.send("mouseup", { button: 0 });
  input.unlock();
  assert.ok(await input.lock());
  assert.deepEqual(requests, [true, false, false]);
  input.dispose();

  const denied = inputFixture({});
  let count = 0;
  denied.element.requestPointerLock = async () => { count++; throw new DOMException("Permission denied", "NotAllowedError"); };
  assert.equal(await denied.input.lock(), false);
  assert.equal(denied.input.dragAim, true);
  assert.equal(denied.input.showAimHint, true);
  assert.equal(await denied.input.lock(), false);
  assert.equal(count, 1);
  const drag = { buttons: 2, clientX: 124, clientY: 86, movementX: 0, movementY: 0 };
  denied.element.send("mousemove", drag);
  assert.equal(denied.input.sample(.016).look[0], 0);
  denied.element.send("mousedown", { button: 2, clientX: 100, clientY: 100 });
  denied.doc.send("mousemove", drag);
  assert.equal(denied.input.sample(.016).look[0], 0);
  denied.element.send("mousemove", drag);
  const look = denied.input.sample(.016).look;
  assert.ok(look[0] < 0 && look[1] > 0);
  assert.equal(denied.input.showAimHint, false);
  denied.win.send("mouseup", { button: 2 });
  denied.element.send("mousemove", drag);
  assert.equal(denied.input.sample(.016).look[0], 0);
  denied.element.send("mousedown", { button: 0 });
  assert.equal(denied.input.sample(.016).buttons & 1, 1);
  denied.input.dispose();
});
test("keyboard, pointer fallback, edge latching, wheel, labels and blur", async () => {
  const { input, element, doc, win, actions, root } = inputFixture({ keys: { reload: "KeyH" } });
  element.requestPointerLock = async opts => { if (opts) throw Error("unsupported"); doc.pointerLockElement = element; };
  doc.exitPointerLock = () => { doc.pointerLockElement = null; };
  assert.ok(await input.lock()); assert.ok(input.locked);
  assert.deepEqual(input.label("reload"), { kind: "key", text: "H" });
  for (const code of ["KeyW","ShiftLeft","KeyH","KeyF","ControlLeft","Space","KeyG","Digit2","Digit5","Tab","Enter","Escape"]) win.send("keydown",{code});
  win.send("keyup",{code:"Space"});
  for (const button of [0,2]) element.send("mousedown",{button});
  doc.send("mousemove",{movementX:900,movementY:-400}); await new Promise(done=>setTimeout(done,90));
  doc.send("mousemove",{movementX:20,movementY:-10});
  const a = input.sample(.016);
  assert.equal(a.moveZ,1); assert.equal(a.buttons,255); assert.equal(a.slot,1); assert.equal(a.streak,2);
  assert.ok(a.look[0]<0 && a.look[1]>0 && a.look[0]>-.2,"the jump right after a pointer lock is dropped");
  assert.equal(input.sample(.016),a); assert.equal(a.buttons,251); assert.equal(a.slot,-1); assert.equal(a.streak,-1);
  element.send("wheel",{deltaY:1}); assert.equal(input.sample(.016).slot,2);
  win.send("blur"); assert.equal(input.sample(.016).buttons,0); assert.equal(a.moveZ,0);
  assert.deepEqual(actions,[["scoreboard",true],["chat",true],["pause",true],["scoreboard",false]]);
  input.dispose(); assert.ok(root.removed); assert.equal(input.locked,false);
  win.send("focus"); win.send("keydown",{code:"Space"}); assert.equal(input.sample(.016).buttons,0);
});
test("pad mapping, active device, assist, trigger edges, glyphs and disconnect", () => {
  const pad = { id:"Xbox", axes:[.03,-1,.5,0], buttons:Array.from({length:16},()=>({pressed:false})) };
  const {input,devices,actions} = inputFixture({},pad);
  for (const i of [0,1,2,3,4,5,6,7,8,9,10,11,12]) pad.buttons[i].pressed=true;
  const a=input.sample(.016,{target:{yaw:0,pitch:.02,distance:4}});
  assert.ok(a.moveZ>.99 && a.look[0]<0 && a.look[1]>0); assert.equal(a.buttons,255); assert.equal(a.slot,1); assert.equal(a.streak,0);
  assert.deepEqual(devices,["gamepad"]); assert.equal(input.label("jump").icon,"xbox-a");
  assert.equal(input.sample(.016).slot,-1);
  assert.deepEqual(actions,[["talk",true],["scoreboard",true],["pause",true]]);
  pad.connected=false; assert.equal(input.sample(.016).buttons,0); assert.deepEqual(actions.at(-1),["scoreboard",false]);
  for (const [id,icon] of [["DualSense","ps-cross"],["USB","pad-1"]]) {
    const f=inputFixture({}, {...pad,id,connected:true}); f.input.sample(.01); assert.equal(f.input.label("jump").icon,icon); f.input.dispose();
  }
  input.dispose();
});
test("concurrent touch sticks, cancel, auto-fire, and scaled controls",()=>{
  const {element,input,win,root}=inputFixture({touchScale:1.3,autoFire:true});
  for(const [pointerId,clientX] of [[1,50],[2,600]]) element.send("pointerdown",{pointerId,clientX,clientY:180,pointerType:"touch"});
  win.send("pointermove",{pointerId:1,clientX:50,clientY:90});
  win.send("pointermove",{pointerId:2,clientX:620,clientY:160});
  const a=input.sample(.01,{target:{yaw:.01,pitch:0}});
  assert.equal(input.device,"touch"); assert.equal(root.hidden,false); assert.equal(root.style["--bz-unit"],"1.3px");
  assert.equal(a.buttons,9); assert.equal(a.moveZ,1); assert.ok(a.look[0]<0&&a.look[1]>0);
  win.send("pointercancel",{pointerId:1}); assert.equal(input.sample(.01).moveZ,0); assert.equal(a.buttons,0);
  input.dispose();
});
test("profile validates storage, follows account changes and survives denied writes",()=>{
  let update, saved, unsub=false;
  const storage={getItem:key=>{assert.equal(key,PROFILE_KEY);return JSON.stringify({name:"Local",stats:{kills:-4},settings:{fov:300,scale:0,graphics:"x"}});},
    setItem:(_,v)=>{saved=JSON.parse(v);}};
  const p=createProfile({storage,account:{listen(fn){update=fn;fn({displayName:"Account"});return ()=>{unsub=true;};}}});
  assert.equal(p.data.name,"Account"); update(null); assert.equal(p.data.name,"Local");
  assert.equal(p.data.settings.graphics,"auto"); assert.equal(p.data.settings.fov,115); assert.equal(p.data.settings.scale,.5);
  assert.equal(cleanSettings().fov,90); assert.equal(cleanSettings({hrtf:"x",master:Infinity}).hrtf,true);
  let n=0; const stop=p.subscribe(()=>n++); p.award({kills:7,deaths:2,win:true,xp:500,best:4}); stop();
  p.change({settings:{scale:.75}}); assert.equal(n,2); assert.equal(saved,undefined);
  p.dispose(); assert.ok(unsub); assert.equal(saved.name,"Local"); assert.equal(saved.settings.fov,115);
  assert.deepEqual(saved.stats,{...createTally(0).stats,kills:7,deaths:2,wins:1,matches:1,best:4});
  const denied=()=>{throw Error("denied");};const q=createProfile({storage:{getItem:denied,setItem:denied}}); assert.equal(q.data.name,"Player");q.dispose();
});
test("strict wire schema, packed builds, local preferences and counter maxima",()=>{
  const patch=toRemote({name:"وحدة التدريب رقم تسعة",look:4,xp:2000,stats:{kills:17,wins:4,matches:5},settings:{padSens:2,touchScale:1.1,aa:"smaa",sharpness:.25,scale:.85,unknown:true,keys:{jump:"KeyP",x:"X"}},
    loadout:{primary:"longbow",secondary:"vectors",builds:{vectors:{muzzle:"suppressor"}}}});
  assert.ok(Buffer.byteLength(patch.displayName)<=20);
  assert.deepEqual(Object.keys(patch),["displayName","operatorId","xp","rank","kills","deaths","wins","achievements","skins","builds","settings"]);
  assert.deepEqual(Object.keys(patch.settings),["fov","mouse","touch","gamepad","deadzone","keybinds","graphics","audio","presenceVisibility","defaultRoomJoin","allowInvitesFrom","voicePrivacy","showPublicHandle","allowSpectators","screenSize","difficulty","botCount","scale","sharpness","aa","shadows","bloom","overlay","adsMouse","invertY","assist","autoSprint","holdAds","holdCrouch","autoFire","touchSens","sfx","hrtf","motion","numbers","crosshair","openMic","voiceChannel","loadoutSlot"]);
  assert.deepEqual(patch.settings.keybinds,{jump:"KeyP"});
  const data=fromRemote(patch,{xp:2500,stats:{wins:9,best:3},settings:{hrtf:false}});
  assert.equal(data.settings.aa,"smaa"); assert.equal(data.settings.sharpness,.25); assert.equal(data.settings.scale,.85);
  assert.equal(data.xp,2500); assert.equal(data.stats.kills,17); assert.equal(data.stats.wins,9); assert.equal(data.stats.best,3);
  assert.equal(data.look,4); assert.equal(data.settings.hrtf,true); assert.equal(data.settings.padSens,2); assert.equal(data.loadout.secondary,"vectors");
  assert.deepEqual(toRemote(data).builds,patch.builds);
});
test("in-flight sync preserves edits and merges save response",async()=>{
  let patch;
  const p=createProfile({sync:{load:async()=>toRemote({xp:1200,settings:{fov:88}}),save:async v=>{patch=v;return {kills:6};}}});
  const pending=p.sync(); assert.equal(p.sync(),pending); p.change({settings:{fov:99}});
  assert.equal(await pending,true); assert.equal(patch.settings.fov,99); assert.equal(p.data.xp,1200); assert.equal(p.data.stats.kills,6);p.dispose();
});
test("mono sprite bounds and headless sound lifecycle",async()=>{
  const read=name=>readFileSync(new URL("../public/blockzero/audio/shots."+name,import.meta.url));
  const data=read("wav"), index=JSON.parse(read("json"));
  // The launcher and newer rail/LMG weapons use the recorded sfx-bank or synthesised cues.
  assert.ok(data.length<450000);assert.equal(data.readUInt16LE(22),1); assert.deepEqual(Object.keys(index).sort(),[...GUNS.filter(id=>!["gl40","kestrel77","pulse99"].includes(id)),"suppressed"].sort());
  let end=0;
  for(const [at,d] of Object.values(index)){
    assert.ok(at>=end&&d>0);end=at+d;assert.ok(end*48000<=data.length);
    let peak=0;for(let i=Math.round(at*24000);i<Math.round(end*24000);i++)peak=Math.max(peak,Math.abs(data.readInt16LE(44+i*2)));
    assert.ok(peak>24000&&peak<32000);
  }
  const s=createSound();await s.resume();s.listener(0,1,0);s.fire("bx14");s.event({type:"step"});s.ambience(true);s.dispose();
});

// Set BZ_PLAYWRIGHT to the absolute path of a Playwright index.mjs to run locally.
test("Chrome renders every cue and fallback without silence or clipping", { skip: !process.env.BZ_PLAYWRIGHT }, async () => {
  const { chromium } = await import(process.env.BZ_PLAYWRIGHT);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      // The map registry uses the same Three.js addon as the production bundle.
      if (path === "/") return route.fulfill({
        contentType: "text/html",
        body: `<!DOCTYPE html><script type="importmap">{"imports":{
          "three/addons/libs/fflate.module.js":"/node_modules/three/examples/jsm/libs/fflate.module.js"
        }}</script><canvas></canvas>`,
      });
      const file = new URL(".." + (path.startsWith("/blockzero/") ? "/public" : "") + path, import.meta.url);
      return route.fulfill({ path: file.pathname });
    });
    await page.goto("http://localhost/");
    const rows = await page.evaluate(async () => {
      const { createSound } = await import("/src/games/blockzero/audio.js");
      let ctx;
      window.AudioContext = class extends OfflineAudioContext {
        constructor() { super(2, 24000 * 2.4, 24000); ctx = this; }
      };
      const { GUNS } = await import("/src/games/blockzero/weapons.js");
      const shots = [...GUNS, "suppressed"], results = [];
      const sounds = [...shots, "unlock","stand","whizz","distant","lower","magIn","magOut","pump","cycle","lowAmmo","far", "remote","occluded","bolt","shell","reload","dry","slide","jump","land","mantle","melee","slash",
        "clink","explode","orbital","hit","headshot","kill","headKill","triple","streak","capture","heartbeat","friendly","click","hover","confirm","back",
        0,1,2,3,4,5,6,7,"wind","lobby","burst", ...shots.map(k => "fallback-" + k)];
      for (const k of sounds) {
        if (String(k).startsWith("fallback-")) window.fetch = async () => { throw Error("offline"); };
        const s = createSound({ music: k !== "wind", settings: { master: 1 } });
        await s.resume();
        if (typeof k === "number") s.step({ mat: k });
        else if (k === "lobby" || k === "wind") s.ambience(true);
        else if (k === "far") s.fire("osprey",{ x: 2, y: 1, z: -45 });
        else if (k === "whizz") s.event({ type: k, x: .2, y: 1, z: -.5 });
        else if (k === "remote" || k === "occluded") s.event({ type: "fire", weapon: "bx14", ox: 6, oy: 1, oz: -6, id: 1 },
          { indoor: true, occlusion: k === "remote" ? 0 : 1 });
        else if (k === "triple") {
          const nodes = [], make = ctx.createBufferSource.bind(ctx);
          ctx.createBufferSource = () => { const node = make(); nodes.push(node); return node; };
          for (let i=0; i<3; i++) s.event({type:"kill",id:0,target:i+1,head:i===2});
          // Each elimination layers a short impact under a separate rising confirmation.
          const hits = nodes.filter((_,i) => i%2 === 0);
          const cues = nodes.filter((_,i) => i%2 === 1);
          const rates = cues.map(node => node.playbackRate.value);
          if (nodes.length !== 6 || !hits.every(node => node.buffer && node.buffer === hits[0].buffer) ||
              rates[0] >= rates[1] || rates[1] >= rates[2] || !cues.every(node => node.buffer) ||
              cues[0].buffer !== cues[1].buffer || cues[1].buffer === cues[2].buffer) {
            throw Error("Missing rising kill chime or headshot sample: " + nodes.length + " layers");
          }
        }
        else if (k === "burst") for (let j = 0; j < 28; j++) s.fire("longbow", { x: j-10, y: 1, z: -2, indoor: true });
        else if (shots.includes(k) || k.startsWith("fallback-")) s.fire(k.replace("fallback-", ""), { own: true });
        else s.ui(k);
        const buf = await ctx.startRendering();
        let peak = 0, sum = 0;
        for (let ch = 0; ch < 2; ch++) for (const x of buf.getChannelData(ch)) { peak = Math.max(peak, Math.abs(x)); sum += x*x; }
        results.push({ k, peak, rms: Math.sqrt(sum / (buf.length*2)) });
        s.dispose();
      }
      return results;
    });
    for (const r of rows) {
      console.log(r.k, r.peak.toFixed(5), r.rms.toFixed(6));
      assert.ok(r.peak < 1 && r.rms > .00001, String(r.k));
    }
    assert.ok(rows.find(r => r.k === "remote").rms > rows.find(r => r.k === "occluded").rms);
  } finally { await browser.close(); }
});

test("offline preferences survive reopening and sync preserves additional cloud presets", async () => {
  let raw, sent;
  const storage = { getItem: () => raw, setItem: (_, s) => { raw = s; } };
  const offline = createProfile({ storage });
  offline.change({ settings: { fov: 110 } }); offline.dispose();
  const remote = toRemote({ settings: { fov: 88 } });
  remote.builds.push({ ...remote.builds[0], name: "Reserve", primary: 1, extra: true });
  const p = createProfile({ storage, sync: { load: async () => remote, save: async v => { sent = v; } } });
  assert.ok(await p.sync()); assert.equal(sent.settings.fov,110);
  assert.equal(sent.builds[1].name,"Reserve"); assert.equal(sent.builds[1].primary,1);
  assert.equal(sent.builds[1].extra,undefined); p.dispose();
});

test("per-device sprint defaults and toggled ADS/crouch reset", () => {
  const defaults = cleanSettings();
  assert.equal(defaults.holdAds, true); assert.equal(defaults.holdCrouch, true);
  const { input, win, element } = inputFixture({ ...defaults, holdAds: false, holdCrouch: false });
  win.send("keydown",{ code: "KeyW" });
  assert.equal(input.sample(.01).buttons, 0);
  input.configure({ autoSprint: true });
  for (const expected of [26,8,26]) {
    element.send("mousedown",{ button: 2 }); win.send("mouseup",{ button: 2 });
    win.send("keydown",{ code: "ControlLeft" }); win.send("keyup",{ code: "ControlLeft" });
    assert.equal(input.sample(.01).buttons, expected);
    assert.equal(input.sample(.01).buttons, expected);
  }
  input.clear(); assert.equal(input.sample(.01).buttons, 0);
  for (const slot of [0,1]) {
    win.send("keydown",{ code: "Digit" + (slot+1) });
    assert.equal(input.sample(.01).slot,slot);
  }
  element.send("wheel",{ deltaY: -1 }); assert.equal(input.sample(.01).slot,0);
  input.dispose();
});

test("career tallies grant achievements once and gate finishes", () => {
  const p = createProfile(), tally = createTally(3);
  p.change({ loadout: { camos: { scout: "flag", m9: "carbon", bx14: "gold" } } });
  assert.deepEqual(p.data.loadout.camos,{});
  tally.event({ type:"kill", id:3, weapon:"scout", far:40, air:true, revenge:true, head:true, streak:7 });
  tally.event({ type:"score", id:3, reason:"Holding" });
  assert.deepEqual(p.award({ stats:tally.stats, xp:90, win:true }), ["arrival","raise"]);
  p.change({ loadout: { camos: { scout:"flag", m9:"carbon", bx14:"gold" } } });
  assert.deepEqual(p.data.loadout.camos,{ scout:"flag", m9:"carbon" });
  assert.deepEqual(p.award({ stats:tally.stats, xp:10 }), []);
  assert.deepEqual(Object.keys(p.data.stats),STATS);
  for (const key of ["kills","mk","heads","air","far","revenge","hold","matches"]) assert.equal(p.data.stats[key],2);
  assert.equal(p.data.stats.best,7); assert.equal(p.data.stats.wins,1); assert.equal(p.data.xp,100);
  p.dispose();
});

test("every primary and secondary pair survive repeated worker-compatible round trips", async () => {
  for (const primary of PRIMARIES) for (const secondary of SECONDARIES) {
    let remote = null;
    const p = createProfile({ sync: { load: async () => remote, save: async v => remote = v } });
    p.change({ loadout: { primary, secondary, builds: { [primary]: { magazine: "fast" } } }, stats: { air:4, kills:11 } });
    assert.ok(await p.sync());
    const b = remote.builds[0];
    assert.equal(b.primary, wireId(primary)); assert.equal(b.secondary, wireId(secondary));
    assert.equal(remote.air,undefined); remote.kills = 13;
    assert.ok(await p.sync());
    assert.equal(p.data.stats.air,4); assert.equal(p.data.stats.kills,13);
    assert.equal(p.data.loadout.primary,primary); assert.equal(p.data.loadout.secondary,secondary);
    assert.equal(p.data.loadout.builds[primary].magazine,"fast"); p.dispose();
  }
});

test("Block Zero ships both operator LODs with the clip skeleton and fitted gloves", () => {
  const asset = name => readFileSync(new URL("../public/blockzero/weapons/" + name, import.meta.url));
  const bytes = asset("operator.glb"), clips = asset("moves.json"), moves = JSON.parse(clips);
  const street = asset("street.glb");
  assert.ok(bytes.length + street.length + clips.length + asset("lite.glb").length + asset("hands.glb").length <= 6_000_000);
  const glb = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  const meshes = new Map(glb.meshes.map(m => [m.name, m.primitives[0]]));
  const extra = JSON.parse(street.subarray(20, 20 + street.readUInt32LE(12)));
  assert.ok(extra.extensionsRequired.includes("EXT_meshopt_compression"));
  for (const m of extra.meshes) meshes.set(m.name,m.primitives[0]);
  const source = name => /^look[567]/.test(name) ? extra : glb;
  const triangles = name => source(name).accessors[meshes.get(name).indices].count / 3;
  for (const suffix of ["", "_far"]) {
    const gloves = [...meshes.keys()].filter(n => n.startsWith("glove_") && n.endsWith("_far") === !!suffix);
    for (const grips of Object.values(moves.grips)) {
      for (const grip of Object.values(grips)) assert.ok(gloves.includes("glove_" + grip.name + suffix));
    }
    for (let i = 0; i < 8; i++) {
      const name = "look" + i + suffix;
      const model = source(name);
      const node = model.nodes.find(n => n.name === name);
      assert.deepEqual(model.skins[node.skin].joints.map(j => model.nodes[j].name), moves.bones);
      assert.equal(meshes.get(name).material, meshes.get("look0").material);
      const count = triangles(name) + 2 * Math.max(...gloves.map(triangles));
      assert.ok(suffix ? count <= 3200 : count >= 12000 && count <= 18000, name + " triangles " + count);
    }
  }
});

test("the shareable Block Zero operator is a clean, repaintable figure standing on the ground", async () => {
  const { Box3, Vector3 } = await import("three");
  const { createAsset } = await import("../src/games/blockzero/model.js");
  const model = createAsset("#ff0044"), other = createAsset("#00aaff");
  const size = new Box3().setFromObject(model).getSize(new Vector3()), floor = new Box3().setFromObject(model).min.y;
  assert.ok(size.y > 1.6 && size.y < 2.2, "height " + size.y);
  assert.ok(Math.abs(floor) < .05, "feet at " + floor);
  const meshes = root => { const out = []; root.traverse(o => o.isMesh && out.push(o)); return out; };
  const paint = root => meshes(root).find(m => m.name === "Squad colour").material.color.getHex();
  assert.notEqual(paint(model), paint(other));
  for (const mesh of meshes(model)) {
    for (const name of ["position", "normal"]) assert.ok(mesh.geometry.attributes[name].array.every(Number.isFinite), mesh.name + " " + name);
  }
});

test("retargeted reloads start and finish with both hands at their weapon grips", async () => {
  const { armMotion } = await import("../src/games/blockzero/arm-motion.js");
  for (const weapon of ["pistol", "smg", "shotgun", "sniper"]) {
    assert.equal(armMotion[weapon].length, 2);
    for (const track of armMotion[weapon]) {
      assert.equal(track.length, 33);
      assert.equal(track[0], 0);
      assert.equal(track.at(-1), 0);
      assert.ok(track.every(Number.isFinite) && track.some(value => value > 0));
    }
  }
});

test("every offline gun keeps finite hand and weapon transforms through an empty reload", async () => {
  const { PerspectiveCamera, Vector3 } = await import("three");
  const { createViewmodel } = await import("../src/games/blockzero/viewmodel.js");
  const { armOf } = await import("../src/games/blockzero/arms.js");
  const camera = new PerspectiveCamera(65, 16/9, .01, 100);
  camera.sunDir = new Vector3(0, 1, 0);
  const model = createViewmodel({ sunDir: camera.sunDir, sunColor: [1, 1, 1] });
  try {
    model.equip(GUNS.map(id => ({ id, build: {} })));
    for (const gun of GUNS) {
      const view = {
        gun, visible: true, empty: true, shell: armOf(gun).action === "pump", grounded: true,
        ads: 0, sprint: 0, speed: 0, crouch: false, slide: 0, swap: 0, throwing: 0, melee: 0,
        mantle: 0, blocked: 0, lookX: 0, lookY: 0, shade: 1, indoor: 0, mag: 0, wait: 0, strafe: 0,
      };
      for (const optic of ["iron", "holo", "reflex", "scope"]) {
        model.equip([{ id:gun, build:{ optic } }]);
        model.update(1/60, { ...view, ads:1, time:.4, reload:0 }, camera);
        model.fire(false);
        model.update(1/60, { ...view, ads:1, speed:5, strafe:2, lookX:.03, lookY:-.01, time:.5, reload:0 }, camera);
        const { root, sight, scoped, parts } = model.gun;
        const point = new Vector3(...sight).applyQuaternion(root.quaternion).add(root.position);
        assert.ok(Math.hypot(point.x,point.y)<1e-7, gun + " " + optic);
        assert.equal(root.visible,!scoped);
        if (parts.irons && optic!=="iron") assert.equal(parts.irons.visible,false);
      }
      for (let frame = 0; frame <= 120; frame++) {
        model.update(1/120, { ...view, reload: frame/120, time: frame/120 }, camera);
        assert.ok(model.scene.visible);
        model.scene.updateMatrixWorld(true);
        model.scene.traverseVisible(o => assert.ok(o.matrixWorld.elements.every(Number.isFinite), gun + " at frame " + frame));
      }
    }
  } finally { model.dispose(); }
});

test("surface and shelter distinguish stacked floors, vehicle cabins and outdoor lanes", async () => {
  const { getSurfaceAt, isIndoorsAt } = await import("../src/games/blockzero/maps/registry.js");
  for (const [map, x, y, z, surface, inside] of [
    ["testsite", -1.9, .42, -4, "metal", true], ["testsite", -1.9, 3, -4, "metal", false],
    ["testsite", 3.5, .62, 5.4, "metal", true], ["testsite", 0, 0, -4, "asphalt", false],
    ["testsite", -18, .02, 0, "wood", true], ["testsite", 18, 3.2, 0, "wood", true],
    ["testsite", -17.6, 1.61, -6.2, "wood", true], ["testsite", 12, 0, -8, "dirt", false],
    ["depot", 0, 0, 5, "asphalt", true], ["depot", 8, 2.8, -5, "metal", false],
    ["skydeck", 0, 3, 0, "asphalt", false], ["skydeck", -14, 3, 0, "metal", true],
    ["skydeck", -14, 6.25, 0, "metal", false], ["skydeck", 14, 0, 0, "asphalt", false],
  ]) {
    assert.equal(getSurfaceAt(map,x,y,z),surface, [map,x,y,z].join(" "));
    assert.equal(isIndoorsAt(map,x,y,z),inside, [map,x,y,z].join(" "));
  }
});

test("chat channels, PTT edges, ability and grenade cycle leave the knife on F", () => {
  const { win, input, actions } = inputFixture({});
  for (const code of ["KeyT","KeyY","KeyV","KeyE","KeyX","KeyG"]) {
    win.send("keydown",{code}); win.send("keyup",{code});
  }
  assert.deepEqual(actions,[["chat",true],["teamChat",true],["talk",true],["talk",false],["ability",true],["utility",true]]);
  assert.equal(input.sample(.016).buttons,64);
  win.send("keydown",{code:"KeyF"});
  assert.equal(input.sample(.016).buttons,128);
  input.dispose();
});

test("jump-cancelling a slide preserves momentum and releases the slide once", async () => {
  const { mapWorld } = await import("../src/games/blockzero/maps/registry.js");
  const { createMover, createBody, BTN, TICK } = await import("../src/games/blockzero/sim.js");
  const { SPRINT } = await import("../src/games/blockzero/weapons.js");
  const events = [], move = createMover(mapWorld(), {emit:e=>events.push(e)});
  const p = {...createBody(), x:-7, z:9, guns:[{stats:{move:1,sprintOut:.16,adsMove:.7,ads:.2}}]};
  const tick = buttons => move(p,{moveZ:1,buttons},TICK);
  for(let i=0;i<60;i++) tick(BTN.sprint);
  for(let i=0;i<18;i++) tick(BTN.crouch);
  assert.ok(p.slide>0 && p.speed>SPRINT);
  const entering = p.speed;
  tick(BTN.jump);
  for (let i=0;i<16;i++) tick(0);
  assert.ok(!p.grounded && p.speed>SPRINT && p.speed<entering);
  assert.deepEqual(events.filter(e=>["slide","slideEnd","jump"].includes(e)),["slide","slideEnd","jump"]);
});

test("Q remembers the last distinct slot across rapid draws and resets at spawn",()=>{
  const {win,input}=inputFixture({});
  const press=code=>{win.send("keydown",{code});win.send("keyup",{code});return input.sample(.008).slot;};
  assert.deepEqual(["Digit2","Digit3","Digit3","KeyQ","KeyQ"].map(press),[1,2,2,1,2]);
  input.spawn(0);assert.equal(press("KeyQ"),1);
  input.spawn(1);assert.equal(press("KeyQ"),0);
  input.dispose();
});

test("the mirrored knife grip draws up, travels across the view and settles back",async t=>{
  const {PerspectiveCamera,Vector3}=await import("three");
  const {createViewmodel}=await import("../src/games/blockzero/viewmodel.js");
  const camera=new PerspectiveCamera(); camera.sunDir=new Vector3(0,1,0);
  const model=createViewmodel({sunDir:camera.sunDir,sunColor:[1,1,1]});t.after(()=>model.dispose());
  model.equip([{id:"bx14",build:{}}]);
  const view={gun:"bx14",knife:true,visible:true,grounded:true,ads:0,sprint:0,speed:0,slide:0,throwing:0,melee:0,
    mantle:0,blocked:0,lookX:0,lookY:0,shade:1,indoor:0,strafe:0,time:0,reload:0,swap:1};
  const update=()=>model.update(1/60,view,camera);
  update();
  const blade=model.root.children.find(o=>o.isMesh && o.visible && o.scale.x<0);
  assert.ok(blade);assert.equal(model.gun.root.visible,false);
  const down=blade.position.y;view.swap=0;update();const ready=blade.position.clone();
  assert.ok(ready.y>down+.2 && ready.x>0 && new Vector3(0,0,-1).applyQuaternion(blade.quaternion).z<0);
  view.melee=.55;update();assert.ok(blade.position.x<0);
  view.melee=0;update();assert.ok(blade.position.distanceTo(ready)<.001);
  Object.assign(view,{speed:7,sprint:1,lookX:.02,slide:1});update();
  assert.ok(blade.position.distanceTo(ready)>.001);
});
