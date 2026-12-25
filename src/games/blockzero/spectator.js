import { Vector3 } from "three";
import { CAMOS } from "./awards.js";
import { titleOf } from "./vehicles.js";
import { EXPLOSIVE, WEAPONS } from "./weapons.js";

// Who each match is watching, keyed by its collision world, for the HUD to read.
const watching=new WeakMap();
export const watchedBy=collision=>watching.get(collision)??null;

const hazards={frag:"Frag grenade",vehicle:"Vehicle",orbital:"Orbital strike",melee:"Thermal Blade",gas:"Ring gas",fall:"Fall"};
export const weaponName=id=>WEAPONS[id]?.name??hazards[id]??"";
/** The finish on a gun, or nothing for a factory one. */
export const finishName=camo=>camo && camo!=="factory" ? CAMOS.find(c=>c.id===camo)?.name??"" : "";
export const killTag=({weapon,zone}={})=>weapon==="melee"?"THERMAL BLADE":weapon==="vehicle"?"VEHICLE":
  EXPLOSIVE.has(weapon)?"EXPLOSIVE":zone==="head"?"HEADSHOT":"";
/** What the KILLCAM card adds to the death recap. */
export function killcam(k,zone) {
  return {weapon:weaponName(k?.weapon),finish:k?.finish??"",operator:k?.operator??"",
    tag:killTag({weapon:k?.weapon,zone:k?.zone??zone}),distance:Number.isFinite(k?.distance)?Math.round(k.distance)+"m":""};
}
/** The SPECTATING bar. Fills `out`, so a frame makes nothing new. */
export function watchTelemetry(p,{operator="",mode="1P",health}={},out={}) {
  const g=p.guns[p.gun], ride=p.ride;
  out.name=p.name; out.operator=operator; out.mode=mode;
  out.maxHp=Math.max(p.maxHp??health??100,1);
  out.hp=Math.max(0,Math.ceil(p.hp));
  out.weapon=p.knife?"Thermal Blade":g.stats.name;
  // Other players' magazines are not sent online, so theirs are left out.
  out.ammo=p.knife || p.remote?"":g.mag+" / "+g.reserve;
  out.ride=ride?titleOf(ride)+" · "+(p.seat?"Passenger":ride.air?"Flying":ride.style==="bike"?"Riding":"Driving"):"";
  out.record="K/D "+p.kills+" / "+p.deaths;
  return out;
}

export function targets(list,viewer,teams) {
  const alive=list.filter(p=>p.alive && p!==viewer);
  if (!teams || !viewer) return alive;
  const team=alive.filter(p=>p.team===viewer.team);
  return team.length?team:alive;
}
export function cycle(list,id,step,index) {
  if (!list.length) return null;
  const i=list.findIndex(p=>p.id===id);
  return list[index==null ? i<0 ? 0 : (i+step+list.length)%list.length : index%list.length];
}

// Sweep the near plane as well as the centre ray, shortening immediately and easing back out.
export function armLength(collision,origin,dir,distance) {
  let safe=distance;
  for (const x of [-.14,0,.14]) for (const y of [-.12,.12,0]) {
    const hit=collision.raycast(origin.x+x*dir.z,origin.y+y,origin.z-x*dir.x,dir.x,dir.y,dir.z,distance+.2,true,true);
    if (hit) safe=Math.min(safe,Math.max(0,hit.t-.18));
  }
  return safe;
}
export function spectator(collision) {
  // Metres behind the subject: on foot, in the rover and in the helicopter.
  const ON_FOOT=3.1, ROVER=7.5, HELI=11;
  const origin=new Vector3(),offset=new Vector3(),free=new Vector3();
  const modes=["1P","3P","Free"];
  let mode=0, id=null, yaw=0, pitch=0, arm=0, span=ON_FOOT, goal=ON_FOOT, start=true, step=.016;
  const seen={id:null,mode:modes[0]};
  if (collision && typeof collision==="object") watching.set(collision,seen);
  function switchTo(p) {
    if (!p || p.id===id) return;
    id=p.id; yaw=p.yaw; pitch=p.pitch-.09; arm=.3; start=true;
  }
  function place(camera,o) {
    camera.fov=66;
    if (mode===2) camera.position.copy(free);
    else {
      origin.set(o.x,o.y+o.height*.78,o.z);
      const s=Math.sin(yaw),c=Math.cos(yaw),r=span*Math.cos(pitch), side=.55*ON_FOOT/span;
      offset.set(s*r+c*side,.25-span*Math.sin(pitch),c*r-s*side);
      const distance=offset.length(),max=armLength(collision,origin,offset.normalize(),distance);
      arm=Math.min(max,arm+(max-arm)*(1-Math.exp(-step*10)));
      camera.position.copy(origin).addScaledVector(offset,arm);
    }
    camera.rotation.set(pitch,yaw,0,"YXZ");
  }
  return {
    get id(){return id;},get mode(){return modes[mode];},
    reset(){id=null; mode=0; start=true; seen.id=null; seen.mode=modes[0];},
    toggle(){mode=(mode+1)%3; start=true;arm=.4; seen.mode=modes[mode];},
    pick(list,delta=0,index){const p=cycle(list,id,delta,index);switchTo(p);seen.id=p?.id??null;return p;},
    update(p,input,dt) {
      if (!p || !mode) return null;
      step=dt;
      goal=p.ride ? p.ride.air ? HELI : ROVER : ON_FOOT;
      span=start ? goal : span+(goal-span)*(1-Math.exp(-dt*5));
      if (start) { free.set(p.x,p.y+p.height-.15,p.z); yaw=p.yaw; pitch=p.pitch-.09; start=false; }
      yaw+=input.look[0]; pitch=Math.max(-1.35,Math.min(1.35,pitch+input.look[1]));
      if (mode===2) {
        const s=Math.sin(yaw),c=Math.cos(yaw),v=input.moveZ*Math.cos(pitch);
        offset.set(c*input.moveX-s*v,input.moveZ*Math.sin(pitch)+!!(input.buttons&4)-!!(input.buttons&16),-s*input.moveX-c*v);
        const length=offset.length()*dt*(input.buttons&8?14:6);
        if (length) free.addScaledVector(offset.normalize(),armLength(collision,free,offset,length));
      }
      return place;
    }
  };
}
