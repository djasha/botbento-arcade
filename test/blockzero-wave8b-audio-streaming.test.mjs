import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFile, stat} from "node:fs/promises";
import test from "node:test";
import * as THREE from "three";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import {arenas, playerCap, resurgenceMaps} from "../src/games/blockzero/maps/catalog.js";
import {defaultCount, nextMatch, playerCap as rulesCap, readRotation, rotationPacket} from "../src/games/blockzero/rules.js";
import {CUTS, ENVIRONMENTS, FALLBACK, SFX_NAMES, bed, createSfxBank, impulse, synth} from "../src/games/blockzero/sfx-bank.js";
import {createSound} from "../src/games/blockzero/audio.js";
import * as art from "../src/games/blockzero/assets.js";
import {createOperators} from "../src/games/blockzero/operators.js";
import {lightRig} from "../src/games/blockzero/world.js";
import {FpsDirectory} from "../worker/fps-directory.js";
import {FpsRoom} from "../worker/fps-room.js";
import * as wire from "../worker/fps-protocol.js";

const root=new URL("../public/blockzero/",import.meta.url), folder=new URL("audio/",root);
const manifest=JSON.parse(await readFile(new URL("manifest.json",folder)));
const clips=["gl40_fire","gl40_reload","hit_lower","hit_upper","hit_head","hit_explosive","kill_confirm","cod_unlock","cod_medal","cod_rankup","frag_bounce"];
const random=(n=7)=>()=>(n=n*16807%2147483647)/2147483647;

// Audio ---------------------------------------------------------------------
function fakeContext(decode) {
  const log={started:[],panners:[]}, param=v=>({value:v,setTargetAtTime(x){this.value=x;}});
  const node=extra=>({to:[],connect(n){this.to.push(n);return n;},disconnect(){},...extra});
  return {log,currentTime:0,sampleRate:48000,state:"running",destination:node(),listener:{setPosition(){},setOrientation(){}},
    createGain:()=>node({gain:param(1)}),createConvolver:()=>node({buffer:null}),createStereoPanner:()=>node({pan:param(0)}),
    createBiquadFilter:()=>node({frequency:param(0),Q:param(0)}),createWaveShaper:()=>node({}),
    createDynamicsCompressor:()=>node({threshold:param(0),knee:param(0),ratio:param(0),attack:param(0),release:param(0)}),
    createPanner(){const n=node({positionX:param(0),positionY:param(0),positionZ:param(0)});log.panners.push(n);return n;},
    createBufferSource(){const n=node({playbackRate:param(1),start(...args){n.args=args;log.started.push(n);},stop(){}});return n;},
    createBuffer(channels,length,rate){const d=Array.from({length:channels},()=>new Float32Array(length));return {duration:length/rate,length,sampleRate:rate,numberOfChannels:channels,synth:true,getChannelData:i=>d[i]};},
    decodeAudioData:decode??(async bytes=>({duration:1,name:bytes.name}))};
}
const disk=async url=>{
  const name=String(url).split("/").pop();
  try {
    const bytes=await readFile(new URL(name,folder));
    return {ok:true,json:async()=>JSON.parse(bytes),arrayBuffer:async()=>Object.assign(new ArrayBuffer(8),{name:name.replace(/\.\w+$/,"")})};
  } catch { return {ok:false}; }
};
async function loaded(options) {
  const ctx=fakeContext(), bank=createSfxBank({context:ctx,fetch:disk,random:()=>.5,...options});
  await bank.preload();
  return {ctx,bank,last:()=>ctx.log.started.at(-1)};
}

test("every new clip ships as real Opus and MP3, is in the manifest, and the set fits its budget",async()=>{
  let bytes=0;
  for (const name of clips) {
    const entry=manifest.clips[name], sum={opus:0,mp3:0};
    assert.ok(entry,name); assert.ok(SFX_NAMES.includes(name),name);
    for (const file of entry.variants) for (const ext of ["opus","mp3"]) {
      const path=new URL(file+"."+ext,folder), data=await readFile(path);
      sum[ext]+=data.length;
      assert.ok(data.length>400 && data.length<25*1024,file+"."+ext+" "+data.length);
      if (ext==="opus") assert.ok(data.subarray(0,4).equals(Buffer.from("OggS")) && data.subarray(0,64).includes("OpusHead"));
      else assert.equal(data.readUInt16BE(0)&0xffe0,0xffe0);
    }
    assert.deepEqual(sum,entry.bytes,name);
    bytes+=sum.opus+sum.mp3;
    for (const source of entry.sources) assert.match(manifest.sources[source.split(":")[0]].license,/^CC0/);
  }
  assert.ok(bytes<=180*1000,"new audio is "+bytes+" bytes");
  const {hit_lower,hit_upper,hit_head,cod_medal,cod_unlock,cod_rankup}=manifest.clips;
  assert.ok(hit_lower.loudness<hit_upper.loudness && hit_upper.loudness<hit_head.loudness);
  assert.ok(cod_medal.duration<cod_unlock.duration && cod_unlock.duration<cod_rankup.duration);
  assert.equal(manifest.clips.frag_bounce.variants.length,3);
});
test("every new clip has a bounded stand-in, so an offline page loses nothing",async()=>{
  const ctx=fakeContext(), bank=createSfxBank({context:ctx,fetch:async()=>{throw Error("offline");}});
  await bank.preload();
  for (const name of clips) {
    let peak=0;
    for (const v of synth(ctx,name,random()).getChannelData(0)) { assert.ok(Number.isFinite(v)); peak=Math.max(peak,Math.abs(v)); }
    assert.ok(peak>.05 && peak<1.6,name+" "+peak);
    assert.ok(bank.play(name,{self:true}),name);
    assert.ok(ctx.log.started.at(-1).buffer.synth);
  }
  for (const phase of ["start","shell","end"]) assert.ok(bank.event({type:"reload",weapon:"gl40",phase,id:0},{localId:0}));
  assert.equal(new Set(ctx.log.started.slice(-3).map(s=>s.buffer)).size,3);
  assert.equal(bank.playAward("rankup"),false,"the caller plays its own impact");
  bank.dispose();
});
test("launcher, blast, bounce and kill cues reach the recordings",async()=>{
  const {ctx,bank,last}=await loaded();
  bank.fire("gl40",{own:true});
  assert.ok(ctx.log.started.some(s=>s.buffer.name==="gl40_fire"));
  // One recording, three moves that never overlap.
  const cuts=["start","shell","end","stop"].map(phase=>{
    assert.ok(bank.event({type:"reload",weapon:"gl40",phase,id:0},{localId:0}));
    assert.equal(last().buffer.name,"gl40_reload"); return last().args.slice(1);
  });
  assert.deepEqual(cuts,[CUTS.gl40_open,CUTS.gl40_round,CUTS.gl40_close,CUTS.gl40_close].map(c=>c.slice(1)));
  for (let i=0;i<2;i++) assert.ok(cuts[i][0]+cuts[i][1]<=cuts[i+1][0]+1e-9);
  assert.ok(cuts[2][0]<manifest.clips.gl40_reload.duration);
  for (const how of ["gl40","frag"]) {
    assert.ok(bank.event({type:"hit",id:0,target:3,how,zone:"upper"},{localId:0}));
    assert.equal(last().buffer.name,"hit_explosive",how);
  }
  for (const [mat,take] of [["concrete","frag_bounce"],["metal","frag_bounce_b"],["wood","frag_bounce_c"]]) {
    assert.ok(bank.event({type:"clink",x:2,y:0,z:0,force:1,mat})); assert.equal(last().buffer.name,take);
  }
  const pitch=[1,2,3,4].map(streak=>{bank.playKillConfirm({streak});assert.equal(last().buffer.name,"kill_confirm");return last().playbackRate.value;});
  assert.equal(pitch[0],1); for (let i=1;i<4;i++) assert.ok(pitch[i]>pitch[i-1]);
  for (const kind of ["medal","unlock","rankup"]) { assert.ok(bank.playAward(kind)); assert.equal(last().buffer.name,"cod_"+kind); }
  assert.equal(bank.playAward("constructor"),false);
  bank.dispose();
});
test("awards play the baked impact until the fanfare has loaded, then the fanfare",async t=>{
  const ctx=fakeContext(), before=[globalThis.AudioContext,globalThis.fetch];
  let release; const gate=new Promise(done=>release=done);
  globalThis.AudioContext=function(){return ctx;}; globalThis.fetch=async url=>{await gate;return disk(url);};
  t.after(()=>{[globalThis.AudioContext,globalThis.fetch]=before;});
  const sound=createSound({music:false}); await sound.resume();
  const played=()=>ctx.log.started.at(-1).buffer;
  sound.ui("rankup"); assert.ok(played().synth);
  release();
  for (let i=0;i<200 && !played().name;i++) { await new Promise(done=>setTimeout(done,5)); sound.ui("rankup"); }
  assert.equal(played().name,"cod_rankup");
  sound.dispose();
});
test("the new cues stay inside six HRTF panners and eighteen voices",async()=>{
  const {ctx,bank}=await loaded();
  for (let i=0;i<60;i++) {
    bank.fire("gl40",{x:3,y:1,z:-4}); bank.event({type:"clink",x:2,y:0,z:1,force:1});
    bank.event({type:"reload",weapon:"gl40",phase:"shell",id:4,x:2,y:1,z:2},{localId:0});
    bank.playHitConfirm("blast"); bank.playKillConfirm({streak:4}); bank.playAward("medal");
    const {voices,hrtf}=bank.stats(); assert.ok(voices<=18 && hrtf<=6);
  }
  assert.ok(ctx.log.panners.some(p=>p.panningModel==="HRTF"));
  bank.dispose();
});

// Acoustics -----------------------------------------------------------------
test("all twelve arenas have acoustics and air of their own",()=>{
  assert.equal(arenas.length,12);
  assert.deepEqual(Object.keys(ENVIRONMENTS).sort(),[...arenas].sort());
  const ctx=fakeContext(), specs=new Set(), shapes=new Set(), beds=new Map();
  for (const id of arenas) {
    const space=ENVIRONMENTS[id];
    for (const side of ["outdoors","indoors"]) {
      specs.add(space[side]); shapes.add(JSON.stringify(space[side]));
      let energy=0;
      for (const v of impulse(ctx,space[side],random()).getChannelData(0)) { assert.ok(Number.isFinite(v),id); energy+=v*v; }
      assert.ok(energy>0,id);
    }
    const loop=bed(ctx,space.bed,random()), a=loop.getChannelData(0);
    let sum=0, peak=0, high=0, last=0;
    for (const v of a) { assert.ok(Number.isFinite(v),id); sum+=v*v; high+=(v-last)**2; last=v; peak=Math.max(peak,Math.abs(v)); }
    assert.ok(Math.abs(Math.sqrt(sum/a.length)-.014)<1e-4 && peak<.15,id); assert.ok(Math.abs(a[0]-a.at(-1))<.03,id);
    beds.set(space.bed,high/sum);
  }
  assert.equal(specs.size,24); assert.equal(shapes.size,24); assert.equal(beds.size,12);
  const {froststation:frost,citadelruins:citadel,neorebirth:neo,testsite}=ENVIRONMENTS;
  assert.deepEqual([frost.bed,citadel.bed,neo.bed],["ice","courtyard","harbour"]);
  assert.ok(frost.outdoors.from<testsite.outdoors.from,"snow takes the top end");
  assert.ok(citadel.outdoors.taps.length>=6 && citadel.outdoors.taps[0][0]<40,"four stone walls close by");
  assert.ok(neo.outdoors.modes.length && neo.outdoors.taps.at(-1)[0]>600,"hulls ring, the breakwater answers");
  assert.ok(beds.get("ice")>beds.get("harbour"),"icy wind is brighter than a harbour hum");
});

// Streaming -----------------------------------------------------------------
function browser(t) {
  const asked=[], names=["document","window","self","Worker","fetch","ProgressEvent","createImageBitmap","requestAnimationFrame","matchMedia","__ART_VERSION__","localStorage"];
  const before=names.map(name=>Object.getOwnPropertyDescriptor(globalThis,name)), real=globalThis.fetch;
  const set=(name,value)=>Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
  const failing=new Set();
  set("__ART_VERSION__","test"); set("window",globalThis); set("self",globalThis); set("ProgressEvent",class {});
  set("requestAnimationFrame",done=>setTimeout(done,1)); set("matchMedia",()=>({matches:false}));
  set("createImageBitmap",async()=>({width:4,height:4,close(){}}));
  const paint=new Proxy({},{get:(_,key)=>key==="getImageData" || key==="createImageData"?(x,y,w=x,h=y)=>({width:w,height:h,data:new Uint8ClampedArray(w*h*4)}):
    key==="measureText"?()=>({width:10}):()=>paint,set:()=>true});
  set("document",{baseURI:"https://arcade.test/",querySelector:()=>null,createElement:()=>({width:4,height:4,style:{},getContext:()=>paint}),createElementNS(){
    const on={};
    return {width:4,height:4,addEventListener(type,fn){on[type]=fn;},removeEventListener(){},set src(url){asked.push(new URL(url).pathname.replace("/blockzero/",""));queueMicrotask(()=>on.load?.call(this));}};
  }});
  // The game's own decoder, without a thread.
  set("Worker",class { postMessage({id,args:[count,size,source,mode,filter]}) { MeshoptDecoder.ready.then(()=>{
    const bytes=new Uint8Array(count*size); MeshoptDecoder.decodeGltfBuffer(bytes,count,size,new Uint8Array(source),mode,filter);
    this.onmessage({data:{id,bytes}});
  }); } });
  set("fetch",async input=>{
    const url=new URL(input.url??input);
    if (url.protocol==="blob:") return real(input);
    const path=url.pathname.replace("/blockzero/",""); asked.push(path);
    if (failing.has(path)) return new Response(null,{status:503});
    return new Response(await readFile(new URL(path,root)));
  });
  t.after(()=>names.forEach((name,i)=>before[i]?Object.defineProperty(globalThis,name,before[i]):delete globalThis[name]));
  return {asked,failing,take:()=>asked.splice(0)};
}
const loadout={primary:"bx14",secondary:"m9"}, packs=["weapons/street.glb","weapons/cyber.glb","weapons/vanguard.glb"];
const person=(id,look)=>({id,look,team:id%2,alive:true,x:id*2,y:0,z:-5,yaw:0,pitch:0,vx:0,vz:0,height:1.8,ads:0,sprint:0,speed:0,grounded:true,
  gun:"bx14",reload:0,swap:0,throwing:0,melee:0,mantle:0,slide:0,climb:0,kp:0,ky:0,react:0,fit:{},shield:0,hp:100});

test("operator families load on demand and a running crowd upgrades in place",async t=>{
  assert.equal(await art.prepareAssets(loadout,9),null,"no browser, no streaming"); assert.equal(await art.prepareLooks(),false);
  const {take,failing}=browser(t);
  assert.deepEqual([0,4,5,7,8,13,14,19].map(art.familyOf),[null,null,"street","street","cyber","cyber","vanguard","vanguard"]);

  // The menu: the field operators and nobody else's atlas.
  await art.prepareHero(loadout,2);
  let files=take(); assert.ok(files.includes("weapons/operator.glb") && files.includes("weapons/bx14.glb"));
  for (const pack of packs) assert.ok(!files.includes(pack),pack);
  // A cyber operator adds one pack, and nothing is fetched twice.
  await art.prepareHero(loadout,9); assert.deepEqual(take(),["weapons/cyber.glb"]);
  await art.prepareAssets(loadout,9);
  files=take(); assert.deepEqual(files.sort(),["tex/gear.glb","weapons/dummy.glb","weapons/hands.glb","weapons/m9.glb"]);
  await art.prepareAssets({primary:"koi9",secondary:"m9"},9); assert.deepEqual(take(),["weapons/koi9.glb"],"a new loadout adds just its gun");
  assert.equal(art.looksReady(),false);

  await art.prepareHero(loadout,19); assert.deepEqual(take(),["weapons/vanguard.glb"]);
  await art.prepareHero(loadout,14); assert.deepEqual(take(),[]);
  // A match begins now. The street operator is not here yet and borrows a body.
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera();
  const crowd=()=>createOperators({scene,pack:art.assets(),rig:lightRig(),camera,capacity:100});
  const ops=crowd(), people=[person(0,9),person(1,6),person(2,2)];
  const looks=()=>{
    const shader={uniforms:{},vertexShader:"",fragmentShader:""}; ops.mesh.material.userData.after(shader);
    const {data,width}=shader.uniforms.uBones.value.image;
    return {drawn:[0,1,2].map(row=>data[row*width*4+(width-2)*4+3]),street:shader.uniforms.uStreet.value};
  };
  ops.update(people,.016,1); assert.deepEqual(looks().drawn,[9,1,2]);
  assert.doesNotThrow(()=>{ops.fire(1);ops.hurt(1,1,0,"upper");});
  const body=ops.fall(people[2],0,false,{x:0,y:0,z:0});
  ops.update(people.slice(0,2),.3,1.3);

  failing.add("weapons/street.glb"); assert.equal(await art.prepareLooks(),false,"a failed download is not an error");
  failing.clear(); assert.equal(await art.prepareLooks(),true,"and is tried again"); assert.ok(art.looksReady());
  assert.ok(!take().includes("weapons/cyber.glb"));

  const material=ops.mesh.material, actor=ops.actors.get(1), same=ops;
  ops.mesh.layers.set(1);
  assert.equal(art.upgradeOperators(ops,crowd(),[body]),same);
  assert.equal(ops.mesh.material,material,"no shader is compiled again"); assert.equal(ops.mesh.layers.mask,2);
  assert.equal(ops.actors.get(1),actor,"poses carry over"); assert.equal(scene.children.length,1);
  ops.update(people.slice(0,2),.016,1.32);
  assert.deepEqual(looks().drawn,[9,6,2],"the street operator arrives and the fallen one stays");
  assert.equal(looks().street,art.assets().street.getObjectByName("look5").material.map);
  ops.dispose(); assert.equal(scene.children.length,0);
});
test("the lobby follows the player's own look and arena, and a match that starts early finishes dressing itself",async t=>{
  const {asked}=browser(t);
  Object.defineProperty(globalThis,"localStorage",{value:{getItem:()=>JSON.stringify({look:6,loadout,settings:{graphics:"low"}})},configurable:true});
  const game=await import("../src/games/blockzero/index.js");
  game.prepareLobby();   // Low halves the atlases, so this one starts from an empty cache
  assert.ok(asked.some(f=>f==="weapons/street.glb")); assert.ok(!asked.includes("weapons/cyber.glb"));
  const card=name=>({querySelector:query=>query==='[data-do="cycle:map"] strong'?{textContent:name}:null});
  assert.equal(game.cardMap(card("Frost Station")),"froststation"); assert.equal(game.cardMap(card("Olive Citadel")),"citadelruins");
  assert.equal(game.cardMap({querySelector:()=>null}),null); assert.equal(game.cardMap(undefined),null);
  assert.equal(game.invitedMap("#fps=ABCD&map=neorebirth&mode=resurgence"),"neorebirth");
  for (const hash of [undefined,"","#solo","#map=nowhere","#map=__proto__"]) assert.equal(game.invitedMap(hash),null);
  for (const id of arenas) for (const file of ["world.glb",...(id==="testsite"?[]:["manifest.json"])]) assert.ok((await stat(new URL("maps/"+id+"/"+file,root))).size>0,id);
  // A match that starts on this kit alone finishes dressing itself, and a closed one is left alone.
  await art.prepareAssets(loadout,6);
  assert.ok(!asked.includes("weapons/cyber.glb"));
  delete art.assets().cyber;   // an earlier test brought the full-size one
  const start=()=>{const scene=new THREE.Scene();return game.createGame({scene,camera:new THREE.PerspectiveCamera(),renderer:null,options:{map:"testsite"}});};
  const played=start(), closed=start(), ops=played.theatre.ops, first=ops.group, left=closed.theatre.ops.group;
  closed.dispose();
  for (let i=0;i<300 && ops.group===first;i++) { played.render(1/60,"play"); await new Promise(done=>setTimeout(done,10)); }
  assert.notEqual(ops.group,first,"the crowd was rebuilt behind the match"); assert.ok(asked.includes("weapons/cyber.glb"));
  assert.doesNotThrow(()=>played.render(1/60,"play"));
  assert.equal(closed.theatre.ops.group,left);
  played.dispose();
});

// Resurgence ----------------------------------------------------------------
const mode="resurgence", medium=arenas.filter(id=>!resurgenceMaps.includes(id));
function directory(t) {
  const db=new DatabaseSync(":memory:"); t.after(()=>db.close());
  const dir=new FpsDirectory({storage:{sql:{exec:(q,...args)=>db.prepare(q).all(...args)},getAlarm:async()=>0}});
  const send=(path,data)=>dir.fetch(new Request("https://fps.local"+path,data && {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}));
  return {send,quick:async data=>(await send("/v1/fps/quickplay",{mode,...data})).json(),host:data=>send("/v1/fps/servers",{mode,...data}),
    list:async()=>(await (await send("/v1/fps/servers")).json()).servers};
}
test("a hundred seats on the six large arenas, forty-eight elsewhere",()=>{
  assert.deepEqual(resurgenceMaps,["neorebirth","coastalmeridian","froststation","citadelruins","canyonoutpost","verdantnexus"]);
  assert.equal(medium.length,6); assert.equal(rulesCap,playerCap);
  for (const id of resurgenceMaps) assert.equal(playerCap(id,mode),100,id);
  for (const id of medium) assert.equal(playerCap(id,mode),48,id);
  for (const id of arenas) { assert.equal(playerCap(id,"br"),100); assert.equal(playerCap(id,"ffa"),24); }
  // The rotation visits every large arena and never leaves them.
  for (const start of arenas) {
    const seen=[]; let map=start;
    for (let i=0;i<resurgenceMaps.length;i++) seen.push(map=nextMatch(map,mode,"standard",3).map);
    assert.deepEqual(seen.sort(),[...resurgenceMaps].sort(),start);
  }
  assert.equal(nextMatch("testsite","tdm","standard").map,"depot");
});
test("Quick Play Resurgence picks a large arena, opens every seat and spreads out",async t=>{
  const {quick,list}=directory(t), rooms=[];
  // Each squad size is a pool of its own, so these cannot share a room.
  for (const squadSize of [1,2,3,4]) rooms.push(await quick({rules:{squadSize,botCount:"auto"}}));
  rooms.push(await quick({rules:{squadSize:4,botCount:"auto",weapons:"snipers"}}));
  rooms.push(await quick({rules:{squadSize:4,botCount:"auto",weapons:"pistols"}}));
  assert.deepEqual(rooms.map(r=>r.map),resurgenceMaps);
  for (const room of rooms) {
    assert.equal(room.maxPlayers,100); assert.equal(room.rules.botCount+1,defaultCount(mode)); assert.ok(room.botFill && room.open);
  }
  assert.equal((await quick({rules:{squadSize:2,botCount:"auto"}})).roomId,rooms[1].roomId,"the same request joins the same drop");
  assert.equal((await quick({squadSize:2})).roomId,rooms[1].roomId);
  const listed=await list();
  for (const room of rooms) assert.equal(listed.find(r=>r.roomId===room.roomId).squadSize,room.rules.squadSize);
  // A chosen medium arena is honoured with its own limit.
  const small=await quick({map:"skydeck",rules:{botCount:"auto"}});
  assert.deepEqual([small.map,small.maxPlayers,small.rules.botCount],["skydeck",48,47]);
  const exact=await quick({map:"depot",rules:{botCount:99}});
  assert.deepEqual([exact.maxPlayers,exact.rules.botCount],[48,47]);
  assert.equal((await quick({mode:"tdm"})).map,"testsite","other modes keep their default");
});
test("private and public hosts keep squad size 1 to 4, and seats follow the arena",async t=>{
  const {host,list,send}=directory(t);
  for (const map of arenas) for (const squadSize of [1,2,3,4]) {
    const reply=await host({map,squadSize,maxPlayers:100,visibility:squadSize%2?"public":"private"}), room=await reply.json();
    assert.equal(reply.status,201); assert.equal(room.maxPlayers,playerCap(map,mode)); assert.equal(room.squadSize,squadSize);
    assert.equal((await list()).some(r=>r.roomId===room.roomId && r.squadSize===squadSize),squadSize%2===1);
  }
  assert.equal((await (await host({})).json()).map,"neorebirth");
  for (const bad of [{squadSize:0},{squadSize:5},{maxPlayers:39},{maxPlayers:101},{maxPlayers:"60"}]) assert.equal((await host({map:"depot",...bad})).status,422);
  // The room reports what it rotated into, and the listing follows.
  const room=await (await host({map:"froststation",squadSize:3,maxPlayers:100,visibility:"public"})).json();
  const beat=data=>send("/heartbeat",{roomId:room.roomId,mode,humanCount:3,botCount:45,reserved:0,closed:false,...data});
  assert.equal((await beat({map:"citadelruins",squadSize:2})).status,204);
  const now=(await list()).find(r=>r.roomId===room.roomId);
  assert.deepEqual([now.map,now.squadSize,now.humanCount,now.botCount],["citadelruins",2,3,45]);
  assert.equal((await beat({map:"skydeck",squadSize:2})).status,422,"a hundred seats do not fit there");
});
test("rooms seat full squads on every large arena and carry the squad size through a rotation",()=>{
  const hello={type:wire.MSG_C2S_HELLO,team:0,name:"Echo",primary:0,secondary:4};
  for (const map of resurgenceMaps) for (const [squadSize,fill] of [[1,40],[2,48],[3,48],[4,100]]) {
    const room=new FpsRoom({map,mode,squadSize,maxPlayers:100,targetPlayers:100,rules:{botCount:fill-1}});
    assert.equal(room.maxPlayers,100); assert.equal(room.players.length,fill,map);
    const sizes={}; for (const p of room.players) sizes[p.team]=(sizes[p.team]??0)+1;
    assert.equal(Math.max(...Object.values(sizes)),squadSize); assert.equal(Object.keys(sizes).length,Math.ceil(fill/squadSize));
  }
  for (const map of medium) assert.equal(new FpsRoom({map,mode,maxPlayers:100}).maxPlayers,48,map);
  const packets=[], socket={send(bytes){packets.push(bytes);},close(){}};
  const room=new FpsRoom({map:"neorebirth",mode,squadSize:3,maxPlayers:100,targetPlayers:48});
  room.connect(socket); room.receive(socket,wire.encodePacket(hello));
  packets.length=0; room.intermission("standard");
  const plan=packets.map(readRotation).find(Boolean);
  assert.deepEqual([plan.map,plan.mode,plan.squadSize],["coastalmeridian",mode,3]);
  room.receive(socket,rotationPacket({...plan,map:"canyonoutpost",squadSize:2},true));
  assert.deepEqual([room.layout.id,room.mode,room.squadSize,room.maxPlayers],["canyonoutpost",mode,2,100]);
  assert.ok(room.players.length>=40);
});
