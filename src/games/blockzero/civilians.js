// Scenery only. These figures never enter a match, its collision index, or
// the event feed. All world queries are reads and the route seed is local.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const cities=new Set(["neorebirth","neonquay","spiredistrict","coastalmeridian","citadelruins","verdantnexus"]);
const disturbances=new Set(["fire","explode","orbital","flash","vehicle"]);
const squared=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
// Painted roads have no colliders. Keep a verge along the centre lines
// from neorebirth.py, the coastal highway and Spire's raised pavements.
const roads=[
  [-48,-3,-70,-3],[-55,-3,-55,-14],[-61,-3,-61,28],[-61,28,-51,28],[-51,28,-36,37],
  [-36,37,-3,37],[-3,37,-3,57],[-3,43,37,42],[37,42,42,31],[42,31,52,29],
  [52,29,52,-3],[42,-3,52,-3],[51,17,63,17],[-3,-35,-3,-32],[-3,-32,-31,-33],
  [-70,-3,-70,-18],[-70,-18,-80,-18],
];
function pavement(id,x,z) {
  if (id==="coastalmeridian") return z < -6 || z > 10;
  if (id==="spiredistrict") return Math.abs(x)>6.25 && Math.abs(x)<9.55;
  if (id==="verdantnexus") {
    // Stay in the Citadel district, clear of its central junction and
    // the two pairs of north/south and east/west streets.
    const u=Math.abs(x),v=Math.abs(z);
    return u<109 && v<109 && Math.min(u,v)>8.5 && Math.max(u,v)>16.5 &&
      Math.abs(u-47)>4.5 && Math.abs(v-47)>4.5;
  }
  if (id==="neorebirth") for (const [u,v,endX,endZ] of roads) {
    const dx=endX-u,dz=endZ-v,t=Math.max(0,Math.min(1,((x-u)*dx+(z-v)*dz)/(dx*dx+dz*dz)));
    if ((x-u-dx*t)**2+(z-v-dz*t)**2<13) return false;
  }
  return true;
}

function routes({manifest,nav,collision:col}) {
  const source=nav?.nodes ?? manifest.nav?.nodes ?? manifest.spawns.ffa, paths=[];
  const small=manifest.id==="spiredistrict", count=small?5:9;
  let seed=81273;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  // Rounded loops around reachable, street-level nodes. Validate the swept
  // footprint (including corners) once, rather than steering every frame.
  for(let i=0;i<1600 && paths.length<count;i++) {
    const node=source[Math.floor(random()*source.length)];
    if (!node) break;
    const [x,y,z]=Array.isArray(node)?node:[node.x,node.y,node.z];
    if (y>.4 || y<-.01 || !pavement(manifest.id,x,z)) continue;
    const along=small || random()<.5, a=along?.67:2.9, b=along?2.9:.67;
    if (paths.some(p=>Math.abs(p.x-x)<(small?1.6:7) && Math.abs(p.z-z)<(small?6:7))) continue;
    const path=[[-a+.48,-b],[a-.48,-b],[a,-b+.48],[a,b-.48],[a-.48,b],[-a+.48,b],[-a,b-.48],[-a,-b+.48]]
      .map(([dx,dz])=>({x:x+dx,y,z:z+dz}));
    let length=0, safe=true;
    for (let j=0;j<8 && safe;j++) {
      const p=path[j],q=path[(j+1)%8];
      p.d=length; p.length=Math.sqrt(squared(p,q)); length+=p.length;
      p.cover=nav?.near?.(p.x,y,p.z)?.cover??0;
      for(let t=0;t<p.length;t+=.28) {
        const u=p.x+(q.x-p.x)*t/p.length,v=p.z+(q.z-p.z)*t/p.length;
        if (!col.inside(u,v,.44) || !pavement(manifest.id,u,v) || col.blocked(u,y,v,.385,1.84,.04) ||
          Math.abs(col.ground(u,y,v,.16,.12,false)-y)>.035) { safe=false; break; }
      }
    }
    if(safe) paths.push({x,y,z,path,length,d:random()*length,dir:random()<.5?1:-1,
      size:.89+.12*random(),pace:.86+.53*random(),phase:random()*6,panic:0,duck:0,run:0,yaw:0});
  }
  // Pairs and singles use opposite ends of the same pavement. Stagger
  // their gait but share a pace so a pair keeps its spacing while walking.
  return paths.concat(paths.filter((_,i)=>small || i%4!==0).map(w=>({...w,
    d:(w.d+2.4)%w.length,phase:w.phase+2,size:1.9-w.size,gap:.96})));
}

// One coat, sleeve and trouser leg, each pivoted at its own joint. A loose
// hood, luminous visor, messenger bag and trainers read differently from
// armour, helmets and the combatants' two-handed firing silhouette.
function wardrobe() {
  const pieces=[], dark=0x25273b, cloth=0xe1e4ea, trim=0xffffff;
  function part(g,c,x,y,z) {
    const rgb=new T.Color(c), a=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<a.length;i+=3) rgb.toArray(a,i);
    g.setAttribute("color",new T.BufferAttribute(a,3));
    pieces.push(g.translate(x,y,z));
  }
  const oval=(c,x,y,z,w,h,d)=>part(new T.SphereGeometry(1,9,6).scale(w,h,d),c,x,y,z);
  const cuff=(c,y,top,bottom,h,d=1)=>part(new T.CylinderGeometry(top,bottom,h,9).scale(1,1,d),c,0,y,0);
  function finish() {
    const g=mergeGeometries(pieces);
    for(const p of pieces) p.dispose();
    pieces.length=0; return g;
  }
  cuff(cloth,.216,.204,.212,.526,.733);
  cuff(dark,-.047,.215,.211,.066,.746);
  cuff(dark,.442,.225,.199,.125,.74);
  cuff(trim,.362,.207,.206,.035,.744);
  oval(cloth,0,.501,0,.209,.103,.143);
  oval(cloth,0,.666,-.031,.157,.2,.175);
  oval(dark,0,.66,.061,.132,.158,.116);
  oval(0xa9ffff,0,.694,.146,.127,.024,.039);
  for(const side of [-1,1]) {
    oval(dark,side*.143,.664,.008,.026,.063,.06);
    oval(trim,side*.158,.664,.009,.015,.049,.043);
    part(new T.CylinderGeometry(.007,.006,.16,5).rotateZ(side*.08),trim,side*.074,.394,.151);
  }
  oval(dark,0,.294,-.149,.171,.226,.082);
  oval(cloth,0,.265,-.206,.122,.111,.033);
  part(new T.CylinderGeometry(.022,.022,.597,6).rotateZ(.61),dark,0,.233,.141);
  const body=finish();
  cuff(cloth,-.153,.088,.068,.311);
  oval(cloth,0,0,0,.09,.097,.092);
  oval(dark,0,-.304,.002,.068,.072,.068);
  part(new T.CylinderGeometry(.07,.057,.215,8).rotateX(-.47),dark,0,-.397,.047);
  part(new T.CylinderGeometry(.067,.064,.035,8).rotateX(-.47),trim,0,-.438,.069);
  oval(dark,0,-.527,.121,.052,.083,.062);
  const arm=finish();
  cuff(dark,-.199,.105,.078,.406);
  cuff(0x373c56,-.569,.079,.057,.354);
  cuff(trim,-.677,.064,.064,.042);
  oval(dark,0,-.767,.05,.069,.082,.148);
  oval(trim,0,-.819,.049,.074,.036,.149);
  // A soft contact patch rides each shoe in the same instance. Shear the
  // leg for stride instead of tipping the sole into the pavement.
  const leg=finish(), shadow=new T.CircleGeometry(.23,10).rotateX(-Math.PI/2).translate(0,-.834,.05);
  const colors=new Float32Array(shadow.attributes.position.count*4);
  colors[3]=.72;
  shadow.setAttribute("color",new T.BufferAttribute(colors,4));
  const rgb=leg.attributes.color, rgba=new T.BufferAttribute(new Float32Array(rgb.count*4),4);
  for(let i=0;i<rgb.count;i++) rgba.setXYZW(i,rgb.getX(i),rgb.getY(i),rgb.getZ(i),1);
  leg.setAttribute("color",rgba);
  const feet=mergeGeometries([leg,shadow]);
  leg.dispose(); shadow.dispose();
  return [body,arm,feet];
}

function locate(w) {
  let i=7;
  while(i && w.path[i].d>w.d) i--;
  const a=w.path[i],b=w.path[(i+1)%8],t=(w.d-a.d)/a.length;
  w.x=a.x+(b.x-a.x)*t; w.z=a.z+(b.z-a.z)*t;
  return Math.atan2((b.x-a.x)*w.dir,(b.z-a.z)*w.dir);
}

export function createCivilians({scene,world,tier,reducedMotion}) {
  if (tier==="low" || reducedMotion || !cities.has(world.manifest.id)) return null;
  const walkers=routes(world), palette=[0xfca474,0x97e6c7,0xffdc69,0xbf9cff,0x76d6ff,0xe59ba5].map(c=>new T.Color(c));
  if (!walkers.length) return null;
  for (const w of walkers) w.yaw=locate(w);
  const cloth=new T.MeshStandardMaterial({vertexColors:true,roughness:.77});
  const soles=cloth.clone(); soles.transparent=true;
  const batches=wardrobe().map((geometry,i)=>{
    const m=new T.InstancedMesh(geometry,i===2?soles:cloth,walkers.length*(i?2:1));
    m.name=["coats","sleeves","trainers"][i]; m.matrixAutoUpdate=false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.count=0; m.visible=false;
    m.raycast=()=>{}; m.frustumCulled=true;
    scene.add(m); return m;
  });
  const frustum=new T.Frustum(), sphere=new T.Sphere(new T.Vector3(),1.07), clip=new T.Matrix4();
  const root=new T.Matrix4(), limb=new T.Matrix4(), torso=new T.Matrix4(), point=new T.Vector3();
  let cue=null, cooldown=0;
  function react(e) {
    if (disturbances.has(e.type)) fleeFrom(e.ox??e.x,e.oy??e.y??0,e.oz??e.z);
  }
  function fleeFrom(x,y,z) {
    if (!Number.isFinite(x+y+z)) return;
    const danger={x,z};
    for (const w of walkers) {
      if (w.panic>0 || squared(w,danger)+(w.y-y)**2>24**2) continue;
      w.panic=3.35;
      let best=-Infinity;
      for (const q of w.path) {
        const delta=(q.d-w.d+1.5*w.length)%w.length-.5*w.length;
        const score=Math.sqrt(squared(q,danger))+.32*q.cover-.08*Math.abs(delta);
        if (score>best) {
          best=score; w.dir=Math.sign(delta)||1;
          w.run=Math.max(0,Math.abs(delta)-(w.gap??0));
        }
      }
      // One subdued spatial scuff for the group, sent only to the sound pass.
      if (!cooldown) {
        cue={type:"step",own:false,x:w.x,y:w.y,z:w.z,loud:.14,stance:"crouch",mat:"fabric"};
        cooldown=1.5;
      }
    }
  }
  function update(dt,camera,vehicles=[]) {
    cooldown=Math.max(0,cooldown-dt);
    for (const v of vehicles) if (v.hp && Math.abs(v.speed)>8) fleeFrom(v.x,v.y,v.z);
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let n=0;
    for (let i=0;i<walkers.length;i++) {
      const w=walkers[i];
      w.panic=Math.max(0,w.panic-dt);
      const flee=w.panic>0 && w.panic<3.07 && w.run>.001;
      const step=flee?Math.min(w.run,dt*4.65):w.panic?0:w.pace*dt;
      if(flee) w.run-=step;
      w.d=(w.d+w.dir*step+w.length)%w.length;
      const turn=locate(w)-w.yaw;
      w.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*13));
      w.phase+=step*(flee?4.9:5.65);
      w.duck+=((w.panic?(flee?.23:1):0)-w.duck)*(1-Math.exp(-dt*16));
      sphere.center.set(w.x,w.y+.86,w.z);
      const distance=camera.position.distanceToSquared(sphere.center);
      if (distance>56**2 || distance<1.6**2 || !frustum.intersectsSphere(sphere)) continue;
      // Keep a clear line through the reticle when aiming past pedestrians.
      point.copy(sphere.center).applyMatrix4(camera.matrixWorldInverse);
      if (Math.abs(point.x)<.44 && Math.abs(point.y)<1.02) continue;
      const swing=Math.sin(w.phase)*(flee?.62:.324)*(1-w.duck);
      const hip=.851-w.duck*.29-Math.abs(swing)*.13;
      root.makeRotationY(w.yaw).scale(point.setScalar(w.size)).setPosition(w.x,w.y+hip*w.size,w.z);
      torso.makeRotationX(.063+w.duck*.71+(flee?.24:0)).premultiply(root);
      const color=palette[i%palette.length];
      batches[0].setMatrixAt(n,torso); batches[0].setColorAt(n,color);
      for(let side=0;side<2;side++) {
        const sign=side*2-1, j=2*n+side;
        limb.makeRotationX(-sign*swing-.16-w.duck*.79).setPosition(sign*.223,.464,0).premultiply(torso);
        batches[1].setMatrixAt(j,limb); batches[1].setColorAt(j,color);
        const lift=Math.max(0,sign*Math.cos(w.phase))*(flee?.142:.056)*(1-w.duck);
        limb.makeScale(1,(hip-lift)/.85,1);
        limb.elements[6]=sign*swing;
        limb.setPosition(sign*.101,0,0).premultiply(root);
        batches[2].setMatrixAt(j,limb); batches[2].setColorAt(j,color);
      }
      n++;
    }
    for(const m of batches) {
      m.count=n*(m===batches[0]?1:2); m.visible=n>0;
      if (n) { m.instanceMatrix.needsUpdate=m.instanceColor.needsUpdate=true; m.computeBoundingSphere(); }
    }
  }
  return {walkers,batches,react,update,drain(out){ if(cue) out.push(cue); cue=null; },dispose(){
    for (const m of batches) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); }
    soles.dispose(); cloth.dispose(); walkers.length=0; cue=null;
  }};
}
