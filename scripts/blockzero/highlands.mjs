// Author drop zones and spawns against the actual movement hull, then export
// the same compacted IDs that the playfield uses for its reachable graph.
import {readFileSync, writeFileSync} from "node:fs";
import {buildNav} from "../../src/games/blockzero/nav.js";
import {createCollision} from "../../src/games/blockzero/collision.js";

const layout = JSON.parse(readFileSync(process.argv[2]));
const {id, size:[w,d], colliders} = layout;
const folder = new URL("../../public/blockzero/maps/"+id+"/",import.meta.url);
const hull = createCollision(colliders, layout.size);
const nav = buildNav({...layout,spawns:{alpha:[[-w/2+4,0,0]]}},hull);
const distance = ([x,,z],[u,,v])=>Math.hypot(x-u,z-v);
const pool=[];
for (let x=3-w/2; x<w/2-2; x++) for (let z=3-d/2; z<d/2-2; z++) {
  for (const y of [0,1.8,3.6]) {
    if (hull.blocked(x,y,z,1.6,2,.001)) continue;
    if ([[0,0],[1.5,0],[-1.5,0],[0,1.5],[0,-1.5]].some(([a,b])=>
      Math.abs(hull.ground(x+a,y,z+b,0,.01)-y)>.001)) continue;
    const n=nav.near(x,y,z);
    if (!n || Math.abs(n.y-y)>.001 || Math.hypot(n.x-x,n.z-z)>1) continue;
    pool.push([x,y,z,x<0?-90:90]);
  }
}
const selected=[];
function spread(candidates,count) {
  const points=candidates.map(p=>({p, gap:Math.min(...selected.map(q=>distance(p,q)))}));
  return Array.from({length:count},()=>{
    const {p,gap}=points.reduce((a,b)=>a.gap>=b.gap?a:b);
    if (gap<3.5) throw Error("Too few separated seats");
    selected.push(p);
    for (const item of points) item.gap=Math.min(item.gap,distance(p,item.p));
    return p;
  });
}
const alpha=spread(pool.filter(p=>p[0]<-14),40);
const bravo=spread(pool.filter(p=>p[0]>14),40);
const centre=spread(pool,24);
layout.spawns={alpha,bravo,ffa:[...centre,...alpha,...bravo]};
// Keep a separate, completely open insertion pool for modes with aerial entry.
selected.length=0;
const drops=spread(pool.filter(([x,y,z])=>y===0 && hull.ceiling(x,.01,z,.36)===Infinity),100);
layout.spawns.br=drops;
layout.spawns.resurgence=drops;
layout.domination=layout.hardpoints.slice(0,3);
const graph=nav.export(), ids=new Map(nav.nodes.map((n,i)=>[n.i,i]));
for (const row of graph.nodes) row[5]=row[5].map(id=>ids.get(id));
const back=graph.nodes.map(()=>[]);
for (const [i,row] of graph.nodes.entries()) for (const j of row[5]) back[j].push(i);
const reached=new Set([0]);
for (const i of reached) for (const j of back[i]) reached.add(j);
if (reached.size!==back.length) throw Error(id+": no return route for "+(back.length-reached.size)+" nodes");
for (const [name,data] of Object.entries({manifest:layout,navmesh:graph}))
  writeFileSync(new URL(name+".json",folder),JSON.stringify(data)+"\n");
console.log(id,colliders.length,"boxes",nav.nodes.length,"nodes",drops.length,"drops");
