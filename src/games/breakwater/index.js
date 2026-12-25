import * as T from 'three';
import { beginWorld, followSun, rimLight, surfaceMap } from '../ionwake/surfaces.js';
import { createAsset } from './vessel.js';
import { createOcean, swell } from './ocean.js';
import { makeGlows, islands, makeGates } from './landmarks.js';
import { createRescue } from './rescue.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import route from './route.json' with { type: 'json' };

export { createAsset };

// Preserve both editable Sculta cuts in the project. Load them only when
// opening this world. No CAD runtime is needed while at sea.
let beaconModels;
export async function prepare() {
  const loader = new GLTFLoader();
  beaconModels = await Promise.all(['iris', 'iris-six'].map(async name => {
    const { scene } = typeof __SOLO_OPTICS__ === "undefined"
      ? await loader.loadAsync('./models/' + name + '.glb')
      : await loader.parseAsync(Uint8Array.from(atob(__SOLO_OPTICS__[name]), ch => ch.charCodeAt(0)).buffer, '');
    const part = scene.getObjectByProperty('isMesh', true);
    part.updateWorldMatrix(true, false);
    const geometry = part.geometry.clone().applyMatrix4(part.matrixWorld);
    geometry.rotateX(Math.PI / 2);
    part.material.dispose();
    part.geometry.dispose();
    return geometry;
  }));
}

function spray(scene,high,seed){
  const n=high?750:330;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.BufferAttribute(Float32Array.from({length:n*3},random),3));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{uTime:{value:0},uStrength:{value:1},uSize:{value:1}},
    vertexShader:`
      uniform float uTime, uStrength, uSize;
      varying float alpha;
      void main(){
        float a=position.x;
        float r=position.z;
        float t=fract(position.y+uTime*(1.1+r*.91));
        float s=a>.5?1.:-1.;
        a=fract(a*2.);
        vec3 p=vec3(s*(1.08+(.57+.54*r)*a+t*(.67+r*1.47)),.09+4.*t*(1.-t)*(.19+.95*r*r)*uStrength,-2.75+4.6*a+6.9*t);
        if (a>.69) p=vec3(s*(r*1.23+t*(1.1+a)),4.*t*(1.-t)*(.56+r)*.55*uStrength,4.15+t*(4.+r*4.));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((.65+1.4*r)*uSize/max(1.,-mv.z),1.3,76.);
        alpha=(1.-t)*(.35+.65*r)*uStrength;
      }`,
    fragmentShader:`varying float alpha;void main(){
       float k=max(0.,1.-length(gl_PointCoord-.5)*2.);
       gl_FragColor=vec4(.87,.945,1.,alpha*k*k);
    }`
  });
  const dots=new T.Points(g,material);
  dots.frustumCulled=false;
  scene.add(dots);
  return (t,hull,speed,height)=>{
    dots.position.copy(hull.position);
    dots.rotation.copy(hull.rotation);
    material.uniforms.uTime.value=t;
    material.uniforms.uStrength.value=Math.min(1.32,speed/13);
    material.uniforms.uSize.value=height*.15;
  };
}

function squall(scene,seed) {
  const g=new T.BufferGeometry();
  const positions=[];
  const rand = ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  for(let i=0;i<490;i++){
    const x=rand()*49-24.5,y=rand()*24,z=-rand()*32+8;
    positions.push(x,y,z,x+.042,y+.19+rand()*.12,z-.025);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  const drops=new T.LineSegments(g,new T.LineBasicMaterial({color:0xcdecff,transparent:true,opacity:.15,depthWrite:false}));
  drops.frustumCulled=false;
  scene.add(drops);
  return (t,boat)=>{
    drops.position.set(boat.x-((t*2)%6),-(t*10%21),boat.z);
  };
}

export function createGame({scene,camera,renderer,seed,options,quality,reducedMotion,finish,sound}){
  const high=quality==='high';
  const finishWorld=beginWorld(scene,renderer,.85);
  const game=createRescue({stations:route.stations,difficulty:options.difficulty,finish,sound});
  const radius=options.difficulty==='relaxed'?16:options.difficulty==='expert'?8:12;
  const glow=makeGlows();
  scene.background=new T.Color(0x627f97);
  scene.fog=new T.FogExp2(0x465e79,.0091);
  const sky=new T.HemisphereLight(0xb1d8ff,0x39476e,1.08);
  const moon=new T.DirectionalLight(0xbbdeff,2.35);
  const fill=new T.DirectionalLight(0xffdcce,.89);
  moon.position.set(11,15,-22);
  fill.position.set(-20,9,11);
  scene.add(sky,moon,fill);
  const trackMoon=followSun(scene,moon,high);
  const boat=createAsset(options.accent), sprayFilm=surfaceMap(963);
  for(const part of boat.children){
    if(!part.isMesh)continue;
    part.castShadow=part.receiveShadow=high;
    if(['Deep V hull','Rescue enamel','Brushed rails'].includes(part.name)){
      part.material.roughness*=.63;
      rimLight(part.material,0x9ddaff,.46,sprayFilm);
    }
  }
  boat.rotation.order='YXZ';
  scene.add(boat);
  const light=new T.PointLight(0xff942f,6,6,1.8);
  light.position.set(.25,2.79,2.04);
  boat.add(light);
  glow(boat,[0,5.84,.42],0xe5f2ff,2.4);
  glow(boat,[-1.11,3.31,-1.34],0xff330d,1.27);
  glow(boat,[1.11,3.31,-1.34],0x12ffc8,1.27);
  glow(boat,[.533,3.54,-2.32],0xffffe1,1.66);
  for(const s of [-1,1]){
    glow(boat,[.77*s,2.98,1.84],0xffb648,1.98,.68);
    glow(boat,[1.28*s,1.075,4.74],0xff842b,.86);
  }
  const sea=createOcean(scene,high,seed);
  const land=islands(scene,glow,seed);
  const gates=makeGates(scene,route.stations,radius,glow,beaconModels);
  const mist=spray(scene,high,seed);
  const rain=high&&!reducedMotion?squall(scene,seed):null;
  const target=new T.Vector3();
  let clock=0, transition=0, previousX=0, cameraX=0;

  function reset(){
    clock=0;
    transition=0;
    previousX=cameraX=0;
    game.reset();
  }
  function render(dt,mode){
    const ready=mode==='ready';
    const state=game.inspect();
    const {x,distance,speed,vx,passed}=state;
    const z=-distance;
    const moving=mode==='play';
    const narrow=camera.aspect<1;
    const framing=Math.max(.54,Math.min(1.82,camera.aspect));
    if(ready){
      if(!reducedMotion)clock+=dt*.73;
      transition=0;
    }else if(moving){
      clock+=dt;
      transition=Math.min(1,transition+dt*1.6);
      cameraX+=(x-cameraX)*(1-Math.exp(-5*dt));
      previousX+=(vx-previousX)*(1-Math.exp(-3.6*dt));
    }
    const t=clock+1.4;
    const yaw=-Math.atan2(vx,speed)*.66;
    const sx=Math.sin(yaw),cz=Math.cos(yaw);
    const bow=swell(x-3.55*sx,z-3.55*cz,t), aft=swell(x+3.55*sx,z+3.55*cz,t);
    const mid=swell(x,z,t);
    const port=swell(x-1.45*cz,z+1.45*sx,t),starboard=swell(x+1.45*cz,z-1.45*sx,t);
    boat.position.set(x,(bow+aft+mid*2)/4+.02,z);
    boat.rotation.set(Math.atan2(bow-aft,7.1)*.81+.011*speed-.071,yaw,Math.atan2(starboard-port,2.9)*.68+vx*.009,'YXZ');
    const follow=ready?0:reducedMotion?1:transition*transition*(3-2*transition);
    const readyDist=narrow?Math.min(1.94,1.05/framing):Math.max(1.16,1.45/framing);
    const orbit=reducedMotion?0:Math.sin(clock*.16)*.68;
    const bob=reducedMotion?0:boat.position.y*.28;
    const view=(a,b)=>T.MathUtils.lerp(a,b,follow);
    const next=route.stations[passed];
    camera.position.set(
      view(x+(-10.2+orbit)*readyDist,cameraX-previousX*.095),
      view(4.84+.4*readyDist,6.05)+bob,
      z+view((10.75+orbit)*readyDist,narrow?15.8:13.55),
    );
    target.set(
      view(x+1.2,x+previousX*.12+Math.max(-3,Math.min(3,((next?.x??x)-x)*.1))),
      view(2.24,1.08)+bob*.58,
      z+view(-2.0,-7.8),
    );
    camera.lookAt(target);
    const fov=view(narrow?50:45,narrow?70:59);
    if(camera.fov!==fov){
      camera.fov=fov;
      camera.updateProjectionMatrix();
    }
    trackMoon(boat.position);
    const lamp=land(t,distance,camera);
    gates(t,state,ready);
    sea(t,camera,boat,lamp,next,radius,speed);
    mist(t,boat,speed,renderer?.domElement?.height??800);
    rain?.(t,boat.position);
  }
  return {...game,reset,render,dispose:finishWorld()};
}
