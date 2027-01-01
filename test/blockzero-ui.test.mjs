import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { build } from "vite";
import { createLobby } from "../src/games/blockzero/lobby.js";
import { createHud } from "../src/games/blockzero/hud.js";
import { gunIcon, emblem, postcard } from "../src/games/blockzero/icons.js";
import { defaultLoadout, WEAPONS } from "../src/games/blockzero/weapons.js";

test("Block Zero UI imports without a DOM and ships distinct offline artwork", () => {
  assert.equal(typeof createHud, "function");
  assert.equal(typeof createLobby, "function");
  const guns = Object.keys(WEAPONS).map(gunIcon);
  assert.equal(new Set(guns).size, guns.length);
  assert.notEqual(emblem(1), emblem(55));
  for (const svg of [...guns, emblem(55), postcard("testsite")]) {
    assert.match(svg, /^<svg/);
    assert.doesNotMatch(svg, /href|https?:/);
  }
});

// Exercise the bundled UI in a file:// document with no server or network.
const chrome = [process.env.CHROME_BIN, "/usr/bin/google-chrome", "/usr/bin/chromium"].find(p => p && existsSync(p));
test("offline menus, binding conflicts, preview and HUD lifecycle", {skip:!chrome}, async () => {
  const entry = `
    import { createHud } from "/src/games/blockzero/hud.js";
    import { CAMOS } from "/src/games/blockzero/awards.js";
    import { createLobby } from "/src/games/blockzero/lobby.js";
    import { defaultLoadout, WEAPONS } from "/src/games/blockzero/weapons.js";
    const check = (ok, name) => { if (!ok) throw Error(name); };
    const root=document.body, profile={name:"<img>",look:0,xp:0,loadout:defaultLoadout(),settings:{keys:{},graphics:"high",scale:1,fov:90},stats:{kills:4,deaths:2}};
    let preview, play, kind="key";
    const label = action => ({kind,text:kind==="key"?action:"Y"});
    const looks=Array.from({length:20},(_,id)=>({id,name:"Operator "+id,role:"Recon",bio:"Test"}));
    const lobby=createLobby(root,{profile,label,maps:[{id:"a",name:"<img>"}],looks,
      on:{preview:p=>preview=p,change:()=>{},play:p=>play=p}});
    const get=s=>root.querySelector(s), click=id=>get('[data-do="'+id+'"]').click();
    lobby.open("home"); click("cycle:mode"); click("play");
    check(play.mode==="ffa"&&play.map==="a"&&!get("img"),"home selection");
    check(get("nav .connection").dataset.do==="connect:nav","guest goes straight to BotBento");
    lobby.update({status:"Confirm account connection in BotBento…"});
    lobby.update({user:{handle:"test-player",displayName:"Test player"}});
    check(!get("[role=status]").textContent,"host confirmation clears on connect");
    {
      // The operator's drag area can extend behind the account control in short windows.
      const button=get("nav .connection"), box=button.getBoundingClientRect(), hero=get(".champion");
      hero.style.cssText="position:absolute;inset:0;width:100%;height:100%";
      const hit=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
      check(hit?.closest("button")===button && button.dataset.do==="account","account button above operator");
    }
    lobby.update({user:null});
    click("page:loadout");
    for(const k of ["ar","smg","sg","mk"]) {
      click("class:"+k);
      for(const b of [...root.querySelectorAll(".gun")]) {
        const id=b.dataset.do.split(":")[1]; click("gun:"+id);
        const gun=WEAPONS[id], values=[...root.querySelectorAll(".damage strong")].map(e=>parseInt(e.textContent));
        check(values.join() === [gun.head,gun.damage,gun.lower].join(),"zone damage "+id);
        check(preview.weapon===id&&get(".damage").textContent.includes("to kill"),"damage "+id);
      }
    }
    click("slot:secondary"); click("gun:magnum"); check(preview.weapon==="magnum","sidearm");
    click("slot:primary"); click("class:smg"); click("gun:wasp"); check(preview.weapon==="wasp","class picker");
    click("class:ar"); click("gun:bx14"); click("pane:parts");
    check(get(".attachment .pips .lit") && get('[data-do="part:optic:holo"]').getAttribute("aria-pressed")==="true","selected part and pips");
    click("part:magazine:extended");
    check(get('[data-do="part:magazine:extended"]').getAttribute("aria-pressed")==="true","direct choice");
    check(preview.weapon==="bx14"&&preview.build.magazine==="extended"&&preview.rect.width>0,"weapon preview");
    click("pane:finishes"); click("finish:carbon");
    check(!profile.loadout.camos.bx14,"achievement lock");
    check(CAMOS.length>=33&&root.querySelectorAll(".finish").length===CAMOS.length&&root.querySelectorAll(".finish canvas").length===CAMOS.length,"all finishes have previews");
    profile.stats.matches=1; lobby.update({profile}); click("finish:carbon"); check(preview.camo==="carbon","unlocked finish");
    click("slot:operator"); check(preview.look===0,"operator");
    check(root.querySelectorAll(".roster button").length===20,"complete roster"); check(root.querySelectorAll(".roster em").length===12,"cyber badges");
    click("inspect:7"); check(preview.look===7&&profile.look===0,"inspect without equipping");
    check(preview.gun==="bx14"&&preview.build.magazine==="extended"&&preview.camo==="carbon","operator kit");
    click("default"); check(profile.look===7&&get(".default-op"),"default lobby operator");
    click("page:settings"); check(preview===null,"preview cleared");
    click("group:Account & Privacy");
    check(get(".account-actions [data-do=sync]").disabled,"guest sync disabled");
    lobby.update({user:{handle:"river",displayName:"River"},sync:"Synced",syncedAt:Date.now()});
    check(get(".connection").getAttribute("aria-label")==="Connected · @river · Synced" &&
      get(".connection span").innerText==="@river" && get(".connection em").innerText==="Synced","account status");
    const panel=get(".bz.lobby");
    for(const [width,height,sync,status] of [[320,540,"Synced","Synced"],[390,844,"Offline · retrying","Not synced"],[844,390,"Offline · retrying","Not synced"]]){
      panel.style.width=width+"px"; panel.style.height=height+"px";
      lobby.update({sync});
      const account=get("nav .connection"), label=account.querySelector("em"), box=account.getBoundingClientRect();
      const handle=account.querySelector("span"), visible=handle.getBoundingClientRect();
      check(handle.innerText.includes("@river") && visible.width>0 && visible.left>=box.left-1 && visible.right<=box.right+1 &&
        handle.scrollWidth<=handle.clientWidth+1 && visible.bottom<=label.getBoundingClientRect().top+1,"handle visible above sync status");
      check(label.textContent===status && label.getBoundingClientRect().width>0 &&
        box.width>=44 && box.height>=44 && account.getAttribute("aria-label")==="Connected · @river · "+status,"readable account status");
    }
    panel.style.width=panel.style.height="";
    lobby.update({sync:"Synced"});
    check(!get(".account-actions [data-do=sync]").disabled&&get(".account-id").textContent.includes("Last cloud sync"),"cloud sync");
    click("cycle:allowSpectators");check(profile.settings.allowSpectators===false,"spectator privacy");
    click("group:Gameplay & HUD"); click("toggle:numbers"); check(profile.settings.numbers===false,"numbers default");
    click("group:Controls & shortcuts"); click("bind:jump");
    window.dispatchEvent(new KeyboardEvent("keydown",{key:"r",code:"KeyR"}));
    check(profile.settings.keys.jump==="KeyR"&&profile.settings.keys.reload==="Space","swap");
    click("reset:controls");check(!profile.settings.keys.jump&&profile.settings.numbers===false,"controls only");
    click("reset:all");check(!profile.settings.numbers,"confirm required");
    click("reset:all");check(profile.settings.numbers,"settings reset");
    click("page:home");check(preview.gun==="bx14"&&preview.camo==="carbon"&&preview.build.magazine==="extended","hero kit");
    lobby.close();
    let plan;
    const hud=createHud(root,{label,touch:false,on:{pick:value=>plan=value}});
    const v={alive:true,hp:85,team:1,me:1,mode:"tdm",time:65,score:[8,9],goal:50,ranking:[{id:1,name:"<img>",team:1,kills:2,deaths:1,assists:0,score:200}],
      weapon:{id:"bx14",mag:23,size:30,reserve:90,name:"BX-14"},other:{id:"m9"},frags:1,streak:1,banked:[0,0,0],tags:[],spread:8,ads:0,onTarget:"ally"};
    hud.show(true); hud.update(v,.01);
    check(get(".match b").textContent==="9"&&!get(".safe").hidden,"ally and relative scores");
    const obs=new MutationObserver(()=>{}); obs.observe(hud.el,{subtree:true,childList:true,attributes:true,characterData:true});
    hud.update(v,.01); check(!obs.takeRecords().length,"unchanged frame wrote DOM"); obs.disconnect();
    kind="pad"; hud.device("gamepad"); check(get("kbd").textContent==="Y","gamepad");
    hud.event({type:"friendly"}); hud.update(v,.01); check(get(".prompt p").textContent.includes("hold fire"),"warning");
    hud.event({type:"hit",zone:"lower",damage:17,id:1,target:2});
    check(get(".amount").textContent==="17"&&get(".hit").style.transform.includes("0.68"),"lower hit");
    hud.update(v,.8); v.numbers=false; hud.event({type:"hit",zone:"upper",id:1,target:2,damage:28});
    check(get(".amount").hidden,"damage disabled");
    check(get(".hit").style.color==="rgb(220, 255, 246)","upper body hit");
    hud.event({type:"hit",zone:"head",id:1,target:2,damage:60});
    check(get(".hit.head:not(.fatal)"),"nonfatal headshot");
    hud.event({type:"kill",zone:"head",head:true,weapon:"bx14",id:1,target:2});
    check(get(".hit.head.fatal"),"confirmed headshot kill");
    hud.event({type:"score",id:1,points:125,reason:"Headshot"});
    check(get(".xp").textContent.includes("+125  HEADSHOT"),"headshot points");
    hud.event({type:"hit",zone:"head",id:2,target:1,dead:true});
    v.alive=false; v.respawn=3; v.killer={name:"Rival",weapon:"wasp",hp:40}; hud.update(v,.01);
    check(get(".death").textContent.includes("Head"),"fatal zone");
    v.alive=true; hud.update(v,.01);
    hud.event({type:"unlock",achievement:"arrival"}); check(get(".earned").textContent.includes("Carbon"),"unlock");
    v.end={unlocked:["legend"]}; hud.event({type:"end",winner:1}); hud.update(v,.01);
    check(!get(".results").hidden&&get(".results h2").textContent==="Victory"&&!get("img"),"result");
    check(get(".earned").textContent.includes("Gold leaf"),"end reward");
    v.end={...v.end,editable:true,managed:true,large:true,
      plan:{map:"coastalmeridian",mode:"tdm",difficulty:"expert",swap:false}};
    hud.update(v,.2);
    const choices=root.querySelectorAll(".bz-next .bz-choice");
    check(choices.length===4 && get("[data-next=map]").hidden,"post-match choices");
    choices[3].querySelector("button:last-child").click();
    check(plan.swap && plan.map==="coastalmeridian" && plan.mode==="tdm","swap in a large team game");
    choices[0].querySelector("button").click();
    choices[0].querySelectorAll("[role=option]")[4].click();
    check(plan.map==="canyonoutpost" && plan.mode==="br","large map change");
    hud.dispose(); lobby.dispose(); check(!get(".bz"),"cleanup");
  `;
  const bundle = await build({configFile:false,logLevel:"silent",define:{__ART_VERSION__:'"test"'},plugins:[{
    name:"blockzero-test",resolveId:id=>id.endsWith("ui-test")?"\0ui-test":null,load:id=>id==="\0ui-test"?entry:null,
  }],build:{write:false,lib:{entry:"ui-test",formats:["iife"],name:"BlockZeroTest"}}});
  const dir=mkdtempSync(join(tmpdir(),"bz-ui-"));
  try {
    const file=join(dir,"check.html");
    writeFileSync(file,`<!doctype html><body><script>try { ${bundle[0].output[0].code}
      document.body.textContent="PASS"; } catch(e) { document.body.textContent=e.stack; }</script>`);
    const result=execFileSync(chrome,["--headless","--window-size=1280,800","--disable-gpu","--disable-background-networking","--user-data-dir="+dir,"--dump-dom",pathToFileURL(file).href],
      {encoding:"utf8",timeout:20000,stdio:["ignore","pipe","pipe"]});
    assert.match(result.slice(-450),/<body>PASS<\/body>/);
  } finally { rmSync(dir,{recursive:true,force:true,maxRetries:3}); }
});

test("local, online and Settings expose shared bot preferences and reuse the invite code",async t=>{
  const {cleanSettings}=await import("../src/games/blockzero/profile.js");
  const {nextBar}=await import("../src/games/blockzero/hud.js");
  const sent=[],win=Object.assign(new EventTarget(),{parent:{postMessage:m=>sent.push(m)}});
  const el=Object.assign(new EventTarget(),{dataset:{},classList:{toggle(){}},replaceChildren(){},remove(){},
    querySelector:q=>q==="[role=status]"||q===".kit"?{}:null,
    querySelectorAll:q=>q==="[data-rule]"?[{dataset:{rule:"difficulty"},value:"expert"},{dataset:{rule:"botCount"},value:"23"}]:[]});
  const doc={querySelector:()=>true,createElement:()=>el};
  for (const [name,value] of Object.entries({document:doc,window:win,location:new URL("https://arcade.botbento.com/blockzero.html"),
    ResizeObserver:class{disconnect(){}},requestAnimationFrame:()=>1,cancelAnimationFrame(){}})) {
    const old=Object.getOwnPropertyDescriptor(globalThis,name);
    globalThis[name]=value;
    t.after(()=>{if(old)Object.defineProperty(globalThis,name,old);else delete globalThis[name];});
  }
  const profile={name:"Player",settings:cleanSettings(),xp:0,loadout:defaultLoadout()};
  let online,local;
  const lobby=createLobby({ownerDocument:doc,append(){}},{profile,maps:[{id:"testsite",name:"Test Site"}],
    on:{change(){},online:args=>online=args,play:args=>local=args}});
  const click=action=>el.onclick({target:{closest:s=>s==="button"?{dataset:{do:action}}:null}});
  function bots() {
    assert.doesNotMatch(el.innerHTML,/Save handles|data-friends|<details/);
    for(const label of ["Bot Strength","Bot Count","Off","Beginner","Standard","Hardened","Expert","Auto"])assert.ok(el.innerHTML.includes(label),label);
    assert.match(el.innerHTML,/value="23"/);assert.doesNotMatch(el.innerHTML,/value="24"/);
  }
  lobby.open();
  assert.doesNotMatch(el.innerHTML,/<select/);
  assert.match(el.innerHTML,/Match Rules · 7m · 75 Kills · Auto/);
  for (const difficulty of ["hardened","expert","off","beginner","standard"]) {
    click("cycle:difficulty");click("play");assert.equal(local.rules.difficulty,difficulty);
  }
  click("rules");bots();
  assert.match(el.innerHTML,/role="dialog"/);
  assert.equal(el.innerHTML.match(/<select/g).length,11);
  for(const label of ["Time limit","Score limit","Health","Respawn","Weapon mode"])assert.ok(el.innerHTML.includes(label));
  click("rulesDone");click("queue:online");
  assert.doesNotMatch(el.innerHTML,/<select/);
  assert.match(el.innerHTML,/Copy invite.*Invite on BotBento/);
  click("cycle:difficulty");assert.equal(profile.settings.difficulty,"hardened");
  click("rules");bots();
  const select=new EventTarget();
  Object.assign(select,{dataset:{rule:"difficulty"}});
  el.dispatchEvent(Object.defineProperty(new Event("change"),"target",{value:select}));
  click("rulesDone");
  assert.match(el.innerHTML,/Bots<\/span><strong>Expert/);
  click("friend");click("friend");click("online");
  assert.ok(online.room);assert.deepEqual(sent.map(m=>m.card.roomId),[online.room,online.room]);
  assert.equal(online.rules.difficulty,"expert");assert.equal(online.rules.botCount,23);
  click("queue:local");click("play");assert.deepEqual(local.rules,online.rules);
  click("page:settings");assert.match(el.innerHTML,/Screen Size.*Full \(100%\)/s);
  for (const id of ["wide","cinema","compact","full"]) {click("cycle:screenSize");assert.equal(profile.settings.screenSize,id);}
  assert.deepEqual([...el.innerHTML.matchAll(/data-do="group:[^"]+"[^>]*>([^<]+)/g)].map(m=>m[1]),["Graphics","Gameplay","Controls","Audio","Account"]);
  click("group:Account & Privacy");
  assert.match(el.innerHTML,/Play as Guest anytime/);
  lobby.update({embedded:true});
  assert.doesNotMatch(el.innerHTML,/Play as Guest anytime/);
  click("group:Gameplay & HUD");bots();
  click("page:loadout");click("pane:parts");
  assert.equal(el.innerHTML.match(/class="attachment"/g).length,4);
  assert.equal(el.innerHTML.match(/class="lit"/g).length,4);
  assert.match(el.innerHTML,/data-do="part:optic:holo"[^>]*aria-pressed="true"/);
  click("part:optic:iron");click("part:muzzle:compensator");
  assert.equal(profile.loadout.builds.bx14.optic,"iron");
  assert.equal(profile.loadout.builds.bx14.muzzle,"compensator");
  assert.match(el.innerHTML,/data-do="part:optic:iron"[^>]*aria-pressed="true"/);
  assert.match(el.innerHTML,/1 \/ 5/);
  assert.match(el.innerHTML,/−25% vertical recoil/);
  click("pane:guns");click("gun:nightjar");click("pane:parts");
  assert.doesNotMatch(el.innerHTML,/data-do="part:muzzle:compensator"/);
  assert.match(nextBar(),/Next Map.*Bot Strength.*Keep Teams.*Swap Teams/);
  lobby.dispose();
});

test("fullscreen button and both keyboard shortcuts toggle the document and resize",async()=>{
  const {fullscreenControls}=await import("../src/fullscreen.js");
  const ctl=new AbortController(),doc=new EventTarget(),win=new EventTarget(),button={setAttribute(){}};
  let resized=0;
  doc.documentElement={requestFullscreen:()=>doc.fullscreenElement=doc.documentElement};
  doc.exitFullscreen=()=>doc.fullscreenElement=null;
  fullscreenControls(doc,win,button,ctl.signal,()=>resized++,()=>true,assert.fail);
  await button.onclick();assert.ok(doc.fullscreenElement);
  for(const [key,altKey] of [["Enter",true],["F11",false]]) {
    const e=Object.assign(new Event("keydown",{cancelable:true}),{key,altKey});
    win.dispatchEvent(e);await Promise.resolve();assert.ok(e.defaultPrevented);
    assert.equal(!!doc.fullscreenElement,!altKey);
  }
  assert.equal(resized,3);ctl.abort();
});

test("AA modes are exclusive, DPR is capped and the hands pass never spends a shadow update",async t=>{
  const {createPost}=await import("../src/games/blockzero/post.js");
  globalThis.window={devicePixelRatio:3};
  globalThis.Image=class {};
  t.after(()=>{delete globalThis.window;delete globalThis.Image;});
  const scenes={world:{},hands:{visible:true},handsCamera:{}}, frames=[];
  const renderer={getContext(){},info:{reset(){}},getDrawingBufferSize:v=>v.set(100,60),capabilities:{maxSamples:8},
    setRenderTarget(){},clear(){},clearDepth(){},shadowMap:{autoUpdate:true,needsUpdate:true},
    render(scene){frames.push(scene);if(scene===scenes.hands) assert.deepEqual(this.shadowMap,{autoUpdate:false,needsUpdate:false});}};
  const settings={graphics:"auto",aa:"auto",bloom:false};
  const post=createPost({renderer,scenes,settings,high:true});
  for(const [preset,dpr] of Object.entries({low:1,medium:1.25,auto:1.35,high:1.5,ultra:2})){
    settings.graphics=preset;
    assert.equal(post.pixelRatio(1,1),dpr);
    for(const mode of ["auto","msaa","smaa","off"]){
      settings.aa=mode;post.configure();frames.length=0;post();
      const smaa=mode==="smaa" || (mode==="auto" && ["high","ultra"].includes(preset));
      assert.equal(post.target.samples,smaa||mode==="off"?0:mode==="msaa"?4:2);
      assert.equal(frames.length,smaa?6:3);
      assert.deepEqual(renderer.shadowMap,{autoUpdate:true,needsUpdate:true});
    }
  }
  renderer.capabilities.maxSamples=2;settings.aa="msaa";post.configure();
  assert.equal(post.target.samples,2);post.dispose();
});

test("portrait requests coalesce and only the two most recently used sets stay resident",async()=>{
  const {portraitCache}=await import("../src/games/blockzero/preview.js");
  let loads=0,uploads=0,closed=0,disposed=0;
  const cache=portraitCache(async()=>{loads++;return {dispose(){disposed++;},image:{close(){closed++;}}};},resolve=>resolve());
  const renderer={initTexture(){uploads++;}};
  const first=cache.get(0,renderer);
  assert.equal(cache.get(0,renderer),first);
  await first;await cache.get(1,renderer);await cache.get(0,renderer);await cache.get(2,renderer);
  assert.deepEqual([loads,uploads,closed,disposed],[9,9,3,3]);
  assert.equal(cache.get(0,renderer),first);
  const pending=cache.get(3,renderer);
  cache.dispose();
  assert.equal(await pending,null);
  assert.deepEqual([loads,closed,disposed],[12,12,12]);
});

test("fixed scenery is baked once while operator shadows stay out of the bake",async()=>{
  const THREE=await import("three");
  const {createWorldView,lightRig}=await import("../src/games/blockzero/world.js");
  const {mapWorld}=await import("../src/games/blockzero/maps/registry.js");
  const camera=new THREE.PerspectiveCamera(), actor=new THREE.Object3D(), scene=new THREE.Scene();
  const map=createWorldView({scene,manifest:mapWorld("testsite").manifest,rig:lightRig(),high:true});
  map.trackOperators(actor,camera);
  const sun=map.sun, moving=map.group.children.find(o=>o.isDirectionalLight && o!==sun);
  assert.equal(sun.shadow.autoUpdate,false);
  assert.equal(sun.shadow.needsUpdate,true);
  assert.equal(sun.shadow.camera.layers.test(actor.layers),false);
  assert.equal(moving.shadow.camera.layers.test(actor.layers),true);
  assert.ok(camera.layers.test(actor.layers));
  const material=map.group.children.find(o=>o.receiveShadow && o.material?.isMeshStandardMaterial).material;
  const shader={uniforms:{},fragmentShader:THREE.ShaderLib.standard.fragmentShader,vertexShader:THREE.ShaderLib.standard.vertexShader};
  material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/getShadow\(directionalShadowMap\[1\]/);
  sun.shadow.needsUpdate=false;
  for(let i=0;i<120;i++) map.update(1/60,camera,720);
  map.setShadows(true,sun.shadow.mapSize.x);
  assert.equal(sun.shadow.needsUpdate,false);
  map.setShadows(true,1024);
  assert.equal(sun.shadow.needsUpdate,true);
  map.dispose();
  assert.equal(camera.layers.mask,1);
});
