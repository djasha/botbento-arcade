import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { pads } from "./vehicles.js";

// Bake the panels of each moving part into two batches, alloy and lights.
const black=0x0d1117, steel=0x2a3340, plate=0x111418, glass=0x0a1c24, gold=0xff3a0a;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), WASH=9;   // metres of height at which the downdraft fades out
/** Smoke starts below 45% of the hull, sparks and the red bar below 25%. */
export const wounds=v=>{ const left=v.hp/v.maxHp; return v.hp<=0 ? 0 : left<.25 ? 2 : left<.45 ? 1 : 0; };
const cyan=[5,.04,.02], amber=[5,1.3,.05], red=[5,.06,.015], white=[3.5,4,4.5];
export function vehicleView(scene,environment,fx,collision,map,vehicles=null) {
  const metal=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.58,metalness:.42,envMap:environment});
  const light=new T.MeshBasicMaterial({vertexColors:true});
  const body=[],lamps=[],owned=[],models=[];
  function part(g,color,x,y,z,rx=0,ry=0,rz=0) {
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    const c=Array.isArray(color)?new T.Color(...color):new T.Color(color);
    const attr=new T.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for (let i=0;i<attr.count;i++) attr.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute("color",attr);
    (Array.isArray(color)?lamps:body).push(g);
  }
  function box(color,x,y,z,w,h,d,rx=0,ry=0) {
    part(new T.BoxGeometry(w,h,d),color,x,y,z,rx,ry);
  }
  function tube(color,x,y,z,r,h,rx=0,rz=0) {
    part(new T.CylinderGeometry(r,r,h,16),color,x,y,z,rx,0,rz);
  }
  function bake(parent,x=0,y=0,z=0) {
    const group=new T.Group();
    parent.add(group); group.position.set(x,y,z);
    for (const list of [body,lamps]) if (list.length) {
      const g=mergeGeometries(list),mesh=new T.Mesh(g,list===body?metal:light);
      group.add(mesh); owned.push(g);
      list.forEach(p=>p.dispose()); list.length=0;
    }
    return group;
  }
  // These three decks have no baked landing marks. Keep the paint visible
  // while the helicopter is away so returning pilots can locate the pad.
  let pad;
  if (pads[map] && map!=="neorebirth" && map!=="froststation") {
    const [x,y,z]=pads[map][1], paint=[.28,.32,.36];
    box(paint,0,0,0,1.3,.01,.26);
    for (const s of [-1,1]) {
      box(paint,.62*s,0,0,.28,.01,2);
      for (const t of [-1,1]) {
        box(amber,s*1.28,0,t*1.65,.78,.01,.09);
        box(amber,s*1.63,0,t*1.31,.09,.01,.6);
      }
    }
    pad=bake(scene,x,y+.034,z);
  }
  // A grav-chute is a bright lift ring over the shoulders, held by three struts, with two jets below it.
  for (const [r,h] of [[.64,.05],[.4,.03]]) part(new T.TorusGeometry(r,h,6,30),cyan,0,2.35,0,Math.PI/2);
  for (let i=0;i<3;i++) box(steel,0,2.32,0,1.22,.03,.05,0,i*Math.PI/3);
  for (const s of [-1,1]) part(new T.CylinderGeometry(.05,.004,.7,8),white,s*.2,.92,.2);
  const canopy=mergeGeometries([...body,...lamps]), chutes=new T.InstancedMesh(canopy,light,16);
  for (const list of [body,lamps]) { list.forEach(g=>g.dispose()); list.length=0; }
  chutes.frustumCulled=false; chutes.count=0; scene.add(chutes); owned.push(canopy,chutes);
  const pose=new T.Matrix4(), at=new T.Vector3(), grow=new T.Vector3(), turn=new T.Quaternion(), up=new T.Vector3(0,1,0);
  function parachutes(people,dt,time) {
    let n=0;
    for (const o of people) {
      o.unfold=clamp((o.unfold??0)+(o.chute && o.alive?dt*5:-dt*7),0,1);
      if (!o.unfold || n>15) continue;
      const k=o.unfold*(2-o.unfold);
      chutes.setMatrixAt(n++,pose.compose(at.set(o.x,o.y,o.z),turn.setFromAxisAngle(up,o.yaw+time*.7),grow.set(k,.9+k*.1+Math.sin(time*31)*.02,k)));
    }
    chutes.count=n; chutes.visible=n>0;
    if (n) chutes.instanceMatrix.needsUpdate=true;
  }
  // The cache owns the GLB, its textures and geometry. Each theatre owns only
  // its transforms and effects. Preserve the decoder's quantisation transform
  // *inside* the pivot so that rotations stay centred on the physical axle.
  const diode=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,color:new T.Color(4,4,4)});
  const plume=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,color:new T.Color(4,2,1),
    transparent:true,opacity:.68,blending:T.AdditiveBlending,depthWrite:false});
  owned.push(diode,plume);
  function mount(parent,name,x=0,y=0,z=0,material) {
    const joint=new T.Group(), mesh=vehicles.getObjectByName(name).clone();
    joint.position.set(x,y,z); mesh.position.sub(joint.position);
    mesh.traverse(o=>{
      if (!o.isMesh) return;
      if (material) o.material=material;
      else o.receiveShadow=true;
    });
    mesh.matrixAutoUpdate=false; mesh.updateMatrix();
    joint.add(mesh); parent.add(joint);
    return joint;
  }
  const pivotBox=new T.Box3(), mid=new T.Vector3();
  function pivotOf(name,dx,dy,dz) {
    const obj=vehicles.getObjectByName(name);
    if (!obj) return [dx,dy,dz];
    pivotBox.setFromObject(obj);
    if (pivotBox.isEmpty()) return [dx,dy,dz];
    pivotBox.getCenter(mid);
    return [mid.x,mid.y,mid.z];
  }

  // Offline hulls use swept, rounded cross sections, with the same animated
  // joints as the streamed model. All stationary surfaces share one draw.
  function fairing(color,sections) {
    const g=new T.CylinderGeometry(1,1,1,16,sections.length-1,true),p=g.attributes.position;
    for (let i=0;i<p.count;i++) {
      const [z,w,b,h]=sections[Math.floor(i/17)], angle=(i%17)*Math.PI/8;
      const curve=x=>Math.sign(x)*Math.pow(Math.abs(x),.59);
      p.setXYZ(i,w*curve(Math.sin(angle)),b+h*curve(Math.cos(angle)),z);
    }
    g.computeVertexNormals(); part(g,color,0,0,0);
  }
  function fallback(root,air) {
    const half=Math.PI/2,wheels=[];
    if (air) {
      fairing(plate,[[-2.68,.04,.91,.05],[-2.26,.69,1,.52],[-1,.97,1.14,.79],[.67,.98,1.24,.91],[1.89,.55,1.4,.5],[4.81,.1,1.98,.149]]);
      fairing(glass,[[-2.53,.29,1.12,.11],[-2,.81,1.43,.49],[-1,.96,1.6,.61],[-.3,.87,1.66,.57]]);
      tube(steel,0,2.46,0,.12,.74);
      part(new T.TorusGeometry(.51,.095,8,32),steel,0,2.216,4.721,0,half);
      for (const s of [-1,1]) {
        tube(black,s*1.1,.076,0,.076,3.55,half);
        for(const z of [-1,1]) tube(steel,s*.927,.435,z,.06,.814,0,s*.46);
        tube(plate,s*1.499,1.693,.4,.503,2.21,half);
        part(new T.TorusGeometry(.432,.075,8,24),steel,s*1.499,1.693,-.7);
        for(const z of [-.714,1.509]) tube(cyan,s*1.499,1.693,z,.269,.025,half);
      }
    } else {
      fairing(plate,[[-2.12,.06,.569,.02],[-2.03,.87,.574,.28],[-1.61,1.008,.635,.36],[-.82,.955,.665,.4],[.75,.969,.69,.42],[1.69,1.012,.694,.39],[2.04,.93,.688,.339],[2.09,.1,.64,.04]]);
      fairing(glass,[[-1.2,.8,.99,.018],[-.28,.777,1.255,.282],[.57,.754,1.279,.297],[1.75,.838,1.044,.023]]);
      fairing(black,[[-.33,.56,1.477,.018],[-.08,.68,1.53,.043],[.62,.63,1.529,.05],[.86,.52,1.462,.017]]);
      tube(cyan,0,1.598,.11,.038,1,0,half);
      tube(red,0,.91,2.067,.024,1.68,0,half);
      for(const s of [-1,1]) {
        tube(white,s*.56,.72,-2.072,.028,.624,0,half);
        tube(black,s*.771,1.275,.093,.044,.497,0,s*.337);
        for(const z of [-1.27,1.27]) part(new T.TorusGeometry(.459,.069,6,24,Math.PI),steel,s*.975,.436,z,0,half);
      }
    }
    const shell=bake(root);
    let main,tail,flare,jets;
    if (air) {
      for (const size of [1,.097]) {
        for(let k=0;k<2;k++) box(black,0,0,0,9*size,.06,.189,0,k*half);
        if (size===1) main=bake(shell,0,2.831,0);
        else { tail=bake(shell,0,2.216,4.721); tail.rotation.z=half; }
      }
      for(const s of [-1,1]) tube(s<0?red:cyan,s*1.976,1.693,0,.065,.23,half);
      flare=bake(shell);
    } else for(const s of [-1,1]) for(const z of [-1.27,1.27]) {
      tube(black,0,0,0,.435,.322,0,half);
      tube(steel,s*.163,0,0,.292,.017,0,half);
      tube(black,s*.176,0,0,.257,.015,0,half);
      tube(gold,s*.191,0,0,.081,.022,0,half);
      for(let i=0;i<5;i++) box(steel,s*.19,0,0,.022,.56,.028,i*Math.PI/5);
      wheels.push(bake(root,s*.895,.435,z));
    }
    for(const s of [-1,1]) part(new T.CylinderGeometry(.008,air?.21:.1,1,12),cyan,s*(air?1.499:.655),0,.5,half);
    if(air) jets=bake(shell,0,1.693,1.51);
    else flare=bake(shell,0,.491,2.12);
    return {shell,wheels,main,tail,flare,jets};
  }
  function streamed(root,air) {
    const shell=new T.Group(),wheels=[];
    root.add(shell);
    const bodyObj=vehicles.getObjectByName(air?"heli_body":"rover_body");
    const richArt=!vehicles.getObjectByName("rover_body")?.isMesh;
    mount(shell,air?"heli_body":"rover_body");
    if(air) {
      const mp=pivotOf("heli_rotor_main",0,2.831,0);
      const tp=pivotOf("heli_rotor_tail",0,2.216,4.721);
      const jp=pivotOf("heli_jets",0,1.693,1.51);
      const flare=richArt?new T.Group():mount(shell,"heli_lights",0,0,0,diode);
      if (richArt) shell.add(flare);
      return {shell,wheels,
        main:mount(shell,"heli_rotor_main",...mp),
        tail:mount(shell,"heli_rotor_tail",...tp),
        flare,
        jets:mount(shell,"heli_jets",...jp,plume)};
    }
    if (!richArt) mount(shell,"rover_lights",0,0,0,diode);
    const rim=vehicles.getObjectByName("rover_wheel_fr");
    const np=pivotOf("rover_nitro",0,.491,2.12);
    if (rim?.isMesh) {
      // Single-mesh wheel fast path: share one InstancedMesh across all four axles.
      const tyres=new T.InstancedMesh(rim.geometry,rim.material,4);
      tyres.instanceMatrix.setUsage(T.DynamicDrawUsage); tyres.receiveShadow=true;
      tyres.boundingSphere=new T.Sphere(new T.Vector3(0,.45,0),2.5);
      tyres.matrixAutoUpdate=false; root.add(tyres); owned.push(tyres);
      for(const s of [-1,1]) for(const z of [-1.27,1.27]) {
        const name="rover_wheel_"+(z<0?"f":"r")+(s<0?"l":"r");
        const wheel=new T.Object3D();
        wheel.position.set(s*.895,.435,z); wheel.baseY=.435; wheel.name=name;
        wheel.bind=new T.Matrix4().makeTranslation(-s*.895,-.435,-z).multiply(vehicles.getObjectByName(name).matrix);
        wheels.push(wheel);
      }
      return {shell,wheels,tyres,flare:mount(shell,"rover_nitro",...np,plume)};
    }
    // Multi-material artist wheel path (e.g. Lamborghini Terzo Millennio turbine wheels):
    // mount each wheel cleanly at its exact hub center so all materials render flush in-arch.
    for (const name of ["rover_wheel_fl","rover_wheel_fr","rover_wheel_rl","rover_wheel_rr"]) {
      const [wx,wy,wz]=pivotOf(name,name.endsWith("l")?-.895:.895,.32,name.includes("_f")?-1.27:1.27);
      const wheel=mount(root,name,wx,wy,wz);
      wheel.baseY=wy; wheel.name=name;
      wheels.push(wheel);
    }
    return {shell,wheels,flare:mount(shell,"rover_nitro",...np,plume)};
  }
  function build(air) {
    const root=new T.Group(),half=Math.PI/2;
    scene.add(root);
    const {shell,wheels,tyres,main,tail,flare,jets}=vehicles?streamed(root,air):fallback(root,air);
    let shadow,wash;
    if (!air) {
      // Feathered contact shadow on the plane through the wheel hubs.
      const patches=[[0,0,1.81,2.81],...wheels.map(w=>[w.position.x,-w.position.z,.41,.59])].map(([x,y,w,h])=>{
        const circle=new T.CircleGeometry(1,24).scale(w,h,1).translate(x,y,0);
        const colors=new Float32Array(circle.attributes.position.count*4);
        colors[3]=.94;
        return circle.setAttribute("color",new T.BufferAttribute(colors,4));
      });
      const g=mergeGeometries(patches);
      for(const circle of patches) circle.dispose();
      shadow=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}));
      shadow.position.y=.035;
      root.add(shadow); owned.push(g,shadow.material);
    }
    if (air) {
      const g=new T.RingGeometry(.35,1,40,3), p=g.attributes.position, colors=new Float32Array(p.count*4);
      for (let i=0;i<p.count;i++) {
        const u=(Math.hypot(p.getX(i),p.getY(i))-.35)/.65;
        colors.set([.74,.64,.5,Math.sin(Math.PI*clamp(u,0,1))],i*4);
      }
      g.setAttribute("color",new T.BufferAttribute(colors,4));
      wash=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:0,depthWrite:false}));
      wash.rotation.x=-half; wash.visible=false; scene.add(wash); owned.push(g,wash.material);
    }
    const alarm=new T.Mesh(new T.CapsuleGeometry(.048,1.02,3,10).rotateZ(half),new T.MeshBasicMaterial({color:0}));
    alarm.position.set(0,air?2.294:1.668,air?-1.1:.096); alarm.visible=false; shell.add(alarm); owned.push(alarm.geometry,alarm.material);
    return {root,shell,main,tail,wheels,tyres,flare,shadow,jets,wash,alarm,x:NaN,y:0,z:0,yaw:0,climb:0,slip:0,rate:0,steer:0,power:0,rpm:.6,near:false,smoke:0,spark:0,dust:0};
  }
  // Online only the pose is sent, so measure how the hull climbs, slips and turns from the pose itself.
  function measure(m,v,dt) {
    const x=v.x-m.x, y=v.y-m.y, z=v.z-m.z, turn=v.yaw-m.yaw, jump=!(x*x+y*y+z*z<64);
    m.x=v.x; m.y=v.y; m.z=v.z; m.yaw=v.yaw;
    if (jump) { m.climb=m.slip=m.rate=m.steer=0; return; }
    if (!(dt>0)) return;
    const k=1-Math.exp(-dt*9);
    m.climb+=(y/dt-m.climb)*k;
    m.slip+=((x*Math.cos(v.yaw)-z*Math.sin(v.yaw))/dt-m.slip)*k;
    m.rate+=(Math.atan2(Math.sin(turn),Math.cos(turn))/dt-m.rate)*k;
  }
  /** Emits `rate` puffs a second whatever the frame rate, at most one a frame. */
  function every(m,key,rate,dt) {
    m[key]=rate?Math.min(1.5,m[key]+rate*dt):0;
    if (m[key]<1) return false;
    m[key]--; return true;
  }
  // Nose down into speed, bank into the turn and lean with the sideways drift.
  const lean=(x,to,k)=>x+(to-x)*k;
  // The hull steps aside before the lens would look through its roof, and comes back only with room to spare.
  const SHORT={rover:2.6,heli:5.3}, SPARE=.4;
  function hidden(m,v,p,boom) {
    if (!p?.ride || p.ride!==v && p.ride.id!==v.id) return m.near=false;
    m.near=boom<(v.air?SHORT.heli:SHORT.rover)+(m.near?SPARE:0);
    return !!p.seat || m.near;
  }
  function update(list,p,dt,time,boom,people=[]) {
    parachutes(people,dt,time);
    for (let i=0;i<list.length;i++) {
      const v=list[i], m=models[i]??=build(v.air), ease=1-Math.exp(-dt*8);
      const {root,shell,main,tail,flare,wheels,jets,wash,alarm}=m, hurt=wounds(v);
      measure(m,v,dt);
      // A door gunner can pan freely without seeing the inside of the shell.
      root.visible=!hidden(m,v,p,boom) && !!v.hp;
      root.position.set(v.x,v.y,v.z); root.rotation.y=v.yaw;
      if (main) {
        const bend=dt>0?1-Math.exp(-dt*7):0, aloft=v.y>v.padY+.1, on=v.hp>0 && (v.team!=null || aloft);
        shell.rotation.set(lean(shell.rotation.x,v.pitch*1.25+clamp(m.climb,-8,8)*.007,bend),0,lean(shell.rotation.z,v.roll-clamp(m.slip,-6,6)*.022,bend));
        m.rpm+=((on?29:.6)-m.rpm)*(1-Math.exp(-dt*3));
        main.rotation.y+=dt*m.rpm; tail.rotation.x+=dt*m.rpm*3;
        flare.visible=time%1<.16;
        m.power+=((on?clamp(.22+Math.abs(v.speed)/23*.5+Math.max(0,m.climb)/8*.6,0,1.25):0)-m.power)*ease;
        jets.visible=m.power>.04; jets.scale.set(1,1,Math.max(.01,m.power*(1+Math.sin(time*43)*.12)));
        const floor=collision.ground(v.x,v.y+.2,v.z,.1,.05,false), near=on?clamp(1-(v.y-floor)/WASH,0,1):0, wave=time*1.3%1;
        wash.visible=near>0;
        if (near) {
          wash.position.set(v.x,floor+.07,v.z); wash.scale.setScalar(2.6+wave*4.4); wash.material.opacity=near*(1-wave)*.42;
          if (every(m,"dust",26*near,dt)) { const a=Math.random()*Math.PI*2; fx.dust(v.x+Math.cos(a)*4.2,floor,v.z+Math.sin(a)*4.2,1,.5+near*.5); }
        }
      } else {
        shell.rotation.set(v.pitch,0,v.roll);
        const s=Math.sin(v.yaw),c=Math.cos(v.yaw);
        // The bicycle model: the angle the front wheels need for this turn at this speed.
        const angle=Math.abs(v.speed)>.6?clamp(Math.atan(2.54*m.rate/v.speed)*1.5,-.55,.55):0;
        m.steer+=(angle-m.steer)*(1-Math.exp(-dt*12));
        let rise=0,bank=0;
        let index=0;
        for (const wheel of wheels) {
          const {x,z}=wheel.position, radius=wheel.baseY??.435;
          const h=collision.ground(v.x+x*c+z*s,v.y,v.z+z*c-x*s,.12,.5,false)-v.y;
          const offset=Math.max(-radius,h);
          wheel.position.y=radius+offset;
          wheel.rotation.x-=v.speed*dt/radius;
          if (z<0) { wheel.rotation.order="YXZ"; wheel.rotation.y=m.steer; }
          if (m.tyres) {
            wheel.updateMatrix();
            m.tyres.setMatrixAt(index++,pose.multiplyMatrices(wheel.matrix,wheel.bind));
          }
          rise-=offset/z/4; bank+=offset/x/4;
        }
        if (m.tyres) m.tyres.instanceMatrix.needsUpdate=true;
        m.shadow.rotation.set(-Math.PI/2+rise,0,bank,"ZXY");
        m.power+=((v.boost?1:0)-m.power)*ease;
        flare.visible=m.power>.04; flare.scale.set(1,1,Math.max(.01,m.power*(1+Math.sin(time*49)*.22)));
      }
      if (every(m,"smoke",hurt && 4+hurt*4,dt)) fx.engine(v.x,v.y+1.8,v.z);
      if (every(m,"spark",hurt>1 && 5,dt)) fx.clink(v.x+(Math.random()-.5)*1.4,v.y+1.5,v.z+(Math.random()-.5)*1.4,0,1,0,.6);
      alarm.visible=hurt>1;
      if (hurt>1) alarm.material.color.setRGB(.4+4.8*(.5+.5*Math.sin(time*9)),.02,.01);
    }
  }
  function dispose() {
    pad?.removeFromParent();
    scene.remove(chutes);
    models.forEach(m=>{ scene.remove(m.root); if (m.wash) scene.remove(m.wash); });
    for (const item of [...owned,metal,light]) item.dispose();
  }
  return {update,dispose,models,chutes};
}
