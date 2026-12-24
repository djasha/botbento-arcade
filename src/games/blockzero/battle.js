// Shared local and authoritative BR rules. Deadlines are integer simulation
// ticks, including reductions. Only the local view counts down in seconds.
export const WIPE_XP = 150;
const delays = [0, 12, 16, 20];
const distance2 = (a,b) => (a.x-b.x)**2 + (a.z-b.z)**2;
export const squadOf = (seat,size) => 1 + Math.floor(seat/size);

export function squadmate(players,p) {
  for (const q of players) if (q !== p && q.team === p.team && q.hp > 0 && !q.away) return q;
}

// Choose from the walkable component, inside the ring even when the last
// surviving teammate is in gas. Prefer space and avoid temporary cover.
export function landing(nodes,players,ring,anchor,covers,fleet) {
  let best, cost = Infinity;
  const safe = (ring.radius-.45)**2;
  for (let i=0;i<nodes.length;i++) {
    const n=nodes[i];
    if (distance2(n,ring)>safe) continue;
    let d=distance2(anchor,n);
    if (d>=cost) continue;
    if (fleet?.occupied(n.x,n.y,n.z)) continue;
    if (covers) for (const {box} of covers)
      if (n.x>box[0]-.4 && n.x<box[3]+.4 && n.z>box[2]-.4 && n.z<box[5]+.4) d=Infinity;
    if (d>=cost) continue;
    for (const q of players) if (q.hp>0 && !q.away) {
      const gap=distance2(q,n);
      if (gap<1) d+=10000;
      else if (q.team!==anchor.team && gap<36) d+=36-gap;
      if (d>=cost) break;
    }
    if (d<cost) { best=n; cost=d; }
  }
  return best;
}

export function createBattle(mode,players,size,seconds,hz,radius,{spawn,wipe,cut,disable,gas,local=false}) {
  const ring={squadSize:size,x:0,z:0,radius,phase:1,left:seconds/4,active:mode==="resurgence",alive:0,squads:0};
  const teams=new Uint8Array(101);
  const duration=seconds*hz;
  function wait(p,t,now=0) {
    p.redeployAt=t;
    p.respawn=local && t ? (t-now)/hz : t;
    p.eliminated=!t;
  }
  function clock(t,elapsed=t) {
    ring.phase=Math.min(4,1+Math.floor(4*elapsed/duration));
    ring.left=Math.max(0,Math.ceil((duration*ring.phase/4-elapsed)/hz));
    ring.radius=elapsed>=duration?0:Math.max(.5,radius*(1-elapsed/(duration*.9)));
    if (ring.active && ring.phase===4) {
      ring.active=false;
      for (const p of players) if (p.redeployAt) wait(p,0);
      disable();
    }
    if (!ring.active) return;
    for (const p of players) if (p.redeployAt && !p.away) {
      if (p.redeployAt>t) continue;
      const anchor=squadmate(players,p);
      if (!anchor) wait(p,0);
      else spawn(p,anchor);
    }
  }
  function death(victim,killer,t) {
    const mate=size>1 && squadmate(players,victim);
    wait(victim,mate && ring.active ? t+hz*delays[ring.phase] : 0,t);
    if (mate || size===1) return;
    for (const p of players) if (p.team===victim.team && p.redeployAt) wait(p,0);
    if (killer && killer.team!==victim.team) wipe(killer,victim);
  }
  function reduce(p,amount,t) {
    if (!ring.active || !p.hp || p.away || size===1) return;
    for (const q of players) if (q.team===p.team && q.redeployAt) {
      const left=Math.max(0,q.redeployAt-t-amount*hz);
      cut(q,amount);
      if (left) wait(q,t+left,t);
      else spawn(q,p);
    }
  }
  function count() {
    teams.fill(0);
    let last=0;
    ring.alive=ring.squads=0;
    for (const p of players) if (p.hp>0 && !p.away) {
      last=p.team;
      ring.alive++;
      if (!teams[last]++) ring.squads++;
    }
    return last;
  }
  // Resolve gas one victim at a time so a simultaneous tick cannot kill
  // the winners. At full collapse the closest survivor holds the circle.
  function resolve(t) {
    let last=count();
    if (ring.squads<=1) return last;
    if (ring.radius && t%hz!==0) return;
    let centre;
    if (!ring.radius) for (const p of players) if (p.hp>0 && !p.away &&
        (!centre || distance2(p,ring)<distance2(centre,ring))) centre=p;
    for (const p of players) {
      if (!p.hp || p.away || p===centre || !centre && distance2(p,ring)<=ring.radius**2) continue;
      gas(p,centre?p.hp:10);
      if (!p.hp) {
        last=count();
        if (ring.squads<=1) return last;
      }
    }
  }
  return {ring,clock,death,reduce,count,resolve};
}
