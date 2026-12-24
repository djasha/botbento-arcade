import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { controllerSettings, createInput, curve, menuPad, padChoices, padFamily, padLabel, padRanges } from "../src/games/blockzero/input.js";
import { cleanSettings, createProfile, fromRemote, resetSettings, toRemote } from "../src/games/blockzero/profile.js";
import { createPings } from "../src/games/blockzero/feed.js";
import { mergeProfile } from "../worker/fps-profile.js";

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" ≠ "+b);
function setup(t,settings={},id="Xbox Wireless Controller") {
  const actions=[], devices=[], effects=[];
  const pad={id,connected:true,index:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0})),
    vibrationActuator:{playEffect(...args){effects.push(args);return Promise.resolve();}}};
  const element=new EventTarget(),doc=new EventTarget(),win=new EventTarget();
  element.ownerDocument=doc; doc.defaultView=win; win.navigator={getGamepads:()=>[null,pad]};
  const input=createInput({element,settings,onDevice:d=>devices.push(d),onAction:(...args)=>actions.push(args)});
  t.after(()=>input.dispose());
  const set=(...buttons)=>pad.buttons.forEach((b,i)=>{b.pressed=buttons.includes(i);b.value=Number(b.pressed);});
  const sample=(view,dt=.01)=>input.sample(dt,view);
  const tap=(i,view)=>{set(i);const a=structuredClone(sample(view));set();sample(view);return a;};
  return {pad,input,element,win,actions,devices,effects,sample,set,tap};
}

test("signed response curves are continuous, monotonic and reach full throw",()=>{
  for (const mode of ["dynamic","standard","linear"]) {
    close(curve(0,mode),0);close(curve(1,mode),1);
    for (let i=1;i<=100;i++) {
      const x=i/100;
      close(curve(-x,mode),-curve(x,mode));
      assert.ok(curve(x,mode)>curve(x-.01,mode));
    }
  }
  close(curve(.4,"linear"),.4); close(curve(.4,"standard"),.4**1.8);
  assert.ok(curve(.08)<.03 && curve(.6)>curve(.6,"standard"));
});
test("radial stick thresholds, independent vertical ratio, ADS and scope",t=>{
  const {pad,sample,input}=setup(t,{deadzone:.3,deadzoneRight:.1,padCurve:"linear",padSens:10,padSensY:.6,padAds:.4,adsMouse:1.5});
  pad.axes=[.2,0,.2,0];
  close(sample().moveX,0); close(sample().look[0],-.08/9);
  pad.axes=[.6,-.8,.4,.4];
  close(sample().moveX,.6); close(sample().moveZ,.8);
  const hip=sample().look[0]; close(sample().look[1],hip*.6);
  close(sample({ads:1}).look[0],hip*.4);
  close(sample({ads:1,scoped:true}).look[0],hip*.4*.47);
  input.configure({invertY:true,padSens:5});close(sample().look[1],-hip*.3);
  pad.axes=[0,0,.06,.06];close(sample().look[0],0);
});
test("outer boost ramps for 180ms, releases below .88 and obeys zero boost",t=>{
  const {pad,sample,input}=setup(t);
  pad.axes[2]=1;
  const speed=dt=>-sample({},dt).look[0]/dt;
  const start=speed(.01),middle=speed(.08);
  assert.ok(start>4 && start<middle); close(middle,4*1.225);close(speed(.09),4*1.45);
  pad.axes[2]=.88; close(speed(.1),4*curve(.78/.9));
  pad.axes[2]=1;close(speed(.01),start);
  input.configure({padTurnBoost:0}); close(speed(.1),4);
});
test("friction peaks at 38% or 45%, only inside the target cone",t=>{
  const {pad,input,sample}=setup(t);
  pad.axes[2]=.6;
  const target={yaw:0,pitch:0,distance:12},speed=sample().look[0];
  close(sample({target}).look[0],speed*.62);
  input.configure({assistMode:"precision"}); close(sample({target}).look[0],speed*.55);
  for (const patch of [{distance:70},{pitch:.3},{yaw:.3}]) close(sample({target:{...target,...patch}}).look[0],speed);
  input.configure({assistMode:"off"}); close(sample({target}).look[0],speed);
});
test("rotational assist follows strafing only with active sticks and yields at full throw",t=>{
  const {pad,input,sample}=setup(t);
  const target={yaw:.01,pitch:.01,distance:8,rate:.25};
  pad.axes[0]=.6;
  const [x,y]=sample({target}).look; assert.ok(x>y && y>0 && x<target.yaw);
  pad.axes[0]=0; close(sample({target}).look[0],0);close(sample({target}).look[1],0);
  pad.axes[2]=1;close(sample({target}).look[1],0);
  input.configure({assist:false});pad.axes=[1,0,0,0];close(sample({target}).look[0],0);
});

for (const [padLayout,jump,crouch,melee,ping] of [
  ["default",0,1,11,4],["tactical",0,11,1,4],["bumperJumper",4,1,11,0],["stickAndMove",11,1,0,4],
]) test("layout and legends agree for "+padLayout,t=>{
  const {input,set,sample,tap,element}=setup(t,{padLayout});
  const face=["A","B","X","Y","LB"];
  let pings=0;element.addEventListener("squadping",()=>pings++);
  for (const [i,action,flag] of [[jump,"jump",4],[crouch,"crouch",16],[melee,"melee",128],[2,"reload",32],[5,"frag",64],[6,"ads",2],[7,"fire",1],[10,"sprint",8]]) {
    set(i);sample();assert.equal(sample({},.07).buttons,flag);
    assert.equal(input.label(action).text,face[i]??({5:"RB",6:"LT",7:"RT",10:"LS",11:"RS"})[i]);
    set();sample();
  }
  assert.equal(tap(3).slot,1);assert.equal(tap(3).slot,0);
  tap(ping);assert.equal(pings,1);assert.equal(input.label("tactical").text,face[ping]);
  assert.equal(input.label("ability").text,"LB+RB");
});
test("D-pad ping reaches the real squad marker, including the 350ms danger edge",t=>{
  const {element,tap}=setup(t);
  const p={alive:true,team:0},match={time:0,byId:()=>p,aimOf:()=>({x:0,y:1,z:0,dx:0,dy:0,dz:-1}),trace:()=>({wall:true,t:9})};
  let now=0;
  const pins=createPings(match,0,null,null,()=>now);
  element.addEventListener("squadping",pins.tap);tap(12);
  assert.equal(pins.list()[0].kind,"move");now=350;tap(12);
  assert.equal(pins.list()[0].kind,"danger");pins.dispose();
});
test("both bumper orders consume the singles once, including Bumper Jumper",t=>{
  for (const first of [4,5]) {
    const {set,sample,actions,element}=setup(t,{padLayout:"bumperJumper"});
    element.addEventListener("squadping",()=>actions.push("unexpected ping"));
    set(first);assert.equal(sample().buttons,0);
    set(4,5);assert.equal(sample().buttons,0);assert.equal(sample({},.1).buttons,0);
    set(9-first);sample();set(4,5);sample();set();assert.equal(sample().buttons,0);
    assert.deepEqual(actions,[["ability",true]]);
  }
});
test("overlapping long bumper holds do not activate a late chord",t=>{
  const {set,sample,actions}=setup(t);
  set(5);sample();assert.equal(sample({},.1).buttons,64);
  set(4,5);sample();set();sample();
  assert.deepEqual(actions,[]);
});
test("spectator triggers, camera, and death loadout stay separate from combat",t=>{
  const {tap,actions}=setup(t);
  for (const i of [7,6,3,13,5,14]) {
    const cmd=tap(i,{watching:true});
    assert.equal(cmd.buttons,0);assert.equal(cmd.slot,-1);
  }
  assert.deepEqual(actions.map(a=>a[0]),["watchNext","watchPrev","camera","quick"]);
});
test("new scorestreak defaults match the HUD and legacy custom bindings survive",t=>{
  const {input,win}=setup(t,cleanSettings());
  const send=(type,code)=>win.dispatchEvent(Object.assign(new Event(type),{code}));
  for (let i=0;i<3;i++) {
    const key=String(i+5);
    assert.equal(input.label("streak"+(i+1)).text,key);
    send("keydown","Digit"+key);assert.equal(input.sample(.016).streak,i);send("keyup","Digit"+key);
  }
  const settings={keys:{jump:"KeyJ",streak1:"KeyP"}};
  const profile=createProfile({storage:{getItem:()=>JSON.stringify({settings}),setItem(){}}});
  assert.deepEqual(profile.data.settings.keys,{jump:"KeyJ",streak1:"KeyP",streak2:"Digit7",streak3:"Digit5"});
  profile.dispose();
});
test("utility tap, one-shot long inspect, earned streak cycling and quick loadout",t=>{
  const {set,sample,actions,tap}=setup(t);
  tap(14);set(14);assert.equal(sample({},.44).inspect,false);assert.equal(sample({},.02).inspect,true);
  assert.equal(sample().inspect,false);set();sample();tap(13);
  assert.deepEqual(actions,[["utility",true],["quick",true]]);
  const view={banked:[1,0,2]};
  assert.deepEqual([tap(15,view).streak,tap(15,view).streak,tap(15,view).streak],[0,2,0]);
  assert.equal(tap(15,{banked:[0,0,0]}).streak,-1);
});
test("interaction priority, seats, analog throttle and reverse, drift, turbo, heli and chute",t=>{
  const {set,tap,sample,actions,pad}=setup(t,{padLayout:"stickAndMove"});
  const rover={vehicle:{kind:"rover"},seat:0},heli={vehicle:{kind:"heli",air:true},seat:0};
  assert.equal(tap(2,{canOpen:true}).buttons,0);
  assert.equal(tap(2,{...rover,seat:-1,canOpen:true}).vehicle,1);
  assert.deepEqual(actions,[["supply",true]]);
  assert.equal(tap(2,rover).vehicle,1);assert.equal(tap(5,rover).vehicle,2);
  assert.equal(tap(5,{...rover,seat:1}).vehicle,2);
  set(7,10,0);pad.buttons[7].value=.7;close(sample(rover).moveZ,.7);assert.equal(sample(rover).buttons,12);
  set(6);close(sample(rover).moveZ,-1);assert.equal(sample(rover).buttons,0);
  assert.equal(sample(heli).buttons,16);set(7);assert.equal(sample(heli).buttons,4);
  assert.equal(tap(0,{chute:true}).buttons,4);
});
test("held menu button is suppressed until released, rumble honors vibration and disconnect",t=>{
  const {pad,input,set,tap,sample,effects}=setup(t);
  set(0);input.suppressHeld();assert.equal(sample().buttons,0);
  set(0,7);assert.equal(sample().buttons,1);set();sample();assert.equal(tap(0).buttons,4);
  input.rumble(.6,.3,90);input.configure({vibration:false});input.rumble(1,1,100);
  assert.deepEqual(effects,[["dual-rumble",{strongMagnitude:.6,weakMagnitude:.3,duration:90}]]);
  set(14);sample();pad.connected=false;sample();assert.equal(input.device,"kbm");
});
test("auto-detection, forced icons and reconnecting on a different family",t=>{
  const {input,pad,tap}=setup(t);
  for (const [id,family,glyphs] of [
    ["Xbox 360","xbox","A B X Y RB LT LB+RB"],["DualSense","ps","✕ ○ □ △ R1 L2 L1+R1"],
    ["Nintendo Switch Pro Controller","switch","B A Y X R ZL L+R"],["Generic USB","pad","1 2 3 4 R1 L2 L1+R1"],
  ]) {
    pad.id=id;tap(0);assert.equal(padFamily(id),family);
    assert.equal(["jump","crouch","reload","swap","frag","ads","ability"].map(k=>input.label(k).text).join(" "),glyphs);
  }
  input.configure({padGlyphs:"ps"});assert.equal(input.label("interact").text,"□");
  assert.equal(padLabel("pause",{padGlyphs:"switch"}).text,"+");
  assert.equal(padFamily("Wireless Controller (Vendor: 045e)"),"xbox");
  assert.equal(padFamily("Wireless Controller (Vendor: 057e)"),"switch");
});
test("profile limits, worker rejection, legacy assist and scale migration",()=>{
  assert.deepEqual(controllerSettings(),{padSens:5,padSensY:.8,padAds:.72,padTurnBoost:.45,deadzone:.12,deadzoneRight:.1,
    padCurve:"dynamic",padLayout:"default",padGlyphs:"auto",assistMode:"dynamic",assist:true,vibration:true});
  for (const [k,[base,min,max]] of Object.entries(padRanges)) {
    const remote=k==="padSens"?"gamepad":k;
    for (const [v,local] of [[NaN,base],[max+1,max],[min-1,min]]) {
      assert.equal(cleanSettings({[k]:v})[k],local);
      assert.equal(mergeProfile(null,{settings:{[remote]:v}}),null);
    }
    for (const v of [min,max]) assert.equal(mergeProfile(null,{settings:{[remote]:v}}).settings[remote],v);
  }
  for (const [k,values] of Object.entries(padChoices)) {
    assert.equal(cleanSettings({[k]:"other"})[k],values[0]);assert.equal(mergeProfile(null,{settings:{[k]:"other"}}),null);
    for (const v of values) assert.equal(mergeProfile(null,{settings:{[k]:v}}).settings[k],v);
  }
  assert.equal(mergeProfile(null,{settings:{vibration:1}}),null);
  assert.equal(cleanSettings({assist:false}).assistMode,"off");
  assert.equal(fromRemote({settings:{assist:false}}).settings.assistMode,"off");
  assert.equal(mergeProfile({settings:{gamepad:1,assist:false}},{}).settings.gamepad,5);
  assert.equal(mergeProfile(null,{settings:{assist:false}}).settings.assistMode,"off");
});
test("all controller values survive local storage, cloud and isolated resets",()=>{
  let raw=JSON.stringify({settings:{padSens:1,assist:false}});
  const storage={getItem:()=>raw,setItem:(_,value)=>raw=value};
  const first=createProfile({storage});assert.equal(first.data.settings.padSens,5);assert.equal(first.data.settings.assistMode,"off");
  first.change({settings:{padSens:14,padSensY:1.1,padAds:.83,padTurnBoost:.68,deadzone:.22,deadzoneRight:.14,padCurve:"linear",
    padLayout:"tactical",padGlyphs:"switch",assistMode:"precision",vibration:false,mouse:2,fov:100,keys:{reload:"KeyH"}}});
  first.dispose();
  const second=createProfile({storage}), s=second.data.settings;
  assert.deepEqual(s,first.data.settings); assert.equal(s.assist,true);
  const remote=mergeProfile(null,toRemote(second.data));
  assert.deepEqual(fromRemote(remote).settings,s);
  const reset=resetSettings(s,"controller");
  assert.deepEqual(reset,{...s,...controllerSettings()});
  assert.deepEqual(resetSettings(s,"keys"),{...s,keys:{}});
  assert.deepEqual(resetSettings(s,true),{...cleanSettings(),fov:100});
  assert.deepEqual(fromRemote(mergeProfile(remote,toRemote({settings:reset}))).settings,reset);
  second.dispose();
});
test("menu priming, directional repeat, remapped families and right-stick integration",t=>{
  const {win,pad,set}=setup(t);
  const keys=[],turns=[],devices=[];
  const tick=menuPad(k=>keys.push(k),f=>devices.push(f),(x,y)=>turns.push([x,y]));
  set(1);tick(0,win.navigator);tick(1000,win.navigator);assert.deepEqual(keys,[]);
  set();tick(1010,win.navigator);pad.axes[1]=1;tick(1020,win.navigator);tick(1250,win.navigator);tick(1380,win.navigator);
  pad.axes=[0,0,.7,-.5];tick(1396,win.navigator);
  assert.deepEqual(keys,["ArrowDown","ArrowDown"]);assert.ok(turns[0][0]>0 && turns[0][1]<0);
  for (const i of [4,5,6,7,2,3]) {set(i);tick(1400,win.navigator);}
  assert.deepEqual(keys.slice(2),["Prev","Next","InnerPrev","InnerNext","Quick","Rules"]);
  assert.equal(devices.at(-1),"xbox");
});

// Bundle the real modules into a local page. Drive the public Gamepad API
// across actual focus, shadow DOM, popovers and form change handlers.
const chrome=[process.env.CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].find(p=>p && existsSync(p));
test("browser: controller lobby, sub-tabs, preview, pause, server dialogs, live HUD, loadout and results",{skip:!chrome},async()=>{
  const entry=`
    import {createLobby} from "/src/games/blockzero/lobby.js";
    import {createFpsLobby} from "/src/games/blockzero/cloud-lobby.js";
    import {createInput} from "/src/games/blockzero/input.js";
    import {createHud} from "/src/games/blockzero/hud.js";
    import {createProfile} from "/src/games/blockzero/profile.js";
    import {createPreview} from "/src/games/blockzero/preview.js";
    import {matchTools} from "/src/games/blockzero/match-tools.js";
    const root=document.querySelector("main"), $=q=>root.querySelector(q), button=id=>$('[data-do="'+id+'"]');
    const check=(ok,what)=>{if(!ok)throw Error(what+" (focus "+document.activeElement?.outerHTML.slice(0,85)+")")};
    const pad={id:"Xbox",connected:true,index:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    Object.defineProperty(navigator,"getGamepads",{value:()=>[null,pad]});
    const raf=new Map(); let serial=0,time=0;
    window.requestAnimationFrame=f=>{raf.set(++serial,f);return serial};
    window.cancelAnimationFrame=i=>raf.delete(i);
    const frame=()=>{time+=16;for(const [i,f] of [...raf]) {raf.delete(i); f(time)}};
    const tap=(i,step=frame)=>{pad.buttons[i].pressed=true;step();pad.buttons[i].pressed=false;step()};
    const profile=createProfile({storage:{getItem:()=>null,setItem(){}}}),data=profile.data,looks=[{id:0,name:"Nova",role:"Medic",bio:""}];
    const theatre={map:{},post:{}}, preview=createPreview({theatre,canvas:root,motion:false});
    let turn=0,play=0,back=0,ready=0,again=0,picked=0,applied=0;
    const lobby=createLobby(root,{profile:data,looks,maps:[{id:"testsite",name:"Test Site"}],on:{
      preview(p){preview.show(p)},stick(x,y){turn+=x;preview.stick(x,y)},change(){},resume(){back++},play(){play++},ready(){ready++}
    }});
    lobby.open(); frame();
    check(getComputedStyle($(".pad-legend")).display==="none","legend hidden on desktop");
    pad.axes[2]=.85;pad.axes[3]=-.6;frame();pad.axes.fill(0);
    check(turn>0 && getComputedStyle($(".pad-legend")).display==="flex","right stick and footer");
    tap(3);check($(".rule-dialog"),"Y rules");tap(1);tap(2);check(play===1,"quick play");
    tap(7);check(button("online"),"RT online");
    lobby.update({party:{host:true,ready:false,members:[{id:2,look:0,name:"B"}]}});
    tap(3);check(ready===1,"Y ready");lobby.update({party:null});tap(6);check(button("play"),"LT local");
    tap(5);check(lobby.screen==="loadout","bumper gunsmith");
    preview.update(.016);
    const gun=preview.scene.children[0], yaw=gun.rotation.y, distance=preview.camera.position.length();
    pad.axes=[0,0,.9,-.8];frame();pad.axes.fill(0);preview.update(.016);
    check(gun.rotation.y!==yaw && preview.camera.position.length()<distance,"weapon turn and zoom");
    tap(7);check($(".attachment"),"RT parts");
    tap(5);check(button("slot:secondary").getAttribute("aria-pressed")==="true","RB secondary");
    tap(5);check($(".roster"),"RB operator");tap(1);
    button("page:settings").click();tap(5);tap(5);
    check($(".controls-panel").dataset.control==="gamepad","settings opens active device");
    check($(".control-types").children.length===4,"four control types");
    button("cycle:padLayout").click();check($('[data-pad-key="crouch"]').textContent==="RS","layout updates");
    button("cycle:padGlyphs").click();button("cycle:padGlyphs").click();
    check($('[data-pad-key="select"]').textContent==="✕","override updates footer");
    tap(2);check(data.settings.padLayout==="default" && data.settings.padGlyphs==="auto","X resets only pad");
    tap(7);check($('[data-range="touchSens"]'),"touch tab");tap(7);check(button("toggle:invertY"),"general tab");
    tap(7);check(button("bind:ping") && $(".key-groups").children.length===5,"keyboard groups");
    lobby.el.dispatchEvent(new PointerEvent("pointerdown",{pointerType:"touch",bubbles:true}));
    button("group:Controls & shortcuts").click();check($(".controls-panel").dataset.control==="touch","auto touch");
    lobby.el.dispatchEvent(new PointerEvent("pointerdown",{pointerType:"mouse",bubbles:true}));
    button("group:Controls & shortcuts").click();check($(".controls-panel").dataset.control==="kbm","auto keyboard");
    lobby.open("pause");frame();tap(13);check(document.activeElement!==button("resume"),"pause focus moves");
    tap(1);check(back===1,"back resumes");lobby.dispose();preview.dispose();
    const cloud=createFpsLobby({root,account:{embedded:false,listen(cb){cb(null);return ()=>{}},signInHref:()=>"#"},autoJoin:false,hidden:true,
      url:"https://example.invalid",onBack:()=>back++,fetchImpl:async()=>Response.json({servers:[]})});
    cloud.show();frame();
    const ui=root.lastElementChild.shadowRoot;
    pad.axes[1]=1;frame();pad.axes[1]=0;frame();check(ui.activeElement!==ui.querySelector("#back"),"server stick moves");
    ui.querySelector("#create").focus();tap(0);check(ui.querySelector("#setup").open,"A opens dialog");
    tap(1);check(!ui.querySelector("#setup").open && back===1,"B dismisses dialog");tap(1);check(back===2,"B leaves server list");cloud.destroy();
    const canvas=document.createElement("canvas");root.append(canvas);
    const input=createInput({element:canvas,settings:data.settings,onDevice:k=>hud.device(k)});
    const hud=createHud(root,{label:input.label,on:{again:()=>again++,leave:()=>back++,pick:()=>picked++}});hud.show(true);
    const view={alive:true,hp:85,team:1,me:1,mode:"tdm",time:65,score:[8,9],goal:50,ranking:[],
      weapon:{id:"bx14",mag:4,size:30,reserve:90,name:"BX-14"},other:{id:"m9"},frags:1,streak:1,banked:[0,0,0],tags:[],spread:8,ads:0};
    const tick=()=>hud.update(view,.016), key=a=>$('[data-key="'+a+'"]').textContent;
    for (const [id,legends] of [["kbm","G X E Q R Z E F Space B"],["Xbox","RB ← LB+RB Y X ↑ X X A ↓"],
      ["DualSense","R1 ← L1+R1 △ □ ↑ □ □ ✕ ↓"],["Switch Pro","R ← L+R X Y ↑ Y Y B ↓"],["touch","Throw Cycle Skill Swap Load Ping TAP Board Jump Tap"]]) {
      if(id==="kbm" || id==="touch") input.active(id,true);
      else {pad.id=id;tap(10,()=>input.sample(.016))}
      tick();
      check(["frag","utility","ability","swap","reload","ping","supply","interact","cut","quick"].map(key).join(" ")===legends,"live glyphs "+id);
      if(input.device==="gamepad") check(["streak1","streak2","streak3"].every(k=>key(k)==="→"),"D-pad streaks");
      if(input.device==="kbm") check(["streak1","streak2","streak3"].map(key).join("")==="567","keyboard streaks");
      view.battle={canOpen:true,active:true,left:30};tick();check(!$(".supply-use").hidden,"supply usable");
      view.battle=null;view.near={seats:[null]};tick();check(!$(".board").hidden,"board rover");
      view.near=null;view.chute=30;tick();check(!$(".chute").hidden,"cut chute");view.chute=null;
      view.ride={air:false,seats:[1],speed:10,hp:50,maxHp:100};view.seat=0;tick();
      if(input.device==="gamepad") check($(".telemetry small").textContent.includes(key("frag")),"seat button");
      view.ride=null;view.seat=-1;
    }
    pad.id="Xbox";tap(10,()=>input.sample(.016));tick();
    const me={alive:true,spawned:0,guns:[{id:"bx14",stats:{name:"BX"}},{id:"m9",stats:{name:"M9"}}]};
    const tools=matchTools({hud,match:{time:2,world:{},list:[me],rules:{}},input,data,looks,me:()=>me,active:()=>true,
      reset(){},apply(){applied++}});
    const step=()=>tools.update(.016);
    tools.action("quick",true);step();const start=document.activeElement;tap(15,step);
    check(document.activeElement!==start && document.activeElement.closest(".bz-grid"),"D-pad quick grid");tap(0,step);check(tools.busy && $(".bz-quick h2").textContent!=="Quick loadout","A picks group");tap(1,step);
    check(tools.busy && $(".bz-quick h2").textContent==="Quick loadout","B returns to categories");
    tap(0,step);tap(0,step);check(applied===1 && !tools.busy,"A equips and closes");
    tools.dispose();
    view.end={winner:1,editable:true,plan:{map:"testsite",difficulty:"standard",mode:"tdm"}};
    tick();hud.resultsKey("ArrowUp");check(document.activeElement.closest(".bz-next"),"scoreboard focus");
    $(".bz-next [aria-haspopup]").focus();hud.resultsKey("Enter");hud.resultsKey("ArrowDown");hud.resultsKey("Enter");
    check(picked===1,"controller selects rotation");$(".go").focus();hud.resultsKey("Enter");hud.resultsKey("Escape");
    check(again===1 && back===3,"controller rematch and exit");
    input.dispose();hud.dispose();profile.dispose();
  `;
  const [{output:[chunk]}]=await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},
    plugins:[{name:"controller-test",resolveId:id=>id.endsWith("pad-test")?"\0pad-test":null,load:id=>id==="\0pad-test"?entry:null}],
    build:{write:false,lib:{entry:"pad-test",formats:["iife"],name:"ControllerTest"}}});
  const scratch=join(homedir(),".cache","botbento-scratch");mkdirSync(scratch,{recursive:true});
  const dir=mkdtempSync(join(scratch,"bz-pad-"));
  try {
    const file=join(dir,"pad.html");
    writeFileSync(file,`<!doctype html><main style="position:absolute;inset:0"></main><script>try{${chunk.code}
      document.body.textContent="PASS";}catch(e){document.body.textContent=e.stack}</script>`);
    const html=execFileSync(chrome,["--headless","--disable-gpu","--disable-gpu-compositing","--use-gl=angle","--use-angle=swiftshader",
      "--enable-unsafe-swiftshader","--disable-vulkan","--no-sandbox","--disable-background-networking","--window-size=1280,800",
      "--user-data-dir="+dir,"--dump-dom",pathToFileURL(file).href],{env:{...process.env,TMPDIR:dir,LIBGL_ALWAYS_SOFTWARE:"1"},
      timeout:45000,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:8e6});
    assert.match(html.slice(-1600),/<body>PASS<\/body>/);
  } finally {rmSync(dir,{recursive:true,force:true,maxRetries:3});}
});
