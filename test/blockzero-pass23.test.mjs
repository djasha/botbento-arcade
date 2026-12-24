import test from "node:test";
import assert from "node:assert/strict";
import {GUNS,wireId,ATTACHMENTS,allows,packBuild,defaultBuild,tune,damageAt} from "../src/games/blockzero/weapons.js";
import {buildGun} from "../src/games/blockzero/gunmodel.js";
import {createMatch} from "../src/games/blockzero/sim.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {getSurfaceAt,isIndoorsAt} from "../src/games/blockzero/audio.js";
import {targets,cycle,spectator,armLength} from "../src/games/blockzero/spectator.js";
import {toRemote,fromRemote} from "../src/games/blockzero/profile.js";
import {mergeProfile} from "../worker/fps-profile.js";
import {weaponStats,weaponDamage,FpsRoom} from "../worker/fps-room.js";
import {HIT_ZONE as Z} from "../worker/fps-protocol.js";

test("every gun and fitting shares all three damage curves and timing on both sides",()=>{
  assert.equal(GUNS.length,18);
  for (const [slot,id] of GUNS.map(id=>[wireId(id),id])) for(const [key,values] of Object.entries(ATTACHMENTS)) for(const v of values){
    if(!allows(id,key,v.id))continue;
    const build={...defaultBuild(id),[key]:v.id}, local=tune(id,build),server=weaponStats(slot,packBuild(build));
    assert.ok(server,id+" "+v.id);
    // A 40 mm round pays the same wherever it strikes.
    assert.ok(local.launcher || local.head>=local.damage*2 && local.head<=local.damage*2.5);
    assert.ok(local.launcher || local.lower>=local.damage*.58 && local.lower<=local.damage*.65);
    for(const [zone,code] of [["head",Z.HEAD],["upper",Z.TORSO],["lower",Z.LIMB]]) for(const d of [0,15,40,65,180])
      assert.equal(weaponDamage(server,code,d),damageAt(local,zone,d));
    for(const k of ["ads","mag","reload","empty","rpm"])assert.equal(server[k],local[k]);
    const g=buildGun(null,id,build);
    g.root.updateMatrixWorld();g.root.traverse(n=>assert.ok(n.matrixWorld.elements.every(Number.isFinite)));
    if (!["none","standard","iron","extended","fast"].includes(v.id))
      assert.ok(g.parts[v.id] || v.id==="scope" && g.parts.native,id+" "+v.id);
    if (v.id==="extended") assert.ok(g.parts.mag || g.parts.tube);
    if (v.id==="fast") assert.ok(g.parts.fastmag || g.parts.carrier);
    if (v.id==="iron") assert.ok(g.parts.irons);
    g.dispose();
  }
});

test("bot tiers, fixed count, custom local health, spawn swaps and smoke-aware sight",()=>{
  const world=mapWorld("testsite");
  let previous=Infinity;
  for(const difficulty of ["off","beginner","standard","hardened","expert"]){
    const rules={difficulty,botCount:3,health:60,minutes:3,respawn:4,weapons:"pistols",regen:false};
    const m=createMatch({world,rules}), r=new FpsRoom({rules});
    assert.equal(m.list.length,difficulty==="off"?1:4);assert.equal(r.players.length,m.list.length-1);
    assert.equal(m.seconds,180);
    const p=m.byId(0);assert.equal(p.hp,60);assert.equal(p.gun,1);
    assert.equal(m.equip(p,{secondary:"magnum"}),true);
    m.hurt(p,p,5,"frag");assert.equal(m.equip(p,{secondary:"vectors"}),false);assert.equal(p.guns[1].id,"magnum");
    if(difficulty!=="off"){
      assert.ok(r.skill.react<previous);previous=r.skill.react;
      const q=m.byId(1);
      m.frags.push({utility:"smoke",rest:true,fuse:0,x:p.x,y:p.y,z:p.z,owner:p.id});
      m.step();assert.ok(m.obscured(p,q));
    }
  }
});
test("spectators prefer living teammates and orbit arms stop short of a wall",()=>{
  const [me,a,b,c]=[0,0,0,1].map((team,id)=>({id,team,alive:id!==0,x:0,y:0,z:0,yaw:0,pitch:0}));
  const list=[me,a,b,c],team=targets(list,me,true);
  assert.deepEqual(team,[a,b]);assert.equal(cycle(team,a.id,-1),b);assert.equal(cycle(team,b.id,1),a);
  assert.equal(cycle(targets(list,null,true),a.id,0,2),c);
  const wall={raycast:()=>({t:.65})};
  assert.ok(armLength(wall,a,{x:0,y:0,z:1},4)<.5);
  const w=spectator(wall);w.pick(team);assert.equal(w.id,a.id);
  for(const mode of ["3P","Free","1P"]){w.toggle();assert.equal(w.mode,mode);}
  a.alive=b.alive=false;assert.deepEqual(targets(list,me,true),[c]);
});
test("saved controls, voice preferences, graphics and presets round trip through the Worker",()=>{
  const settings={keys:{talk:"KeyP",radio:"KeyL"},holdAds:false,holdCrouch:false,sharpness:.53,aa:false,scale:.88,adsMouse:.51,touchSens:1.6,openMic:true,voiceChannel:"team",crosshair:"gold"};
  const patch=toRemote({settings,presets:[null,{primary:"sunbird",secondary:"magnum"}]});
  const remote=mergeProfile(null,patch);assert.ok(remote);
  const restored=fromRemote(remote);
  for(const k in settings)assert.deepEqual(restored.settings[k],settings[k]);
  assert.equal(restored.presets[1].primary,"sunbird");
  for(const invalid of [{aa:1},{keybinds:{admin:"KeyP"}},{sharpness:2},{crosshair:"bad"},{touchSens:-1},{openMic:1},{voiceChannel:"private"}])
    assert.equal(mergeProfile(remote,{settings:invalid}),null);
});
test("real map indoor bounds and surface samples use the collision materials",()=>{
  for(const id of ["testsite","depot","skydeck","spiredistrict","canyonoutpost","coastalmeridian"]){
    const m=mapWorld(id).manifest,[x,y,z,a,b,c]=m.indoor[0];
    assert.equal(isIndoorsAt(id,(x+a)/2,(y+b)/2,(z+c)/2),true);
    assert.equal(isIndoorsAt(id,0,100,0),false);
    for(const [mat,material] of [[2,"metal"],[1,"wood"],[5,"dirt"]]){
      const floors=m.colliders.filter(q=>q[8]===mat && !q[7]);
      // A single dirt collider spans Test Site. Its centre is paved, so
      // probe the exposed shoulder as well as the middle of the collider.
      if(floors.length)assert.ok(floors.some(q=>[q[0],q[0]+q[3]*.2].some(x=>
        getSurfaceAt(id,x,q[1]+q[4],q[2])===material)),id+material);
    }
  }
});

test("controls reset clears previously saved bindings and preserves the rest until full reset",async()=>{
  const {cleanSettings,resetSettings}=await import("../src/games/blockzero/profile.js");
  const settings={keys:{jump:"KeyJ",talk:"KeyU"},mouse:3,deadzone:.33,holdCrouch:false,graphics:"high",openMic:true};
  const old=mergeProfile(null,toRemote({settings}));
  const next=resetSettings(settings,true);
  assert.deepEqual(next,{...cleanSettings(),graphics:"high",openMic:true});
  const saved=mergeProfile(old,toRemote({settings:next}));
  assert.deepEqual(fromRemote(saved).settings,next);
  const all=mergeProfile(saved,toRemote({settings:resetSettings(next)}));
  assert.deepEqual(fromRemote(all).settings,cleanSettings());
});
test("account switches isolate controls, unlocked finishes and default characters",async()=>{
  const {createProfile}=await import("../src/games/blockzero/profile.js");
  const store=new Map(),storage={getItem:key=>store.get(key),setItem:(k,v)=>store.set(k,v)};
  let swap;
  const profile=createProfile({storage,account:{listen(fn){swap=fn;}}});
  try {
    swap({handle:"a"});
    profile.change({look:3,stats:{best:7},loadout:{camos:{bx14:"flag",m9:"emerald"}},settings:{mouse:2}});
    const saved=mergeProfile(null,toRemote(profile.data));assert.equal(saved.operatorId,3);
    assert.deepEqual(fromRemote(saved).loadout.camos,{bx14:"flag",m9:"emerald"});
    swap({handle:"b"});assert.equal(profile.data.look,0);assert.equal(profile.data.settings.mouse,1);
    assert.deepEqual(profile.data.loadout.camos,{});
    profile.change({look:4});swap({handle:"a"});
    assert.equal(profile.data.look,3);assert.equal(profile.data.settings.mouse,2);
    assert.equal(profile.data.loadout.camos.bx14,"flag");
  } finally {profile.dispose();}
});
test("managed LiveRoom forwards the host visibility, custom deployment rules and difficulty",async()=>{
  const {LiveRoom}=await import("../worker/fps-live.js");
  const rules={difficulty:"expert",botCount:2,health:150,minutes:15,weapons:"snipers",target:100};
  const r=new LiveRoom({room:"bz_me_"+"f".repeat(32),rules,visibility:"open"});
  assert.equal(r.visibility,"open");assert.equal(r.world,null);assert.equal(r.skill.id,"expert");
  assert.equal(r.timeLeftSec,900);assert.equal(r.players.length,2);assert.equal(r.terms.goal,100);
  assert.ok(r.players.every(p=>p.hp===150 && [3,7,14].includes(p.weapon)));
});
test("four wind-animated flags sit on solid roofs in every map",async()=>{
  const {Group}=await import("three"), {palestine,rooftops}=await import("../src/games/blockzero/flags.js");
  for(const id of ["testsite","depot","skydeck","spiredistrict","canyonoutpost","coastalmeridian"]) {
    const {manifest}=mapWorld(id);
    const owned=[],group=new Group(),clock={value:0};palestine(group,id,clock,owned);
    const flags=group.getObjectByName("Palestinian flags");
    assert.equal(flags.geometry.attributes.wind.count,4*33*11);
    assert.equal(flags.material.uniforms.clock,clock);
    assert.ok(flags.geometry.attributes.position.array.every(Number.isFinite));
    for (const [x,y,z,a] of rooftops[id]) for (const u of [-2.96,2.96]) {
      assert.ok(manifest.colliders.some(([bx,by,bz,w,h,d])=>Math.abs(by+h-y)<.01 &&
        Math.abs(x+u*Math.cos(a)-bx)<w && Math.abs(z-u*Math.sin(a)-bz)<d),id+" roof");
    }
    for (const o of owned) {o.geometry.dispose();o.material.dispose();}
  }
});

test("rapid draws interrupt reloads, slash on either trigger and draw the same primary again",()=>{
  const m=createMatch({world:mapWorld(),size:1}), p=m.byId(0);
  const act=(slot,buttons=0)=>m.act(p,{slot,buttons,yaw:0,pitch:0,moveX:0,moveZ:0});
  p.guns[0].mag--; m.startReload(p); assert.ok(p.reloading);
  act(1); assert.equal(p.gun,1); assert.equal(p.reloading,false);
  act(0); assert.equal(p.gun,0); assert.equal(p.swap,p.guns[0].stats.equip*.72);
  for (const button of [1,128]) {
    act(2); assert.ok(p.knife); assert.equal(p.swap,.22);
    for(let i=0;i<60;i++) act(-1,2);
    assert.equal(p.ads,0);
    act(-1,button); assert.ok(p.melee>0);
    act(0); assert.equal(p.knife,false); assert.equal(p.swap,p.guns[0].stats.equip*.72);
  }
  assert.equal(m.drain().filter(e=>e.type==="melee").length,2);
});

test("close headshots retain one-hit values against standard health on both simulations",()=>{
  for (const [id,damage] of Object.entries({longbow:220,scout:190,heron:112,magnum:135})) {
    assert.equal(damageAt(tune(id,defaultBuild(id)),"head",5),damage,id);
    assert.equal(weaponDamage(weaponStats(wireId(id),0),Z.HEAD,5),damage,id);
  }
});

test("Spire District has two reachable metal balconies, matching nav data and four floor sounds",async()=>{
  const {readFileSync}=await import("node:fs");
  const {manifest,nav}=mapWorld("spiredistrict");
  assert.equal(manifest.haze.density,.0007);
  assert.deepEqual(JSON.parse(readFileSync("public/blockzero/maps/spiredistrict/navmesh.json")),nav.export());
  for(const s of [-1,1]){
    const path=nav.path(nav.near(s*8.7,0,s*12.5),nav.near(s*8.7,7.04,-s*3.98));
    assert.ok(path.length>10 && path[0].y<.2 && path.at(-1).y>7);
    assert.ok(path.some(n=>Math.abs(n.y-3.8)<.01));
    assert.equal(getSurfaceAt(manifest.id,s*8.7,7.04,-s*3.98),"metal");
  }
  assert.equal(getSurfaceAt(manifest.id,0,0,6),"asphalt");
  assert.equal(getSurfaceAt(manifest.id,12.4,1.482,8),"wood");
  assert.equal(getSurfaceAt(manifest.id,5.34,.622,15),"dirt");
});

test("all twenty looks round-trip and stream budgeted WebP diffuse, normal and roughness maps",async()=>{
  const {readFileSync}=await import("node:fs");
  const {LOOKS}=await import("../src/games/blockzero/operators.js");
  const {OPERATORS}=await import("../worker/fps-protocol.js");
  assert.deepEqual(LOOKS.map(l=>l.name),["Vex","Kira","Brig","Nova","Ash","Fang","Crimson","Ace","Zara","Kade","Nyx","Riot","Tariq","Valk","Layla","Ghost","Karim","Sora","Dante","Maya"]);
  const charts=new Set();
  for(const {id,name} of LOOKS) {
    assert.equal(OPERATORS[id].name,name);
    assert.equal(fromRemote(mergeProfile(null,toRemote({look:id}))).look,id);
    if(id<8) charts.add("look"+(id===7?6:id));
    charts.add(id>=5?"head"+id:"kit"+[0,1,2,0,3][id]);
    assert.equal(readFileSync("public/blockzero/weapons/portrait"+id+".webp").toString("ascii",8,12),"WEBP");
  }
  for(const stem of charts) for(const key of ["diff","nor","rough"]){
    const file=readFileSync("public/blockzero/weapons/"+stem+"_"+key+".webp");
    assert.equal(file.toString("ascii",8,16),"WEBPVP8 ");
    const size=key==="diff"?1024:stem.startsWith("head")?768:512;
    assert.equal(file.readUInt16LE(26)&16383,size,stem);
    assert.equal(file.readUInt16LE(28)&16383,size,stem);
  }
});
