// Scenery only. These figures never enter a match, its collision index, or
// the event feed. All world queries are reads and the route seed is local.
import * as T from "three";
import { loadCivilians } from "./assets.js";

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

// Four weights per vertex come from the FBX armature. Walkers share one
// shader and three indexed meshes. Keep the planted sole level and lift the
// passing foot while the opposite arm swings forward.
function walk(shader) {
  shader.vertexShader = `attribute vec4 _limb, gait;
  mat2 bend(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
  ` + shader.vertexShader.replace("#include <beginnormal_vertex>", `
    #include <beginnormal_vertex>
    float arm=_limb.x+_limb.y, leg=_limb.z+_limb.w;
    float stride=gait.x*(_limb.w-_limb.z);
    float passing=max(0.,gait.y*(_limb.w-_limb.z));
    float reach=gait.x*(_limb.y-_limb.x)-arm*(.09+gait.z*.96);
    float lean=(1.-leg)*gait.w;
    objectNormal.yz=bend(lean+reach-stride*smoothstep(.1,.3,position.y))*objectNormal.yz;
  `).replace("#include <begin_vertex>", `
    #include <begin_vertex>
    float calf=1.-smoothstep(.08,.90,position.y);
    float knee=1.-abs(2.*calf-1.);
    transformed.z+=stride*max(0.,.9-position.y)+knee*(.65*passing+.22*gait.z*leg);
    transformed.y+=passing*calf-gait.z*.26*(1.-leg*calf);
    vec2 shoulder=vec2(1.42,-.04),hip=vec2(.9-gait.z*.26,0.);
    transformed.yz=shoulder+bend(reach)*(transformed.yz-shoulder);
    transformed.yz=hip+bend(lean)*(transformed.yz-hip);
  `);
}

// A fourth, shared draw grounds the shoes even on streets with baked light.
// Each instance follows the stance and the passing foot fades as it lifts.
function contact(count) {
  const geometry=new T.PlaneGeometry(1,1.6).rotateX(-Math.PI/2);
  geometry.setAttribute("stepXY",new T.InstancedBufferAttribute(new Float32Array(count*2),2)
    .setUsage(T.DynamicDrawUsage));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`attribute vec2 stepXY;
      varying vec2 p, feet;
      void main(){
        p=position.xz; feet=stepXY;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position+vec3(0.,.012,0.),1.);
      }`,
    fragmentShader:`varying vec2 p, feet;
      void main(){
        float s=sign(p.x);
        vec2 d=(p-vec2(.104*s,.03-.87*s*feet.x))*vec2(10.,5.4);
        float shadow=.57*exp(-dot(d,d))*(1.-clamp(-s*feet.y*7.,0.,.9));
        gl_FragColor=vec4(0.,0.,0.,shadow+.19*exp(-16.*dot(p,p)));
      }`,
  });
  const m=new T.InstancedMesh(geometry,material,count);
  m.raycast=()=>{}; m.matrixAutoUpdate=false; m.visible=false;
  m.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return m;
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
  const walkers=routes(world);
  if (!walkers.length) return null;
  for (const w of walkers) w.yaw=locate(w);
  const cloth=new T.MeshStandardMaterial();
  cloth.onBeforeCompile=walk;
  const batches=Array.from({length:3},(_,i)=>{
    const m=new T.InstancedMesh(new T.BufferGeometry(),cloth,Math.ceil(walkers.length/3));
    m.name="walker"+i; m.matrixAutoUpdate=false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.count=0; m.visible=false;
    m.raycast=()=>{}; scene.add(m); return m;
  });
  // Never attach late arrivals to a disposed scene. Only the cached source
  // owns the textures. Each crowd has its own geometry and instance data.
  let shade;
  const ready=loadCivilians().then(model=>{
    if (!model || !walkers.length) return false;
    const sources=batches.map(m=>model.getObjectByName(m.name));
    if (sources.some(m=>!m?.geometry.attributes._limb)) return false;
    cloth.copy(sources[0].material);
    cloth.needsUpdate=true;
    for (const [i,m] of batches.entries()) {
      const src=sources[i],g=m.geometry.copy(src.geometry);
      // Decode the GLB's normalized shorts before moving pivots to metres.
      const a=g.attributes.position;
      const pos=new T.BufferAttribute(new Float32Array(a.count*3),3);
      for (let j=0;j<a.count;j++) pos.setXYZ(j,a.getX(j),a.getY(j),a.getZ(j));
      g.setAttribute("position",pos); g.applyMatrix4(src.matrix);
      g.setAttribute("gait",new T.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count*4),4)
        .setUsage(T.DynamicDrawUsage));
    }
    shade=contact(walkers.length); scene.add(shade);
    return true;
  });
  const frustum=new T.Frustum(), sphere=new T.Sphere(new T.Vector3(),1.07), clip=new T.Matrix4();
  const root=new T.Matrix4(), point=new T.Vector3();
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
    for (const m of batches) m.count=0;
    if (shade) shade.count=0;
    for (let i=0;i<walkers.length;i++) {
      const w=walkers[i];
      w.panic=Math.max(0,w.panic-dt);
      const flee=w.panic>0 && w.panic<3.07 && w.run>.001;
      const step=flee?Math.min(w.run,dt*4.65):w.panic?0:w.pace*dt;
      if(flee) w.run-=step;
      w.d=(w.d+w.dir*step+w.length)%w.length;
      const turn=locate(w)-w.yaw;
      w.yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-dt*13));
      w.phase+=step*(flee?3.45:5.1);
      w.duck+=((w.panic?(flee?.23:1):0)-w.duck)*(1-Math.exp(-dt*16));
      sphere.center.set(w.x,w.y+.86,w.z);
      const distance=camera.position.distanceToSquared(sphere.center);
      if (distance>56**2 || distance<1.6**2 || !frustum.intersectsSphere(sphere)) continue;
      // Keep a clear line through the reticle when aiming past pedestrians.
      point.copy(sphere.center).applyMatrix4(camera.matrixWorldInverse);
      if (Math.abs(point.x)<.44 && Math.abs(point.y)<1.02) continue;
      const m=batches[i%3],gait=m.geometry.attributes.gait;
      if (!gait) continue;
      const swing=Math.sin(w.phase)*(flee?.62:.324)*(1-w.duck);
      const lift=Math.cos(w.phase)*(flee?.16:.068)*(1-w.duck);
      const lean=.047+w.duck*.65+(flee?.24:0);
      const n=m.count++;
      gait.setXYZW(n,swing,lift,w.duck,lean);
      root.makeRotationY(w.yaw).scale(point.setScalar(w.size)).setPosition(w.x,w.y,w.z);
      m.setMatrixAt(n,root);
      shade.geometry.attributes.stepXY.setXY(shade.count,swing,lift);
      shade.setMatrixAt(shade.count++,root);
    }
    if (shade) {
      shade.visible=shade.count>0;
      if (shade.visible) {
        shade.instanceMatrix.needsUpdate=shade.geometry.attributes.stepXY.needsUpdate=true;
        shade.computeBoundingSphere();
      }
    }
    for(const m of batches) {
      m.visible=m.count>0;
      if (m.visible) {
        m.instanceMatrix.needsUpdate=m.geometry.attributes.gait.needsUpdate=true;
        m.computeBoundingSphere();
      }
    }
  }
  return {walkers,batches,ready,react,update,drain(out){ if(cue) out.push(cue); cue=null; },dispose(){
    for (const m of batches) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); }
    if (shade) { shade.removeFromParent(); shade.geometry.dispose(); shade.material.dispose(); shade.dispose(); }
    cloth.dispose(); walkers.length=0; cue=null;
  }};
}
