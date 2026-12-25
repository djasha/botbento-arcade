import * as T from "three";
import { createRace } from "./race.js";
import { createAsset } from "./model.js";
import { center, rise, yaw, createOrbit } from "./orbit.js";
import { createContactShadow, hotCore, rimLight } from "../../pbr-craft.js";
import { detailPalette, filmFinish } from "../../world-craft.js";
export { createAsset };

export function createGame({scene,camera,renderer,setDraw,options={},quality,reducedMotion,finish,sound}){
  const {difficulty="standard",accent}=options;
  const race=createRace({difficulty,finish,sound});
  const root=new T.Group(),low=quality==="low";
  const oldFog=scene.fog,oldFov=camera.fov;
  scene.add(root);
  scene.fog=new T.FogExp2(0x544386,.0057);
  const sun=new T.DirectionalLight(0xffdfca,3);
  sun.position.set(-6,9,-3);
  const pod=createAsset(accent);
  const detail=detailPalette(!low);
  const light=sun.position.clone().normalize();
  const shell={project:"position.xz + position.y * vec2(.38,.69)"};
  const carbon=pod.getObjectByName("Keel").material;
  carbon.roughness=.54;
  detail(carbon,"cloth",{...shell,scale:3,bump:.27,cavity:.68,rough:.42});
  const titanium=pod.getObjectByName("Ceramic cockpit").material;
  titanium.metalness=.48;
  detail(titanium,"panel",{...shell,scale:1.14,bump:.62,cavity:.85});
  const enamel=pod.getObjectByName("Livery").material;
  detail(enamel,"steel",{...shell,scale:.82,bump:.37});
  for(const m of [carbon,titanium,enamel,pod.getObjectByName("Obsidian").material])
    rimLight(m,{sun:light,tint:0xffbca0,cool:0x6aa6ff,strength:1.12,power:3.5});
  const drives=new Set();
  for(const mesh of pod.children){
    mesh.castShadow=!low && (mesh.name==="Keel" || mesh.name==="Wing" || mesh.name==="Stabilizer");
    if(mesh.material.emissive.getHex()) drives.add(mesh.material);
  }
  for(const m of drives) hotCore(m,{white:.23,prism:9});
  const shade=createContactShadow({width:2.9,length:3.6,strength:.59,soft:1.28,color:0x090626,lift:.14});
  sun.castShadow=!low;
  sun.shadow.mapSize.set(512,512);
  sun.shadow.radius=2.5;
  sun.shadow.normalBias=.025;
  root.add(sun.target);
  const restore=filmFinish(renderer,scene,camera,setDraw,!low,
    {threshold:1.52,strength:.26,radius:.53,scale:.45,exposure:1.02});
  root.add(sun,new T.HemisphereLight(0xeefaff,0x729dff,2),pod,shade);
  const orbit=createOrbit(root,difficulty,low,light,detail);
  const count=reducedMotion?18:low?60:144;
  const trail=new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({color:0x60fbff}),count);
  trail.frustumCulled=false;
  trail.instanceMatrix.setUsage(T.DynamicDrawUsage);
  pod.add(trail);
  const spark=new T.Object3D();

  function render(dt,mode){
    const s=race.inspect(),d=s.d,portrait=camera.aspect<.85,pose=mode==="ready"&&!portrait;
    const pitch=Math.atan((rise(d+1)-rise(d-1))/2);
    const x=center(d)+s.x,y=rise(d);
    pod.position.set(x,y+1.14+(reducedMotion?0:.07*Math.sin(s.ticks*.071)),-d);
    pod.rotation.set(pitch,yaw(d)-.009*s.vx,-s.vx*(reducedMotion?.005:.017),"YXZ");
    sun.target.position.set(x,y,-d);
    sun.position.copy(sun.target.position).addScaledVector(light,12);
    for(const m of drives) m.emissiveIntensity=s.boosting?5.4:2.7;
    shade.position.set(x,y+.035,-d);
    shade.rotation.set(pitch,yaw(d),0,"YXZ");
    const back=portrait?Math.max(11,5.2/camera.aspect):pose?8.5:9.5,side=pose?2.5:0;
    camera.fov=(portrait?72:56)+(s.boosting&&!reducedMotion?3:0);
    camera.updateProjectionMatrix();
    const behind=center(d-back),ahead=center(d+18);
    // Keep both stabilizers visible when the ribbon changes direction.
    const follow=portrait?x-(ahead-center(d))*back/18:behind+s.x*.91+side;
    camera.position.set(follow,rise(d-back)+(portrait?5.6:pose?4.5:5),-d+back);
    camera.lookAt(ahead+s.x*(portrait?1:.73)-side*.4,rise(d+18)+(portrait?3.4:pose?.45:.75),-d-18);
    orbit(camera,s.next);
    trail.material.color.setHex(s.boosting?0xcaff25:0x5affff);
    for(let i=0;i<count;i++){
      const t=(i*.618+s.ticks*.053)%1,a=i*13.38;
      const spread=.26+t*.23;
      spark.position.set((i%2?1:-1)*1.36+Math.cos(a)*spread,.08+Math.sin(a)*spread,1.92+t*(s.boosting?5:2.8));
      spark.scale.setScalar((1-t)*.044);
      spark.scale.z*=s.boosting?12:5;
      spark.updateMatrix();
      trail.setMatrixAt(i,spark.matrix);
    }
    trail.instanceMatrix.needsUpdate=true;
  }
  function dispose(){
    if(!root.parent)return;
    root.removeFromParent();
    restore();
    detail.dispose();
    sun.shadow.dispose();
    scene.fog=oldFog;
    camera.fov=oldFov;
    camera.updateProjectionMatrix();
    const resources=new Set();
    root.traverse(o=>{
      if(o.isInstancedMesh)resources.add(o);
      if(o.geometry)resources.add(o.geometry);
      if(o.material)resources.add(o.material);
    });
    for(const r of resources)r.dispose();
  }
  render(0,"ready");
  return {...race,render,dispose};
}
