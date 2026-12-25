import { avoid, createFleet, drop, stow, CHUTE } from "../src/games/blockzero/vehicles.js";
import { MAX_VEHICLES } from "../src/games/blockzero/vehicle-wire.js";
import { COYOTE, BUFFER, SLIDE_TIME, SLIDE_COOLDOWN, slideDrag, steerAir } from "../src/games/blockzero/movement.js";
import { createBattle, squadOf, squadmate, landing, WIPE_XP } from "../src/games/blockzero/battle.js";
import { createCollision, playableSpawns } from "../src/games/blockzero/collision.js";
import { playerCap, isBattle, defaultSquad, defaultCount, BREAK_SECONDS, nextMatch, rotationPacket, readRotation, matchTerms, inSpawn, slotAllowed, primaryAllowed } from "../src/games/blockzero/rules.js";
import { SKILLS } from "../src/games/blockzero/bots.js";
import { createSupplies, createStorm, stormSeconds, gasDamage, squadDrop, airRedeploy, diving, skyFall, SKY, SUPPLY, supplyInReach } from "../src/games/blockzero/sim.js";
import { WEAPONS, WEAPON_ORDER, tune, unpackBuild, damageAt, blastAt } from "../src/games/blockzero/weapons.js";
import { BURST, STEP, flyRound, round } from "../src/games/blockzero/ballistics.js";
import * as wire from "./fps-protocol.js";
import { extraMaps, testsiteCollision } from "../src/games/blockzero/maps/extra-maps.js";
import { fpsIce } from "./fps-ice.js";
import { directory, internalDirectory, managedRoom, regionFor } from "./fps-directory.js";
import { handleFpsProfile, matchPrivacy, readFpsJson } from "./fps-profile.js";
export { FpsProfile } from "./fps-profile.js";

const { EVENTS:E, HIT_ZONE:Z, BUTTONS:B, TICK_RATE:HZ, ENTITY_BYTES, HEADER_BYTES } = wire;
// GRACE outlasts every retry of the client (netlink.js), at most 19 seconds of waiting.
const GRACE=20000, SILENT=2500, IDLE=900000, CELL=8, HISTORY=31; // current sample plus 30 previous ticks
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const distance2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const names=["Vex","Kira","Nova","Apex","Rex","Echo","Talon","Jade","Drift","Yuki","Ember","Jet"];
const roles=["Rusher","Sniper","Anchor","Flanker"];
export const modes = {
  tdm:{seconds:420,goal:50}, ffa:{seconds:360,goal:25}, hardpoint:{seconds:420,goal:200},
  domination:{seconds:420,goal:200}, br:{seconds:600,goal:1}, resurgence:{seconds:240,goal:1},
};
// Wire-order Block Zero Gunsmith table. Zone damages are absolute before falloff and tier bonuses.
const knife={id:"knife", name:"Combat Knife", damage:60, back:120, range:2.15, cooldown:.62, mag:0, move:1.06, suppressed:true};
export const weapons = WEAPON_ORDER.map(id => WEAPONS[id]??knife);
export function weaponStats(slot,bits=0) {
  if (!wire.validAttachments(slot,bits)) return null;
  if (slot===wire.KNIFE) return {...weapons[slot]};
  const id=WEAPON_ORDER[slot], w=tune(id,unpackBuild(id,bits));
  return {...w, limb:w.lower, suppressed:w.quiet, recoilPitch:w.recoil.pitch,
    reloadTicks:Math.ceil(w.reload*HZ), emptyTicks:Math.ceil(w.empty*HZ),
    spread:w.laser?.7:1, spreadCone:slot===13?.122:.10, optic:bits&7};
}
export function weaponDamage(w,zone,distance) {
  if (w.id==="knife") return distance<w.range?w.damage:0;
  return damageAt(w,wire.hitZoneName(zone),distance);
}

// Convert the renderer's centre/half-extent colliders to server AABBs once.
// Ramps rise along local +X. Slice long rotated pieces to keep corners tight.
export function collisionMap(manifest) {
  if (manifest.boxes) return manifest;
  const {id,size:[width,depth],colliders,hardpoints}=manifest;
  const spawns=playableSpawns(id,manifest.spawns);
  const boxes=[];
  for (const [x,y,z,w,h,d,angle,kind] of colliders) {
    if (y+h<=0) continue;
    const c=Math.cos(angle),s=Math.sin(angle);
    const ramp=kind===1, rotated=Math.abs(c*s)>.01;
    const n=ramp?Math.ceil(2*h/.24):rotated?Math.ceil(2*Math.max(w,d)/.65):1;
    const alongX=ramp || w>=d;
    const a=alongX?w/n:w, b=alongX?d:d/n;
    const rx=Math.abs(c)*a+Math.abs(s)*b, rz=Math.abs(s)*a+Math.abs(c)*b;
    for (let i=0;i<n;i++) {
      const step=2*i+1-n;
      const cx=x+step*(alongX?a*c:b*s), cz=z+step*(alongX?-a*s:b*c);
      boxes.push([cx-rx,y-h,cz-rz,cx+rx,ramp?y-h+2*h*(i+1)/n:y+h,cz+rz]);
    }
  }
  return {id,width,depth,boxes,colliders,navHeight:manifest.climb,across:spawns.alpha.every(s=>s[0]<0) && spawns.bravo.every(s=>s[0]>0),staticCount:boxes.length,spawns:spawns.ffa,teams:[spawns.ffa,spawns.alpha,spawns.bravo],
    hardpoints:hardpoints.map(point=>point.p),radii:hardpoints.map(point=>point.r)};
}
export const maps=Object.fromEntries([testsiteCollision,...Object.values(extraMaps)].map(m=>[m.id,collisionMap(m)]));
export function registerFpsMap(map) { maps[map.id]=collisionMap(map); }

// Cover coordinates refer to the centre of its base, facing a cardinal axis.
export function coverBox({x,y,z,yaw}) {
  const acrossX=Math.abs(Math.cos(yaw))>.5;
  const dx=acrossX?1.6:.18, dz=acrossX?.18:1.6;
  return [x-dx,y,z-dz,x+dx,y+1.85,z+dz];
}
function overlaps(b,x,z) {
  return x>b[0]-.32 && x<b[3]+.32 && z>b[2]-.32 && z<b[5]+.32;
}
// A movement query only needs colliders within the player radius. Use a
// room-local index for the static layout and fall back to the full list
// while temporary cover is deployed. Prediction uses the same narrow phase.
function movementGrid(boxes) {
  const grid=new Map();
  for (const b of boxes) {
    for (let x=Math.floor((b[0]-.32)/CELL);x<=Math.floor((b[3]+.32)/CELL);x++) {
      for (let z=Math.floor((b[2]-.32)/CELL);z<=Math.floor((b[5]+.32)/CELL);z++) {
        const key=x+z*1024;
        if (!grid.has(key)) grid.set(key,[]);
        grid.get(key).push(b);
      }
    }
  }
  return {grid,count:boxes.length};
}
const emptyCell=[];
function clearance(map,x,y,z,h) {
  let floor=0;
  const boxes=map.movement?.count===map.boxes.length ?
    map.movement.grid.get(Math.floor(x/CELL)+Math.floor(z/CELL)*1024)??emptyCell : map.boxes;
  for (const b of boxes) {
    if (b[1]>=y+h || !overlaps(b,x,z)) continue;
    if (b[4]>y+.46) return -1;
    floor=Math.max(floor,b[4]);
  }
  return floor;
}
// Use the same oriented walls and continuous slopes as local and short-code
// matches. Keep the sliced boxes for navigation, raycasts and legacy layouts.
const hulls=new WeakMap();
function playerHull(map) {
  if (!map.colliders) return null;
  const old=hulls.get(map), count=map.boxes.length-map.staticCount;
  if (old && old.source===map.colliders && old.extra.length===count &&
      old.extra.every((box,i)=>box===map.boxes[map.staticCount+i])) return old.hull;
  const extra=map.boxes.slice(map.staticCount);
  const cover=extra.map(b=>[b.slice(0,3),b.slice(3)]);
  const hull=createCollision([...map.colliders,...cover],[map.width,map.depth]);
  hulls.set(map,{source:map.colliders,extra,hull});
  return hull;
}
// An open grav-chute is kept as bit 8 of previousButtons, above the eight buttons, because that
// value already travels with every remembered and replayed step of the client's prediction.
// Bits 9 to 11 do the same for the drop from the sky: diving, dropping, and cut for good.
const OPEN=256, DIVE=512, DROP=1024, CUT=2048;
// Practice before a battle, in seconds: at first, at most, and once every seat has a person.
const WARMUP=8, WARMUP_MAX=12, WARMUP_FULL=3;
// Scratch for the enemies in range of the bot that is looking.
const nearby=[], gaps=new Float64Array(128);
// Shared fixed-step predictor. Axes are world-space, normalized to [-1,1].
// Positions refer to feet. Each server tick consumes at most one movement step.
export function movePlayer(p,input,map) {
  const buttons=input.buttons|0, edges=buttons & ~(p.previousButtons|0);
  const sprint=!!(buttons&B.sprint);
  const dx=input.moveX||0, dz=input.moveZ||0, magnitude=Math.hypot(dx,dz);
  if (edges&B.crouch && sprint && p.grounded && !p.slideCooldown && magnitude>.4) {
    p.slide=Math.round(SLIDE_TIME*HZ); p.slideCooldown=Math.ceil(SLIDE_COOLDOWN*HZ);
    p.vx=dx*10.55/magnitude; p.vz=dz*10.55/magnitude;
  }
  const sliding=p.slide|0;
  p.slide=Math.max(0,(p.slide|0)-1);
  p.slideCooldown=Math.max(0,(p.slideCooldown|0)-1);
  // Keep the same jump windows in directory rooms and client prediction.
  p.grace=p.grounded ? COYOTE : Math.max(0,(p.grace||0)-1/HZ);
  p.buffer=(edges&B.jump) ? BUFFER : Math.max(0,(p.buffer||0)-1/HZ);
  const hull=playerHull(map);
  let open=!!(p.previousButtons&OPEN), sky=!!(p.previousButtons&DROP), dive=!!(p.previousButtons&DIVE), cut=!!(p.previousButtons&CUT), high=0;
  let press=!!(edges&(B.jump|B.crouch));
  // Nobody sends the drop. Far above the ground with nothing open is where it begins, on both sides.
  if (hull && !sky && !open && !cut && !p.grounded && !p.eject && p.y>SKY.enter && drop(p,hull)>SKY.enter) {
    sky=true; press=false; p.vy=Math.min(p.vy||0,-SKY.fall);
  }
  if (sky) {
    high=drop(p,hull); dive=diving(dive,high,press); open=!dive; p.eject=false; p.buffer=0;
  } else if (open && press) { open=false; cut=true; p.eject=false; p.buffer=0; }
  // The room says who was ejected. The client's prediction stands still in the seat until it is let go.
  else if (!open && hull && (p.eject || p.grounded && p.mounted===false))
    open=drop(p,hull)>CHUTE.height;
  const canStand=()=>hull?!hull.blocked(p.x,p.y,p.z,.36,1.8):clearance(map,p.x,p.y,p.z,1.8)>=0;
  const jump=p.buffer>0 && p.grace>0 && canStand();
  if (jump) p.slide=p.grace=p.buffer=0;
  p.crouch=!jump && (!!(buttons&B.crouch || p.slide) ||
    (p.crouch && !canStand()));
  const h=p.crouch?1.2:1.8;
  const weapon=weapons[input.weaponSlot??p.weapon];
  const speed=p.slide?9:p.crouch?2.9:buttons&B.ads?(weapon?.adsMove?5.6*weapon.adsMove:3.47):
    (sprint?7.9:5.6)*(weapon?.move??1);
  const step=(sky?dive?SKY.steer:SKY.speed:open?CHUTE.speed:speed*(p.stim?1.2:1))/HZ/Math.max(1,magnitude);
  p.vx??=0; p.vz??=0;
  if (sliding && (jump || p.slide)) {
    const drag=slideDrag(1-(sliding-1)/(SLIDE_TIME*HZ),1/HZ);
    p.vx*=drag; p.vz*=drag;
  } else if (p.grounded===false || open) steerAir(p,dx*step*HZ,dz*step*HZ,1/HZ,!open && !sky && p.slideCooldown>0);
  else { p.vx=dx*step*HZ; p.vz=dz*step*HZ; }
  if (hull) {
    p.height=h;
    if (jump) { p.vy=5.7; p.grounded=false; }
    p.vy=(p.vy||0)-17/HZ;
    if (sky) p.vy=skyFall(p.vy,high,dive,1/HZ);
    else if (open) p.vy=Math.max(-CHUTE.fall,p.vy);
    hull.move(p,1/HZ);
    if (p.grounded) { stow(p); sky=dive=cut=false; }
    else { p.eject=false; p.chute=open; }
    p.previousButtons=buttons|(p.chute?OPEN:0)|(sky?DROP:0)|(dive?DIVE:0)|(cut?CUT:0);
    return p;
  }
  const x=clamp(p.x+p.vx/HZ,.32-map.width/2,map.width/2-.32);
  const z=clamp(p.z+p.vz/HZ,.32-map.depth/2,map.depth/2-.32);
  let floor=clearance(map,x,p.y,p.z,h);
  if (floor>=0) p.x=x;
  floor=clearance(map,p.x,p.y,z,h);
  if (floor>=0) p.z=z;
  else floor=clearance(map,p.x,p.y,p.z,h);
  floor=Math.max(0,floor);
  if (jump) p.vy=5.7;
  p.vy=(p.vy||0)-17/HZ;
  let y=p.y+p.vy/HZ;
  if (p.vy>0) {
    for (const b of map.boxes) if (b[1]>=p.y+h && b[1]<y+h && overlaps(b,p.x,p.z)) {
      y=b[1]-h; p.vy=0;
    }
  }
  p.grounded=y<=floor;
  p.y=Math.max(y,floor);
  if (p.grounded) p.vy=0;
  p.previousButtons=buttons;
  return p;
}

// All ray parameters are distances along a normalized direction.
export function wallDistance(map,x,y,z,dx,dy,dz,limit=Infinity) {
  // Traverse only grid cells crossed before the first obstruction. The
  // movement index includes a margin at cell boundaries. Temporary cover
  // invalidates that index, so use the exact full scan until it expires.
  const index=map.movement;
  if (!index || index.count!==map.boxes.length || !Number.isFinite(limit))
    return boxDistance(map.boxes,x,y,z,dx,dy,dz,limit);
  let i=Math.floor(x/CELL), j=Math.floor(z/CELL);
  const sx=dx>0?1:-1, sz=dz>0?1:-1;
  const stepX=CELL/Math.abs(dx), stepZ=CELL/Math.abs(dz);
  let tx=dx?((i+(dx>0?1:0))*CELL-x)/dx:Infinity;
  let tz=dz?((j+(dz>0?1:0))*CELL-z)/dz:Infinity;
  for (;;) {
    const cell=index.grid.get(i+j*1024);
    if (cell) limit=boxDistance(cell,x,y,z,dx,dy,dz,limit);
    if (Math.min(tx,tz)>=limit) return limit;
    if (tx<tz) { i+=sx; tx+=stepX; }
    else { j+=sz; tz+=stepZ; }
  }
}
function boxDistance(boxes,x,y,z,dx,dy,dz,limit) {
  const endY=dy?y+dy*limit:y, minY=Math.min(y,endY), maxY=Math.max(y,endY);
  for (const b of boxes) {
    if (b[4]<minY || b[1]>maxY) continue;
    let near=0, far=limit;
    if (!dx) { if (x<b[0] || x>b[3]) continue; }
    else {
      near=Math.max(near,((dx>0?b[0]:b[3])-x)/dx);
      far=Math.min(far,((dx>0?b[3]:b[0])-x)/dx);
      if (near>far) continue;
    }
    if (!dz) { if (z<b[2] || z>b[5]) continue; }
    else {
      near=Math.max(near,((dz>0?b[2]:b[5])-z)/dz);
      far=Math.min(far,((dz>0?b[5]:b[2])-z)/dz);
      if (near>far) continue;
    }
    if (dy) {
      near=Math.max(near,((dy>0?b[1]:b[4])-y)/dy);
      far=Math.min(far,((dy>0?b[4]:b[1])-y)/dy);
    }
    if (near<=far) limit=near;
  }
  return limit;
}
function sphere(x,y,z,dx,dy,dz,r) {
  const b=x*dx+y*dy+z*dz, c=x*x+y*y+z*z-r*r, disc=b*b-c;
  return c<=0 ? 0 : disc<0 || b>=0 ? Infinity : -b-Math.sqrt(disc);
}
// Vertical capsules share the ray's horizontal projection. Reject rays outside
// the widest cylinder before testing either end cap or the head sphere.
function capsule(x,y,z,dx,dy,dz,a,b,r2,low,top,r) {
  const c=r2-r*r;
  if (c<=0 && y>=low && y<=top) return 0;
  if (a>0 && b*b>=a*c) {
    const t=(-b-Math.sqrt(b*b-a*c))/a;
    if (t>=0 && y+t*dy>=low && y+t*dy<=top) return t;
  }
  return Math.min(sphere(x,y-low,z,dx,dy,dz,r),sphere(x,y-top,z,dx,dy,dz,r));
}
export function hitDistance(x,y,z,dx,dy,dz,crouch,out) {
  const a=dx*dx+dz*dz, b=x*dx+z*dz, r2=x*x+z*z, c=r2-.31*.31;
  out.head=false; out.zone=0;
  if (c>0 && (b>=0 || b*b<a*c)) return Infinity;
  const head=sphere(x,y-(crouch?1.1:1.64),z,dx,dy,dz,.19);
  const torso=capsule(x,y,z,dx,dy,dz,a,b,r2,crouch?.62:.98,crouch?.72:1.15,.31);
  const limb=capsule(x,y,z,dx,dy,dz,a,b,r2,.19,crouch?.49:.85,.19);
  const first=Math.min(head,torso,limb);
  if (first!==Infinity) {
    out.head=first===head;
    out.zone=out.head?Z.HEAD:first===torso?Z.TORSO:Z.LIMB;
  }
  return first;
}
function visible(map,a,b,smokes,y=a.y+(a.crouch?1.1:1.6)) {
  const dx=b.x-a.x, dz=b.z-a.z, dy=b.y+1-y;
  const d=Math.sqrt(dx*dx+dy*dy+dz*dz)||1;
  if (smokes?.length) for (const cloud of smokes) {
    if (sphere(a.x-cloud.x,y-cloud.y,a.z-cloud.z,dx/d,dy/d,dz/d,cloud.radius)<d) return false;
  }
  return wallDistance(map,a.x,y,a.z,dx/d,dy/d,dz/d,d)===d;
}

// Build walkable waypoint fields once per layout. Flooding backwards from
// objectives gives every bot an O(1) next hop, including stairs to upper decks.
const navCache=new WeakMap();
function navigation(map) {
  if (navCache.has(map)) return navCache.get(map);
  const w=map.width, d=map.depth, nodes=[], columns=new Map();
  const key=(x,z)=>Math.round(x)+Math.round(z)*(w+1);
  for (let x=1-w/2;x<w/2;x++) for (let z=1-d/2;z<d/2;z++) {
    const heights=new Set([0]);
    for (const b of map.boxes) if (b[4]<=(map.navHeight??4) && overlaps(b,x,z)) heights.add(b[4]);
    const list=[];
    for (const y of heights) {
      if (map.boxes.some(b=>b[1]<y+1.8 && b[4]>y && overlaps(b,x,z))) continue;
      const n={x,y,z,id:nodes.length,links:[]};
      for (const k of [key(x-1,z),key(x,z-1)]) for (const m of columns.get(k)||[]) {
        if (Math.abs(m.y-y)<=.76) { n.links.push(m); m.links.push(n); }
      }
      nodes.push(n); list.push(n);
    }
    columns.set(key(x,z),list);
  }
  // Ignore isolated roofs and props when snapping an objective to the grid.
  let connected=[];
  for (const n of nodes) {
    if (n.visited) continue;
    const component=[n];
    n.visited=true;
    for (let i=0;i<component.length;i++) for (const m of component[i].links) {
      if (!m.visited) { m.visited=true; component.push(m); }
    }
    if (component.length>connected.length) connected=component;
  }
  for (const n of connected) n.reachable=true;
  for (const [k,list] of columns) columns.set(k,list.filter(n=>n.reachable));
  // Asked for every bot that moved, so the columns lie in one flat list for it.
  const flat=[], base=key(-w/2,-d/2);
  let top=0;
  for (const [k,list] of columns) if (list.length) { flat[k-base]=list; for (const n of list) top=Math.max(top,n.y); }
  for (let i=0;i<flat.length;i++) flat[i]??=null;
  function nearest(p) {
    let best, cost=Infinity;
    const k=key(p.x,p.z)-base, above=Math.max(0,p.y-top)**2;
    // A rounded position can land just inside a wall. Search neighbouring
    // columns until even their nearest possible point cannot improve cost.
    for (let r=0;r<=Math.max(w,d);r++) {
      for (let i=-r;i<=r;i++) for (let j=-r, step=i===-r || i===r?1:2*r;j<=r;j+=step) {
        const at=k+i+j*(w+1), list=at>=0 && at<flat.length?flat[at]:null;
        if (!list) continue;
        for (const n of list) {
          const s=distance2(n,p)+(n.y-p.y)**2;
          if (s<cost) { best=n; cost=s; }
        }
      }
      if (r?cost<=(r+.5)**2+above:best) break;
    }
    return best;
  }
  // Reserve parked hulls in the cached objective field. Keep the underlying
  // nodes available for navigation if a vehicle later leaves the pad.
  const parking=createFleet(map.id);
  for (const n of connected) n.pad=parking.occupied(n.x,n.y,n.z,null,.65);
  const paths=[...map.hardpoints,[0,0,0]].map(([x,y,z])=>{
    const root=nearest({x,y,z}), path=[], q=[root];
    path[root.id]=root;
    for (let i=0;i<q.length;i++) for (const n of q[i].links) {
      if (!path[n.id] && !n.pad) { path[n.id]=q[i]; q.push(n); }
    }
    // Fill from the perimeter inward so anyone on a vacated pad can leave.
    for (let i=0;i<q.length;i++) for (const n of q[i].links) {
      if (!path[n.id]) { path[n.id]=q[i]; q.push(n); }
    }
    return path;
  });
  // Cache the centre route separately from the numbered objective lanes.
  const nav={nodes:connected,center:paths.pop(),paths,nearest,ground:connected.filter(n=>!n.y)};
  navCache.set(map,nav);
  return nav;
}

function build(p,primary,secondary,attachments,secondaryAttachments=0) {
  p.primary=primary; p.secondary=secondary; p.attachments=attachments;
  p.secondaryAttachments=secondaryAttachments;
  p.stats=weaponStats(primary,attachments); p.sidearm=weaponStats(secondary,secondaryAttachments);
  p.mag=p.stats.mag; p.pistol=p.sidearm.mag; p.reloadEnd=0;
}
function makePlayer(id,team,bot) {
  const p={id,team,isBot:bot,operatorId:wire.botLook(id),abilityReady:0,role:roles[(id-1)%4],name:"Bento-"+names[(id-1)%12]+(id>12?id:""),
    hp:100,kills:0,deaths:0,streak:0,assists:0,score:0,redeployAt:0,eliminated:false,ledger:new Int32Array(101),tier:0,yaw:0,pitch:0,seq:0,ackSeq:0,shotSeq:0,
    input:{moveX:0,moveZ:0,buttons:0},history:new Float32Array(HISTORY*5),
    nextShot:0,lastInput:0,radar:0,fireUntil:0,grenade:1,respawn:0,life:0,
    // What moving, thinking and healing add later. Named here, every player keeps one shape, which the tick reads fastest.
    height:1.8,bumped:false,landed:0,askIn:0,asks:0,hail:null,near:null,nearX:NaN,nearY:NaN,nearZ:NaN,
    react:Infinity,regenAt:Infinity,healUnits:0,bound:null,dropEnd:0};
  build(p,[1,3,0,2][(id-1)%4],4,0);
  p.weapon=p.primary;
  return p;
}
function savePosition(p,t) {
  const h=p.history, i=t%HISTORY*5;
  h[i]=p.x; h[i+1]=p.y; h[i+2]=p.z; h[i+3]=+!!p.crouch; h[i+4]=+(p.hp>0 && !p.ride);
}
function snapshotBuffer() {
  const data=new ArrayBuffer(HEADER_BYTES+100*ENTITY_BYTES+wire.RING_BYTES+wire.MAX_DROP_BYTES+MAX_VEHICLES*wire.VEHICLE_BYTES);
  return {view:new DataView(data),bytes:new Uint8Array(data)};
}
function token() { return crypto.randomUUID().replaceAll("-",""); }
const codePattern=new RegExp(`^/v1/fps/(${wire.FPS_MAPS.join("|")})/(${wire.FPS_MODES.join("|")})/([a-zA-Z0-9_-]{1,64})$`);
export async function handleFps(request,env,trusted) {
  const url=new URL(request.url), path=url.pathname;
  const origin=request.headers.get("Origin") || (request.method==="GET" && !request.headers.has("Upgrade")?url.origin:null);
  if (!trusted?.has(origin)) return new Response("Play from the arcade",{status:403});
  if (path==="/v1/fps/profile" || path==="/v1/fps/achievements") return handleFpsProfile(request,env,origin);
  const key=request.headers.get("CF-Connecting-IP")||"unknown";
  const probe=path.startsWith("/v1/fps/servers/ping/") && codePattern.exec(path.replace("/servers/ping",""));
  if (probe || ["/v1/fps/servers","/v1/fps/servers/join","/v1/fps/quickplay","/v1/fps/access","/v1/fps/ice","/v1/fps/friends-playing"].includes(path)) {
    const headers={"Access-Control-Allow-Origin":origin,"Vary":"Origin","Cache-Control":"private, no-store",
      "Access-Control-Allow-Headers":"Authorization, Content-Type","Access-Control-Allow-Methods":"GET, POST, OPTIONS"};
    if (request.method==="OPTIONS") return new Response(null,{status:204,headers});
    const ice=path==="/v1/fps/ice";
    if (path==="/v1/fps/friends-playing") return new Response(null,{status:403,headers});
    if (!(request.method==="GET"?(probe || ice || path==="/v1/fps/servers"):request.method==="POST" && !probe && !ice))
      return new Response(null,{status:405,headers});
    const limiter=request.method==="POST" || ice?env.WRITES:env.READS;
    if (!(await limiter.limit({key})).success) return new Response(null,{status:429,headers});
    if (probe) {
      const region=managedRoom.exec(probe[3])?.[1];
      if (!region) return new Response(null,{status:404,headers});
      const stub=env.FPS.get(env.FPS.idFromName(probe[3]),{locationHint:region});
      const res=await stub.fetch("https://fps.internal/ping");
      return new Response(null,{status:res.status,headers});
    }
    const forwarded=new Request(request);
    forwarded.headers.set("X-Fps-Region",regionFor(request.cf));
    forwarded.headers.delete("X-Fps-Privacy");
    forwarded.headers.delete("Authorization");
    if (request.method==="POST" && request.headers.has("Authorization")) {
      const roomId=env.BOTBENTO_CONTACTS?(await readFpsJson(forwarded.clone()))?.roomId:null;
      const privacy=await matchPrivacy(request.headers.get("Authorization"),env,roomId);
      if (!privacy) return new Response(null,{status:401,headers});
      forwarded.headers.set("X-Fps-Privacy",JSON.stringify(privacy));
    }
    const res=ice?await fpsIce(env):await directory(env).fetch(forwarded);
    return new Response(res.body,{status:res.status,headers:{...headers,"Content-Type":"application/json"}});
  }
  const match=codePattern.exec(path);
  if (!match) return new Response("Unknown room",{status:404});
  if (request.method!=="GET" || request.headers.get("Upgrade")?.toLowerCase()!=="websocket")
    return new Response("WebSocket required",{status:426});
  if (!(await env.WRITES.limit({key})).success) return new Response("Slow down",{status:429});
  const [,map,mode,roomId]=match;
  const forwarded=new Request(request);
  forwarded.headers.delete("X-Fps-Policy");
  forwarded.headers.delete("X-Fps-Privacy");
  forwarded.headers.delete("X-Fps-Player");
  forwarded.headers.delete("Authorization");
  const protocols=request.headers.get("Sec-WebSocket-Protocol");
  const parts=/^bz1(?:,\s*ticket\.([a-f0-9]{32}))?(?:,\s*access\.([a-f0-9]{32}))?$/.exec(protocols);
  const [,ticket,access]=parts||[];
  if (protocols && !parts) return new Response("Invalid WebSocket protocol",{status:403});
  if (parts) forwarded.headers.set("Sec-WebSocket-Protocol","bz1");
  if (access) {
    const grant=await internalDirectory(env,"redeem",{roomId,access});
    if (!grant.ok) return grant;
    forwarded.headers.set("X-Fps-Privacy",JSON.stringify(await grant.json()));
    // The room recognises the holder of this grant when they come back.
    forwarded.headers.set("X-Fps-Player",access);
  }
  let placement;
  if (managedRoom.test(roomId)) {
    const res=await internalDirectory(env,"authorize",{roomId,map,mode,ticket});
    if (!res.ok) return res;
    const policy=await res.json();
    placement={locationHint:policy.region};
    forwarded.headers.set("X-Fps-Policy",JSON.stringify({maxPlayers:policy.maxPlayers,
      rules:policy.rules,visibility:policy.visibility,botFill:policy.botFill,voiceMode:policy.voiceMode,locked:policy.hasPasscode}));
  }
  return env.FPS.get(env.FPS.idFromName(placement?roomId:path),placement).fetch(forwarded);
}

// Uses standard accepted sockets (continuous tick while clients are connected).
// Node and offline clients supply a socket with send/close and drive tick directly.
export class FpsRoom {
  constructor(options={},env) {
    this.clients=new Map();
    this.sessions=new Map();
    this.players=[];
    this.now=Date.now;
    this.env=env;
    if (!env) this.configure(options);
  }
  configure({map="testsite",mode="tdm",room="quick",targetPlayers,maxPlayers,botFill=true,voiceMode,rules={},squadSize,visibility="private",random=Math.random,now=Date.now,warmup=this.warmupSeconds}={}) {
    this.map=typeof map==="string"?maps[map]:collisionMap(map);
    if (!this.map || !Object.hasOwn(modes,mode)) throw new TypeError("Unknown FPS map or mode");
    this.rotation=null; this.mode=mode; this.room=room; this.random=random; this.now=now;
    this.br=isBattle(mode);
    if (this.br && squadSize!==undefined) rules={...rules,squadSize};
    this.terms=matchTerms(rules,mode,modes[mode]);
    this.squadSize=this.terms.squadSize;
    if (this.br && this.terms.minutes===undefined) this.terms.seconds=stormSeconds(this.terms.seconds,this.map.width,this.map.depth);
    this.solo=mode==="ffa" || this.br && this.squadSize===1;
    this.nav=navigation(this.map);
    this.layout=this.map;
    this.map={...this.layout,boxes:this.layout.boxes.slice(),movement:movementGrid(this.layout.boxes)};
    // Overflow seats need a clear walk out. A drop also needs open sky.
    const hull=playerHull(this.map);
    this.spawnGround=this.nav.ground.filter(({x,z})=>!hull ||
      !hull.blocked(x,0,z,1.25,1.82,.01) && (!this.br || hull.ceiling(x,.01,z,.36)===Infinity));
    if (!this.spawnGround.length) this.spawnGround=this.nav.ground;
    // Ground redeploys can use a safe covered lane, even if the entire
    // circle lies beneath a roof and has no parachute approach.
    this.landings=this.br && this.nav.nodes.filter(({x,y,z})=>!hull || !hull.blocked(x,y,z,.36,1.82,.01));
    this.covers=[];
    const defaultMax=this.br?100:Math.max(12,targetPlayers||0);
    this.maxPlayers=clamp(Math.trunc(maxPlayers??defaultMax),mode==="resurgence"?40:2,playerCap(this.map.id,mode));
    this.rules=rules; this.visibility=visibility;
    botFill=botFill && this.terms.difficulty!=="off";
    this.skill=SKILLS[this.terms.difficulty]??SKILLS.standard;
    this.voiceMode=voiceMode; this.botFill=botFill;
    this.targetPlayers=!botFill?0:clamp(Math.trunc(targetPlayers??(this.br?maxPlayers??defaultCount(mode):this.solo?8:10)),2,this.maxPlayers);
    if (botFill && this.terms.botCount!=="auto") this.targetPlayers=Math.min(this.maxPlayers-1,this.terms.botCount);
    if (this.br && botFill && this.terms.botCount!=="auto") this.targetPlayers=Math.min(this.maxPlayers,this.targetPlayers+1);
    if (mode==="resurgence" && botFill) this.targetPlayers=Math.min(this.maxPlayers,Math.max(40,this.targetPlayers));
    // Rooms opened over the network warm up. dropStart stays null until the drop.
    // A room built without a warmup has neither that nor the protected drops, only the plain start.
    this.warmupSeconds=warmup; this.staged=this.br && warmup!==undefined;
    this.warmupEnd=this.br && warmup>0?Math.round(warmup*HZ):0;
    this.dropStart=this.warmupEnd || this.br && !botFill?null:0;
    this.serverTick=0; this.alphaScore=0; this.bravoScore=0;
    this.hardpointIdx=0; this.hardpointOwner=0; this.owners=[0,0,0];
    this.timeLeftSec=this.terms.seconds;
    this.ring={x:0,z:0,radius:Math.hypot(this.map.width,this.map.depth)/2};
    this.initialRadius=this.ring.radius;
    this.first=false; this.dropConfigured=false;
    this.battle=this.br && createBattle(mode,this.players,this.squadSize,this.terms.seconds,HZ,this.initialRadius,{
      spawn:(p,anchor)=>this.spawn(p,anchor), gas:(p,hp)=>this.damage(null,p,gasDamage(this.ring,hp)),
      cut:(p,seconds)=>this.event(E.REDEPLOY_CUT,p.id,0,seconds),
      disable:()=>this.event(E.RESURGENCE_DISABLED),
      wipe:(killer,victim)=>{
        for (const q of this.players) if (q.team===killer.team) q.score+=WIPE_XP;
        this.event(E.SQUAD_WIPE,killer.id,victim.team,WIPE_XP,killer.team);
      },
    });
    this.scanners=new Uint8Array(101);
    this.entities=new Array(101);
    if (this.br) {
      this.ring=this.battle.ring;
      this.storm=createStorm(this.ring,this.terms.seconds*HZ,HZ,this.initialRadius);
      this.storm(0);
      this.ring.warmup=this.warmupEnd/HZ; this.ring.capacity=this.targetPlayers||this.maxPlayers;
    }
    this.zoneMask=0; this.ended=false; this.frags=[]; this.rounds=[]; this.smokes=[]; this.voiceVersion=0; this.grid=new Map(); this.hit={};
    this.full=snapshotBuffer(); this.partial=snapshotBuffer();
    this.events=[10,22,30,34].map(n=>new DataView(new ArrayBuffer(n)));
    this.eventData={}; this.botRay={};
    this.players.length=0; this.sessions.clear(); this.idleSince=null;
    this.fleet=createFleet(this.map.id,()=>playerHull(this.map),this.players,{
      solo:this.solo, friendly:this.terms.friendlyFire, size:[this.map.width,this.map.depth], cap:this.br?1:2,
      hit:(v,p,n)=>this.event(E.ARMOR,p.id,v.id,n),
      explode:(v,p)=>{
        const at={x:v.x,y:v.y+1,z:v.z};
        this.event(E.FRAG_EXPLODE,p.id,wire.BLAST.vehicle,0,0,at);
        for (const q of this.players) {
          // Whoever leaves under a grav-chute was thrown clear of the wreck.
          if (!q.hp || q.chute || !this.solo && !this.terms.friendlyFire && p!==q && p.team===q.team) continue;
          const d=Math.hypot(q.x-v.x,q.y-v.y,q.z-v.z);
          if (d<5.6 && visible(this.map,at,q,null,at.y))
            this.damage(p,q,Math.min(190,(5.6-d)*65)*(q===p?.6:1),Z.TORSO,wire.blastSeq(wire.BLAST.vehicle));
        }
        this.fleet.splash(p,v.x,at.y,v.z,5.6,190);
      },
    });
    this.vehicles=this.fleet.list;
    this.supplies=createSupplies(this.map.id,this.spawnGround,()=>playerHull(this.map),this.fleet,this.battle,HZ,random,(type,d)=>{
      const event=type==="supplyInbound"?E.SUPPLY_INBOUND:type==="supplyLanded"?E.SUPPLY_LANDED:E.SUPPLY_CLAIMED;
      this.event(event,d.owner??0,d.id,d.owner?SUPPLY.xp:0,this.serverTick);
    });
    this.drops=this.supplies?.drops??[];
    this.fleet.survey(this.nav.nodes);
    this.pads=this.warmupEnd?this.vehicles.map(v=>({...v,ai:{...v.ai}})):null;
    this.points=this.map.hardpoints.map(([x,y,z])=>({x,y,z}));
    this.fill();
  }
  fetch(request) {
    const path=new URL(request.url).pathname;
    if (path==="/ping") return new Response(null,{status:204});
    const match=codePattern.exec(path);
    const policy=JSON.parse(request.headers.get("X-Fps-Policy")||"null");
    if (!match) return new Response("Invalid room",{status:404});
    this.warmupSeconds??=WARMUP;
    if (!this.map || (this.ended && !this.clients.size && !this.reserved()) || (this.idleSince!=null && this.now()-this.idleSince>=IDLE))
      this.configure({map:match[1],mode:match[2],room:match[3],targetPlayers:Number(this.env?.FPS_TARGET)||undefined,
        maxPlayers:Number(this.env?.FPS_MAX)||undefined,
        ...(policy && {...policy,targetPlayers:policy.maxPlayers})});
    if (this.clients.size>=this.maxPlayers+16) return new Response("Full",{status:409});
    const [client,server]=Object.values(new WebSocketPair());
    server.accept();
    this.connect(server,{privacy:JSON.parse(request.headers.get("X-Fps-Privacy")||"null"),key:request.headers.get("X-Fps-Player")});
    server.addEventListener("message",e=>this.receive(server,e.data));
    server.addEventListener("close",e=>this.disconnect(server,1000,"",e.code===1000 && e.reason==="Leave match"));
    server.addEventListener("error",()=>this.disconnect(server,1011,"Connection error"));
    if (!this.timer) {
      // Schedule against the original epoch so timer rounding and send time
      // do not accumulate into a slower simulation under a full lobby.
      const dt=1000/(this.rate||HZ);
      let deadline=this.now()+dt;
      const advance=()=>{
        // Nobody could play on, or start the clock again, in a room whose timer died.
        try { this.tick(); } catch (error) {
          if (!this.faulty) console.error("Room tick failed",error);
          this.faulty=true;
        }
        if (!this.clients.size) return;
        const now=this.now();
        deadline=Math.max(deadline+dt,now-dt*(this.rate?4:1));
        this.timer=setTimeout(advance,Math.max(0,deadline-now));
      };
      this.timer=setTimeout(advance,dt);
    }
    return new Response(null,{status:101,webSocket:client,headers:request.headers.get("Sec-WebSocket-Protocol")==="bz1"?{"Sec-WebSocket-Protocol":"bz1"}:{}});
  }
  // allView is a trusted host grant. A public HELLO cannot grant itself team chat.
  connect(socket,{allView=false,privacy=null,key=null}={}) {
    this.expire();
    if (this.ended && !this.players.length) this.configure({map:this.layout,mode:this.mode,room:this.room,
      rules:this.rules,visibility:this.visibility,targetPlayers:this.targetPlayers,maxPlayers:this.maxPlayers,botFill:this.botFill,voiceMode:this.voiceMode,now:this.now,random:this.random});
    clearTimeout(this.graceTimer); this.graceTimer=null;
    this.idleSince=null;
    this.clients.set(socket,{socket,joined:false,allView,privacy,key,enabled:0,channel:0,speaking:0,
      links:new Map(),muted:new Set(),stamp:this.now(),credit:100,rx:{},last:this.now()});
  }
  disconnect(socket,code=1000,reason="",leave=false) {
    const c=this.clients.get(socket);
    if (!c) return;
    this.clients.delete(socket);
    if (c.enabled) this.voiceState(c,{enabled:0,channel:c.channel,speaking:0});
    for (const other of this.clients.values()) other.muted.delete(c.voiceId);
    if (c.player && c.player.socket===socket) {
      const p=c.player;
      if (p.ride) this.fleet.exit(p,true);
      p.socket=null; p.until=this.now()+(leave?0:GRACE);
      p.input.moveX=p.input.moveZ=p.input.buttons=0;
      // A seat asked for just before the line broke is not wanted on the way back.
      p.pendingButtons=p.vehicle=0;
      p.away=true;
    }
    if (leave) this.expire();
    if (c.joined) this.heartbeat();
    if (this.rotation) this.announceNext();
    try { socket.close(code,reason); } catch {}
    if (!this.clients.size) {
      clearTimeout(this.timer); this.timer=null; this.idleSince=this.now();
      if (this.env && !this.ended && this.sessions.size)
        this.graceTimer=setTimeout(()=>this.expire(),GRACE);
    }
  }
  // Is a place still held for somebody whose line dropped?
  reserved() {
    const now=this.now();
    for (const p of this.sessions.values()) if (!p.socket && p.until>now) return true;
    return false;
  }
  // Alive, but away. A room holds this place, so the squad is not beaten yet.
  absent(test) {
    for (const p of this.players) if (p.away && p.hp>0 && test(p)) return true;
    return false;
  }
  expire() {
    const now=this.now();
    let changed=false;
    for (const [key,p] of this.sessions) if (!p.socket && p.until<=now) {
      this.sessions.delete(key);
      const i=this.players.indexOf(p);
      if (i<0) continue;
      if (this.br && this.botFill) { p.isBot=true; p.away=false; p.name="Bento-"+p.id; }
      else this.players.splice(i,1);
      changed=true;
    }
    if (changed) { this.fill(); this.roster(); this.heartbeat(); }
    if (this.idleSince!=null && now-this.idleSince>=IDLE) {
      this.players.length=0; this.sessions.clear(); this.frags.length=this.rounds.length=this.smokes.length=0; this.grid.clear();
      this.ended=true;
    }
  }
  send(c,bytes) {
    try { c.socket.send(bytes); } catch { this.disconnect(c.socket,1011,"Lost connection"); }
  }
  broadcast(data) {
    for (const c of this.clients.values()) if (c.joined) this.send(c,data);
  }
  event(event,actor=0,target=0,value=0,seq=0,pos=null,zone=0) {
    const p=this.eventData, v=this.events[event===E.PROJECTILE?3:event===E.SMOKE_DEPLOY?2:pos?1:0];
    p.event=event; p.zone=zone; p.actor=actor; p.target=target; p.value=value; p.seq=seq;
    if (pos) { p.x=pos.x; p.y=pos.y; p.z=pos.z; p.radius=pos.radius; p.duration=pos.duration; p.vx=pos.vx; p.vy=pos.vy; p.vz=pos.vz; }
    wire.writeEvent(v,p);
    if (event===E.SUPPLY_INBOUND || event===E.SUPPLY_LANDED || event===E.SUPPLY_CLAIMED) {
      for (const c of this.clients.values()) if (c.joined && c.supplies) this.send(c,v.buffer);
    } else this.broadcast(v.buffer);
  }
  roster() {
    this.names=this.players.map(({id,name})=>({id,name}));
    this.broadcast(wire.encodePacket({type:wire.MSG_S2C_EVENT,event:E.ROSTER_UPDATE,roster:this.names}));
  }
  team(preferred=0) {
    if (this.solo) return 0;
    let a=0,b=0;
    for (const p of this.players) if (p.team===1) a++; else b++;
    if (preferred && (preferred===1?a:b)<Math.ceil(this.maxPlayers/2)) return preferred;
    return a<=b?1:2;
  }
  nextId() {
    let id=1;
    while (this.players.some(p=>p.id===id)) id++;
    return id;
  }
  fill() {
    const total=this.br || this.terms.botCount==="auto"?this.targetPlayers:Math.min(this.maxPlayers,this.targetPlayers+this.players.filter(p=>!p.isBot).length);
    while (this.players.length<total) {
      const id=this.nextId(), p=makePlayer(id,this.br?squadOf(id-1,this.squadSize):this.team(),true);
      this.players.push(p); this.spawn(p);
    }
    if (this.br) this.battle.count();
  }
  equip(p,data,announce=true) {
    const mode=this.terms.weapons;
    const primary=primaryAllowed(mode,data.primary)?data.primary:mode==="snipers"?3:1;
    build(p,primary,data.secondary,primary===data.primary?data.attachments:0,data.secondaryAttachments);
    p.operatorId=data.operatorId; p.queued=null; p.burst=0;
    p.weapon=mode==="knives"?wire.KNIFE:mode==="pistols"?4:p.primary;
    if (announce) this.event(E.LOADOUT,p.id,p.primary,p.attachments,p.secondary|(p.secondaryAttachments<<8)|(p.operatorId<<20));
  }
  claimSupply(p) {
    const t=this.serverTick;
    if (this.ended || !this.supplies?.claim(p,t)) return false;
    p.hp=this.terms.health; p.mag=p.stats.mag; p.pistol=p.sidearm.mag;
    p.grenade=2; p.reloadEnd=0; p.score+=SUPPLY.xp;
    p.shieldEnd=p.boostEnd=t+SUPPLY.boost*HZ;
    return true;
  }
  // Practice is over. Everybody starts from nothing, high above the map.
  deploy() {
    const t=this.serverTick;
    this.warmupEnd=this.ring.warmup=0; this.dropStart=t; this.first=false;
    this.frags.length=this.rounds.length=0;
    for (const p of this.players) {
      this.fleet.detach(p);
      p.kills=p.deaths=p.streak=p.assists=p.score=p.tier=p.abilityReady=p.hp=0;
    }
    this.vehicles.forEach((v,i)=>Object.assign(v,this.pads[i],{ai:{...this.pads[i].ai},seats:[null,null,null,null]}));
    this.storm(0);
    for (const p of this.players) this.spawn(p);
    this.battle.count(); this.heartbeat();
    for (const c of this.clients.values()) c.full=true;
  }
  // A person came in: a little longer for whoever follows, but no waiting in a full room.
  hurry() {
    let people=0;
    for (const p of this.players) if (!p.isBot) people++;
    this.warmupEnd=people>=(this.targetPlayers||this.maxPlayers) ? Math.min(this.warmupEnd,this.serverTick+WARMUP_FULL*HZ) :
      people>1 ? Math.max(this.warmupEnd,Math.min(WARMUP_MAX*HZ,this.warmupEnd+1.5*HZ)) : this.warmupEnd;
  }
  // Past the shore there is no ground to land on. Nothing protects from that, not even a drop shield.
  drown(p) {
    if (this.warmupEnd) return this.spawn(p);
    p.shieldEnd=p.dropEnd=0;
    this.damage(null,p,p.hp);
  }
  // Whoever attacks gives up what protected the drop.
  expose(p) { if (p.dropEnd>this.serverTick) p.dropEnd=p.shieldEnd=0; }
  spawn(p,anchor) {
    let high=null;
    if (this.br) this.storm();   // the battle's own clock may just have run
    const hull=playerHull(this.map), sky=this.br && hull && (anchor || this.staged && !this.warmupEnd);
    if (sky) high=anchor?airRedeploy(this.spawnGround,this.ring,anchor,p.id):
      squadDrop(this.spawnGround,[this.map.width,this.map.depth],p.team-1,Math.ceil(this.players.length/this.squadSize),(p.id-1)%this.squadSize,this.squadSize,hull);
    if (p.queued) this.equip(p,p.queued);
    else if (this.terms.weapons) this.equip(p,p,false);
    const spawns=this.map.teams?.[p.team]??this.map.spawns;
    if (high) { p.x=high.x; p.y=high.y; p.z=high.z; p.bound=high.site; }
    else if (this.br) {
      const ground=this.spawnGround, lead=anchor??ground[(p.team*137)%ground.length];
      const node=landing(anchor?this.landings:ground,this.players,this.ring,lead,this.covers,this.fleet)??lead;
      p.x=node.x; p.z=node.z; p.y=anchor || this.warmupEnd?node.y:9+(p.id%5);
    } else {
      let best=-1, index=0;
      for (let j=0;j<spawns.length;j++) {
        const [x,y,z]=spawns[j];
        if (this.fleet.occupied(x,y,z)) continue;
        if (this.covers.some(({box})=>overlaps(box,x,z) && y<box[4] && y+1.8>box[1])) continue;
        if (!this.map.teams && p.team && (p.team===1?z>0:z<0)) continue;
        let dist=Infinity;
        for (const q of this.players) if (q!==p && q.hp>0) dist=Math.min(dist,(x-q.x)**2+(z-q.z)**2);
        if (dist>best) { best=dist; index=j; }
      }
      [p.x,p.y,p.z]=spawns[index];
      if (best<1) {
        for (const node of this.spawnGround) {
          const side=this.map.across?node.x:node.z;
          if (p.team && (p.team===1?side>0:side<0)) continue;
          if (this.fleet.occupied(node.x,node.y,node.z) || this.covers.some(({box})=>overlaps(box,node.x,node.z))) continue;
          if (this.players.some(q=>q!==p && q.hp && distance2(q,node)<2)) continue;
          p.x=node.x; p.y=node.y; p.z=node.z; break;
        }
      }
    }
    p.input.moveX=p.input.moveZ=p.input.buttons=p.pendingButtons=0;
    stow(p); p.vehicle=0;
    p.fieldDrop=null; p.fieldUntil=p.boostEnd=0; p.shieldEnd=p.dropEnd=high && this.staged?this.serverTick+Math.round(SKY.shield*HZ):0;
    p.spawnX=p.x; p.spawnZ=p.z; p.spawnY=p.y; p.engaged=false; p.rounds=0;
    p.hp=this.terms.health; p.stimEnd=0; p.stim=false; p.crouch=false; p.grace=p.buffer=p.slide=p.slideCooldown=p.vx=p.vy=p.vz=p.previousButtons=0;
    p.ledger.fill(0); p.respawn=p.redeployAt=0; p.eliminated=false;
    p.grounded=!high && (!this.br || !!anchor || !!this.warmupEnd); p.yaw=this.map.across?(p.x<0?-Math.PI/2:Math.PI/2):p.z<0?Math.PI:0; p.pitch=0;
    p.weapon=this.terms.weapons==="knives"?wire.KNIFE:this.terms.weapons==="pistols"?4:p.primary; p.mag=p.stats.mag; p.pistol=p.sidearm.mag; p.grenade=2; p.burst=0;
    p.reloadEnd=p.radar=p.fireUntil=p.nextShot=0; p.life=this.serverTick; p.blindUntil=0; p.target=null; p.uavUntil=0;
    p.history.fill(0); savePosition(p,this.serverTick);
  }
  dropClosed() {
    return this.br && this.dropStart!==null && this.serverTick-this.dropStart>20*HZ;
  }
  // Seat policy survives reconnects, including a resume without a grant.
  admit(c,seat,resuming) {
    if (!seat) {
      if (!this.players.some(p=>!p.isBot && p.privacy?.allowSpectators===false)) return true;
      this.disconnect(c.socket,4003,"Spectating disabled");
      return false;
    }
    if (resuming) c.privacy=seat.privacy;
    else { seat.privacy=c.privacy; seat.spare=null; }
    if (c.key || !resuming) seat.key=c.key;
    if (seat.privacy?.allowSpectators===false) {
      for (const watcher of this.clients.values()) if (watcher.joined && !watcher.player)
        this.disconnect(watcher.socket,4003,"Spectating disabled");
    }
    return true;
  }
  // The place this person still holds, if they arrive without a resume token:
  // their first welcome was lost, or they reloaded the page. The key is the
  // access grant or the room-scoped alias, both checked at the edge.
  held(c) {
    const now=this.now(), peer=c.privacy?.peer;
    for (const p of this.sessions.values()) {
      if (!(c.key && p.key===c.key) && !(peer && p.privacy?.peer===peer)) continue;
      // An open line that has gone quiet is dead. A second tab is not.
      const last=p.socket && this.clients.get(p.socket)?.last;
      if (p.socket?now-last>SILENT:p.until>now) return p;
    }
    return null;
  }
  // Each welcome carries a new resume token. If it never arrived, the person
  // comes back with the token before it, which works until they are heard from.
  resume(c,msg) {
    let data=msg, held=null;
    if (msg.type===wire.MSG_C2S_HELLO) {
      held=msg.spectate?null:this.held(c);
      if (held) data={type:wire.MSG_C2S_RESUME,resumeToken:held.token,supplies:msg.supplies};
    } else if (!this.sessions.has(msg.resumeToken)) {
      for (const p of this.sessions.values()) if (p.spare===msg.resumeToken && (!p.socket || this.now()-p.resumedAt>300))
        data={type:wire.MSG_C2S_RESUME,resumeToken:p.token};
    }
    const next=held && {primary:msg.primary,secondary:msg.secondary,attachments:msg.attachments,
      secondaryAttachments:msg.secondaryAttachments,operatorId:msg.operatorId};
    this.join(c,data);
    const p=c.player;
    if (!p || p.socket!==c.socket) return;
    if (data.type===wire.MSG_C2S_RESUME) { p.spare=msg.resumeToken??null; p.resumedAt=this.now(); }
    // A reloaded page counts its inputs from one again.
    if (held) p.seq=p.shotSeq=p.ackSeq=0;
    if (next && Object.keys(next).some(k=>next[k]!==p[k])) p.queued=next;
  }
  displayName(c,name) {
    const p=c.privacy;
    if (p?.showPublicHandle && p.handle) return "@"+p.handle;
    return name?.includes("@")?"Operator":name;
  }
  join(c,data) {
    // The break after a match keeps every place. Somebody new can only start the next round.
    if (this.ended && !(this.rotation && data.type===wire.MSG_C2S_RESUME && this.sessions.has(data.resumeToken))) {
      if (!this.rotation || this.leader()) return this.disconnect(c.socket,4004,"Match ended");
      this.rotate();
    }
    let p;
    if (data.type===wire.MSG_C2S_RESUME) {
      p=this.sessions.get(data.resumeToken);
      if (!p || (!p.socket && p.until<=this.now())) return this.disconnect(c.socket,4001,"Session expired");
      if (p.socket) this.disconnect(p.socket,4002,"Session moved");
      this.sessions.delete(p.token);
    } else if (!data.spectate) {
      if (this.dropClosed()) return this.disconnect(c.socket,4003,"Drop closed");
      // A short-code host selects the drop once. Directory policy always wins.
      if (this.br && !managedRoom.test(this.room) && data.squadSize && !this.sessions.size && !this.dropConfigured) {
        this.configure({map:this.layout,mode:this.mode,room:this.room,targetPlayers:data.combatants,
          maxPlayers:Math.min(this.maxPlayers,data.combatants),rules:{...this.rules,squadSize:data.squadSize},voiceMode:this.voiceMode,
          botFill:this.botFill,now:this.now,random:this.random});
      }
      this.dropConfigured=true;
      let bot=this.br ? this.players.find(q=>q.isBot && q.hp>0) :
        this.players.find(q=>q.isBot && (!data.team || q.team===data.team))??this.players.find(q=>q.isBot);
      if (this.br && !bot && this.players.some(q=>q.isBot)) return this.disconnect(c.socket,4003,"Drop closed");
      if (!bot && this.players.length>=this.maxPlayers) return this.disconnect(c.socket,4003,"Full");
      if (!this.br && this.terms.botCount!=="auto" && this.players.length<this.maxPlayers) bot=null;
      if (bot) this.players.splice(this.players.indexOf(bot),1);
      const id=bot?.id??this.nextId();
      p=makePlayer(id,this.br?squadOf(id-1,this.squadSize):this.team(data.team),false);
      p.name=this.displayName(c,data.name); p.operatorId=data.operatorId; build(p,data.primary,data.secondary,data.attachments,data.secondaryAttachments);
      this.players.push(p); this.spawn(p); if (slotAllowed(this.terms.weapons,data.weaponSlot)) p.weapon=data.weaponSlot;
      if (this.br ? this.players.some(q=>q.team!==p.team) : this.players.length>=2) {
        if (this.warmupEnd) this.hurry(); else this.dropStart??=this.serverTick;
      }
    } else if ([...this.clients.values()].filter(q=>q.joined&&!q.player).length>=16) {
      return this.disconnect(c.socket,4003,"Spectators full");
    }
    if (!this.admit(c,p,data.type===wire.MSG_C2S_RESUME)) return;
    if (p) {
      p.away=false; savePosition(p,this.serverTick); p.socket=c.socket; p.token=token(); this.sessions.set(p.token,p);
      c.player=p;
    }
    c.supplies=data.supplies??p?.supplies??false;
    if (p) p.supplies=c.supplies;
    this.roster();
    c.voiceId=p?.id??wire.MAX_PLAYERS+1;
    if (!p) while (this.peer(c.voiceId)) c.voiceId++;
    c.joined=true;
    this.welcome(c);
    if (this.ended) {
      this.snapshots();
      this.send(c,wire.encodePacket({type:wire.MSG_S2C_EVENT,event:E.MATCH_END,actor:this.winner??0,
        value:Math.max(this.alphaScore,this.bravoScore)}));
      this.announceNext();
    }
    this.heartbeat();
  }
  welcome(c) {
    const p=c.player;
    this.send(c,wire.encodePacket({type:wire.MSG_S2C_WELCOME,playerId:p?.id??0,team:p?.team??0,
      serverTick:this.serverTick,mapId:this.map.id,mode:this.mode,roomCode:this.room,resumeToken:p?.token,roster:this.names}));
    // Cold-path build sync lets a new spectator render both weapons and every fitting.
    for (const q of this.players) {
      const msg=wire.encodePacket({type:wire.MSG_S2C_EVENT,event:E.LOADOUT,actor:q.id,target:q.primary,
        value:q.attachments,seq:q.secondary|(q.secondaryAttachments<<8)|(q.operatorId<<20)});
      if (q===p) this.broadcast(msg); else this.send(c,msg);
    }
    if (this.mode==="domination") this.send(c,wire.encodePacket({type:wire.MSG_S2C_EVENT,
      event:E.ZONES,value:this.zoneMask??0}));
    for (const {event,end} of this.covers) this.send(c,wire.encodePacket({...event,duration:(end-this.serverTick)/HZ}));
    for (const cloud of this.smokes) this.send(c,wire.encodePacket({type:wire.MSG_S2C_EVENT,
      event:E.SMOKE_DEPLOY,actor:cloud.actor,x:cloud.x,y:cloud.y,z:cloud.z,radius:cloud.radius,
      duration:(cloud.end-this.serverTick)/HZ}));
    c.full=true;
  }
  heartbeat() {
    if (!this.env?.FPS_DIRECTORY || !managedRoom.test(this.room)) return;
    const botCount=this.players.filter(p=>p.isBot).length;
    const reserved=this.players.filter(p=>!p.isBot && !p.socket).length;
    const data={roomId:this.room,map:this.map.id,mode:this.mode,squadSize:this.squadSize,botCount,reserved,difficulty:this.terms.difficulty,botFill:this.botFill,
      humanCount:this.players.length-botCount-reserved,closed:this.ended || this.dropClosed()};
    // Coalesce bursts and serialize updates so older counts cannot arrive last.
    this.pendingBeat=data;
    if (this.sendingBeat) return;
    this.sendingBeat=true;
    const send=async()=>{
      while (this.pendingBeat) {
        const update=this.pendingBeat;
        this.pendingBeat=null;
        try { await internalDirectory(this.env,"heartbeat",update); } catch { /* Retry on the next beat. */ }
      }
      this.sendingBeat=false;
    };
    void send();
  }
  chat(c,msg,now) {
    const p=c.player;
    if (!p || (this.br && !p.hp) || !msg.text || (msg.channel===wire.CHAT.TEAM && !p.team)) return;
    const times=p.chatTimes??=[];
    while (times.length && times[0]<=now-5000) times.shift();
    if (times.length>=4) return;
    times.push(now);
    const frame=wire.encodePacket({type:wire.MSG_S2C_CHAT,senderId:p.id,senderTeam:p.team,
      senderName:wire.cleanChat(p.name)||"Player",channel:msg.channel,text:msg.text,ts:now});
    for (const q of this.clients.values()) {
      if (q.joined && (msg.channel===wire.CHAT.ALL || q.player?.team===p.team || (!q.player && q.allView)))
        this.send(q,frame);
    }
  }
  peer(id) {
    for (const c of this.clients.values()) if (c.joined && c.voiceId===id) return c;
  }
  maySpeak(c) {
    return !!c.player && (!this.br || !!c.player.hp);
  }
  // Open voice is directional. A team-only opponent may answer an open
  // offer as a listener, but must never publish audio back on that connection.
  voiceAllowed(a,b) {
    switch (a.privacy?.voicePrivacy) {
      case "muted": return false;
      case "team": return !!a.player?.team && a.player.team===b.player?.team;
      case "friends": return !!b.privacy?.peer && a.privacy.contacts?.includes(b.privacy.peer);
      default: return true;
    }
  }
  canTalk(from,to) {
    return from.enabled && to.enabled && this.maySpeak(from) &&
      this.voiceAllowed(from,to) && this.voiceAllowed(to,from) &&
      !from.muted.has(to.voiceId) && !to.muted.has(from.voiceId) &&
      (from.channel===wire.VOICE.ALL || (from.player.team && from.player.team===to.player?.team));
  }
  sendVoiceState(to,from) {
    const self=to===from, canSend=!!this.canTalk(to,from), canReceive=!!this.canTalk(from,to);
    const enabled=self?from.enabled:+(canSend || canReceive);
    this.send(to,wire.encodePacket({type:wire.MSG_S2C_VOICE_STATE,senderId:from.voiceId,
      senderTeam:from.player?.team??0,enabled,channel:from.channel,speaking:self||canReceive?from.speaking:0,
      canSend:+canSend,canReceive:+canReceive,self:+self,version:to.links.get(from.voiceId)??0}));
  }
  syncPair(a,b) {
    if (this.canTalk(a,b) || this.canTalk(b,a)) {
      const version=++this.voiceVersion;
      a.links.set(b.voiceId,version); b.links.set(a.voiceId,version);
    } else {
      if (!a.links.has(b.voiceId)) return;
      a.links.delete(b.voiceId); b.links.delete(a.voiceId);
    }
    if (this.clients.has(a.socket)) this.sendVoiceState(a,b);
    if (this.clients.has(b.socket)) this.sendVoiceState(b,a);
  }
  voiceState(c,{enabled,channel,speaking}) {
    if (this.voiceMode==="off" || c.privacy?.voicePrivacy==="muted") enabled=speaking=0;
    if (this.voiceMode==="team" || c.privacy?.voicePrivacy==="team") channel=wire.VOICE.TEAM;
    if (!this.maySpeak(c)) speaking=0;
    const changed=c.enabled!==enabled || c.channel!==channel;
    if (!changed && c.speaking===speaking) return;
    c.enabled=enabled; c.channel=channel; c.speaking=speaking;
    if (this.clients.has(c.socket)) this.sendVoiceState(c,c);
    for (const q of this.clients.values()) if (q!==c && q.enabled) {
      if (changed) this.syncPair(c,q);
      else if (this.canTalk(c,q)) this.sendVoiceState(q,c);
    }
  }
  voiceRoute(c,msg) {
    const q=this.peer(msg.targetId);
    if (!q || c===q) return;
    if (msg.type===wire.MSG_C2S_VOICE_MUTE) {
      if (c.muted.has(q.voiceId)===!!msg.muted) return;
      if (msg.muted) c.muted.add(q.voiceId); else c.muted.delete(q.voiceId);
      return this.syncPair(c,q);
    }
    const version=c.links.get(q.voiceId);
    if (!version || (msg.version!==undefined && msg.version!==version)) return;
    const {kind,payload}=msg;
    if (kind==="offer" && !this.canTalk(c,q)) return;
    if (kind==="answer" && !this.canTalk(q,c)) return;
    if (kind!=="ice") {
      // One audio m-line only. A listener may only return recvonly/inactive SDP.
      const media=payload.sdp.match(/^m=.*$/gm);
      if (media?.length!==1 || !media[0].startsWith("m=audio ")) return;
      if (!this.canTalk(c,q) && (!/^a=(recvonly|inactive)$/m.test(payload.sdp) ||
          /^a=(sendrecv|sendonly)$/m.test(payload.sdp))) return;
    }
    const signal={type:wire.MSG_S2C_VOICE_SIGNAL,senderId:c.voiceId,kind,payload,version};
    try { this.send(q,wire.encodePacket(signal)); } catch { /* Over limit after adding version. */ }
  }
  receive(socket,data) {
    const c=this.clients.get(socket);
    if (!c) return;
    const now=this.now();
    if (typeof data==="string" || !data || data.byteLength>wire.MAX_FRAME) return this.disconnect(socket,4000,"Invalid packet");
    const next=readRotation(data);
    if (next) {
      if (!this.rotation || !c.player || c!==this.leader() || (this.world && !["tdm","ffa","hardpoint"].includes(next.mode)) ||
          (this.br && !managedRoom.test(this.room) && !isBattle(next.mode)) ||
          (!this.br && next.mode==="resurgence" && this.maxPlayers<40) ||
          this.maxPlayers>playerCap(next.map,next.mode) || (c.picks??0)>=32) return;
      c.picks=(c.picks??0)+1; c.last=now;
      if (isBattle(next.mode)) next.squadSize??=this.squadSize??defaultSquad(next.mode);
      this.rotation=next;
      if (next.now) this.rotate();
      else this.announceNext();
      return;
    }
    const msg=wire.decodePacket(data,c.rx);
    if (!msg || msg.type>wire.MSG_C2S_ABILITY) return this.disconnect(socket,4000,"Invalid packet");
    // Mesh setup can produce several ICE candidates per peer in one tick.
    // Keep these bursts separate from the movement/fire budget.
    if (msg.type===wire.MSG_C2S_VOICE_SIGNAL && c.enabled) {
      const burst=8*(this.maxPlayers+16);
      c.signalCredit=Math.min(burst,(c.signalCredit??burst)+(now-(c.signalStamp??now))*.05)-1;
      c.signalStamp=now;
      if (c.signalCredit<0) return this.disconnect(socket,4008,"Signal rate limit");
    } else {
      // A line that stalled delivers everything at once when it recovers. Time spent
      // silent, up to eight seconds, pays for that. The average stays the same.
      const earned=Math.min(8000,now-c.stamp)*.075;
      c.credit=Math.max(earned,c.credit>100?c.credit:Math.min(100,c.credit+earned))-1; c.stamp=now;
      if (c.credit<0) return this.disconnect(socket,4008,"Rate limit");
    }
    if (!c.joined) {
      if (msg.type===wire.MSG_C2S_HELLO || msg.type===wire.MSG_C2S_RESUME) return this.resume(c,msg);
      return this.disconnect(socket,4000,"Join first");
    }
    c.last=now;
    if (c.player) c.player.spare=null;
    if (msg.type===wire.MSG_C2S_PING) {
      const pong=c.pong??=new DataView(new ArrayBuffer(5));
      pong.setUint8(0,wire.MSG_S2C_PONG); pong.setUint32(1,msg.timestamp,true);
      return this.send(c,pong.buffer);
    }
    if (msg.type===wire.MSG_C2S_CHAT) return this.chat(c,msg,now);
    if (msg.type===wire.MSG_C2S_VOICE_STATE) return this.voiceState(c,msg);
    if (msg.type===wire.MSG_C2S_VOICE_SIGNAL || msg.type===wire.MSG_C2S_VOICE_MUTE)
      return this.voiceRoute(c,msg);
    const p=c.player;
    if (!p || this.ended) return;
    if (msg.type===wire.MSG_C2S_ABILITY) return this.ability(p);
    if (msg.type===wire.MSG_C2S_LOADOUT) {
      const next={primary:msg.primary,secondary:msg.secondary,attachments:msg.attachments,
        secondaryAttachments:msg.secondaryAttachments,operatorId:msg.operatorId};
      const field=p.fieldUntil>this.serverTick && supplyInReach(p,p.fieldDrop,playerHull(this.map));
      if (!p.hp && !this.br || p.hp && (field || inSpawn(p,(this.serverTick-p.life)/HZ))) this.equip(p,next);
      else if (!this.br) p.queued=next;
      return;
    }
    if (!p.hp || !slotAllowed(this.terms.weapons,msg.weaponSlot) || (msg.weaponSlot!==p.primary && msg.weaponSlot!==4 && msg.weaponSlot!==wire.KNIFE)) return;
    if (msg.type===wire.MSG_C2S_INPUT && msg.seq>p.seq) {
      p.seq=msg.seq; p.lastInput=this.serverTick;
      p.yaw=msg.yaw; p.pitch=msg.pitch;
      if (msg.vehicle && (msg.vehicle!==SUPPLY.action || c.supplies)) p.vehicle=msg.vehicle;
      if (msg.buttons&B.frag && !(p.input.buttons&B.frag)) p.utility=msg.utility??wire.UTILITY.frag;
      p.pendingButtons|=msg.buttons & ~p.input.buttons;
      p.input.moveX=msg.moveX; p.input.moveZ=msg.moveZ; p.input.buttons=msg.buttons;
      if (p.weapon!==msg.weaponSlot) { p.reloadEnd=0; p.burst=0; p.weapon=msg.weaponSlot; }
    } else if (msg.type===wire.MSG_C2S_SHOT && msg.seq>p.shotSeq && msg.seq===p.seq) {
      p.shotSeq=msg.seq;
      this.shoot(p,msg);
    }
  }
  damage(p,q,amount,zone=Z.TORSO,seq=0) {
    const head=zone===Z.HEAD || zone===true;
    if (this.ended || !q.hp || q.away || p && p!==q && (q.shieldEnd>this.serverTick || this.br && p.team===q.team) || (this.terms.headshots && p && !head)) return;
    if (p!==q && q.dropEnd>this.serverTick && q.shieldEnd>this.serverTick) return;
    // In the warmup it stings and it shows, but it neither kills nor counts.
    if (this.warmupEnd) {
      amount=Math.min(amount,q.hp-1);
      q.hp-=Math.round(amount); q.regenAt=this.serverTick+HZ; q.healUnits=0;
      if (p) this.event(head?E.HEADSHOT:E.HIT_CONFIRM,p.id,q.id,Math.round(amount),seq,null,zone);
      return;
    }
    q.engaged=true; if (p) p.engaged=true;
    const hp=Math.min(q.hp,Math.round(amount));
    if (!hp) return;
    q.hp-=hp; q.regenAt=this.serverTick+4.5*HZ; q.healUnits=0;
    if (p && p!==q) q.ledger[p.id]=this.serverTick+1;
    if (p) this.event(head?E.HEADSHOT:E.HIT_CONFIRM,p.id,q.id,hp,seq,null,zone);
    if (q.hp) return;
    this.fleet.detach(q);
    const listener=this.br && this.clients.get(q.socket);
    // Revoke live senders now. On the elimination snapshot the controller
    // releases its mic and can rejoin with listener permissions only.
    if (listener?.enabled) this.voiceState(listener,{enabled:0,channel:listener.channel,speaking:0});
    q.deaths++; q.streak=0; q.respawn=this.serverTick+HZ*this.terms.respawn;
    q.input.buttons=q.input.moveX=q.input.moveZ=q.pendingButtons=0;
    const kill=p && p!==q && (this.solo || p.team!==q.team);
    const flags=kill ? (!this.first?2:0) | (p.slide?4:0) |
      (distance2(p,q)+(p.y-q.y)**2>35**2?8:0) | (!p.grounded?16:0) | ((p.streak+1)<<5) : 0;
    this.event(E.KILL,p?.id,q.id,flags|+head,seq,null,zone);
    if (this.br) {
      // A teammate whose line dropped is still in the match and can be redeployed to.
      const mates=this.players.filter(m=>m.away && m.hp>0 && m.team===q.team);
      for (const m of mates) m.away=false;
      this.battle.death(q,p,this.serverTick);
      for (const m of mates) m.away=true;
    }
    if (!kill) return;
    this.first=true;
    p.kills++; p.streak++; p.score+=head?125:100;
    if (this.br) this.battle.reduce(p,4,this.serverTick);
    for (const a of this.players) {
      const hit=q.ledger[a.id];
      if (hit && a!==p && this.serverTick+1-hit<8*HZ && (this.solo || a.team!==q.team)) {
        a.assists++; a.score+=40;
        this.event(E.ASSIST,a.id,q.id,40);
        if (this.br) this.battle.reduce(a,2,this.serverTick);
      }
    }
    if (this.br && p.tier<3) {
      p.tier++;
      this.event(E.LOOT,p.id,q.id,p.tier);
    }
    if (this.terms.abilities && p.streak%3===0) {
      this.event(E.KILLSTREAK,p.id,0,p.streak);
      p.uavUntil=this.serverTick+HZ*20;
    }
    if (this.mode==="tdm") {
      if (p.team===1) this.alphaScore++; else this.bravoScore++;
      if (Math.max(this.alphaScore,this.bravoScore)>=this.terms.goal) this.finish(p.team);
    } else if (this.mode==="ffa" && p.kills>=this.terms.goal) this.finish(p.id);
  }
  reload(p) {
    const w=p.weapon===4?p.sidearm:p.stats;
    const remaining=p.weapon===4?p.pistol:p.mag;
    if (!p.reloadEnd && remaining<w.mag) {
      const ticks=w.shellReload?Math.ceil((w.reloadStart+w.reload*(w.mag-remaining)+w.reloadEnd)*HZ):
        remaining?w.reloadTicks:w.emptyTicks;
      const duration=p.boostEnd>this.serverTick?Math.ceil(ticks*.65):ticks;
      p.reloadEnd=this.serverTick+duration;
      this.event(E.RELOAD,p.id,p.weapon,duration);
    }
  }
  shoot(p,s) {
    const t=this.serverTick;
    if (p.ride && !p.seat || this.ended || p.away || !p.hp || p.weapon!==s.weaponSlot || t<p.nextShot || p.reloadEnd) return false;
    const y=p.y+(p.crouch?1.1:1.62);
    // Authoritative muzzle prevents peeking through thin cover with a forged origin.
    if ((s.ox-p.x)**2+(s.oy-y)**2+(s.oz-p.z)**2>(p.ride?8:.8)**2) return false;
    const w=p.weapon===4?p.sidearm:p.stats;
    if (p.weapon===wire.KNIFE) { this.melee(p); return true; }
    if (!(p.weapon===4?p.pistol:p.mag)) { this.reload(p); return false; }
    p.shieldEnd=p.dropEnd=0;
    p.engaged=true;
    if (p.weapon===4) p.pistol--; else p.mag--;
    const interval=60*HZ/w.rpm;
    p.nextShot=(p.nextShot>t-1?p.nextShot:t)+interval;
    if (w.burstDelay && ++p.burst===3) { p.nextShot=t+Math.ceil(w.burstDelay*HZ); p.burst=0; }
    p.fireUntil=t+2;
    if (!w.suppressed) p.radar=t+HZ*2;
    if (w.launcher) {
      const g=round("gl40",w.launcher,p.x,y,p.z,s.dx,s.dy,s.dz);
      g.hull=p.ride; g.owner=p; g.scale=1+p.tier*.08; this.rounds.push(g);
      this.event(E.PROJECTILE,p.id,wire.BLAST.gl40,Math.round(g.fuse*HZ),s.seq,g);
      return true;
    }
    const rewind=clamp(s.renderTick,Math.max(0,t-HZ),t);
    const i=rewind%HISTORY*5;
    for (let k=0;k<(w.pellets||1);k++) {
      const spread=k?(w.spreadCone??.10)*w.spread:0;
      let dx=s.dx,dy=s.dy,dz=s.dz;
      if (spread) {
        dx+=(this.random()-.5)*spread; dy+=(this.random()-.5)*spread; dz+=(this.random()-.5)*spread;
      }
      const length=Math.sqrt(dx*dx+dy*dy+dz*dz);
      dx/=length; dy/=length; dz/=length;
      let limit=wallDistance(this.map,p.x,y,p.z,dx,dy,dz,180), target, zone;
      const hull=this.fleet.trace(p.ride,p.x,y,p.z,dx,dy,dz,limit,rewind<t?rewind:null);
      if (hull) limit=hull.t;
      for (const q of this.players) {
        if (q.ride || p===q || q.away || !q.hp || (!this.solo && !this.terms.friendlyFire && p.team===q.team) || rewind<q.life) continue;
        const h=q.history;
        if (!h[i+4]) continue;
        const d=hitDistance(p.x-h[i],y-h[i+1],p.z-h[i+2],dx,dy,dz,h[i+3],this.hit);
        if (d<limit) { limit=d; target=q; zone=this.hit.zone; }
      }
      if (target) {
        this.damage(p,target,weaponDamage(w,zone,limit)*(1+p.tier*.08),zone,s.seq);
      } else if (hull) this.fleet.damage(hull.struck,p,weaponDamage(w,Z.TORSO,limit)*(1+p.tier*.08));
    }
    return true;
  }
  throwGrenade(p,utility,cluster=false) {
    p.engaged=true; this.expose(p);
    const dx=-Math.sin(p.yaw),dz=-Math.cos(p.yaw);
    const d=Math.max(0,wallDistance(this.map,p.x,p.y+1,p.z,dx,0,dz,10)-.2);
    const g={owner:p,utility,cluster,x:p.x+dx*d,y:p.y+.5,z:p.z+dz*d,tick:this.serverTick+78};
    if (p.ride) {
      // Keep the room's grenade arc, projecting the landing point down from a door seat.
      const hull=playerHull(this.map), drop=Math.max(0,-Math.tan(p.pitch));
      const hit=hull.raycast(p.x,p.y+1,p.z,dx,-drop,dz,d,true);
      const range=hit?Math.max(0,hit.t-.1):d;
      g.x=p.x+dx*range; g.z=p.z+dz*range;
      g.y=Math.max(0,hull.ground(g.x,p.y+1,g.z,.1,.1,false))+.1;
    }
    this.frags.push(g);
    // Everybody sees where it lies, so everybody can run from it.
    this.event(E.PROJECTILE,p.id,utility||0,78,p.seq,g);
  }
  ability(p) {
    const t=this.serverTick, id=p.operatorId;
    if (p.ride || !this.terms.abilities || !p.hp || p.away || this.ended || t<p.abilityReady) return false;
    const {cooldown,duration,variant=id}=wire.OPERATORS[id];
    const event={type:wire.MSG_S2C_EVENT,event:E.ABILITY_EVENT,actor:p.id,operatorId:id,
      x:p.x,y:p.y,z:p.z,yaw:p.yaw,seq:t,duration};
    const end=t+duration*HZ;
    switch (variant) {
      case 0:
        p.hp=Math.min(this.terms.health,p.hp+45); p.stimEnd=end; p.stim=true;
        break;
      case 1: {
        const frame=wire.encodePacket(event);
        for (const c of this.clients.values()) {
          const q=c.player;
          if (!q || (p!==q && (!p.team || q.team!==p.team)) || distance2(p,q)+(p.y-q.y)**2>28**2) continue;
          c.scan={x:p.x,y:p.y,z:p.z,end};
          this.send(c,frame);
        }
        break;
      }
      case 2: {
        event.yaw=Math.round(p.yaw/(Math.PI/2))*Math.PI/2;
        event.x-=Math.sin(event.yaw)*2; event.z-=Math.cos(event.yaw)*2;
        const b=coverBox(event);
        if (this.fleet.occupied(event.x,event.y,event.z,null,1.5) || Math.abs(event.x)+(b[3]-b[0])/2>this.map.width/2 ||
            Math.abs(event.z)+(b[5]-b[2])/2>this.map.depth/2 ||
            this.drops.some(d=>d.groundY<b[4] && d.y+1.2>b[1] &&
              d.x>b[0]-1.1 && d.x<b[3]+1.1 && d.z>b[2]-.75 && d.z<b[5]+.75) ||
            this.map.boxes.some(a=>a[3]>b[0] && a[0]<b[3] && a[4]>b[1] && a[1]<b[4] && a[5]>b[2] && a[2]<b[5]) ||
            this.players.some(q=>q.hp && q.y<b[4] && q.y+1.8>b[1] && overlaps(b,q.x,q.z))) return false;
        this.map.boxes.push(b); this.covers.push({event,end,box:b});
        break;
      }
      case 3: {
        const moving=t-p.lastInput<=8 && Math.hypot(p.input.moveX,p.input.moveZ)>.01;
        const x=moving?p.input.moveX:-Math.sin(p.yaw), z=moving?p.input.moveZ:-Math.cos(p.yaw);
        const step=.125/Math.hypot(x,z);
        // Sweep the standing/crouching hull so thin obstacles also stop a dash.
        for (let i=0;i<52;i++) {
          const nx=p.x+x*step, nz=p.z+z*step;
          if (Math.abs(nx)>this.map.width/2-.32 || Math.abs(nz)>this.map.depth/2-.32 ||
              clearance(this.map,nx,p.y,nz,p.crouch?1.2:1.8)<0) break;
          p.x=nx; p.z=nz;
        }
        if (p.x===event.x && p.z===event.z) return false;
        event.x=p.x; event.z=p.z; savePosition(p,t);
        break;
      }
      case 4:
        this.throwGrenade(p,wire.UTILITY.frag,true);
        break;
    }
    p.engaged=true; p.abilityReady=t+cooldown*HZ;
    if (variant!==1) this.broadcast(wire.encodePacket(event));
    return true;
  }
  actions(p) {
    const edges=p.pendingButtons|0;
    p.pendingButtons=0;
    if (edges&B.reload) this.reload(p);
    if (edges&B.frag && p.grenade && this.terms.weapons!=="knives") {
      p.grenade--;
      this.throwGrenade(p,p.utility);
    }
    if (edges&B.melee && this.serverTick>=p.nextShot) this.melee(p);
  }
  melee(p) {
    p.shieldEnd=p.dropEnd=0;
    p.engaged=true;
    const knife=weapons[wire.KNIFE];
    p.nextShot=this.serverTick+Math.ceil(knife.cooldown*HZ);
    let target, best=knife.range;
    for (const q of this.players) {
      if (!q.hp || q.away || p===q || (!this.solo && !this.terms.friendlyFire && p.team===q.team)) continue;
      const d=Math.sqrt(distance2(p,q)+(p.y-q.y)**2);
      if (d<best && -(q.x-p.x)*Math.sin(p.yaw)-(q.z-p.z)*Math.cos(p.yaw)>=.55*d &&
          visible(this.map,p,q)) { target=q; best=d; }
    }
    if (target) {
      const behind=(p.x-target.x)*Math.sin(target.yaw)+(p.z-target.z)*Math.cos(target.yaw)>best*.55;
      this.damage(p,target,behind?knife.back:knife.damage,Z.TORSO,p.seq);
    }
  }
  grenades() {
    this.clearSmokes();
    while (this.frags.length && this.frags[0].tick<=this.serverTick) {
      const g=this.frags.shift(), p=g.owner;
      if (g.utility===wire.UTILITY.flash) {
        for (const q of this.players) if (q.isBot && q.hp) {
          const d=Math.hypot(g.x-q.x,g.y-q.y-1.5,g.z-q.z);
          if (d<18 && visible(this.map,g,q,null,g.y)) q.blindUntil=this.serverTick+Math.ceil(HZ*(3.7-d*.17));
        }
        this.event(E.FLASH_DETONATE,p.id,0,0,0,g);
        continue;
      }
      if (g.utility===wire.UTILITY.smoke) {
        const cloud={actor:p.id,x:g.x,y:g.y,z:g.z,radius:5.2,duration:14,end:this.serverTick+14*HZ};
        this.smokes.push(cloud);
        this.event(E.SMOKE_DEPLOY,p.id,0,0,0,cloud);
        continue;
      }
      this.event(E.FRAG_EXPLODE,p.id,0,0,0,g);
      this.fleet.splash(p,g.x,g.y,g.z,g.shard?3.5:6.4,g.shard?55:145);
      if (g.cluster) {
        for (let i=0;i<4;i++) {
          const dx=Math.sin(i*Math.PI/2), dz=Math.cos(i*Math.PI/2);
          const d=Math.max(0,wallDistance(this.map,g.x,g.y,g.z,dx,0,dz,3.2)-.1);
          this.frags.push({owner:p,x:g.x+dx*d,y:g.y,z:g.z+dz*d,tick:this.serverTick+12,shard:true});
        }
        this.frags.sort((a,b)=>a.tick-b.tick);
      }
      for (const q of this.players) {
        if (!q.hp || (!this.solo && !this.terms.friendlyFire && p.team===q.team && p!==q)) continue;
        const d=Math.sqrt(distance2(g,q)+(g.y-q.y)**2);
        const radius=g.shard?3.5:6.4;
        if (d<radius && visible(this.map,g,q,null,g.y))
          this.damage(p,q,(g.shard?55:145)*clamp((radius-d)/(radius*.75),0,1),Z.TORSO,wire.blastSeq(wire.BLAST.frag));
      }
    }
  }
  solid=(x,y,z,dx,dy,dz,reach)=>{
    const hull=playerHull(this.map);
    if (hull) return hull.raycast(x,y,z,dx,dy,dz,reach,true);
    const floor=dy<0?Math.max(0,-y/dy):Infinity, d=wallDistance(this.map,x,y,z,dx,dy,dz,reach);
    if (floor<=d && floor<=reach) return {t:floor,nx:0,ny:1,nz:0};
    // Plain boxes carry no normals. Send the round back the way it came.
    return d<reach?{t:d,nx:-dx,ny:-dy,nz:-dz}:null;
  }
  // Launched rounds fly at the match rate inside each room tick. They meet people
  // where they stand now: the shooter leads the target, nobody is rewound.
  launched() {
    for (let i=this.rounds.length-1;i>=0;i--) {
      const g=this.rounds[i], p=g.owner;
      let hit=null;
      for (let n=Math.round(1/(HZ*STEP));n>0 && !hit;n--) {
        g.fuse-=STEP;
        const step=flyRound(g,STEP,this.solid,(x,y,z,dx,dy,dz,reach)=>{
          let best=this.fleet.trace(g.hull,x,y,z,dx,dy,dz,reach);
          if (best) reach=best.t;
          for (const q of this.players) {
            if (q.ride || p===q || q.away || !q.hp || (!this.solo && !this.terms.friendlyFire && p.team===q.team)) continue;
            const d=hitDistance(x-q.x,y-q.y,z-q.z,dx,dy,dz,q.crouch,this.hit);
            if (d<reach) { reach=d; best={t:d,struck:q,zone:this.hit.zone}; }
          }
          return best;
        });
        if (step && step!=="bounce") hit=step;
        else if (g.fuse<=0 || g.y<-8) hit={struck:null};
      }
      if (!hit) continue;
      this.rounds.splice(i,1);
      this.event(E.FRAG_EXPLODE,p.id,wire.BLAST.gl40,0,0,g);
      const seq=wire.blastSeq(wire.BLAST.gl40), {spec,scale}=g;
      this.fleet.splash(p,g.x,g.y,g.z,spec.radius,spec.damage*scale,hit.struck);
      if (hit.struck?.seats) this.fleet.damage(hit.struck,p,spec.direct*scale);
      else if (hit.struck) this.damage(p,hit.struck,spec.direct*scale,this.terms.headshots && hit.zone===Z.HEAD?Z.HEAD:Z.TORSO,seq);
      for (const q of this.players) {
        if (!q.hp || q===hit.struck || (!this.solo && !this.terms.friendlyFire && p.team===q.team && p!==q)) continue;
        const d=Math.hypot(g.x-q.x,g.y-q.y-.9,g.z-q.z);
        if (d<=spec.radius && BURST.gl40.some(lift=>visible(this.map,g,q,null,g.y+lift)))
          this.damage(p,q,blastAt(spec,d)*scale*(p===q?.6:1),Z.TORSO,seq);
      }
    }
  }
  // Where a vehicle should take this bot. A driver without an objective finishes the trip it began.
  bound(p) {
    if (this.br && distance2(p,this.ring)>this.ring.radius**2*.49) return this.ring;
    const n=this.points.length, objective=this.mode==="hardpoint" || this.mode==="domination";
    if (p.ride?.ai.end && !p.seat && !objective) return null;
    const point=this.points[(this.mode==="hardpoint"?this.hardpointIdx:this.mode==="domination"?p.id%3:
      (p.team+Math.floor(this.serverTick/(HZ*28)))%n)%n];
    return this.br && point && distance2(point,this.ring)>this.ring.radius**2*.49?this.ring:point;
  }
  think(p) {
    const t=this.serverTick;
    if (p.previousButtons&DROP || !p.grounded && p.dropEnd>t && !p.engaged) {
      // Fly first, fight on the ground.
      const {input,bound}=p, dx=(bound??p).x-p.x, dz=(bound??p).z-p.z, far=Math.abs(dx)+Math.abs(dz)>1;
      input.moveX=far?dx:0; input.moveZ=far?dz:0; input.buttons=0; p.target=null;
      return;
    }
    // Nobody leaves a practice fight, so it is the most crowded one. Ten decisions a second do for it,
    // and every other bot only runs about.
    const calm=this.warmupEnd && p.id&1;
    if (this.warmupEnd && (p.id+t)%3) return;
    const walk=this.vehicles.length?this.fleet.crew(p,this.bound(p),this.skill.wits,1/HZ,p.target,this.br?this.ring:null):null;
    if (p.ride && !p.seat) { p.target=null; p.input.buttons=p.input.moveX=p.input.moveZ=0; return; }
    if (t<p.blindUntil) {p.target=null; p.input.buttons=0; return;}
    if (this.br && !p.grounded && !p.engaged) return;
    const large=this.players.length>32;
    if (p.target && (!p.target.hp || p.target.away || (!large && !visible(this.map,p,p.target,this.smokes)))) p.target=null;
    if (!calm && ((p.id+t)%6===0 || !large && !p.target)) {
      let target, best=p.role==="Sniper" || p.ride?45**2:26**2;
      let n=0;
      for (const q of this.players) {
        if (!q.hp || q.away || p===q || (!this.solo && p.team===q.team)) continue;
        const d=distance2(p,q);
        if (d<best) { nearby[n]=q; gaps[n++]=d; }
      }
      // Whoever is nearest is looked at first, and the first one in sight is the target.
      while (n) {
        let i=0;
        for (let k=1;k<n;k++) if (gaps[k]<gaps[i]) i=k;
        if (visible(this.map,p,nearby[i],this.smokes)) { target=nearby[i]; break; }
        for (n--;i<n;i++) { nearby[i]=nearby[i+1]; gaps[i]=gaps[i+1]; }
      }
      if (target!==p.target) {
        p.target=target; p.react=t+Math.round(this.skill.react*HZ*(.7+this.random()*.6));
      }
    }
    const q=p.target, input=p.input;
    if (!q && p.weapon===4 && slotAllowed(this.terms.weapons,p.primary)) { p.weapon=p.primary; p.reloadEnd=0; }
    if (p.ride) return this.gunner(p,q);
    const zone=this.mode==="domination" ? p.id%3 : this.mode==="hardpoint" || this.br ? this.hardpointIdx :
      (Math.floor(t/180)+(p.role==="Flanker"?1:0))%3;
    // Hold different sectors until gas forces a rotation. A single
    // hardpoint draws the whole battle into one opening firefight.
    const gas=this.br && distance2(p,this.ring)>this.ring.radius**2*.7;
    const lane=this.br ? (p.team+Math.floor(t/(HZ*28)))%this.nav.paths.length : zone;
    const path=gas?this.nav.center:this.nav.paths[lane];
    if (p.nearX!==p.x || p.nearZ!==p.z || p.nearY!==p.y) {
      p.near=this.nav.nearest(p); p.nearX=p.x; p.nearY=p.y; p.nearZ=p.z;
    }
    const node=p.near, waypoint=path[node.id]||node;
    let dx=waypoint.x-p.x, dz=waypoint.z-p.z;
    if (this.br && !gas && !q && p.role==="Anchor") dx=dz=0;
    input.buttons=B.sprint;
    if (q?.hp && !q.away) {
      const aim=q.ride??q,x=aim.x-p.x,z=aim.z-p.z,d=Math.sqrt(x*x+z*z)||1;
      const strafe=Math.sin(t*.09+p.id);
      const range=p.weapon===wire.KNIFE?.8:p.role==="Rusher"?3:p.role==="Sniper"?18:p.role==="Anchor"?10:6;
      if (this.mode!=="hardpoint" && this.mode!=="domination" && !gas) {
        const advance=clamp((d-range)/4,-1,1);
        dx=(x*advance-z*strafe)/d; dz=(z*advance+x*strafe)/d;
      }
      input.buttons=gas?B.sprint:B.ads;
      if (!gas && (p.hp<45 || p.reloadEnd)) {
        // Retreat towards a nearby covered waypoint while reloading.
        input.buttons=B.crouch;
        for (const n of node.links) if (!visible(this.map,n,q,this.smokes)) { dx=n.x-p.x; dz=n.z-p.z; break; }
      }
      if (this.skill.id==="expert" && !p.slideCooldown && d>10 && t%90===p.id%90) input.buttons=B.sprint|B.crouch;
      if (this.skill.id==="expert" && p.grenade && t>=p.react && d>8 && d<14 && t%90===p.id%90 && this.terms.weapons!=="knives" && visible(this.map,p,q,this.smokes)) {
        p.grenade--; this.throwGrenade(p,p.id%2?wire.UTILITY.flash:wire.UTILITY.smoke);
      }
      const dy=this.lift(p,q);
      p.yaw=Math.atan2(-x,-z); p.pitch=Math.atan2(dy,d);
      if (t>=p.react && t>=p.nextShot && !p.reloadEnd && visible(this.map,p,q,this.smokes)) this.botShot(p,x,dy,z,d);
    } else { p.yaw=Math.atan2(-dx,-dz); p.pitch=0; }
    if (walk || p.chute) {
      // Straight to the seat, or under the chute to open ground. Jump and Crouch would cut the chute.
      const to=walk??p.bound??p;
      dx=to.x-p.x; dz=to.z-p.z;
      if (Math.abs(dx)+Math.abs(dz)<1) dx=dz=0;
      input.buttons=q?input.buttons&~(B.jump|B.crouch):B.sprint;
    } else if (this.vehicles.length && this.fleet.occupied(p.x+dx,p.y,p.z+dz)) [dx,dz]=avoid(this.vehicles,p,dx,dz);
    input.moveX=dx; input.moveZ=dz;
  }
  lift(p,q) {
    const high=this.terms.headshots || (p.id+this.serverTick)%100<this.skill.head*100;
    return (q.ride??q).y+(q.ride?1:high?(q.crouch?1.04:1.64):(q.crouch?.75:1.21))-p.y-(p.crouch?1.1:1.62);
  }
  botShot(p,x,dy,z,d) {
    const t=this.serverTick, s=this.botRay, spread=(p.role==="Sniper"?1.1:2.55)*this.skill.error*p.stats.spread;
    s.ox=p.x; s.oy=p.y+(p.crouch?1.1:1.62); s.oz=p.z;
    s.dx=x/d+(this.random()-.5)*spread; s.dy=dy/d+(this.random()-.5)*spread;
    s.dz=z/d+(this.random()-.5)*spread; s.weaponSlot=p.weapon;
    s.renderTick=t; s.seq=t;
    if (this.shoot(p,s) && ++p.rounds>=this.skill.burst) { p.rounds=0; p.react=t+Math.ceil(this.skill.rest*HZ); }
  }
  // A bot in a passenger seat: sweep the own side, swing onto a target, fire, reload, change weapon.
  gunner(p,q) {
    const t=this.serverTick, v=p.ride, aim=q && (q.ride??q);
    let yaw=v.yaw+(p.seat&1?-1:1)*1.5+Math.sin(t*.03+p.id)*.8, pitch=v.air && !v.grounded?-.35:0, x=0, z=0, d=1, dy=0;
    if (q) {
      x=aim.x-p.x; z=aim.z-p.z; d=Math.sqrt(x*x+z*z)||1; dy=this.lift(p,q);
      yaw=Math.atan2(-x,-z); pitch=Math.atan2(dy,d);
    }
    const off=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw)), top=this.skill.turn/HZ;
    p.yaw+=clamp(off,-top,top); p.pitch+=clamp(pitch-p.pitch,-top,top);
    p.input.moveX=p.input.moveZ=0; p.input.buttons=q?B.ads:0;
    if (p.weapon===wire.KNIFE) return;
    if (p.weapon!==4 && !p.mag && p.pistol && q && d<22 && slotAllowed(this.terms.weapons,4)) { p.weapon=4; p.reloadEnd=0; }
    if (!q && !p.reloadEnd && (p.weapon===4?p.pistol<p.sidearm.mag*.6:p.mag<p.stats.mag*.6)) this.reload(p);
    // Fire once the gun has come round, never before.
    if (q && Math.abs(off)<top+.03 && Math.abs(pitch-p.pitch)<.05 && t>=p.react && t>=p.nextShot && !p.reloadEnd &&
        visible(this.map,p,q,this.smokes)) this.botShot(p,x,dy,z,d);
  }
  objectives() {
    const t=this.serverTick;
    if (this.mode==="hardpoint" || this.mode==="domination") {
      const count=this.mode==="domination"?3:this.map.hardpoints.length;
      this.hardpointIdx=Math.floor(t/(HZ*45))%count;
      for (let i=0;i<count;i++) {
        if (this.mode==="hardpoint" && this.hardpointIdx!==i) continue;
        const point=this.map.hardpoints[i];
        let teams=0;
        for (const p of this.players) if (p.hp && !p.away && Math.abs(p.y-point[1])<1.6 &&
            (p.x-point[0])**2+(p.z-point[2])**2<=(this.map.radii?.[i]??3.8)**2) teams|=p.team;
        if (teams || this.mode==="hardpoint") this.owners[i]=teams===3?0:teams;
        if (t%HZ===0) {
          if (this.owners[i]===1) this.alphaScore++;
          if (this.owners[i]===2) this.bravoScore++;
        }
      }
      this.hardpointOwner=this.owners[this.hardpointIdx];
      if (this.mode==="domination") {
        const mask=this.owners[0]|this.owners[1]<<2|this.owners[2]<<4;
        if (mask!==this.zoneMask) { this.zoneMask=mask; this.event(E.ZONES,0,0,mask); }
      }
      if (Math.max(this.alphaScore,this.bravoScore)>=this.terms.goal)
        this.finish(this.alphaScore===this.bravoScore?0:this.alphaScore>this.bravoScore?1:2);
    }
    if (this.br) {
      if (this.dropStart===null) { this.battle.count(); return; }
      const last=this.battle.resolve(t);
      // The last opponent may only have lost the line. Their place is held for 20 s.
      if (last!==undefined && !this.absent(p=>p.team!==last)) this.finish(last);
      return;
    }
    if (this.timeLeftSec<=0 && !this.ended) {
      if (!this.solo) this.finish(this.alphaScore===this.bravoScore?0:this.alphaScore>this.bravoScore?1:2);
      else {
        let winner=null;
        for (const p of this.players) if ((!this.br || p.hp) && (!winner || p.kills>winner.kills)) winner=p;
        this.finish(winner?.id||0);
      }
    }
  }
  leader() {
    for (const c of this.clients.values()) if (c.joined && c.player) return c;
  }
  announceNext() {
    this.broadcast(rotationPacket(this.rotation,false,this.leader()?.player.id??0));
  }
  intermission(difficulty) {
    this.over=0;
    for (const c of this.clients.values()) c.picks=0;
    this.rotation=nextMatch(this.map.id,this.mode,this.botFill?difficulty:"off",this.squadSize);
    if (this.maxPlayers>playerCap(this.rotation.map,this.mode)) this.rotation.map=this.map.id;
    this.announceNext();
  }
  // Retain sockets and mute lists. Re-evaluate voice permissions after a side change.
  voicePermissions() {
    const allowed=new Set();
    for (const a of this.clients.values()) if (a.enabled) {
      for (const b of this.clients.values()) if (a!==b && this.canTalk(a,b)) allowed.add(a.voiceId*256+b.voiceId);
    }
    return allowed;
  }
  resumeSquad(before) {
    this.rotation=null;
    this.roster();
    const voice=[];
    for (const c of this.clients.values()) if (c.joined) {
      this.welcome(c);
      if (c.enabled) {
        this.sendVoiceState(c,c);
        for (const other of voice) {
          if (before.has(c.voiceId*256+other.voiceId)!==!!this.canTalk(c,other) ||
              before.has(other.voiceId*256+c.voiceId)!==!!this.canTalk(other,c)) this.syncPair(c,other);
        }
        voice.push(c);
      }
    }
    this.heartbeat();
  }
  rotate() {
    const {map,mode,difficulty,swap,squadSize}=this.rotation;
    const wasBattle=this.br, people=this.players.filter(p=>!p.isBot), version=this.voiceVersion, before=this.voicePermissions();
    const rules={...this.rules,difficulty};
    if (isBattle(mode)) rules.squadSize=squadSize??defaultSquad(mode);
    else delete rules.squadSize;
    this.configure({map,mode,room:this.room,rules,maxPlayers:this.maxPlayers,
      targetPlayers:wasBattle && this.botFill && isBattle(mode)?this.targetPlayers:this.maxPlayers,botFill:difficulty!=="off",voiceMode:this.voiceMode,visibility:this.visibility,
      now:this.now,random:this.random});
    this.voiceVersion=version; this.dropConfigured=true;
    this.players.length=0;
    for (const p of people) {
      const side=!wasBattle && p.team?(swap?3-p.team:p.team):this.team();
      const fresh=makePlayer(p.id,this.br?squadOf(p.id-1,this.squadSize):this.solo?0:side,false);
      this.equip(fresh,p.queued??p,false);
      Object.assign(fresh,{name:p.name,privacy:p.privacy,token:p.token,socket:p.socket,away:p.away,until:p.until,key:p.key,spare:p.spare,resumedAt:p.resumedAt,chatTimes:p.chatTimes,supplies:p.supplies});
      this.sessions.set(p.token,fresh);
      if (p.socket) this.clients.get(p.socket).player=fresh;
      this.players.push(fresh);
      this.spawn(fresh);
    }
    this.fill();
    if (this.br ? this.ring.squads>1 && !this.warmupEnd : this.players.length>=2) this.dropStart??=0;
    this.resumeSquad(before);
    this.snapshots();
  }
  finish(winner) {
    if (this.ended) return;
    this.ended=true; this.winner=winner; this.heartbeat();
    this.event(E.MATCH_END,winner,0,Math.max(this.alphaScore,this.bravoScore));
    this.intermission(this.terms.difficulty);
  }
  clearCovers() {
    while (this.covers.length && this.covers[0].end<=this.serverTick) {
      const {box}=this.covers.shift();
      this.map.boxes.splice(this.map.boxes.indexOf(box),1);
    }
  }
  clearSmokes() {
    while (this.smokes.length && this.smokes[0].end<=this.serverTick) this.smokes.shift();
  }
  /** What the clock of a frame shows: the match, then the break. Rounded up, so the
   * number changes at the very moment that many seconds are left. */
  clockSeconds() {
    return this.ended && this.rotation?clamp(Math.ceil(BREAK_SECONDS-this.over/HZ),0,BREAK_SECONDS):this.timeLeftSec;
  }
  snapshots() {
    if (!this.clients.size) return;
    const head=Object.create(this,{timeLeftSec:{value:this.clockSeconds()}});
    // Whoever waited to redeploy, or held a field pack, stays that way through the break.
    const settled=this.serverTick-(this.ended && this.rotation?this.over:0);
    const t=this.serverTick, all=this.full, n=this.players.length;
    const large=n>16 && t%6!==0;
    if (large) for (const list of this.grid.values()) list.length=0;
    let scanners=0;
    if (this.br) this.scanners.fill(0);
    for (const p of this.players) if (p.uavUntil>t) {
      if (this.br) this.scanners[p.team]=1;
      else scanners|=p.team||3;
    }
    for (let i=0;i<n;i++) {
      const p=this.players[i];
      this.entities[p.id]=p;
      p.flags=(p.stimEnd>t || p.boostEnd>t?wire.FLAGS.stim:0)|(p.hp && !p.away?1:0)|(p.isBot?2:0)|(p.crouch?4:0)|(p.slide?8:0)|
        (p.input.buttons&B.ads?16:0)|(p.fireUntil>t?32:0)|(p.radar>t ||
        (scanners & (p.team===1?2:p.team===2?1:3)) && !(p.weapon===4?p.sidearm:p.stats).suppressed?64:0);
      p.ammo=p.weapon===4?p.pistol:p.mag;
      p.offset=HEADER_BYTES+i*ENTITY_BYTES;
      wire.writeEntity(all.view,p.offset,p);
      // Practice is a life of its own on the wire, so the drop reaches every client as a new one.
      if (this.warmupEnd) all.view.setUint16(p.offset+23,1,true);
      if (large) {
        p.cell=Math.floor(p.x/CELL)+Math.floor(p.z/CELL)*1024;
        let list=this.grid.get(p.cell);
        if (!list) this.grid.set(p.cell,list=[]);
        list.push(p);
      }
    }
    for (const c of this.clients.values()) {
      if (!c.joined || c.socket.bufferedAmount>65536) continue;
      const p=c.player;
      let packet=all, count=n;
      const watch=p?.redeployAt?squadmate(this.players,p):p;
      if (large && watch?.hp && !c.full) {
        packet=this.partial; count=0;
        for (let z=-1;z<=1;z++) for (let x=-1;x<=1;x++) {
          const list=this.grid.get(watch.cell+x+z*1024);
          if (!list) continue;
          for (const q of list) if (distance2(watch,q)<=CELL*CELL) {
            const start=q.offset, end=start+ENTITY_BYTES;
            let to=HEADER_BYTES+count++*ENTITY_BYTES;
            for (let from=start;from<end;from++) packet.bytes[to++]=all.bytes[from];
          }
        }
        if (this.br && this.squadSize>1) for (const q of this.players) {
          if (p.team!==q.team || distance2(watch,q)<=CELL*CELL) continue;
          let to=HEADER_BYTES+count++*ENTITY_BYTES;
          for (let from=q.offset;from<q.offset+ENTITY_BYTES;from++) packet.bytes[to++]=all.bytes[from];
        }
      }
      if (p && (c.scan?.end>t || this.br && this.scanners[p.team])) {
        // Apply a private pulse after culling. Distant contacts refresh on
        // the usual 5 Hz full frame, even with a squad-wide UAV in flight.
        if (packet===all) {
          packet=this.partial;
          packet.bytes.set(all.bytes);
        }
        for (let i=0,at=HEADER_BYTES;i<count;i++,at+=ENTITY_BYTES) {
          const q=this.entities[packet.bytes[at]];
          if (q.hp && q!==p && (this.solo || q.team!==p.team) &&
              (this.br && this.scanners[p.team] && !(q.weapon===4?q.sidearm:q.stats).suppressed ||
              c.scan?.end>t && distance2(q,c.scan)+(c.scan.y-q.y)**2<=28**2)) packet.bytes[at+2]|=wire.FLAGS.uav;
        }
      }
      c.full=false;
      wire.writeHeader(packet.view,head,p?.ackSeq||0,count);
      let size=HEADER_BYTES+count*ENTITY_BYTES;
      if (this.br) size+=wire.writeRing(packet.view,size,this.ring,p,settled);
      if (c.supplies && this.drops.length) size=wire.writeDrops(packet.view,size,this.drops,p,settled);
      if (this.vehicles.length) size=wire.writeVehicles(packet.view,size,this.vehicles);
      // WebSocket.send copies the bytes synchronously. Views are cached by length.
      packet.frames??=[];
      this.send(c,packet.frames[size]??=packet.bytes.subarray(0,size));
    }
  }
  tick() {
    const t=this.serverTick;
    if (t%HZ===0) {
      this.expire();
      const now=this.now();
      for (const c of this.clients.values()) if (now-c.last>(c.joined?15000:5000))
        this.disconnect(c.socket,4009,"Heartbeat timeout");
    }
    if (this.ended) {
      if (!this.rotation) return;
      if (++this.over>=BREAK_SECONDS*HZ) return this.rotate();
      // Nobody moves any more, but the clock runs on: the frames of the break say what
      // is left of it, and a client only takes a frame that is newer than the last one.
      this.serverTick++; this.clearCovers(); this.clearSmokes();
      this.snapshots();
      if (this.over%(2*HZ)===0) this.announceNext();
      return;
    }
    this.fleet.tick(1/HZ);
    // Consume each seat request once, before moving anyone or taking shots.
    for (const p of this.players) if (p.vehicle) {
      if (p.vehicle===SUPPLY.action) this.claimSupply(p);
      else if (this.fleet.request(p,p.vehicle) && p.ride) p.shieldEnd=0;
      p.vehicle=0;
    }
    // All bot shots observe the same completed physics tick.
    for (const p of this.players) if (p.hp && p.isBot) this.think(p);
    for (const p of this.players) {
      if (p.away) { p.history[(t+1)%HISTORY*5+4]=0; continue; }
      if (!p.hp && !this.br && p.respawn<=t) this.spawn(p);
      if (p.hp) {
        p.stim=p.stimEnd>t || p.boostEnd>t;
        if (this.terms.regen && p.hp<this.terms.health && t>=p.regenAt) {
          p.healUnits+=this.warmupEnd?60:25;
          while (p.healUnits>=HZ && p.hp<this.terms.health) { p.hp++; p.healUnits-=HZ; }
        }
        if (p.reloadEnd && t>=p.reloadEnd) {
          if (p.weapon===4) p.pistol=p.sidearm.mag; else p.mag=p.stats.mag;
          p.reloadEnd=0;
        }
        if (!p.isBot && t-p.lastInput>8) p.input.moveX=p.input.moveZ=p.input.buttons=0;
        const held=p.input.buttons;
        p.input.buttons|=p.pendingButtons&(B.jump|B.crouch);
        if (p.ride && !p.seat && p.isBot) this.fleet.drive(p.ride,p.ride.ai,1/HZ);
        else if (p.ride && !p.seat) {
          // The directory protocol supplies world-space movement axes.
          const c=Math.cos(p.yaw),s=Math.sin(p.yaw),{moveX:x,moveZ:z,buttons}=p.input;
          this.fleet.drive(p.ride,{moveX:c*x-s*z,moveZ:-s*x-c*z,buttons},1/HZ);
          p.pendingButtons=0;
        } else {
          this.actions(p);
          if (!p.ride) {
            movePlayer(p,p.input,this.map);
            if (this.vehicles.length) this.fleet.separate(p);
            if (p.y<-12) this.drown(p);
          }
        }
        p.input.buttons=held; p.ackSeq=p.seq;
      }
      savePosition(p,t+1);
    }
    this.serverTick++;
    this.fleet.record(this.serverTick);
    if (this.serverTick%(20*HZ)===1 || (this.br && this.serverTick===this.dropStart+20*HZ+1)) this.heartbeat();
    this.clearCovers();
    if (this.warmupEnd) {
      // Nobody drops alone.
      if (this.ring.squads<2) this.warmupEnd=Math.max(this.warmupEnd,this.serverTick+WARMUP_FULL*HZ);
      this.ring.warmup=Math.max(0,this.warmupEnd-this.serverTick)/HZ;
      if (this.serverTick>=this.warmupEnd) this.deploy();
    }
    this.timeLeftSec=!this.br && this.terms.minutes===0?65535:this.terms.seconds-Math.floor((this.serverTick-(this.dropStart??this.serverTick))/HZ);
    // Wait for the only teammate left while their place is held.
    if (this.br) for (const p of this.players) if (p.redeployAt && p.redeployAt<=this.serverTick && !p.away &&
        !squadmate(this.players,p) && this.absent(q=>q.team===p.team)) p.redeployAt=p.respawn=this.serverTick+1;
    if (this.br && this.dropStart!==null) {
      const elapsed=this.serverTick-this.dropStart;
      this.storm(elapsed); this.battle.clock(this.serverTick,elapsed); this.storm(elapsed);
    }
    if (this.supplies && this.dropStart!==null) this.supplies.tick(this.serverTick,this.serverTick-this.dropStart);
    this.grenades(); this.launched(); this.objectives();
    this.snapshots();
  }
}
