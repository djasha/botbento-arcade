import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import * as w from "../worker/fps-protocol.js";
import {FpsRoom,weaponStats,handleFps} from "../worker/fps-room.js";
import {FpsProfile,mergeProfile} from "../worker/fps-profile.js";
import {createFpsProfileClient} from "../src/games/blockzero/net.js";
import {MARKS,markOf,arcPower} from "../src/games/blockzero/hud.js";
import {hitAngle,grenadeThreats} from "../src/games/blockzero/feed.js";
import {FALLBACK,GUN_SFX,SFX_NAMES} from "../src/games/blockzero/sfx-bank.js";
import {FRAG,GUNS,PRIMARIES,WEAPONS,WEAPON_ORDER,allows,blastAt,byClass,cleanLoadout,defaultBuild,defaultLoadout,gunAt,packBuild,tune,unpackBuild,wireId} from "../src/games/blockzero/weapons.js";
import {STEP,flyRound,round} from "../src/games/blockzero/ballistics.js";
import {buildGun} from "../src/games/blockzero/gunmodel.js";
import {ordnance} from "../src/games/blockzero/ordnance.js";
import {gunIcon} from "../src/games/blockzero/icons.js";
import {createCollision} from "../src/games/blockzero/collision.js";
import {createMatch} from "../src/games/blockzero/sim.js";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {createProfile,fromRemote,toRemote,PROFILE_KEY} from "../src/games/blockzero/profile.js";
import {NAME_LIMIT,SLOT_NAMES,cleanSlot,connectionText,pickSlot,readSlots,renameSlot,resetSlot,saved,slotAction,slotBar,slotName,slotStatus,slotTag,slotsToBuilds} from "../src/games/blockzero/loadouts.js";

const near=(a,b,e=1e-6)=>assert.ok(Math.abs(a-b)<=e,a+" is not "+b);
const launcher=WEAPONS.gl40.launcher;

// Hit markers and incoming damage ---------------------------------------
test("each kind of hit has its own marker, and a kill outranks them all",()=>{
  const hit=(zone,how="bx14")=>markOf({zone,how});
  assert.equal(hit("lower"),MARKS.lower); assert.equal(hit("upper"),MARKS.upper); assert.equal(hit("head"),MARKS.head);
  assert.equal(hit(undefined),MARKS.upper,"an unknown zone reads as a body hit");
  for (const how of ["frag","gl40","orbital"]) for (const zone of ["head","upper","lower"]) assert.equal(hit(zone,how),MARKS.blast);
  for (const zone of ["head","upper","lower"]) assert.equal(markOf({zone,how:"gl40"},true),MARKS.kill);
  const all=Object.values(MARKS);
  assert.equal(new Set(all.map(m=>m[0])).size,5); assert.equal(new Set(all.map(m=>m[1])).size,5);
  // Size, peak and time on screen all climb from legs to head to kill.
  for (const i of [2,3,4]) assert.ok(MARKS.lower[i]<MARKS.upper[i] && MARKS.upper[i]<MARKS.head[i] && MARKS.head[i]<MARKS.kill[i]);
  assert.deepEqual([MARKS.lower,MARKS.upper,MARKS.head,MARKS.blast].map(m=>m[5]),["#a9b4ba","white","#ffcc49","#ff9d2e"]);
});
test("a damage arc points at the attacker from any view and grows with the hit",()=>{
  // Yaw 0 looks along -z; +x is to the right, and a positive angle turns the arc clockwise.
  const from=(fx,fz,yaw,x=0,z=0)=>hitAngle({fx,fz},{x,z,yaw});
  near(from(0,-10,0),0); near(from(10,0,0),Math.PI/2); near(from(-10,0,0),-Math.PI/2); near(Math.abs(from(0,10,0)),Math.PI);
  near(from(10,0,-Math.PI/2),0,1e-9);
  for (let i=0;i<48;i++) {
    const yaw=i*.7-15, bearing=i/48*Math.PI*2, x=i-20, z=7-i;
    const angle=from(x-Math.sin(bearing)*8,z-Math.cos(bearing)*8,yaw,x,z), want=yaw-bearing;
    near(Math.sin(angle),Math.sin(want),1e-9); near(Math.cos(angle),Math.cos(want),1e-9); assert.ok(Math.abs(angle)<=Math.PI+1e-9);
  }
  assert.equal(arcPower(0),.18); assert.equal(arcPower(undefined),.18); assert.equal(arcPower(500),1);
  assert.ok(arcPower(20)<arcPower(45) && arcPower(45)<arcPower(70));
});
test("the grenade warning lists live enemy frags in reach, nearest first",()=>{
  const p={id:0,team:0,alive:true,x:0,y:0,z:0}, ear={x:0,z:0,yaw:0};
  const f=(x,z,more)=>({x,y:.9,z,fuse:1.5,owner:1,...more});
  const match={rules:{teams:true},byId:id=>({team:id===2?0:1}),frags:[f(5,0),f(0,-2),f(0,FRAG.radius+.1),f(1,0,{owner:0}),f(1,0,{owner:2}),
    f(1,0,{utility:"flash"}),f(1,0,{utility:"smoke"}),f(1,0,{kind:"gl40"}),f(1,0,{fuse:0})]};
  const seen=grenadeThreats(match,p,ear);
  assert.deepEqual(seen.map(g=>g.distance),[2,5]); near(seen[0].angle,0); near(seen[1].angle,Math.PI/2);
  assert.equal(grenadeThreats(match,p,ear,seen),seen,"the list is reused between frames"); assert.equal(seen.length,2);
  match.rules.teams=false; assert.equal(grenadeThreats(match,p,ear).length,3,"everybody is an enemy in a free-for-all");
  assert.equal(grenadeThreats(match,{...p,alive:false},ear).length,0);
});
test("launcher and hit sounds are built in, so no recording has to load",()=>{
  for (const name of ["gl40_open","gl40_round","gl40_close","hit_taken","kill_snap"]) {
    assert.ok(FALLBACK[name],name); assert.equal(SFX_NAMES.includes(name),false);
  }
  for (const name of ["gl40_fire","gl40_reload","hit_explosive"]) assert.ok(FALLBACK[name] && SFX_NAMES.includes(name),name);
  assert.ok(GUN_SFX.gl40);
});

// Valkyrie GL-40 ---------------------------------------------------------
test("the GL-40 takes the next free id and leaves every older id alone",()=>{
  assert.deepEqual(WEAPON_ORDER,["bx14","koi9","breach12","longbow","m9","vectors","sunbird","scout","magnum","tern","osprey","wasp","nightjar","gale12","heron","knife","gl40","kestrel77","pulse99"]);
  assert.equal(wireId("gl40"),16); assert.equal(w.GL40,16); assert.equal(gunAt(16),"gl40"); assert.equal(gunAt(15),undefined);
  assert.deepEqual(byClass("hvy"),["gl40","pulse99"]); assert.ok(PRIMARIES.includes("gl40"));
  const {speed,direct,radius,edge}=launcher, g=WEAPONS.gl40;
  assert.deepEqual([g.name,speed,direct,radius,edge,g.mag,g.reserve],["Valkyrie GL-40",34,145,4.6,25,3,6]);
  assert.equal(new Set(GUNS.map(gunIcon)).size,GUNS.length,"every gun has its own silhouette");
});
test("its fittings pack, survive the room's checks and build a full model",()=>{
  for (const [slot,id] of [["optic","reflex"],["optic","holo"],["muzzle","heavy"],["magazine","fast"]]) {
    assert.ok(allows("gl40",slot,id),id);
    const build={...defaultBuild("gl40"),[slot]:id}, bits=packBuild(build);
    assert.deepEqual(unpackBuild("gl40",bits),build); assert.ok(weaponStats(16,bits)); assert.ok(w.validBuild(16,4,bits,0));
  }
  assert.equal(allows("bx14","muzzle","heavy"),false,"the heavy barrel fits only the launcher");
  assert.ok(tune("gl40",{...defaultBuild("gl40"),magazine:"fast"}).reload<tune("gl40",defaultBuild("gl40")).reload);
  assert.ok(tune("gl40",{...defaultBuild("gl40"),muzzle:"heavy"}).launcher.speed>launcher.speed);
  for (const camo of ["factory","olive"]) {
    const gun=buildGun(null,"gl40",defaultBuild("gl40"),{camo}); let triangles=0;
    gun.root.updateMatrixWorld(true);
    gun.root.traverse(o=>{ if (!o.isMesh) return; const {index,attributes:{position}}=o.geometry; triangles+=(index??position).count/3;
      assert.ok(position.array.every(Number.isFinite)); });
    assert.ok(triangles>1500,"only "+triangles+" triangles"); gun.dispose();
  }
});
test("every grenade and the 40 mm round has a model",()=>{
  for (const kind of ["frag","flash","smoke","gl40"]) { const g=ordnance(kind); assert.ok(g,kind); }
});
test("splash falls off cleanly from the centre to the edge",()=>{
  near(blastAt(launcher,0),145); near(blastAt(launcher,2.3),85); near(blastAt(launcher,4.6),25); assert.equal(blastAt(launcher,4.61),0);
  for (let d=.1,last=145;d<4.6;d+=.1) { const now=blastAt(launcher,d); assert.ok(now<last); last=now; }
});
test("a round drops as it flies, arms after a moment and bounces before that",()=>{
  const f=round("gl40",launcher,0,50,0,0,0,-1);
  for (let i=0;i<120;i++) assert.equal(flyRound(f,STEP,()=>null),null);
  near(f.z,-34,1e-6); near(f.y,50-9.5/2,.1);
  const wall=at=>(x,y,z,dx,dy,dz,reach)=>{const t=(at-z)/dz;return t>=0&&t<=reach?{t,nx:0,ny:0,nz:1}:null;};
  const near1=round("gl40",launcher,0,1,0,0,0,-1); let result;
  while (!(result=flyRound(near1,STEP,wall(-1)))); assert.equal(result,"bounce"); assert.ok(near1.vz>0); assert.ok(near1.fuse<=launcher.dud);
  const far=round("gl40",launcher,0,1,0,0,0,-1);
  while (!(result=flyRound(far,STEP,wall(-12)))); assert.deepEqual(result,{struck:null}); assert.ok(far.z>-12);
  const body=round("gl40",launcher,0,1,0,0,0,-1), who={};
  result=flyRound(body,STEP,()=>null,()=>({t:.1,struck:who,zone:"upper"})); assert.equal(result.struck,who);
});

const floor=[0,-.5,0,40,.5,40,0,0,0];
/** A flat field with two or more fighters who only do what they are told. */
function range(walls=[],places=[[0,0],[0,-12]],loadout={primary:"gl40"}) {
  const m=createMatch({world:{...mapWorld("testsite"),collision:createCollision([floor,...walls],[80,80])},rules:{difficulty:"standard",botCount:Math.max(1,places.length-1),regen:false},mode:"ffa"});
  const p=m.byId(0); m.equip(p,cleanLoadout({...defaultLoadout(),...loadout}));
  const place=()=>m.list.forEach((e,i)=>{const [x,z]=places[i]??[30,30+i*3];Object.assign(e,{x,y:0,z,vx:0,vy:0,vz:0,shield:0,safe:0,protect:0,swap:0});});
  const still=Object.fromEntries(m.list.map(e=>[e.id,{moveX:0,moveZ:0,yaw:0,pitch:0,buttons:0,slot:-1}]));
  place(); for (let i=0;i<260;i++) { m.step(still); place(); } m.drain();
  return {m,p,events:[],step(n,cmd={}) { for (let i=0;i<n;i++) { m.step({...still,0:{...still[0],...cmd}}); this.events.push(...m.drain()); } }};
}
test("a direct hit in a bot match pays 145 and spends one round",()=>{
  const r=range(); assert.equal(r.p.guns[0].id,"gl40"); assert.equal(r.p.guns[0].mag,3);
  r.step(1,{buttons:1}); r.step(90);
  const kinds=r.events.map(e=>e.type); assert.ok(kinds.includes("launch")); assert.ok(kinds.includes("explode"));
  assert.equal(r.p.guns[0].mag,2);
  const hit=r.events.find(e=>e.type==="hit" && e.id===0); assert.ok(hit); assert.equal(hit.how,"gl40"); assert.equal(hit.target,1);
  assert.ok(r.events.some(e=>e.type==="kill" && e.id===0 && e.target===1));
});
test("a wall stops the blast that open ground lets through",()=>{
  // The round strikes a block 10 m out; the target stands three metres to its side.
  const block=[0,1.5,-10.5,1,1.5,.5,0,0,0], screen=[1.7,1.5,-9.2,.15,1.5,2,0,0,0];
  const hurt=walls=>{const r=range(walls,[[0,0],[3,-9.4]]);r.step(1,{buttons:1});r.step(90);
    assert.ok(r.events.some(e=>e.type==="explode"));return r.events.find(e=>e.type==="hit" && e.target===1)?.damage??0;};
  const open=hurt([block]); assert.ok(open>=25 && open<145,"open ground gave "+open); assert.equal(hurt([block,screen]),0);
});

// The room ----------------------------------------------------------------
const seed=()=>{let x=42;return ()=>((x=Math.imul(1664525,x)+1013904223)>>>0)/4294967296;};
const arena={id:"testsite",width:40,depth:40,boxes:[],hardpoints:[[0,0,0],[-5,0,0],[5,0,0]],spawns:[[0,0,-8],[0,0,8]]};
function fire(boxes,at) {
  const room=new FpsRoom({map:{...arena,boxes},targetPlayers:2,random:seed()});
  const join=(primary,team)=>{const s={packets:[],send(b){this.packets.push(w.decodePacket(b));},close(){}};room.connect(s);
    room.receive(s,w.encodePacket({type:w.MSG_C2S_HELLO,name:"Taro",primary,secondary:4,team,spectate:false}));s.player=room.clients.get(s).player;return s;};
  const a=join(16,1), b=join(0,2), send=(s,p)=>room.receive(s,w.encodePacket(p));
  const hold=()=>{Object.assign(a.player,{x:0,y:0,z:0});Object.assign(b.player,{x:at[0],y:0,z:at[1]});}; hold(); room.tick(); hold();
  send(a,{type:w.MSG_C2S_INPUT,seq:1,clientTick:2,moveX:0,moveZ:0,yaw:Math.PI,pitch:0,buttons:1,weaponSlot:16});
  send(a,{type:w.MSG_C2S_SHOT,seq:1,renderTick:1,ox:0,oy:1.62,oz:0,dx:0,dy:0,dz:1,weaponSlot:16});
  for (let i=0;i<30;i++) { room.tick(); hold(); }
  return {room,a,b,events:a.packets.filter(p=>p?.type===w.MSG_S2C_EVENT),snaps:a.packets.filter(p=>p?.type===w.MSG_S2C_SNAPSHOT)};
}
test("the room flies the round itself and reports launch, burst and blast damage",()=>{
  const r=fire([],[0,10]), of=event=>r.events.find(e=>e.event===event);
  assert.equal(r.a.player.mag,2); assert.ok(of(w.EVENTS.PROJECTILE)); assert.ok(of(w.EVENTS.FRAG_EXPLODE)); assert.ok(of(w.EVENTS.KILL));
  const hit=of(w.EVENTS.HIT_CONFIRM); assert.equal(hit.seq,w.blastSeq(w.BLAST.gl40)); assert.equal(hit.value,100);
  assert.equal(r.snaps.at(-1).combatants.find(p=>p.id===r.a.player.id).weapon,16);
});
test("the room's blast respects cover too",()=>{
  const block=[-1,0,10,1,3,11], screen=[1.5,0,7,1.8,3,11.2], hp=boxes=>fire(boxes,[3,9.4]).b.player.hp;
  const open=hp([block]); assert.ok(open<=75 && open>0,"left with "+open); assert.equal(hp([block,screen]),100);
});
test("a projectile event survives the wire and broken ones are refused",()=>{
  const p={type:w.MSG_S2C_EVENT,event:w.EVENTS.PROJECTILE,actor:7,target:w.BLAST.gl40,value:150,seq:9,x:1,y:2,z:3,vx:0,vy:4,vz:-34};
  const data=w.encodePacket(p), back=w.decodePacket(data); for (const k in p) assert.equal(back[k],p[k],k);
  for (let n=0;n<data.byteLength;n++) assert.equal(w.decodePacket(data.slice(0,n)),null);
  assert.equal(weaponStats(19,0),null);
});

// Named loadout slots ----------------------------------------------------
const store=(seedValue)=>{const map=new Map(seedValue?[[PROFILE_KEY,JSON.stringify(seedValue)]]:[]);
  return {getItem:k=>map.get(k)??null,setItem:(k,v)=>void map.set(k,v),read:()=>JSON.parse(map.get(PROFILE_KEY))};};
test("five named slots, each a legal kit, with the first one in a new player's hands",()=>{
  assert.deepEqual(SLOT_NAMES,["Assault","Rush","Sniper","Demolition","Stealth"]);
  const p=createProfile({storage:store()}), {data}=p;
  assert.equal(data.slot,0); assert.ok(saved(data)); assert.deepEqual(data.presets.map(s=>s.name),SLOT_NAMES);
  assert.equal(data.loadout.primary,"bx14"); assert.equal(data.presets[3].primary,"gl40"); assert.equal(data.presets[2].primary,"longbow");
  for (const b of slotsToBuilds(data.presets)) assert.ok(w.validBuild(b.primary,b.secondary,b.attachments,b.secondaryAttachments),b.name);
  p.dispose();
});
test("switching, automatic saving and a reload keep each slot's own kit",()=>{
  const storage=store({achievements:["roots"]}); let p=createProfile({storage});
  p.change({loadout:{camos:{bx14:"olive"}}});
  pickSlot(p.data,3); p.change({loadout:p.data.loadout,presets:p.data.presets,slot:p.data.slot});
  assert.equal(p.data.loadout.primary,"gl40"); assert.equal(p.data.loadout.camos.bx14,"olive","finishes are shared by all slots");
  p.data.loadout.builds.gl40.muzzle="heavy"; p.change({loadout:p.data.loadout,presets:p.data.presets,slot:p.data.slot});
  assert.equal(p.data.presets[3].builds.gl40.muzzle,"heavy"); assert.ok(saved(p.data));
  assert.equal(storage.read().presets[3].builds.gl40.muzzle,"heavy","the change is on disk at once");
  p.dispose(); p=createProfile({storage});
  assert.equal(p.data.slot,3); assert.equal(p.data.loadout.builds.gl40.muzzle,"heavy");
  pickSlot(p.data,0); assert.equal(p.data.loadout.primary,"bx14"); pickSlot(p.data,3); assert.equal(p.data.loadout.builds.gl40.muzzle,"heavy");
  p.dispose();
});
test("rename, reset and save",()=>{
  assert.equal(NAME_LIMIT,18); assert.equal(slotName("  Night   shift ",0),"Night shift"); assert.equal(slotName("x".repeat(40),0).length,18);
  assert.equal(slotName("<b>\u0007Hi</b>",0),"bHi/b"); assert.equal(slotName("   ",2),"Sniper"); assert.equal(Array.from(slotName("🍱".repeat(30),0)).length,18);
  const data={loadout:defaultLoadout(),...readSlots(null,defaultLoadout())};
  slotAction(data,"slotName","Point man"); assert.equal(data.presets[0].name,"Point man");
  data.loadout.primary="wasp"; assert.deepEqual(slotStatus(data),["unsaved","Unsaved"]);
  assert.equal(slotAction(data,"slotSave"),"kept"); assert.deepEqual(slotStatus(data),["saved","Saved"]); assert.equal(data.presets[0].name,"Point man");
  assert.equal(slotAction(data,"slotReset"),"wear"); assert.equal(data.loadout.primary,"bx14"); assert.equal(data.presets[0].name,"Assault");
  renameSlot(data,4,"Quiet"); resetSlot(data,4); assert.equal(data.slot,0); assert.equal(data.presets[4].name,"Stealth");
  assert.equal(slotAction(data,"wear",9),null); assert.equal(slotAction(data,"wear","4"),"wear"); assert.equal(data.slot,4);
});
test("the bar shows five slots, the one in hand, and its status",()=>{
  const data={loadout:defaultLoadout(),...readSlots(null,defaultLoadout())}; renameSlot(data,1,'"&');
  const html=slotBar(data,{account:{user:{handle:"river"},sync:"Synced"}});
  assert.equal(html.match(/data-do="wear:/g).length,5); assert.equal(html.match(/aria-pressed="true"/g).length,1); assert.match(html,/Cloud Synced/);
  assert.ok(html.includes("&quot;&amp;")); for (const id of ["slotSave","slotRename","slotReset"]) assert.equal(html.split(`data-do="${id}"`).length,2);
  assert.match(slotBar(data,{naming:true}),/maxlength="18"/); assert.match(slotBar(data),/>Saved</); assert.equal(slotBar({}),"");
  assert.equal(slotStatus(data,{user:{},sync:"Saving"})[1],"Syncing…"); assert.equal(slotStatus(data,{user:{},sync:"Save pending"})[1],"Saved");
  assert.equal(connectionText(),"Guest · Connect BotBento"); assert.equal(connectionText({user:{handle:"river"},sync:"Synced"}),"Connected · @river · Synced");
});
test("saves from before the slots keep every preset and the loadout in hand",()=>{
  const old={loadout:{primary:"heron",secondary:"magnum"},presets:[null,{primary:"sunbird",secondary:"magnum"},null,null,null]};
  const p=createProfile({storage:store(old)});
  assert.equal(p.data.presets[1].primary,"sunbird"); assert.equal(p.data.loadout.primary,"heron"); assert.equal(p.data.presets[p.data.slot].primary,"heron"); assert.ok(saved(p.data)); p.dispose();
  // With five presets of their own there is no free place: nothing is overwritten.
  const ids=["bx14","koi9","longbow","wasp","tern"], full=createProfile({storage:store({loadout:{primary:"heron"},presets:ids.map(primary=>({primary,secondary:"magnum"}))})});
  assert.deepEqual(full.data.presets.map(s=>s.primary),ids); assert.equal(slotStatus(full.data)[1],"Unsaved");
  full.change({loadout:{...full.data.loadout,primary:"scout"}}); assert.deepEqual(full.data.presets.map(s=>s.primary),ids); full.dispose();
});
test("slots round-trip through the Worker's own database",async t=>{
  const db=new DatabaseSync(":memory:"); t.after(()=>db.close());
  const object=new FpsProfile({storage:{sql:{exec:(q,...v)=>db.prepare(q).all(...v)}}}), limiter={limit:async()=>({success:true})}, origin="https://play.test";
  const env={READS:limiter,WRITES:limiter,FPS_PROFILE:{idFromName:k=>k,get:()=>({fetch:r=>object.fetch(r)})}};
  const client=createFpsProfileClient({url:"https://site.test",accountToken:"test-account-token-12345",
    fetchImpl:(url,o)=>handleFps(new Request(url,{...o,headers:{...o.headers,Origin:origin}}),env,new Set([origin]))});
  const extra={name:"Reserve",primary:1,secondary:4,attachments:0,secondaryAttachments:0};
  await client.save({builds:[{primary:0,secondary:4,attachments:0,secondaryAttachments:0},extra]});
  const a=createProfile({storage:store({achievements:["roots"]}),sync:client});
  pickSlot(a.data,3); renameSlot(a.data,3,"هدم الجدران الآن!!"); renameSlot(a.data,1,"Door kicker"); a.data.loadout.builds.gl40.muzzle="heavy"; a.data.loadout.camos.gl40="olive";
  slotAction(a.data,"slotSave"); a.change({loadout:a.data.loadout,presets:a.data.presets,slot:3});
  assert.equal(await a.sync(),true); assert.equal(await a.sync(),true,"a second sync adds nothing");
  const remote=await client.load();
  assert.equal(remote.settings.loadoutSlot,3); assert.equal(remote.skins[16],"olive"); assert.equal(remote.builds.length,7);
  assert.equal(remote.builds.filter(b=>slotTag(b.name)).length,5); assert.equal(remote.builds[1].name,"Reserve","builds from elsewhere are kept");
  const b=createProfile({storage:store(),sync:client}); assert.equal(await b.sync(),true);
  assert.equal(b.data.slot,3); assert.deepEqual(b.data.presets,a.data.presets); assert.equal(b.data.loadout.primary,"gl40");
  assert.equal(b.data.loadout.builds.gl40.muzzle,"heavy"); assert.equal(b.data.loadout.camos.gl40,"olive"); assert.ok(saved(b.data));
  assert.equal(JSON.stringify(fromRemote(remote,b.data)),JSON.stringify(b.data),"reading the cloud again changes nothing");
  a.dispose(); b.dispose();
});
test("a loadout from the cloud never overwrites a slot, and bad slots are refused",()=>{
  const p=createProfile({storage:store()}), remote=toRemote(p.data);
  remote.builds[0]={...remote.builds[0],primary:wireId("heron")};
  p.change(fromRemote(remote,p.data),true);
  assert.equal(p.data.loadout.primary,"heron"); assert.equal(p.data.presets[0].primary,"bx14"); assert.equal(slotStatus(p.data)[1],"Unsaved"); p.dispose();
  for (const loadoutSlot of [-1,5,1.5,"1",null]) assert.equal(mergeProfile(null,{settings:{loadoutSlot}}),null);
  const long=slotsToBuilds([cleanSlot({name:"🍱".repeat(18)},0)])[0]; assert.ok(mergeProfile(null,{builds:[long]}));
  const junk=fromRemote({builds:[remote.builds[0],{name:"F9:No",primary:0,secondary:4},{name:"F2:Knife",primary:15,secondary:4},{name:"F3:Swap",primary:4,secondary:0}]});
  assert.deepEqual(junk.presets.map(s=>s.name),SLOT_NAMES);
});
