import {test} from "node:test";
import assert from "node:assert/strict";
import {mapWorld} from "../src/games/blockzero/maps/registry.js";
import {createMatch, BTN, TICK} from "../src/games/blockzero/sim.js";
import {createFleet, CHUTE, CREW} from "../src/games/blockzero/vehicles.js";
import {SKILLS} from "../src/games/blockzero/bots.js";
import {FpsRoom} from "../worker/fps-room.js";
import * as wire from "../worker/fps-protocol.js";

const neo=mapWorld("neorebirth"), [WIDE,DEEP]=neo.manifest.size;
const MAPS=["neorebirth","coastalmeridian","canyonoutpost","froststation","citadelruins"];
const idle={yaw:0,pitch:0,moveX:0,moveZ:0,buttons:0,slot:-1,streak:-1};
const repeat=(n,fn)=>{ for (let i=0;i<n;i++) fn(i); };
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const floor=(x,y,z)=>neo.collision.ground(x,y,z);
const put=(p,x,z,y=0)=>{
  y=floor(x,y+1,z); assert.ok(Number.isFinite(y),"no floor at "+x+" "+z);
  return Object.assign(p,{x,y,z,shield:0,wait:0,grounded:true,vx:0,vy:0,vz:0,air:0});
};
const AWAY=[-84,-1];   // the far bank, a hundred metres from every pad
const seeded=seed=>{ let s=seed*7919; return ()=>(s=(s*16807)%2147483647)/2147483647; };
const sane=v=>[v.x,v.y,v.z,v.yaw,v.speed,v.lift].every(Number.isFinite) && Math.abs(v.x)<=WIDE/2 && Math.abs(v.z)<=DEEP/2 && v.y>=-1 && v.y<=42.001;

/** Both simulations behind one face. `who` lists the players: h a person, b a bot, with the side 0 or 1. */
const sims={
  local(who,{mode="tdm",difficulty="standard"}={}) {
    const m=createMatch({world:neo,mode,difficulty,seed:3,roster:who.map(([kind,team],id)=>({id,team,bot:kind==="b",loadout:{primary:"bx14"}}))});
    const cmds={}; m.list.forEach(p=>{ if (!p.bot) cmds[p.id]={...idle}; p.shield=0; p.wait=0; });
    return {players:m.list,vehicles:m.vehicles,fleet:m.fleet,hz:120,bot:p=>p.bot,state:m,
      step(n=1) { repeat(n,()=>{ m.step(cmds); m.drain(); }); },
      hold(p,cmd) { Object.assign(cmds[p.id],idle,cmd); },
      press(p,vehicle) { cmds[p.id].vehicle=vehicle; m.step(cmds); m.drain(); cmds[p.id].vehicle=0; }};
  },
  room(who,{mode="tdm",difficulty="standard"}={}) {
    let ms=1e6;   // simulated, or the rate limit would drop a test that runs faster than life
    const room=new FpsRoom({map:"neorebirth",mode,now:()=>ms,targetPlayers:who.length,maxPlayers:mode==="resurgence"?100:12,rules:{difficulty},random:seeded(3)});
    const players=[], inputs=new Map(), sockets=new Map();
    for (const [kind,team] of who) {
      if (kind==="b") { players.push(null); continue; }
      const socket={send(){},close(){}};
      room.connect(socket); room.receive(socket,wire.encodePacket({type:wire.MSG_C2S_HELLO,name:"Pilot",primary:0,secondary:4,team:team+1}));
      const p=room.clients.get(socket).player; players.push(p); sockets.set(p,{socket,seq:0}); inputs.set(p,{...idle});
    }
    // Keep as many bots as asked for, on the side asked for.
    const bots=room.players.filter(p=>p.isBot);
    who.forEach(([kind,team],i)=>{ if (kind==="b") { players[i]=bots.pop(); players[i].team=team+1; } });
    for (const p of [...room.players]) if (!players.includes(p)) room.players.splice(room.players.indexOf(p),1);
    room.targetPlayers=room.players.length;
    for (const p of players) p.shield=0;
    const send=p=>{ const s=sockets.get(p); room.receive(s.socket,wire.encodePacket({type:wire.MSG_C2S_INPUT,seq:++s.seq,weaponSlot:0,...inputs.get(p)})); };
    const step=(n=1)=>repeat(n,()=>{ for (const p of inputs.keys()) send(p); ms+=1000/30; room.tick(); });
    return {players,vehicles:room.vehicles,fleet:room.fleet,hz:30,bot:p=>p.isBot,state:room,step,
      hold(p,cmd) { Object.assign(inputs.get(p),idle,cmd); },
      press(p,vehicle) { inputs.get(p).vehicle=vehicle; step(); inputs.get(p).vehicle=0; }};
  },
};
const board=(s,p,v,seat=0)=>{ put(p,v.x,v.z,v.y); assert.ok(s.fleet.request(p,1)); if (p.seat!==seat) assert.ok(s.fleet.request(p,3+seat)); };
const wreck=(...list)=>{ for (const v of list) { v.hp=0; v.wait=1e9; } };

for (const [name,make] of Object.entries(sims)) {
  // Human priority ----------------------------------------------------------
  test(name+": a friendly bot gives the wheel to a person and rides along",()=>{
    const s=make([["h",0],["b",0]]), [me,bot]=s.players, [v]=s.vehicles;
    board(s,bot,v); assert.equal(v.seats[0],bot.id);
    put(me,v.x+3,v.z); s.press(me,1);
    assert.ok(me.ride===v && me.seat===0,"straight into the driver's seat"); assert.equal(v.seats[0],me.id);
    assert.ok(bot.ride===v && bot.seat>=1 && bot.seat<=3); assert.equal(v.seats[bot.seat],bot.id);
    assert.deepEqual([...v.seats].filter(id=>id!==null).sort(),[me.id,bot.id].sort(),"nobody sits twice");
    s.step(s.hz); assert.ok(me.seat===0 && bot.ride===v,"and it does not take the wheel back");
  });
  test(name+": with every seat taken the bot steps out beside the vehicle",()=>{
    const s=make([["h",0],["b",0],["b",0],["b",0],["b",0]]), [me,...bots]=s.players, [v]=s.vehicles;
    bots.forEach((b,i)=>{ put(b,v.x,v.z); assert.ok(s.fleet.request(b,1)); assert.equal(b.seat,i); });
    put(me,v.x+3,v.z); assert.ok(s.fleet.nearby(me)===v,"a full vehicle is still offered"); s.press(me,1);
    assert.equal(v.seats[0],me.id); assert.equal(me.seat,0);
    const [out]=bots; assert.equal(out.ride,null); assert.equal(out.seat,-1); assert.ok(out.hp>0);
    assert.ok(gap(out,v)>v.r && gap(out,v)<v.r+3,"clear of the hull, "+gap(out,v)); assert.ok(Math.abs(out.y-v.y)<1);
    assert.deepEqual(v.seats.slice(1),bots.slice(1).map(b=>b.id),"the gunners stay");
    s.step(s.hz*2); assert.ok(!v.seats.includes(out.id),"no scramble back in");
  });
  test(name+": neither an enemy bot nor a friendly person is ever evicted",()=>{
    const s=make([["h",0],["b",1],["h",0],["b",0]]), [me,foe,mate,bot]=s.players, [rover,heli]=s.vehicles;
    board(s,foe,rover); put(me,rover.x+3,rover.z);
    assert.ok(!s.fleet.nearby(me)); assert.equal(s.fleet.request(me,1),false); assert.equal(s.fleet.request(me,3),false);
    assert.ok(rover.seats[0]===foe.id && foe.ride===rover && !me.ride);
    board(s,mate,heli); put(me,heli.x+3,heli.z,heli.y); assert.ok(s.fleet.request(me,1));
    assert.ok(mate.seat===0 && me.seat===1,"people share as before");
    assert.equal(s.fleet.request(me,3),false); assert.equal(mate.seat,0);
    put(bot,heli.x-3,heli.z,heli.y); assert.ok(s.fleet.request(bot,1)); assert.equal(bot.seat,2,"a bot asks for nobody's seat");
    assert.equal(s.fleet.request(bot,3),false);
  });

  // Friendly gunners --------------------------------------------------------
  const gunner=(air)=>{
    const s=make([["h",0],["b",0],["b",1]],{difficulty:"expert"}), [me,bot,foe]=s.players, v=s.vehicles[air?1:0];
    wreck(...s.vehicles.filter(q=>q!==v));
    board(s,me,v); put(foe,...AWAY);
    if (air) {
      Object.assign(v,{x:-3,z:41,yaw:0,grounded:false}); v.y=floor(-3,1,41)+2.5;
      s.hold(me,{}); s.fleet.drive(v,idle,1/s.hz);
    }
    put(bot,v.x+6,v.z);
    let n=0; while (bot.ride!==v && n++<s.hz*6) { put(foe,...AWAY); foe.hp=100; s.step(); }
    assert.ok(bot.ride===v && bot.seat>0,"boards as a gunner"); assert.equal(me.seat,0);
    assert.ok(n<s.hz*5,"within "+(n/s.hz).toFixed(1)+" s");
    return {s,me,bot,foe,v};
  };
  for (const air of [false,true]) test(name+": a nearby bot mans the gun of a friendly "+(air?"low hovering helicopter":"Rover")+" and opens fire",()=>{
    const {s,me,bot,foe,v}=gunner(air);
    // A target in plain view, whichever way that is.
    let spot=null;
    for (let a=0;a<24 && !spot;a++) {
      const x=v.x+Math.cos(a*Math.PI/12)*14, z=v.z+Math.sin(a*Math.PI/12)*14, y=floor(x,2,z);
      if (y>=0 && y<1 && !neo.collision.blocked(x,y,z,.4,1.8,.05) && neo.collision.clear(bot.x,bot.y+1.6,bot.z,x,y+1.2,z)) spot=[x,z];
    }
    assert.ok(spot,"open ground around the vehicle");
    let hurt=0; const mags=new Set();
    for (let n=0;n<s.hz*6;n++) {
      put(foe,...spot); hurt+=100-foe.hp; foe.hp=100; me.hp=bot.hp=100;
      if (s.bot(foe) && name==="local") foe.next=9; else foe.nextShot=1e9;
      s.step(); mags.add(name==="local"?bot.guns[bot.gun].mag:bot.mag);
      assert.ok(bot.ride===v,"stays on the gun"); assert.ok(Number.isFinite(bot.yaw+bot.pitch));
    }
    assert.ok(mags.size>8,"rounds fired: "+mags.size); assert.ok(hurt>50,"damage done: "+hurt);
  });
  test(name+": bots join friends only, close by, and not in the middle of a fight",()=>{
    const cases=[
      ["an enemy vehicle",[["h",1],["b",0]],6,null],
      ["a vehicle out of reach",[["h",0],["b",0]],CREW.board+4,null],
      ["an enemy a few metres off",[["h",0],["b",0],["b",1]],6,5],
    ];
    for (const [why,who,dx,foe] of cases) {
      const s=make(who), [me,bot,enemy]=s.players, [v]=s.vehicles; wreck(...s.vehicles.slice(1)); board(s,me,v);
      put(bot,v.x+dx,v.z); if (enemy) put(enemy,v.x+dx+foe,v.z);
      s.fleet.crew(bot,null,1,1/s.hz,enemy??null,null);
      assert.ok(!bot.hail && !bot.ride,why);
    }
  });
  test(name+": when the driver leaves on the ground the crew follows, in the air it bails out under the chute",()=>{
    const {s,me,bot,v}=gunner(true);
    v.y=floor(v.x,1,v.z)+22; s.fleet.drive(v,idle,1/s.hz);
    s.press(me,1); assert.ok(!me.ride && me.chute,"the pilot jumped");
    let n=0; while (bot.ride && n++<s.hz) { bot.hp=100; s.step(); }
    assert.ok(!bot.ride && n<s.hz*.6,"right behind, after "+n+" ticks"); assert.ok(bot.chute);
    const rover=gunner(false); rover.s.press(rover.me,1); assert.ok(!rover.me.ride);
    repeat(rover.s.hz,()=>{ put(rover.foe,...AWAY); rover.s.step(); }); assert.ok(!rover.bot.ride,"out with the squad leader");
  });

  // Driving -----------------------------------------------------------------
  /** Hands the bot one fixed objective and lets it work its vehicle until it gets out. */
  function trip(s,p,to,{ring=null,wits=.6,limit=60,every=()=>{}}={}) {
    const v=p.ride; let n=0;
    while (p.ride && n++<limit*s.hz) {
      s.fleet.crew(p,to,wits,1/s.hz,null,ring);
      if (p.ride) s.fleet.drive(v,v.ai,1/s.hz);
      s.fleet.tick(1/s.hz); every(v,n); assert.ok(sane(v),JSON.stringify([v.x,v.y,v.z]));
    }
    return n/s.hz;
  }
  test(name+": a bot takes the Rover to a distant objective and gets out next to it",()=>{
    const s=make([["b",0],["b",1]]), [bot]=s.players, [v]=s.vehicles, to={x:36,y:1.6,z:17}, from=gap(v,to);
    assert.ok(from>CREW.far); board(s,bot,v); let top=0;
    const t=trip(s,bot,to,{every:v=>{ top=Math.max(top,Math.abs(v.speed)); }});
    assert.ok(!bot.ride && gap(bot,to)<CREW.near+1,"left "+gap(bot,to).toFixed(1)+" m short after "+t+" s"); assert.ok(t<25,t+" s");
    assert.ok(top>12,"at speed "+top); assert.ok(Math.abs(v.speed)<6,"stopped first"); assert.ok(bot.hp>0 && !bot.chute);
  });
  test(name+": in Resurgence it drives out of the gas and stops well inside the circle",()=>{
    const s=make([["b",0],["b",1]]), [bot]=s.players, [v]=s.vehicles, ring={x:36,y:0,z:17,radius:40};
    board(s,bot,v); assert.ok(gap(v,ring)>ring.radius); trip(s,bot,ring,{ring});
    assert.ok(!bot.ride && gap(bot,ring)<ring.radius*.6,"ends "+gap(bot,ring));
  });
  test(name+": walled in, it backs off, counter-steers and finally walks",()=>{
    const s=make([["b",0],["b",1]]), [bot]=s.players, [v]=s.vehicles; board(s,bot,v);
    // An invisible hand holds the vehicle in place, whatever the driver tries.
    const x=v.x,z=v.z, seen=[];
    const t=trip(s,bot,{x:36,y:1.6,z:17},{limit:20,every:v=>{ Object.assign(v,{x,z,speed:0}); if (v.ai.back>0 && v.ai.moveZ<0) seen.push(v.ai.moveX); }});
    assert.ok(seen.includes(1) || seen.includes(-1),"reversed on opposite lock"); assert.equal(v.ai.tries,2,"tried twice");
    assert.ok(!bot.ride && t>2.8 && t<9,"gave up after "+t+" s"); assert.ok(bot.footUntil>0,"and stays on foot");
  });
  test(name+": one side never drives more than its share, and leaves one for a person",()=>{
    const who=Array.from({length:4},()=>["b",0]), s=make(who), far={x:-85,y:0,z:-55};
    s.players.forEach((p,i)=>{ const v=s.vehicles[i]; if (v) put(p,v.x+5,v.z,v.y); else put(p,...AWAY); });
    const driving=()=>s.vehicles.filter(v=>v.seats[0]!==null).length;
    const ask=s=>repeat(3,()=>s.players.forEach((p,i)=>{ const v=s.vehicles[i]; if (!v || p.ride || !s.bot(p)) return; put(p,v.x+(v.air?4:3.6),v.z,v.y); p.askIn=p.footUntil=0; s.fleet.crew(p,far,1,1/s.hz,null,null); }));
    ask(s); assert.equal(driving(),2,"two of three vehicles");
    const h=make([["b",0],["b",0],["b",0],["h",0]]); put(h.players[3],...AWAY);
    ask(h); assert.equal(h.vehicles.filter(v=>v.seats[0]!==null).length,2);
    assert.ok(h.vehicles.some(v=>v.seats[0]===null),"one stays free");
    const last=make([["b",0],["b",0],["h",0]]); wreck(last.vehicles[2]); put(last.players[2],...AWAY);
    ask(last); assert.equal(last.vehicles.filter(v=>v.hp && v.seats[0]!==null).length,1);
  });
  test(name+": bots left alone in a match find, drive and leave vehicles by themselves",()=>{
    const s=make(Array.from({length:10},(_,i)=>["b",i&1])); let trips=0, moved=0; const was=new Map();
    for (let n=0;n<s.hz*150;n++) {
      s.step(); const count=[0,0];
      for (const v of s.vehicles) {
        assert.ok(sane(v)); const id=v.seats[0], o=was.get(v);
        if (id!==null) count[s.players.find(p=>p.id===id).team%2]++;
        if (id!==null && o?.id!==id) was.set(v,{id,x:v.x,z:v.z}); else if (id===null && o) { trips++; moved=Math.max(moved,gap(v,o)); was.delete(v); }
      }
      assert.ok(count[0]<=2 && count[1]<=2);
      if (s.state.ended || s.state.finished) break;
    }
    assert.ok(trips>0,"no trips"); assert.ok(moved>20,"longest trip "+moved);
  });

  // Flying ------------------------------------------------------------------
  test(name+": a bot climbs to cruise height, stays in bounds and sets the helicopter down",()=>{
    const s=make([["b",0],["b",1]]), [bot]=s.players, v=s.vehicles[1], to={x:-60,y:0,z:10}; board(s,bot,v);
    let top=0, high=0;
    trip(s,bot,to,{every:(v,n)=>{ top=Math.max(top,v.y); if (v.y>18) high++; }});
    assert.ok(top>=18 && top<=42,"cruised at "+top); assert.ok(high>s.hz,"for a while");
    assert.ok(!bot.ride && bot.hp>0 && gap(v,to)<30,"landed "+gap(v,to)); assert.equal(v.hp,v.maxHp);
    assert.ok(!bot.chute && bot.y-floor(bot.x,bot.y+.5,bot.z)<CHUTE.height,"stepped out low");
  });
  test(name+": below a quarter of its armour the crew bails out and glides down unharmed",()=>{
    const s=make([["b",0],["b",0],["b",1]]), [pilot,mate,foe]=s.players, v=s.vehicles[1]; wreck(s.vehicles[0],s.vehicles[2]);
    board(s,pilot,v); board(s,mate,v,1); put(foe,...AWAY);
    Object.assign(v,{x:-3,z:41,yaw:0,grounded:false}); v.y=floor(-3,1,41)+26; s.fleet.drive(v,idle,1/s.hz);
    v.hp=Math.ceil(v.maxHp*CREW.critical); s.fleet.crew(pilot,{x:-60,y:0,z:10},1,1/s.hz,null,null); assert.ok(pilot.ride,"a quarter is still enough");
    v.hp=v.maxHp*CREW.critical-1; const crew=[pilot,mate], from=pilot.y;
    let n=0; for (const p of crew) p.hp=100;
    while (crew.some(p=>p.ride) && n++<s.hz*.2) s.step();
    for (const p of crew) assert.ok(!p.ride && p.chute,"out at once under a chute");
    s.fleet.damage(v,foe,v.hp); assert.equal(v.hp,0,"the wreck goes up behind them");
    for (const p of crew) assert.equal(p.hp,100,"clear of the blast");
    let open=0, worst=0, down=0;
    for (n=0;n<s.hz*12 && down<2;n++) {
      put(foe,...AWAY); const was=crew.map(p=>p.y); s.step(); down=0;
      crew.forEach((p,i)=>{
        assert.ok(p.hp>0,"alive");
        if (p.grounded) { down++; return; }
        worst=Math.max(worst,(was[i]-p.y)*s.hz); if (p.y-floor(p.x,p.y,p.z)>CHUTE.height+.5) { open++; assert.ok(p.chute,"never cut early"); }
      });
    }
    assert.equal(down,2,"both landed"); assert.ok(open>s.hz*3); assert.ok(worst<=CHUTE.fall+.01,"fell at "+worst); assert.ok(from>20);
    for (const p of crew) assert.equal(p.hp,100,"no fall damage");
  });
}

// Every map ------------------------------------------------------------------
for (const id of MAPS) test(id+": bot drivers arrive, on the ground and in the air, whichever way they are sent",()=>{
  const world=mapWorld(id), m=createMatch({world,roster:[{id:0,team:0,bot:true}]}), [p]=m.list, [w,d]=world.manifest.size, random=seeded(11);
  let done=0, all=0;
  for (const air of [false,true]) for (let k=0;k<16;k++) {
    const fleet=createFleet(id,()=>world.collision,[p],{size:world.manifest.size}), v=fleet.list[+air]; fleet.survey(world.nav.nodes);
    const points=world.manifest.hardpoints.map(h=>({x:h.p[0],y:h.p[1],z:h.p[2]})), to=points[Math.floor(random()*points.length)];
    if (gap(to,v)<CREW.far) continue;
    Object.assign(p,{x:v.x,y:v.y,z:v.z,hp:100,ride:null,seat:-1}); fleet.request(p,1); all++;
    let n=0; for (;p.ride && n<30*60;n++) {
      fleet.crew(p,to,k%2,1/30,null,null); if (p.ride) fleet.drive(v,v.ai,1/30); fleet.tick(1/30);
      assert.ok(Math.abs(v.x)<=w/2 && Math.abs(v.z)<=d/2 && v.y<=42 && Number.isFinite(v.x+v.y+v.z),"in bounds");
    }
    assert.ok(!p.ride,"never drives for ever"); if (v.ai.end && gap(p,v.ai.end)<CREW.near) done++;
  }
  assert.ok(all>8); assert.ok(done>=all*.85,done+" of "+all+" arrived");
});
test("difficulty decides how sharply a gunner aims, and beginners hardly ever fly",()=>{
  const order=["beginner","standard","expert","brutal"].map(id=>SKILLS[id]);
  for (let i=1;i<4;i++) assert.ok(order[i].error<order[i-1].error && order[i].react<order[i-1].react);
  const s=sims.local(Array.from({length:24},()=>["b",0])), v=s.vehicles[1], far={x:-60,y:0,z:10}; wreck(s.vehicles[0],s.vehicles[2]);
  const pilots=wits=>s.players.filter(p=>{ put(p,v.x-4,v.z,v.y); p.askIn=p.footUntil=0; s.fleet.crew(p,far,wits,TICK,null,null); const on=!!p.ride; if (on) s.fleet.detach(p); return on; }).length;
  const green=pilots(order[0].wits), pro=pilots(1);
  assert.ok(pro===24 && green<=3 && green>0,green+" beginners and "+pro+" experts");
});

// Cost ----------------------------------------------------------------------
for (const n of [40,100]) test(n+" player Resurgence with bot crews stays below 0.35 ms a tick",t=>{
  let sum=0, ticks=0, driven=0, gunners=0;
  for (let seed=1;seed<=3;seed++) {
    const room=new FpsRoom({map:"neorebirth",mode:"resurgence",targetPlayers:n,maxPlayers:n,random:seeded(seed)});
    assert.equal(room.players.length,n); let last=performance.now();
    for (let k=0;k<1800 && !room.ended;k++) {
      room.tick(); ticks++;
      if (room.vehicles.some(v=>v.seats[0]!==null)) driven++;
      for (const v of room.vehicles) { if (v.seats[1]!==null || v.seats[2]!==null || v.seats[3]!==null) gunners++; if (!sane(v)) assert.fail("vehicle left the world"); }
    }
    sum+=performance.now()-last;
    for (const p of room.players) assert.ok(Number.isFinite(p.x+p.y+p.z+p.yaw+p.pitch+p.hp));
  }
  t.diagnostic(`${n} players: ${(sum/ticks).toFixed(4)} ms/tick over ${ticks} ticks, ${driven} with a bot at the wheel, ${gunners} gunner vehicle-ticks`);
  assert.ok(driven>0,"bots did use the vehicles"); assert.ok(sum/ticks<.35,sum/ticks+" ms");
});
