import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as T from "three";
import { readGlb } from "../scripts/blockzero/cyber/glb.mjs";
import { group } from "../scripts/blockzero/cyber/render.mjs";
import { familyOf, setArtBudget } from "../src/games/blockzero/assets.js";
import { createOperators, LOOKS } from "../src/games/blockzero/operators.js";
import { portraitCache } from "../src/games/blockzero/preview.js";
import { createProfile, fromRemote, toRemote } from "../src/games/blockzero/profile.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch } from "../src/games/blockzero/sim.js";
import { createTheatre } from "../src/games/blockzero/theatre.js";
import { lightRig } from "../src/games/blockzero/world.js";
import { mergeProfile } from "../worker/fps-profile.js";
import { cleanMember } from "../worker/fps-party.js";
import * as wire from "../worker/fps-protocol.js";
import { FpsRoom, maps } from "../worker/fps-room.js";
import { serveSite, siteOrigin } from "../worker/site.js";

const folder = fileURLToPath(new URL("../public/blockzero/weapons/", import.meta.url));
const moves = JSON.parse(readFileSync(folder + "moves.json"));
const ids = Array.from({length:20}, (_, i) => i);
const packs = [["operator",0,5], ["street",5,8], ["cyber",8,14], ["vanguard",14,20]];

test("each near and far mesh uses the shared skeleton and stays in its own atlas cell", async () => {
  const street = await group(folder+"street.glb");
  const operators = createOperators({scene:new T.Scene(),pack:{moves,street},rig:lightRig(),capacity:1,bodies:1});
  for (const [family,start,end] of packs) {
    const path = folder+family+".glb", meshes = await readGlb(path);
    if (family==="vanguard") {
      assert.ok(readFileSync(path).length<=1_350_000);
      assert.equal(meshes.length,12);
    }
    for (let id=start;id<end;id++) for (const suffix of ["","_far"]) {
      assert.equal(familyOf(id)??"operator",family);
      const name="look"+id+suffix, mesh=meshes.find(m=>m.name===name);
      assert.deepEqual(mesh.bones,moves.bones,name);
      const {_DETAIL:detail, WEIGHTS_0:w, JOINTS_0:j}=mesh.attributes;
      const uv=family==="street"?street.getObjectByName(name).geometry.attributes.uv.array:mesh.attributes.TEXCOORD_0;
      const cell=id<5?[0,1,2,0,3][id]:id-start;
      for(let i=0;i<uv.length/2;i++){
        const x=(uv[i*2]*2-cell%2)*(id>=8?2:1);
        const y=uv[i*2+1]*(id>=8?3:2)-Math.floor(cell/2);
        assert.ok(x>0 && x<1 && y>0 && y<1,name+" UV");
        assert.ok(j[i*4]<22 && j[i*4+1]<22 && Math.abs(w[i*4]+w[i*4+1]-1)<.005,name);
      }
      if (id>=14) {
        assert.ok(mesh.index.length/3 <= (suffix?2768:16168));
        if (!suffix) {
          assert.ok(detail.some((v,i)=>i%3===1 && Math.abs(v-.5)>.03),name+" eyelids");
          assert.ok(detail.some((v,i)=>i%3===2 && v>.5),name+" gaze");
        }
      }
    }
  }
  operators.dispose();
});

test("the studio binds the selected mesh's match textures before blending, including rapid family changes", async () => {
  const pack={moves};
  for (const [family] of packs) pack[family]=await group(folder+family+".glb");
  const ops=createOperators({scene:new T.Scene(),pack,rig:lightRig(),camera:new T.PerspectiveCamera(),capacity:1,bodies:1});
  const pose={id:0,team:1,x:0,y:0,z:0,yaw:Math.PI,pitch:0,vx:0,vz:0,speed:0,height:1.82,
    grounded:true,slide:0,ads:0,sprint:0,gun:"bx14",fit:{},reload:0,throwing:0,melee:0,mantle:0,react:0,shield:0,alive:true,hp:100};
  for (const i of ids) {
    const look=i*7%20, source=pack[familyOf(look)??"operator"].getObjectByName("look"+look);
    ops.clear();
    ops.update([{...pose,look}],.016,0);
    assert.equal(ops.portrait.uBlend.value,0);
    assert.equal(ops.mesh.material.map,source.material.map);
    assert.equal(ops.mesh.material.normalMap,source.material.normalMap);
  }
  ops.dispose();
});

test("studio charts and picker cards resolve through the worker with no obsolete body requests", async t => {
  const cards=new Set(), charts=new Set();
  const cache=portraitCache(async path=>Object.assign(new T.Texture(),{name:path}),queueMicrotask);
  t.after(()=>{cache.dispose();setArtBudget("high");});
  async function webp(name,width,height=width) {
    const result=await serveSite(new Request(siteOrigin+"/blockzero/weapons/"+name),new Set(["blockzero"]),
      async()=>new Response(readFileSync(folder+name)));
    assert.equal(result.status,200,name);
    assert.equal(result.headers.get("Content-Type"),"image/webp");
    const bytes=Buffer.from(await result.arrayBuffer());
    assert.equal(bytes.toString("ascii",8,16),"WEBPVP8 ");
    assert.deepEqual([bytes.readUInt16LE(26)&16383,bytes.readUInt16LE(28)&16383],[width,height],name);
    return bytes;
  }
  for(const id of ids){
    const card=await webp("portrait"+id+".webp",220,240);
    assert.ok(card.length<=15000);
    cards.add(card.toString("base64"));
    setArtBudget("high");
    const keys=["diff","nor","rough"];
    const maps=await cache.get(id);
    assert.deepEqual(maps.map(m=>m.name),keys.map(k=>"op"+id+"_"+k));
    for(const m of maps) {
      assert.equal(m.flipY,false);
      const chart=await webp(m.name+".webp",2048);
      if (m===maps[0]) charts.add(chart.toString("base64"));
    }
    if (id>=8) {
      setArtBudget("low");
      assert.deepEqual((await cache.get(id)).map(m=>m.name),keys.map(k=>"head"+id+"_"+k));
      for (const k of keys) assert.ok(!existsSync(folder+"look"+id+"_"+k+".webp"));
    }
  }
  assert.equal(cards.size,20);
  assert.equal(charts.size,20);
});

test("all twenty looks use existing abilities, survive saves and squad updates, and share server hitboxes", () => {
  assert.deepEqual(LOOKS.map(l=>l.id),ids);
  assert.deepEqual(wire.OPERATORS.map(o=>o.name),LOOKS.map(l=>l.name));
  assert.deepEqual(new Set(ids.map(wire.botLook)),new Set(ids));
  const hello={type:wire.MSG_C2S_HELLO,name:"Scout",weaponSlot:0,primary:0,secondary:4,attachments:0};
  const profile=createProfile({storage:{getItem:()=>null,setItem(){}}});
  const map={...maps.depot,id:"flat",width:60,depth:60,boxes:[],ramps:[]};
  const health=ids.map(id=>{
    const kit=wire.OPERATORS[id], variant=kit.variant??id;
    assert.ok(variant>=0 && variant<5);
    assert.equal(kit.ability,wire.OPERATORS[variant].ability);
    profile.change({look:id});
    assert.equal(fromRemote(mergeProfile(null,toRemote(profile.data))).look,id);
    assert.equal(cleanMember({look:id}).look,id);
    return [1.65,1.2,.5].map(y=>{
      const room=new FpsRoom({map,targetPlayers:2});
      const join=(team,operatorId)=>{
        const socket={send(){},close(){}};
        room.connect(socket);room.receive(socket,wire.encodePacket({...hello,team,operatorId}));
        const p=room.clients.get(socket).player;
        assert.equal(p.operatorId,operatorId);
        return Object.assign(p,{x:0,y:0,z:team===1?0:10});
      };
      const a=join(1,0),b=join(2,id);
      room.tick();
      const d=Math.hypot(10,y-1.62);
      assert.ok(room.shoot(a,{type:wire.MSG_C2S_SHOT,seq:1,weaponSlot:0,renderTick:room.serverTick,ox:0,oy:1.62,oz:0,dx:0,dy:(y-1.62)/d,dz:10/d}));
      return b.hp;
    });
  });
  assert.equal(new Set(health[0]).size,3);
  for (const hp of health) assert.deepEqual(hp,health[0]);
  for (const id of [20,21,63,255]) {
    profile.change({look:id});
    assert.equal(profile.data.look,0);
    assert.equal(mergeProfile(null,{operatorId:id}),null);
    assert.equal(mergeProfile({operatorId:id},{}).operatorId,0);
    assert.equal(cleanMember({look:id}).look,19);
    assert.equal(wire.decodePacket(wire.encodePacket({...hello,operatorId:id})),null);
  }
  profile.dispose();
});

test("no pedestrians are allocated in TDM or other small modes, even after a BR or Resurgence match", () => {
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),world=mapWorld("neorebirth");
  let allocated=0;
  scene.addEventListener("childadded",({child})=>{if(/^walker/.test(child.name)) allocated++;});
  const theatre=createTheatre({stage:{scene,camera},world});
  assert.equal(theatre.civilians,null);
  for(const mode of ["tdm","br","domination","resurgence","hardpoint","ffa","training"]){
    const previous=theatre.civilians, before=allocated;
    const match=createMatch({world,mode,size:2});
    theatre.attach(match);
    theatre.configure({graphics:"high",motion:true});
    if (mode==="br" || mode==="resurgence") {
      assert.ok(theatre.civilians.walkers.length);
      assert.equal(allocated,before+3);
    } else {
      assert.equal(theatre.civilians,null,mode);
      assert.equal(allocated,before,mode);
      assert.ok(!scene.getObjectByName("walker0"));
      if (previous) {
        assert.equal(previous.walkers.length,0);
        assert.ok(previous.batches.every(m=>m.parent===null));
      }
    }
  }
  theatre.dispose();
});
