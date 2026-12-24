import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync, statSync} from "node:fs";
import {arenas, mapNames, mapSize, playerCap} from "../src/games/blockzero/maps/catalog.js";
import {extraMaps} from "../src/games/blockzero/maps/extra-maps.js";
import {loadMap, maps, mapWorld, isIndoorsAt} from "../src/games/blockzero/maps/registry.js";
import {rooftops} from "../src/games/blockzero/flags.js";
import {ENVIRONMENTS} from "../src/games/blockzero/sfx-space.js";
import {MAT} from "../src/games/blockzero/collision.js";
import {STAND} from "../src/games/blockzero/sim.js";
import {FpsRoom, maps as rooms, movePlayer} from "../worker/fps-room.js";
import {FPS_MAPS} from "../worker/fps-protocol.js";

const id="neorebirth", root=new URL("../public/blockzero/",import.meta.url);
const folder=new URL("maps/"+id+"/",root);
const world=mapWorld(id), {manifest,nav,collision}=world;
const {spawns,hardpoints,zones,size}=manifest;
const close=(a,b)=>Math.abs(a-b)<.001;
const json=file=>JSON.parse(readFileSync(new URL(file,folder)));

test("Neo Rebirth appends at wire index eight and shares its worker layout",async()=>{
  assert.equal(arenas[8],id);
  assert.equal(FPS_MAPS[8],id);
  assert.equal(mapNames[id],"Neo Rebirth");
  assert.equal(mapSize(id),"Extra Large / Resurgence BR");
  assert.ok(maps().some(m=>m.id===id && m.name===mapNames[id] && m.ready));
  assert.equal(await loadMap(id),world);
  assert.deepEqual(extraMaps[id],json("manifest.json"));
  assert.deepEqual(manifest.colliders,rooms[id].colliders);
  assert.deepEqual(manifest.domination,hardpoints.slice(0,3));
  assert.equal(zones.length,6);
  assert.equal(hardpoints.length,6);
  assert.deepEqual(size,[220,150]);
  for(const mode of ["tdm","domination","br","resurgence"]) assert.equal(playerCap(id,mode),100);
  for(const mode of ["hardpoint","ffa"]) assert.equal(playerCap(id,mode),24);
  assert.ok(ENVIRONMENTS[id].indoors && ENVIRONMENTS[id].outdoors);
  assert.ok(isIndoorsAt(id,-3,4,10) && !isIndoorsAt(id,-3,4,-3));
  assert.ok(rooftops[id].length>=3);
  for(const [x,y,z,a] of rooftops[id]) for(const u of [-2.96,2.96]) {
    assert.ok(close(collision.ground(x+u*Math.cos(a),y,z-u*Math.sin(a),.02,.01),y));
  }
});

test("the base pack stays lean and 2K finishes stream separately",()=>{
  assert.ok(manifest.detail);
  const bytes=url=>statSync(url).size;
  const glbs=[new URL("world.glb",folder),...["","-detail"].map(s=>new URL("tex/"+id+s+".glb",root))];
  for(const file of [...Object.values(extraMaps[id].files),manifest.preview]) assert.ok(bytes(new URL(file,folder))>0);
  assert.ok(bytes(glbs[0])<=1_600_000);
  const pack=readdirSync(folder).reduce((sum,f)=>sum+bytes(new URL(f,folder)),bytes(glbs[1]));
  assert.ok(pack<=3_000_000,"map and base props bytes "+pack);
  assert.ok(bytes(glbs[2])<=3_500_000,"deferred bytes "+bytes(glbs[2]));
  const [base,props,detail]=glbs.map(url=>{
    const data=readFileSync(url);
    assert.equal(data.toString("ascii",0,4),"glTF");
    const doc=JSON.parse(data.toString("utf8",20,20+data.readUInt32LE(12)));
    assert.ok(doc.extensionsUsed.includes("EXT_meshopt_compression"));
    if(url===glbs[2]) {
      for(const name of ["asphalt","armour"]) {
        const image=doc.images.find(i=>i.name===name);
        const view=doc.bufferViews[image.bufferView];
        const offset=28+data.readUInt32LE(12)+(view.byteOffset??0);
        assert.equal(data.toString("ascii",offset+8,offset+12),"WEBP");
        assert.equal(data.readUInt16LE(offset+26)&0x3fff,2048);
        assert.equal(data.readUInt16LE(offset+28)&0x3fff,2048);
      }
    }
    return doc;
  });
  for(const doc of [base,props]) {
    assert.ok(doc.images.every(i=>i.mimeType==="image/webp"));
    assert.ok(doc.materials.some(m=>m.normalTexture));
  }
  // Secondary meshes are bound to the primary materials by name.
  for(const mesh of detail.meshes) assert.ok([...base.meshes,...props.meshes].some(m=>m.name===mesh.name));
});

function clear(x,y,z) {
  assert.ok(Math.abs(x)<size[0]/2-.36 && Math.abs(z)<size[1]/2-.36);
  assert.ok(close(collision.ground(x,y,z,0,.01),y),"unsupported "+[x,y,z]);
  assert.ok(!collision.blocked(x,y,z,.36,STAND,.001),"blocked "+[x,y,z]);
}

test("both teams and solo starts have clear walkouts and cover every POI",()=>{
  assert.ok(spawns.ffa.length>=100 && spawns.alpha.length>=50 && spawns.bravo.length>=50);
  assert.deepEqual(rooms[id].teams,[spawns.ffa,spawns.alpha,spawns.bravo]);
  const room=new FpsRoom({map:id,mode:"hardpoint",targetPlayers:2});
  for(const list of [spawns.ffa,[...spawns.alpha,...spawns.bravo]]) {
    for(const [i,[x,y,z]] of list.entries()) {
      clear(x,y,z);
      assert.ok(!collision.blocked(x,y,z,1.36,STAND,.001));
      assert.ok(close(nav.near(x,y,z).y,y));
      assert.ok(close(room.nav.nearest({x,y,z}).y,y));
      for(const [u,,v] of list.slice(0,i)) assert.ok(Math.hypot(x-u,z-v)>=5,"close seats "+[x,z,u,v]);
    }
  }
  for(const [name,a,b,c,d] of zones) {
    assert.ok(spawns.ffa.some(([x,,z])=>x>=a && x<=b && z>=c && z<=d),name);
  }
});

test("water cells are excluded at street, jump, roof and drop heights",()=>{
  assert.ok(manifest.colliders.every(c=>c[3]<45),"all bounds use local collision cells");
  const land=manifest.colliders.filter(([,y,,,h,,,,mat])=>mat!==MAT.clip && close(y+h,0));
  const sea=manifest.colliders.filter(c=>c[8]===MAT.clip);
  // Sample every square metre, including the concave corners of the quay.
  for(let x=-109.5;x<110;x++) for(let z=-74.5;z<75;z++) {
    const contains=([a,,b,w,,d])=>Math.abs(x-a)<w && Math.abs(z-b)<d;
    if(land.some(contains)) assert.ok(!sea.some(contains));
    else {
      assert.ok(sea.some(contains),"unprotected coast "+[x,z]);
      for(const y of [0,2,8.9,14]) assert.ok(collision.blocked(x,y,z,.36,STAND));
    }
  }
});

test("the eight Citadel windows admit fire above the sill and below the lintel",()=>{
  for(const x of [-14.825,8.825]) for(const z of [-20,14]) for(const floor of [3,6]) {
    const through=height=>collision.clear(x,floor+height,z-1,x,floor+height,z+1);
    assert.ok(through(1.6));
    assert.ok(!through(.65));
    assert.ok(!through(2.2));
  }
});

test("saved routes match the live graph and every link has a way back",()=>{
  const graph=json(manifest.files.navmesh), live=nav.export();
  const remap=new Map(nav.nodes.map((n,i)=>[n.i,i]));
  assert.equal(graph.gap,nav.gap);
  assert.equal(graph.nodes.length,nav.nodes.length);
  const reverse=graph.nodes.map(()=>[]);
  for(const [i,row] of graph.nodes.entries()) {
    const node=live.nodes[i];
    const {x,z}=nav.nodes[i];
    assert.ok(zones.some(([,a,b,c,d])=>x>=a && x<=b && z>=c && z<=d),"unnamed area at "+[x,z]);
    assert.deepEqual(row,[...node.slice(0,5),node[5].map(j=>remap.get(j))]);
    for(const j of row[5]) reverse[j].push(i);
  }
  for(const links of [graph.nodes.map(n=>n[5]),reverse]) {
    const visited=new Set([0]);
    for(const i of visited) for(const j of links[i]) visited.add(j);
    assert.equal(visited.size,graph.nodes.length);
  }
});

test("each walk-through lab has two unobstructed routes around its consoles",()=>{
  const labs=manifest.indoor.filter(([,y,,,top])=>close(top-y,3.36));
  assert.equal(labs.length,5);
  for(const [x0,y,z0,x1,,z1] of labs) {
    const x=(x0+x1)/2,z=(z0+z1)/2;
    assert.ok(isIndoorsAt(id,x,y+1.6,z));
    const entry=nav.near(x,y,z0-1),exit=nav.near(x,y,z1+1);
    assert.ok(nav.path(entry,exit).length && nav.path(exit,entry).length);
    for(const dz of [-1.3,1.3]) for(let u=x0+1;u<=x1-1;u+=.4) clear(u,y,z+dz);
  }
});

test("both grids route to all objectives, upper corridors, skylights and catwalks",()=>{
  const room=new FpsRoom({map:id,mode:"hardpoint",targetPlayers:2});
  const start=nav.near(...spawns.alpha[0]);
  for(const p of [...hardpoints.map(h=>h.p),[-3,8.9,12],[0,6,12],[-74,3.6,-8],[40,3,-32],[10,0,65]]) {
    const [x,y,z]=p, end=nav.near(...p), server=room.nav.nearest({x,y,z});
    clear(x,y,z);
    assert.ok(close(end.y,y) && close(server.y,y));
    assert.ok(nav.path(start,end).length && nav.path(end,start).length);
    for(const path of room.nav.paths) assert.ok(path[server.id]);
  }
  for(const x of [-12,6]) for(const z of [-15,9]) {
    assert.ok(close(collision.ground(x,10,z),3),"skylight "+[x,z]);
  }
});

for(const mode of ["tdm","domination","br"]) test("100 bots occupy distinct "+mode+" seats and advance 90 server ticks",()=>{
  let seed=9;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const room=new FpsRoom({map:id,mode,targetPlayers:100,random});
  assert.equal(room.players.length,100);
  assert.ok(room.players.every(p=>p.isBot));
  const used=new Set();
  for(const p of room.players) {
    const {x,y,z}=p;
    used.add(x+","+z);
    if(mode==="br") {
      assert.equal(collision.ceiling(x,.01,z,.36),Infinity);
      const drop={...p};
      for(let j=0;j<55;j++) movePlayer(drop,{},room.map);
      assert.ok(drop.grounded && close(drop.y,0));
      clear(drop.x,drop.y,drop.z);
    } else clear(x,y,z);
  }
  assert.equal(used.size,100);
  for(let i=0;i<90;i++) room.tick();
  assert.equal(room.serverTick,90);
  assert.ok(room.players.some(p=>Math.hypot(p.x-p.spawnX,p.z-p.spawnZ)>1));
  for(const p of room.players) {
    assert.ok([p.x,p.y,p.z,p.hp].every(Number.isFinite));
    assert.ok(p.y>=0 && Math.abs(p.x)<110 && Math.abs(p.z)<75);
    assert.ok(Number.isFinite(collision.ground(p.x,p.y,p.z)));
  }
});

test("room steering reaches every objective from every seat and rotation point",()=>{
  const room=new FpsRoom({map:id,mode:"hardpoint",targetPlayers:2});
  const initial=room.players[0];
  room.players.length=1;
  for(const [index,[tx,ty,tz]] of room.map.hardpoints.entries()) {
    room.hardpointIdx=index;
    for(const [x,y,z] of [...room.map.hardpoints,...room.map.spawns]) {
      const bot={...initial,x,y,z,input:{...initial.input}};
      room.players[0]=bot;
      const arrived=()=>Math.abs(bot.y-ty)<.4 && Math.hypot(bot.x-tx,bot.z-tz)<2.6;
      for(room.serverTick=0;room.serverTick<1600 && !arrived();room.serverTick++) {
        room.think(bot);
        movePlayer(bot,bot.input,room.map);
      }
      assert.ok(arrived(),[x,y,z]+" to "+hardpoints[index].name+" stopped at "+[bot.x,bot.y,bot.z]);
    }
  }
});
