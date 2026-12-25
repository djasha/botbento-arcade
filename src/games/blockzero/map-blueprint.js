// The same metre-based layout drives the game, offline cards and server browser.
import { testsiteCollision, extraMaps } from "./maps/extra-maps.js";
import { playerCap, resurgenceMaps } from "./maps/catalog.js";
import { MAT } from "./collision.js";
import { flies, pads } from "./vehicles.js";

const terrain = {
  testsite: ["Desert Range","#544337","Flank the bus through Coral House or Teal House."],
  depot: ["Industrial Yard","#293b46","Watch Cross Alley from the container stacks."],
  skydeck: ["Skyline Tower","#354052","Cross the skybridges above the landing pad."],
  spiredistrict: ["Urban Avenue","#394148","Use the arcades to break sightlines on the avenue."],
  canyonoutpost: ["Red-Rock Canyon","#603e31","Take the steel span or flank through the tunnels."],
  coastalmeridian: ["Harbor Town","#34494a","Cover the dockyard from the market ridge."],
  neonquay: ["Night Quay","#27364b","Follow the freight piers beneath the high line."],
  chromehelix: ["Megatower Atrium","#353854","Use the twin bridges to control the central atrium."],
  neorebirth: ["Cyberpunk Island","#253b50","Hold the ridge between Synth-Chem and the flight deck."],
  froststation: ["Arctic Outpost","#405e71","Cross the glacier to breach the research dome."],
  citadelruins: ["Limestone Fortress","#524f3d","Climb from Market Square to the upper keep."],
  verdantnexus: ["Cyberpunk Mega-City","#253d38","Drop between downtown towers, Bio-Domes, Solar Harbor and forest ridges."],
};
const layout = id => id==="testsite" ? testsiteCollision : extraMaps[id];

/** The cap follows the playlist. Without one, show the arena's featured capacity. */
export function mapMeta(id,mode) {
  if (!Object.hasOwn(terrain,id)) return null;
  const {size:[width,depth],night}=layout(id), [theme,,note]=terrain[id];
  const resurgence=resurgenceMaps.includes(id), vehicles=!!pads[id], bike=!!pads[id]?.some(p=>p[4]==="bike");
  const sizeTier=id==="verdantnexus"?"Mega":resurgence?"Large":width*depth<2000?"Compact":"Medium";
  const vertical=["skydeck","spiredistrict","chromehelix","canyonoutpost","citadelruins","neorebirth","verdantnexus"].includes(id);
  return {width,depth,sizeTier,theme,note,vehicles,bike,resurgence,night:!!night,vertical,
    maxPlayers:playerCap(id,mode??(resurgence?"resurgence":"tdm"))};
}

// Sort by the top surface once, leaving the shared simulation arrays untouched.
// Invisible clip walls include the sea around Neo Rebirth and must never draw as towers.
const layers=new Map();
function architecture(map) {
  if (!layers.has(map)) layers.set(map,map.colliders.filter(c=>c[8]!==MAT.clip && c[1]+c[4]>.02)
    .sort((a,b)=>a[1]+a[4]-b[1]-b[4]));
  return layers.get(map);
}

const cyan="#4fe9da", amber="#ffb84a";
export function drawMapBlueprint(canvas,id) {
  const meta=mapMeta(id), ctx=canvas.getContext?.("2d");
  if (!meta || !ctx) return;
  const {width,depth}=meta, map=layout(id), island=id==="neorebirth";
  const harbor=id==="neonquay" || id==="coastalmeridian" || id==="verdantnexus";
  const w=canvas.clientWidth||280, h=canvas.clientHeight||160, detail=w>=260 && h>=155;
  const dpi=Math.min(3,Math.max(detail?1:2,globalThis.devicePixelRatio||1));
  canvas.width=Math.round(w*dpi); canvas.height=Math.round(h*dpi);
  ctx.setTransform(canvas.width/w,0,0,canvas.height/h,canvas.width/2,canvas.height/2);
  const margin=detail?Math.min(30,h*.11):4;
  const scale=Math.min((w-margin*2)/width,(h-margin*2)/depth), a=width*scale/2,b=depth*scale/2;
  const rect=(x,y,r,s,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,r,s);};
  function line(x,y,u,v,color,weight=1) {
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(u,v);
    ctx.strokeStyle=color; ctx.lineWidth=weight; ctx.stroke();
  }
  const sea=ctx.createLinearGradient(-w/2,-h/2,w/2,h/2);
  sea.addColorStop(0,island?"#182646":"#07141e");
  sea.addColorStop(.56,island||harbor?"#093c52":"#102532");
  sea.addColorStop(1,island?"#2d2255":"#07121b");
  rect(-w/2,-h/2,w,h,sea);
  const floor=terrain[id][1];
  if (island) {
    // The island and freighter are built from contiguous horizontal floor strips.
    // Paint the whole shoreline first so only the outside contour survives.
    const land=map.colliders.filter(c=>c[1]+c[4]===0 && c[8]!==MAT.clip);
    for (const [edge,color] of [[10,"#7452cf33"],[5,"#299add66"],[1.5,"#4fe9daba"],[0,floor]]) {
      const m=detail?edge:edge*.28;
      for (const [x,,z,r,,s] of land) rect((x-r)*scale-m,(z-s)*scale-m,2*r*scale+2*m+.25,2*s*scale+2*m+.25,color);
    }
  } else {
    if (harbor) rect(-a,b,2*a,3,"#56dace99");
    rect(-a,-b,2*a,2*b,floor);
  }
  // Grid continues through the water. The major divisions correspond to A1–D4.
  for (let i=-8;i<=8;i++) {
    const color=i%4?"#b3dffc0e":"#bfecff29";
    line(a*i/8,-h/2,a*i/8,h/2,color); line(-w/2,b*i/8,w/2,b*i/8,color);
  }
  ctx.save();ctx.beginPath();ctx.rect(-a,-b,2*a,2*b);ctx.clip();
  for (const [x,y,z,r,t,s,yaw,ramp] of architecture(map)) {
    const u=r*scale,v=s*scale, top=y+t, high=top>=3, low=top<1.6;
    if (u*v<.14) continue;
    ctx.save();ctx.translate(x*scale,z*scale);ctx.rotate(-yaw);
    const offset=Math.min(top*.7,5,scale*.8);
    rect(-u+offset*.6,-v+offset,2*u,2*v,"#030b1699");
    const terrace=r*s>width*depth*.013;
    rect(-u,-v,2*u,2*v,terrace?"#ffffff29":low?"#536773":top>=6?"#9ababf":high?"#7897a6":"#607d8d");
    if (u+v>2) {
      ctx.lineWidth=detail?.85:.5;
      ctx.strokeStyle=high?"#9af5f1cc":low?"#96b8bc88":"#bcdae3b3";
      ctx.strokeRect(-u,-v,2*u,2*v);
      if (detail && Math.min(u,v)>5) {
        line(-u,-v,u,-v,high?"#bafaff":"#c8dce6aa",1.5);
        if (ramp) {
          for(let i=-2;i<=2;i++) line(i*u/3,-v,i*u/3,v,"#1c364986",1.5);
        } else if (high) {
          ctx.strokeStyle="#16394b70";ctx.strokeRect(2-u,2-v,2*u-4,2*v-4);
        }
      }
    }
    ctx.restore();
  }
  ctx.restore();
  ctx.lineWidth=1; ctx.strokeStyle=island?"#b0eafa55":"#c0e6efaa";ctx.strokeRect(-a,-b,2*a,2*b);
  if (detail) {
    ctx.font=(w>440?12:10)+"px monospace";ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.fillStyle="#b8d7dd";
    for(let i=0;i<4;i++) {
      const q=(i-1.5)/2;
      ctx.fillText("ABCD"[i],a*q,-b-margin/2);ctx.fillText(String(i+1),-a-margin/2,b*q);
      const dx=i%2?1:-1,dy=i<2?-1:1;
      line(a*dx,b*dy,(a-9)*dx,b*dy,cyan,2);line(a*dx,b*dy,a*dx,(b-9)*dy,cyan,2);
    }
    const metres=width>=500?100:width>=200?50:width>=80?20:width>=40?10:5, y=b+margin/2;
    line(-a,y,metres*scale-a,y,"#caebef",2);
    ctx.textAlign="left";ctx.fillText(metres+" m",metres*scale-a+6,y);
    ctx.textAlign="right";ctx.fillText("N ↑",a,y);
  }
  const k=detail?Math.min(1,scale*1.2,w/480):Math.min(.38,w/300);
  const bases=[map.spawns.alpha,map.spawns.bravo].map(team=>{
    const mean=j=>team.reduce((sum,p)=>sum+p[j],0)/team.length;
    return [mean(0),0,mean(2)];
  });
  const vehicles=pads[id]??[];
  // Label objectives on large plans only, where a name can clear the other symbols.
  if (w>=540 && h>=320) {
    const occupied=[], markers=[...map.hardpoints.map(o=>o.p),...vehicles,...bases];
    ctx.font="bold 10px monospace";ctx.textAlign="center";
    for (const {name,p:[x,,z]} of map.hardpoints) {
      const radius=name.length*3.1+5, cx=Math.max(radius-w/2+4,Math.min(x*scale,w/2-radius-4));
      for (const cy of [z*scale-21,z*scale+21]) {
        if (Math.abs(cy)>b-8 || occupied.some(([u,v,r])=>Math.abs(u-cx)<radius+r && Math.abs(v-cy)<17) ||
            markers.some(([u,,v])=>Math.abs(u*scale-cx)<radius+10 && Math.abs(v*scale-cy)<18)) continue;
        occupied.push([cx,cy,radius]);
        rect(cx-radius,cy-8,radius*2,16,"#06121beb");
        ctx.fillStyle="#e2f0f3";ctx.fillText(name.toUpperCase(),cx,cy);
        break;
      }
    }
  }
  for (const [i,[x,,z]] of bases.entries()) {
    ctx.save();ctx.translate(x*scale,z*scale);ctx.rotate(Math.atan2(-z,-x));ctx.scale(k,k);
    for (const d of [-6,1]) for (const side of [-1,1]) {
      line(d,side*7,d+5,0,"#071827",6);line(d,side*7,d+5,0,i?"#ff8672":cyan,3);
    }
    ctx.restore();
  }
  for (const {p:[x,,z]} of map.hardpoints) {
    ctx.save();ctx.translate(x*scale,z*scale);ctx.rotate(Math.PI/4);ctx.scale(k,k);
    rect(-7,-7,14,14,"#07131df2");ctx.strokeStyle=amber;ctx.lineWidth=2;ctx.strokeRect(-6,-6,12,12);
    rect(-2.5,-2.5,5,5,amber);ctx.restore();
  }
  for (const [i,pad] of vehicles.entries()) {
    const [x,,z]=pad;
    // Some helipads share the objective. Keep both symbols legible at thumbnail scale.
    let px=x*scale,py=z*scale;
    for (const {p:[u,,v]} of map.hardpoints) {
      const dx=px-u*scale,dy=py-v*scale,d=Math.hypot(dx,dy);
      if (d && d<20*k) {px+=dx*(20*k/d-1);py+=dy*(20*k/d-1);}
    }
    ctx.save();ctx.translate(px,py);ctx.scale(k,k);
    ctx.beginPath();ctx.arc(0,0,9,0,Math.PI*2);ctx.fillStyle="#06202c";ctx.fill();
    ctx.strokeStyle=cyan;ctx.lineWidth=1.5;ctx.stroke();
    if (flies(pad,i)) {
      for (const d of [-3,3]) rect(d-1,-5,2,10,cyan);
      rect(-3,-1,6,2,cyan);
    } else if (pad[4]==="bike") {
      for (const d of [-4,4]) rect(d-2,0,4,4,cyan);
      line(-4,1,3,-2,cyan,2.4); line(4,1,2,-4,cyan,1.6); rect(1,-5,4,1.6,cyan);
    } else {
      rect(-6,-1,12,4,cyan);rect(-4,-4,7,3,cyan);
      for (const d of [-4,3]) rect(d-1,3,3,2,cyan);
    }
    ctx.restore();
  }
}
