import * as T from "three";
import { beginWorld, contactMaterial, followSun, rimLight } from "../ionwake/surfaces.js";
import { createRace, gates, radius } from "./race.js";
import { createAsset } from "./model.js";
import { center, snow, createValley } from "./valley.js";
export { createAsset };

export function createGame({scene,camera,renderer,options={},quality,reducedMotion,finish,sound}){
  const {difficulty="standard",accent}=options;
  const race=createRace({difficulty,finish,sound});
  const root=new T.Group(), low=quality==="low";
  const finishWorld=beginWorld(scene,renderer,.84);
  scene.add(root);
  scene.fog=new T.FogExp2(0xc7e7ff,.0043);
  const sun=new T.DirectionalLight(0xffedd0,2.6);
  sun.position.set(6,9,-3);
  const trackSun=followSun(root,sun,!low,24);
  const dart=createAsset(accent);
  for(const part of dart.children){
    part.castShadow=part.receiveShadow=!low;
    if(["Livery","Polar glass","Porcelain"].includes(part.name)) rimLight(part.material,0x92f4ff,.65);
    if(["Beacon","Visor"].includes(part.name)) part.material.emissiveIntensity=2.9;
  }
  const shade=new T.Mesh(new T.CircleGeometry(1,24),contactMaterial(0x173668,.38));
  shade.scale.set(1.74,2.84,1);
  root.add(sun,new T.HemisphereLight(0xfffaff,0xb1d5ff,1.75),dart,shade);
  const valley=createValley(root,difficulty,low);
  const count=reducedMotion?32:low?90:220;
  const particles=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({color:0xffffff}),count);
  particles.frustumCulled=false;
  particles.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(particles);
  const flake=new T.Object3D();
  function render(dt,mode){
    const s=race.inspect(), d=s.d, ready=mode==="ready", portrait=camera.aspect<.85;
    const gate=gates[s.next];
    const ramp=gate?.jump && Math.abs(s.x-gate.x)<=radius(difficulty)
      ? Math.max(0,1-(gate.d-d)/10) : 0;
    const lift=s.height+ramp;
    const pitch=Math.atan((snow(d+2)-snow(d-2))/4);
    const yaw=-Math.atan((center(d+2)-center(d-2))/4);
    const x=center(d)+s.x, y=snow(d);
    dart.position.set(x,y+lift+.13,-d);
    trackSun(dart.position);
    dart.rotation.set(pitch+.025*s.vy+ramp*.09,yaw-.013*s.vx,-.013*s.vx,"YXZ");
    shade.position.set(x-.24,y+.09+ramp,-d+.22);
    shade.rotation.set(pitch-Math.PI/2,yaw,0,"YXZ");
    shade.material.opacity=.42/(1+lift*.5);
    const distance=portrait?10:ready?8.3:8.6;
    const side=ready && !portrait?3.15:0;
    camera.fov=(portrait?72:56)+(s.boosting&&!reducedMotion?3:0);
    camera.updateProjectionMatrix();
    camera.position.set(center(d-distance)+s.x*.91+side,y+(portrait?5.3:ready?3.75:4.8)+lift*.54,-d+distance);
    camera.lookAt(center(d+18)+s.x*.73-side*.48,snow(d+18)+(portrait?4.9:3.4)+lift*.31,-d-18);
    valley(d,camera);
    particles.visible=lift<.4;
    particles.material.color.setHex(s.boosting?0x26efff:0xffffff);
    for(let i=0;i<count;i++){
      const side=i%2?1:-1;
      const t=(Math.sin(i*91.33)*.5+.5+s.ticks*.043)%1;
      const f=(i*173%73)/73;
      const spread=s.drifting?3:1.3;
      flake.position.set(side*(1+f*t*spread)-s.vx*t*.09,.16+4*t*(1-t)*f*spread,1.9+t*5);
      flake.scale.setScalar((1-t)*(.018+f*.061));
      flake.scale.z*=s.boosting?6:2;
      flake.updateMatrix();
      particles.setMatrixAt(i,flake.matrix);
    }
    particles.position.set(x,y,-d);
    particles.rotation.set(pitch,yaw,0,"YXZ");
    particles.instanceMatrix.needsUpdate=true;
  }
  const dispose=finishWorld();
  render(0,"ready");
  return {...race,render,dispose};
}
