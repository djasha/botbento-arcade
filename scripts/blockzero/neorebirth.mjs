// Derive seats and the exported graph from the exact hull used in matches.
import {readFileSync, writeFileSync} from "node:fs";
import {createCollision} from "../../src/games/blockzero/collision.js";
import {buildNav} from "../../src/games/blockzero/nav.js";

const folder = new URL("../../public/blockzero/maps/neorebirth/",import.meta.url);
const layout = JSON.parse(readFileSync(process.argv[2]));
const col = createCollision(layout.colliders,layout.size);
const nav = buildNav({...layout,spawns:{alpha:[[-3,3,-3]]}},col);
const seats = [], starts = [];
const levels = [0,1.6,3,3.6,5.4,6,8,8.9];
const candidates = [];
for (let x=-106; x<=106; x+=2) for (let z=-68; z<=70; z+=2) {
  for (const y of levels) {
    if (Math.abs(col.ground(x,y,z,0,.01)-y)>.001 || col.blocked(x,y,z,1.6,2,.01)) continue;
    if ([[-1.5,0],[1.5,0],[0,1.5],[0,-1.5]].some(([u,v])=>Math.abs(col.ground(x+u,y,z+v)-y)>.01)) continue;
    const node=nav.near(x,y,z);
    if (!node || Math.abs(node.y-y)>.01 || Math.hypot(x-node.x,z-node.z)>1.1) continue;
    candidates.push([x,y,z,x<0?-90:90]);
  }
}
const dist=([x,,z],[u,,v])=>Math.hypot(x-u,z-v);
function choose(pool,score) {
  const best=pool.reduce((a,b)=>score(a)>=score(b)?a:b);
  seats.push(best);
  return best;
}
for (const {p} of layout.hardpoints) starts.push(choose(candidates,s=>-dist(s,p)-Math.abs(s[1]-p[1])*3));
for (const p of [[-3,8.9,11],[-3,3,10],[3,6,-17],[-74,3.6,-6],[-12,0,65],[46,1.6,-16]]) {
  starts.push(choose(candidates.filter(s=>seats.every(t=>dist(s,t)>=5)),s=>-dist(s,p)-Math.abs(s[1]-p[1])*6));
}
function team(side) {
  // Farthest-point sampling. Only the last placement can reduce the
  // minimum clearance cached for each remaining candidate.
  const pool=candidates.filter(s=>s[0]*side>=18).map(s=>({
    point:s, clearance:Math.min(...seats.map(t=>dist(s,t))),
  }));
  const selected=[];
  for(let i=0;i<56;i++) {
    const best=pool.reduce((a,b)=>a.clearance>=b.clearance?a:b);
    if(best.clearance<5) throw Error("Team starts need at least five metres of separation");
    seats.push(best.point);
    selected.push(best.point);
    for(const item of pool) item.clearance=Math.min(item.clearance,dist(item.point,best.point));
  }
  return selected;
}
const alpha=team(-1),bravo=team(1);
layout.spawns={alpha,bravo,ffa:[...starts,...alpha,...bravo]};
const graph=nav.export(), index=new Map(nav.nodes.map((n,i)=>[n.i,i]));
for(const row of graph.nodes) row[5]=row[5].map(i=>index.get(i));
for (const [name,data] of Object.entries({manifest:layout,navmesh:graph})) {
  writeFileSync(new URL(name+".json",folder),JSON.stringify(data)+"\n");
}
console.log(nav.nodes.length,"nodes,",layout.colliders.length,"colliders,",seats.length,"seats");
