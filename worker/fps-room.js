import * as wire from "./fps-protocol.js";
import { extraMaps, testsiteCollision } from "../src/games/blockzero/maps/extra-maps.js";
import { handleFpsProfile } from "./fps-profile.js";
export { FpsProfile } from "./fps-profile.js";

const { EVENTS:E, BUTTONS:B, TICK_RATE:HZ, ENTITY_BYTES, HEADER_BYTES } = wire;
const GRACE=20000, IDLE=900000, CELL=8, HISTORY=31; // current sample plus 30 previous ticks
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const distance2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
const names=["Vex","Kira","Nova","Apex","Rex","Echo","Talon","Jade","Drift","Yuki","Ember","Jet"];
const roles=["Rusher","Sniper","Anchor","Flanker"];
export const modes = {
  tdm:{seconds:420,goal:50}, ffa:{seconds:360,goal:25}, hardpoint:{seconds:420,goal:200},
  domination:{seconds:420,goal:200}, br:{seconds:600,goal:1},
};
// Wire-order subset of the Block Zero Gunsmith table. Head damage is absolute.
export const weapons = [
  {id:"bx14", damage:28, head:45, falloff:[22,48], minDamage:.7, rpm:720, mag:30, reload:2.05, empty:2.45},
  {id:"koi9", damage:22, head:34, falloff:[12,30], minDamage:.6, rpm:920, mag:36, reload:1.75, empty:2.1},
  {id:"breach12", damage:18, head:24, falloff:[7,19], minDamage:.28, rpm:78, mag:6, reload:.52, empty:.52, pellets:8},
  {id:"longbow", damage:85, head:150, falloff:[80,160], minDamage:.9, rpm:48, mag:5, reload:2.7, empty:3.05},
  {id:"m9", damage:32, head:54, falloff:[16,34], minDamage:.62, rpm:450, mag:15, reload:1.35, empty:1.6},
  {id:"vectors", damage:19, head:30, falloff:[11,26], minDamage:.58, rpm:1100, mag:24, reload:1.6, empty:1.9},
];
export function weaponStats(slot,bits=0) {
  if (!wire.validAttachments(slot,bits)) return null;
  const w=weapons[slot], mag=bits>>9, muzzle=bits>>3&7, grip=bits>>6&7;
  const reloadScale=mag===1?1.06:mag===2?.75:1;
  return {...w, mag:mag===1?Math.round(w.mag*1.35):w.mag,
    reloadTicks:Math.ceil(w.reload*reloadScale*HZ), emptyTicks:Math.ceil(w.empty*reloadScale*HZ),
    suppressed:muzzle===1, falloff:w.falloff.map(v=>v*(muzzle===1?.88:1)),
    spread:grip===3?.7:1, optic:bits&7};
}
export function weaponDamage(w,head,distance) {
  const near=w.falloff[0], far=w.falloff[1];
  const scale=1-(1-w.minDamage)*clamp((distance-near)/(far-near),0,1);
  return Math.max(1,Math.round((head?w.head:w.damage)*scale));
}

// Convert the renderer's centre/half-extent colliders to server AABBs once.
// Ramps rise along local +X. Slice long rotated pieces to keep corners tight.
export function collisionMap(manifest) {
  if (manifest.boxes) return manifest;
  const {id,size:[width,depth],colliders,hardpoints,spawns}=manifest;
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
  return {id,width,depth,boxes,spawns:spawns.ffa,teams:[spawns.ffa,spawns.alpha,spawns.bravo],
    hardpoints:hardpoints.map(point=>point.p),radii:hardpoints.map(point=>point.r)};
}
export const maps={testsite:collisionMap(testsiteCollision),depot:collisionMap(extraMaps.depot),
  skydeck:collisionMap(extraMaps.skydeck)};
export function registerFpsMap(map) { maps[map.id]=collisionMap(map); }

function overlaps(b,x,z) {
  return x>b[0]-.32 && x<b[3]+.32 && z>b[2]-.32 && z<b[5]+.32;
}
function clearance(map,x,y,z,h) {
  let floor=0;
  for (const b of map.boxes) {
    if (b[1]>=y+h || !overlaps(b,x,z)) continue;
    if (b[4]>y+.46) return -1;
    floor=Math.max(floor,b[4]);
  }
  return floor;
}
// Shared fixed-step predictor. Axes are world-space, normalized to [-1,1].
// Positions refer to feet. Each server tick consumes at most one movement step.
export function movePlayer(p,input,map) {
  const buttons=input.buttons|0, edges=buttons & ~(p.previousButtons|0);
  const sprint=!!(buttons&B.sprint);
  if (edges&B.crouch && sprint && p.grounded && !p.slideCooldown) {
    p.slide=14; p.slideCooldown=36;
  }
  p.slide=Math.max(0,(p.slide|0)-1);
  p.slideCooldown=Math.max(0,(p.slideCooldown|0)-1);
  p.crouch=!!(buttons&B.crouch || p.slide) ||
    (p.crouch && clearance(map,p.x,p.y,p.z,1.8)<0);
  const h=p.crouch?1.2:1.8;
  const speed=p.slide?9:p.crouch?2.9:buttons&B.ads?3.47:sprint?7.9:5.6;
  const dx=input.moveX||0, dz=input.moveZ||0, step=speed/HZ/Math.max(1,Math.sqrt(dx*dx+dz*dz));
  const x=clamp(p.x+dx*step,.32-map.width/2,map.width/2-.32);
  const z=clamp(p.z+dz*step,.32-map.depth/2,map.depth/2-.32);
  let floor=clearance(map,x,p.y,p.z,h);
  if (floor>=0) p.x=x;
  floor=clearance(map,p.x,p.y,z,h);
  if (floor>=0) p.z=z;
  else floor=clearance(map,p.x,p.y,p.z,h);
  floor=Math.max(0,floor);
  if (edges&B.jump && p.grounded && !p.crouch) p.vy=5.7;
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
  for (const b of map.boxes) {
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
    if (!dy) { if (y<b[1] || y>b[4]) continue; }
    else {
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
// Exact vertical capsule = finite cylinder with spherical end caps.
export function hitDistance(x,y,z,dx,dy,dz,crouch,out) {
  const top=crouch?.72:1.15, low=.34, r=.31;
  const head=sphere(x,y-(crouch?1.1:1.64),z,dx,dy,dz,.19);
  const a=dx*dx+dz*dz, b=x*dx+z*dz, c=x*x+z*z-r*r;
  let body=Math.min(sphere(x,y-low,z,dx,dy,dz,r),sphere(x,y-top,z,dx,dy,dz,r));
  if (a>0 && b*b>=a*c) {
    const t=(-b-Math.sqrt(b*b-a*c))/a;
    if (t>=0 && y+t*dy>=low && y+t*dy<=top) body=Math.min(body,t);
  }
  if (c<=0 && y>=low && y<=top) body=0;
  out.head=head<body;
  return Math.min(head,body);
}
function visible(map,a,b) {
  const dx=b.x-a.x, dz=b.z-a.z, y=a.y+(a.crouch?1.1:1.6), dy=b.y+1-y;
  const d=Math.sqrt(dx*dx+dy*dy+dz*dz)||1;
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
    for (const b of map.boxes) if (b[4]<=4 && overlaps(b,x,z)) heights.add(b[4]);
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
  function nearest(p) {
    let best, cost=Infinity;
    const cell=columns.get(key(p.x,p.z));
    for (const n of cell?.length?cell:connected) {
      const s=distance2(n,p)+(n.y-p.y)**2;
      if (s<cost) { best=n; cost=s; }
    }
    return best;
  }
  const paths=map.hardpoints.map(([x,y,z])=>{
    const root=nearest({x,y,z}), path=[], q=[root];
    path[root.id]=root;
    for (let i=0;i<q.length;i++) for (const n of q[i].links) {
      if (!path[n.id]) { path[n.id]=q[i]; q.push(n); }
    }
    return path;
  });
  const nav={nodes:connected,paths,nearest,ground:connected.filter(n=>!n.y)};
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
  const p={id,team,isBot:bot,role:roles[(id-1)%4],name:"Bento-"+names[(id-1)%12]+(id>12?id:""),
    hp:100,kills:0,deaths:0,streak:0,tier:0,yaw:0,pitch:0,seq:0,ackSeq:0,shotSeq:0,
    input:{moveX:0,moveZ:0,buttons:0},history:new Float32Array(HISTORY*5),
    nextShot:0,lastInput:0,radar:0,fireUntil:0,grenade:1,respawn:0,life:0};
  build(p,[1,3,0,2][(id-1)%4],4,0);
  p.weapon=p.primary;
  return p;
}
function savePosition(p,t) {
  const h=p.history, i=t%HISTORY*5;
  h[i]=p.x; h[i+1]=p.y; h[i+2]=p.z; h[i+3]=+!!p.crouch; h[i+4]=+(p.hp>0);
}
function snapshotBuffer() {
  const data=new ArrayBuffer(HEADER_BYTES+100*ENTITY_BYTES+12);
  return {view:new DataView(data),bytes:new Uint8Array(data)};
}
function token() { return crypto.randomUUID().replaceAll("-",""); }
const codePattern=/^\/v1\/fps\/(testsite|depot|skydeck)\/(tdm|hardpoint|ffa|domination|br)\/([a-zA-Z0-9_-]{1,64})$/;
export async function handleFps(request,env,trusted) {
  const path=new URL(request.url).pathname, origin=request.headers.get("Origin");
  if (!trusted?.has(origin)) return new Response("Play from the arcade",{status:403});
  if (path==="/v1/fps/profile") return handleFpsProfile(request,env,origin);
  if (!codePattern.test(path)) return new Response("Unknown room",{status:404});
  if (request.method!=="GET" || request.headers.get("Upgrade")?.toLowerCase()!=="websocket")
    return new Response("WebSocket required",{status:426});
  if (!(await env.WRITES.limit({key:request.headers.get("CF-Connecting-IP")||"unknown"})).success)
    return new Response("Slow down",{status:429});
  return env.FPS.get(env.FPS.idFromName(path)).fetch(request);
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
  configure({map="testsite",mode="tdm",room="quick",targetPlayers,maxPlayers,random=Math.random,now=Date.now}={}) {
    this.map=typeof map==="string"?maps[map]:collisionMap(map);
    if (!this.map || !Object.hasOwn(modes,mode)) throw new TypeError("Unknown FPS map or mode");
    this.mode=mode; this.room=room; this.random=random; this.now=now;
    this.nav=navigation(this.map);
    this.br=mode==="br"; this.solo=this.br || mode==="ffa";
    const defaultMax=this.br?100:Math.max(12,targetPlayers||0);
    this.maxPlayers=clamp(Math.trunc(maxPlayers??defaultMax),2,this.br?100:24);
    this.targetPlayers=clamp(Math.trunc(targetPlayers??(this.br?50:this.solo?8:10)),2,this.maxPlayers);
    this.serverTick=0; this.alphaScore=0; this.bravoScore=0;
    this.hardpointIdx=0; this.hardpointOwner=0; this.owners=[0,0,0];
    this.timeLeftSec=modes[mode].seconds;
    this.ring={x:0,z:0,radius:Math.hypot(this.map.width,this.map.depth)/2};
    this.initialRadius=this.ring.radius;
    this.zoneMask=0; this.ended=false; this.frags=[]; this.grid=new Map(); this.hit={};
    this.full=snapshotBuffer(); this.partial=snapshotBuffer();
    this.events=[new DataView(new ArrayBuffer(10)),new DataView(new ArrayBuffer(22))];
    this.eventData={}; this.botRay={};
    this.players.length=0; this.sessions.clear(); this.idleSince=null;
    this.fill();
  }
  fetch(request) {
    const match=codePattern.exec(new URL(request.url).pathname);
    if (!match) return new Response("Invalid room",{status:404});
    if (!this.map || (this.ended && !this.clients.size) || (this.idleSince!=null && this.now()-this.idleSince>=IDLE))
      this.configure({map:match[1],mode:match[2],room:match[3],targetPlayers:Number(this.env?.FPS_TARGET)||undefined,
        maxPlayers:Number(this.env?.FPS_MAX)||undefined});
    if (this.clients.size>=this.maxPlayers+16) return new Response("Full",{status:409});
    const [client,server]=Object.values(new WebSocketPair());
    server.accept();
    this.connect(server);
    server.addEventListener("message",e=>this.receive(server,e.data));
    server.addEventListener("close",e=>this.disconnect(server,1000,"",e.code===1000 && e.reason==="Leave match"));
    server.addEventListener("error",()=>this.disconnect(server));
    if (!this.timer) {
      // Schedule against the original epoch so timer rounding and send time
      // do not accumulate into a slower simulation under a full lobby.
      const dt=1000/HZ;
      let deadline=this.now()+dt;
      const advance=()=>{
        this.tick();
        if (!this.clients.size) return;
        const now=this.now();
        deadline=Math.max(deadline+dt,now-dt);
        this.timer=setTimeout(advance,Math.max(0,deadline-now));
      };
      this.timer=setTimeout(advance,dt);
    }
    return new Response(null,{status:101,webSocket:client});
  }
  connect(socket) {
    this.expire();
    if (this.ended && !this.players.length) this.configure({map:this.map,mode:this.mode,room:this.room,
      targetPlayers:this.targetPlayers,maxPlayers:this.maxPlayers,now:this.now,random:this.random});
    clearTimeout(this.graceTimer); this.graceTimer=null;
    this.idleSince=null;
    this.clients.set(socket,{socket,joined:false,stamp:this.now(),credit:100,rx:{},last:this.now()});
  }
  disconnect(socket,code=1000,reason="",leave=false) {
    const c=this.clients.get(socket);
    if (!c) return;
    this.clients.delete(socket);
    if (c.player && c.player.socket===socket) {
      const p=c.player;
      p.socket=null; p.until=this.now()+(leave?0:GRACE);
      p.input.moveX=p.input.moveZ=p.input.buttons=0;
      p.pendingButtons=0;
      p.away=true;
    }
    if (leave) this.expire();
    try { socket.close(code,reason); } catch {}
    if (!this.clients.size) {
      clearTimeout(this.timer); this.timer=null; this.idleSince=this.now();
      if (this.env && !this.ended && this.sessions.size)
        this.graceTimer=setTimeout(()=>this.expire(),GRACE);
    }
  }
  expire() {
    const now=this.now();
    let changed=false;
    for (const [key,p] of this.sessions) if (!p.socket && p.until<=now) {
      this.sessions.delete(key);
      const i=this.players.indexOf(p);
      if (i<0) continue;
      if (this.br) { p.isBot=true; p.away=false; p.name="Bento-"+p.id; }
      else this.players.splice(i,1);
      changed=true;
    }
    if (changed) { this.fill(); this.roster(); }
    if (this.idleSince!=null && now-this.idleSince>=IDLE) {
      this.players.length=0; this.sessions.clear(); this.frags.length=0; this.grid.clear();
      this.ended=true;
    }
  }
  send(c,bytes) {
    try { c.socket.send(bytes); } catch { this.disconnect(c.socket,1011,"Lost connection"); }
  }
  broadcast(data) {
    for (const c of this.clients.values()) if (c.joined) this.send(c,data);
  }
  event(event,actor=0,target=0,value=0,seq=0,pos=null) {
    const p=this.eventData, v=this.events[+(event===E.FRAG_EXPLODE)];
    p.event=event; p.actor=actor; p.target=target; p.value=value; p.seq=seq;
    if (pos) { p.x=pos.x; p.y=pos.y; p.z=pos.z; }
    wire.writeEvent(v,p);
    this.broadcast(v.buffer);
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
    while (this.players.length<this.targetPlayers) {
      const p=makePlayer(this.nextId(),this.team(),true);
      this.players.push(p); this.spawn(p);
    }
  }
  spawn(p) {
    const spawns=this.map.teams?.[p.team]??this.map.spawns;
    if (this.br) {
      const ground=this.nav.ground, node=ground[(p.id*137)%ground.length];
      p.x=node.x; p.z=node.z; p.y=9+(p.id%5);
    } else {
      let best=-1, index=0;
      for (let j=0;j<spawns.length;j++) {
        const [x,,z]=spawns[j];
        if (!this.map.teams && p.team && (p.team===1?z>0:z<0)) continue;
        let dist=Infinity;
        for (const q of this.players) if (q!==p && q.hp>0) dist=Math.min(dist,(x-q.x)**2+(z-q.z)**2);
        if (dist>best) { best=dist; index=j; }
      }
      [p.x,p.y,p.z]=spawns[index];
      if (best<1) {
        for (const node of this.nav.ground) {
          const side=this.map.id==="testsite"?node.x:node.z;
          if (p.team && (p.team===1?side>0:side<0)) continue;
          if (this.players.some(q=>q!==p && q.hp && distance2(q,node)<2)) continue;
          p.x=node.x; p.z=node.z; break;
        }
      }
    }
    p.hp=100; p.crouch=false; p.slide=p.slideCooldown=p.vy=p.previousButtons=0;
    p.grounded=!this.br; p.yaw=this.map.id==="testsite"?(p.x<0?-Math.PI/2:Math.PI/2):p.z<0?Math.PI:0; p.pitch=0;
    p.weapon=p.primary; p.mag=p.stats.mag; p.pistol=p.sidearm.mag; p.grenade=2; p.burst=0;
    p.reloadEnd=p.radar=p.fireUntil=p.nextShot=0; p.life=this.serverTick; p.target=null; p.uavUntil=0;
    p.history.fill(0); savePosition(p,this.serverTick);
  }
  join(c,data) {
    if (this.ended) return this.disconnect(c.socket,4004,"Match ended");
    let p;
    if (data.type===wire.MSG_C2S_RESUME) {
      p=this.sessions.get(data.resumeToken);
      if (!p || (!p.socket && p.until<=this.now())) return this.disconnect(c.socket,4001,"Session expired");
      if (p.socket) this.disconnect(p.socket,4002,"Session moved");
      this.sessions.delete(p.token);
    } else if (!data.spectate) {
      if (this.br && this.serverTick>HZ*20) return this.disconnect(c.socket,4003,"Drop closed");
      let bot=this.players.find(q=>q.isBot && (!data.team || q.team===data.team));
      bot??=this.players.find(q=>q.isBot);
      if (!bot && this.players.length>=this.maxPlayers) return this.disconnect(c.socket,4003,"Full");
      if (bot) this.players.splice(this.players.indexOf(bot),1);
      p=makePlayer(bot?.id??this.nextId(),this.team(data.team),false);
      p.name=data.name; build(p,data.primary,data.secondary,data.attachments,data.secondaryAttachments);
      this.players.push(p); this.spawn(p); p.weapon=data.weaponSlot;
    } else if ([...this.clients.values()].filter(q=>q.joined&&!q.player).length>=16) {
      return this.disconnect(c.socket,4003,"Spectators full");
    }
    if (p) {
      p.away=false; savePosition(p,this.serverTick); p.socket=c.socket; p.token=token(); this.sessions.set(p.token,p);
      c.player=p;
    }
    this.roster();
    c.joined=true;
    this.send(c,wire.encodePacket({type:wire.MSG_S2C_WELCOME,playerId:p?.id??0,team:p?.team??0,
      serverTick:this.serverTick,mapId:this.map.id,mode:this.mode,roomCode:this.room,resumeToken:p?.token,roster:this.names}));
    if (this.mode==="domination") this.send(c,wire.encodePacket({type:wire.MSG_S2C_EVENT,
      event:E.ZONES,value:this.zoneMask??0}));
    c.full=true;
  }
  receive(socket,data) {
    const c=this.clients.get(socket);
    if (!c) return;
    const now=this.now();
    c.credit=Math.min(100,c.credit+(now-c.stamp)*.075)-1; c.stamp=now;
    if (c.credit<0) return this.disconnect(socket,4008,"Rate limit");
    if (typeof data==="string" || !data || data.byteLength>64) return this.disconnect(socket,4000,"Invalid packet");
    const msg=wire.decodePacket(data,c.rx);
    if (!msg) return this.disconnect(socket,4000,"Invalid packet");
    if (!c.joined) {
      if (msg.type===wire.MSG_C2S_HELLO || msg.type===wire.MSG_C2S_RESUME) return this.join(c,msg);
      return this.disconnect(socket,4000,"Join first");
    }
    c.last=now;
    if (msg.type===wire.MSG_C2S_PING) {
      const pong=c.pong??=new DataView(new ArrayBuffer(5));
      pong.setUint8(0,wire.MSG_S2C_PONG); pong.setUint32(1,msg.timestamp,true);
      return this.send(c,pong.buffer);
    }
    const p=c.player;
    if (!p || this.ended) return;
    if (msg.type===wire.MSG_C2S_LOADOUT) {
      if (!p.hp && !this.br) {
        build(p,msg.primary,msg.secondary,msg.attachments,msg.secondaryAttachments);
        this.event(E.LOADOUT,p.id,p.primary,p.attachments,p.secondary|(p.secondaryAttachments<<8));
      }
      return;
    }
    if (!p.hp || (msg.weaponSlot!==p.primary && msg.weaponSlot!==4)) return;
    if (msg.type===wire.MSG_C2S_INPUT && msg.seq>p.seq) {
      p.seq=msg.seq; p.lastInput=this.serverTick;
      p.yaw=msg.yaw; p.pitch=msg.pitch;
      p.pendingButtons|=msg.buttons & ~p.input.buttons;
      p.input.moveX=msg.moveX; p.input.moveZ=msg.moveZ; p.input.buttons=msg.buttons;
      if (p.weapon!==msg.weaponSlot) { p.reloadEnd=0; p.weapon=msg.weaponSlot; }
    } else if (msg.type===wire.MSG_C2S_SHOT && msg.seq>p.shotSeq && msg.seq===p.seq) {
      p.shotSeq=msg.seq;
      this.shoot(p,msg);
    }
  }
  damage(p,q,amount,head=false,seq=0) {
    if (this.ended || !q.hp || q.away) return;
    const hp=Math.min(q.hp,Math.round(amount));
    q.hp-=hp;
    if (p) this.event(head?E.HEADSHOT:E.HIT_CONFIRM,p.id,q.id,hp,seq);
    if (q.hp) return;
    q.deaths++; q.streak=0; q.respawn=this.serverTick+HZ*3;
    q.input.buttons=q.input.moveX=q.input.moveZ=q.pendingButtons=0;
    this.event(E.KILL,p?.id,q.id,head?1:0,seq);
    if (!p || p===q) return;
    p.kills++; p.streak++;
    if (this.br && p.tier<3) {
      p.tier++;
      this.event(E.LOOT,p.id,q.id,p.tier);
    }
    if (p.streak%3===0) {
      this.event(E.KILLSTREAK,p.id,0,p.streak);
      p.uavUntil=this.serverTick+HZ*20;
    }
    if (this.mode==="tdm") {
      if (p.team===1) this.alphaScore++; else this.bravoScore++;
      if (Math.max(this.alphaScore,this.bravoScore)>=modes.tdm.goal) this.finish(p.team);
    } else if (this.mode==="ffa" && p.kills>=modes.ffa.goal) this.finish(p.id);
  }
  reload(p) {
    const w=p.weapon===4?p.sidearm:p.stats;
    const remaining=p.weapon===4?p.pistol:p.mag;
    if (!p.reloadEnd && remaining<w.mag) {
      const ticks=w.pellets?Math.ceil((.42+.52*(w.mag-remaining)+.5)*HZ*w.reloadTicks/16):
        remaining?w.reloadTicks:w.emptyTicks;
      p.reloadEnd=this.serverTick+ticks;
    }
  }
  shoot(p,s) {
    const t=this.serverTick;
    if (this.ended || p.away || !p.hp || p.weapon!==s.weaponSlot || t<p.nextShot || p.reloadEnd) return false;
    const y=p.y+(p.crouch?1.1:1.62);
    // Authoritative muzzle prevents peeking through thin cover with a forged origin.
    if ((s.ox-p.x)**2+(s.oy-y)**2+(s.oz-p.z)**2>.8**2) return false;
    const w=p.weapon===4?p.sidearm:p.stats;
    if (!(p.weapon===4?p.pistol:p.mag)) { this.reload(p); return false; }
    if (p.weapon===4) p.pistol--; else p.mag--;
    const interval=60*HZ/w.rpm;
    p.nextShot=(p.nextShot>t-1?p.nextShot:t)+interval;
    if (w.id==="vectors" && ++p.burst===3) { p.nextShot=t+6; p.burst=0; }
    p.fireUntil=t+2;
    if (!w.suppressed) p.radar=t+HZ*2;
    const rewind=clamp(s.renderTick,Math.max(0,t-HZ),t);
    const i=rewind%HISTORY*5;
    for (let k=0;k<(w.pellets||1);k++) {
      const spread=k?.10*w.spread:0;
      let dx=s.dx,dy=s.dy,dz=s.dz;
      if (spread) {
        dx+=(this.random()-.5)*spread; dy+=(this.random()-.5)*spread; dz+=(this.random()-.5)*spread;
      }
      const length=Math.sqrt(dx*dx+dy*dy+dz*dz);
      dx/=length; dy/=length; dz/=length;
      let limit=wallDistance(this.map,p.x,y,p.z,dx,dy,dz,180), target, head;
      for (const q of this.players) {
        if (p===q || q.away || !q.hp || (!this.solo && p.team===q.team) || rewind<q.life) continue;
        const h=q.history;
        if (!h[i+4]) continue;
        const d=hitDistance(p.x-h[i],y-h[i+1],p.z-h[i+2],dx,dy,dz,h[i+3],this.hit);
        if (d<limit) { limit=d; target=q; head=this.hit.head; }
      }
      if (target) {
        this.damage(p,target,weaponDamage(w,head,limit)*(1+p.tier*.08),head,s.seq);
      }
    }
    return true;
  }
  actions(p) {
    const edges=p.pendingButtons|0;
    p.pendingButtons=0;
    if (edges&B.reload) this.reload(p);
    if (edges&B.frag && p.grenade) {
      p.grenade--;
      const dx=-Math.sin(p.yaw),dz=-Math.cos(p.yaw);
      const d=Math.max(0,wallDistance(this.map,p.x,p.y+1,p.z,dx,0,dz,10)-.2);
      this.frags.push({owner:p,x:p.x+dx*d,y:p.y+.5,z:p.z+dz*d,tick:this.serverTick+78});
    }
    if (edges&B.melee && this.serverTick>=p.nextShot) {
      p.nextShot=this.serverTick+19;
      let target, best=2.15;
      for (const q of this.players) {
        if (!q.hp || q.away || p===q || (!this.solo && p.team===q.team)) continue;
        const d=Math.sqrt(distance2(p,q)+(p.y-q.y)**2);
        if (d<best && -(q.x-p.x)*Math.sin(p.yaw)-(q.z-p.z)*Math.cos(p.yaw)>=.55*d &&
            visible(this.map,p,q)) { target=q; best=d; }
      }
      if (target) {
        const behind=(p.x-target.x)*Math.sin(target.yaw)+(p.z-target.z)*Math.cos(target.yaw)>best*.55;
        this.damage(p,target,behind?120:60,false,p.seq);
      }
    }
  }
  grenades() {
    while (this.frags.length && this.frags[0].tick<=this.serverTick) {
      const g=this.frags.shift(), p=g.owner;
      this.event(E.FRAG_EXPLODE,p.id,0,0,0,g);
      for (const q of this.players) {
        if (!q.hp || (!this.solo && p.team===q.team && p!==q)) continue;
        const d=Math.sqrt(distance2(g,q)+(g.y-q.y)**2);
        if (d<6.4 && visible(this.map,g,q)) this.damage(p,q,145*clamp((6.4-d)/4.8,0,1));
      }
    }
  }
  think(p) {
    const t=this.serverTick;
    if ((p.id+t)%6===0 || !p.target) {
      let target, best=p.role==="Sniper"?45**2:26**2;
      for (const q of this.players) {
        if (!q.hp || q.away || p===q || (!this.solo && p.team===q.team)) continue;
        const d=distance2(p,q);
        if (d<best && visible(this.map,p,q)) { best=d; target=q; }
      }
      if (target!==p.target) {
        p.target=target; p.react=t+5+Math.floor(this.random()*9);
      }
    }
    const q=p.target, input=p.input;
    const zone=this.mode==="domination" ? p.id%3 : this.mode==="hardpoint" || this.br ? this.hardpointIdx :
      (Math.floor(t/180)+(p.role==="Flanker"?1:0))%3;
    const node=this.nav.nearest(p), waypoint=this.nav.paths[zone][node.id]||node;
    let dx=waypoint.x-p.x, dz=waypoint.z-p.z;
    input.buttons=B.sprint;
    if (q?.hp && !q.away) {
      const x=q.x-p.x,z=q.z-p.z,d=Math.sqrt(x*x+z*z)||1;
      const strafe=Math.sin(t*.09+p.id);
      const range=p.role==="Rusher"?3:p.role==="Sniper"?18:p.role==="Anchor"?10:6;
      if (this.mode!=="hardpoint" && this.mode!=="domination" && (!this.br || distance2(p,this.ring)<this.ring.radius**2*.7)) {
        const advance=clamp((d-range)/4,-1,1);
        dx=(x*advance-z*strafe)/d; dz=(z*advance+x*strafe)/d;
      }
      input.buttons=B.ads;
      if (p.hp<45 || p.reloadEnd) {
        // Retreat towards a nearby covered waypoint while reloading.
        input.buttons=B.crouch;
        for (const n of node.links) if (!visible(this.map,n,q)) { dx=n.x-p.x; dz=n.z-p.z; break; }
      }
      const dy=q.y+(q.crouch?.75:1.21)-p.y-(p.crouch?1.1:1.62);
      p.yaw=Math.atan2(-x,-z); p.pitch=Math.atan2(dy,d);
      if (t>=p.react && t>=p.nextShot && !p.reloadEnd && visible(this.map,p,q)) {
        const s=this.botRay, spread=(p.role==="Sniper"?.041:.095)*p.stats.spread;
        s.ox=p.x; s.oy=p.y+(p.crouch?1.1:1.62); s.oz=p.z;
        s.dx=x/d+(this.random()-.5)*spread; s.dy=dy/d+(this.random()-.5)*spread;
        s.dz=z/d+(this.random()-.5)*spread; s.weaponSlot=p.weapon;
        s.renderTick=t; s.seq=t;
        this.shoot(p,s);
      }
    } else { p.yaw=Math.atan2(-dx,-dz); p.pitch=0; }
    input.moveX=dx; input.moveZ=dz;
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
      if (Math.max(this.alphaScore,this.bravoScore)>=modes[this.mode].goal)
        this.finish(this.alphaScore===this.bravoScore?0:this.alphaScore>this.bravoScore?1:2);
    }
    if (this.br) {
      this.ring.radius=Math.max(.5,this.initialRadius*(1-t/(HZ*540)));
      let count=0, last=0;
      for (const p of this.players) {
        if (!p.hp) continue;
        if (t%HZ===0 && distance2(p,this.ring)>this.ring.radius**2) this.damage(null,p,10);
        if (p.hp) { count++; last=p.id; }
      }
      if (count<=1) this.finish(last);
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
  finish(winner) {
    if (this.ended) return;
    this.ended=true; this.winner=winner;
    this.event(E.MATCH_END,winner,0,Math.max(this.alphaScore,this.bravoScore));
  }
  snapshots() {
    if (!this.clients.size) return;
    const t=this.serverTick, all=this.full, n=this.players.length;
    const large=n>16 && t%6!==0;
    if (large) for (const list of this.grid.values()) list.length=0;
    let scanners=0;
    for (const p of this.players) if (p.uavUntil>t) scanners|=p.team||3;
    for (let i=0;i<n;i++) {
      const p=this.players[i];
      p.flags=(p.hp && !p.away?1:0)|(p.isBot?2:0)|(p.crouch?4:0)|(p.slide?8:0)|
        (p.input.buttons&B.ads?16:0)|(p.fireUntil>t?32:0)|(p.radar>t ||
        (scanners & (p.team===1?2:p.team===2?1:3)) && !(p.weapon===4?p.sidearm:p.stats).suppressed?64:0);
      p.ammo=p.weapon===4?p.pistol:p.mag;
      p.offset=HEADER_BYTES+i*ENTITY_BYTES;
      wire.writeEntity(all.view,p.offset,p);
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
      if (large && p && p.hp && !c.full) {
        packet=this.partial; count=0;
        for (let z=-1;z<=1;z++) for (let x=-1;x<=1;x++) {
          const list=this.grid.get(p.cell+x+z*1024);
          if (!list) continue;
          for (const q of list) if (distance2(p,q)<=CELL*CELL) {
            const start=q.offset, end=start+ENTITY_BYTES;
            let to=HEADER_BYTES+count++*ENTITY_BYTES;
            for (let from=start;from<end;from++) packet.bytes[to++]=all.bytes[from];
          }
        }
      }
      c.full=false;
      wire.writeHeader(packet.view,this,p?.ackSeq||0,count);
      let size=HEADER_BYTES+count*ENTITY_BYTES;
      if (this.br) { wire.writeRing(packet.view,size,this.ring); size+=12; }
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
      this.snapshots();
      for (const c of this.clients.values()) this.disconnect(c.socket,4004,"Match ended");
      return;
    }
    // All bot shots observe the same completed physics tick.
    for (const p of this.players) if (p.hp && p.isBot) this.think(p);
    for (const p of this.players) {
      if (p.away) { p.history[(t+1)%HISTORY*5+4]=0; continue; }
      if (!p.hp && !this.br && p.respawn<=t) this.spawn(p);
      if (p.hp) {
        if (p.reloadEnd && t>=p.reloadEnd) {
          if (p.weapon===4) p.pistol=p.sidearm.mag; else p.mag=p.stats.mag;
          p.reloadEnd=0;
        }
        if (!p.isBot && t-p.lastInput>8) p.input.moveX=p.input.moveZ=p.input.buttons=0;
        const held=p.input.buttons;
        p.input.buttons|=p.pendingButtons&(B.jump|B.crouch);
        this.actions(p);
        movePlayer(p,p.input,this.map);
        p.input.buttons=held; p.ackSeq=p.seq;
      }
      savePosition(p,t+1);
    }
    this.serverTick++;
    this.timeLeftSec=modes[this.mode].seconds-Math.floor(this.serverTick/HZ);
    this.grenades(); this.objectives();
    this.snapshots();
  }
}
