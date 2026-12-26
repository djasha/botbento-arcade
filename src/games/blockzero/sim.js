// Deterministic match simulation. One 1/120 s tick moves every combatant, fires
// weapons, resolves hits and runs the mode rules. Shared by live play, replays,
// bots and tests. No DOM, no Three.js, no wall clock, seeded randomness only.
import { createFleet, bail, stow, drop, CHUTE } from "./vehicles.js";
import { BURST, flyRound, round } from "./ballistics.js";
import { COYOTE, BUFFER, SLIDE_TIME, SLIDE_COOLDOWN, slideDrag, steerAir } from "./movement.js";
import { rayCapsule, raySphere } from "./collision.js";
import { WEAPONS, WEAPON_ORDER, EXPLOSIVE, FRAG, MELEE, blastAt, wireId, WALK, SPRINT, tune, damageAt, spreadOf, kick, cleanLoadout, PRIMARIES, SECONDARIES } from "./weapons.js";
import { createBattle, squadOf, landing, WIPE_XP } from "./battle.js";
import { isBattle, matchTerms, inSpawn, primaryAllowed, slotAllowed, resurgenceMaps } from "./rules.js";
import { createBrain, SKILLS } from "./bots.js";

export const TICK = 1 / 120;
// How long after its crew bailed out a hull still counts as enemy-held, and how far apart two bodies may be
// drawn when a room confirms a blade kill: both run on for a round trip.
const CREW_SECONDS = 6, BLADE_LAG = 2;
export const BTN = { fire: 1, ads: 2, jump: 4, sprint: 8, crouch: 16, reload: 32, frag: 64, melee: 128 };
export const MODES = {
  tdm: { id: "tdm", name: "Team Deathmatch", short: "TDM", note: "6v6. First to 75 eliminations.", teams: true, size: 12, seconds: 600, goal: 75 },
  ffa: { id: "ffa", name: "Free-for-All", short: "FFA", note: "8 players. First to 30.", teams: false, size: 8, seconds: 480, goal: 30 },
  hardpoint: { id: "hardpoint", name: "Hardpoint", short: "HP", note: "6v6. Hold the moving zone to 200.", teams: true, size: 12, seconds: 480, goal: 200 },
  br: { id: "br", name: "Battle Royale", short: "BR", note: "One life. Last squad standing.", teams: true, size: 50, seconds: 600, goal: 1 },
  resurgence: { id: "resurgence", name: "Resurgence BR", short: "Resurgence", note: "Stay alive to bring your squad back.", teams: true, size: 48, seconds: 240, goal: 1 },
};
export const ZONE_SECONDS = 45;
/** Seconds of practice on the ground before a battle drops in. */
export const WARMUP = 6;
export const STREAKS = [
  { id: "uav", name: "UAV Sweep", need: 3, seconds: 20 }, { id: "overclock", name: "Overclock", need: 5, seconds: 12 }, { id: "orbital", name: "Orbital Strike", need: 7 },
];
const ORBITAL = { radius: 5.6, inner: 2.8, damage: 190, edge: 34.2 };
export const STAND = 1.82, CROUCH = 1.22, SLIDE = 1.02, GRAVITY = 17, JUMP = 5.7;
export const eyeOf = h => h - 0.17;
const NAMES = ["Vex", "Kira", "Nova", "Apex", "Rex", "Echo", "Talon", "Jade", "Drift", "Yuki", "Ember", "Jet", "Onyx", "Sora", "Flint"];
// Bots bring the whole arsenal; the order spreads classes over both teams.
const LOADS = [["bx14", "holo", "foregrip"], ["koi9", "holo", "laser"], ["longbow", "scope", "none"], ["sunbird", "iron", "foregrip"], ["breach12", "iron", "none"], ["heron", "reflex", "none"], ["tern", "holo", "angled"], ["wasp", "holo", "none"], ["osprey", "reflex", "foregrip"], ["nightjar", "iron", "angled"], ["scout", "scope", "none"], ["gale12", "iron", "none"], ["bx14", "reflex", "angled"], ["koi9", "iron", "none"], ["sunbird", "holo", "none"]];
const TAU = Math.PI * 2;
export const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
/** Stance changes start fast and ease into place. */
const settle = (from, to, dt) => { const d = to - from; return Math.abs(d) < 0.003 ? to : from + clamp(d * 15, -6.4, 5) * dt; };
export function random(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// The grav-chute drop from the sky, shared by the simulation, the directory room
// and its client prediction. Metres and seconds. `height` and `spread` are the
// first drop, `redeploy` and `band` the ones above a living squadmate. Everybody
// flares below `flare`, so nobody hits the ground from a dive.
export const SKY = { height:58, spread:20, redeploy:46, band:10, shield:4.5, speed:14, steer:10, fall:13, dive:27, flare:12, brake:95, enter:20 };
/** Is a dive on after this tick? A press starts it up high or opens the chute again. */
export const diving = (dive,h,press) => h>SKY.flare && (press ? !dive && h>SKY.flare+5 : !!dive);
/** The fall speed allowed at height h. Slows down in good time, but never with a jerk. */
export function skyFall(vy,h,dive,dt) {
  const low=Math.max(0,Math.min(1,h/SKY.flare)), cap=dive?SKY.dive:6+(SKY.fall-6)*low;
  return vy<-cap?Math.min(-cap,vy+SKY.brake*dt):vy;
}
const openSky=new WeakMap();
/** Walkable spots with nothing above them, thinned out on large maps. */
export function skySites(nodes,col) {
  let sites=openSky.get(nodes);
  if (sites) return sites;
  sites=[];
  for (let i=0,n=Math.ceil(nodes.length/1500);i<nodes.length;i+=n) {
    const {x,y,z}=nodes[i];
    if (col.inside(x,z,1) && col.ceiling(x,y+.02,z,.9)===Infinity) sites.push(nodes[i]);
  }
  openSky.set(nodes,sites);
  return sites;
}
function closestSite(sites,x,z,ring,step=1) {
  let best=null, low=Infinity;
  const safe=ring?Math.max(0,ring.radius-1)**2:Infinity;
  for (let i=0;i<sites.length;i+=step) {
    const n=sites[i], d=(n.x-x)**2+(n.z-z)**2;
    if (d<low && (safe===Infinity || distance2(n,ring)<=safe)) { best=n; low=d; }
  }
  return best;
}
/** Where a squad falls: evenly over the map, everybody of it side by side. */
export function squadDrop(sites,[width,depth],k,squads,member,size,col) {
  const a=k*2.399963, r=.35+.52*Math.sqrt((k+.5)/squads);
  const site=closestSite(sites,Math.cos(a)*r*width/2,Math.sin(a)*r*depth/2,null,Math.ceil(sites.length/1500));
  if (!site) return null;
  const off=(member-(size-1)/2)*2.4;
  // Side by side, turned until nobody is over a roof or the edge of the map.
  let x=site.x+off*.15, z=site.z;
  for (let i=0;i<8;i++) {
    const b=a+(i+1>>1)*(i%2?1:-1)*Math.PI/5, tx=site.x-Math.sin(b)*off, tz=site.z+Math.cos(b)*off;
    if (!col.inside(tx,tz,1) || col.ceiling(tx,site.y+.02,tz,.9)<Infinity || col.ground(tx,site.y+1,tz,.4,-9)<site.y-6) continue;
    x=tx; z=tz; break;
  }
  return {x,y:site.y+SKY.height+k%5*SKY.spread/4,z,site};
}
/** High above a living squadmate, over open ground inside the ring. */
export function airRedeploy(sites,ring,mate,id) {
  const site=closestSite(sites,mate.x,mate.z,ring);
  return site && {x:site.x+Math.cos(id*2.4)*.45,y:Math.max(mate.y,site.y)+SKY.redeploy+id%3*SKY.band/2,z:site.z+Math.sin(id*2.4)*.45,site};
}

// Five storm rings: [share of the match, share of that spent holding, size at the end].
// Resurgence locks when the fourth begins; the fifth closes for good. A classic
// battle has more time to loot and then ends in two quick circles.
const STORM=[[.25,.35,.7],[.25,.45,.46],[.25,.4,.26],[.13,.4,.11],[.12,0,0]];
const CLASSIC=[[.25,.4,.7],[.29,.45,.46],[.3,.4,.26],[.09,.4,.11],[.07,0,0]];
/** Gas damage a second in each ring. */
export const GAS=[3,6,10,16,24];
/** Larger maps take longer to cross, so their storm takes longer too. */
export const stormSeconds=(seconds,width,depth)=>Math.round(seconds*clamp(Math.hypot(width,depth)/380,1,2));
/** Shapes the shared ring for `elapsed` ticks of `total`. Without an argument it repeats the last one. */
export function createStorm(ring,total,hz,full=ring.radius) {
  const rings=ring.active?STORM:CLASSIC;
  let now=0;
  return function storm(elapsed=now) {
    now=elapsed;
    const at=elapsed/total;
    let i=0, start=0, from=1;
    while (i<4 && at>=start+rings[i][0]) { start+=rings[i][0]; from=rings[i++][2]; }
    const [share,hold,to]=rings[i], k=(at-start)/share;
    ring.phase=i+1;
    ring.left=Math.max(0,Math.ceil((start+share)*total/hz-elapsed/hz-1e-6));
    ring.hold=Math.max(0,Math.ceil((start+share*hold)*total/hz-elapsed/hz-1e-6));
    ring.closing=!ring.hold && at<1;
    // Even a holding edge creeps by three percent, so nobody camps right on it.
    const held=from*(1-.03*(hold?Math.min(1,k/hold):0));
    ring.radius=at>=1?0:Math.max(.5,full*(held+(to-held)*clamp((k-hold)/(1-hold),0,1)));
  };
}
/** What the gas takes in one second. At full collapse nobody but the last one stands. */
export const gasDamage=(ring,hp)=>ring.radius?GAS[ring.phase-1]:hp;

// Both clocks use the same landing tests and deadlines. A drop's age starts
// over at unlock, so the lid and the six-second field bench survive a resume.
// Bit 7 of the input's interaction byte is independent of the six seat actions.
export const SUPPLY = { height:55, speed:9.5, range:3.2, boost:8, field:6, cut:6, xp:150, action:0x80>>2 };
const distance2 = (a,b) => (a.x-b.x)**2+(a.z-b.z)**2;
export function supplyInReach(p,d,col) {
  return p?.hp>0 && !p.away && !p.ride && !(p.mantle>0) &&
    distance2(p,d)+(p.y-d.groundY)**2<=SUPPLY.range**2 &&
    !col.raycast(p.x,p.y+1,p.z,d.x-p.x,d.groundY-p.y-.3,d.z-p.z,1,true,true,true);
}
export function createSupplies(map,nodes,collision,fleet,battle,hz,rng,notify) {
  if (!battle || !resurgenceMaps.includes(map)) return null;
  const {ring}=battle, drops=[], pool=Array.from({length:3},()=>({}));
  let wave=0, serial=0;
  function site(col) {
    // Stay clear of the closing edge through touchdown. Only accept flat,
    // reachable ground with room for the whole pod, including glass and clips.
    const safe=(ring.radius*.86-2)**2, start=Math.floor(rng()*nodes.length);
    outer: for (let i=0;i<nodes.length;i++) {
      const n=nodes[(start+i)%nodes.length], {x,y,z}=n;
      if (distance2(n,ring)>safe || !col.inside(x,z,2)) continue;
      for (let j=0;j<drops.length;j++) if (distance2(n,drops[j])<18**2) continue outer;
      if (col.blocked(x,y,z,1.5,2,.01) || col.ceiling(x,y+.01,z,1.45)!==Infinity ||
          col.raycast(x,y+.02,z,0,1,0,64,true,true,true) || fleet.occupied(x,y,z,null,2.2)) continue;
      for (let j=0;j<4;j++) {
        const h=col.ground(x+(j&1 ? .95 : -.95),y,z+(j&2 ? .72 : -.72),.03,.1,false);
        if (Math.abs(h-y)>.03) continue outer;
      }
      return n;
    }
  }
  function tick(t,elapsed=t) {
    for (let i=drops.length-1;i>=0;i--) {
      const d=drops[i];
      d.age=(t-d.since)/hz;
      if (d.state==="claimed" ? d.age>=SUPPLY.boost : distance2(d,ring)>ring.radius**2) {
        drops[i]=drops[drops.length-1]; drops.pop(); pool.push(d);
      } else if (d.state==="falling") {
        d.y=d.groundY+Math.max(0,SUPPLY.height-d.age*SUPPLY.speed);
        if (d.y===d.groundY) { d.state="ready"; notify("supplyLanded",d); }
      }
    }
    if (wave>=2 || elapsed<22*hz || wave && ring.phase<2) return;
    wave++;
    const col=collision();
    if (!col) return;
    for (let i=0;i<2 && pool.length;i++) {
      const n=site(col);
      if (!n) break;
      const d=pool.pop();
      d.id=++serial; d.x=n.x; d.groundY=n.y; d.z=n.z; d.y=n.y+SUPPLY.height;
      d.state="falling"; d.since=t; d.age=0; d.owner=null;
      drops.push(d);
      notify("supplyInbound",d);
    }
  }
  function claim(p,t) {
    if (!drops.length) return false;
    const d=nearSupply(p,drops,collision());
    if (!d) return false;
    d.state="claimed"; d.owner=p.id; d.age=0; d.since=t;
    p.fieldDrop=d; p.fieldUntil=t+SUPPLY.field*hz;
    battle.reduce(p,SUPPLY.cut,t);
    notify("supplyClaimed",d);
    return true;
  }
  return {drops,tick,claim};
}
function nearSupply(p,drops,col) {
  for (let i=0;i<drops.length;i++) {
    const d=drops[i];
    if (d.state==="ready" && supplyInReach(p,d,col)) return d;
  }
}

/**
 * Body physics of one combatant: walk, sprint, crouch, slide, jump, vault, climb
 * and stairs. Matches, the server and client prediction all use this one.
 * p: see createBody(). command: { moveX, moveZ, yaw, buttons } as in step().
 */
export function createMover({ collision: col, manifest }, { emit = () => {}, fall = () => {}, climbs = true } = {}) {
  const angles = [0, .3, -.3];
  const ease = x => { const t=clamp(x,0,1); return t*t*t*(10+t*(6*t-15)); };
  /** Pulls a combatant up: rise along the wall, then over the edge. */
  function climb(p, dx, dz, low) {
    if (!climbs) return false;
    // A little higher than the arms strictly reach, and not only dead ahead.
    let g = null;
    for (const a of angles) {
      const c = Math.cos(a), s = Math.sin(a), x = dx*c - dz*s, z = dz*c + dx*s;
      g = col.ledge(p.x, p.y, p.z, x, z, low, 2.3);
      if (g && g.y <= (manifest.climb ?? 5)) { dx = x; dz = z; break; }
      g = null;
    }
    if (!g) return false;
    p.grab = { x: p.x, y: p.y, z: p.z, tx: g.x, ty: g.y, tz: g.z, dx, dz, room: g.room };
    p.mantle = p.mantleFor = 0.16 + 0.15 * Math.max(0.3, g.y - p.y); p.slide = 0; p.vx = p.vz = p.vy = 0; p.grounded = false; p.sprint = 0;
    emit("mantle", { id: p.id, seconds: p.mantle, height: g.y - p.y, x: g.x, y: g.y, z: g.z }); return true;
  }
  function pull(p, dt) {
    const g = p.grab;
    p.mantle = Math.max(0, p.mantle - dt);
    const k = 1 - p.mantle / p.mantleFor;
    // Zero acceleration at both ends of the pull. Reach the sill before
    // transferring weight forward, and ease the stance down with the lift.
    const rise = ease(k/.76), over = ease((k-.34)/.66);
    p.y = g.y + (g.ty - g.y) * rise; p.x = g.x + (g.tx - g.x) * over; p.z = g.z + (g.tz - g.z) * over;
    p.height = settle(p.height, Math.min(STAND-(STAND-CROUCH)*rise, g.room - 0.02), dt); p.crouch = true; p.ads = 0; p.speed = 0; p.landed = 0;
    if (p.mantle > 0) return;
    const exit = g.ty - g.y < 1.35 ? 4.1 : 2.6;
    p.vx = g.dx * exit; p.vz = g.dz * exit; p.y = g.ty; p.height = Math.min(p.height, g.room - 0.02); p.grounded = col.ground(p.x, p.y, p.z, 0.24, 0.05) > p.y - 0.05;
  }
  function move(p, cmd, dt) {
    if (p.mantle > 0) { p.down = p.hop = true; pull(p, dt); return; }
    let mx = clamp(cmd.moveX || 0, -1, 1), mz = clamp(cmd.moveZ || 0, -1, 1); const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    const b = cmd.buttons, s = p.guns[p.gun].stats, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), fx = -sn, fz = -cs, rx = cs, rz = -sn, down = Boolean(b & BTN.crouch), pressed = down && !p.down;
    p.down = down;
    const busy = p.firing > 0 || p.throwing > 0 || p.melee > 0, wantAds = b & BTN.ads && !p.knife && !p.reloading && p.throwing <= 0 && p.melee <= 0 && p.swap <= 0;
    const wantSprint = !p.ride && b & BTN.sprint && mz > 0.35 && !wantAds && !busy && !(b & BTN.fire) && !p.crouch;
    p.sprint = clamp(p.sprint + (wantSprint ? dt / 0.16 : -dt / Math.max(0.05, s.sprintOut * (b & BTN.fire ? 0.6 : 1))), 0, 1);
    // The gun comes up while the sprint winds down, so aiming never waits for it.
    if (!wantSprint && p.sprint > 0 && b & BTN.fire) p.wait = Math.max(p.wait, p.sprint * s.sprintOut * 0.45);
    p.ads = clamp(p.ads + (wantAds ? dt / s.ads * (1 - p.sprint * 0.55) : -dt / (s.ads * 0.75)), 0, 1);
    if (p.ride) return;
    if (p.networkMotion) {
      const grounded=p.grounded, vy=p.vy, sliding=p.slide;
      p.networkMotion(p,dt);
      // The predictor flies the chute. Falling faster than it allows means it was cut.
      if (p.sky) { p.sky=!p.grounded; p.chute=p.sky && p.vy>-SKY.fall-1.5; }
      else if (p.eject) { if (p.grounded || p.vy < -CHUTE.fall - .3) stow(p); else bail(p,col); }
      if (grounded && !p.grounded && p.vy>0) emit("jump",{id:p.id});
      if (!grounded && p.grounded && vy < -1.5) emit("land",{id:p.id,force:-vy});
      if (!sliding && p.slide) emit("slide",{id:p.id});
      if (sliding && !p.slide) emit("slideEnd",{id:p.id});
      stride(p,p.speed*dt,l);
      return;
    }
    const open = p.chute && p.eject;   // before this tick: the press that leaves the vehicle never cuts it
    const height = p.sky ? drop(p,col) : 0;
    if (p.sky) {
      // Jump or Crouch dives and opens the chute again. Near the ground it is always open.
      p.dive = diving(p.dive, height, !p.bot && (pressed || b & BTN.jump && !p.hop)); p.chute = !p.dive; p.leap = 0;
    } else bail(p,col);
    p.slideWait = Math.max(0, p.slideWait - dt);
    // Crouch at speed to slide. Pressed in the air, it slides on touchdown.
    p.glide = pressed ? 0.28 : Math.max(0, p.glide - dt);
    if (p.glide > 0 && down && p.speed > WALK * 1.06 && p.grounded && p.slideWait <= 0 && l > 0.4) {
      p.glide = 0; p.slide = SLIDE_TIME; p.slideWait = SLIDE_COOLDOWN; const k = Math.max(10.55, Math.min(11.25, p.speed + 2.8)) / Math.max(1, Math.hypot(p.vx, p.vz)); p.vx *= k; p.vz *= k; emit("slide", { id: p.id });
    }
    const boost = (p.overclock > 0 ? 1.16 : 1) * s.move;
    if (p.slide > 0) {
      p.slide -= dt;
      // A second press gets up at once and runs on with what speed is left.
      if (pressed && p.slide < SLIDE_TIME - 0.12) {
        const k = Math.min(1, SPRINT / Math.max(1, Math.hypot(p.vx, p.vz)));
        p.vx *= k; p.vz *= k; p.slide = p.glide = 0; p.slideWait = Math.min(p.slideWait, 0.45); p.upright = true;
        if (mz > 0.35) p.sprint = 1;
      }
      // A strong initial glide, then increasing drag. Steering turns the velocity
      // without adding energy when the player turns the camera.
      const phase = 1 - p.slide / SLIDE_TIME, k = slideDrag(phase,dt);
      const angle = mx * (.74 + .47 * phase) * dt, cos = Math.cos(angle), sin = Math.sin(angle);
      const x = p.vx*cos - p.vz*sin;
      p.vz = (p.vz*cos + p.vx*sin)*k; p.vx = x*k;
      if (!p.grounded && p.slide < 0.5 || p.bumped || Math.hypot(p.vx, p.vz) < 2.4) p.slide = 0;
      if (p.slide <= 0) { p.slide = 0; emit("slideEnd", { id: p.id }); }
    }
    p.upright = p.upright && down;   // the press that ended the slide does not crouch as well
    const low = down && !p.upright || p.slide > 0; let stance = p.slide > 0 ? SLIDE : low ? CROUCH : STAND;
    if (stance > p.height) { const roof = col.ceiling(p.x, p.y + 0.5, p.z, 0.35); stance = Math.min(stance, Math.max(p.height, roof - p.y - 0.02)); }
    p.crouch = low || stance < STAND - 0.2;
    p.height = settle(p.height, stance, dt);
    if (p.slide <= 0) {
      const top = p.sky ? p.dive ? SKY.steer : SKY.speed : p.chute ? CHUTE.speed : (p.crouch ? 2.9 : WALK + (SPRINT - WALK) * p.sprint) * (1 + (s.adsMove - 1) * p.ads) * boost * (mz < -0.2 ? 0.86 : 1);
      const tx = (fx * mz + rx * mx) * top, tz = (fz * mz + rz * mx) * top, reversing = tx*p.vx + tz*p.vz < 0;
      if (!p.grounded) steerAir(p,tx,tz,dt,!p.chute && !p.sky && p.slideWait>0);
      else {
        const rate = (reversing ? 103 : l > .05 ? 74 : 66)*dt;
        const dx=tx-p.vx, dz=tz-p.vz, d=Math.hypot(dx,dz);
        if (d<=rate) { p.vx=tx; p.vz=tz; }
        else { p.vx+=dx/d*rate; p.vz+=dz/d*rate; }
      }
    }
    // Jump at an obstacle to vault or climb it; in the air, pushing on grabs the edge.
    // A jump pressed just before landing or just after an edge still counts.
    p.air = p.grounded ? 0 : p.air + dt; p.leap = b & BTN.jump && !p.hop ? BUFFER : Math.max(0, p.leap - dt);
    const hop = p.leap > 0 && !open, stands = p.grounded || p.air < COYOTE && p.vy <= 0;
    if (!p.slide && !p.sky && (hop && stands || !p.grounded && p.vy < 3.4 && mz > 0.3 && b & BTN.jump)) {
      const along = Math.hypot(rx * mx + fx * mz, rz * mx + fz * mz);
      const ux = along > 0.2 ? (rx * mx + fx * mz) / along : fx, uz = along > 0.2 ? (rz * mx + fz * mz) / along : fz;
      if (p.throwing <= 0 && p.melee <= 0 && climb(p, ux, uz, p.grounded ? 0.6 : 0.34)) { p.hop = true; p.leap = 0; stow(p); return; }
    }
    // A fresh Jump or Crouch cuts the chute for a fast drop, with the usual price for landing hard.
    if (open && !p.sky && !p.bot && (pressed || b & BTN.jump && !p.hop)) { stow(p); p.leap = 0; }
    if (hop && stands && (p.slide>0 || p.height>CROUCH-.1)) {
      if (p.slide > 0) { emit("slideEnd", { id: p.id }); p.slideWait = Math.min(p.slideWait, 0.7); if (mz > 0.35) p.sprint = 1; }
      p.vy = JUMP; p.grounded = false; p.slide = 0; p.leap = 0; p.air = COYOTE; emit("jump", { id: p.id }); }
    p.hop = Boolean(b & BTN.jump);
    p.vy -= GRAVITY * dt;
    if (p.sky) p.vy=skyFall(p.vy,height,p.dive,dt);
    else if (p.eject) p.vy=Math.max(p.chute?-CHUTE.fall:-8,p.vy);
    const ox = p.x, oz = p.z; col.move(p, dt);
    const soft = p.sky;   // the chute takes the landing
    if (p.grounded) { stow(p); p.sky = p.dive = false; }
    const gone = Math.hypot(p.x - ox, p.z - oz); p.speed = gone / dt;
    if (p.landed > 1.5) { emit("land", { id: p.id, force: p.landed }); if (p.landed > 11 && !soft) fall(p, Math.round((p.landed - 11) * 12)); }
    stride(p,gone,l);
    if (p.y < -12) fall(p, 999);
  }
  function stride(p,gone,l) {
    if (p.grounded && p.slide <= 0) {
      p.step += gone; const stride = p.sprint > 0.5 ? 2.35 : p.crouch ? 1.5 : 1.85;
      if (p.step > stride) { p.step = 0; emit("step", { id: p.id, loud: l < .48 ? .09 : p.crouch || p.ads > 0.6 ? 0.25 : p.sprint > 0.5 ? 1 : 0.6, x: p.x, y: p.y, z: p.z }); }
    }
  }
  return move;
}
// Read +0 from a double slot once. Starting fractional fields with that
// value lets V8 keep their representation when the first shot, slide or
// landing would otherwise migrate the entire roster from integers.
const F0 = new Float64Array(1)[0];
/** The state createMover() works on. `guns` supplies speed and aim times. */
export const createBody = () => ({
  x: F0, y: F0, z: F0, vx: F0, vy: F0, vz: F0, yaw: F0, pitch: F0, grounded: true, landed: F0, bumped: false, height: STAND, crouch: false, slide: F0, slideWait: F0, ads: F0, sprint: F0, speed: F0, step: F0,
  gun: 0, wait: F0, swap: F0, firing: F0, throwing: F0, melee: F0, reloading: false, overclock: F0, mantle: F0, mantleFor: F0, grab: null, air: F0, leap: F0, glide: F0, down: false, hop: false, upright: false, eject: false, chute: false, sky: false, dive: false,
});

export function createMatch({ world, mode = "tdm", seed = 1, difficulty = "standard", rules: custom, squadSize, capacity, size, seconds, goal, player = {}, roster, swapSides = false, passive = false, online = false, first = 0, warmup } = {}) {
  const rules = MODES[mode] ?? MODES.tdm, { collision: col, nav, manifest } = world, rng = random(seed), terms = matchTerms(custom,mode,{...rules}), skill = SKILLS[custom?.difficulty ?? difficulty] ?? SKILLS.standard;
  const br=isBattle(mode);
  if (br && [1,2,3,4].includes(squadSize)) terms.squadSize=squadSize;
  if (br && seconds===undefined && terms.minutes===undefined) terms.seconds=stormSeconds(terms.seconds,...manifest.size);
  // Somebody at the controls warms up and then drops from the sky. Scripted
  // and headless matches begin on the ground unless they ask for it.
  if (warmup===undefined && player.loadout && !player.bot && !roster) warmup=WARMUP;
  const drops=br && !online && warmup>=0;
  const seats=br ? new Map() : null;
  const list = [], events = [], frags = [], strikes = [], mannequins = manifest.mannequins.map(([x, y, z, yaw]) => ({ x, y, z, yaw: yaw * Math.PI / 180, head: true, hit: 0 }));
  const state = {
    mode: rules.id, rules, terms, br, squadSize: terms.squadSize, tick: 0, time: 0, seconds: seconds ?? (!br && terms.minutes===0?Infinity:terms.seconds), goal: goal ?? terms.goal, score: [0, 0], finished: false, winner: -1,
    zone: 0, zoneLeft: ZONE_SECONDS, owner: -1, contested: false, sides: [0, 0], first: false, list, events, frags, strikes, mannequins, passive, damageTaken: 0, warmup: 0,
  };
  const emit = (type, data) => { if (events.length < 512) events.push({ type, ...data }); };

  // Who sat in which hull, and when last. A wreck empties its seats before it explodes, and a crew that
  // bailed out moments ago still makes it a fight.
  function muster() {
    for (const p of list) if (p.ride) { p.rode=p.ride; p.rodeAt=state.time; }
  }
  const crewed = (v,p) => !!p && list.some(q=>q.rode===v && state.time-q.rodeAt<=CREW_SECONDS && enemies(p,q));
  const fleet=state.fleet=createFleet(manifest.id,()=>col,list,{
    solo:!rules.teams, friendly:terms.friendlyFire, size:manifest.size, cap:br?1:2,
    hit:passive?null:(v,p,damage)=>{ muster(); emit("armor",{id:p.id,damage,how:"vehicle"}); },
    explode(v,p) {
      emit("explode",{x:v.x,y:v.y+1,z:v.z,owner:p.id,kind:"vehicle",crewed:crewed(v,p)});
      blast(p.id,v.x,v.y+1,v.z,ORBITAL,"vehicle");
    },
  });
  state.vehicles=fleet.list;
  const battle = br && !online && createBattle(mode,list,terms.squadSize,state.seconds,1/TICK,Math.hypot(...manifest.size)/2,{
    local:true, spawn, gas:(p,hp)=>hurt(p,p,gasDamage(state.ring,hp),"gas"),
    cut:(p,seconds)=>emit("redeployCut",{id:p.id,seconds}),
    disable:()=>emit("resurgenceDisabled",{}),
    wipe(killer,victim) {
      emit("squadWipe",{id:killer.id,team:killer.team,target:victim.team,points:WIPE_XP});
      for (const p of list) if (p.team===killer.team) award(p,WIPE_XP,"Squad wipe");
    },
  });
  if (battle) state.ring=battle.ring;
  const storm=battle && createStorm(battle.ring,state.seconds/TICK,1/TICK), pads=drops?fleet.list.map(v=>({...v,ai:{...v.ai},seats:[...v.seats]})):null;
  let dropTick=0;
  if (battle) storm();
  const supplies=createSupplies(manifest.id,nav.nodes,()=>col,fleet,battle,1/TICK,random(seed^0x51d),supplyEvent);
  state.drops=supplies?.drops??[];
  if (supplies) state.ring.drops=state.drops;
  function supplyEvent(type,d) {
    emit(type,{drop:d.id,id:d.owner??undefined,x:d.x,y:d.y,z:d.z,squad:state.ring.active && state.squadSize>1});
  }
  function nearDrop(p) {
    if (p?.alive && !state.finished) return nearSupply(p,state.drops,col);
  }
  function fieldTime(p) {
    return p?.alive && state.tick<p.fieldUntil && supplyInReach(p,p.fieldDrop,col) ? (p.fieldUntil-state.tick)*TICK : 0;
  }
  function refill(p) {
    cancelReload(p);
    for (const g of p.guns) { g.mag=g.stats.mag; g.reserve=g.stats.reserve; }
  }
  function claimSupply(p) {
    if (state.finished || !p?.alive || !supplies?.claim(p,state.tick)) return false;
    p.hp=terms.health; p.frags=FRAG.count;
    p.overclock=Math.max(p.overclock,SUPPLY.boost);
    p.shield=SUPPLY.boost;
    refill(p);
    award(p,SUPPLY.xp,"Supply drop");
    return true;
  }
  // Directory snapshots carry the entire field even when distant operators
  // are culled. Interpolate height only. Touchdown and ownership are authoritative.
  const emptyDrops=[];
  function syncDrops() {
    const next=state.ring?.drops??emptyDrops, old=state.drops;
    if (next!==old) {
      for (let i=0;i<next.length;i++) {
        const d=next[i];
        let prev;
        for (let j=0;j<old.length;j++) if (old[j].id===d.id) { prev=old[j]; break; }
        if (d.state==="claimed") {
          const p=byId(d.owner);
          if (p?.alive && !p.remote && state.ring.fieldId===d.id) {
            // A resumed snapshot can contain a previously opened pod.
            // Preserve shots already fired and restore just the timers.
            if (prev?.state!==d.state && d.age<.5) {
              refill(p);
              emit("score",{id:p.id,points:SUPPLY.xp,reason:"Supply drop"});
            }
            p.frags=state.ring.grenades;
            p.overclock=SUPPLY.boost-d.age;
            p.shield=state.ring.shield?SUPPLY.boost-d.age:0;
            p.fieldDrop=d; p.fieldUntil=state.tick+Math.round((SUPPLY.field-d.age)/TICK);
          }
          if (prev?.state!==d.state && d.age<.5) supplyEvent("supplyClaimed",d);
        } else if (prev?.state===d.state) continue;
        else if (d.state==="falling") supplyEvent("supplyInbound",d);
        else if (prev) supplyEvent("supplyLanded",d);
      }
      state.drops=next;
    } else for (const d of next) {
      d.age+=TICK;
      if (d.state==="falling") d.y=Math.max(d.groundY,d.y-SUPPLY.speed*TICK);
    }
  }
  // Combatants -----------------------------------------------------------
  function arm(p, loadout) {
    p.loadout = cleanLoadout(loadout);
    if (!primaryAllowed(terms.weapons,wireId(p.loadout.primary))) p.loadout.primary=terms.weapons==="snipers"?"longbow":"koi9";
    p.guns = [p.loadout.primary, p.loadout.secondary].map(id => {
      const stats = tune(id, p.loadout.builds[id]); return { id, stats, mag: stats.mag, reserve: stats.reserve };
    });
  }
  function equip(p,loadout) {
    if (!p.alive || !inSpawn(p,state.time-p.spawned) && !fieldTime(p)) { p.nextLoadout=cleanLoadout(loadout); return false; }
    arm(p,loadout); p.nextLoadout=null; p.gun=+(terms.weapons==="pistols"); p.knife=terms.weapons==="knives";
    p.swap=p.burst=0; cancelReload(p); return true;
  }
  const clouds=[];
  state.obscured=(p,q)=>{
    for (let i=0;i<clouds.length;i++) {
      const c=clouds[i], x=q.x-p.x,z=q.z-p.z,t=clamp(((c.x-p.x)*x+(c.z-p.z)*z)/(x*x+z*z||1),0,1);
      if ((p.x+t*x-c.x)**2+(p.y+1+t*(q.y-p.y)-c.y)**2+(p.z+t*z-c.z)**2<16) return true;
    }
    return false;
  };
  function combatant(id, o) {
    const p = {
      ...createBody(), id, name: o.name, team: battle ? squadOf(list.length,terms.squadSize) : rules.teams ? o.team : id, bot: o.bot, hp: F0, redeployAt: F0, eliminated: false, alive: false, respawn: F0, shield: F0, dropShield: F0, cut: false, hurt: 99, hurtFrom: null, kills: 0, deaths: 0, assists: 0, heads: 0, streak: 0, best: 0, score: 0, shots: 0, hits: 0,
      next: F0, reload: F0, reloadFor: F0, shells: 0, burst: 0, trigger: false, shot: 0, idle: 9, bloom: F0, kp: F0, ky: F0, frags: FRAG.count, cook: false, stab: false,
      uav: F0, waiting: false, react: F0, warned: F0, rival: -1, banked: [0, 0, 0], ping: F0, noise: F0, held: F0, ledger: new Map(), brain: null, killer: null,
      // Reserve spawn and crew fields together. Adding them one at a time
      // during the first ticks pushes these large records into dictionary mode.
      loadout: undefined, guns: undefined, fieldDrop: undefined, fieldUntil: undefined, maxHp: undefined,
      spawned: undefined, spawnX: undefined, spawnY: undefined, spawnZ: undefined, engaged: undefined, knife: undefined, queuedSlot: undefined,
      askIn: undefined, asks: undefined, hail: undefined, ride: undefined, seat: undefined, alone: undefined,
      rode: undefined, rodeAt: undefined, bound: undefined, footUntil: undefined,
    };
    arm(p, o.loadout); seats?.set(id,p); list.push(p); return p;
  }
  const count = battle ? clamp(Math.trunc(capacity??size??(terms.botCount==="auto"?rules.size:terms.botCount+1)),40,100) : clamp(capacity??((custom?.difficulty??difficulty)==="off"?1:terms.botCount==="auto"?size??rules.size:terms.botCount+1), 1, 24), base = Math.floor(rng() * NAMES.length);
  if (roster) roster.slice(0,100).forEach((r, i) => combatant(r.id ?? i, { bot: true, team: i % 2, name: "Bento-" + NAMES[i % NAMES.length], ...r }));
  else for (let i = 0; i < count; i++) {
    const human = i === 0 && !player.bot, [g, optic, under] = LOADS[(i + base * 4) % LOADS.length];
    combatant(first + i, { name: i === 0 ? player.name || "You" : "Bento-" + NAMES[(base + i) % NAMES.length]+(i>=NAMES.length?i:""), team: (i + Number(swapSides)) % 2, bot: !human,
      loadout: i === 0 && player.loadout ? player.loadout : { primary: g, secondary: SECONDARIES[(i + base) % SECONDARIES.length], builds: { [g]: { optic, underbarrel: under } } } });
  }
  for (const p of list) if (p.bot) p.brain = createBrain(p, state, world, skill, rng);
  if (!online) fleet.survey(nav.nodes);

  const enemies = (a, b) => a !== b && a.team !== b.team;
  // Spawning. Every candidate is scored on who can see it, who is close, what is
  // about to explode there, where people just died and which allies are near.
  const pools = { alpha: manifest.spawns.alpha, bravo: manifest.spawns.bravo, ffa: manifest.spawns.ffa }, heat = [], used = new Map();
  function danger(s, p) {
    let v = 0; const [x, y, z] = s;
    if (fleet.occupied(x,y,z)) return 1e6;
    for (const e of list) {
      if (!e.alive || e === p) continue;
      const dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz);
      if (!enemies(p, e)) { if (d < 1.3) v += 80; else if (d < 14 && e.hurt > 4) v -= 5; continue; }
      if (d < 9) v += (9 - d) * 9; else if (d < 22) v += (22 - d) * 0.8;
      if (d > 48) continue;
      const facing = d < 0.5 ? 1 : (-Math.sin(e.yaw) * dx - Math.cos(e.yaw) * dz) / d, open = col.clear(x, y + 1.6, z, e.x, e.y + eyeOf(e.height), e.z) || col.clear(x, y + 0.9, z, e.x, e.y + eyeOf(e.height), e.z);
      if (open) v += (facing > 0.5 ? 70 : 34) * (1.25 - d / 60);
    }
    for (const f of frags) if (Math.hypot(f.x - x, f.y - y, f.z - z) < FRAG.radius + 1) v += 60;
    for (const f of strikes) if (Math.hypot(f.x - x, f.z - z) < 8) v += 90;
    for (const h of heat) { const age = state.time - h.t, d = Math.hypot(h.x - x, h.z - z); if (age < 9 && d < 10 && (h.team === p.team || !rules.teams)) v += (10 - d) * (1 - age / 9) * 2.4; }
    const last = used.get(s); if (last != null && state.time - last < 5) v += 26 * (1 - (state.time - last) / 5);
    if (rules.id === "hardpoint" && manifest.hardpoints.length) { const h = manifest.hardpoints[state.zone], d = Math.hypot(h.p[0] - x, h.p[2] - z); v += d < h.r + 5 ? 45 : d * 0.25; }
    return v;
  }
  function spawnPoint(p) {
    const best = points => { let pick = points[0], low = Infinity; for (const s of points) { const v = danger(s, p) + rng() * 5; if (v < low) { low = v; pick = s; } } return { pick, low }; };
    if (!rules.teams) return best(pools.ffa).pick;
    // Teams keep their side until it is overrun; then both sides swap together,
    // but only when the far side is really safer, and at most every 12 seconds.
    const side = t => state.sides[t] ? 1 - t : t, home = best(side(p.team) ? pools.bravo : pools.alpha);
    if (home.low < 58 || state.time - (state.flipped ?? -99) < 12) return home.pick;
    const away = best(side(p.team) ? pools.alpha : pools.bravo);
    if (away.low > home.low - 30) return home.pick;
    state.sides = state.sides.map(v => 1 - v); state.flipped = state.time; emit("flip", {}); return away.pick;
  }
  /** Spawns look down the most open way that leads into the map, never at a wall. */
  const views = new Map();
  function facing(s) {
    let yaw = views.get(s); if (yaw !== undefined) return yaw; const [[x0, , z0], [x1, , z1]] = manifest.bounds, center = Math.atan2(s[0] - (x0 + x1) / 2, s[2] - (z0 + z1) / 2), N = 32, open = [];
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, h = col.raycast(s[0], s[1] + 1.5, s[2], -Math.sin(a), 0, -Math.cos(a), 16); open.push(h ? h.t : 16); }
    let best = -1; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, v = (open[i] * 2 + open[(i + 1) % N] + open[(i + N - 1) % N]) * (.65 + .35 * Math.cos(a - center)); if (v > best) { best = v; yaw = wrap(a); } }
    views.set(s, yaw); return yaw;
  }
  function spawn(p,anchor,sky=false) {
    let s, high=null;
    // The battle's own clock ran just before this. Its plain ring is not ours.
    if (battle) storm();
    if (battle && (anchor || sky)) {
      const sites=skySites(nav.nodes,col);
      high=anchor?airRedeploy(sites,state.ring,anchor,p.id):
        squadDrop(sites,manifest.size,p.team-1,Math.ceil(list.length/terms.squadSize),(p.id-first)%terms.squadSize,terms.squadSize,col);
    }
    if (high) { s=[high.x,high.y,high.z]; p.bound=high.site; }
    else if (battle) {
      // A dispersed, deterministic starting point per squad. Subsequent
      // drops search the reachable navmesh around a living teammate.
      // The large nav grids are sorted by X. A fixed stride of 137 put
      // every Neo squad on the west bank, far outside vehicle search range.
      const nodes=nav.nodes, stride=mode==="resurgence" && fleet.list.length ? Math.floor(nodes.length*.618034) : 137;
      const lead=anchor??nodes[(p.team*stride+base)%nodes.length];
      const n=landing(nodes,list,state.ring,lead,null,fleet)??lead;
      s=[n.x,n.y,n.z];
    } else {
      s=online && br ? pools.ffa[0] : spawnPoint(p);
      used.set(s,state.time);
    }
    fleet.detach(p); stow(p);
    p.sky=p.chute=p.eject=!!high; p.dive=p.cut=p.upright=false; p.dropShield=high?SKY.shield:0;
    p.fieldDrop=null; p.fieldUntil=0;
    if (p.nextLoadout) { arm(p,p.nextLoadout); p.nextLoadout=null; }
    Object.assign(p, { x: s[0], y: s[1], z: s[2], yaw: br ? Math.atan2(s[0],s[2]) : facing(s), redeployAt:0, eliminated:false, pitch: 0, vx: 0, vy: 0, vz: 0, grounded: true, height: STAND, crouch: false, slide: 0, slideWait: 0, ads: 0, sprint: 0, hp: terms.health, maxHp: terms.health, alive: true, spawned:state.time, spawnX:s[0], spawnY:s[1], spawnZ:s[2], engaged:false, knife:terms.weapons==="knives", stab:false, queuedSlot:-1, respawn: 0, shield: 2, hurt: 99,
      gun: +(terms.weapons==="pistols"), next: 0, swap: 0, wait: 0.15, reload: 0, reloading: false, burst: 0, trigger: true, shot: 0, idle: 9, bloom: 0, kp: 0, ky: 0, frags: FRAG.count, throwing: 0, cook: false, melee: 0, overclock: 0, mantle: 0, react: 0, air: 0, leap: 0, glide: 0, down: false, hop: false, speed: 0, bumped: false, noise: 0, killer: null, firing: 0,
      held: 0, shells: 0, reloadFor: 0, step: 0, grab: null });
    // Keys still held from before are no wish to dive.
    if (high) Object.assign(p,{grounded:false,vy:-SKY.fall,shield:SKY.shield,hop:true,down:true});
    for (const g of p.guns) { g.mag = g.stats.mag; g.reserve = g.stats.reserve; }
    p.ledger.clear(); p.brain?.reset(); emit("spawn", { id: p.id });
  }
  /** Whoever attacks gives up what protected the drop. */
  function expose(p) { if (p.dropShield > 0) p.dropShield = p.shield = 0; }
  /** The warmup is over: everybody starts afresh, high above the map. */
  function deploy() {
    state.warmup=state.ring.warmup=0; dropTick=state.tick; state.first=false;
    frags.length=strikes.length=clouds.length=heat.length=0;
    for (const m of mannequins) m.head=true;
    for (const p of list) {
      fleet.detach(p);
      Object.assign(p,{kills:0,deaths:0,assists:0,heads:0,streak:0,best:0,score:0,shots:0,hits:0,uav:0,ping:0,rival:-1,banked:[0,0,0]});
    }
    fleet.list.forEach((v,i)=>Object.assign(v,pads[i],{ai:{...pads[i].ai},seats:[null,null,null,null]}));
    storm(0);
    emit("skydrop",{});
    for (const p of list) p.alive=false;
    for (const p of list) spawn(p,undefined,true);
    battle.count();
  }
  function award(p, points, reason) { if (state.warmup > 0) return; p.score += points; emit("score", { id: p.id, points, reason }); }

  // Damage ---------------------------------------------------------------
  function hurt(victim, attacker, amount, how, zone = "upper", at) {
    if (!victim.alive || victim.shield > 0 && attacker !== victim || state.finished) return;
    if (passive || br && victim!==attacker && !enemies(victim,attacker) || terms.headshots && zone!=="head" && how!=="gas" && !(how==="fall" && amount>=999)) return;
    if (victim.shield > 0 && victim.dropShield > 0 && how !== "fall") return;
    if (state.warmup > 0) {
      // Practice: it stings and it shows, but it neither kills nor counts.
      if (how === "fall" && amount >= 999) return spawn(victim);
      victim.hp = Math.max(1, victim.hp - amount); victim.hurt = 0;
      if (attacker !== victim) victim.brain?.alarm(attacker);
      emit("hit", { id: attacker.id, target: victim.id, damage: amount, zone, dead: false, how, x: at?.x ?? victim.x, y: at?.y ?? victim.y + 1.2, z: at?.z ?? victim.z, fx: attacker.x, fz: attacker.z });
      return;
    }
    victim.engaged=attacker.engaged=true;
    victim.hp -= amount; victim.hurt = 0;
    if (attacker !== victim) { victim.ledger.set(attacker.id, state.time); attacker.hits++; victim.brain?.alarm(attacker); }
    const dead = victim.hp <= 0;
    emit("hit", { id: attacker.id, target: victim.id, damage: amount, zone, dead, how, x: at?.x ?? victim.x, y: at?.y ?? victim.y + 1.2, z: at?.z ?? victim.z, fx: attacker.x, fz: attacker.z });
    if (!dead) return;
    fleet.detach(victim);
    victim.hp = 0; victim.alive = false; victim.deaths++; victim.respawn = custom?.respawn ?? 3.4; victim.streak = 0; victim.killer = attacker.id; victim.ads = 0; victim.slide = 0;
    heat.push({ x: victim.x, z: victim.z, t: state.time, team: victim.team }); if (heat.length > 16) heat.shift();
    const self = attacker === victim, head = zone === "head", revenge = attacker.rival === victim.id;
    if (!self && enemies(victim,attacker)) { attacker.kills++; attacker.streak++; attacker.best = Math.max(attacker.best, attacker.streak); victim.rival = attacker.id; if (revenge) attacker.rival = -1; }
    emit("kill", { id: attacker.id, target: victim.id, weapon: how, zone, head, self, revenge, streak: attacker.streak, far: Math.hypot(victim.x - attacker.x, victim.y - attacker.y, victim.z - attacker.z), air: !attacker.grounded || attacker.slide > 0,
      slide: attacker.slide>0, first: !self && !state.first, vx: victim.vx, vz: victim.vz, fx: attacker.x, fz: attacker.z });
    if (battle) battle.death(victim,attacker,state.tick);
    if (self || !enemies(victim,attacker)) return;
    if (battle) battle.reduce(attacker,4,state.tick);
    state.first = true;
    if (head) attacker.heads++;
    award(attacker, head ? 125 : 100, head ? "Headshot" : "Elimination");
    for (const [id, t] of victim.ledger) { const a = byId(id); if (a && a !== attacker && state.time - t < 8) { a.assists++; award(a, 40, "Assist"); if (battle) battle.reduce(a,2,state.tick); } }
    if (rules.id === "tdm") state.score[attacker.team]++;
    if (terms.abilities) STREAKS.forEach((s, i) => { if (attacker.streak === s.need) { attacker.banked[i]++; emit("streak", { id: attacker.id, streak: s.id, index: i }); } });
  }
  const byId = id => seats ? seats.get(id) : list[id]?.id === id ? list[id] : list.find(p => p.id === id);

  // Body: a head sphere, an upper-body capsule from hips to shoulders with the
  // arms, and a lower-body capsule. All three follow the stance.
  function bodyHit(p, ox, oy, oz, dx, dy, dz, max) {
    const reach = 1.5, px = p.x - ox, pz = p.z - oz, along = px * dx + pz * dz + (p.y + 0.9 - oy) * dy;
    if (along < -reach || along > max + reach) return null;
    const h = p.height, lean = p.slide > 0 ? -0.34 : 0, sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), bx = p.x - sn * lean, bz = p.z - cs * lean;
    let t = raySphere(ox, oy, oz, dx, dy, dz, bx - sn * 0.05, p.y + h - 0.15, bz - cs * 0.05, 0.145), zone = "head";
    if (t < 0) t = Infinity;
    const upper = rayCapsule(ox, oy, oz, dx, dy, dz, bx, p.y + h * 0.66, p.y + h * 0.76, bz, 0.245); if (upper >= 0 && upper < t) { t = upper; zone = "upper"; }
    const lower = rayCapsule(ox, oy, oz, dx, dy, dz, p.x, p.y + 0.18, p.y + h * 0.5, p.z, 0.19); if (lower >= 0 && lower < t) { t = lower; zone = "lower"; }
    if (t > max) return null;
    return { t, zone };
  }
  function trace(p, ox, oy, oz, dx, dy, dz, max = 160) {
    const wall = col.raycast(ox, oy, oz, dx, dy, dz, max), end = wall ? wall.t : max;
    const result = { t: end, wall: Boolean(wall), nx: wall?.nx ?? 0, ny: wall?.ny ?? 0, nz: wall?.nz ?? 0, mat: wall?.mat ?? 0, target: null, zone: null, mannequin: -1, ally: null };
    const hull=fleet.trace(p.ride,ox,oy,oz,dx,dy,dz,end,p.viewFrame);
    if (hull) Object.assign(result,{t:hull.t,wall:true,mat:2,nx:-dx,ny:-dy,nz:-dz,vehicle:hull.struck,zone:"upper"});
    let near = Infinity;
    for (const e of list) {
      if (!e.alive || e === p || e.ride) continue;
      // Rounds pass through teammates, but the teammate notices.
      if (!terms.friendlyFire && !enemies(p, e)) { const h = bodyHit(e, ox, oy, oz, dx, dy, dz, result.t); if (h && h.t < near) { near = h.t; result.ally = e; } continue; }
      const h = bodyHit(e, ox, oy, oz, dx, dy, dz, result.t);
      if (h && h.t < result.t) { result.t = h.t; result.target = e; result.vehicle=null; result.zone = h.zone; result.wall = false; result.mannequin = -1; }
    }
    for (let i = 0; i < mannequins.length; i++) {
      const m = mannequins[i]; if ((m.x - ox) ** 2 + (m.z - oz) ** 2 > (result.t + 1) ** 2) continue;
      const head = m.head ? raySphere(ox, oy, oz, dx, dy, dz, m.x, m.y + 1.66, m.z, 0.14) : -1, body = rayCapsule(ox, oy, oz, dx, dy, dz, m.x, m.y + 0.2, m.y + 1.4, m.z, 0.19);
      const t = head >= 0 && (body < 0 || head < body) ? head : body;
      if (t >= 0 && t < result.t) { result.t = t; result.target = null; result.wall = false; result.mannequin = i; result.zone = t === head ? "head" : "upper"; }
    }
    if (near > result.t) result.ally = null;
    return result;
  }
  /** No damage between teammates: they flinch, complain and step out of the way. */
  function friendly(p, e) {
    e.react = 0.7; e.brain?.nudge(p);
    if (state.time < e.warned) return;
    e.warned = state.time + 1.6; emit("friendly", { id: p.id, target: e.id });
  }
  function hitMannequin(p, i, zone, x, y, z) {
    const m = mannequins[i]; m.hit = state.time;
    if (zone === "head" && m.head) { m.head = false; award(p, 15, "Mannequin"); emit("mannequin", { index: i, id: p.id, x, y, z, fx: p.x, fz: p.z }); }
    else emit("mannequin", { index: i, id: p.id, x, y, z, body: true });
  }
  const aim = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
  function aimOf(p) {
    const pitch = clamp(p.pitch + p.kp, -1.5, 1.5), yaw = p.yaw + p.ky, c = Math.cos(pitch);
    aim.x = p.x; aim.y = p.y + eyeOf(p.height); aim.z = p.z; aim.dx = -Math.sin(yaw) * c; aim.dy = Math.sin(pitch); aim.dz = -Math.cos(yaw) * c;
    return aim;
  }
  // Shots resolve synchronously. Keep one slot per distinct pellet target,
  // in first-hit order. Only the tracer rays escape with the fire event.
  const impacts = [];
  function shoot(p, g) {
    p.engaged=true;
    const s = g.stats, a = aimOf(p), cone = spreadOf(s, { ads: p.ads, bloom: p.bloom, speed: p.slide > 0 ? 0 : p.speed, air: !p.grounded && p.air > 0.06, crouch: p.crouch }) * Math.PI / 180;
    const ox = a.x, oy = a.y, oz = a.z, fx = a.dx, fy = a.dy, fz = a.dz, rl = Math.hypot(fx, fz) || 1, rx = -fz / rl, rz = fx / rl, ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
    const rays = [];
    let hits = 0;
    p.shots++; p.shield = p.dropShield = 0;
    if (s.launcher) launch(p, g, a);
    // Online, server and shooter roll the same dice, so a tracer shows the real shot.
    const roll = p.driven || online ? random(p.id * 7919 + p.shots * 104729) : rng, back = state.rewind?.(p);
    for (let i = 0; i < (s.launcher ? 0 : s.pellets); i++) {
      const r = cone * Math.sqrt(roll()), q = roll() * TAU, u = Math.cos(q) * r, v = Math.sin(q) * r;
      let dx = fx + rx * u + ux * v, dy = fy + uy * v, dz = fz + rz * u + uz * v; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const h = trace(p, ox, oy, oz, dx, dy, dz), x = ox + dx * h.t, y = oy + dy * h.t, z = oz + dz * h.t;
      rays.push({ x, y, z, nx: h.nx, ny: h.ny, nz: h.nz, mat: h.mat, kind: h.target ? "body" : h.mannequin >= 0 ? "mannequin" : h.wall ? "wall" : "sky", dx, dy, dz });
      if (h.ally) friendly(p, h.ally);
      const target=h.target??h.vehicle;
      if (target) {
        const dmg = damageAt(s, h.zone, h.t);
        let j=0;
        while (j<hits && impacts[j].target!==target) j++;
        if (j===hits) {
          const hit=impacts[hits++] ??= {};
          hit.target=target; hit.dmg=hit.top=dmg; hit.zone=h.zone; hit.x=x; hit.y=y; hit.z=z;
        } else {
          const hit=impacts[j];
          hit.dmg+=dmg;
          if (dmg>hit.top) { hit.top=dmg; hit.zone=h.zone; }
        }
      } else if (h.mannequin >= 0) hitMannequin(p, h.mannequin, h.zone, x, y, z);
    }
    back?.();
    emit("fire", { id: p.id, weapon: g.id, quiet: s.quiet, ox, oy, oz, rays, shot: p.shot, ads: p.ads, mag: g.mag });
    for (let i=0;i<hits;i++) {
      const o=impacts[i], t=o.target;
      o.target=null;
      if (passive) continue;
      if (t.seats) fleet.damage(t,p,o.dmg);
      else hurt(t, p, Math.round(o.dmg), g.id, o.zone, o);
    }
    const [kp, ky] = kick(s, p.shot, p.ads); p.kp += kp * Math.PI / 180; p.ky += ky * Math.PI / 180;
    p.shot++; p.idle = 0; p.firing = 0.12; p.bloom = Math.min(3, p.bloom + s.bloom); p.noise = s.quiet ? 0.25 : 1.6;
    if (!s.quiet) p.ping = 1.6;
    if (!s.quiet) for (const e of list) if (e.brain && e.alive && enemies(p, e) && (e.x - p.x) ** 2 + (e.z - p.z) ** 2 < 900) e.brain.hear(p);
  }

  /** A launched round leaves along the sight line and flies as a projectile. */
  function launch(p, g, a) {
    const l = g.stats.launcher;
    const f = { ...round(g.id, l, a.x, a.y, a.z, a.dx, a.dy, a.dz), hull:p.ride, id: state.tick * 128 + p.id, owner: p.id };
    frags.push(f); emit("launch", { id: p.id, kind: g.id, frag: [f.x, f.y, f.z, f.vx, f.vy, f.vz] });
  }

  // Per combatant tick -----------------------------------------------------
  function cancelReload(p) { p.reloading = false; p.reload = 0; p.shells = 0; }
  function startReload(p) {
    const g = p.guns[p.gun]; if (p.reloading || g.mag >= g.stats.mag || g.reserve <= 0 || p.swap > 0 || p.melee > 0 || p.throwing > 0) return;
    const quick = p.overclock > 0 ? 0.65 : 1; p.reloading = true; p.sprint = 0;
    p.reloadFor = g.stats.shellReload ? g.stats.reloadStart + g.stats.reload : g.mag ? g.stats.reload : g.stats.empty; p.reloadFor *= quick; p.reload = p.reloadFor; p.shells = 0;
    emit("reload", { id: p.id, weapon: g.id, seconds: p.reloadFor, empty: !g.mag, phase: "start" });
  }
  function weapons(p, cmd, dt) {
    const g = p.guns[p.gun], s = g.stats, b = p.mantle > 0 ? 0 : cmd.buttons, quick = p.overclock > 0 ? 0.65 : 1;
    p.next = Math.max(p.next - dt, -dt); p.idle += dt; p.firing = Math.max(0, p.firing - dt);
    const recover = Math.exp(-s.recoil.recover * dt * (p.idle > 0.09 ? 1 : 0.35)); p.kp *= recover; p.ky *= recover;
    if (p.idle > 0.22) p.shot = 0;
    p.bloom = Math.max(0, p.bloom - dt * (p.idle > 0.1 ? 7 : 1.4));
    if (cmd.slot>=0 && cmd.slot<=2 && slotAllowed(terms.weapons,cmd.slot===2?15:cmd.slot===1?4:wireId(p.guns[0].id))) p.queuedSlot=cmd.slot;
    const want=p.queuedSlot;
    if (want>=0 && p.throwing<=0) {
      p.queuedSlot=-1;
      if (want!==(p.knife?2:p.gun)) {
        cancelReload(p);
        p.knife=want===2;
        if (!p.knife) p.gun=want;
        p.ads=p.burst=p.shot=p.melee=p.firing=0;
        p.stab=false;
        p.wait=p.swap=p.knife?.22:p.guns[want].stats.equip*.72;
        emit("swap",{id:p.id,weapon:p.knife?"knife":p.guns[want].id,seconds:p.swap});
        return;
      }
      if (p.reloading) cancelReload(p);
    }
    p.swap = Math.max(0, p.swap - dt); p.wait = Math.max(p.mantle > 0 ? 0.12 : 0, p.wait - dt);
    // Grenade: hold to cook, throw on release.
    if (p.throwing > 0) {
      const before = p.throwing; p.throwing = Math.max(0, p.throwing - dt);
      const mark = FRAG.throwTime - FRAG.release;
      if (before > mark && p.throwing <= mark) toss(p);
    } else if (terms.weapons!=="knives" && b & BTN.frag && !p.cook && p.frags > 0 && p.melee <= 0) { p.engaged=true; cancelReload(p); p.utility = cmd.utility === "smoke" || cmd.utility === "flash" ? cmd.utility : "frag"; p.throwing = FRAG.throwTime; p.wait = FRAG.throwTime; expose(p); emit("throw", { id: p.id }); }
    p.cook = Boolean(b & BTN.frag);
    const slash=Boolean(b & BTN.melee || p.knife && b & BTN.fire);
    if (p.melee > 0) {
      const before = p.melee; p.melee = Math.max(0, p.melee - dt);
      if (before > MELEE.time - MELEE.hit && p.melee <= MELEE.time - MELEE.hit) stab(p);
    } else if (slash && !p.stab && p.throwing <= 0) { p.engaged=true; cancelReload(p); p.melee = MELEE.time; p.wait = Math.max(p.wait, MELEE.time * 0.85); p.shield = p.dropShield = 0; emit("melee", { id: p.id }); }
    p.stab = slash;
    if (p.knife) return;
    if (b & BTN.reload) startReload(p);
    const pull = Boolean(b & BTN.fire), fresh = pull && !p.trigger;
    if (p.reloading) {
      p.reload -= dt;
      if (s.shellReload && pull && fresh && g.mag > 0) { cancelReload(p); p.wait = 0.18; emit("reload", { id: p.id, weapon: g.id, phase: "stop" }); }
      else if (p.reload <= 0) {
        if (s.shellReload) {
          g.mag++; g.reserve--; p.shells++; emit("reload", { id: p.id, weapon: g.id, phase: "shell" });
          if (g.mag < s.mag && g.reserve > 0) { p.reload = p.reloadFor = s.reload * quick; } else { cancelReload(p); p.wait = s.reloadEnd * quick; emit("reload", { id: p.id, weapon: g.id, phase: "end" }); }
        } else { const n = Math.min(s.mag - g.mag, g.reserve); g.mag += n; g.reserve -= n; cancelReload(p); emit("reload", { id: p.id, weapon: g.id, phase: "end" }); }
      }
    } else {
      const ready = p.next <= 0 && p.wait <= 0 && p.swap <= 0 && p.melee <= 0 && p.throwing <= 0;
      if (fresh && s.burst && ready && g.mag) p.burst = s.burst;
      const go = s.burst ? p.burst > 0 : s.auto ? pull : fresh || p.held > 0;
      // A tap just before the action closes still counts.
      if (fresh && !s.auto && !s.burst) p.held = 0.12; else p.held = Math.max(0, p.held - dt);
      if (go && ready) {
        if (g.mag > 0) {
          g.mag--; p.held = 0; p.sprint = Math.min(p.sprint, 0); shoot(p, g);
          p.next += s.interval; if (p.next < 0) p.next = s.interval;
          if (s.burst && --p.burst === 0) p.next = Math.max(p.next, s.burstDelay);
          if (!g.mag) p.burst = 0;
        } else if (fresh || p.idle > 0.35) { if (fresh) emit("dry", { id: p.id }); startReload(p); }
      } else if (!g.mag && pull && !p.reloading && p.next <= 0) startReload(p);
    }
    p.trigger = pull;
  }
  function toss(p) {
    p.frags--; const a = aimOf(p), up = a.dy + 0.12, l = Math.hypot(a.dx, up, a.dz);
    frags.push({ utility: p.utility, id: state.tick * 128 + p.id, owner: p.id, x: a.x + a.dx * 0.3, y: a.y - 0.05, z: a.z + a.dz * 0.3, vx: a.dx / l * FRAG.speed + p.vx * 0.5, vy: up / l * FRAG.speed + FRAG.lift * 0.3, vz: a.dz / l * FRAG.speed + p.vz * 0.5, fuse: FRAG.fuse, spin: rng() * 6, rest: false });
    const f = frags.at(-1); emit("toss", { id: p.id, utility: p.utility, frag: [f.x, f.y, f.z, f.vx, f.vy, f.vz] });
  }
  function stab(p) {
    const a = aimOf(p), undo = state.rewind?.(p); let best = null, near = MELEE.range;
    for (const e of list) if (e.alive && (enemies(p,e) || terms.friendlyFire && p!==e)) {
      const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz); if (d > near || Math.abs(e.y - p.y) > 1.3) continue;
      if (d > 0.5 && (dx * a.dx + dz * a.dz) / d < 1 - MELEE.cone || !col.clear(a.x, a.y - 0.2, a.z, e.x, e.y + 1.1, e.z)) continue;
      best = e; near = d;
    }
    const back = best && Math.cos(wrap(best.yaw - p.yaw)) > 0.55; undo?.();
    if (best) { hurt(best, p, back ? MELEE.back : MELEE.damage, "melee", "upper"); emit("slash", { id: p.id, body: true }); return; }
    const h = trace(p, a.x, a.y, a.z, a.dx, a.dy, a.dz, MELEE.range);
    if (h.mannequin >= 0) hitMannequin(p, h.mannequin, "head", a.x + a.dx * h.t, a.y + a.dy * h.t, a.z + a.dz * h.t);
    else if (h.wall) emit("slash", { id: p.id, x: a.x + a.dx * h.t, y: a.y + a.dy * h.t, z: a.z + a.dz * h.t, nx: h.nx, ny: h.ny, nz: h.nz, mat: h.mat });
  }
  function useStreak(p, i) {
    if (!p.banked[i] || !p.alive) return;
    p.banked[i]--; const s = STREAKS[i], from = strikes.length;
    if (s.id === "uav") p.uav = s.seconds;
    else if (s.id === "overclock") p.overclock = s.seconds;
    else {
      const a = aimOf(p), h = col.raycast(a.x, a.y, a.z, a.dx, a.dy, a.dz, 60), t = Math.max(6, h ? h.t : 30); let x = a.x + a.dx * t, z = a.z + a.dz * t;
      if (p.bot && p.brain.mark) { x = p.brain.mark.x; z = p.brain.mark.z; }
      const [[x0, , z0], [x1, , z1]] = manifest.bounds;
      for (let k = 0; k < 4; k++) { const q = k * 2.4, r = k ? 3.6 : 0; strikes.push({ owner: p.id, x: clamp(x + Math.cos(q) * r, x0 + 1, x1 - 1), z: clamp(z + Math.sin(q) * r, z0 + 1, z1 - 1), fuse: 1.7 + k * 0.42 }); }
    }
    emit("activate", { id: p.id, streak: s.id, at: strikes.slice(from).map(f => [f.x, f.z]) });
  }
  const move = createMover(world, { emit, fall: (p, damage) => hurt(p, p, damage, "fall") });
  // Combatants never share a spot. The push is split between both of them.
  function push(p,x,z) {
    if (p.driven || p.ride || p.mantle>0) return;
    const r=col.shift(p,x,z,.36,p.grounded?.46:.3);
    if (r) { p.x=r.x; p.z=r.z; }
  }
  function repel(a,b) {
    const dx=b.x-a.x;
    if (Math.abs(dx)>.65 || Math.abs(a.y-b.y)>1.4) return;
    const dz=b.z-a.z, d=dx*dx+dz*dz;
    if (d>.42 || d<1e-8) return;
    const l=Math.sqrt(d), k=(.648-l)*(a.driven || b.driven?1:.5)/l;
    push(a,a.x-dx*k,a.z-dz*k);
    push(b,b.x+dx*k,b.z+dz*k);
  }
  // One linked list per two-metre cell. Insert after checking the prior
  // occupants so every nearby pair is processed once without a pair list.
  const stride=Math.ceil(manifest.size[0]/2)+4;
  const heads=battle && new Int16Array(stride*(Math.ceil(manifest.size[1]/2)+4)).fill(-1);
  const links=battle && new Int16Array(100);
  const touched=battle && new Int32Array(links.length);
  function separate() {
    if (!battle) {
      for (let i=0;i<list.length;i++) if (list[i].alive)
        for (let j=i+1;j<list.length;j++) if (list[j].alive) repel(list[i],list[j]);
      return;
    }
    let used=0;
    for (let i=0;i<list.length;i++) {
      const p=list[i];
      if (!p.alive) continue;
      const x=Math.floor((p.x+manifest.size[0]/2)/2)+2;
      const z=Math.floor((p.z+manifest.size[1]/2)/2)+2;
      const cell=x+z*stride;
      for (let row=-stride;row<=stride;row+=stride) for (let col=-1;col<=1;col++)
        for (let j=heads[cell+row+col];j>=0;j=links[j]) repel(list[j],p);
      links[i]=heads[cell];
      if (heads[cell]===-1) touched[used++]=cell;
      heads[cell]=i;
    }
    // Clear only occupied cells, using the cell before repel moved the body.
    for (let i=0;i<used;i++) heads[touched[i]]=-1;
  }
  /** Hurts everybody in reach who is not behind cover. `struck` already took the direct hit. */
  function blast(owner, x, y, z, spec, how, struck) {
    const p = byId(owner), { radius } = spec, [low, high] = BURST[how] ?? BURST.frag;
    for (const e of list) {
      if (!e.alive || !p || e === struck || e !== p && !terms.friendlyFire && !enemies(p, e)) continue;
      if (how === "vehicle" && e.chute) continue;   // thrown clear of the wreck
      const d = Math.hypot(e.x - x, e.y + 0.9 - y, e.z - z); if (d > radius) continue;
      if (how !== "orbital" && !col.clear(x, y + low, z, e.x, e.y + e.height * 0.6, e.z) && !col.clear(x, y + high, z, e.x, e.y + e.height - 0.15, e.z)) continue;
      if (how === "orbital" && col.ceiling(e.x, e.y + e.height, e.z, 0.1) < 12) continue;
      hurt(e, p, Math.round(blastAt(spec, d) * (e === p ? 0.6 : 1)), how, "upper");
    }
    if (!passive) fleet.splash(p,x,y,z,radius,spec.damage,struck);
    mannequins.forEach((m, i) => { if (m.head && (m.x - x) ** 2 + (m.z - z) ** 2 < 14 && Math.abs(m.y - y) < 2.5) { m.head = false; emit("mannequin", { index: i, id: owner, x: m.x, y: m.y + 1.6, z: m.z, fx: x, fz: z }); } });
  }
  const solid = (x, y, z, dx, dy, dz, reach) => col.raycast(x, y, z, dx, dy, dz, reach, true);
  /** One tick of a launched round. Returns true once it is spent. */
  function fly(f, dt) {
    const p = byId(f.owner);
    // Online the server alone decides who was hit; its burst ends the round here.
    const hit = flyRound(f, dt, solid, passive || !p ? null : (x, y, z, dx, dy, dz, reach) => {
      let best = fleet.trace(f.hull,x,y,z,dx,dy,dz,reach);
      if (best) reach=best.t;
      for (const e of list) {
        if (!e.alive || e === p || e.ride || !terms.friendlyFire && !enemies(p, e)) continue;
        const b = bodyHit(e, x, y, z, dx, dy, dz, reach); if (b && b.t < reach) { reach = b.t; best = { t: b.t, struck: e, zone: b.zone }; }
      }
      return best;
    });
    if (!hit) return false;
    if (hit === "bounce") { emit("clink", { x: f.x, y: f.y, z: f.z, force: 1, nx: f.nx, ny: f.ny, nz: f.nz }); return false; }
    if (online) { f.rest = true; f.fuse = 0; return false; }
    detonate(f, hit.struck, hit.zone); return true;
  }
  function detonate(f, struck, zone) {
    const p = byId(f.owner), { x, y, z, spec } = f; emit("explode", { x, y, z, owner: f.owner, kind: f.kind });
    // A headshots-only match still pays out for a round to the helmet.
    if (struck?.seats) fleet.damage(struck,p,spec.direct);
    else if (struck && p) hurt(struck, p, spec.direct, f.kind, terms.headshots && zone === "head" ? "head" : "upper", { x, y, z });
    blast(f.owner, x, y, z, spec, f.kind, struck);
  }
  function projectiles(dt) {
    for (let i = frags.length - 1; i >= 0; i--) {
      const f = frags[i]; f.fuse -= dt;
      if (f.kind) {
        if (!f.rest && fly(f, dt)) frags.splice(i, 1);
        else if (online ? f.fuse < -1.5 : f.fuse <= 0 || f.y < -8) { frags.splice(i, 1); if (!online) detonate(f); }
        continue;
      }
      // A room already knows where its grenades lie. Its session moves them there.
      if (f.glide) { if (f.fuse < -1.5) frags.splice(i, 1); continue; }
      if (!f.rest) {
        f.vy -= GRAVITY * 0.86 * dt; let left = dt;
        for (let k = 0; k < 3 && left > 1e-5; k++) {
          const v = Math.hypot(f.vx, f.vy, f.vz), dx = f.vx / v, dy = f.vy / v, dz = f.vz / v, h = v > 1e-3 && col.raycast(f.x, f.y, f.z, dx, dy, dz, v * left + 0.07, true);
          if (!h) { f.x += f.vx * left; f.y += f.vy * left; f.z += f.vz * left; break; }
          const go = Math.max(0, h.t - 0.07); f.x += dx * go; f.y += dy * go; f.z += dz * go; left -= go / v;
          const n = f.vx * h.nx + f.vy * h.ny + f.vz * h.nz, hard = -n;
          f.vx = (f.vx - n * h.nx) * 0.72 - n * h.nx * FRAG.bounce; f.vy = (f.vy - n * h.ny) * 0.72 - n * h.ny * FRAG.bounce; f.vz = (f.vz - n * h.nz) * 0.72 - n * h.nz * FRAG.bounce;
          if (hard > 1.2) emit("clink", { x: f.x, y: f.y, z: f.z, force: Math.min(1, hard / 9), nx: h.nx, ny: h.ny, nz: h.nz });
          if (h.ny > 0.6 && Math.hypot(f.vx, f.vy, f.vz) < 0.7) { f.rest = true; break; }
        }
      }
      if (online && f.fuse > -1.5) continue;
      if (f.fuse <= 0 || f.y < -8) { frags.splice(i, 1);
        if (f.utility === "smoke" || f.utility === "flash") {
          if (f.utility==="smoke") clouds.push({x:f.x,y:f.y,z:f.z,end:state.time+8});
          emit(f.utility, { x: f.x, y: f.y, z: f.z, owner: f.owner }); continue;
        }
        emit("explode", { x: f.x, y: f.y, z: f.z, owner: f.owner }); blast(f.owner, f.x, f.y, f.z, FRAG, "frag"); }
    }
    for (let i = strikes.length - 1; i >= 0; i--) {
      const s = strikes[i]; s.fuse -= dt; if (s.fuse > 0) continue;
      strikes.splice(i, 1); const y = Math.max(0, col.ground(s.x, 9, s.z, 0.1, 0)); emit("orbital", { x: s.x, y, z: s.z, owner: s.owner }); blast(s.owner, s.x, y, s.z, ORBITAL, "orbital");
    }
  }
  function objective(dt) {
    if (rules.id !== "hardpoint" || !manifest.hardpoints.length) return;
    state.zoneLeft -= dt;
    if (state.zoneLeft <= 0) { state.zone = (state.zone + 1) % manifest.hardpoints.length; state.zoneLeft += ZONE_SECONDS; state.owner = -1; emit("zone", { index: state.zone }); }
    const h = manifest.hardpoints[state.zone];
    let owner=-1;
    for (const p of list) if (p.alive && inZone(p,h) && (p.team===0 || p.team===1)) {
      if (owner>=0 && owner!==p.team) { owner=-2; break; }
      owner=p.team;
    }
    state.contested = owner === -2;
    if (owner >= 0 && owner !== state.owner) emit("capture", { team: owner });
    if (owner !== -2) state.owner = owner;
    state.hold = (state.hold ?? 0) + dt;
    if (state.hold >= 1) { state.hold -= 1; if (owner >= 0) { state.score[owner]++; for (const p of list) if (p.alive && p.team === owner && inZone(p, h)) award(p, 10, "Holding"); } }
  }
  const inZone = (p, h) => (p.x - h.p[0]) ** 2 + (p.z - h.p[2]) ** 2 < h.r * h.r && p.y - h.p[1] < 2.6 && p.y - h.p[1] > -1.2;
  function judge() {
    if (battle) {
      const last=battle.resolve(state.tick);
      if (last===undefined) return;
      state.winner=last;
      state.finished=true;
      emit("end",{winner:state.winner});
      return;
    }
    let lead = -Infinity;
    if (rules.teams) lead = Math.max(...state.score);
    else for (const p of list) lead = Math.max(lead,p.kills);
    if (state.time < state.seconds - 1e-9 && lead < state.goal) return;
    state.finished = true;
    if (rules.teams) state.winner = state.score[0] === state.score[1] ? -1 : state.score[0] > state.score[1] ? 0 : 1;
    else state.winner = [...list].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)[0].team;
    emit("end", { winner: state.winner });
  }

  const idle = { moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, slot: -1, streak: -1 };
  /** Advance one tick. `commands` maps combatant id to a command for humans. */
  const noCommands={}, human=p=>!p.bot;
  function step(commands = noCommands) {
    if (state.finished) return state;
    const dt = TICK; state.tick++; state.time = state.tick * TICK;
    if (state.warmup>0) {
      state.warmup=state.ring.warmup=Math.max(0,(dropTick-state.tick)*TICK);
      if (!state.warmup) deploy();
    } else if (battle) {
      const elapsed=state.tick-dropTick;
      storm(elapsed); battle.clock(state.tick,elapsed); storm(elapsed);
      if (supplies) supplies.tick(state.tick,elapsed);
    }
    if (online && br) { syncDrops(); syncSky(); }
    fleet.tick(dt,online);
    if (fleet.list.length) muster();
    for (const p of list) if (!p.remote && live(p, dt) && !p.driven) act(p, commands[p.id] ?? (p.brain ? p.brain.think(dt) : idle), dt);
    if (!online) separate(); projectiles(dt); if (!online) { objective(dt); if (!(state.warmup>0)) judge(); }
    if (battle) instruments(list.find(human));
    return state;
  }
  /** What the pilot of a drop reads: height, and how long the shield holds. */
  function instruments(p) {
    const {ring}=state, up=p?.alive && p.sky;
    ring.alt=up?Math.max(0,Math.round(drop(p,col))):null; ring.dive=!!up && p.dive;
    ring.dropShield=p?.alive?p.dropShield:0;
  }
  // A room sends positions only. Whoever is far above the ground without a
  // vehicle has dropped, and how fast they fall says whether the chute is open.
  function syncSky() {
    if (!state.ring?.phase) return;
    let me;
    for (const p of list) {
      if (!p.remote) me=p;
      if (p.eject) p.cut=true;
      if (!p.alive || p.ride || p.eject || !(p.sky || p.cut || p.y>SKY.enter)) { p.sky=false; continue; }
      const h=drop(p,col), fall=(p.skyY-p.y)/TICK;
      p.skyY=p.y;
      if (h<.2) { if (p.sky) stow(p); p.sky=p.cut=false; }
      else if (!p.sky && !p.cut && h>SKY.enter) { p.sky=p.chute=true; p.sink=SKY.fall; }
      else if (p.sky && p.remote) {
        if (fall>=0 && fall<60) p.sink+=(fall-p.sink)*.12;
        p.chute=p.sink<SKY.fall+3;
      }
    }
    if (!me) return;
    if (state.ring.dropShield>0) me.dropShield=me.shield=state.ring.dropShield;
    else expose(me);
    me.dive=me.sky && !me.chute;
    const held=state.ring.dropShield; instruments(me); if (held!==undefined) state.ring.dropShield=held;
  }
  /** Timers on the match clock. Returns whether the combatant is up. */
  function live(p, dt) {
    p.uav = Math.max(0, p.uav - dt); p.overclock = Math.max(0, p.overclock - dt); p.ping = Math.max(0, p.ping - dt); p.noise = Math.max(0, p.noise - dt); p.react = Math.max(0, p.react - dt);
    if (!p.alive) {
      if (battle) p.respawn=Math.max(0,(p.redeployAt-state.tick)*TICK);
      else if ((p.respawn-=dt)<=0 && !p.waiting && !online) spawn(p);
      return false;
    }
    p.shield = Math.max(0, p.shield - dt); p.dropShield = Math.max(0, Math.min(p.dropShield - dt, p.shield)); p.hurt += dt;
    if (state.warmup > 0 && p.hurt > 1) p.hp = Math.min(terms.health, p.hp + 60 * dt);
    if (terms.regen && p.hurt > 4.5 && p.hp < terms.health && !online) p.hp = Math.min(terms.health, p.hp + 25 * dt);
    return true;
  }
  /** Carries out one command: look, move, shoot. A server calls this for people. */
  function act(p, cmd, dt = TICK) {
    if (cmd !== idle) { p.yaw = wrap(cmd.yaw); p.pitch = clamp(cmd.pitch, -1.5, 1.5); }
    while (clouds[0]?.end<=state.time) clouds.shift();
    if (!online && cmd.vehicle) {
      if (cmd.vehicle===SUPPLY.action) claimSupply(p);
      else fleet.request(p,cmd.vehicle);
    }
    if (p.ride && p.seat===0) {
      if (!online) fleet.drive(p.ride,cmd,dt);
      weapons(p,idle,dt);
      return;
    }
    if (terms.abilities && cmd.streak >= 0) useStreak(p, cmd.streak);
    move(p, cmd, dt);
    if (!online && fleet.list.length) fleet.separate(p);
    if (!p.alive) return;
    // Bots see everybody in an open sky. They fly first and fight on the ground.
    if (p.bot && p.sky) { cmd.buttons &= ~(BTN.fire | BTN.frag | BTN.melee); cmd.slot = -1; }
    weapons(p, cmd, dt);
  }
  /** Hands a combatant to a person (moved only by act) or to a bot. */
  function control(p, human) {
    if (!human) fleet.exit(p,true);
    p.driven = human; p.bot = !human; p.brain = human ? null : createBrain(p, state, world, skill, rng);
  }
  if (drops && warmup>0) {
    dropTick=Math.round(warmup/TICK);
    state.warmup=state.ring.warmup=warmup; state.ring.capacity=list.length;
  }
  for (const p of list) spawn(p);
  if (battle) battle.count();
  if (drops && !(warmup>0)) deploy();
  events.length = 0;
  /** Enemies a viewer may see on radar: UAV sweeps and unsuppressed fire. */
  function radar(p,out=[]) {
    out.length=0;
    let swept=false;
    for (const a of list) if (a.uav>0 && a.team===p.team) { swept=true; break; }
    for (const e of list) if (e.alive && enemies(p,e) && (e.ping>0 || swept && !e.guns[e.gun].stats.quiet)) out.push(e);
    return out;
  }
  /** A directory room names neither the blade behind a kill nor the crew of a wreck. Fill in what this side
      saw; whatever the simulation itself reported stays as it is. */
  function credit(e) {
    if (e.type==="explode" && e.kind==="vehicle" && e.crewed===undefined) {
      let hull=null, near=12;   // the hull drawn here trails the room's by a snapshot or two
      for (const v of fleet.list) { const d=Math.hypot(v.x-e.x,v.y+1-e.y,v.z-e.z); if (d<near) { near=d; hull=v; } }
      e.crewed=crewed(hull,byId(e.owner));
    } else if (e.type==="kill" && state.directoryMode!==undefined && !e.self && !e.head && Object.hasOwn(WEAPONS,e.weapon) && !EXPLOSIVE.has(e.weapon)) {
      const p=byId(e.id), q=byId(e.target);
      if (p && q && (p.knife || p.melee>0) && Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)<MELEE.range+BLADE_LAG) e.weapon="melee";
    }
    return e;
  }
  const compare=(a,b)=>b.score-a.score || b.kills-a.kills || a.deaths-b.deaths || a.id-b.id;
  function ranking(out=[]) {
    for (let i=0;i<list.length;i++) out[i]=list[i];
    out.length=list.length;
    return out.sort(compare);
  }
  function drain(out=[]) {
    for (let i=0;i<events.length;i++) out[i]=events[i];
    out.length=events.length;
    events.length=0;
    return out;
  }
  return Object.assign(state, { step, spawn, arm, equip, nearDrop, fieldTime, claimSupply, hurt, trace, aimOf, inZone, enemies, radar, ranking, credit, byId, combatant, act, control, world, startReload, shoot, bodyHit, blast, seed,
    remaining: () => Math.max(0, state.seconds - (state.warmup > 0 ? 0 : state.time - dropTick * TICK)), drain });
}
export { WEAPONS, WEAPON_ORDER, PRIMARIES, SECONDARIES };
