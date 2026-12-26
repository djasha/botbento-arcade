// Shared, metre-based simulation. Seats contain player ids (including local id 0).
// Controls are one-shot requests: 1 toggles boarding, 2 cycles, 3..6 select a seat.
// The place in this list is the id on the wire, so both ends know which hull stands where: the first pad is the
// Terzo, a pad with a name is that car or bike, and every other one is a helicopter. Only ever append.
export const pads = {
  neorebirth: [[-3,0,41,0],[98,5.4,18,1.34],[25,0,62,.38],[-35,0,25,-1.57,"quadra"],[-45,0,36,-1.57,"bike"]],
  coastalmeridian: [[-30,0,-2,-1.96],[34,0,29,.6],[-45,0,0,2.75,"quadra"],[41,0,5,1.57,"bike"]],
  canyonoutpost: [[-17,4,0,-1.57],[29,4,-18,2],[-32,4,18,.79,"quadra"]],
  froststation: [[-24,0,28,-1.57],[37,3.6,-4,1.7],[-9,0,13,-1.57,"quadra"]],
  citadelruins: [[-31,0,17,-1.57],[-42,1.8,6,-1.4],[-41,0,36,-1.96,"quadra"]],
  verdantnexus: [[4,0,14,0],[29,9,28,-2.1],[146,0,146,-.5],[-166,6,-161,1.2],[-5,0,14,0,"quadra"],[0,0,22,3.14,"bike"]],
};
/** Is a pad, the i-th of its map, for a helicopter? */
export const flies = (pad,i) => i>0 && !pad[4];
export const titleOf = v => v.air ? "MI-24 HIND" : v.style==="quadra" ? "QUADRA V-TECH" : v.style==="bike" ? "KUSANAGI GT" : "TERZO MILLENNIO";
// Both cars reach the same 18 and 29 m/s. The Quadra pulls harder and brakes later, and on the handbrake its tail
// steps out further, turns the nose faster and takes longer to come back.
const TERZO = { top:18, fast:29, pull:15, nitro:22, brake:24, turn:2.15, whip:3.4, slide:.54, grip:4, lean:.09, full:3 };
const QUADRA = { top:18, fast:29, pull:18.5, nitro:27, brake:21, turn:2.05, whip:3.9, slide:.74, grip:2.9, lean:.13, full:3 };
// The bike is the quickest off the line, turns inside both cars and has two metres a second more on nitro. It leans up
// to .40 rad, in proportion to the bars and to its speed, all of it from `full` m/s. The wire ends at 31.75 m/s.
const BIKE = { top:19, fast:31, pull:22, nitro:32, brake:27, turn:2.7, whip:4.2, slide:.5, grip:4.6, lean:.4, full:13 };
const feelOf = v => v.style==="bike" ? BIKE : v.style==="quadra" ? QUADRA : TERZO;
/** How fast a car or bike goes on nitro, in m/s. */
export const topSpeed = v => feelOf(v).fast;
// What a bullet can hit: half the width, height and length of the hull, and how high its middle is. Nobody can be hit
// in a seat, so the box of the bike reaches up to the riders' heads.
const BOX = { car:[1.12,.92,2,1], heli:[1.12,1.12,2.25,1.3], bike:[.46,.8,1.2,.8] };
const limit = n => Math.max(-1,Math.min(1,n||0));
const wrap = n => Math.atan2(Math.sin(n),Math.cos(n));
const empty = {};
const gap = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
// Matches and the directory room name this flag differently.
const isBot = p => !!p && !!(p.bot || p.isBot);
export const critical = v => v.hp < (v.air ? 147 : v.style==="bike" ? 128 : 200);
/** The first free seat of a vehicle, or -1. The wire always carries four seats; the bike only uses two. */
const vacant = v => { const i=v.seats.indexOf(null); return i<v.capacity ? i : -1; };

function parked(pad,i) {
  const [x,y,z,yaw,style=""]=pad, air=flies(pad,i), bike=style==="bike", hp=air?420:bike?320:500;
  return {id:i+1,kind:air?"heli":"rover",style,air,x,y,z,yaw,padY:y,hp,maxHp:hp,
    seats:[null,null,null,null],capacity:bike?2:4,team:null,height:air?2.95:bike?1.6:2.1,r:air?2.65:bike?1.1:2.2,
    grounded:true,speed:0,lift:0,side:0,roll:0,pitch:0,boost:false,wait:0,
    // What a bot in seat 0 holds down, and what it remembers of the trip.
    ai:{moveX:0,moveZ:0,buttons:0,x:Infinity,z:0,end:null,wait:0,time:0,best:0,slow:0,still:0,tries:0,back:0,side:1,ox:0,oy:0,oz:0,flee:false,quit:0,last:null}};
}

// The grav-chute. Leaving a vehicle sets p.eject. More than `height` metres up that opens p.chute, which
// holds the fall to `fall` and steers at up to `speed`, all in metres and seconds. No chute without p.eject.
export const CHUTE = { height:4.5, fall:5.8, speed:8.5 };
export const drop = (p,col) => p.y-col.ground(p.x,p.y,p.z,.24,.3);
export const bail = (p,col) => p.chute=!!p.eject && !p.grounded && (!!p.chute || drop(p,col)>CHUTE.height);
export const stow = p => { p.chute=p.eject=false; };

function place(p,v,i) {
  const bike=v.style==="bike", side=bike?0:(i%2?1:-1)*(i?1.03:.52), along=bike?(i?-.52:-.14):i<2?.53:-.64;
  const c=Math.cos(v.yaw), s=Math.sin(v.yaw);
  p.x=v.x+c*side-s*along; p.z=v.z-s*side-c*along; p.y=v.y+(v.air?.18:0);
  p.ride=v; p.seat=i; p.height=1.82;
  p.vx=p.vy=p.vz=p.speed=p.air=p.slide=p.sprint=p.mantle=0;
  p.grounded=true; p.crouch=false;
  if (!i) { p.yaw=v.yaw; p.pitch=p.ads=p.burst=p.held=0; }
}
function detach(p) {
  const v=p.ride;
  p.chute=false;
  if (p.previousButtons) p.previousButtons&=255;   // movePlayer() keeps the chute above the buttons
  if (!v) return;
  v.seats[p.seat]=null;
  if (v.seats.every(id=>id===null)) v.team=null;
  p.ride=null; p.seat=-1;
}

// Where to step out, in sixteenths of a turn from the rider's own door: that door, the other one, over the
// tail, over the nose, then whatever is left. `ledge` is the tallest step down that still counts as level
// ground. Anything lower is only used when no side of the hull offers better.
const DOORS = [0,-1,1,-2,2,8,-7,7,-6,6,-4,-3,-5,4,3,5], GAPS = [.55,1.25], LEDGE = 1.6;

// Bots and vehicles, in metres and seconds. A trip must be longer than `far`; bots walk up to `walk` for a
// free vehicle and `board` to join a friend. Below the share `critical` of its armour everybody bails out.
export const CREW = { far:34, near:18, walk:32, board:9, critical:.25, stuck:1.2 };
const CELL = 1.5, DETOURS = [0,1,-1,2,-2,3,-3,4,-4], surveys = new WeakMap();
// Index the static survey once. Keep indices into the original list: equally
// good destinations must still go to the first site in survey order.
const TILE=16;
const tileKey=(x,z)=>Math.floor(x/TILE)*65536+Math.floor(z/TILE);
function destinations(points) {
  const tiles=[], byKey=new Map();
  for (let i=0;i<points.length;i++) {
    const n=points[i], key=tileKey(n.x,n.z);
    let tile=byKey.get(key);
    if (!tile) {
      tile={x:Math.floor(n.x/TILE)*TILE,z:Math.floor(n.z/TILE)*TILE,indices:[]};
      byKey.set(key,tile); tiles.push(tile);
    }
    tile.indices.push(i);
  }
  return {points,tiles,byKey};
}
function closest({points,tiles,byKey},to,from,share=0) {
  const x=to.x,z=to.z,y=to.y||0, home=byKey.get(tileKey(x,z));
  let best=-1, low=Infinity;
  // Try the destination tile first to tighten the bound. Neither height nor
  // the optional walk from a chute can reduce the horizontal distance.
  for (let k=home?-1:0;k<tiles.length;k++) {
    const tile=k<0?home:tiles[k];
    if (k>=0 && (tile===home || tile.x-x>low || x-(tile.x+TILE)>low || tile.z-z>low || z-(tile.z+TILE)>low)) continue;
    const ids=tile.indices;
    for (let j=0;j<ids.length;j++) {
      const i=ids[j], n=points[i];
      if (Math.abs(n.x-x)>low || Math.abs(n.z-z)>low) continue;
      const d=gap(n,to)+Math.abs(n.y-y)+(share && share*gap(n,from));
      if (d<low || d===low && i<best) { low=d; best=i; }
    }
  }
  return best<0?null:points[best];
}
/** The height a rover arrives at when it rolls straight from a to x,z, or NaN. Same steps and hull as drive(). */
function roll(col,a,x,z,step) {
  const n=Math.ceil(Math.hypot(x-a.x,z-a.z)/step);
  let y=a.y;
  for (let i=1;i<=n;i++) {
    const u=a.x+(x-a.x)*i/n, v=a.z+(z-a.z)*i/n, top=col.ground(u,y,v,.1,.48,false);
    if (!(top>=Math.max(0,y-.5)) || !col.inside(u,v,2.25) || col.blocked(u,top,v,2.25,2.1,.48)) return NaN;
    y=top;
  }
  return y;
}
/** Once per layout: every cell a car can reach from its pad, and the walkable spots under open sky. */
function surveyOf(nodes,starts,col,[w,d]) {
  if (surveys.has(nodes)) return surveys.get(nodes);
  const wide=Math.ceil(w/CELL), deep=Math.ceil(d/CELL), grid=new Array(wide*deep).fill(null), cells=[];
  let zone;
  const at=(x,z)=>{ const i=Math.floor((x+w/2)/CELL), j=Math.floor((z+d/2)/CELL); return i<0 || j<0 || i>=wide || j>=deep ? -1 : i+j*wide; };
  function link(a,key) {
    if (key<0) return;
    const x=(key%wide+.5)*CELL-w/2, z=(Math.floor(key/wide)+.5)*CELL-d/2, y=roll(col,a,x,z,.25);
    if (y!==y) return;
    let b=grid[key];
    if (!b) cells.push(b=grid[key]={x,y,z,i:cells.length,zone,to:[],from:[]});
    if (Math.abs(b.y-y)<.3) { a.to.push(b); if (a.i>=0) b.from.push(a); }   // a pad itself is no cell
  }
  const around=a=>{ for (let i=-1;i<2;i++) for (let j=-1;j<2;j++) if (i || j) link(a,at(a.x+i*CELL,a.z+j*CELL)); };
  // Two cars need not be able to reach each other. A zone holds the cells that one of them found first.
  for (const [x,y,z] of starts) {
    let i=cells.length;
    zone=[]; around({x,y,z,to:[]});
    for (;i<cells.length;i++) { zone.push(cells[i]); around(cells[i]); }
  }
  const sites=destinations(nodes.filter(({x,y,z})=>!col.blocked(x,y+2.72,z,4.8,45,0) && !col.blocked(x,y,z,2.65,2.95,.08)));
  const roads=destinations(cells), zones=new Map();
  for (const c of cells) if (!zones.has(c.zone)) zones.set(c.zone,c.zone.length===cells.length?roads:destinations(c.zone));
  // The bike is narrow enough to stand where the cells of a car end. The way back starts at the closest one that leads on.
  const beside=(p,field)=>{
    let best=null, low=9;
    for (let i=-2;i<3;i++) for (let j=-2;j<3;j++) {
      const c=grid[at(p.x+i*CELL,p.z+j*CELL)];
      if (!c || !field[c.i] || Math.abs(c.y-p.y)>1) continue;
      const d=(c.x-p.x)**2+(c.z-p.z)**2;
      if (d<low) { low=d; best=c; }
    }
    return best;
  };
  const s={cells,roads,zones,sites,beside,cell:(x,z)=>grid[at(x,z)]??null};
  surveys.set(nodes,s);
  return s;
}

// The player and bot solvers both work in world space here. Steer around
// parked hulls before reaching the contact radius, even on a direct approach.
export function avoid(fleet,p,x,z) {
  for (const v of fleet) {
    const dx=p.x-v.x, dz=p.z-v.z, d=dx*dx+dz*dz;
    if (!v.hp || d>16 || Math.abs(p.y-v.y)>2 || dx*x+dz*z>=0) continue;
    const k=(dx*z>dz*x?1:-1)*Math.hypot(x,z)/Math.sqrt(d);
    return [-dz*k,dx*k];
  }
  return [x,z];
}

export function createFleet(id,collision,players,{solo=false,friendly=false,size,cap=2,hit,explode}={}) {
  const starts=pads[id]??[], list=starts.map(parked);
  const owner=p=>solo?p.id:p.team;
  const who=id=>{ for (const p of players) if (p.id===id) return p; };
  // A bot gives its seat to any person on its own side. Only friends get as far as asking.
  const open=(p,v,i)=>i<v.capacity && (v.seats[i]===null || !isBot(p) && v.seats[i]!==p.id && isBot(who(v.seats[i])));
  let clock=0, land=null, field=null, queue=null, blocked=null;
  function occupied(x,y,z,skip,r=.4) {
    for (let i=0;i<list.length;i++) {
      const v=list[i], dx=x-v.x, reach=r+v.r;
      if (Math.abs(dx)>=reach || v===skip || !v.hp) continue;
      if (y<v.y+v.height && y+1.82>v.y && dx*dx+(z-v.z)**2<reach*reach) return true;
    }
    return false;
  }
  // Include glass and map clips on boarding and exit, even where a bullet could pass.
  const clear=(v,x,y,z)=>!collision().raycast(v.x,v.y+1,v.z,x-v.x,y-v.y,z-v.z,1,true,true,true);
  function nearby(p) {
    if (!p?.hp || p.ride || p.mantle>0) return;
    for (const v of list) {
      if (!v.hp || v.team!=null && v.team!==owner(p) || (v.x-p.x)**2+(v.y-p.y)**2+(v.z-p.z)**2>4.2**2) continue;
      for (let i=0;i<v.capacity;i++) if (open(p,v,i)) {
        if (clear(v,p.x,p.y,p.z)) return v;
        break;
      }
    }
  }
  function crowded(p,x,y,z) {
    for (const q of players) {
      const dx=x-q.x;
      if (Math.abs(dx)<.78 && q!==p && q.hp && Math.abs(q.y-y)<1.82 && dx*dx+(z-q.z)**2<.6) return true;
    }
    return false;
  }
  /** The height somebody can stand, or start to fall, at x,z beside the hull. NaN when there is no room or no ground. */
  function footing(p,v,x,z,level) {
    const col=collision(), floor=col.ground(x,v.y,z,.2,.4,false);
    // Below zero there is only water or nothing at all.
    if (!(floor>=0) || level && v.y-floor>LEDGE || !col.inside(x,z,.38)) return NaN;
    const y=v.y-floor<.6 && !col.blocked(x,floor,z,.38,1.82,.01)?floor:Math.max(floor,v.y);
    return col.blocked(x,y,z,.38,1.82,.01) || !clear(v,x,y+.05,z) || occupied(x,y,z,v) || crowded(p,x,y,z)?NaN:y;
  }
  function settle(p,x,y,z) {
    const col=collision();
    detach(p);
    const grounded=y-col.ground(x,y,z,.2,.4,false)<.01;
    // Keys still held from flying do not count as a wish to cut the chute.
    Object.assign(p,{x,y,z,grounded,eject:!grounded,chute:false,hop:true,down:true});
    bail(p,col);
    return true;
  }
  /** Steps out beside the hull, or climbs over its roof when it is hemmed in. Refuses only above the water,
      unless `force` is set: a wreck keeps nobody. */
  function exit(p,force=false) {
    const v=p.ride;
    if (!v) return false;
    const side=p.seat%2?1:-1, door=v.yaw+(p.seat%2?0:Math.PI);
    for (let level=1;level>=0;level--) for (const gap of GAPS) for (const n of DOORS) {
      const a=door+n*side*Math.PI/8, x=v.x+Math.cos(a)*(v.r+gap), z=v.z-Math.sin(a)*(v.r+gap), y=footing(p,v,x,z,level);
      if (y===y) return settle(p,x,y,z);
    }
    const col=collision(), floor=col.ground(v.x,v.y,v.z,.24,.48,false), roof=v.y+v.height+.02;
    if (!force && !(floor>=0)) return false;
    if (v.hp && !col.blocked(v.x,roof,v.z,.38,1.82,.01) && !crowded(p,v.x,roof,v.z)) return settle(p,v.x,roof,v.z);
    // The hull itself fits here, so whoever steps out in its place cannot be inside a wall. separate() does the rest.
    return settle(p,v.x,Math.max(v.y,floor),v.z);
  }
  function request(p,action) {
    if (!p.hp || p.away) return false;
    if (action===1 && p.ride) return exit(p);
    if (p.throwing>0 || p.melee>0) return false;
    const v=p.ride || action===1 && nearby(p);
    if (!v) return false;
    let i=action-3;
    if (action===1) i=open(p,v,0)?0:vacant(v);
    if (action===1 && i<0) for (let j=1;j<v.capacity;j++) if (open(p,v,j)) { i=j; break; }
    if (action===2) for (let j=1;j<4;j++) {
      const next=(p.seat+j)%4;
      if (open(p,v,next)) { i=next; break; }
    }
    if (i<0 || i>3 || !open(p,v,i)) return false;
    const bot=who(v.seats[i]);
    detach(p);
    if (bot) {
      // Prefer the seat the person just left, so that two riders simply swap.
      let j=1;
      while (j<v.capacity && (j===i || v.seats[j]!==null)) j++;
      if (j<v.capacity) sit(bot,v,j); else leave(bot,8);
    }
    sit(p,v,i);
    return true;
  }
  function sit(p,v,i) {
    detach(p);
    v.seats[i]=p.id; v.team=owner(p);
    p.engaged=true; p.shield=0; p.eject=false; p.alone=0;
    if (!i) Object.assign(v.ai,{moveX:0,moveZ:0,buttons:0,x:Infinity,end:null,wait:0,back:0,last:p.id});
    place(p,v,i);
  }

  // Bot crews ----------------------------------------------------------------
  function survey(nodes) {
    if (!list.length) return;
    land=surveyOf(nodes,starts.filter((pad,i)=>!flies(pad,i)),collision(),size);
    field=new Uint16Array(land.cells.length);
    queue=new Uint32Array(land.cells.length);
    blocked=new Uint8Array(land.cells.length);
  }
  /** The places a trip can end: landing sites, or the ground this car can cover. */
  function range(v) {
    if (v.air) return land.sites;
    const cell=land.cell(v.x,v.z)??closest(land.roads,v);
    return land.zones.get(cell?.zone)??land.roads;
  }
  /** Steps out, under a chute if need be, and stays on foot for a while. */
  function leave(p,rest,to) {
    const v=p.ride;
    if (!p.seat) v.ai.quit=clock+8;
    exit(p,true);
    p.hail=null; p.footUntil=clock+rest;
    p.bound=p.eject && land?closest(land.sites,p,to??p,.4):null;
  }
  /** Is it worth driving there, and are enough vehicles left for everybody else? */
  function wanted(p,v,to,wits) {
    if (!to || !land || clock<v.ai.quit || v.air && wits<.5 && p.id%8 || gap(p,to)<=CREW.far) return false;
    let mine=0, spare=0, person=false;
    for (const q of list) if (q.hp) {
      if (q.seats[0]===null) spare++;
      else if (q!==v && q.team===owner(p) && isBot(who(q.seats[0]))) mine++;
    }
    for (const q of players) if (q.hp && !q.ride && !q.away && !isBot(q)) { person=true; break; }
    if (mine>=cap || person && spare<2) return false;
    const end=closest(range(v),to);
    return !!end && gap(end,to)<gap(p,to)-20 && gap(end,p)>CREW.near;
  }
  /** The vehicle a bot on foot walks to. Gets in once it is there. */
  function seek(p,to,wits,foe) {
    if (!p.grounded || p.mantle>0 || clock<(p.footUntil||0)) return null;
    const threat=foe?gap(p,foe):Infinity;
    let best=null, low=Infinity;
    for (const v of list) {
      if (Math.abs(p.x-v.x)>CREW.walk || Math.abs(p.z-v.z)>CREW.walk) continue;
      const d=gap(p,v), lift=v.y-p.y, free=v.seats[0]===null;
      if (d>=low || d>(free?CREW.walk:CREW.board) || threat<(free?18:12) || v.hp<v.maxHp*.4 || Math.abs(v.speed)>6 ||
        lift<-1.6 || lift>(v.air?4.5:1.6) || v.team!=null && v.team!==owner(p) ||
        !free && vacant(v)<0 || free && !wanted(p,v,to,wits) || !clear(v,p.x,p.y,p.z)) continue;
      best=v; low=d;
    }
    if (best && low<best.r+1.9) { sit(p,best,vacant(best)); return null; }
    p.asks=best && best===p.hail?p.asks+1:0;
    if (p.asks>20) { p.footUntil=clock+8; return null; }
    return best;
  }
  function route(v,to) {
    const a=v.ai;
    a.x=to.x; a.z=to.z; a.end=land && closest(range(v),to);
    a.best=Infinity; a.time=a.slow=a.still=a.tries=a.back=0; a.ox=v.x; a.oy=v.y; a.oz=v.z;
    if (v.air || !a.end) return;
    // Hulls are stationary for this search. Test only cells under a hull's
    // expanded footprint instead of checking the fleet at every graph edge.
    blocked.fill(0);
    for (const h of list) if (h!==v && h.hp) {
      const limit=Math.ceil((h.r+v.r)/CELL);
      for (let x=-limit;x<=limit;x++) for (let z=-limit;z<=limit;z++) {
        const c=land.cell(h.x+x*CELL,h.z+z*CELL);
        if (c && occupied(c.x,c.y,c.z,v,v.r)) blocked[c.i]=1;
      }
    }
    field.fill(0); field[a.end.i]=1;
    queue[0]=a.end.i;
    for (let i=0,n=1;i<n;i++) {
      const c=land.cells[queue[i]];
      for (const q of c.from) if (!field[q.i] && !blocked[q.i]) { field[q.i]=field[c.i]+1; queue[n++]=q.i; }
    }
  }
  /** Does another hull stand on the straight line from v to a cell? */
  function barred(v,to) {
    const x=to.x-v.x, z=to.z-v.z, length2=x*x+z*z||1;
    for (const q of list) {
      if (q===v || !q.hp || Math.abs(q.y-v.y)>2) continue;
      const k=Math.max(0,Math.min(1,((q.x-v.x)*x+(q.z-v.z)*z)/length2));
      if ((v.x+x*k-q.x)**2+(v.z+z*k-q.z)**2<(v.r+q.r)**2) return true;
    }
    return false;
  }
  const turnTo=(v,q)=>wrap(Math.atan2(v.x-q.x,v.z-q.z)-v.yaw);
  const probe=(v,angle,reach)=>collision().raycast(v.x,v.y+.9,v.z,-Math.sin(v.yaw+angle),0,-Math.cos(v.yaw+angle),reach,true)?.t??reach;
  /** The highest roof under the rotor over the next 24 m. */
  function skyline(v,yaw,d) {
    let top=0;
    for (let k=0;k<=Math.min(24,d);k+=6) top=Math.max(top,collision().ground(v.x-Math.sin(yaw)*k,99,v.z-Math.cos(yaw)*k,5.5,0));
    return top;
  }
  /** Works the controls in v.ai thirty times a second. Bots obey fleet.drive() like everybody else. */
  function pilot(p,to,wits,dt,ring) {
    const v=p.ride, a=v.ai, e=1/30;
    if ((a.wait-=dt)>1e-6) return;
    a.wait+=e;
    if (to && Math.hypot(to.x-a.x,to.z-a.z)>8) {
      if (a.x===Infinity) a.flee=!!ring && gap(v,ring)>ring.radius*.7;
      route(v,to);
    }
    if (!a.end) return leave(p,8,to);
    const col=collision(), moved=Math.hypot(v.x-a.ox,v.y-a.oy,v.z-a.oz)/e;
    a.ox=v.x; a.oy=v.y; a.oz=v.z; a.time+=e; a.slow+=e;
    a.moveX=a.moveZ=a.buttons=0;
    // Out of the gas and well inside the circle: fight from here.
    const home=a.flee && !!ring && gap(v,ring)<ring.radius*.5 || a.time>60;
    let left, bend;
    if (v.air) {
      const d=gap(v,a.end), floor=col.ground(v.x,v.y,v.z,.5,.05,false);
      const roof=skyline(v,v.yaw,d);
      bend=turnTo(v,a.end); left=d;
      if (d<5) {
        a.buttons=16; a.moveX=d>2?limit(-bend*2):0; a.moveZ=d>1.5 && Math.abs(bend)<.6?d/14:0;
        if (v.y-floor<1.3 || a.still>.3) return leave(p,8,to);   // down, or as low as the rotor fits
      } else {
        // Transit 18 to 26 m above the landing site, higher over roofs and round the tallest towers.
        const high=Math.min(40,Math.max(a.end.y+18+p.id%3*4,roof+4)), low=v.y<roof+2;
        // The smallest detour with room under the ceiling, trying the side of the last one first.
        for (const n of DETOURS) if (skyline(v,v.yaw+bend+n*a.side*.4,d)<=37) {
          bend+=n*a.side*.4; if (n<0) a.side=-a.side;
          break;
        }
        a.moveX=limit(-bend*2);
        a.moveZ=v.y<high-9 && v.y<roof+9 || low?limit(-v.speed/4):Math.abs(bend)<.7?Math.max(.18,Math.min(1,d/26)):.1;
        a.buttons=v.y<high-.8?4:v.y>high+3?16:0;
      }
      if (home && v.y-floor>CHUTE.height+2) return leave(p,8,to);
    } else {
      let c=land.cell(v.x,v.z), near=c, next=c;
      if (!c || !field[c.i]) near=next=c=land.beside(v,field)??c;
      for (let n=0;n<9 && next;n++) {
        let b=next;
        for (const q of next.to) if (field[q.i] && field[q.i]<field[b.i]) b=q;
        if (b===next) break;
        next=b;
        // Cut a corner only where the whole hull fits.
        if (!n || (n===1 || n===3 || n===6) && !barred(v,b) && roll(col,v,b.x,b.z,.4)>=0) near=b;
      }
      left=c && field[c.i] || 9999;
      if (home || left<3 || Math.hypot(a.x-v.x,a.z-v.z)<CREW.near) {
        if (Math.abs(v.speed)<5) return leave(p,8,to);
        a.buttons=4; return;
      }
      near??=a.end; next??=a.end;
      bend=turnTo(v,near);
      const later=Math.abs(turnTo(v,next));
      bend+=(probe(v,.4,5)-probe(v,-.4,5))*.07;
      const turn=Math.abs(bend);
      let pace=turn>1.1?.3:turn>.4 || later>.6?.42:1;
      if (wits<.5) pace*=.7;
      a.moveX=limit(-bend*2.4); a.moveZ=pace;
      if (v.speed>pace*18+5) { a.moveZ=0; a.buttons=4; }
      else if (wits>=.5 && turn<.15 && later<.2 && left>12 && probe(v,0,18)===18) a.buttons=8;
    }
    // No headway: back off and counter-steer twice, then walk. Nobody grinds along a wall for ever.
    if (left<a.best-.5) { a.best=left; a.slow=a.still=a.tries=0; }
    else if (moved<1) a.still+=e;
    if (a.still>CREW.stuck+a.tries*.8 || a.slow>9) {
      if (a.tries===2 || a.slow>9) return leave(p,12,to);
      a.tries++; a.back=.8; a.side=bend<0?-1:1;
    }
    if (a.back>0) { a.back-=e; a.moveX=a.side; a.moveZ=-1; a.buttons=v.air?4:0; }
  }
  /** One tick of a bot around vehicles. `foe` is whom it fights, `to` where it is going, both optional.
      Returns the vehicle to walk to, if any. A bot in seat 0 leaves its controls in ride.ai. */
  function crew(p,to,wits,dt,foe,ring) {
    const v=p.ride;
    if (!v) {
      if (!((p.askIn-=dt)>0)) { p.askIn=.3+p.id%7*.01; p.hail=seek(p,to,wits,foe); }
      return p.hail;
    }
    if (v.hp<v.maxHp*CREW.critical) leave(p,8,to);
    else if (!p.seat) pilot(p,to,wits,dt,ring);
    else if (v.seats[0]!==null) p.alone=0;
    else if ((p.alone+=dt)>.35) {
      // The wheel is free. Follow a person out, or finish the trip of a bot, but only from the ground.
      const q=who(v.ai.last);
      if (q?.hp && !isBot(q) || v.air && !v.grounded || !wanted(p,v,to,wits)) leave(p,6,to);
      else sit(p,v,0);
    }
    return null;
  }
  function pin(v) {
    for (let i=0;i<4;i++) {
      const id=v.seats[i];
      if (id===null) continue;
      const p=who(id);
      if (p?.hp) place(p,v,i);
    }
  }
  function tail(col,x,y,z,a) {
    return col.blocked(x+4.4*Math.sin(a),y+1,z+4.4*Math.cos(a),.61,2.1,0);
  }
  function blades(col,x,y,z,yaw) {
    return col.blocked(x,y+2.72,z,4.6,.4,0) || tail(col,x,y,z,yaw);
  }
  function drive(v,cmd,dt) {
    const air=v.air, feel=feelOf(v), turn=limit(cmd.moveX), gas=limit(cmd.moveZ), b=cmd.buttons|0;
    const brake=!air && (b&4), pilot=v.seats[0]!==null;
    v.boost=!!(!air && gas>0 && b&8 && !brake);
    const speed=gas*(air?23:v.boost?feel.fast:gas<0?9:feel.top), old=v.speed;
    const rate=dt*(air?12:brake?feel.brake:v.boost?feel.nitro:feel.pull);
    v.speed+=limit(((brake?0:speed)-old)/rate)*rate;
    const steer=turn*(air?1:limit(v.speed/3));
    const col=collision(), yaw=wrap(v.yaw-steer*dt*(air?1.48:brake?feel.whip:feel.turn));
    if (!air || !steer || !tail(col,v.x,v.y,v.z,yaw)) v.yaw=yaw;
    v.side+=((air?turn*4:brake?-steer*v.speed*feel.slide:0)-v.side)*Math.min(1,dt*(brake?feel.grip:9));
    const lift=pilot?((b&4?1:0)-(b&16?1:0))*8:v.team==null?-3:0;
    if (air) v.lift+=(lift-v.lift)*Math.min(1,dt*7);
    const c=Math.cos(v.yaw), s=Math.sin(v.yaw), startY=v.y;
    const parts=Math.ceil(dt*30), h=dt/parts;
    for (let i=0;i<parts;i++) {
      if (air) {
        const floor=col.ground(v.x,v.y,v.z,.1,.05,false);
        const y=Math.min(42,Math.max(0,floor,v.y+v.lift*h));
        if (!col.blocked(v.x,y,v.z,v.r,v.height,.015) && !blades(col,v.x,y,v.z,v.yaw) && !occupied(v.x,y,v.z,v,v.r)) v.y=y;
        if (v.y!==y || y===floor || y===42) v.lift=0;
      }
      if (Math.abs(v.speed)+Math.abs(v.side)<.001) continue;
      const x=v.x+h*(c*v.side-s*v.speed),z=v.z-h*(s*v.side+c*v.speed);
      const q=col.shift(v,x,z,v.r,air?.08:.48);
      if (q && !occupied(q.x,v.y,q.z,v,v.r)) {
        const top=col.ground(q.x,v.y,q.z,.1,air?.08:.48,false);
        const y=air?Math.max(v.y,top):top;
        if (top>=0 && y>=v.y-.5 && !col.blocked(q.x,y,q.z,v.r,v.height,air?.08:.48) && (!air || !blades(col,q.x,y,q.z,v.yaw))) {
          if (q.hit) v.speed*=1-Math.abs(s*q.nx+c*q.nz)*.6;
          v.x=q.x; v.z=q.z; v.y=y; continue;
        }
      }
      v.speed=v.side=0; break;
    }
    if (air) v.grounded=v.y<=col.ground(v.x,v.y,v.z,.1,.05,false);
    const slope=air?-v.speed*.009:limit((v.y-startY)/(v.speed*dt||1))*.85+limit((v.speed-old)/dt/40)*.08;
    v.pitch+=(slope-v.pitch)*Math.min(1,dt*9);
    v.roll+=((air?-steer*.3:-turn*limit(v.speed/feel.full)*feel.lean)-v.roll)*Math.min(1,dt*7);
    pin(v);
  }
  // Nobody sends the chutes of others, but their height and fall give them away.
  function descend(p,dt) {
    const h=drop(p,collision()), fall=(p.fellFrom-p.y)/dt;
    p.fellFrom=p.y;
    if (h<.2 || fall>CHUTE.fall+4 || !p.alive) stow(p);
    else if (h>CHUTE.height) p.chute=true;
  }
  const motionKeys=["x","y","z","pitch","roll"];
  function tick(dt,remote=false) {
    clock+=dt;
    if (remote) for (const p of players) if (p.remote && p.eject && !p.ride) descend(p,dt);
    for (const v of list) {
      if (remote) {
        const t=v.goal;
        if (!t) continue;
        const k=Math.min(1,dt*32);
        for (const key of motionKeys) v[key]+=(t[key]-v[key])*k;
        v.yaw+=wrap(t.yaw-v.yaw)*k;
        pin(v);
      } else if (!v.hp) {
        if ((v.wait-=dt)>1e-8) continue;
        const fresh=parked(starts[v.id-1],v.id-1);
        if (!occupied(fresh.x,fresh.y,fresh.z,v,v.r) && !players.some(p=>p.hp && Math.abs(p.y-fresh.y)<3 && (p.x-fresh.x)**2+(p.z-fresh.z)**2<10)) Object.assign(v,fresh);
      } else if (v.seats[0]===null && (v.speed || Math.abs(v.side)>.001 || v.air && !v.grounded || Math.abs(v.roll)+Math.abs(v.pitch)>.001)) drive(v,empty,dt);
    }
  }
  function sync(rows) {
    if (!rows) return;
    for (const v of list) {
      let t;
      for (const q of rows) if (q.id===v.id) { t=q; break; }
      if (!t) continue;
      for (const p of players) if (p.ride===v && t.seats[p.seat]!==p.id) {
        detach(p);
        // Whoever only changed seats is pinned again below and leaves nothing behind.
        if (v.air && !t.seats.includes(p.id)) { p.eject=true; p.fellFrom=p.y; }
      }
      if (!v.goal || !v.hp || Math.hypot(v.x-t.x,v.y-t.y,v.z-t.z)>4) Object.assign(v,t);
      v.goal=t; v.seats=t.seats.slice(); v.hp=t.hp; v.speed=t.speed; v.boost=t.boost;
      v.team=null;
      for (const p of players) if (v.seats.includes(p.id)) { v.team=owner(p); break; }
      pin(v);
    }
  }
  function separate(p) {
    if (p.ride || !p.hp) return;
    for (const v of list) {
      const x=p.x-v.x,r=v.r+.36;
      if (Math.abs(x)>=r || !v.hp) continue;
      const z=p.z-v.z,d=x*x+z*z;
      if (d>=r*r || p.y>=v.y+v.height || p.y+1.8<=v.y) continue;
      const k=r/Math.sqrt(d||1);
      const q=collision().shift(p,v.x+(d?x:1)*k,v.z+z*k,.36,.3);
      if (q) { p.x=q.x; p.z=q.z; p.bumped=true; }
    }
  }
  // Server only. The directory keeps one second at 30 Hz, live rooms 400 ms
  // at 60 Hz. Rewind a shot's intersection without moving today's occupants.
  function record(tick) {
    for (const v of list) {
      if (!v.hp) { v.trail=null; continue; }
      const ring=v.trail??=[];
      const sample=ring[tick%32]??={};
      sample.tick=tick; sample.x=v.x; sample.y=v.y; sample.z=v.z; sample.yaw=v.yaw;
    }
  }
  // Intersect the oriented chassis before accepting any more distant body or wall.
  function trace(skip,x,y,z,dx,dy,dz,reach,tick) {
    let best=null;
    for (const v of list) {
      if (!v.hp || skip===v) continue;
      const sample=tick!=null && v.trail?.[tick%32];
      const pose=sample && sample.tick===tick?sample:v;
      const a=x-pose.x,b=z-pose.z;
      if (a*a+b*b>(reach+3)**2) continue;
      const c=Math.cos(pose.yaw),s=Math.sin(pose.yaw), box=BOX[v.air?"heli":v.style==="bike"?"bike":"car"];
      let lo=0,hi=reach;
      for (let axis=0;axis<3 && hi>=lo;axis++) {
        const u=axis===0?c*a-s*b:axis===1?y-pose.y-box[3]:s*a+c*b;
        const d=axis===0?c*dx-s*dz:axis===1?dy:s*dx+c*dz, r=box[axis];
        if (Math.abs(d)<1e-8) { if (Math.abs(u)>r) hi=-1; continue; }
        const t=-u/d,h=r/Math.abs(d);
        lo=Math.max(lo,t-h); hi=Math.min(hi,t+h);
      }
      if (hi>=lo && lo<reach) { reach=lo; best={t:lo,struck:v,zone:"upper"}; }
    }
    return best;
  }
  function damage(v,p,amount) {
    if (!v.hp || !p || !hit || v===p.ride || !friendly && v.team===owner(p)) return;
    const n=Math.min(v.hp,Math.round(amount));
    if (n<=0) return;
    v.hp-=n; hit(v,p,n);
    if (v.hp) return;
    v.wait=35;
    for (const q of players) if (q.ride===v) exit(q,true);
    // Nothing of the drive may outlive the hull: no jets, no crew and no bot at the controls.
    Object.assign(v,{speed:0,side:0,lift:0,roll:0,pitch:0,boost:false,team:null,seats:[null,null,null,null]});
    Object.assign(v.ai,{moveX:0,moveZ:0,buttons:0,x:Infinity,end:null,wait:0,back:0,last:null});
    explode(v,p);
  }
  function splash(p,x,y,z,r,power,skip) {
    for (const v of list) {
      if (v===skip || !v.hp) continue;
      const d=Math.hypot(v.x-x,v.y+1-y,v.z-z);
      if (d<r && collision().clear(x,y+.1,z,v.x,v.y+1,v.z)) damage(v,p,power*Math.min(1,(r-d)/(r*.65)));
    }
  }
  return {list,nearby,request,survey,crew,exit,detach,drive,tick,separate,record,trace,damage,splash,sync,occupied};
}
