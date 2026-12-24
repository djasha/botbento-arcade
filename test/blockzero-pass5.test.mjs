import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { maps, mapWorld, isIndoorsAt, getSurfaceAt } from "../src/games/blockzero/maps/registry.js";
import { createBody, createMover, TICK, BTN, STAND } from "../src/games/blockzero/sim.js";
import { createCollision } from "../src/games/blockzero/collision.js";
import { COYOTE, BUFFER } from "../src/games/blockzero/movement.js";
import { createPredictor } from "../src/games/blockzero/net.js";
import { rotationPacket, readRotation } from "../src/games/blockzero/rules.js";
import { FPS_MAPS } from "../worker/fps-protocol.js";
import { fpsMatchCard } from "../src/invite.js";
import { FpsRoom, movePlayer, maps as layouts } from "../worker/fps-room.js";

const canyon="canyonoutpost", coast="coastalmeridian";
test("the two larger arenas append to the wire rotation and accept join and watch cards",()=>{
  assert.deepEqual(FPS_MAPS,["testsite","depot","skydeck","spiredistrict",canyon,coast,"neonquay","chromehelix","neorebirth","froststation","citadelruins","verdantnexus"]);
  assert.deepEqual(maps().map(m=>m.id),FPS_MAPS);
  assert.deepEqual(maps().map(m=>m.sizeLabel),[...Array(4).fill("Medium"),"Large","Extra Large / BR","Medium-Large","Medium-Large","Extra Large / Resurgence BR","Large","Large","Mega / Resurgence BR"]);
  for(const [index,map] of FPS_MAPS.entries()) {
    const plan={map,mode:"tdm",difficulty:"standard",swap:false};
    const packet=rotationPacket(plan);
    assert.equal(new Uint8Array(packet)[1],index);
    assert.equal(readRotation(packet).map,map);
    const card=fpsMatchCard({...plan,roomId:"outpost"});
    assert.ok(card.joinUrl.includes("&map="+map) && card.watchUrl.includes("&map="+map));
  }
});

function checkTexture(bytes,seen,limit=1024) {
  assert.equal(bytes.toString("ascii",8,12),"WEBP");
  const format=bytes.toString("ascii",12,16);
  assert.ok(format==="VP8 " || format==="VP8X");
  const dimensions=format==="VP8X" ? [24,27].map(i=>bytes.readUIntLE(i,3)+1) :
    [26,28].map(i=>bytes.readUInt16LE(i)&0x3fff);
  assert.ok(dimensions.every(n=>n>0 && n<=limit),"texture size "+dimensions);
  assert.ok(!seen.some(t=>t.equals(bytes)),"duplicate texture in map pack");
  seen.push(bytes);
}

for(const map of [canyon,coast]) {
  const {manifest,collision,nav}=mapWorld(map);
  test(map+" fits the map and texture budgets, including both prop batches",()=>{
    const base=new URL("../public/blockzero/",import.meta.url), folder=new URL("maps/"+map+"/",base);
    let bytes=readdirSync(folder).reduce((n,file)=>n+statSync(new URL(file,folder)).size,0);
    assert.ok(bytes<=2_800_000);
    const seen=[];
    for(const file of ["preview.webp","sky.webp","shade.webp"]) checkTexture(readFileSync(new URL(file,folder)),seen,file==="sky.webp"?2048:1024);
    for(const file of ["maps/"+map+"/world.glb","tex/"+map+".glb","tex/"+map+"-detail.glb"]) {
      const b=readFileSync(new URL(file,base));
      if(file.startsWith("maps/")) assert.ok(b.length<=2_200_000);
      else bytes+=b.length;
      const end=20+b.readUInt32LE(12), gltf=JSON.parse(b.toString("utf8",20,end));
      for(const ext of ["EXT_meshopt_compression","EXT_texture_webp"]) assert.ok(gltf.extensionsUsed.includes(ext));
      for(const image of gltf.images) {
        const view=gltf.bufferViews[image.bufferView], start=end+8+(view.byteOffset??0);
        // Only the photographic world tiles use 2K. Retain the original
        // cap on atlases, signage, packed material channels and normals.
        const tile=file.startsWith("maps/") && /^(concrete_wall_006|dirty_concrete|gravelly_sand|rock_face_03|rusty_metal_02|rusty_corrugated_iron|asphalt_pit_lane|white_stucco)$/.test(image.name);
        checkTexture(b.subarray(start,start+view.byteLength),seen,tile?2048:1024);
      }
    }
    assert.ok(bytes<=2_800_000,"complete pack "+bytes);
  });

  test(map+" supports all seats with clear walkouts and routes to objectives",()=>{
    const [w,d]=manifest.size, [a,b]=mapWorld().manifest.size;
    assert.ok(Math.abs(w*d/(a*b)-(map===canyon?2.2:3.5))<.03);
    for(const [x,y,z] of manifest.spawns.ffa) assert.ok(!collision.blocked(x,y,z,1.36,STAND,.001),[x,y,z].join());
    const special=map===canyon?[[31,8,-9],[-31,8,9],[0,0,21],[0,0,-21]]:[[0,6,-28],[0,0,2]];
    for(const from of [manifest.spawns.alpha[0],manifest.spawns.bravo[0]]) {
      for(const point of [...special,...manifest.hardpoints.map(h=>h.p)]) {
        const node=nav.near(...point);
        assert.ok(Math.abs(node.y-point[1])<.1 && nav.path(nav.near(...from),node).length>1);
      }
    }
    for(const mode of ["domination","tdm","br"]) {
      const room=new FpsRoom({map,mode,targetPlayers:100});
      assert.equal(room.players.length,mode==="br" || map===coast ? 100 : 24);
      for(const [i,p] of room.players.entries()) {
        assert.ok(Math.abs(p.x)<w/2-.36 && Math.abs(p.z)<d/2-.36);
        assert.ok(!collision.blocked(p.x,p.y,p.z,.36,STAND,.001));
        for(let j=0;j<i;j++) {
          const q=room.players[j];
          assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>.72,"overlapping spawns");
        }
      }
    }
  });
}

test("sniper sightlines, tunnel and shop acoustics and distinct surface samples",()=>{
  assert.ok(mapWorld(canyon).collision.clear(-31,9.6,9,31,9.6,-9));
  assert.equal(getSurfaceAt(canyon,0,4,0),"metal");
  assert.equal(getSurfaceAt(canyon,31,8,-9),"wood");
  assert.equal(getSurfaceAt(canyon,0,0,21),"dirt");
  assert.equal(getSurfaceAt(coast,0,0,2),"asphalt");
  assert.ok(isIndoorsAt(canyon,0,1,21) && isIndoorsAt(canyon,29,5,15));
  assert.ok(isIndoorsAt(coast,12,4,-15) && !isIndoorsAt(coast,0,1,2));
});

const collision=createCollision([[0,-.5,0,80,.5,80,0,0,0]],[160,160]);
const move=createMover({collision,manifest:{}});
const body=()=>({...createBody(),guns:[{stats:{move:1,sprintOut:.16,adsMove:.7,ads:.2}}]});
test("95 ms ledge grace and 110 ms jump buffer expire independently and consume one press",()=>{
  assert.equal(COYOTE,.095);
  assert.equal(BUFFER,.11);
  for(const ticks of [11,12]) {
    const p={...body(),grounded:false,air:(ticks-1)*TICK,y:1,vy:-.2};
    move(p,{buttons:BTN.jump},TICK);
    assert.equal(p.vy>0,ticks===11);
  }
  for(const ticks of [13,14]) {
    const p={...body(),grounded:false,air:.5,y:2,vy:-.2};
    for(let i=0;i<ticks;i++) move(p,{buttons:i===0?BTN.jump:0},TICK);
    p.y=0; p.grounded=true;
    move(p,{buttons:0},TICK);
    assert.equal(p.vy>0,ticks===13);
    assert.equal(p.leap,0);
  }
});

test("a slide-hop carries momentum, allows steering and cannot chain before cooldown",()=>{
  const p=body();
  const stride=buttons=>move(p,{buttons,moveZ:1},TICK);
  for(let i=0;i<45;i++) stride(BTN.sprint);
  const sprint=p.speed;
  stride(BTN.sprint|BTN.crouch);
  assert.ok(p.speed>sprint+2 && p.slide>0);
  const burst=p.speed;
  for(let i=0;i<12;i++) stride(BTN.crouch);
  assert.ok(p.speed<burst && p.speed>10);
  stride(BTN.jump);
  assert.ok(!p.slide && p.vy>0 && p.speed>10);
  const speed=p.speed;
  for(let i=0;i<12;i++) move(p,{buttons:0,moveX:1},TICK);
  assert.ok(p.vx>1 && p.speed<speed && p.speed>9);
  for(let i=0;i<90 && !p.grounded;i++) stride(BTN.sprint);
  assert.ok(p.grounded && p.slideWait>0);
  stride(BTN.sprint|BTN.crouch);
  assert.equal(p.slide,0);
  for(let i=0;i<65;i++) stride(BTN.sprint);
  stride(BTN.sprint|BTN.crouch);
  assert.ok(p.slide>0);
});

test("directory prediction replays a slide-hop with its acknowledged velocity",()=>{
  const map=layouts[coast], server={...body(),x:0,z:2}, local={...server};
  const predictor=createPredictor(map,true);
  let ack;
  for(let seq=1;seq<=6;seq++) {
    const cmd={seq,moveX:seq===1?1:0,buttons:seq===1?BTN.sprint|BTN.crouch:seq===3?BTN.jump:0};
    movePlayer(server,cmd,map); predictor.predict(local,cmd);
    if(seq===2) ack={...server};
    if(seq===3) assert.ok(server.vy>0 && server.vx>10 && !server.slide);
  }
  local.x+=1;
  predictor.reconcile(local,2,ack);
  for(const k of ["x","y","z","vx","vy","vz","slideCooldown"]) assert.equal(local[k],server[k],k);
});
