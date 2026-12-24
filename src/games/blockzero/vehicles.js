// Shared, metre-based simulation. Seats contain player ids (including local id 0).
// Controls are one-shot requests: 1 toggles boarding, 2 cycles, 3..6 select a seat.
export const pads = {
  neorebirth: [[-3,0,41,0],[98,5.4,18,1.34],[25,0,62,.38]],
  coastalmeridian: [[-30,0,-2,-1.96],[34,0,29,.6]],
  canyonoutpost: [[-17,4,0,-1.57],[29,4,-18,2]],
  froststation: [[-24,0,28,-1.57],[37,3.6,-4,1.7]],
  citadelruins: [[-31,0,17,-1.57],[-42,1.8,6,-1.4]],
};
const limit = n => Math.max(-1,Math.min(1,n||0));
const wrap = n => Math.atan2(Math.sin(n),Math.cos(n));
const empty = {};
export const critical = v => v.hp < (v.air ? 147 : 200);

function parked([x,y,z,yaw],i) {
  const air=i>0, hp=air?420:500;
  return {id:i+1,kind:air?"heli":"rover",air,x,y,z,yaw,padY:y,hp,maxHp:hp,
    seats:[null,null,null,null],team:null,height:air?2.95:2.1,r:air?2.65:2.2,
    grounded:true,speed:0,lift:0,side:0,roll:0,pitch:0,boost:false,wait:0};
}

// The grav-chute. Leaving a vehicle sets p.eject. More than `height` metres up that opens p.chute, which
// holds the fall to `fall` and steers at up to `speed`, all in metres and seconds. No chute without p.eject.
export const CHUTE = { height:4.5, fall:5.8, speed:8.5 };
export const drop = (p,col) => p.y-col.ground(p.x,p.y,p.z,.24,.3);
export const bail = (p,col) => p.chute=!!p.eject && !p.grounded && (!!p.chute || drop(p,col)>CHUTE.height);
export const stow = p => { p.chute=p.eject=false; };

function place(p,v,i) {
  const side=(i%2?1:-1)*(i?1.03:.52), along=i<2?.53:-.64;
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

export function createFleet(id,collision,players,{solo=false,friendly=false,hit,explode}={}) {
  const starts=pads[id]??[], list=starts.map(parked);
  const owner=p=>solo?p.id:p.team;
  const occupied=(x,y,z,skip,r=.4)=>list.some(v=>v!==skip && v.hp && y<v.y+v.height && y+1.82>v.y && (x-v.x)**2+(z-v.z)**2<(r+v.r)**2);
  // Include glass and map clips on boarding and exit, even where a bullet could pass.
  const clear=(v,x,y,z)=>!collision().raycast(v.x,v.y+1,v.z,x-v.x,y-v.y,z-v.z,1,true,true,true);
  function nearby(p) {
    if (!p?.hp || p.ride || p.mantle>0) return;
    return list.find(v=>v.hp && (v.team==null || v.team===owner(p)) && v.seats.includes(null)
      && (v.x-p.x)**2+(v.y-p.y)**2+(v.z-p.z)**2<=4.2**2
      && clear(v,p.x,p.y,p.z));
  }
  function exit(p,force=false) {
    const v=p.ride;
    if (!v) return false;
    const col=collision();
    for (let n=0;n<16;n++) {
      const a=v.yaw+(p.seat%2?0:Math.PI)+n*Math.PI/8;
      const x=v.x+Math.cos(a)*(v.r+.55), z=v.z-Math.sin(a)*(v.r+.55);
      const floor=col.ground(x,v.y,z,.2,.4,false), y=Math.max(floor,v.y);
      if (floor<0 || !col.inside(x,z,.38) || col.blocked(x,y,z,.38,1.82,.01) || !clear(v,x,y,z)
        || occupied(x,y,z,v) || players.some(q=>q!==p && q.hp && Math.abs(q.y-y)<1.82 && (x-q.x)**2+(z-q.z)**2<.6)) continue;
      detach(p);
      // Keys still held from flying do not count as a wish to cut the chute.
      Object.assign(p,{x,y,z,grounded:y===floor,eject:y>floor,hop:true,down:true});
      bail(p,col);
      return true;
    }
    if (force) { detach(p); p.eject=p.hop=p.down=true; p.grounded=false; bail(p,col); }
    return false;
  }
  function request(p,action) {
    if (!p.hp || p.away || p.throwing>0 || p.melee>0) return false;
    if (action===1 && p.ride) return exit(p);
    const v=p.ride || action===1 && nearby(p);
    if (!v) return false;
    let i=action-3;
    if (action===1) i=v.seats.indexOf(null);
    if (action===2) for (let j=1;j<4;j++) {
      const next=(p.seat+j)%4;
      if (v.seats[next]===null) { i=next; break; }
    }
    if (v.seats[i]!==null) return false;
    detach(p);
    v.seats[i]=p.id; v.team=owner(p);
    p.engaged=true; p.shield=0; p.eject=false;
    place(p,v,i);
    return true;
  }
  function pin(v) {
    for (let i=0;i<4;i++) {
      const id=v.seats[i];
      if (id===null) continue;
      const p=players.find(q=>q.id===id);
      if (p?.hp) place(p,v,i);
    }
  }
  function drive(v,cmd,dt) {
    const air=v.air, turn=limit(cmd.moveX), gas=limit(cmd.moveZ), b=cmd.buttons|0;
    const brake=!air && (b&4), pilot=v.seats[0]!==null;
    v.boost=!!(!air && gas>0 && b&8 && !brake);
    const speed=gas*(air?23:v.boost?29:gas<0?9:18), old=v.speed;
    const rate=dt*(brake?24:air?12:v.boost?22:15);
    v.speed+=limit(((brake?0:speed)-old)/rate)*rate;
    const steer=turn*(air?1:limit(v.speed/3));
    const col=collision(), yaw=wrap(v.yaw-steer*dt*(air?1.48:brake?3.4:2.15));
    const tail=(x,y,z,a)=>col.blocked(x+4.4*Math.sin(a),y+1,z+4.4*Math.cos(a),.61,2.1,0);
    const blades=(x,y,z)=>air && (col.blocked(x,y+2.72,z,4.6,.4,0) || tail(x,y,z,v.yaw));
    if (!air || !steer || !tail(v.x,v.y,v.z,yaw)) v.yaw=yaw;
    v.side+=((air?turn*4:brake?-steer*v.speed*.54:0)-v.side)*Math.min(1,dt*(brake?4:9));
    const lift=pilot?((b&4?1:0)-(b&16?1:0))*8:v.team==null?-3:0;
    if (air) v.lift+=(lift-v.lift)*Math.min(1,dt*7);
    const c=Math.cos(v.yaw), s=Math.sin(v.yaw), startY=v.y;
    const parts=Math.ceil(dt*30), h=dt/parts;
    for (let i=0;i<parts;i++) {
      if (air) {
        const floor=col.ground(v.x,v.y,v.z,.1,.05,false);
        const y=Math.min(42,Math.max(0,floor,v.y+v.lift*h));
        if (!col.blocked(v.x,y,v.z,v.r,v.height,.015) && !blades(v.x,y,v.z) && !occupied(v.x,y,v.z,v,v.r)) v.y=y;
        if (v.y!==y || y===floor || y===42) v.lift=0;
      }
      if (Math.abs(v.speed)+Math.abs(v.side)<.001) continue;
      const x=v.x+h*(c*v.side-s*v.speed),z=v.z-h*(s*v.side+c*v.speed);
      const q=col.shift(v,x,z,v.r,air?.08:.48);
      if (q && !occupied(q.x,v.y,q.z,v,v.r)) {
        const top=col.ground(q.x,v.y,q.z,.1,air?.08:.48,false);
        const y=air?Math.max(v.y,top):top;
        if (top>=0 && y>=v.y-.5 && !col.blocked(q.x,y,q.z,v.r,v.height,air?.08:.48) && !blades(q.x,y,q.z)) {
          if (q.hit) v.speed*=1-Math.abs(s*q.nx+c*q.nz)*.6;
          v.x=q.x; v.z=q.z; v.y=y; continue;
        }
      }
      v.speed=v.side=0; break;
    }
    if (air) v.grounded=v.y<=col.ground(v.x,v.y,v.z,.1,.05,false);
    const slope=air?-v.speed*.009:limit((v.y-startY)/(v.speed*dt||1))*.85+limit((v.speed-old)/dt/40)*.08;
    v.pitch+=(slope-v.pitch)*Math.min(1,dt*9);
    v.roll+=(-steer*(air?.3:.09)-v.roll)*Math.min(1,dt*7);
    pin(v);
  }
  // Nobody sends the chutes of others, but their height and fall give them away.
  function descend(p,dt) {
    const h=drop(p,collision()), fall=(p.fellFrom-p.y)/dt;
    p.fellFrom=p.y;
    if (h<.2 || fall>CHUTE.fall+4 || !p.alive) stow(p);
    else if (h>CHUTE.height) p.chute=true;
  }
  function tick(dt,remote=false) {
    if (remote) for (const p of players) if (p.remote && p.eject && !p.ride) descend(p,dt);
    for (const v of list) {
      if (remote) {
        const t=v.goal;
        if (!t) continue;
        const k=Math.min(1,dt*32);
        for (const key of ["x","y","z","pitch","roll"]) v[key]+=(t[key]-v[key])*k;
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
      const t=rows.find(q=>q.id===v.id);
      if (!t) continue;
      for (const p of players) if (p.ride===v && t.seats[p.seat]!==p.id) {
        detach(p);
        if (v.air) { p.eject=true; p.fellFrom=p.y; }
      }
      if (!v.goal || !v.hp || Math.hypot(v.x-t.x,v.y-t.y,v.z-t.z)>4) Object.assign(v,t);
      v.goal=t; v.seats=t.seats.slice(); v.hp=t.hp; v.speed=t.speed; v.boost=t.boost;
      const crew=players.find(p=>v.seats.includes(p.id));
      v.team=crew?owner(crew):null;
      pin(v);
    }
  }
  function separate(p) {
    if (p.ride || !p.hp) return;
    for (const v of list) {
      const x=p.x-v.x,z=p.z-v.z,d=x*x+z*z,r=v.r+.36;
      if (!v.hp || d>=r*r || p.y>=v.y+v.height || p.y+1.8<=v.y) continue;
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
      const c=Math.cos(pose.yaw),s=Math.sin(pose.yaw);
      let lo=0,hi=reach;
      for (const [u,d,r] of [[c*a-s*b,c*dx-s*dz,1.12],[y-pose.y-(v.air?1.3:1),dy,v.air?1.12:.92],[s*a+c*b,s*dx+c*dz,v.air?2.25:2]]) {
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
    v.wait=35; v.speed=0;
    for (const q of players) if (q.ride===v) exit(q,true);
    explode(v,p);
  }
  function splash(p,x,y,z,r,power,skip) {
    for (const v of list) {
      if (v===skip || !v.hp) continue;
      const d=Math.hypot(v.x-x,v.y+1-y,v.z-z);
      if (d<r && collision().clear(x,y+.1,z,v.x,v.y+1,v.z)) damage(v,p,power*Math.min(1,(r-d)/(r*.65)));
    }
  }
  return {list,nearby,request,exit,detach,drive,tick,separate,record,trace,damage,splash,sync,occupied};
}
