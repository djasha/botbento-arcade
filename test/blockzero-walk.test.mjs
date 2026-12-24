import test from "node:test";
import assert from "node:assert/strict";
import { arenas } from "../src/games/blockzero/maps/catalog.js";
import { mapWorld } from "../src/games/blockzero/maps/registry.js";
import { createMatch, STAND, TICK } from "../src/games/blockzero/sim.js";
import { FpsRoom, maps, movePlayer } from "../worker/fps-room.js";
import { LiveRoom } from "../worker/fps-live.js";
import { createPredictor } from "../src/games/blockzero/net.js";

for (const id of arenas) {
  const world=mapWorld(id), {manifest,collision}=world;
  function clear(p,info) {
    assert.ok(Math.abs(p.x)<manifest.size[0]/2-.36 && Math.abs(p.z)<manifest.size[1]/2-.36,info);
    assert.ok(!collision.blocked(p.x,p.y,p.z,.36,STAND,.001),info);
    assert.ok(Math.abs(p.y-collision.ground(p.x,p.y,p.z))<.001,info);
  }
  test(id+" every spawn is clear, supported and walkable in both simulations",()=>{
    const room=new FpsRoom({map:id,targetPlayers:2});
    room.players.length=1;
    const player=room.players[0];
    for (const [team,key] of ["ffa","alpha","bravo"].entries()) {
      assert.deepEqual(maps[id].teams[team],manifest.spawns[key]);
      for (const s of manifest.spawns[key]) {
        const info=id+" "+key+" "+s;
        const spawns={alpha:[s],bravo:[s],ffa:[s]};
        const match=createMatch({world:{...world,manifest:{...manifest,spawns}},size:1,mode:team?"tdm":"ffa"});
        room.map.teams=[[s],[s],[s]];
        player.team=team;
        for (const [moveX,moveZ] of [[0,1],[-1,0],[1,0]]) {
          const p=match.list[0];
          match.spawn(p); room.spawn(player);
          for (const body of [p,player]) {
            assert.deepEqual([body.x,body.y,body.z],s.slice(0,3),info);
            clear(body,info);
          }
          const cmd={moveX,moveZ,yaw:p.yaw,pitch:0,buttons:0,slot:-1,streak:-1};
          const sn=Math.sin(player.yaw),cs=Math.cos(player.yaw);
          const input={moveX:cs*moveX-sn*moveZ,moveZ:-sn*moveX-cs*moveZ};
          for (let i=0;i<5;i++) {
            const x=p.x,z=p.z,sx=player.x,sz=player.z;
            for(let j=0;j<4;j++)match.step({[p.id]:cmd});
            movePlayer(player,input,room.map);
            assert.ok(Math.hypot(p.x-x,p.z-z)>.02,"sim "+info);
            assert.ok(Math.hypot(player.x-sx,player.z-sz)>.12,"room "+info);
          }
        }
      }
    }
    for(const mode of ["tdm","ffa"]) {
      const live=new LiveRoom({map:id,mode,targetPlayers:24});
      for(const p of live.match.list) clear(p,"live "+[p.x,p.y,p.z]);
      const full=new FpsRoom({map:id,mode,targetPlayers:24});
      for(const p of full.players) clear(p,"overflow "+[p.x,p.y,p.z]);
    }
  });

  test(id+" battle royale drops clear the roofline and land on walkable ground",()=>{
    const room=new FpsRoom({map:id,mode:"br",targetPlayers:100});
    for(const p of room.players) {
      const {x,z}=p;
      for(let i=0;i<50;i++)movePlayer(p,{},room.map);
      clear(p,"drop "+[x,z]);
      assert.ok(p.grounded && p.x===x && p.z===z && p.y===0);
    }
  });

  // Night maps use individual treads, covered by the stair replay tests.
  const ramps=manifest.colliders.filter(c=>c[7]===1);
  if(!ramps.length) continue;
  test(id+" continuous ramp ascent and prediction replay match the Worker",()=>{
    for(const [x,y,z,w,h,,angle] of ramps) {
      const dx=Math.cos(angle), dz=-Math.sin(angle);
      const p={x:x-dx*(w+.1),z:z-dz*(w+.1),y:y-h,grounded:true,vy:0};
      const local={...p}, predictor=createPredictor(maps[id]), history=[];
      const sim={...p,height:STAND,vx:dx*5.6,vz:dz*5.6};
      for(let seq=1;seq<=Math.ceil((2*w+.2)*30/5.6);seq++) {
        const input={moveX:dx,moveZ:dz,seq,buttons:0};
        const before=p.y;
        movePlayer(p,input,maps[id]);
        for(let i=0;i<4;i++){sim.vy-=17*TICK;collision.move(sim,TICK);}
        assert.ok(p.y>=before-.001 && p.y-before<.35,[x,z,seq,before,p.y]);
        predictor.predict(local,input);
        history.push({...p});
        if(seq>2)predictor.reconcile(local,seq-2,history[seq-3]);
        for (const k of ["x","y","z"])assert.ok(Math.abs(p[k]-local[k])<.0001);
      }
      for (const body of [sim,p])assert.ok(Math.abs(body.y-y-h)<.05,[x,z,body.y,y+h]);
    }
  });
}

test("elevated rooftop movement stays inside even above low perimeter walls",()=>{
  for (const id of ["skydeck","spiredistrict","canyonoutpost","coastalmeridian","neonquay","chromehelix"]) {
    const {collision,manifest}=mapWorld(id);
    for(const sign of [-1,1]) {
      const p={x:sign*(manifest.size[0]/2-.5),z:0,y:10,grounded:false,vy:0};
      const sim={...p,vx:sign*5,vz:0,height:STAND};
      for(let i=0;i<75;i++) {
        movePlayer(p,{moveX:sign},maps[id]);
        sim.vy-=17/30;collision.move(sim,1/30);
        for(const body of [sim,p])assert.ok(Math.abs(body.x)<=manifest.size[0]/2-.36 && body.y>=0);
      }
    }
  }
});
