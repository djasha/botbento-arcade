import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync,readdirSync,statSync} from "node:fs";
import {Group,MeshStandardMaterial,ShaderLib} from "three";
import {fpsMatchCard} from "../src/invite.js";
import {arenas,mapNames,mapSize,playerCap} from "../src/games/blockzero/maps/catalog.js";
import {extraMaps,testsite} from "../src/games/blockzero/maps/extra-maps.js";
import {loadMap,mapWorld,maps} from "../src/games/blockzero/maps/registry.js";
import {AERIAL_DENSITY,lightRig,patchMaterial} from "../src/games/blockzero/world.js";
import {palestine,rooftops} from "../src/games/blockzero/flags.js";
import {ENVIRONMENTS} from "../src/games/blockzero/sfx-space.js";
import {createMatch,STAND} from "../src/games/blockzero/sim.js";
import {readRotation,rotationPacket} from "../src/games/blockzero/rules.js";
import {FPS_MAPS} from "../worker/fps-protocol.js";
import {FpsRoom,maps as rooms,movePlayer} from "../worker/fps-room.js";

const root=new URL("../public/blockzero/",import.meta.url);
const json=path=>JSON.parse(readFileSync(new URL(path,root)));
const near=(a,b)=>Math.abs(a-b)<.001;
const ids=["testsite","depot","skydeck","spiredistrict","canyonoutpost","coastalmeridian",
  "neonquay","chromehelix","neorebirth","froststation","citadelruins","verdantnexus"];

test("all eleven wire indices, compressed layouts and public manifests agree",async()=>{
  assert.deepEqual(arenas,ids);
  assert.deepEqual(FPS_MAPS,ids);
  assert.deepEqual(maps().filter(m=>m.ready).map(m=>m.id),ids);
  assert.deepEqual(Object.keys(extraMaps),ids.slice(1));
  for(const [index,id] of ids.entries()) {
    const raw=json("maps/"+id+"/manifest.json");
    assert.deepEqual(id==="testsite"?testsite:extraMaps[id],raw);
    assert.equal(await loadMap(id),mapWorld(id));
    assert.deepEqual(mapWorld(id).manifest.colliders,rooms[id].colliders);
    const packet=rotationPacket({map:id,mode:"tdm",difficulty:"standard"});
    assert.equal(new Uint8Array(packet)[1],index);
    assert.equal(readRotation(packet).map,id);
    const {joinUrl,watchUrl}=fpsMatchCard({roomId:"highlands",map:id,mode:"tdm"});
    for(const link of [joinUrl,watchUrl]) assert.ok(link.includes("&map="+id));
  }
});

function gltf(url) {
  const bytes=readFileSync(url);
  assert.equal(bytes.toString("ascii",0,4),"glTF");
  const doc=JSON.parse(bytes.toString("utf8",20,20+bytes.readUInt32LE(12)));
  assert.ok(doc.extensionsUsed.includes("EXT_meshopt_compression"));
  assert.ok(doc.images.every(image=>image.mimeType==="image/webp"));
  assert.ok(doc.materials.some(m=>m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture));
  return doc;
}

test("the three new vistas preserve the original gameplay data",()=>{
  // Digest the original public gameplay fields from 1a93ab13, independent of formatting.
  const hashes={
    testsite:"944c9b3a824427ccea74233e7dd4290f29ada7a8e26ed72bd5f73d9b007ce065",
    depot:"1113b8e69cec2c43d3bea63fc768d8f568a2bf87debfb4dda51f6acf95b606e7",
    skydeck:"5a65f39e8ed68d84064164ccd8b326749ac05f213652b6be393cd8345a2da63d",
  };
  const vista=gltf(new URL("tex/outskirts.glb",root));
  for(const name of [...Object.keys(hashes),"ridge0","ridge1","ridge2"])
    assert.ok(vista.nodes.some(n=>n.name===name));
  for(const [id,hash] of Object.entries(hashes)) {
    const {colliders,spawns,hardpoints,fixtures}=json("maps/"+id+"/manifest.json");
    assert.equal(createHash("sha256").update(JSON.stringify({colliders,spawns,hardpoints})).digest("hex"),hash);
    const kit=gltf(new URL("tex/"+id+(id==="testsite"?"-detail":"")+".glb",root));
    const {collision}=mapWorld(id);
    for(const [key,x,y,z,a,[w,h,d]] of fixtures) {
      assert.ok(kit.nodes.some(n=>n.name===key),key);
      // Landscape pieces sink into the terrain outside the playable area.
      if(y<0 || collision.raycast(x,y+.04,z,0,-1,0,.06)) continue;
      // The mounting face must meet a wall across the width of the unit.
      for(const u of [-.36*w,0,.36*w]) {
        const hit=collision.raycast(x+u*Math.cos(a),y+h/2,z-u*Math.sin(a),-Math.sin(a),0,-Math.cos(a),1);
        assert.ok(hit && Math.abs(hit.t-d/2)<.035,id+" "+key+" lacks support at "+[x,y,z]);
      }
    }
  }
});

test("both graphics tiers separate mountain extinction from playable haze",()=>{
  assert.ok(AERIAL_DENSITY>=.0006 && AERIAL_DENSITY<=.0008);
  for(const high of [true,false]) {
    function fragment(far) {
      const shader={...ShaderLib.standard,uniforms:{}};
      const mat=patchMaterial(new MeshStandardMaterial(),lightRig(),{key:far?"far":"stone",far,atmosphere:high});
      mat.onBeforeCompile(shader);
      mat.dispose();
      return shader.fragmentShader;
    }
    const far=fragment(true),local=fragment(false);
    assert.ok(far.includes(String(AERIAL_DENSITY)));
    assert.match(far,/aerialFog\(length\(vViewPosition\)\)/);
    assert.doesNotMatch(far,/fogDensity|#include <fog_fragment>/);
    assert.doesNotMatch(local,/aerialFog/);
    assert.match(local,high?/fogDensity/:/#include <fog_fragment>/);
  }
});

for(const [map,title,size] of [["froststation","Frost Station",[112,84]],["citadelruins","Olive Citadel",[118,92]]]) {
  const world=mapWorld(map), {manifest,collision,nav}=world;
  const {spawns,hardpoints}=manifest;
  const folder=new URL("maps/"+map+"/",root);

  function clear([x,y,z],r=.36) {
    assert.ok(Math.abs(x)<size[0]/2-r && Math.abs(z)<size[1]/2-r);
    assert.ok(near(collision.ground(x,y,z,0,.01),y),"unsupported "+[x,y,z]);
    assert.ok(!collision.blocked(x,y,z,r,STAND,.001),"blocked "+[x,y,z]);
  }
  function separated(points) {
    for(const [i,[x,,z]] of points.entries()) for(const [u,,v] of points.slice(0,i))
      assert.ok(Math.hypot(x-u,z-v)>.72,"overlap "+[x,z,u,v]);
  }

  test(title+" ships a complete budgeted pack with grounded waving flags",()=>{
    assert.equal(mapNames[map],title);
    assert.equal(mapSize(map),"Large");
    assert.deepEqual(manifest.size,size);
    assert.equal(new Set(manifest.colliders.map(c=>JSON.stringify(c))).size,manifest.colliders.length);
    for(const c of manifest.colliders) assert.ok(c.slice(3,6).every(radius=>radius>0));
    assert.deepEqual(manifest.domination,hardpoints.slice(0,3));
    assert.ok(ENVIRONMENTS[map].indoors && ENVIRONMENTS[map].outdoors);
    for(const file of [manifest.preview,...Object.values(extraMaps[map].files)])
      assert.ok(statSync(new URL(file,folder)).size>0);
    const mesh=new URL("world.glb",folder),props=new URL("tex/"+map+".glb",root);
    gltf(mesh);
    const doc=gltf(props);
    assert.ok(doc.materials.some(m=>m.name==="far"));
    const total=readdirSync(folder).reduce((n,f)=>n+statSync(new URL(f,folder)).size,statSync(props).size);
    assert.ok(statSync(mesh).size<=1_100_000);
    assert.ok(total<=2_400_000,"pack bytes "+total);
    const group=new Group(),owned=[],clock={value:1};
    palestine(group,map,clock,owned);
    const cloth=group.getObjectByName("Palestinian flags");
    assert.equal(cloth.material.uniforms.clock,clock);
    assert.equal(cloth.geometry.attributes.wind.count,rooftops[map].length*2*33*11);
    for(const [x,y,z,a] of rooftops[map]) for(const u of [-2.96,2.96])
      assert.ok(near(collision.ground(x+u*Math.cos(a),y,z-u*Math.sin(a),.02,.01),y));
    for(const o of owned) {o.material.dispose();o.geometry.dispose();}
  });

  test(title+" has clear walkouts and 100 open-sky BR and Resurgence insertions",()=>{
    assert.deepEqual(rooms[map].teams,[spawns.ffa,spawns.alpha,spawns.bravo]);
    for(const key of ["alpha","bravo","ffa","br","resurgence"]) {
      const drops=key==="br" || key==="resurgence";
      assert.ok(spawns[key].length >= (drops?playerCap(map,key):32));
      separated(spawns[key]);
      for(const [x,y,z] of spawns[key]) {
        clear([x,y,z],1.36);
        assert.ok(near(nav.near(x,y,z).y,y));
        if(drops) {
          assert.equal(collision.ceiling(x,.01,z,.36),Infinity);
          assert.equal(y,0);
        }
      }
    }
    separated([...spawns.alpha,...spawns.bravo]);
    for(const mode of ["tdm","ffa","hardpoint"]) {
      const {list}=createMatch({world,mode,seed:82,size:24});
      const starts=list.map(p=>[p.x,p.y,p.z]);
      separated(starts);
      for(const p of starts) clear(p);
    }
  });

  test(title+" seats full rooms and lands BR drops in the worker",()=>{
    for(const mode of ["tdm","ffa","hardpoint","domination","br"]) {
      const room=new FpsRoom({map,mode,targetPlayers:100});
      assert.equal(room.players.length,playerCap(map,mode));
      for(const p of room.players) {
        if(mode==="br") {
          assert.equal(collision.ceiling(p.x,.01,p.z,.36),Infinity);
          for(let j=0;j<55;j++) movePlayer(p,{},room.map);
          assert.ok(p.grounded && p.y===0);
        }
        clear([p.x,p.y,p.z]);
      }
      separated(room.players.map(p=>[p.x,p.y,p.z]));
    }
  });

  test(title+" exported navigation matches the live graph in both directions",()=>{
    const graph=json("maps/"+map+"/navmesh.json"), live=nav.export();
    assert.equal(graph.gap,nav.gap);
    assert.equal(graph.nodes.length,nav.nodes.length);
    const index=new Map(nav.nodes.map((n,i)=>[n.i,i]));
    const back=graph.nodes.map(()=>[]);
    for(const [i,row] of graph.nodes.entries()) {
      const expected=live.nodes[i];
      assert.deepEqual(row,[...expected.slice(0,5),expected[5].map(j=>index.get(j))]);
      for(const j of row[5]) back[j].push(i);
    }
    for(const links of [graph.nodes.map(row=>row[5]),back]) {
      const visited=new Set([0]);
      for(const i of visited) for(const j of links[i]) visited.add(j);
      assert.equal(visited.size,graph.nodes.length);
    }
  });

  test(title+" worker bots reach every objective from every seat and rotation point",()=>{
    const room=new FpsRoom({map,mode:"hardpoint",targetPlayers:2});
    const initial=room.players[0];
    room.players.length=1;
    for(const [index,{p:[tx,ty,tz],name}] of hardpoints.entries()) {
      clear([tx,ty,tz]);
      assert.ok(near(room.nav.nearest({x:tx,y:ty,z:tz}).y,ty));
      room.hardpointIdx=index;
      for(const [x,y,z] of [...room.map.hardpoints,...room.map.spawns]) {
        const bot={...initial,x,y,z,input:{...initial.input}};
        room.players[0]=bot;
        const arrived=()=>Math.abs(bot.y-ty)<.4 && Math.hypot(bot.x-tx,bot.z-tz)<2.6;
        for(room.serverTick=0;room.serverTick<1100 && !arrived();room.serverTick++) {
          room.think(bot);
          movePlayer(bot,bot.input,room.map);
        }
        assert.ok(arrived(),[x,y,z]+" to "+name+" stopped at "+[bot.x,bot.y,bot.z]);
      }
    }
  });
}
