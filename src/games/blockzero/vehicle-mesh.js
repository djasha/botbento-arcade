import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { critical, pads } from "./vehicles.js";

// Bake the panels of each moving part into two batches, alloy and lights.
const black=0x151c26, steel=0x637883, plate=0x344653, glass=0x123644, gold=0xd87b22;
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
    let main,tail,flare,shadow;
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
    return {root,shell,main,tail,wheels,flare,shadow};
  }
  function update(list,p,dt,time,boom) {
    list.forEach((v,i)=>{
      const m=models[i]??=build(v.air);
      const {root,shell,main,tail,flare,wheels}=m;
      // A door gunner can pan freely without seeing the inside of the shell.
      root.visible=!!v.hp && !(p?.ride===v && (p.seat || boom<(v.air?5.3:2.6)));
      root.position.set(v.x,v.y,v.z); root.rotation.y=v.yaw;
      shell.rotation.set(v.pitch,0,v.roll);
      if (main) {
        const rpm=v.team!=null || v.y>v.padY+.1 ? 29 : .6;
        main.rotation.y+=dt*rpm; tail.rotation.x+=dt*rpm*3;
        flare.visible=time%1<.16;
      } else {
        const s=Math.sin(v.yaw),c=Math.cos(v.yaw);
        let rise=0,bank=0;
        for (const wheel of wheels) {
          const {x,z}=wheel.position;
          const h=collision.ground(v.x+x*c+z*s,v.y,v.z+z*c-x*s,.12,.5,false)-v.y;
          const offset=Math.max(-.42,h);
          wheel.position.y=.48+offset;
          wheel.rotation.x-=v.speed*dt*2.08;
          rise-=offset/z/4; bank+=offset/x/4;
        }
        m.shadow.rotation.set(-Math.PI/2+rise,0,bank,"ZXY");
        flare.visible=v.boost; flare.scale.z=1+Math.sin(time*49)*.22;
      }
      if (v.hp && critical(v) && Math.random()<dt*12) fx.engine(v.x,v.y+1.8,v.z);
    });
  }
  function dispose() {
    pad?.removeFromParent();
    models.forEach(m=>scene.remove(m.root));
    for (const item of [...owned,metal,light]) item.dispose();
  }
  return {update,dispose};
}
