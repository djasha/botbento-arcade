import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { pads } from "./vehicles.js";

// Bake the panels of each moving part into two batches, alloy and lights.
const black=0x151c26, steel=0x637883, plate=0x344653, glass=0x123644, gold=0xd87b22;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), WASH=9;   // metres of height at which the downdraft fades out
/** Smoke starts below 45% of the hull, sparks and the red bar below 25%. */
export const wounds=v=>{ const left=v.hp/v.maxHp; return v.hp<=0 ? 0 : left<.25 ? 2 : left<.45 ? 1 : 0; };
const cyan=[.08,3.5,5], amber=[5,1.3,.05], red=[5,.06,.015], white=[4,5,6];
export function vehicleView(scene,environment,fx,collision,map) {
  const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.36,metalness:.52,envMap:environment});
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
  function box(color,x,y,z,w,h,d,rx=0,ry=0,rz=0,taper=1) {
    const g=new T.BoxGeometry(w,h,d),p=g.attributes.position;
    if (taper!==1) {
      for (let i=0;i<p.count;i++) if (p.getY(i)>0) {
        p.setX(i,p.getX(i)*taper); p.setZ(i,p.getZ(i)*taper);
      }
      g.computeVertexNormals();
    }
    part(g,color,x,y,z,rx,ry,rz);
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
    const [x,y,z]=pads[map][1], paint=[.91,.94,.98];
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
  function build(air) {
    const root=new T.Group(),wheels=[],half=Math.PI/2;
    scene.add(root);
    // Armoured sill, inset canopy, roof cap and split windscreen.
    const h=air?2.16:1.77;
    box(black,0,.59,0,1.73,.5,3.7);
    box(plate,0,.98,-.1,2.03,.66,3.78,0,0,0,.91);
    box(glass,0,(h+1.2)/2,-.22,1.85,h-1.12,air?3.75:3,0,0,0,.7);
    box(steel,0,h,-.19,1.47,.15,air?2.93:2.18,0,0,0,.91);
    box(black,0,h-.27,-(air?1.83:1.55),.076,h-.93,.09,.57);
    for (const s of [-1,1]) {
      box(black,s*.81,(h+1.2)/2,0,.09,h-1.1,.13,0,0,s*.36);
      box(steel,s*.98,.95,0,.14,.53,1.58,0,0,s*.14);
      box(cyan,s*1.06,1.06,0,.025,.038,1.46);
      box(white,s*.7,.98,-2,.48,.077,.055);
      if (air) {
        // Skids, nacelles, exhausts, stabilisers and door rails.
        tube(black,s*1.07,.105,0,.095,3.6,half);
        for (const z of [-1,1]) box(steel,s*.92,.48,z,.1,.87,.14,0,0,s*.39);
        tube(plate,s*.62,2.22,.34,.36,2.18,half);
        tube(steel,s*.62,2.22,1.47,.31,.31,half);
        tube(black,s*.62,2.22,1.64,.26,.08,half);
        tube(cyan,s*.62,2.22,1.69,.174,.03,half);
        box(steel,s*1.25,1.08,.83,1.35,.12,.58,0,-s*.22,-s*.15);
        box(gold,s*1.86,.99,.98,.19,.19,.57);
        box(black,s*1.04,.61,0,.2,.11,2.44);
      } else {
        box(black,s*.91,.89,-.04,.51,.19,3.64);
        for (const z of [-1.27,1.27]) {
          box(plate,s*.97,1,z,.53,.28,1.29,0,0,0,.8);
          box(amber,s*1.18,1.02,z,.04,.054,.77);
        }
        box(plate,s*.94,.52,0,.22,.2,1.52);
        box(steel,s*.9,1.37,1.37,.22,.2,1.06,.17);
        box(red,s*.78,.98,1.86,.42,.13,.085);
        box(amber,s*.5,h+.14,.55,.4,.08,.16);
        tube(black,s*.67,.53,1.94,.2,.22,half);
        tube(cyan,s*.67,.53,2.06,.13,.035,half);
      }
    }
    let main,tail,flare,shadow,jets,wash;
    if (air) {
      tube(steel,0,2.57,0,.12,.73);
      box(plate,0,1.56,2.79,.46,.5,3.73,-.18);
      box(cyan,0,1.87,3.49,.47,.04,1.65,-.18);
      box(steel,0,2.12,4.51,.17,1.94,.68,.36,0,0,.68);
      box(gold,0,2.93,4.82,.18,.26,.55,.36);
      box(plate,0,1.71,3.93,2.18,.12,.49);
      tube(black,0,.53,-1.8,.31,.5);
    } else {
      box(steel,0,1.25,-1.56,1.8,.14,1,-.17);
      box(black,0,.63,1.88,2.04,.35,.21);
      box(black,0,1.23,1.4,1.63,.11,.93);
      for (let i=0;i<6;i++) box(steel,0,1.3,.99+i*.15,1.48,.055,.07);
      box(red,0,1.08,1.84,1.71,.048,.08);
      box(cyan,0,h+.14,.55,.57,.08,.16);
      box(black,0,h+.08,.53,1.46,.089,.25);
      for (let i=-2;i<=2;i++) box(steel,i*.2,.59,2,.06,.22,.12,.28);
    }
    const shell=bake(root);
    if (air) {
      for (let i=0;i<2;i++) {
        for (let k=0;k<4;k++) {
          const a=k*half;
          box(black,2.28*Math.cos(a),0,-2.28*Math.sin(a),4.58,.053,.2,0,a);
          box(gold,4.33*Math.cos(a),.005,-4.33*Math.sin(a),.29,.063,.21,0,a);
        }
        tube(steel,0,0,0,.31,.18);
        if (!i) main=bake(shell,0,2.89,0);
        else { tail=bake(shell,.17,2.17,4.56); tail.rotation.z=half; tail.scale.setScalar(.16); }
      }
      box(red,-1.95,.99,.98,.04,.16,.46); box(cyan,1.95,.99,.98,.04,.16,.46);
    } else {
      for (const s of [-1,1]) for (const z of [-1.27,1.27]) {
        tube(black,0,0,0,.48,.44,0,half);
        tube(steel,s*.22,0,0,.33,.04,0,half);
        tube(black,s*.25,0,0,.28,.04,0,half);
        tube(gold,s*.28,0,0,.12,.03,0,half);
        for (let j=0;j<4;j++) box(plate,s*.28,0,0,.028,.55,.04,j*.785);
        wheels.push(bake(root,s*.99,.48,z));
      }
      for (const s of [-1,1]) part(new T.CylinderGeometry(.008,.134,.97,12),cyan,s*.67,0,.48,half);
      // Feathered contact shadow on the plane through the wheel hubs.
      const g=new T.CircleGeometry(1,24);
      const colors=new Float32Array(g.attributes.position.count*4);
      colors[3]=.91;
      g.setAttribute("color",new T.BufferAttribute(colors,4));
      shadow=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}));
      shadow.scale.set(1.94,2.85,1); shadow.position.y=.04;
      root.add(shadow); owned.push(g,shadow.material);
    }
    flare=bake(shell,0,air?0:.53,air?0:2);
    if (air) {
      // Twin exhaust jets, and the dust the rotor presses out along the ground.
      for (const s of [-1,1]) part(new T.CylinderGeometry(.008,.17,1.2,12),cyan,s*.62,0,.6,half);
      jets=bake(shell,0,2.22,1.7);
      const g=new T.RingGeometry(.35,1,40,3), p=g.attributes.position, colors=new Float32Array(p.count*4);
      for (let i=0;i<p.count;i++) {
        const u=(Math.hypot(p.getX(i),p.getY(i))-.35)/.65;
        colors.set([.74,.64,.5,Math.sin(Math.PI*clamp(u,0,1))],i*4);
      }
      g.setAttribute("color",new T.BufferAttribute(colors,4));
      wash=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:0,depthWrite:false}));
      wash.rotation.x=-half; wash.visible=false; scene.add(wash); owned.push(g,wash.material);
    }
    const alarm=new T.Mesh(new T.BoxGeometry(1.1,.09,.2),new T.MeshBasicMaterial({color:0}));
    alarm.position.set(0,h+.24,air?-1.1:.2); alarm.visible=false; shell.add(alarm); owned.push(alarm.geometry,alarm.material);
    return {root,shell,main,tail,wheels,flare,shadow,jets,wash,alarm,x:NaN,y:0,z:0,yaw:0,climb:0,slip:0,rate:0,steer:0,power:0,rpm:.6,smoke:0,spark:0,dust:0};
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
  function update(list,p,dt,time,boom,people=[]) {
    parachutes(people,dt,time);
    list.forEach((v,i)=>{
      const m=models[i]??=build(v.air), ease=1-Math.exp(-dt*8);
      const {root,shell,main,tail,flare,wheels,jets,wash,alarm}=m, hurt=wounds(v);
      measure(m,v,dt);
      // A door gunner can pan freely without seeing the inside of the shell.
      root.visible=!!v.hp && !(p?.ride===v && (p.seat || boom<(v.air?5.3:2.6)));
      root.position.set(v.x,v.y,v.z); root.rotation.y=v.yaw;
      if (main) {
        // Nose down into speed, bank into the turn and lean with the sideways drift.
        const lean=(x,to)=>x+(to-x)*(dt>0?1-Math.exp(-dt*7):0), aloft=v.y>v.padY+.1, on=v.hp>0 && (v.team!=null || aloft);
        shell.rotation.set(lean(shell.rotation.x,v.pitch*1.25+clamp(m.climb,-8,8)*.007),0,lean(shell.rotation.z,v.roll-clamp(m.slip,-6,6)*.022));
        m.rpm+=((on?29:.6)-m.rpm)*(1-Math.exp(-dt*3));
        main.rotation.y+=dt*m.rpm; tail.rotation.x+=dt*m.rpm*3;
        flare.visible=time%1<.16;
        m.power+=((on?clamp(.22+Math.abs(v.speed)/23*.5+Math.max(0,m.climb)/8*.6,0,1.25):0)-m.power)*ease;
        jets.visible=m.power>.04; jets.scale.set(.7+m.power*.4,.7+m.power*.4,Math.max(.01,m.power*(1+Math.sin(time*43)*.12)));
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
        for (const wheel of wheels) {
          const {x,z}=wheel.position;
          const h=collision.ground(v.x+x*c+z*s,v.y,v.z+z*c-x*s,.12,.5,false)-v.y;
          const offset=Math.max(-.42,h);
          wheel.position.y=.48+offset;
          wheel.rotation.x-=v.speed*dt*2.08;
          if (z<0) { wheel.rotation.order="YXZ"; wheel.rotation.y=m.steer; }
          rise-=offset/z/4; bank+=offset/x/4;
        }
        m.shadow.rotation.set(-Math.PI/2+rise,0,bank,"ZXY");
        m.power+=((v.boost?1:0)-m.power)*ease;
        flare.visible=m.power>.04; flare.scale.set(.6+m.power*.4,.6+m.power*.4,Math.max(.01,m.power*(1+Math.sin(time*49)*.22)));
      }
      if (every(m,"smoke",hurt && 4+hurt*4,dt)) fx.engine(v.x,v.y+1.8,v.z);
      if (every(m,"spark",hurt>1 && 5,dt)) fx.clink(v.x+(Math.random()-.5)*1.4,v.y+1.5,v.z+(Math.random()-.5)*1.4,0,1,0,.6);
      alarm.visible=hurt>1;
      if (hurt>1) alarm.material.color.setRGB(.4+4.8*(.5+.5*Math.sin(time*9)),.02,.01);
    });
  }
  function dispose() {
    pad?.removeFromParent();
    scene.remove(chutes);
    models.forEach(m=>{ scene.remove(m.root); if (m.wash) scene.remove(m.wash); });
    for (const item of [...owned,metal,light]) item.dispose();
  }
  return {update,dispose,models,chutes};
}
